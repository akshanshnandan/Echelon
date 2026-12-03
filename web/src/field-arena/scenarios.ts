import { budgetFor, draft, sizes, type Size } from "../gameplay/catalog";
import { dimensions, type Setup, type Side } from "../gameplay/field";
import type { FieldV3 } from "../gameplay/field-v3";
import { maps } from "../gameplay/terrain";

export type Scenario = { pool: "development"; seed: number; setup: Setup; mirrored: boolean };
export const pools = { development: [1000, 1999], reserved: [1_000_000, 1_999_999] } as const;

export function rng(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export function seat(side: Side, mirrored: boolean) {
  return (side === "blue") !== mirrored ? 0 : 1;
}

export function developmentGrid(seeds: readonly number[], limits: readonly Size[] = sizes): Scenario[] {
  if (!seeds.length || new Set(seeds).size !== seeds.length || !limits.length ||
      new Set(limits).size !== limits.length || limits.some(size => !sizes.includes(size))) {
    throw new Error("Expected distinct development seeds and supported formation limits");
  }
  return limits.flatMap(size => seeds.flatMap(seed =>
    (Object.keys(maps) as (keyof typeof maps)[]).flatMap(map => {
      const budget = budgetFor(size);
      const setup = { size, budget, map, difficulty: "Officer", blue: draft("Outriders", size), red: draft("Bulwark", size) } as const;
      const scenario = { pool: "development", seed, setup, mirrored: false } as const;
      validateScenario(scenario);
      return [scenario, { ...scenario, mirrored: true, setup: { ...setup, blue: setup.red, red: setup.blue } }];
    })));
}

export function validateScenario(scenario: Scenario) {
  const [first, last] = pools.development;
  if (scenario.pool !== "development" || !Number.isSafeInteger(scenario.seed) ||
      scenario.seed < first || scenario.seed > last || typeof scenario.mirrored !== "boolean") {
    throw new Error("This runner accepts only the development pool. Reserved scenarios are sealed.");
  }
}

export function seedDeployment(field: FieldV3, scenario: Scenario) {
  const { height } = dimensions(field.setup.size);
  const offsets = [0, 1].map(index => {
    const random = rng(scenario.seed * 17 + index);
    return Array.from({ length: field.setup.size }, () => Math.round((random() - .5) * 5000) / 1000);
  });
  const slots = { blue: 0, red: 0 };
  for (const unit of field.frame.units) {
    const y = unit.y + offsets[seat(unit.side, scenario.mirrored)][slots[unit.side]++];
    unit.y = Math.round((unit.side === "blue" ? y : height - y) * 1e6) / 1e6;
  }
}
