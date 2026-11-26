import type { Id, Plan, Vec } from "../core/types";
import { add, dist, len, norm, projectOnSegment, scale, snapTo, sub, v } from "../core/geometry";
import { isCurved, wallEnds } from "../core/plan";

export type SnapKind = "node" | "wall" | "angle" | "grid" | "free";

export interface SnapResult {
  p: Vec;
  kind: SnapKind;
}

export interface SnapOptions {
  plan: Plan;
  levelId: Id;
  /** Pixels per meter, so snap radii feel constant on screen. */
  pxPerM: number;
  from?: Vec | null;
  disabled?: boolean;
  ignoreNodeId?: Id;
}

const NODE_PX = 12;
const WALL_PX = 8;
const ANGLE_STEP = Math.PI / 4;
const ANGLE_TOL = (6 * Math.PI) / 180;

export function snapPoint(raw: Vec, o: SnapOptions): SnapResult {
  if (o.disabled) return { p: raw, kind: "free" };
  const grid = o.plan.settings.gridSnap;

  // 1. Existing nodes.
  let best: Vec | null = null;
  let bestD = NODE_PX / o.pxPerM;
  for (const n of o.plan.nodes) {
    if (n.levelId !== o.levelId || n.id === o.ignoreNodeId) continue;
    const d = dist(n, raw);
    if (d < bestD) {
      bestD = d;
      best = v(n.x, n.y);
    }
  }
  if (best) return { p: best, kind: "node" };

  // 2. Angle lock relative to the previous point (0/45/90°…), with length on the grid.
  let candidate: Vec | null = null;
  if (o.from) {
    const d = sub(raw, o.from);
    const L = len(d);
    if (L > 1e-6) {
      const ang = Math.atan2(d.y, d.x);
      const snapped = Math.round(ang / ANGLE_STEP) * ANGLE_STEP;
      if (Math.abs(ang - snapped) < ANGLE_TOL) {
        const dir = v(Math.cos(snapped), Math.sin(snapped));
        candidate = add(o.from, scale(dir, Math.max(grid, snapTo(L, grid))));
      }
    }
  }

  // 3. On an existing straight wall (T-junctions).
  for (const w of o.plan.walls) {
    if (w.levelId !== o.levelId || isCurved(w)) continue;
    if (o.ignoreNodeId && (w.a === o.ignoreNodeId || w.b === o.ignoreNodeId)) continue;
    const [a, b] = wallEnds(o.plan, w);
    const pr = projectOnSegment(candidate ?? raw, a, b);
    if (pr.d < WALL_PX / o.pxPerM) {
      // Keep a grid-friendly position along the wall.
      const dir = norm(sub(b, a));
      const along = snapTo(dist(a, pr.point), grid);
      const p = add(a, scale(dir, Math.min(dist(a, b), along)));
      return { p, kind: "wall" };
    }
  }

  if (candidate) return { p: candidate, kind: "angle" };
  return { p: v(snapTo(raw.x, grid), snapTo(raw.y, grid)), kind: "grid" };
}
