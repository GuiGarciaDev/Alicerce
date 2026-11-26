import type { Id, Material, MaterialCategory, Plan } from "./types";
import { materialById, wallLength, wallOpenings } from "./plan";
import { levelRooms } from "./rooms";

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
  cost: number;
}

export interface Budget {
  lines: BudgetLine[];
  rooms: RoomCost[];
  total: number;
  floorArea: number;
  wallArea: number;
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
  for (const level of plan.levels) {
    let built = 0;
    for (const info of levelRooms(plan, level.id)) {
      const m = materialById(plan, info.room.floorMaterialId);
      addQty("floor", info.room.floorMaterialId, info.netArea);
      floorArea += info.netArea;
      built += info.grossArea;
      rooms.push({ roomId: info.room.id, levelId: level.id, name: info.room.name, netArea: info.netArea, material: m, cost: lineCost(m, info.netArea).cost });
    }
    builtArea[level.id] = built;
  }

  let wallArea = 0;
  for (const w of plan.walls) {
    const net = wallNetArea(plan, w.id);
    wallArea += net;
    addQty("wall", w.materialId, net);
    if (plan.settings.paintMaterialId) addQty("paint", plan.settings.paintMaterialId, net * 2);
  }

  for (const o of plan.openings) addQty(o.type, o.materialId, 1);

  const order: MaterialCategory[] = ["floor", "wall", "paint", "door", "window"];
  const lines: BudgetLine[] = [...acc.entries()]
    .map(([key, x]) => {
      const m = materialById(plan, x.materialId);
      const { withWaste, cost } = lineCost(m, x.quantity);
      return { key, category: x.category, material: m, quantity: x.quantity, unit: m?.unit ?? (x.category === "door" || x.category === "window" ? "un" : "m2"), quantityWithWaste: withWaste, subtotal: cost };
    })
    .filter((l) => l.quantity > 1e-9)
    .sort((a, b) => order.indexOf(a.category) - order.indexOf(b.category));

  return { lines, rooms, total: lines.reduce((s, l) => s + l.subtotal, 0), floorArea, wallArea, builtArea };
}
