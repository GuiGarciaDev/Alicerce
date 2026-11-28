import type { Id, Opening, Plan, Vec, WallFinish } from "./types";
import { dist, pointInPolygon, projectOnSegment, v } from "./geometry";
import { addOpening, addWall, createLevel, createPlan, isCurved, wallEnds } from "./plan";
import { levelRooms, syncRooms } from "./rooms";
import { translate, type Locale } from "../i18n/messages";

/** Place an opening on whichever straight wall passes through point p. */
function openingAt(plan: Plan, levelId: Id, p: Vec, type: Opening["type"], patch: Partial<Opening> = {}) {
  for (const w of plan.walls) {
    if (w.levelId !== levelId || isCurved(w)) continue;
    const [a, b] = wallEnds(plan, w);
    const pr = projectOnSegment(p, a, b);
    if (pr.d < 0.01) {
      const id = addOpening(plan, w.id, type, dist(a, pr.point));
      const o = plan.openings.find((x) => x.id === id);
      if (o) Object.assign(o, patch);
      return;
    }
  }
}

function nameRoomAt(plan: Plan, levelId: Id, p: Vec, name: string, floorMaterialId?: Id) {
  const info = levelRooms(plan, levelId).find((r) => pointInPolygon(p, r.polygon));
  if (!info) return;
  const room = plan.rooms.find((r) => r.id === info.room.id)!;
  room.name = name;
  if (floorMaterialId) room.floorMaterialId = floorMaterialId;
}

function finishRoomAt(plan: Plan, levelId: Id, p: Vec, finish: WallFinish) {
  const info = levelRooms(plan, levelId).find((r) => pointInPolygon(p, r.polygon));
  if (info) plan.rooms.find((r) => r.id === info.room.id)!.wallFinish = finish;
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

/** A small two-story example house, so the app isn't empty on first visit. */
export function examplePlan(locale: Locale): Plan {
  const pt = locale === "pt-BR";
  const plan = createPlan(pt ? "Casa exemplo" : "Example house", translate(locale, "level.default"));
  const g = plan.levels[0].id;
  const ext = { thickness: 0.2, height: 2.8, materialId: "mat_wall_brick" };
  const int = { thickness: 0.15, height: 2.8, materialId: "mat_wall_brick" };

  const poly = (lvl: Id, pts: Vec[], spec = ext) => {
    for (let i = 0; i < pts.length; i++) addWall(plan, lvl, pts[i], pts[(i + 1) % pts.length], spec);
  };

  // Ground floor: 10 × 8 m
  poly(g, [v(0, 0), v(10, 0), v(10, 8), v(0, 8)]);
  addWall(plan, g, v(6, 0), v(6, 8), int);
  addWall(plan, g, v(0, 4.5), v(6, 4.5), int);
  addWall(plan, g, v(6, 4), v(10, 4), int);
  addWall(plan, g, v(8.2, 4), v(8.2, 8), int);
  // Curved balcony in front of the living room
  addWall(plan, g, v(1, 0), v(5, 0), { ...ext, height: 1.1, bulge: -0.75 });

  openingAt(plan, g, v(3, 0), "door", { width: 1.6, height: 2.2 });
  openingAt(plan, g, v(0, 2.2), "window", { width: 1.5 });
  openingAt(plan, g, v(3, 4.5), "door", { width: 0.9 });
  openingAt(plan, g, v(3, 8), "window", { width: 1.6 });
  openingAt(plan, g, v(6, 2), "door");
  openingAt(plan, g, v(8, 0), "window", { width: 1.5 });
  openingAt(plan, g, v(7.1, 4), "door");
  openingAt(plan, g, v(9.1, 4), "door", { width: 0.7 });
  openingAt(plan, g, v(7.1, 8), "window");
  openingAt(plan, g, v(10, 6.5), "window", { width: 0.6, height: 0.6, sill: 1.6 });

  // Upper floor
  const upper = createLevel(pt ? "1º andar" : "First floor", 2.95);
  plan.levels.push(upper);
  const u = upper.id;
  poly(u, [v(0, 0), v(6, 0), v(6, 8), v(0, 8)]);
  addWall(plan, u, v(0, 4.5), v(6, 4.5), int);
  openingAt(plan, u, v(3, 0), "window", { width: 2 });
  openingAt(plan, u, v(3, 8), "window", { width: 1.5 });
  openingAt(plan, u, v(4.5, 4.5), "door");

  syncRooms(plan, (n) => `${translate(locale, "room.default")} ${n}`);
  nameRoomAt(plan, g, v(3, 2), pt ? "Sala" : "Living room", "mat_floor_porcelain");
  nameRoomAt(plan, g, v(3, 6), pt ? "Cozinha" : "Kitchen");
  nameRoomAt(plan, g, v(8, 2), pt ? "Quarto 1" : "Bedroom 1", "mat_floor_laminate");
  nameRoomAt(plan, g, v(7, 6), pt ? "Quarto 2" : "Bedroom 2", "mat_floor_laminate");
  nameRoomAt(plan, g, v(9, 6), pt ? "Banheiro" : "Bathroom");
  nameRoomAt(plan, g, v(3, -0.5), pt ? "Varanda" : "Balcony", "mat_floor_cement");
  nameRoomAt(plan, u, v(3, 2), pt ? "Suíte" : "Suite", "mat_floor_laminate");
  nameRoomAt(plan, u, v(3, 6), pt ? "Escritório" : "Office", "mat_floor_laminate");

  // The balcony is open to the sky: no ceiling, no roof, outside paint.
  const balcony = levelRooms(plan, g).find((r) => pointInPolygon(v(3, -0.5), r.polygon));
  if (balcony) Object.assign(plan.rooms.find((r) => r.id === balcony.room.id)!, { open: true, ceilingMaterialId: null });
  // Plaster ceilings in the living room and the suite.
  for (const [lvl, p] of [[g, v(3, 2)], [u, v(3, 2)]] as const) {
    const info = levelRooms(plan, lvl).find((r) => pointInPolygon(p, r.polygon));
    if (info) plan.rooms.find((r) => r.id === info.room.id)!.ceilingMaterialId = "mat_ceiling_plaster";
  }

  // Wall tiles: the bathroom up to the ceiling, the kitchen up to 1.5 m except the wall facing the living room.
  finishRoomAt(plan, g, v(9, 6), { materialId: "mat_finish_ceramic", height: null });
  finishRoomAt(plan, g, v(3, 6), { materialId: "mat_finish_porcelain", height: 1.5 });
  finishWallSideAt(plan, g, v(3, 6), v(1.5, 4.5), { materialId: null, height: null });
  return plan;
}
