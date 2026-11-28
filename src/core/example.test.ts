import { describe, expect, it } from "vitest";
import { EXAMPLES, examplePlan } from "./example";
import { levelRooms } from "./rooms";
import { computeBudget } from "./costs";

it("builds the example house", () => {
  const plan = examplePlan("pt-BR");
  expect(levelRooms(plan, plan.levels[0].id).length).toBe(6);
  expect(levelRooms(plan, plan.levels[1].id).length).toBe(2);
  expect(plan.openings.length).toBe(13);
  expect(computeBudget(plan).total).toBeGreaterThan(0);
});

describe("examples", () => {
  const expected: Record<string, { rooms: number; openings: number }> = {
    twoStory: { rooms: 8, openings: 13 },
    compact: { rooms: 5, openings: 11 },
    studio: { rooms: 3, openings: 6 },
    family: { rooms: 8, openings: 16 },
  };
  for (const ex of EXAMPLES) {
    for (const locale of ["pt-BR", "en-US"] as const) {
      it(`${ex.id} (${locale}): every room is found and every door and window fits`, () => {
        const { plan, missed } = ex.build(locale);
        expect(missed).toEqual([]);
        const rooms = plan.levels.flatMap((l) => levelRooms(plan, l.id));
        expect(rooms.length).toBe(expected[ex.id].rooms);
        expect(rooms.every((r) => !/^(Cômodo|Room) \d+$/.test(r.room.name))).toBe(true);
        expect(plan.openings.length).toBe(expected[ex.id].openings);
        expect(computeBudget(plan).total).toBeGreaterThan(0);
      });
    }
  }

  it("the compact house matches its drawing: room areas", () => {
    const { plan } = EXAMPLES.find((e) => e.id === "compact")!.build("en-US");
    const areas = Object.fromEntries(levelRooms(plan, plan.levels[0].id).map((r) => [r.room.name, +r.netArea.toFixed(2)]));
    expect(areas["Bedroom 1"]).toBeCloseTo(10.4, 1);
    expect(areas["Bedroom 2"]).toBeCloseTo(10.77, 1);
    expect(areas["Laundry room"]).toBeCloseTo(11.38, 1);
  });
});
