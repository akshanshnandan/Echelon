// Shared presentation helpers for the parchment campaign map. Nothing here affects rules.
import type { ProvinceDef, Scenario } from "../campaign";

export type Point = [number, number];

/** The Five Crowns lattice places province centres at 10 + 20·column. */
export const cellSize = 20;

export const gridOf = (def: Pick<ProvinceDef, "x" | "y">) =>
  ({ col: Math.round((def.x - cellSize / 2) / cellSize), row: Math.round((def.y - cellSize / 2) / cellSize) });

/** Heraldic colours for each nation, drawn from the shared palette roles (crimson, brass, military, accent). */
const heraldry = ["#701d18", "#4a6684", "#5d6b3a", "#a68143", "#5b3a5e", "#2f5d5a"];
const fiveCrownsHeraldry: Record<string, string> = {
  valdoria: "#701d18", brenn: "#4a6684", kesh: "#5d6b3a", thalor: "#a68143", corvane: "#5b3a5e",
};
export function nationColours(scenario: Scenario): Record<string, string> {
  return Object.fromEntries(scenario.nations.map((n, i) => [n.id, fiveCrownsHeraldry[n.id] ?? heraldry[i % heraldry.length]]));
}
