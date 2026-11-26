import type { Opening, Plan, Vec, Wall } from "./types";
import { add, norm, perp, polylineFootprint, scale, sub } from "./geometry";
import { isCurved, nodeDegree, wallEnds, wallLength, wallOpenings, wallPoints } from "./plan";

/** A box-like piece of a wall: footprint polygon in plan coords plus vertical range above the floor. */
export interface WallPiece {
  footprint: Vec[];
  z0: number;
  z1: number;
}

/**
 * Walls are extended by half their thickness at connected ends so corners close
 * without a notch (pieces simply overlap — cheap and visually clean).
 */
function endExtensions(plan: Plan, w: Wall): [number, number] {
  const h = w.thickness / 2;
  return [nodeDegree(plan, w.a) > 1 ? h : 0, nodeDegree(plan, w.b) > 1 ? h : 0];
}

/** Straight wall local frame. */
export function wallFrame(plan: Plan, w: Wall) {
  const [a, b] = wallEnds(plan, w);
  const u = norm(sub(b, a));
  const n = perp(u);
  return { a: { x: a.x, y: a.y } as Vec, u, n, length: wallLength(plan, w) };
}

/** Rectangle footprint of a straight wall segment from distance s0 to s1 along it. */
export function rectFootprint(origin: Vec, u: Vec, n: Vec, s0: number, s1: number, halfT: number): Vec[] {
  const p0 = add(origin, scale(u, s0));
  const p1 = add(origin, scale(u, s1));
  return [add(p0, scale(n, halfT)), add(p1, scale(n, halfT)), sub(p1, scale(n, halfT)), sub(p0, scale(n, halfT))];
}

/** Full plan footprint of a wall (used by the 2D editor). */
export function wallFootprint(plan: Plan, w: Wall): Vec[] {
  const [ea, eb] = endExtensions(plan, w);
  if (!isCurved(w)) {
    const f = wallFrame(plan, w);
    return rectFootprint(f.a, f.u, f.n, -ea, f.length + eb, w.thickness / 2);
  }
  const pts = wallPoints(plan, w);
  const first = norm(sub(pts[1], pts[0]));
  const last = norm(sub(pts[pts.length - 1], pts[pts.length - 2]));
  const extended = [sub(pts[0], scale(first, ea)), ...pts, add(pts[pts.length - 1], scale(last, eb))];
  return polylineFootprint(extended, w.thickness);
}

/** Opening rectangle in plan (the gap cut into the wall). */
export function openingFootprint(plan: Plan, w: Wall, o: Opening, extra = 0): Vec[] {
  const f = wallFrame(plan, w);
  return rectFootprint(f.a, f.u, f.n, o.offset - o.width / 2, o.offset + o.width / 2, w.thickness / 2 + extra);
}

/** Split a wall into solid pieces around its doors and windows (used by the 3D viewer). */
export function wallPieces(plan: Plan, w: Wall): WallPiece[] {
  const H = w.height;
  if (isCurved(w)) return [{ footprint: wallFootprint(plan, w), z0: 0, z1: H }];
  const [ea, eb] = endExtensions(plan, w);
  const f = wallFrame(plan, w);
  const ht = w.thickness / 2;
  const openings = wallOpenings(plan, w.id).sort((p, q) => p.offset - q.offset);
  const pieces: WallPiece[] = [];
  let cursor = -ea;
  for (const o of openings) {
    const s0 = o.offset - o.width / 2;
    const s1 = o.offset + o.width / 2;
    if (s0 > cursor + 1e-6) pieces.push({ footprint: rectFootprint(f.a, f.u, f.n, cursor, s0, ht), z0: 0, z1: H });
    const top = Math.min(H, o.sill + o.height);
    if (o.sill > 1e-6) pieces.push({ footprint: rectFootprint(f.a, f.u, f.n, s0, s1, ht), z0: 0, z1: o.sill });
    if (top < H - 1e-6) pieces.push({ footprint: rectFootprint(f.a, f.u, f.n, s0, s1, ht), z0: top, z1: H });
    cursor = Math.max(cursor, s1);
  }
  const end = f.length + eb;
  if (end > cursor + 1e-6) pieces.push({ footprint: rectFootprint(f.a, f.u, f.n, cursor, end, ht), z0: 0, z1: H });
  return pieces;
}
