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
