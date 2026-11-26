import type { Vec } from "./types";

export const EPS = 1e-9;

export const v = (x: number, y: number): Vec => ({ x, y });
export const add = (a: Vec, b: Vec): Vec => ({ x: a.x + b.x, y: a.y + b.y });
export const sub = (a: Vec, b: Vec): Vec => ({ x: a.x - b.x, y: a.y - b.y });
export const scale = (a: Vec, s: number): Vec => ({ x: a.x * s, y: a.y * s });
export const dot = (a: Vec, b: Vec) => a.x * b.x + a.y * b.y;
export const cross = (a: Vec, b: Vec) => a.x * b.y - a.y * b.x;
export const len = (a: Vec) => Math.hypot(a.x, a.y);
export const dist = (a: Vec, b: Vec) => Math.hypot(a.x - b.x, a.y - b.y);
export const lerp = (a: Vec, b: Vec, t: number): Vec => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
export const norm = (a: Vec): Vec => {
  const l = len(a);
  return l < EPS ? { x: 0, y: 0 } : { x: a.x / l, y: a.y / l };
};
/** Left-hand perpendicular (-y, x). */
export const perp = (a: Vec): Vec => ({ x: -a.y, y: a.x });
export const rotate = (a: Vec, ang: number): Vec => {
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  return { x: a.x * c - a.y * s, y: a.x * s + a.y * c };
};

/** Signed polygon area (shoelace). Sign depends on winding. */
export function signedArea(poly: Vec[]): number {
  let s = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    s += p.x * q.y - q.x * p.y;
  }
  return s / 2;
}

export const area = (poly: Vec[]) => Math.abs(signedArea(poly));

export function perimeter(poly: Vec[]): number {
  let s = 0;
  for (let i = 0; i < poly.length; i++) s += dist(poly[i], poly[(i + 1) % poly.length]);
  return s;
}

export function centroid(poly: Vec[]): Vec {
  const a = signedArea(poly);
  if (Math.abs(a) < EPS) {
    const s = poly.reduce((acc, p) => add(acc, p), v(0, 0));
    return scale(s, 1 / Math.max(1, poly.length));
  }
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    const f = p.x * q.y - q.x * p.y;
    cx += (p.x + q.x) * f;
    cy += (p.y + q.y) * f;
  }
  return { x: cx / (6 * a), y: cy / (6 * a) };
}

export function pointInPolygon(pt: Vec, poly: Vec[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.y > pt.y !== b.y > pt.y && pt.x < ((b.x - a.x) * (pt.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** A point guaranteed (for simple polygons) to be inside — good for labels. */
export function interiorPoint(poly: Vec[]): Vec {
  const c = centroid(poly);
  if (pointInPolygon(c, poly)) return c;
  // Horizontal scanline through the centroid: take the midpoint of the widest inside span.
  const xs: number[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    if (a.y > c.y !== b.y > c.y) xs.push(a.x + ((c.y - a.y) * (b.x - a.x)) / (b.y - a.y));
  }
  xs.sort((p, q) => p - q);
  let best: Vec | null = null;
  let bestW = -1;
  for (let i = 0; i + 1 < xs.length; i += 2) {
    const w = xs[i + 1] - xs[i];
    if (w > bestW) {
      bestW = w;
      best = v((xs[i] + xs[i + 1]) / 2, c.y);
    }
  }
  return best ?? poly[0];
}

/** Closest point on segment ab to p, and the parameter t in [0,1]. */
export function projectOnSegment(p: Vec, a: Vec, b: Vec): { point: Vec; t: number; d: number } {
  const ab = sub(b, a);
  const l2 = dot(ab, ab);
  const t = l2 < EPS ? 0 : Math.max(0, Math.min(1, dot(sub(p, a), ab) / l2));
  const point = lerp(a, b, t);
  return { point, t, d: dist(p, point) };
}

/** Proper segment intersection (returns t on ab and u on cd), or null. */
export function segmentIntersection(a: Vec, b: Vec, c: Vec, d: Vec): { t: number; u: number; point: Vec } | null {
  const r = sub(b, a);
  const s = sub(d, c);
  const den = cross(r, s);
  if (Math.abs(den) < EPS) return null;
  const ac = sub(c, a);
  const t = cross(ac, s) / den;
  const u = cross(ac, r) / den;
  if (t < -EPS || t > 1 + EPS || u < -EPS || u > 1 + EPS) return null;
  return { t, u, point: add(a, scale(r, t)) };
}

/** Intersection of two infinite lines p + t·r and q + u·s. */
export function lineIntersection(p: Vec, r: Vec, q: Vec, s: Vec): Vec | null {
  const den = cross(r, s);
  if (Math.abs(den) < 1e-7) return null;
  const t = cross(sub(q, p), s) / den;
  return add(p, scale(r, t));
}

// ---------------------------------------------------------------------------
// Arcs (bulge representation)
// ---------------------------------------------------------------------------

export interface Arc {
  center: Vec;
  radius: number;
  startAngle: number;
  /** Signed sweep in radians. */
  sweep: number;
}

/** Arc from endpoints and bulge (tan(sweep/4)). Returns null when straight. */
export function arcFromBulge(a: Vec, b: Vec, bulge: number): Arc | null {
  if (Math.abs(bulge) < 1e-6) return null;
  const chord = sub(b, a);
  const c = len(chord);
  if (c < EPS) return null;
  const h = c / 2;
  const s = bulge * h; // signed sagitta
  const n = perp(norm(chord));
  const m = lerp(a, b, 0.5);
  const rs = (h * h + s * s) / (2 * s);
  const center = add(m, scale(n, s - rs));
  const radius = Math.abs(rs);
  const startAngle = Math.atan2(a.y - center.y, a.x - center.x);
  let sweep = 4 * Math.atan(Math.abs(bulge));
  // Pick the rotation direction that passes through the arc midpoint.
  const mid = add(m, scale(n, s));
  const probe = add(center, rotate(sub(a, center), sweep / 2));
  if (dist(probe, mid) > dist(add(center, rotate(sub(a, center), -sweep / 2)), mid)) sweep = -sweep;
  return { center, radius, startAngle, sweep };
}

export function arcPoint(arc: Arc, t: number): Vec {
  const ang = arc.startAngle + arc.sweep * t;
  return v(arc.center.x + arc.radius * Math.cos(ang), arc.center.y + arc.radius * Math.sin(ang));
}

/** Bulge that makes an arc from a to b pass at signed distance `sagitta` from the chord midpoint. */
export function bulgeFromSagitta(a: Vec, b: Vec, sagitta: number): number {
  const h = dist(a, b) / 2;
  return h < EPS ? 0 : sagitta / h;
}

/** Signed distance of p from the chord ab along its left normal. */
export function signedOffsetFromChord(p: Vec, a: Vec, b: Vec): number {
  const n = perp(norm(sub(b, a)));
  return dot(sub(p, lerp(a, b, 0.5)), n);
}

export const ARC_SEGMENTS = 32;

/** Centerline polyline of a (possibly curved) wall from a to b. */
export function curvePoints(a: Vec, b: Vec, bulge: number, segments = ARC_SEGMENTS): Vec[] {
  const arc = arcFromBulge(a, b, bulge);
  if (!arc) return [a, b];
  const n = Math.max(4, Math.ceil(segments * Math.min(1, Math.abs(arc.sweep) / Math.PI) + 2));
  const pts: Vec[] = [];
  for (let i = 0; i <= n; i++) pts.push(i === 0 ? a : i === n ? b : arcPoint(arc, i / n));
  return pts;
}

export function curveLength(a: Vec, b: Vec, bulge: number): number {
  const arc = arcFromBulge(a, b, bulge);
  return arc ? arc.radius * Math.abs(arc.sweep) : dist(a, b);
}

export function polylineLength(pts: Vec[]): number {
  let s = 0;
  for (let i = 1; i < pts.length; i++) s += dist(pts[i - 1], pts[i]);
  return s;
}

/**
 * Offset a polyline to both sides by half thickness.
 * Returns a closed footprint polygon (left side forward, right side back).
 */
export function polylineFootprint(pts: Vec[], thickness: number): Vec[] {
  const h = thickness / 2;
  const left: Vec[] = [];
  const right: Vec[] = [];
  for (let i = 0; i < pts.length; i++) {
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(pts.length - 1, i + 1)];
    const n = perp(norm(sub(next, prev)));
    left.push(add(pts[i], scale(n, h)));
    right.push(sub(pts[i], scale(n, h)));
  }
  return [...left, ...right.reverse()];
}

/**
 * Offset a closed polygon inward, each edge by its own distance.
 * Works well for simple polygons and offsets small relative to edges (walls).
 */
export function offsetPolygonInward(poly: Vec[], dists: number[]): Vec[] {
  const n = poly.length;
  if (n < 3) return poly;
  const sign = signedArea(poly) > 0 ? 1 : -1;
  const lines = poly.map((p, i) => {
    const q = poly[(i + 1) % n];
    const dir = norm(sub(q, p));
    const inward = scale(perp(dir), sign);
    const o = scale(inward, dists[i]);
    return { p: add(p, o), dir, o };
  });
  const out: Vec[] = [];
  for (let i = 0; i < n; i++) {
    const prev = lines[(i - 1 + n) % n];
    const cur = lines[i];
    const hit = lineIntersection(prev.p, prev.dir, cur.p, cur.dir);
    if (hit && dist(hit, poly[i]) < 4 * Math.max(dists[i], dists[(i - 1 + n) % n]) + 1e-6) out.push(hit);
    else out.push(add(poly[i], cur.o)); // parallel (or degenerate spike): shift the vertex
  }
  return out;
}

export function snapTo(value: number, step: number): number {
  return step > 0 ? Math.round(value / step) * step : value;
}

export function boundsOf(points: Vec[]): { min: Vec; max: Vec } | null {
  if (!points.length) return null;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of points) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  return { min: v(minX, minY), max: v(maxX, maxY) };
}
