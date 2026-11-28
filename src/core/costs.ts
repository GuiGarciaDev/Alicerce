import type { Id, Material, MaterialCategory, Plan } from "./types";
import { materialById, wallLength, wallOpenings } from "./plan";
import { levelRooms } from "./rooms";
import { faceAreas, levelFaces } from "./finishes";
import { roofEstimate, type RoofEstimate } from "./roof";

export interface BudgetLine {
  key: string;
  category: MaterialCategory;
  material: Material | undefined;
  /** Quantity before waste. */
  quantity: number;
  unit: Material["unit"];
  /** Quantity including the waste allowance. */
  quantityWithWaste: number;
  subtotal: number;
}

export interface RoomCost {
  roomId: Id;
  levelId: Id;
  name: string;
  netArea: number;
  material: Material | undefined;
  /** Floor cost. */
  cost: number;
  /** Area of the room's walls covered by a finish (tiles…), m². */
  finishArea: number;
  /** Cost of that finish. */
  finishCost: number;
  ceiling: Material | undefined;
  /** Ceiling cost (0 for open rooms or rooms without a ceiling lining). */
  ceilingCost: number;
}

export interface Budget {
  lines: BudgetLine[];
  rooms: RoomCost[];
  total: number;
  floorArea: number;
  wallArea: number;
  /** Wall area covered by finishes (tiles, stone…), m². */
  finishArea: number;
  /** Wall area painted, m² (indoor + outdoor). */
  paintArea: number;
  /** Outdoor part of paintArea, m². */
  exteriorPaintArea: number;
  /** Ceiling lining area, m². */
  ceilingArea: number;
  roof: RoofEstimate;
  /** Built area per level (area inside wall centerlines), m². */
  builtArea: Record<Id, number>;
}

const lineCost = (m: Material | undefined, qty: number) => {
  const withWaste = qty * (1 + (m?.waste ?? 0) / 100);
  return { withWaste, cost: withWaste * (m?.price ?? 0) };
};

/** Net area of one face of a wall: length × height minus deductible openings. */
export function wallNetArea(plan: Plan, wallId: Id): number {
  const w = plan.walls.find((x) => x.id === wallId)!;
  const gross = wallLength(plan, w) * w.height;
  const min = plan.settings.deductOpeningsMinArea;
  const deduct = wallOpenings(plan, w.id)
    .map((o) => o.width * Math.min(o.height, w.height - o.sill))
    .filter((a) => a >= min)
    .reduce((s, a) => s + a, 0);
  return Math.max(0, gross - deduct);
}

export function computeBudget(plan: Plan): Budget {
  const acc = new Map<string, { category: MaterialCategory; materialId: Id; quantity: number }>();
  const addQty = (category: MaterialCategory, materialId: Id, q: number) => {
    const key = `${category}:${materialId}`;
    const cur = acc.get(key) ?? { category, materialId, quantity: 0 };
    cur.quantity += q;
    acc.set(key, cur);
  };

  const rooms: RoomCost[] = [];
  const builtArea: Record<Id, number> = {};
  let floorArea = 0;
  let ceilingArea = 0;
  for (const level of plan.levels) {
    let built = 0;
    for (const info of levelRooms(plan, level.id)) {
      const m = materialById(plan, info.room.floorMaterialId);
      addQty("floor", info.room.floorMaterialId, info.netArea);
      floorArea += info.netArea;
      built += info.grossArea;
      const ceiling = info.room.open ? undefined : materialById(plan, info.room.ceilingMaterialId);
      if (ceiling) {
        addQty("ceiling", ceiling.id, info.netArea);
        ceilingArea += info.netArea;
      }
      rooms.push({ roomId: info.room.id, levelId: level.id, name: info.room.name, netArea: info.netArea, material: m, cost: lineCost(m, info.netArea).cost, finishArea: 0, finishCost: 0, ceiling, ceilingCost: ceiling ? lineCost(ceiling, info.netArea).cost : 0 });
    }
    builtArea[level.id] = built;
  }

  let wallArea = 0;
  for (const w of plan.walls) {
    const net = wallNetArea(plan, w.id);
    wallArea += net;
    addQty("wall", w.materialId, net);
  }

  // Wall faces: the finished band (tiles…) and paint on the rest.
  let finishArea = 0;
  let paintArea = 0;
  let exteriorPaintArea = 0;
  const wallsById = new Map(plan.walls.map((w) => [w.id, w]));
  for (const level of plan.levels) {
    for (const face of levelFaces(plan, level.id)) {
      const w = wallsById.get(face.wallId)!;
      const a = faceAreas(plan, w, face);
      paintArea += a.paint;
      if (face.outdoor) exteriorPaintArea += a.paint;
      const paint = face.outdoor ? plan.settings.exteriorPaintMaterialId : plan.settings.paintMaterialId;
      if (paint) addQty("paint", paint, a.paint);
      if (face.finish.materialId && a.finish > 0) {
        finishArea += a.finish;
        addQty("finish", face.finish.materialId, a.finish);
        const rc = face.roomId ? rooms.find((r) => r.roomId === face.roomId) : undefined;
        if (rc) {
          rc.finishArea += a.finish;
          rc.finishCost += lineCost(materialById(plan, face.finish.materialId), a.finish).cost;
        }
      }
    }
  }

  for (const o of plan.openings) addQty(o.type, o.materialId, 1);

  const roof = roofEstimate(plan);
  if (plan.settings.roof.materialId && roof.area > 0) addQty("roof", plan.settings.roof.materialId, roof.area);

  const order: MaterialCategory[] = ["floor", "wall", "finish", "paint", "ceiling", "roof", "door", "window"];
  const lines: BudgetLine[] = [...acc.entries()]
    .map(([key, x]) => {
      const m = materialById(plan, x.materialId);
      const { withWaste, cost } = lineCost(m, x.quantity);
      return { key, category: x.category, material: m, quantity: x.quantity, unit: m?.unit ?? (x.category === "door" || x.category === "window" ? "un" : "m2"), quantityWithWaste: withWaste, subtotal: cost };
    })
    .filter((l) => l.quantity > 1e-9)
    .sort((a, b) => order.indexOf(a.category) - order.indexOf(b.category));

  return { lines, rooms, total: lines.reduce((s, l) => s + l.subtotal, 0), floorArea, wallArea, finishArea, paintArea, exteriorPaintArea, ceilingArea, roof, builtArea };
}
