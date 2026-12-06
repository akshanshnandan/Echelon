import type { Frame } from "../gameplay/field";
import type { Scenario } from "./runner";

const generals = ["balanced", "aggressive", "defensive", "maneuver"];
const maps = ["crossroads", "orchard", "countryside"];

export function hostedScenario(input: Record<string, unknown>): Scenario {
  const { seed, size, map, blue, red } = input;
  if (!Number.isInteger(seed) || (seed as number) < 1000 || (seed as number) > 1999 ||
      ![4, 8].includes(size as number) || !maps.includes(map as string) ||
      !generals.includes(blue as string) || !generals.includes(red as string))
    throw Error("Unsupported preview match setup");
  return { seed, size, map, blue, red, cadence: 10, swapped: false } as Scenario;
}

export function thinFrames(frames: Frame[]) {
  const last = frames.at(-1)?.tick;
  return frames.filter(frame => frame.tick % 3 === 0 || frame.tick === last);
}
