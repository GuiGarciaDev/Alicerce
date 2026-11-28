import type { Id, Plan, Room, Vec, WallSide } from "./types";
import { area, dist, interiorPoint, offsetPolygonInward, perimeter, pointInPolygon, signedArea } from "./geometry";
import { canJoinAtNode, deleteWall, firstMaterial, joinWallsAtNode, uid, wallPoints } from "./plan";

/** Faces smaller than this (m²) are ignored (slivers, wall gaps). */
const MIN_ROOM_AREA = 0.25;

export interface Face {
  /** Polygon along wall centerlines. */
  polygon: Vec[];
  /** Polygon along the inner wall faces (what you actually walk on). */
  netPolygon: Vec[];
  grossArea: number;
  netArea: number;
  perimeter: number;
  /** Walls bounding this face. */
  wallIds: Id[];
  /** The wall faces that look into this face, along the inner wall surface. */
  sides: FaceSide[];
}

/** One wall face seen from inside a room. */
export interface FaceSide {
  wallId: Id;
  side: WallSide;
  /** Length of the inner wall surface (corners trimmed), m. */
  length: number;
  /** The inner surface as a polyline, from the room's polygon. */
  points: Vec[];
}

interface HalfEdge {
  wallId: Id;
  from: Id;
  to: Id;
  points: Vec[];
  thickness: number;
  angle: number;
  twin: number;
  used: boolean;
}

/**
 * Detect the enclosed faces of a level's wall graph.
 * Classic planar face walk: at each node, outgoing half-edges are sorted by angle;
 * from a half-edge u→v, the next one is the outgoing edge of v right before the twin v→u.
 */
export function detectFaces(plan: Plan, levelId: Id): Face[] {
  const walls = plan.walls.filter((w) => w.levelId === levelId);
  const wallA = new Map(walls.map((w) => [w.id, w.a]));
  const edges: HalfEdge[] = [];
  for (const w of walls) {
    const pts = wallPoints(plan, w);
    if (pts.length < 2) continue;
    const fwd = pts;
    const back = [...pts].reverse();
    const i = edges.length;
    edges.push({ wallId: w.id, from: w.a, to: w.b, points: fwd, thickness: w.thickness, angle: angleOf(fwd), twin: i + 1, used: false });
    edges.push({ wallId: w.id, from: w.b, to: w.a, points: back, thickness: w.thickness, angle: angleOf(back), twin: i, used: false });
  }

  const outgoing = new Map<Id, number[]>();
  edges.forEach((e, i) => {
    const list = outgoing.get(e.from) ?? [];
    list.push(i);
    outgoing.set(e.from, list);
  });
  for (const list of outgoing.values()) list.sort((p, q) => edges[p].angle - edges[q].angle);

  const faces: Face[] = [];
  for (let start = 0; start < edges.length; start++) {
    if (edges[start].used) continue;
    const loop: number[] = [];
    let cur = start;
    let guard = 0;
    while (!edges[cur].used && guard++ < 10000) {
      edges[cur].used = true;
      loop.push(cur);
      const e = edges[cur];
      const list = outgoing.get(e.to)!;
      const k = list.indexOf(e.twin);
      cur = list[(k - 1 + list.length) % list.length];
    }
    if (cur !== start) continue;

    const polygon: Vec[] = [];
    const thick: number[] = [];
    const runs: { edge: number; start: number; count: number }[] = [];
    for (const idx of loop) {
      const pts = edges[idx].points;
      runs.push({ edge: idx, start: polygon.length, count: pts.length - 1 });
      for (let j = 0; j < pts.length - 1; j++) {
        polygon.push({ x: pts[j].x, y: pts[j].y });
        thick.push(edges[idx].thickness);
      }
    }
    if (polygon.length < 3) continue;
    // With this traversal, bounded faces have positive signed area; the outer face is negative.
    const sa = signedArea(polygon);
    if (sa <= 0) continue;
    const gross = sa;
    if (gross < MIN_ROOM_AREA) continue;
    const netPolygon = offsetPolygonInward(polygon, thick.map((t) => t / 2));
    const netArea = area(netPolygon);
    if (netArea < MIN_ROOM_AREA || netArea > gross + 1e-6) continue;
    // Positive signed area means the face lies on the +perp side of every half-edge,
    // i.e. on the wall's "left" for half-edges running a→b.
    const sides: FaceSide[] = runs.map((r) => {
      const e = edges[r.edge];
      const points = Array.from({ length: r.count + 1 }, (_, k) => netPolygon[(r.start + k) % netPolygon.length]);
      let length = 0;
      for (let k = 0; k < points.length - 1; k++) length += dist(points[k], points[k + 1]);
      return { wallId: e.wallId, side: e.from === wallA.get(e.wallId) ? "left" : "right", length, points };
    });
    faces.push({ polygon, netPolygon, grossArea: gross, netArea, perimeter: perimeter(netPolygon), wallIds: [...new Set(loop.map((i) => edges[i].wallId))], sides });
  }
  return faces;
}

function angleOf(pts: Vec[]): number {
  const a = pts[0];
  const b = pts[1];
  return Math.atan2(b.y - a.y, b.x - a.x);
}

export interface RoomInfo {
  room: Room;
  wallIds: Id[];
  sides: FaceSide[];
  polygon: Vec[];
  netPolygon: Vec[];
  grossArea: number;
  netArea: number;
  perimeter: number;
  /** Where the name label is drawn (the automatic spot, moved by the room's labelOffset). */
  label: Vec;
  /** The automatic label spot, before the user's offset. */
  labelBase: Vec;
}

/** Automatic label spot plus the user's offset, as long as that stays inside the room. */
function placeLabel(room: Room, poly: Vec[]): { label: Vec; labelBase: Vec } {
  const labelBase = interiorPoint(poly);
  const o = room.labelOffset;
  const moved = o ? { x: labelBase.x + o.x, y: labelBase.y + o.y } : null;
  return { labelBase, label: moved && pointInPolygon(moved, poly) ? moved : labelBase };
}

/** Rooms of a level with their geometry (auto rooms matched to detected faces). */
export function levelRooms(plan: Plan, levelId: Id, faces = detectFaces(plan, levelId)): RoomInfo[] {
  const out: RoomInfo[] = [];
  const used = new Set<number>();
  for (const room of plan.rooms) {
    if (room.levelId !== levelId) continue;
    if (room.source === "manual" && room.polygon && room.polygon.length >= 3) {
      const a = area(room.polygon);
      out.push({ room, wallIds: [], sides: [], polygon: room.polygon, netPolygon: room.polygon, grossArea: a, netArea: a, perimeter: perimeter(room.polygon), ...placeLabel(room, room.polygon) });
      continue;
    }
    if (!room.anchor) continue;
    const idx = faces.findIndex((f, i) => !used.has(i) && pointInPolygon(room.anchor!, f.polygon));
    if (idx < 0) continue;
    used.add(idx);
    const f = faces[idx];
    out.push({ room, ...f, ...placeLabel(room, f.netPolygon) });
  }
  return out;
}

/**
 * Keep auto rooms in sync with the detected faces of every level:
 * existing rooms keep their id/name/material when their anchor still falls inside a face;
 * new faces get new rooms; rooms whose face disappeared are removed.
 */
export function syncRooms(plan: Plan, defaultName: (n: number) => string) {
  const next: Room[] = plan.rooms.filter((r) => r.source === "manual");
  for (const level of plan.levels) {
    const faces = detectFaces(plan, level.id);
    const autos = plan.rooms.filter((r) => r.levelId === level.id && r.source === "auto" && r.anchor);
    const taken = new Set<Id>();
    const usedNames = new Set(plan.rooms.filter((r) => r.levelId === level.id).map((r) => r.name));
    let counter = 0;
    // Pass 1: the room's anchor is still inside the face.
    const matches = faces.map((f) => {
      const m = autos.find((r) => !taken.has(r.id) && pointInPolygon(r.anchor!, f.polygon));
      if (m) taken.add(m.id);
      return m;
    });
    // Pass 2: the face moved away from its anchor (e.g. walls dragged) — take the nearest leftover room.
    faces.forEach((f, i) => {
      if (matches[i]) return;
      const c = interiorPoint(f.netPolygon);
      const limit = Math.max(3, 1.5 * Math.sqrt(f.grossArea));
      let best: Room | undefined;
      let bestD = limit;
      for (const r of autos) {
        if (taken.has(r.id)) continue;
        const d = Math.hypot(r.anchor!.x - c.x, r.anchor!.y - c.y);
        if (d < bestD) { bestD = d; best = r; }
      }
      if (best) { taken.add(best.id); matches[i] = best; }
    });
    for (const [i, f] of faces.entries()) {
      const match = matches[i];
      const anchor = interiorPoint(f.netPolygon);
      if (match) {
        taken.add(match.id);
        next.push({ ...match, anchor });
      } else {
        do counter += 1;
        while (usedNames.has(defaultName(counter)));
        usedNames.add(defaultName(counter));
        next.push({
          id: uid("r"),
          levelId: level.id,
          name: defaultName(counter),
          source: "auto",
          anchor,
          floorMaterialId: firstMaterial(plan, "floor")?.id ?? "",
          ceilingMaterialId: firstMaterial(plan, "ceiling")?.id ?? null,
        });
      }
    }
  }
  plan.rooms = next;
}

export type MergeResult = { ok: true; roomId: Id } | { ok: false; reason: "needTwo" | "manual" | "levels" | "notAdjacent" };

/**
 * Merge detected rooms into one by removing the walls they share.
 * The largest room keeps its id, name and floor; the others are dropped.
 * Straight walls left in a line where a divider was removed are joined back into one wall.
 */
export function mergeRooms(plan: Plan, roomIds: Id[]): MergeResult {
  const rooms = plan.rooms.filter((r) => roomIds.includes(r.id));
  if (rooms.length < 2) return { ok: false, reason: "needTwo" };
  if (rooms.some((r) => r.source !== "auto")) return { ok: false, reason: "manual" };
  const levelId = rooms[0].levelId;
  if (rooms.some((r) => r.levelId !== levelId)) return { ok: false, reason: "levels" };
  const infos = levelRooms(plan, levelId).filter((i) => roomIds.includes(i.room.id));
  if (infos.length !== rooms.length) return { ok: false, reason: "notAdjacent" };

  // Shared walls between selected rooms, and connectivity of the selection.
  const shared = new Set<Id>();
  const parent = infos.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (let i = 0; i < infos.length; i++)
    for (let j = i + 1; j < infos.length; j++) {
      const common = infos[i].wallIds.filter((w) => infos[j].wallIds.includes(w));
      if (common.length) {
        common.forEach((w) => shared.add(w));
        parent[find(i)] = find(j);
      }
    }
  if (new Set(infos.map((_, i) => find(i))).size > 1) return { ok: false, reason: "notAdjacent" };

  const keep = [...infos].sort((a, b) => b.netArea - a.netArea)[0].room.id;
  const touched = new Set<Id>();
  for (const id of shared) {
    const w = plan.walls.find((x) => x.id === id);
    if (!w) continue;
    touched.add(w.a);
    touched.add(w.b);
    deleteWall(plan, id);
  }
  plan.rooms = plan.rooms.filter((r) => r.id === keep || !roomIds.includes(r.id));
  for (const n of touched) if (canJoinAtNode(plan, n)) joinWallsAtNode(plan, n);
  return { ok: true, roomId: keep };
}
