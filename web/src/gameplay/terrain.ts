import { dimensions, type Point, type Setup } from "./field";
import { generateBattlefield, type GeneratedBattlefield } from "./battlefield-generator";

export const maps = { crossroads: "Crossroads", orchard: "Orchard Vale" } as const;
export type MapId = keyof typeof maps;
export type Patch = Point & { rx: number; ry: number; kind: "woods" | "road" | "marsh" };

export function patches(size: Setup["size"], map: MapId, generated?: GeneratedBattlefield): Patch[] {
  if (generated) return generateBattlefield(size, generated);
  const { width, height } = dimensions(size);
  const specs: [number, number, number, number, Patch["kind"]][] = map === "orchard"
    ? [[0.5, 0.5, 0.48, 0.06, "road"], [0.25, 0.29, 0.13, 0.16, "woods"], [0.75, 0.71, 0.13, 0.16, "woods"],
       [0.44, 0.74, 0.11, 0.13, "marsh"], [0.56, 0.26, 0.11, 0.13, "marsh"]]
    : [[0.5, 0.5, 0.48, 0.045, "road"], [0.5, 0.5, 0.035, 0.48, "road"],
       [0.28, 0.24, 0.1, 0.12, "woods"], [0.72, 0.76, 0.1, 0.12, "woods"],
       [0.72, 0.24, 0.1, 0.12, "woods"], [0.28, 0.76, 0.1, 0.12, "woods"]];
  return specs.map(([x, y, rx, ry, kind]) => ({ x: x * width, y: y * height, rx: rx * width, ry: ry * height, kind }));
}

export function groundAt(ground: readonly Patch[], point: Point) {
  return ground.find(patch => ((point.x - patch.x) / patch.rx) ** 2 + ((point.y - patch.y) / patch.ry) ** 2 <= 1)?.kind ?? "open";
}
