import { expect, it } from "vitest";
import { examplePlan } from "./example";
import { levelRooms } from "./rooms";
import { computeBudget } from "./costs";

it("builds the example house", () => {
  const plan = examplePlan("pt-BR");
  const g = levelRooms(plan, plan.levels[0].id);
  const names = g.map((r) => `${r.room.name}=${r.netArea.toFixed(2)}`);
  console.log(names, plan.openings.length);
  expect(g.length).toBe(6);
  expect(levelRooms(plan, plan.levels[1].id).length).toBe(2);
  expect(plan.openings.length).toBe(13);
  expect(computeBudget(plan).total).toBeGreaterThan(0);
});
