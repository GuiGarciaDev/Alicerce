import type { DoorStyle, Id, Level, Material, Opening, Plan, PlanNode, Vec, Wall } from "./types";
import { curveLength, curvePoints, dist, projectOnSegment, segmentIntersection } from "./geometry";

let counter = 0;
export function uid(prefix = "id"): Id {
  counter = (counter + 1) % 1e6;
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}${counter.toString(36)}`;
}

/** Distance under which two points are considered the same node (meters). */
export const NODE_EPS = 0.01;

export function defaultMaterials(): Material[] {
  return [
    { id: "mat_floor_ceramic", category: "floor", nameKey: "mat.floorCeramic", unit: "m2", price: 56, waste: 10, color: "#d8cfc4" },
    { id: "mat_floor_porcelain", category: "floor", nameKey: "mat.floorPorcelain", unit: "m2", price: 110, waste: 10, color: "#e9e6e1" },
    { id: "mat_floor_laminate", category: "floor", nameKey: "mat.floorLaminate", unit: "m2", price: 90, waste: 8, color: "#c9a27a" },
    { id: "mat_floor_cement", category: "floor", nameKey: "mat.floorCement", unit: "m2", price: 70, waste: 5, color: "#b9b9b6" },
    { id: "mat_wall_brick", category: "wall", nameKey: "mat.wallBrick", unit: "m2", price: 85, waste: 5, color: "#f2f2f0" },
    { id: "mat_wall_block", category: "wall", nameKey: "mat.wallBlock", unit: "m2", price: 95, waste: 5, color: "#e4e4e2" },
    { id: "mat_wall_drywall", category: "wall", nameKey: "mat.wallDrywall", unit: "m2", price: 120, waste: 5, color: "#fafafa" },
    ...defaultFinishMaterials(),
    { id: "mat_paint_acrylic", category: "paint", nameKey: "mat.paintAcrylic", unit: "m2", price: 25, waste: 0, color: "#ffffff" },
    { ...EXTERIOR_PAINT },
    ...defaultCeilingMaterials(),
    ...defaultRoofMaterials(),
    { id: "mat_door_wood", category: "door", nameKey: "mat.doorWood", unit: "un", price: 650, waste: 0, color: "#8a6a4f" },
    { ...GLASS_DOOR },
    { id: "mat_window_alu", category: "window", nameKey: "mat.windowAlu", unit: "un", price: 900, waste: 0, color: "#9fc6e6" },
  ];
}

export function defaultFinishMaterials(): Material[] {
  return [
    { id: "mat_finish_ceramic", category: "finish", nameKey: "mat.finishCeramic", unit: "m2", price: 60, waste: 10, color: "#cfe0e6" },
    { id: "mat_finish_porcelain", category: "finish", nameKey: "mat.finishPorcelain", unit: "m2", price: 120, waste: 10, color: "#ddd5c8" },
    { id: "mat_finish_stone", category: "finish", nameKey: "mat.finishStone", unit: "m2", price: 180, waste: 12, color: "#b5aa98" },
  ];
}

const GLASS_DOOR: Material = { id: "mat_door_glass", category: "door", nameKey: "mat.doorGlass", unit: "un", price: 1800, waste: 0, color: "#a9cfe0", glass: true };

const EXTERIOR_PAINT: Material = { id: "mat_paint_exterior", category: "paint", nameKey: "mat.paintExterior", unit: "m2", price: 32, waste: 0, color: "#efe9dd" };

export function defaultCeilingMaterials(): Material[] {
  return [
    { id: "mat_ceiling_slab", category: "ceiling", nameKey: "mat.ceilingSlab", unit: "m2", price: 45, waste: 5, color: "#f7f7f5" },
    { id: "mat_ceiling_plaster", category: "ceiling", nameKey: "mat.ceilingPlaster", unit: "m2", price: 75, waste: 8, color: "#fbfbfb" },
    { id: "mat_ceiling_pvc", category: "ceiling", nameKey: "mat.ceilingPvc", unit: "m2", price: 60, waste: 10, color: "#f1f1ee" },
  ];
}

export function defaultRoofMaterials(): Material[] {
  return [
    { id: "mat_roof_ceramic", category: "roof", nameKey: "mat.roofCeramic", unit: "m2", price: 180, waste: 10, color: "#b5653f" },
    { id: "mat_roof_fiber", category: "roof", nameKey: "mat.roofFiber", unit: "m2", price: 110, waste: 10, color: "#a9aaa5" },
    { id: "mat_roof_metal", category: "roof", nameKey: "mat.roofMetal", unit: "m2", price: 160, waste: 5, color: "#8b9196" },
    { id: "mat_roof_slab", category: "roof", nameKey: "mat.roofSlab", unit: "m2", price: 140, waste: 5, color: "#9c9c98" },
  ];
}

export const DEFAULT_ROOF = { materialId: "mat_roof_ceramic", slope: 35, overhang: 0.5 };

/** Bring plans saved by older versions up to date (in place). */
export function upgradePlan(plan: Plan): Plan {
  const insertBefore = (category: Material["category"], items: Material[]) => {
    const i = plan.materials.findIndex((m) => m.category === category);
    plan.materials.splice(i < 0 ? plan.materials.length : i, 0, ...items);
  };
  if (!plan.materials.some((m) => m.category === "finish")) insertBefore("paint", defaultFinishMaterials());
  if (!plan.materials.some((m) => m.category === "ceiling")) insertBefore("door", defaultCeilingMaterials());
  if (!plan.materials.some((m) => m.category === "roof")) insertBefore("door", defaultRoofMaterials());
  if (plan.settings.exteriorPaintMaterialId === undefined) {
    if (!plan.materials.some((m) => m.id === EXTERIOR_PAINT.id)) {
      const lastPaint = plan.materials.map((m) => m.category).lastIndexOf("paint");
      plan.materials.splice(lastPaint < 0 ? plan.materials.length : lastPaint + 1, 0, { ...EXTERIOR_PAINT });
    }
    plan.settings.exteriorPaintMaterialId = EXTERIOR_PAINT.id;
  }
  if (!plan.materials.some((m) => m.id === GLASS_DOOR.id)) {
    const lastDoor = plan.materials.map((m) => m.category).lastIndexOf("door");
    plan.materials.splice(lastDoor < 0 ? plan.materials.length : lastDoor + 1, 0, { ...GLASS_DOOR });
  }
  if (!plan.notes) plan.notes = [];
  if (!plan.settings.roof) plan.settings.roof = { ...DEFAULT_ROOF, materialId: plan.materials.some((m) => m.id === DEFAULT_ROOF.materialId) ? DEFAULT_ROOF.materialId : null };
  // Rooms from before ceilings existed get the first ceiling material.
  const ceiling = firstMaterial(plan, "ceiling")?.id ?? null;
  for (const r of plan.rooms) if (r.ceilingMaterialId === undefined && !r.open) r.ceilingMaterialId = ceiling;
  return plan;
}

export function createLevel(name: string, elevation: number, height = 2.8): Level {
  return { id: uid("lvl"), name, elevation, height, visible: true };
}

export function createPlan(name = "Nova planta", levelName = "Térreo"): Plan {
  return {
    schemaVersion: 1,
    name,
    levels: [createLevel(levelName, 0)],
    nodes: [],
    walls: [],
    openings: [],
    rooms: [],
    notes: [],
    materials: defaultMaterials(),
    settings: {
      currency: "BRL",
      gridSnap: 0.05,
      defaultWallThickness: 0.15,
      deductOpeningsMinArea: 0,
      paintMaterialId: "mat_paint_acrylic",
      exteriorPaintMaterialId: EXTERIOR_PAINT.id,
      roof: { ...DEFAULT_ROOF },
    },
  };
}

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

export const nodeById = (plan: Plan, id: Id) => plan.nodes.find((n) => n.id === id);
export const wallById = (plan: Plan, id: Id) => plan.walls.find((w) => w.id === id);
export const materialById = (plan: Plan, id: Id | null | undefined) =>
  id ? plan.materials.find((m) => m.id === id) : undefined;
export const firstMaterial = (plan: Plan, category: Material["category"]) =>
  plan.materials.find((m) => m.category === category);

export function wallEnds(plan: Plan, w: Wall): [Vec, Vec] {
  const a = nodeById(plan, w.a)!;
  const b = nodeById(plan, w.b)!;
  return [a, b];
}

export function wallPoints(plan: Plan, w: Wall): Vec[] {
  const [a, b] = wallEnds(plan, w);
  return curvePoints(a, b, w.bulge);
}

export function wallLength(plan: Plan, w: Wall): number {
  const [a, b] = wallEnds(plan, w);
  return curveLength(a, b, w.bulge);
}

export const isCurved = (w: Wall) => Math.abs(w.bulge) > 1e-6;

export function nodeDegree(plan: Plan, nodeId: Id): number {
  return plan.walls.reduce((n, w) => n + (w.a === nodeId ? 1 : 0) + (w.b === nodeId ? 1 : 0), 0);
}

export const levelWalls = (plan: Plan, levelId: Id) => plan.walls.filter((w) => w.levelId === levelId);
export const levelNodes = (plan: Plan, levelId: Id) => plan.nodes.filter((n) => n.levelId === levelId);
export const wallOpenings = (plan: Plan, wallId: Id) => plan.openings.filter((o) => o.wallId === wallId);

/** Levels sorted by elevation, lowest first. */
export const sortedLevels = (plan: Plan) => [...plan.levels].sort((a, b) => a.elevation - b.elevation);

export function levelBelow(plan: Plan, levelId: Id): Level | undefined {
  const s = sortedLevels(plan);
  const i = s.findIndex((l) => l.id === levelId);
  return i > 0 ? s[i - 1] : undefined;
}

// ---------------------------------------------------------------------------
// Mutations (operate in place — use with immer drafts or cloned plans)
// ---------------------------------------------------------------------------

function findNodeAt(plan: Plan, levelId: Id, p: Vec, eps = NODE_EPS): PlanNode | undefined {
  let best: PlanNode | undefined;
  let bestD = eps;
  for (const n of plan.nodes) {
    if (n.levelId !== levelId) continue;
    const d = dist(n, p);
    if (d <= bestD) {
      best = n;
      bestD = d;
    }
  }
  return best;
}

function createNode(plan: Plan, levelId: Id, p: Vec): PlanNode {
  const n: PlanNode = { id: uid("n"), levelId, x: p.x, y: p.y };
  plan.nodes.push(n);
  return n;
}

const copyFinishes = (w: Wall): Wall["finishes"] =>
  w.finishes ? Object.fromEntries(Object.entries(w.finishes).map(([k, f]) => [k, f && { ...f }])) : undefined;

/**
 * Split a straight wall at point p (assumed on the wall).
 * The original wall keeps its id for the a→p part; openings are redistributed.
 */
export function splitWall(plan: Plan, wallId: Id, p: Vec): PlanNode {
  const w = wallById(plan, wallId)!;
  const [a] = wallEnds(plan, w);
  const existing = findNodeAt(plan, w.levelId, p);
  if (existing && (existing.id === w.a || existing.id === w.b)) return existing;
  const node = existing ?? createNode(plan, w.levelId, p);
  const d = dist(a, node);
  const second: Wall = { ...w, id: uid("w"), a: node.id, b: w.b };
  if (w.finishes) second.finishes = copyFinishes(w);
  w.b = node.id;
  plan.walls.push(second);
  for (const o of plan.openings) {
    if (o.wallId !== w.id) continue;
    if (o.offset > d) {
      o.wallId = second.id;
      o.offset -= d;
    }
  }
  return node;
}

/** Find or create a node at p, splitting a straight wall if p lies on one. */
export function ensureNode(plan: Plan, levelId: Id, p: Vec): PlanNode {
  const found = findNodeAt(plan, levelId, p);
  if (found) return found;
  for (const w of plan.walls) {
    if (w.levelId !== levelId || isCurved(w)) continue;
    const [a, b] = wallEnds(plan, w);
    const pr = projectOnSegment(p, a, b);
    if (pr.d < NODE_EPS && pr.t > 0 && pr.t < 1) return splitWall(plan, w.id, pr.point);
  }
  return createNode(plan, levelId, p);
}

function wallBetween(plan: Plan, a: Id, b: Id): Wall | undefined {
  return plan.walls.find((w) => (w.a === a && w.b === b) || (w.a === b && w.b === a));
}

export interface WallSpec {
  thickness: number;
  height: number;
  materialId: Id;
  bulge?: number;
}

/**
 * Add a wall from p to q on a level.
 * Straight walls are split at every crossing with other straight walls, and at any
 * existing node lying on them, so the wall graph stays planar (needed for room detection).
 * Returns the ids of the created walls.
 */
export function addWall(plan: Plan, levelId: Id, p: Vec, q: Vec, spec: WallSpec): Id[] {
  if (dist(p, q) < NODE_EPS * 2) return [];
  const bulge = spec.bulge ?? 0;
  const na = ensureNode(plan, levelId, p);
  const nb = ensureNode(plan, levelId, q);
  if (na.id === nb.id) return [];

  const make = (a: Id, b: Id, bul: number): Id | null => {
    if (a === b) return null;
    if (bul === 0 && wallBetween(plan, a, b)) return null;
    const w: Wall = { id: uid("w"), levelId, a, b, bulge: bul, thickness: spec.thickness, height: spec.height, materialId: spec.materialId };
    plan.walls.push(w);
    return w.id;
  };

  if (bulge !== 0) {
    const id = make(na.id, nb.id, bulge);
    return id ? [id] : [];
  }

  const A: Vec = { x: na.x, y: na.y };
  const B: Vec = { x: nb.x, y: nb.y };
  const stops: { t: number; node: PlanNode }[] = [
    { t: 0, node: na },
    { t: 1, node: nb },
  ];

  // Crossings with existing straight walls.
  const walls = plan.walls.filter((w) => w.levelId === levelId && !isCurved(w));
  for (const w of walls) {
    if (w.a === na.id || w.b === na.id || w.a === nb.id || w.b === nb.id) continue;
    const [c, d] = wallEnds(plan, w);
    const hit = segmentIntersection(A, B, c, d);
    if (!hit || hit.t <= 1e-6 || hit.t >= 1 - 1e-6) continue;
    const node = hit.u <= 1e-6 ? nodeById(plan, w.a)! : hit.u >= 1 - 1e-6 ? nodeById(plan, w.b)! : splitWall(plan, w.id, hit.point);
    stops.push({ t: hit.t, node });
  }
  // Existing nodes lying on the new segment (e.g. T-junctions).
  for (const n of plan.nodes) {
    if (n.levelId !== levelId || stops.some((s) => s.node.id === n.id)) continue;
    const pr = projectOnSegment(n, A, B);
    if (pr.d < NODE_EPS && pr.t > 1e-6 && pr.t < 1 - 1e-6) stops.push({ t: pr.t, node: n });
  }

  stops.sort((s, t) => s.t - t.t);
  const ids: Id[] = [];
  for (let i = 0; i + 1 < stops.length; i++) {
    const id = make(stops[i].node.id, stops[i + 1].node.id, 0);
    if (id) ids.push(id);
  }
  return ids;
}

export function removeOrphanNodes(plan: Plan) {
  const used = new Set<Id>();
  for (const w of plan.walls) {
    used.add(w.a);
    used.add(w.b);
  }
  plan.nodes = plan.nodes.filter((n) => used.has(n.id));
}

export function deleteWall(plan: Plan, wallId: Id) {
  plan.walls = plan.walls.filter((w) => w.id !== wallId);
  plan.openings = plan.openings.filter((o) => o.wallId !== wallId);
  removeOrphanNodes(plan);
}

/** After moving a node: merge it into another node it now overlaps, dropping degenerate walls. */
export function mergeNodeIfOverlapping(plan: Plan, nodeId: Id) {
  const n = nodeById(plan, nodeId);
  if (!n) return;
  const other = plan.nodes.find((m) => m.id !== n.id && m.levelId === n.levelId && dist(m, n) < NODE_EPS * 3);
  if (!other) return;
  for (const w of plan.walls) {
    if (w.a === n.id) w.a = other.id;
    if (w.b === n.id) w.b = other.id;
  }
  // Remove zero-length and duplicate straight walls.
  const seen = new Set<string>();
  const removed = new Set<Id>();
  plan.walls = plan.walls.filter((w) => {
    if (w.a === w.b) {
      removed.add(w.id);
      return false;
    }
    if (!isCurved(w)) {
      const key = [w.a, w.b].sort().join("|");
      if (seen.has(key)) {
        removed.add(w.id);
        return false;
      }
      seen.add(key);
    }
    return true;
  });
  plan.openings = plan.openings.filter((o) => !removed.has(o.wallId));
  removeOrphanNodes(plan);
}

export function deleteLevel(plan: Plan, levelId: Id) {
  if (plan.levels.length <= 1) return;
  const wallIds = new Set(plan.walls.filter((w) => w.levelId === levelId).map((w) => w.id));
  plan.levels = plan.levels.filter((l) => l.id !== levelId);
  plan.walls = plan.walls.filter((w) => !wallIds.has(w.id));
  plan.openings = plan.openings.filter((o) => !wallIds.has(o.wallId));
  plan.nodes = plan.nodes.filter((n) => n.levelId !== levelId);
  plan.rooms = plan.rooms.filter((r) => r.levelId !== levelId);
  if (plan.notes) plan.notes = plan.notes.filter((n) => n.levelId !== levelId);
}

// ---------------------------------------------------------------------------
// Openings
// ---------------------------------------------------------------------------

/** Default sizes. `minWidth` is how far a new opening may shrink to fit a short wall or a gap. */
export const OPENING_DEFAULTS = {
  door: { width: 0.8, height: 2.1, sill: 0, minWidth: 0.6 },
  window: { width: 1.2, height: 1.2, sill: 1.0, minWidth: 0.4 },
} as const;

/** Usual width for each door style, used when the style changes. */
export const DOOR_STYLE_WIDTH: Record<DoorStyle, number> = { swing: 0.8, double: 1.4, sliding: 1.6 };

/** Clearance kept between an opening and the wall ends / other openings (m). */
export const OPENING_MARGIN = 0.05;

/**
 * Clearance at one end of a wall: walls meeting there take up half their thickness of it,
 * so an opening never cuts into the wall at the corner.
 */
function endMargin(plan: Plan, wall: Wall, nodeId: Id): number {
  let t = 0;
  for (const w of plan.walls) if (w.id !== wall.id && (w.a === nodeId || w.b === nodeId)) t = Math.max(t, w.thickness / 2);
  return t + OPENING_MARGIN;
}

/** Free stretches of a wall (start, end along it) where an opening can go. */
function freeSpans(plan: Plan, wall: Wall, ignoreId?: Id): [number, number][] {
  const L = wallLength(plan, wall);
  let spans: [number, number][] = [[endMargin(plan, wall, wall.a), L - endMargin(plan, wall, wall.b)]];
  for (const o of plan.openings) {
    if (o.wallId !== wall.id || o.id === ignoreId) continue;
    const lo = o.offset - o.width / 2 - OPENING_MARGIN;
    const hi = o.offset + o.width / 2 + OPENING_MARGIN;
    spans = spans.flatMap(([a, b]): [number, number][] => [[a, Math.min(b, lo)], [Math.max(a, hi), b]]).filter(([a, b]) => b - a > 1e-6);
  }
  return spans;
}

/**
 * Place an opening near `offset`, shrinking it (down to `minWidth`) when the free stretch under
 * the cursor is shorter than `width`. Returns null when it can't fit.
 */
export function fitOpening(plan: Plan, wall: Wall, width: number, offset: number, minWidth = width, ignoreId?: Id): { offset: number; width: number } | null {
  if (isCurved(wall)) return null;
  const span = freeSpans(plan, wall, ignoreId).find(([a, b]) => offset >= a && offset <= b);
  if (!span) return null;
  const w = Math.min(width, span[1] - span[0]);
  if (w < minWidth - 1e-9) return null;
  return { width: w, offset: Math.max(span[0] + w / 2, Math.min(span[1] - w / 2, offset)) };
}

/** Clamp an opening center so the opening fits inside its wall. Returns null if it can't fit. */
export function fitOpeningOffset(plan: Plan, wall: Wall, width: number, offset: number, ignoreId?: Id): number | null {
  if (isCurved(wall)) return null;
  const L = wallLength(plan, wall);
  const lo = endMargin(plan, wall, wall.a) + width / 2;
  const hi = L - endMargin(plan, wall, wall.b) - width / 2;
  if (hi < lo) return null;
  let off = Math.max(lo, Math.min(hi, offset));
  const others = plan.openings.filter((o) => o.wallId === wall.id && o.id !== ignoreId);
  for (const o of others) {
    const minGap = (o.width + width) / 2 + OPENING_MARGIN;
    if (Math.abs(o.offset - off) < minGap) return null;
  }
  return off;
}

export function addOpening(plan: Plan, wallId: Id, type: Opening["type"], offset: number): Id | null {
  const wall = wallById(plan, wallId);
  if (!wall) return null;
  const d = OPENING_DEFAULTS[type];
  const fit = fitOpening(plan, wall, d.width, offset, d.minWidth);
  if (!fit) return null;
  const mat = firstMaterial(plan, type);
  const o: Opening = {
    id: uid("o"),
    wallId,
    type,
    offset: fit.offset,
    width: fit.width,
    height: Math.min(d.height, wall.height - 0.05),
    sill: d.sill,
    flip: false,
    materialId: mat?.id ?? "",
  };
  plan.openings.push(o);
  return o.id;
}

/**
 * Keep openings attached to their wall after any edit:
 * - if a wall kept its two nodes but changed length (a node was dragged), openings keep their
 *   relative position along it;
 * - openings are always clamped inside their wall (shrunk if the wall got too short);
 * - openings whose wall disappeared, became curved, or is too short are removed.
 */
export function normalizeOpenings(prev: Plan, plan: Plan) {
  const MIN_W = 0.3;
  const keep: Opening[] = [];
  for (const o of plan.openings) {
    const w = wallById(plan, o.wallId);
    if (!w || isCurved(w)) continue;
    const L = wallLength(plan, w);
    const pw = wallById(prev, o.wallId);
    if (pw && pw.a === w.a && pw.b === w.b && nodeById(prev, pw.a) && nodeById(prev, pw.b)) {
      const L0 = wallLength(prev, pw);
      if (L0 > 1e-9 && Math.abs(L0 - L) > 1e-9) o.offset *= L / L0;
    }
    const maxW = L - 2 * OPENING_MARGIN;
    if (maxW < MIN_W) continue;
    if (o.width > maxW) o.width = maxW;
    const half = o.width / 2 + OPENING_MARGIN;
    o.offset = Math.max(half, Math.min(L - half, o.offset));
    // A lowered wall pulls its doors and windows down with it.
    if (o.sill > w.height - 0.3) o.sill = Math.max(0, w.height - 0.3);
    if (o.sill + o.height > w.height) o.height = Math.max(0.1, w.height - o.sill);
    keep.push(o);
  }
  if (keep.length !== plan.openings.length) plan.openings = keep;
}

/** Split a straight wall into two equal halves. Returns the new middle node id. */
export function splitWallInHalf(plan: Plan, wallId: Id): Id | null {
  const w = wallById(plan, wallId);
  if (!w || isCurved(w)) return null;
  const [a, b] = wallEnds(plan, w);
  return splitWall(plan, w.id, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }).id;
}

/** Two straight walls meet at this node, in a straight line, and nothing else does. */
export function canJoinAtNode(plan: Plan, nodeId: Id): [Wall, Wall] | null {
  const ws = plan.walls.filter((w) => w.a === nodeId || w.b === nodeId);
  if (ws.length !== 2 || ws.some(isCurved)) return null;
  const n = nodeById(plan, nodeId)!;
  const far = (w: Wall) => nodeById(plan, w.a === nodeId ? w.b : w.a)!;
  const d1 = { x: far(ws[0]).x - n.x, y: far(ws[0]).y - n.y };
  const d2 = { x: far(ws[1]).x - n.x, y: far(ws[1]).y - n.y };
  const l1 = Math.hypot(d1.x, d1.y);
  const l2 = Math.hypot(d2.x, d2.y);
  const cosang = (d1.x * d2.x + d1.y * d2.y) / (l1 * l2);
  return cosang < -0.9995 ? [ws[0], ws[1]] : null; // ~180°
}

/** Replace two collinear walls meeting at a node by one wall, keeping their doors and windows. */
export function joinWallsAtNode(plan: Plan, nodeId: Id): Id | null {
  const pair = canJoinAtNode(plan, nodeId);
  if (!pair) return null;
  const [w1, w2] = pair.map((w) => wallById(plan, w.id)!);
  const L1 = wallLength(plan, w1);
  const L2 = wallLength(plan, w2);
  const x = w1.a === nodeId ? w1.b : w1.a;
  const y = w2.a === nodeId ? w2.b : w2.a;
  // A door on a wall that now runs the other way is mirrored, so it keeps opening the same way.
  const mirror = (o: Opening) => {
    if (o.type !== "door") return;
    o.flip = !o.flip;
    o.hingeEnd = !o.hingeEnd;
  };
  for (const o of plan.openings) {
    if (o.wallId === w1.id && w1.a === nodeId) {
      o.offset = L1 - o.offset;
      mirror(o);
    }
    if (o.wallId === w2.id) {
      o.offset = L1 + (w2.a === nodeId ? o.offset : L2 - o.offset);
      if (w2.a !== nodeId) mirror(o);
      o.wallId = w1.id;
    }
  }
  // The joined wall runs x→y. Keep side finishes, flipping those of a wall that ran the other way.
  const oriented = (w: Wall, sameWay: boolean) => {
    const f = copyFinishes(w) ?? {};
    return sameWay ? f : { left: f.right, right: f.left };
  };
  const f1 = oriented(w1, w1.b === nodeId);
  const f2 = oriented(w2, w2.a === nodeId);
  const left = f1.left ?? f2.left;
  const right = f1.right ?? f2.right;
  if (left || right) w1.finishes = { ...(left && { left }), ...(right && { right }) };
  else delete w1.finishes;
  w1.a = x;
  w1.b = y;
  plan.walls = plan.walls.filter((w) => w.id !== w2.id);
  removeOrphanNodes(plan);
  return w1.id;
}
