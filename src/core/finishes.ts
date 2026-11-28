import type { Id, Plan, Vec, Wall, WallFinish, WallSide } from "./types";
import { add, dist, norm, perp, scale, sub } from "./geometry";
import { isCurved, nodeDegree, wallEnds, wallLength, wallOpenings, wallPoints } from "./plan";
import { levelRooms, type RoomInfo } from "./rooms";

export const PAINT_ONLY: WallFinish = { materialId: null, height: null };
export const SIDES: WallSide[] = ["left", "right"];

/** One face of one wall, with the finish that applies to it and where that finish comes from. */
export interface WallFace {
  wallId: Id;
  side: WallSide;
  /** Room on this side, if any. */
  roomId: Id | null;
  /** Face length: the inner surface inside a room, the centerline elsewhere. */
  length: number;
  /** The room's finish (what the face gets without an override). */
  roomFinish: WallFinish;
  /** Override set on the wall for this side. */
  override: WallFinish | undefined;
  /** The finish that applies. */
  finish: WallFinish;
  /** Inner surface polyline when the face looks into a room. */
  points: Vec[] | null;
  /** Outdoors: no room on this side, or a room open to the sky. Gets exterior paint. */
  outdoor: boolean;
}

export const faceKey = (wallId: Id, side: WallSide) => `${wallId}:${side}`;

export const sameFinish = (a: WallFinish | undefined, b: WallFinish | undefined) =>
  (a?.materialId ?? null) === (b?.materialId ?? null) && (a?.materialId == null || (a?.height ?? null) === (b?.height ?? null));

/** Every wall face of a level with its resolved finish. */
export function levelFaces(plan: Plan, levelId: Id, rooms: RoomInfo[] = levelRooms(plan, levelId)): WallFace[] {
  const bySide = new Map<string, { room: RoomInfo; length: number; points: Vec[] }>();
  for (const r of rooms)
    for (const s of r.sides) {
      const key = faceKey(s.wallId, s.side);
      const cur = bySide.get(key);
      // A wall standing loose inside a room has both its sides (and possibly several runs) in it.
      if (cur) { cur.length += s.length; cur.points = [...cur.points, ...s.points]; }
      else bySide.set(key, { room: r, length: s.length, points: s.points });
    }
  const out: WallFace[] = [];
  for (const w of plan.walls) {
    if (w.levelId !== levelId) continue;
    for (const side of SIDES) {
      const hit = bySide.get(faceKey(w.id, side));
      const roomFinish = hit?.room.room.wallFinish ?? PAINT_ONLY;
      const override = w.finishes?.[side];
      out.push({
        wallId: w.id,
        side,
        roomId: hit?.room.room.id ?? null,
        length: hit ? hit.length : wallLength(plan, w),
        roomFinish,
        override,
        finish: override ?? roomFinish,
        points: hit?.points ?? null,
        outdoor: !hit || !!hit.room.room.open,
      });
    }
  }
  return out;
}

/** Height actually covered by the finish on a wall of height H. */
export const finishHeight = (f: WallFinish, H: number) => (f.materialId ? Math.min(H, Math.max(0, f.height ?? H)) : 0);

/**
 * Areas of one wall face: the finished band from the floor up and the painted part above it,
 * both without the doors and windows that fall in them.
 */
export function faceAreas(plan: Plan, w: Wall, face: Pick<WallFace, "length" | "finish">): { finish: number; paint: number } {
  const H = w.height;
  const th = finishHeight(face.finish, H);
  let fin = face.length * th;
  let paint = face.length * (H - th);
  const min = plan.settings.deductOpeningsMinArea;
  for (const o of wallOpenings(plan, w.id)) {
    const bottom = o.sill;
    const top = Math.min(H, o.sill + o.height);
    if (o.width * (top - bottom) < min) continue;
    fin -= o.width * Math.max(0, Math.min(th, top) - Math.max(0, bottom));
    paint -= o.width * Math.max(0, Math.min(H, top) - Math.max(th, bottom));
  }
  return { finish: Math.max(0, fin), paint: Math.max(0, paint) };
}

// ---------------------------------------------------------------------------
// Geometry of the finished band (for the 2D and 3D views)
// ---------------------------------------------------------------------------

/** A rectangle on a wall face: along the wall from s0 to s1, from z0 to z1 above the floor. */
export interface FaceRect {
  s0: number;
  s1: number;
  z0: number;
  z1: number;
}

/** Subtract the openings from the band [s0, s1] × [0, th] of a straight wall. */
export function bandRects(plan: Plan, w: Wall, s0: number, s1: number, th: number): FaceRect[] {
  if (th <= 1e-6 || s1 - s0 <= 1e-6) return [];
  const holes = wallOpenings(plan, w.id)
    .map((o) => ({ s0: o.offset - o.width / 2, s1: o.offset + o.width / 2, z0: o.sill, z1: Math.min(w.height, o.sill + o.height) }))
    .filter((h) => h.z0 < th && h.s1 > s0 && h.s0 < s1);
  const cuts = [...new Set([s0, s1, ...holes.flatMap((h) => [h.s0, h.s1])])].filter((x) => x >= s0 && x <= s1).sort((a, b) => a - b);
  const out: FaceRect[] = [];
  for (let i = 0; i < cuts.length - 1; i++) {
    const a = cuts[i];
    const b = cuts[i + 1];
    if (b - a < 1e-6) continue;
    const mid = (a + b) / 2;
    const over = holes.filter((h) => h.s0 < mid && h.s1 > mid).sort((p, q) => p.z0 - q.z0);
    let z = 0;
    for (const h of over) {
      if (h.z0 > z + 1e-6) out.push({ s0: a, s1: b, z0: z, z1: Math.min(h.z0, th) });
      z = Math.max(z, h.z1);
      if (z >= th) break;
    }
    if (z < th - 1e-6) out.push({ s0: a, s1: b, z0: z, z1: th });
  }
  return out;
}

/** Points along a wall face, offset from the centerline by `offset` toward the side. */
export function facePolyline(plan: Plan, w: Wall, side: WallSide, offset: number): Vec[] {
  const pts = wallPoints(plan, w);
  const sign = side === "left" ? 1 : -1;
  return pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    return add(p, scale(perp(norm(sub(b, a))), sign * offset));
  });
}

/**
 * The stretch of a straight wall covered by a face: trimmed at the room's corners when the face looks
 * into a room, otherwise extended at connected ends so outside corners close.
 */
export function faceSpan(plan: Plan, w: Wall, face: Pick<WallFace, "points">): [number, number] {
  const [a, b] = wallEnds(plan, w);
  const L = dist(a, b);
  if (face.points && face.points.length >= 2) {
    const u = norm(sub(b, a));
    const ss = face.points.map((p) => (p.x - a.x) * u.x + (p.y - a.y) * u.y);
    return [Math.max(-w.thickness, Math.min(...ss)), Math.min(L + w.thickness, Math.max(...ss))];
  }
  const h = w.thickness / 2;
  return [nodeDegree(plan, w.a) > 1 ? -h : 0, L + (nodeDegree(plan, w.b) > 1 ? h : 0)];
}

/** Rectangles of the finished band on a face (straight walls) or the full band (curved walls). */
export function faceBand(plan: Plan, w: Wall, face: WallFace): FaceRect[] {
  const th = finishHeight(face.finish, w.height);
  if (!th) return [];
  if (isCurved(w)) return [{ s0: 0, s1: wallLength(plan, w), z0: 0, z1: th }];
  const [s0, s1] = faceSpan(plan, w, face);
  return bandRects(plan, w, s0, s1, th);
}
