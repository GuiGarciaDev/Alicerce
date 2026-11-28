import { describe, expect, it } from "vitest";
import { arcFromBulge, area, curveLength, curvePoints, offsetPolygonInward, v } from "./geometry";
import { addOpening, addWall, createPlan, deleteWall, wallLength } from "./plan";
import { detectFaces, levelRooms, syncRooms } from "./rooms";
import { computeBudget, wallNetArea } from "./costs";
import { wallPieces } from "./wallGeometry";
import type { Plan } from "./types";

const spec = { thickness: 0.15, height: 2.8, materialId: "mat_wall_brick" };

function rect(plan: Plan, x0: number, y0: number, x1: number, y1: number) {
  const L = plan.levels[0].id;
  addWall(plan, L, v(x0, y0), v(x1, y0), spec);
  addWall(plan, L, v(x1, y0), v(x1, y1), spec);
  addWall(plan, L, v(x1, y1), v(x0, y1), spec);
  addWall(plan, L, v(x0, y1), v(x0, y0), spec);
}

describe("geometry", () => {
  it("computes polygon area", () => {
    expect(area([v(0, 0), v(4, 0), v(4, 4), v(0, 4)])).toBeCloseTo(16);
  });

  it("offsets a square inward", () => {
    const sq = [v(0, 0), v(4, 0), v(4, 4), v(0, 4)];
    expect(area(offsetPolygonInward(sq, [0.5, 0.5, 0.5, 0.5]))).toBeCloseTo(9);
    expect(area(offsetPolygonInward([...sq].reverse(), [0.5, 0.5, 0.5, 0.5]))).toBeCloseTo(9);
  });

  it("builds a half circle from bulge 1", () => {
    const arc = arcFromBulge(v(0, 0), v(4, 0), 1)!;
    expect(arc.radius).toBeCloseTo(2);
    expect(curveLength(v(0, 0), v(4, 0), 1)).toBeCloseTo(Math.PI * 2);
    const pts = curvePoints(v(0, 0), v(4, 0), 1);
    const mid = pts[Math.floor(pts.length / 2)];
    expect(Math.abs(mid.y)).toBeCloseTo(2, 1);
  });
});

describe("wall graph", () => {
  it("splits crossing walls", () => {
    const plan = createPlan();
    const L = plan.levels[0].id;
    addWall(plan, L, v(0, 2), v(4, 2), spec);
    addWall(plan, L, v(2, 0), v(2, 4), spec);
    expect(plan.walls.length).toBe(4);
    expect(plan.nodes.length).toBe(5);
  });

  it("splits at T-junctions", () => {
    const plan = createPlan();
    const L = plan.levels[0].id;
    addWall(plan, L, v(0, 0), v(4, 0), spec);
    addWall(plan, L, v(2, 0), v(2, 3), spec);
    expect(plan.walls.length).toBe(3);
  });

  it("moves openings to the right half when splitting", () => {
    const plan = createPlan();
    const L = plan.levels[0].id;
    const [w] = addWall(plan, L, v(0, 0), v(6, 0), spec);
    addOpening(plan, w, "door", 5);
    addWall(plan, L, v(3, 0), v(3, 3), spec);
    const o = plan.openings[0];
    const host = plan.walls.find((x) => x.id === o.wallId)!;
    expect(host.id).not.toBe(w);
    expect(o.offset).toBeCloseTo(2);
    expect(wallLength(plan, host)).toBeCloseTo(3);
  });
});

describe("rooms", () => {
  it("detects a 4x4 room and its net area", () => {
    const plan = createPlan();
    rect(plan, 0, 0, 4, 4);
    const faces = detectFaces(plan, plan.levels[0].id);
    expect(faces.length).toBe(1);
    expect(faces[0].grossArea).toBeCloseTo(16);
    expect(faces[0].netArea).toBeCloseTo(3.85 * 3.85);
  });

  it("detects two rooms after a dividing wall and keeps names", () => {
    const plan = createPlan();
    rect(plan, 0, 0, 6, 4);
    syncRooms(plan, (n) => `Room ${n}`);
    expect(plan.rooms.length).toBe(1);
    plan.rooms[0].name = "Sala";
    addWall(plan, plan.levels[0].id, v(4, 0), v(4, 4), spec);
    syncRooms(plan, (n) => `Room ${n}`);
    expect(plan.rooms.length).toBe(2);
    const infos = levelRooms(plan, plan.levels[0].id);
    expect(infos.length).toBe(2);
    expect(infos.map((i) => i.grossArea).sort((a, b) => a - b).map((a) => Math.round(a))).toEqual([8, 16]);
    expect(plan.rooms.some((r) => r.name === "Sala")).toBe(true);
  });

  it("detects a room closed by a curved wall", () => {
    const plan = createPlan();
    const L = plan.levels[0].id;
    addWall(plan, L, v(0, 0), v(4, 0), spec);
    addWall(plan, L, v(4, 0), v(4, 4), spec);
    addWall(plan, L, v(4, 4), v(0, 4), spec);
    addWall(plan, L, v(0, 4), v(0, 0), { ...spec, bulge: 0.4 });
    const faces = detectFaces(plan, L);
    expect(faces.length).toBe(1);
    expect(Math.abs(faces[0].grossArea - 16)).toBeGreaterThan(0.5);
  });

  it("removes the room when a wall is deleted", () => {
    const plan = createPlan();
    rect(plan, 0, 0, 4, 4);
    syncRooms(plan, (n) => `R${n}`);
    deleteWall(plan, plan.walls[0].id);
    syncRooms(plan, (n) => `R${n}`);
    expect(plan.rooms.length).toBe(0);
  });
});

describe("costs", () => {
  it("prices a floor at R$ 56/m² without waste", () => {
    const plan = createPlan();
    plan.materials.find((m) => m.id === "mat_floor_ceramic")!.waste = 0;
    plan.settings.paintMaterialId = null;
    rect(plan, 0, 0, 4, 4);
    syncRooms(plan, (n) => `R${n}`);
    const b = computeBudget(plan);
    const floor = b.lines.find((l) => l.category === "floor")!;
    expect(floor.quantity).toBeCloseTo(3.85 * 3.85);
    expect(floor.subtotal).toBeCloseTo(3.85 * 3.85 * 56);
  });

  it("deducts openings from wall area", () => {
    const plan = createPlan();
    const L = plan.levels[0].id;
    const [w] = addWall(plan, L, v(0, 0), v(5, 0), spec);
    expect(wallNetArea(plan, w)).toBeCloseTo(14);
    addOpening(plan, w, "window", 2.5);
    expect(wallNetArea(plan, w)).toBeCloseTo(14 - 1.44);
    plan.settings.deductOpeningsMinArea = 2;
    expect(wallNetArea(plan, w)).toBeCloseTo(14);
  });

  it("splits a wall into pieces around a window", () => {
    const plan = createPlan();
    const L = plan.levels[0].id;
    const [w] = addWall(plan, L, v(0, 0), v(5, 0), spec);
    addOpening(plan, w, "window", 2.5);
    const pieces = wallPieces(plan, plan.walls[0]);
    expect(pieces.length).toBe(4); // left, below, above, right
  });
});

describe("editing helpers", () => {
  it("keeps a window's relative position when its wall is stretched", async () => {
    const { normalizeOpenings } = await import("./plan");
    const plan = createPlan();
    const L = plan.levels[0].id;
    const [w] = addWall(plan, L, v(0, 0), v(4, 0), spec);
    addOpening(plan, w, "window", 1);
    const prev = structuredClone(plan);
    plan.nodes.find((n) => n.x === 4)!.x = 8;
    normalizeOpenings(prev, plan);
    expect(plan.openings[0].offset).toBeCloseTo(2);
  });

  it("clamps or removes openings when a wall gets too short", async () => {
    const { normalizeOpenings } = await import("./plan");
    const plan = createPlan();
    const L = plan.levels[0].id;
    const [w] = addWall(plan, L, v(0, 0), v(4, 0), spec);
    addOpening(plan, w, "window", 3);
    let prev = structuredClone(plan);
    plan.nodes.find((n) => n.x === 4)!.x = 1;
    normalizeOpenings(prev, plan);
    expect(plan.openings[0].width).toBeLessThan(1);
    prev = structuredClone(plan);
    plan.nodes.find((n) => n.x === 1)!.x = 0.2;
    normalizeOpenings(prev, plan);
    expect(plan.openings.length).toBe(0);
  });

  it("merges two adjacent rooms by removing the shared wall", async () => {
    const { mergeRooms } = await import("./rooms");
    const plan = createPlan();
    rect(plan, 0, 0, 6, 4);
    addWall(plan, plan.levels[0].id, v(4, 0), v(4, 4), spec);
    syncRooms(plan, (n) => `R${n}`);
    expect(plan.rooms.length).toBe(2);
    const res = mergeRooms(plan, plan.rooms.map((r) => r.id));
    expect(res.ok).toBe(true);
    syncRooms(plan, (n) => `R${n}`);
    expect(plan.rooms.length).toBe(1);
    expect(plan.walls.length).toBe(4); // top and bottom walls joined back into single walls
    expect(levelRooms(plan, plan.levels[0].id)[0].grossArea).toBeCloseTo(24);
  });

  it("refuses to merge rooms that don't touch", async () => {
    const { mergeRooms } = await import("./rooms");
    const plan = createPlan();
    rect(plan, 0, 0, 3, 3);
    rect(plan, 5, 0, 8, 3);
    syncRooms(plan, (n) => `R${n}`);
    expect(mergeRooms(plan, plan.rooms.map((r) => r.id))).toEqual({ ok: false, reason: "notAdjacent" });
  });

  it("joins collinear walls and keeps door positions", async () => {
    const { joinWallsAtNode } = await import("./plan");
    const plan = createPlan();
    const L = plan.levels[0].id;
    addWall(plan, L, v(0, 0), v(3, 0), spec);
    const [w2] = addWall(plan, L, v(3, 0), v(6, 0), spec);
    addOpening(plan, w2, "door", 1.5);
    const mid = plan.nodes.find((n) => n.x === 3)!.id;
    joinWallsAtNode(plan, mid);
    expect(plan.walls.length).toBe(1);
    expect(plan.openings[0].offset).toBeCloseTo(4.5);
  });

  it("mirrors a door whose wall gets reversed by a join, so it still opens the same way", async () => {
    const { joinWallsAtNode } = await import("./plan");
    const plan = createPlan();
    const L = plan.levels[0].id;
    addWall(plan, L, v(0, 0), v(3, 0), spec);
    const [w2] = addWall(plan, L, v(6, 0), v(3, 0), spec); // runs the other way
    addOpening(plan, w2, "door", 1);
    expect(plan.openings[0].flip).toBe(false);
    joinWallsAtNode(plan, plan.nodes.find((n) => n.x === 3)!.id);
    const d = plan.openings[0];
    expect(d.offset).toBeCloseTo(5);
    expect(d.flip).toBe(true);
    expect(d.hingeEnd).toBe(true);
  });
});

describe("room identity", () => {
  it("keeps a room's name when its walls are moved away from the old anchor", () => {
    const plan = createPlan();
    rect(plan, 0, 0, 2, 2);
    syncRooms(plan, (n) => `R${n}`);
    plan.rooms[0].name = "Varanda";
    for (const n of plan.nodes) { n.x += 1.5; n.y += 1.5; }
    syncRooms(plan, (n) => `R${n}`);
    expect(plan.rooms.length).toBe(1);
    expect(plan.rooms[0].name).toBe("Varanda");
  });
});

describe("thumbnail", () => {
  it("draws walls and rooms as SVG", async () => {
    const { planThumbnail } = await import("./thumbnail");
    const plan = createPlan();
    rect(plan, 0, 0, 4, 3);
    syncRooms(plan, (n) => `R${n}`);
    const svg = planThumbnail(plan);
    expect(svg.startsWith("<svg")).toBe(true);
    expect((svg.match(/<polygon/g) ?? []).length).toBe(5); // 4 walls + 1 room
  });
});

describe("wall finishes", () => {
  const room = () => {
    const plan = createPlan();
    rect(plan, 0, 0, 4, 4);
    syncRooms(plan, (n) => `R${n}`);
    return plan;
  };
  const finishLine = (plan: Plan) => computeBudget(plan).lines.find((l) => l.category === "finish");
  const paintQty = (plan: Plan) => computeBudget(plan).lines.filter((l) => l.category === "paint").reduce((q, l) => q + l.quantity, 0);

  it("knows which wall side faces the room, along the inner surface", async () => {
    const { levelFaces } = await import("./finishes");
    const plan = room();
    const faces = levelFaces(plan, plan.levels[0].id);
    expect(faces.length).toBe(8);
    const inside = faces.filter((f) => f.roomId);
    expect(inside.length).toBe(4);
    for (const f of inside) expect(f.length).toBeCloseTo(3.85);
    // The inner side's offset points into the room.
    const { facePolyline } = await import("./finishes");
    for (const f of inside) {
      const w = plan.walls.find((x) => x.id === f.wallId)!;
      const mid = facePolyline(plan, w, f.side, 0.5);
      const p = v((mid[0].x + mid[mid.length - 1].x) / 2, (mid[0].y + mid[mid.length - 1].y) / 2);
      expect(p.x > 0 && p.x < 4 && p.y > 0 && p.y < 4).toBe(true);
    }
  });

  it("paints everything when there is no finish", () => {
    const plan = room();
    expect(finishLine(plan)).toBeUndefined();
    // Inner faces use the trimmed length, outer faces the centerline.
    expect(paintQty(plan)).toBeCloseTo((4 * 3.85 + 4 * 4) * 2.8);
  });

  it("tiles a room's walls up to the ceiling or up to a height", () => {
    const plan = room();
    plan.rooms[0].wallFinish = { materialId: "mat_finish_ceramic", height: null };
    expect(finishLine(plan)!.quantity).toBeCloseTo(4 * 3.85 * 2.8);
    expect(paintQty(plan)).toBeCloseTo(4 * 4 * 2.8);
    plan.rooms[0].wallFinish = { materialId: "mat_finish_ceramic", height: 1.5 };
    expect(finishLine(plan)!.quantity).toBeCloseTo(4 * 3.85 * 1.5);
    expect(paintQty(plan)).toBeCloseTo(4 * 4 * 2.8 + 4 * 3.85 * 1.3);
    const b = computeBudget(plan);
    expect(b.rooms[0].finishArea).toBeCloseTo(4 * 3.85 * 1.5);
  });

  it("only deducts the part of a window inside the tiled band", () => {
    const plan = room();
    const w = plan.walls[0];
    addOpening(plan, w.id, "window", 2); // 1.2 × 1.2, sill 1.0
    plan.rooms[0].wallFinish = { materialId: "mat_finish_ceramic", height: 1.5 };
    expect(finishLine(plan)!.quantity).toBeCloseTo(4 * 3.85 * 1.5 - 1.2 * 0.5);
    // Paint: outer faces lose the whole window, the inner face loses the part above the band.
    expect(paintQty(plan)).toBeCloseTo(4 * 4 * 2.8 - 1.44 + 4 * 3.85 * 1.3 - 1.2 * 0.7);
  });

  it("lets one wall side differ from the room (e.g. an untiled laundry wall)", async () => {
    const { levelFaces } = await import("./finishes");
    const plan = room();
    plan.rooms[0].wallFinish = { materialId: "mat_finish_ceramic", height: null };
    const f = levelFaces(plan, plan.levels[0].id).find((x) => x.roomId)!;
    plan.walls.find((w) => w.id === f.wallId)!.finishes = { [f.side]: { materialId: null, height: null } };
    expect(finishLine(plan)!.quantity).toBeCloseTo(3 * 3.85 * 2.8);
    // An outside face can get a finish too.
    const out = levelFaces(plan, plan.levels[0].id).find((x) => !x.roomId)!;
    plan.walls.find((w) => w.id === out.wallId)!.finishes = { [out.side]: { materialId: "mat_finish_stone", height: 1 } };
    expect(computeBudget(plan).lines.find((l) => l.material?.id === "mat_finish_stone")!.quantity).toBeCloseTo(4);
  });

  it("keeps side overrides when walls are split and joined", async () => {
    const { splitWallInHalf, joinWallsAtNode } = await import("./plan");
    const plan = createPlan();
    const L = plan.levels[0].id;
    const [id] = addWall(plan, L, v(0, 0), v(4, 0), spec);
    plan.walls[0].finishes = { left: { materialId: "mat_finish_ceramic", height: 1.2 } };
    const node = splitWallInHalf(plan, id)!;
    expect(plan.walls.every((w) => w.finishes?.left?.height === 1.2)).toBe(true);
    // Reverse one half, then join: the joined wall still has the finish on the same physical side.
    const second = plan.walls.find((w) => w.id !== id)!;
    [second.a, second.b] = [second.b, second.a];
    second.finishes = { right: second.finishes!.left };
    plan.walls[0].finishes = undefined;
    joinWallsAtNode(plan, node);
    const w = plan.walls[0];
    const a = plan.nodes.find((n) => n.id === w.a)!;
    const side = a.x < 1 ? "left" : "right";
    expect(w.finishes?.[side]?.materialId).toBe("mat_finish_ceramic");
  });

  it("cuts doors and windows out of the tiled band", async () => {
    const { bandRects } = await import("./finishes");
    const plan = createPlan();
    const [id] = addWall(plan, plan.levels[0].id, v(0, 0), v(5, 0), spec);
    const w = plan.walls.find((x) => x.id === id)!;
    addOpening(plan, id, "door", 1); // 0.8 × 2.1
    addOpening(plan, id, "window", 3.5); // 1.2 × 1.2, sill 1.0
    const rects = bandRects(plan, w, 0, 5, 1.5);
    const area = rects.reduce((s, r) => s + (r.s1 - r.s0) * (r.z1 - r.z0), 0);
    expect(area).toBeCloseTo(5 * 1.5 - 0.8 * 1.5 - 1.2 * 0.5);
  });
});

describe("wall height", () => {
  it("pulls windows down when their wall gets lower", async () => {
    const { normalizeOpenings } = await import("./plan");
    const plan = createPlan();
    const [id] = addWall(plan, plan.levels[0].id, v(0, 0), v(4, 0), spec);
    addOpening(plan, id, "window", 2); // sill 1.0, height 1.2
    const prev = structuredClone(plan);
    plan.walls[0].height = 0.9;
    normalizeOpenings(prev, plan);
    const o = plan.openings[0];
    expect(o.sill).toBeCloseTo(0.6);
    expect(o.sill + o.height).toBeLessThanOrEqual(0.9 + 1e-9);
    expect(Math.max(...wallPieces(plan, plan.walls[0]).map((p) => p.z1))).toBeLessThanOrEqual(0.9 + 1e-9);
  });
});

describe("old plans", () => {
  it("get the wall finish materials when opened", async () => {
    const { upgradePlan } = await import("./plan");
    const plan = createPlan();
    plan.materials = plan.materials.filter((m) => m.category !== "finish");
    upgradePlan(plan);
    expect(plan.materials.filter((m) => m.category === "finish").length).toBe(3);
    upgradePlan(plan);
    expect(plan.materials.filter((m) => m.category === "finish").length).toBe(3);
  });
});

describe("paint, ceilings and roof", () => {
  const room = () => {
    const plan = createPlan();
    rect(plan, 0, 0, 4, 4);
    syncRooms(plan, (n) => `R${n}`);
    return plan;
  };
  const qty = (plan: Plan, id: string) => computeBudget(plan).lines.find((l) => l.material?.id === id)?.quantity ?? 0;

  it("uses exterior paint on outside faces and interior paint inside", () => {
    const plan = room();
    expect(qty(plan, "mat_paint_acrylic")).toBeCloseTo(4 * 3.85 * 2.8);
    expect(qty(plan, "mat_paint_exterior")).toBeCloseTo(4 * 4 * 2.8);
    // An open room (balcony) counts as outside.
    plan.rooms[0].open = true;
    expect(qty(plan, "mat_paint_acrylic")).toBeCloseTo(0);
    expect(qty(plan, "mat_paint_exterior")).toBeCloseTo((4 * 3.85 + 4 * 4) * 2.8);
  });

  it("prices each room's ceiling by its usable area", () => {
    const plan = room();
    expect(plan.rooms[0].ceilingMaterialId).toBe("mat_ceiling_slab");
    plan.rooms[0].ceilingMaterialId = "mat_ceiling_plaster";
    expect(qty(plan, "mat_ceiling_plaster")).toBeCloseTo(3.85 * 3.85);
    plan.rooms[0].ceilingMaterialId = null;
    expect(qty(plan, "mat_ceiling_plaster")).toBe(0);
  });

  it("estimates a one-floor roof with slope and eaves", async () => {
    const { roofEstimate } = await import("./roof");
    const plan = room();
    plan.settings.roof = { materialId: "mat_roof_ceramic", slope: 0, overhang: 0.5 };
    let r = roofEstimate(plan);
    expect(r.levels[0].exposed).toBeCloseTo(16);
    expect(r.levels[0].eaves).toBeCloseTo(16);
    expect(r.area).toBeCloseTo(16 + 16 * 0.5);
    plan.settings.roof.slope = 35;
    r = roofEstimate(plan);
    expect(r.area).toBeCloseTo(24 * Math.sqrt(1 + 0.35 ** 2));
    expect(qty(plan, "mat_roof_ceramic")).toBeCloseTo(r.area);
    plan.rooms[0].open = true;
    expect(roofEstimate(plan).area).toBe(0);
  });

  it("only roofs the part of a floor that the floor above doesn't cover", async () => {
    const { examplePlan } = await import("./example");
    const { roofEstimate } = await import("./roof");
    const plan = examplePlan("en-US");
    plan.settings.roof = { materialId: "mat_roof_ceramic", slope: 0, overhang: 0 };
    const r = roofEstimate(plan);
    const [ground, upper] = r.levels;
    expect(ground.exposed).toBeCloseTo(80 - 48, 0);
    expect(upper.exposed).toBeCloseTo(48, 0);
    // Ground floor eaves: the outside walls not under the upper floor (4 + 8 + 4 m).
    expect(ground.eaves).toBeCloseTo(16, 1);
    expect(upper.eaves).toBeCloseTo(28, 1);
  });

  it("upgrades old plans with exterior paint, ceilings and a roof", async () => {
    const { upgradePlan } = await import("./plan");
    const plan = room() as Plan & { settings: Record<string, unknown> };
    plan.materials = plan.materials.filter((m) => m.category !== "ceiling" && m.category !== "roof" && m.id !== "mat_paint_exterior");
    delete (plan.settings as Partial<Plan["settings"]>).exteriorPaintMaterialId;
    delete (plan.settings as Partial<Plan["settings"]>).roof;
    delete plan.rooms[0].ceilingMaterialId;
    upgradePlan(plan);
    expect(plan.settings.exteriorPaintMaterialId).toBe("mat_paint_exterior");
    expect(plan.materials.some((m) => m.id === "mat_paint_exterior")).toBe(true);
    expect(plan.settings.roof.materialId).toBe("mat_roof_ceramic");
    expect(plan.rooms[0].ceilingMaterialId).toBe("mat_ceiling_slab");
  });
});

describe("openings on short walls", () => {
  it("narrows a new window to fit a short wall between corners", () => {
    const plan = createPlan();
    rect(plan, 0, 0, 1.3, 2); // 1.30 m wall with walls 0.15 thick at both corners
    const w = plan.walls.find((x) => Math.abs(wallLength(plan, x) - 1.3) < 1e-9)!;
    const id = addOpening(plan, w.id, "window", 0.65);
    expect(id).not.toBeNull();
    const o = plan.openings[0];
    // 1.30 - 2 × (0.075 half-thickness + 0.05 margin) = 1.05
    expect(o.width).toBeCloseTo(1.05);
    expect(o.offset).toBeCloseTo(0.65);
  });

  it("still refuses a window where even the smallest one doesn't fit", () => {
    const plan = createPlan();
    rect(plan, 0, 0, 0.6, 2);
    const w = plan.walls.find((x) => Math.abs(wallLength(plan, x) - 0.6) < 1e-9)!;
    expect(addOpening(plan, w.id, "window", 0.3)).toBeNull();
  });

  it("fits a window into the gap left next to a door", () => {
    const plan = createPlan();
    const L = plan.levels[0].id;
    const [w] = addWall(plan, L, v(0, 0), v(2.5, 0), spec);
    addOpening(plan, w, "door", 0.5); // door 0.8 wide, from 0.10 to 0.90
    addOpening(plan, w, "window", 1.7);
    const win = plan.openings.find((o) => o.type === "window")!;
    expect(win.width).toBeCloseTo(1.2);
    expect(win.offset - win.width / 2).toBeGreaterThanOrEqual(0.95 - 1e-9);
  });
});

describe("room labels", () => {
  it("move by the room's label offset, but never outside the room", () => {
    const plan = createPlan();
    rect(plan, 0, 0, 4, 3);
    syncRooms(plan, (n) => `R${n}`);
    const room = plan.rooms[0];
    const base = levelRooms(plan, plan.levels[0].id)[0].label;
    room.labelOffset = { x: 1, y: 0.5 };
    expect(levelRooms(plan, plan.levels[0].id)[0].label).toEqual({ x: base.x + 1, y: base.y + 0.5 });
    room.labelOffset = { x: 10, y: 0 };
    expect(levelRooms(plan, plan.levels[0].id)[0].label).toEqual(base);
  });
});

describe("old plans get the new parts", () => {
  it("adds the glass door material and an empty notes list", async () => {
    const { upgradePlan } = await import("./plan");
    const plan = createPlan();
    plan.materials = plan.materials.filter((m) => m.id !== "mat_door_glass");
    delete plan.notes;
    upgradePlan(plan);
    const glass = plan.materials.find((m) => m.id === "mat_door_glass");
    expect(glass?.glass).toBe(true);
    expect(plan.materials.indexOf(glass!)).toBe(plan.materials.findIndex((m) => m.id === "mat_door_wood") + 1);
    expect(plan.notes).toEqual([]);
  });
});

describe("currency", () => {
  it("converts material prices between reais and dollars", async () => {
    const { convertPrices, rateBetween, withCurrency } = await import("./currency");
    const plan = createPlan();
    const door = () => plan.materials.find((m) => m.id === "mat_door_wood")!.price;
    expect(door()).toBe(650);
    convertPrices(plan, rateBetween("BRL", "USD", 5));
    expect(door()).toBe(130);
    expect(rateBetween("USD", "BRL", 5)).toBe(5);
    expect(rateBetween("EUR", "USD")).toBe(1);

    const usd = withCurrency(createPlan(), "USD");
    expect(usd.settings.currency).toBe("USD");
    expect(usd.materials.find((m) => m.id === "mat_door_wood")!.price).toBeCloseTo(650 / 5.5, 2);
    expect(withCurrency(usd, "USD")).toBe(usd);
  });
});
