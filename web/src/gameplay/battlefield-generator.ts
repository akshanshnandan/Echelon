import { centerOf, dimensions, type Point } from "./field";
import type { Size } from "./catalog";
import type { Patch } from "./terrain";

export const archetypes = ["plains", "countryside", "forest", "river", "marshland", "settlement", "pass"] as const;
export type Archetype = typeof archetypes[number];
export type GeneratedBattlefield = { seed: number; archetype: Archetype };

function random(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ state >>> 15, 1 | state);
    value ^= value + Math.imul(value ^ value >>> 7, 61 | value);
    return ((value ^ value >>> 14) >>> 0) / 4294967296;
  };
}
const round = (n: number) => Math.round(n * 1e6) / 1e6;

/** Paired terrain opportunities and a continuous deployment-to-objective road. */
export function generateBattlefield(size: Size, spec: GeneratedBattlefield): Patch[] {
  const { width, height } = dimensions(size);
  const rng = random(spec.seed ^ (archetypes.indexOf(spec.archetype) + 1) * 0x9e3779b9);
  const result: Patch[] = [];
  const add = (x: number, y: number, rx: number, ry: number, kind: Patch["kind"]) =>
    result.push({ x: round(x * width), y: round(y * height), rx: round(rx * width), ry: round(ry * height), kind });
  // Roads are checked first by groundAt, so crossings remain useful through marsh.
  add(.5, .5, .47, .035, "road");
  if (spec.archetype === "river" || spec.archetype === "settlement" || spec.archetype === "countryside")
    add(.5, .5, .025, .43, "road");
  if (spec.archetype === "river") {
    add(.5, .5, .055, .47, "marsh");
    add(.5, .25, .075, .025, "road");
    add(.5, .75, .075, .025, "road");
  }
  if (spec.archetype === "marshland") {
    add(.36, .27, .12, .16, "marsh"); add(.64, .27, .12, .16, "marsh");
    add(.36, .73, .12, .16, "marsh"); add(.64, .73, .12, .16, "marsh");
  }
  if (spec.archetype === "pass") {
    add(.5, .11, .39, .095, "woods"); add(.5, .89, .39, .095, "woods");
    add(.5, .24, .24, .065, "marsh"); add(.5, .76, .24, .065, "marsh");
  }
  const count = spec.archetype === "plains" ? 1 : spec.archetype === "forest" ? 5 :
    spec.archetype === "settlement" ? 3 : spec.archetype === "pass" ? 2 : 3;
  for (let i = 0; i < count; i++) {
    const x = .29 + rng() * .105;
    const y = .21 + rng() * .58;
    const rx = (spec.archetype === "forest" ? .085 : .045) + rng() * .025;
    const ry = (spec.archetype === "forest" ? .105 : .07) + rng() * .04;
    const kind: Patch["kind"] = spec.archetype === "marshland" && i % 2 === 0 ? "marsh" : "woods";
    add(x, y, rx, ry, kind);
    add(1 - x, y, rx, ry, kind);
  }
  return result;
}

export function validateBattlefield(size: Size, spec: GeneratedBattlefield) {
  if (!Number.isInteger(spec.seed) || spec.seed < 0 || spec.seed > 0xffffffff || !archetypes.includes(spec.archetype)) return false;
  const { width, height } = dimensions(size);
  const patches = generateBattlefield(size, spec);
  const center = centerOf(size);
  const road = patches[0];
  if (road.kind !== "road" || Math.abs(road.x - center.x) > .001 || road.rx < width * .45) return false;
  const clearDeployment = (side: "blue" | "red") => {
    const x = side === "blue" ? width * .12 : width * .88;
    return [.2, .5, .8].every(fraction => patches.every(patch => patch.kind === "road" ||
      ((x - patch.x) / patch.rx) ** 2 + ((height * fraction - patch.y) / patch.ry) ** 2 > 1));
  };
  return clearDeployment("blue") && clearDeployment("red") &&
    ["blue", "red"].every(side => {
      const start: Point = { x: side === "blue" ? width * .12 : width * .88, y: center.y };
      return Math.abs(start.y - road.y) < road.ry;
    });
}

export function generatedLabel(spec: GeneratedBattlefield) {
  return `${spec.archetype[0].toUpperCase()}${spec.archetype.slice(1)} · seed ${spec.seed}`;
}
