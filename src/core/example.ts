import type { Id, Opening, Plan, Vec, WallFinish } from "./types";
import { dist, pointInPolygon, projectOnSegment, v } from "./geometry";
import { addOpening, addWall, createLevel, createPlan, isCurved, wallEnds } from "./plan";
import { levelRooms, syncRooms } from "./rooms";
import { levelFaces } from "./finishes";
import { translate, type Locale } from "../i18n/messages";

/** Place an opening on whichever straight wall passes through point p. Returns false if it didn't fit. */
function openingAt(plan: Plan, levelId: Id, p: Vec, type: Opening["type"], patch: Partial<Opening> = {}): boolean {
  for (const w of plan.walls) {
    if (w.levelId !== levelId || isCurved(w)) continue;
    const [a, b] = wallEnds(plan, w);
    const pr = projectOnSegment(p, a, b);
    if (pr.d < 0.01) {
      const id = addOpening(plan, w.id, type, dist(a, pr.point));
      const o = plan.openings.find((x) => x.id === id);
      if (o) Object.assign(o, patch);
      return !!o;
    }
  }
  return false;
}

function roomAt(plan: Plan, levelId: Id, p: Vec) {
  const info = levelRooms(plan, levelId).find((r) => pointInPolygon(p, r.polygon));
  return info ? plan.rooms.find((r) => r.id === info.room.id) : undefined;
}

function nameRoomAt(plan: Plan, levelId: Id, p: Vec, name: string, floorMaterialId?: Id) {
  const room = roomAt(plan, levelId, p);
  if (!room) return;
  room.name = name;
  if (floorMaterialId) room.floorMaterialId = floorMaterialId;
}

function finishRoomAt(plan: Plan, levelId: Id, p: Vec, finish: WallFinish) {
  const room = roomAt(plan, levelId, p);
  if (room) room.wallFinish = finish;
}

/** Give the wall side through point q that faces the room at p its own finish. */
function finishWallSideAt(plan: Plan, levelId: Id, p: Vec, q: Vec, finish: WallFinish) {
  const info = levelRooms(plan, levelId).find((r) => pointInPolygon(p, r.polygon));
  for (const s of info?.sides ?? []) {
    const w = plan.walls.find((x) => x.id === s.wallId)!;
    const [a, b] = wallEnds(plan, w);
    if (projectOnSegment(q, a, b).d < 0.01) w.finishes = { ...w.finishes, [s.side]: finish };
  }
}

/**
 * Keep the examples readable: dimension lines only on walls with a face to the outside (no room
 * there, not even a balcony). The others get theirs hidden, except the walls through the `keep` points.
 */
function hideInsideDims(plan: Plan, keep: Vec[] = []) {
  for (const level of plan.levels) {
    const faces = levelFaces(plan, level.id, levelRooms(plan, level.id));
    for (const w of plan.walls) {
      if (w.levelId !== level.id || isCurved(w)) continue;
      if (!faces.some((f) => f.wallId === w.id && f.side === "left" && f.roomId) || !faces.some((f) => f.wallId === w.id && f.side === "right" && f.roomId)) continue;
      const [a, b] = wallEnds(plan, w);
      if (!keep.some((q) => projectOnSegment(q, a, b).d < 0.01)) w.hideDimension = true;
    }
  }
}

/** Shared setup for the examples: a plan, wall helpers, and a list of openings that didn't fit. */
function start(locale: Locale, name: string) {
  const plan = createPlan(name, translate(locale, "level.default"));
  const missed: string[] = [];
  const poly = (lvl: Id, pts: Vec[], spec: Parameters<typeof addWall>[4]) => {
    for (let i = 0; i < pts.length; i++) addWall(plan, lvl, pts[i], pts[(i + 1) % pts.length], spec);
  };
  const opening = (lvl: Id, p: Vec, type: Opening["type"], patch: Partial<Opening> = {}) => {
    if (!openingAt(plan, lvl, p, type, patch)) missed.push(`${type}@${p.x},${p.y}`);
  };
  const rooms = () => syncRooms(plan, (n) => `${translate(locale, "room.default")} ${n}`);
  return { plan, missed, poly, opening, rooms, g: plan.levels[0].id };
}

const wall = (thickness: number, height = 2.8) => ({ thickness, height, materialId: "mat_wall_brick" });
const FULL_TILE: WallFinish = { materialId: "mat_finish_ceramic", height: null };
const PAINT: WallFinish = { materialId: null, height: null };

// ---------------------------------------------------------------------------
// Examples
// ---------------------------------------------------------------------------

/** A small two-story house with a curved balcony, so the app isn't empty on first visit. */
function twoStory(locale: Locale) {
  const pt = locale === "pt-BR";
  const { plan, missed, poly, opening, rooms, g } = start(locale, pt ? "Casa exemplo" : "Example house");
  const ext = wall(0.2);
  const int = wall(0.15);

  // Ground floor: 10 × 8 m
  poly(g, [v(0, 0), v(10, 0), v(10, 8), v(0, 8)], ext);
  addWall(plan, g, v(6, 0), v(6, 8), int);
  addWall(plan, g, v(0, 4.5), v(6, 4.5), int);
  addWall(plan, g, v(6, 4), v(10, 4), int);
  addWall(plan, g, v(8.2, 4), v(8.2, 8), int);
  // Curved balcony in front of the living room
  addWall(plan, g, v(1, 0), v(5, 0), { ...ext, height: 1.1, bulge: -0.75 });

  opening(g, v(3, 0), "door", { width: 1.6, height: 2.2 });
  opening(g, v(0, 2.2), "window", { width: 1.5 });
  opening(g, v(3, 4.5), "door", { width: 0.9 });
  opening(g, v(3, 8), "window", { width: 1.6 });
  opening(g, v(6, 2), "door");
  opening(g, v(8, 0), "window", { width: 1.5 });
  opening(g, v(7.1, 4), "door");
  opening(g, v(9.1, 4), "door", { width: 0.7 });
  opening(g, v(7.1, 8), "window");
  opening(g, v(10, 6.5), "window", { width: 0.6, height: 0.6, sill: 1.6 });

  // Upper floor
  const upper = createLevel(pt ? "1º andar" : "First floor", 2.95);
  plan.levels.push(upper);
  const u = upper.id;
  poly(u, [v(0, 0), v(6, 0), v(6, 8), v(0, 8)], ext);
  addWall(plan, u, v(0, 4.5), v(6, 4.5), int);
  opening(u, v(3, 0), "window", { width: 2 });
  opening(u, v(3, 8), "window", { width: 1.5 });
  opening(u, v(4.5, 4.5), "door");

  rooms();
  nameRoomAt(plan, g, v(3, 2), pt ? "Sala" : "Living room", "mat_floor_porcelain");
  nameRoomAt(plan, g, v(3, 6), pt ? "Cozinha" : "Kitchen");
  nameRoomAt(plan, g, v(8, 2), pt ? "Quarto 1" : "Bedroom 1", "mat_floor_laminate");
  nameRoomAt(plan, g, v(7, 6), pt ? "Quarto 2" : "Bedroom 2", "mat_floor_laminate");
  nameRoomAt(plan, g, v(9, 6), pt ? "Banheiro" : "Bathroom");
  nameRoomAt(plan, g, v(3, -0.5), pt ? "Varanda" : "Balcony", "mat_floor_cement");
  nameRoomAt(plan, u, v(3, 2), pt ? "Suíte" : "Suite", "mat_floor_laminate");
  nameRoomAt(plan, u, v(3, 6), pt ? "Escritório" : "Office", "mat_floor_laminate");

  // The balcony is open to the sky: no ceiling, no roof, outside paint.
  Object.assign(roomAt(plan, g, v(3, -0.5)) ?? {}, { open: true, ceilingMaterialId: null });
  // Plaster ceilings in the living room and the suite.
  for (const [lvl, p] of [[g, v(3, 2)], [u, v(3, 2)]] as const) {
    const room = roomAt(plan, lvl, p);
    if (room) room.ceilingMaterialId = "mat_ceiling_plaster";
  }

  // Wall tiles: the bathroom up to the ceiling, the kitchen up to 1.5 m except the wall facing the living room.
  finishRoomAt(plan, g, v(9, 6), FULL_TILE);
  finishRoomAt(plan, g, v(3, 6), { materialId: "mat_finish_porcelain", height: 1.5 });
  finishWallSideAt(plan, g, v(3, 6), v(1.5, 4.5), PAINT);
  hideInsideDims(plan);
  return { plan, missed };
}

/** 8 × 9 m single-story house: two bedrooms, an open-concept kitchen and a laundry room across the back. */
function compact(locale: Locale) {
  const pt = locale === "pt-BR";
  const { plan, missed, poly, opening, rooms, g } = start(locale, pt ? "Casa compacta" : "Compact house");
  const w = wall(0.15);

  poly(g, [v(0, 0), v(8, 0), v(8, 9), v(0, 9)], w);
  addWall(plan, g, v(3.8, 0), v(3.8, 3), w);
  addWall(plan, g, v(0, 3), v(3.8, 3), w);
  addWall(plan, g, v(2.65, 3), v(2.65, 4.3), w);
  addWall(plan, g, v(0, 4.3), v(3.8, 4.3), w);
  addWall(plan, g, v(3.8, 4.3), v(3.8, 7.4), w);
  addWall(plan, g, v(5.5, 4.3), v(8, 4.3), w); // half wall between the kitchen and the living area
  addWall(plan, g, v(0, 7.4), v(8, 7.4), w);

  opening(g, v(4.4, 0), "door", { width: 0.9 });
  opening(g, v(6.25, 0), "window", { width: 1.5 });
  opening(g, v(0, 1.5), "window", { width: 1.6 });
  opening(g, v(3.2, 3), "door");
  opening(g, v(2.65, 3.65), "door", { width: 0.7, flip: true });
  opening(g, v(0, 3.65), "window", { width: 0.6, height: 0.6, sill: 1.6 });
  opening(g, v(3.2, 4.3), "door", { flip: true });
  opening(g, v(0, 5.9), "window", { width: 1.2 });
  opening(g, v(8, 5.9), "window", { width: 1.5 });
  opening(g, v(5.8, 7.4), "door", { width: 2, style: "sliding", materialId: "mat_door_glass" });
  opening(g, v(8, 8.2), "window", { width: 1 });

  rooms();
  nameRoomAt(plan, g, v(1.9, 1.5), pt ? "Quarto 1" : "Bedroom 1", "mat_floor_laminate");
  nameRoomAt(plan, g, v(1.3, 3.65), pt ? "Banheiro" : "Bathroom");
  nameRoomAt(plan, g, v(1.9, 5.8), pt ? "Quarto 2" : "Bedroom 2", "mat_floor_laminate");
  nameRoomAt(plan, g, v(6, 2), pt ? "Cozinha integrada" : "Open-concept kitchen", "mat_floor_porcelain");
  nameRoomAt(plan, g, v(4, 8.2), pt ? "Lavanderia" : "Laundry room");

  finishRoomAt(plan, g, v(1.3, 3.65), FULL_TILE);
  finishRoomAt(plan, g, v(4, 8.2), { materialId: "mat_finish_ceramic", height: 1.5 });
  // The laundry wall shared with the kitchen stays painted.
  finishWallSideAt(plan, g, v(4, 8.2), v(2, 7.4), PAINT);
  finishWallSideAt(plan, g, v(4, 8.2), v(7, 7.4), PAINT);
  hideInsideDims(plan, [v(6.5, 4.3)]); // keep the kitchen half wall
  return { plan, missed };
}

/** 6 × 6.5 m studio with a bathroom and a small balcony behind a sliding glass door. */
function studio(locale: Locale) {
  const pt = locale === "pt-BR";
  const { plan, missed, poly, opening, rooms, g } = start(locale, pt ? "Estúdio" : "Studio");
  const ext = wall(0.2);
  const int = wall(0.12);

  poly(g, [v(0, 0), v(6, 0), v(6, 6.5), v(0, 6.5)], ext);
  addWall(plan, g, v(2.4, 4.5), v(2.4, 6.5), int);
  addWall(plan, g, v(0, 4.5), v(2.4, 4.5), int);
  // Balcony with a 1.10 m parapet
  addWall(plan, g, v(1, 0), v(1, -1.5), wall(0.15, 1.1));
  addWall(plan, g, v(1, -1.5), v(5, -1.5), wall(0.15, 1.1));
  addWall(plan, g, v(5, -1.5), v(5, 0), wall(0.15, 1.1));

  opening(g, v(3, 0), "door", { width: 2.4, style: "sliding", materialId: "mat_door_glass" });
  opening(g, v(0, 2.3), "window", { width: 1.2 });
  opening(g, v(6, 2.5), "window", { width: 1.5 });
  opening(g, v(4.6, 6.5), "door", { width: 0.9 });
  opening(g, v(2.4, 5.5), "door", { width: 0.7, flip: true });
  opening(g, v(1.2, 6.5), "window", { width: 0.6, height: 0.6, sill: 1.6 });

  rooms();
  nameRoomAt(plan, g, v(3, 2), pt ? "Sala e quarto" : "Living and sleeping", "mat_floor_laminate");
  nameRoomAt(plan, g, v(1.2, 5.5), pt ? "Banheiro" : "Bathroom");
  nameRoomAt(plan, g, v(3, -0.75), pt ? "Varanda" : "Balcony", "mat_floor_cement");
  Object.assign(roomAt(plan, g, v(3, -0.75)) ?? {}, { open: true, ceilingMaterialId: null });

  finishRoomAt(plan, g, v(1.2, 5.5), FULL_TILE);
  // Kitchenette counter along the back wall, tiled to 1.5 m.
  finishWallSideAt(plan, g, v(3, 2), v(5, 6.5), { materialId: "mat_finish_porcelain", height: 1.5 });
  (plan.notes ??= []).push(
    { id: "n_kitchen", levelId: g, x: 4.2, y: 4.6, text: pt ? "Cozinha" : "Kitchenette" },
    { id: "n_bed", levelId: g, x: 1.6, y: 1.4, text: pt ? "Cama" : "Bed", size: "s" },
  );
  hideInsideDims(plan);
  return { plan, missed };
}

/** 12 × 9 m single-story family house: three bedrooms (one suite), two bathrooms and a hallway. */
function family(locale: Locale) {
  const pt = locale === "pt-BR";
  const { plan, missed, poly, opening, rooms, g } = start(locale, pt ? "Casa térrea 3 quartos" : "Three-bedroom house");
  const ext = wall(0.2);
  const int = wall(0.15);

  poly(g, [v(0, 0), v(12, 0), v(12, 9), v(0, 9)], ext);
  addWall(plan, g, v(5, 0), v(5, 9), int);
  addWall(plan, g, v(0, 5.5), v(5, 5.5), int);
  addWall(plan, g, v(5, 4), v(12, 4), int);
  addWall(plan, g, v(5, 5.2), v(12, 5.2), int);
  addWall(plan, g, v(9.5, 0), v(9.5, 4), int);
  addWall(plan, g, v(8, 5.2), v(8, 9), int);
  addWall(plan, g, v(10, 5.2), v(10, 9), int);

  // Living room and kitchen
  opening(g, v(2.5, 0), "door", { width: 1 });
  opening(g, v(0, 2.7), "window", { width: 2 });
  opening(g, v(5, 4.6), "door", { width: 0.8 });
  opening(g, v(2.5, 5.5), "door", { width: 1.4, style: "double" });
  opening(g, v(0, 7.3), "window", { width: 1.2 });
  opening(g, v(4, 9), "door", { materialId: "mat_door_glass" });
  // Suite and its bathroom
  opening(g, v(6.2, 4), "door", { flip: true });
  opening(g, v(7.2, 0), "window", { width: 1.5 });
  opening(g, v(9.5, 2.8), "door", { width: 0.7, style: "sliding" });
  opening(g, v(10.75, 0), "window", { width: 0.6, height: 0.6, sill: 1.6 });
  // Bedrooms 2 and 3, bathroom
  opening(g, v(6.5, 5.2), "door");
  opening(g, v(6.5, 9), "window", { width: 1.2 });
  opening(g, v(9, 5.2), "door", { width: 0.7 });
  opening(g, v(9, 9), "window", { width: 0.6, height: 0.6, sill: 1.6 });
  opening(g, v(11, 5.2), "door");
  opening(g, v(12, 7.1), "window", { width: 1.2 });

  rooms();
  nameRoomAt(plan, g, v(2.5, 2.5), pt ? "Sala de estar" : "Living room", "mat_floor_porcelain");
  nameRoomAt(plan, g, v(2.5, 7.2), pt ? "Cozinha" : "Kitchen", "mat_floor_porcelain");
  nameRoomAt(plan, g, v(7.2, 2), pt ? "Suíte" : "Suite", "mat_floor_laminate");
  nameRoomAt(plan, g, v(10.75, 2), pt ? "Banheiro da suíte" : "En-suite bath");
  nameRoomAt(plan, g, v(8.5, 4.6), pt ? "Corredor" : "Hallway", "mat_floor_porcelain");
  nameRoomAt(plan, g, v(6.5, 7), pt ? "Quarto 2" : "Bedroom 2", "mat_floor_laminate");
  nameRoomAt(plan, g, v(9, 7), pt ? "Banheiro" : "Bathroom");
  nameRoomAt(plan, g, v(11, 7), pt ? "Quarto 3" : "Bedroom 3", "mat_floor_laminate");

  for (const p of [v(2.5, 2.5), v(7.2, 2)]) {
    const room = roomAt(plan, g, p);
    if (room) room.ceilingMaterialId = "mat_ceiling_plaster";
  }
  finishRoomAt(plan, g, v(10.75, 2), FULL_TILE);
  finishRoomAt(plan, g, v(9, 7), FULL_TILE);
  finishRoomAt(plan, g, v(2.5, 7.2), { materialId: "mat_finish_porcelain", height: 1.5 });
  finishWallSideAt(plan, g, v(2.5, 7.2), v(1, 5.5), PAINT);
  (plan.notes ??= []).push({ id: "n_yard", levelId: g, x: 6, y: 10.1, text: pt ? "Quintal" : "Backyard", size: "l" });
  hideInsideDims(plan);
  return { plan, missed };
}

export type ExampleId = "twoStory" | "compact" | "studio" | "family";

/** The examples offered by "Load example", in the order they're listed. */
export const EXAMPLES: { id: ExampleId; build: (locale: Locale) => { plan: Plan; missed: string[] } }[] = [
  { id: "twoStory", build: twoStory },
  { id: "compact", build: compact },
  { id: "studio", build: studio },
  { id: "family", build: family },
];

export function buildExample(id: ExampleId, locale: Locale): Plan {
  return (EXAMPLES.find((e) => e.id === id) ?? EXAMPLES[0]).build(locale).plan;
}

/** The two-story example, shown on first visit. */
export function examplePlan(locale: Locale): Plan {
  return twoStory(locale).plan;
}
