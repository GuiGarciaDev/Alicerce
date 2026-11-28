import type { Id, Plan, Vec } from "./types";
import { dist, sub } from "./geometry";
import { isCurved, sortedLevels, wallEnds, wallLength } from "./plan";
import { levelRooms } from "./rooms";
import { levelFaces } from "./finishes";

export interface RoofLevel {
  levelId: Id;
  /** Covered area of this floor that no floor above sits on (plan view), m². */
  exposed: number;
  /** Length of outside walls with eaves (not under a wall of the floor above), m. */
  eaves: number;
}

export interface RoofEstimate {
  levels: RoofLevel[];
  /** Plan-view area under the roof, eaves included, m². */
  planArea: number;
  /** Sloped roof surface, m². */
  area: number;
  /** Multiplier from plan area to sloped area. */
  slopeFactor: number;
}

/** Length of straight wall a–b lying under straight wall c–d of another floor (same line, overlapping). */
function overlapOnLine(a: Vec, b: Vec, c: Vec, d: Vec, tol = 0.05): number {
  const L = dist(a, b);
  if (L < 1e-9) return 0;
  const u = { x: (b.x - a.x) / L, y: (b.y - a.y) / L };
  const off = (p: Vec) => Math.abs(sub(p, a).x * u.y - sub(p, a).y * u.x);
  if (off(c) > tol || off(d) > tol) return 0;
  const s = (p: Vec) => (p.x - a.x) * u.x + (p.y - a.y) * u.y;
  const lo = Math.max(0, Math.min(s(c), s(d)));
  const hi = Math.min(L, Math.max(s(c), s(d)));
  return Math.max(0, hi - lo);
}

/**
 * A simple roof estimate, good for budgets, not for designing the roof:
 * every covered room gets a roof unless the floor above sits on it; the roof follows the slope
 * and overhangs the outside walls by the eaves width.
 * Assumes each floor sits within the floor below (the usual case).
 */
export function roofEstimate(plan: Plan): RoofEstimate {
  const { slope, overhang } = plan.settings.roof;
  const slopeFactor = Math.sqrt(1 + (Math.max(0, slope) / 100) ** 2);
  const levels = sortedLevels(plan);
  const out: RoofLevel[] = [];
  for (let i = 0; i < levels.length; i++) {
    const level = levels[i];
    const above = levels[i + 1];
    const rooms = levelRooms(plan, level.id);
    const covered = rooms.filter((r) => !r.room.open).reduce((s, r) => s + r.grossArea, 0);
    const aboveBuilt = above ? levelRooms(plan, above.id).reduce((s, r) => s + r.grossArea, 0) : 0;

    // Outside walls: a covered room on exactly one side.
    const faces = levelFaces(plan, level.id, rooms);
    const coveredSides = new Map<Id, number>();
    for (const f of faces) if (!f.outdoor) coveredSides.set(f.wallId, (coveredSides.get(f.wallId) ?? 0) + 1);
    const upperWalls = above ? plan.walls.filter((w) => w.levelId === above.id && !isCurved(w)).map((w) => wallEnds(plan, w)) : [];
    let eaves = 0;
    for (const w of plan.walls) {
      if (w.levelId !== level.id || coveredSides.get(w.id) !== 1) continue;
      let len = wallLength(plan, w);
      if (!isCurved(w)) {
        const [a, b] = wallEnds(plan, w);
        for (const [c, d] of upperWalls) len -= overlapOnLine(a, b, c, d);
      }
      eaves += Math.max(0, len);
    }
    out.push({ levelId: level.id, exposed: Math.max(0, covered - aboveBuilt), eaves });
  }
  const planArea = out.reduce((s, l) => s + l.exposed + l.eaves * Math.max(0, overhang), 0);
  return { levels: out, planArea, area: planArea * slopeFactor, slopeFactor };
}
