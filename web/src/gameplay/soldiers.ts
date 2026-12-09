// Soldier figures for the battle canvas. Each regiment is drawn as a small block of figures
// laid out by formation, sized in world units, and painted from a cached sprite atlas. The
// figure count follows the regiment's strength. Poses come from recent battle events (volleys,
// melee, incoming fire), so the canvas animates what the simulation reported and nothing else.
import { paintSoldier, soldierPalettes, type SoldierPalette, type SoldierPose } from "./soldier-model";

export type FigureLayout = "line" | "column" | "square";
/** Positions in regiment-local units: +x is the facing direction, y runs along the front. */
export type Slot = { x: number; y: number; angle: number };

const horse = (kind: string) => kind === "light" || kind === "heavy";
const gun = (kind: string) => kind === "field" || kind === "siege";

/** How many figures represent a regiment at full strength, by army size, zoom and effects. */
export function figureCap(size: number, zoom: number, reduced: boolean) {
  if (reduced) return 6;
  const base = size >= 25 ? 8 : size >= 15 ? 10 : 12;
  return zoom >= 1.8 ? base + 6 : base;
}

export function figureCount(alive: number, people: number, cap: number) {
  if (alive <= 0) return 0;
  return Math.max(1, Math.min(cap, Math.ceil(cap * alive / Math.max(1, people))));
}

/**
 * Figure slots for one regiment, in model units (multiply by the figure scale). The block is
 * centred on the regiment so the authoritative position stays at its middle.
 */
export function formationSlots(kind: string, layout: FigureLayout, count: number): Slot[] {
  if (count <= 0) return [];
  if (gun(kind)) {
    // One gun at the front, the crew behind it.
    const crew = Math.max(0, Math.min(4, count - 1));
    return [{ x: .55, y: 0, angle: 0 },
      ...Array.from({ length: crew }, (_, i) => ({ x: -.75 - Math.floor(i / 2) * .55, y: (i % 2 ? .38 : -.38), angle: 0 }))];
  }
  const mounted = horse(kind);
  // Wide enough that a line facing east or west reads as a line, not a stack of figures.
  const front = mounted ? .9 : .72, depth = mounted ? 1.2 : .8;
  if (layout === "square") {
    const perSide = Math.max(1, Math.ceil(count / 4));
    const half = Math.max(.6, (perSide - 1) * front / 2 + front * .6);
    return Array.from({ length: count }, (_, i) => {
      const side = i % 4, t = (Math.floor(i / 4) - (perSide - 1) / 2) * front;
      return ([{ x: half, y: t, angle: 0 }, { x: -t, y: half, angle: Math.PI / 2 },
        { x: -half, y: -t, angle: Math.PI }, { x: t, y: -half, angle: -Math.PI / 2 }] as Slot[])[side];
    });
  }
  // Extra figures at close zoom deepen the line rather than widening it past the regiment.
  const files = layout === "column" ? 2 : Math.max(1, Math.ceil(count / (kind === "pike" || count > 12 ? 3 : 2)));
  const ranks = Math.ceil(count / files);
  return Array.from({ length: count }, (_, i) => {
    const rank = Math.floor(i / files), file = i % files;
    const inRank = Math.min(files, count - rank * files);
    return { x: ((ranks - 1) / 2 - rank) * depth, y: (file - (inRank - 1) / 2) * front, angle: 0 };
  });
}

/** Ownership decides the uniform, so the two armies never share a coat colour. */
// The blue army's coat is lifted and its red facings replaced so no red shows on blue figures.
const bluePalette: SoldierPalette = { ...soldierPalettes.french, coat: "#4a7fb8", cuff: "#d9d2b6" };
export const paletteFor = (side: "blue" | "red"): SoldierPalette => side === "blue" ? bluePalette : soldierPalettes.british;

const atlas = new Map<string, HTMLCanvasElement>();
export const atlasLimit = 1400;
const levels = [16, 24, 32, 48, 64, 96, 128];
/** Smallest cached tile size that is at least the size it will be drawn at. */
export const tileLevel = (pixels: number) => levels.find(level => level >= pixels) ?? levels[levels.length - 1];
export const atlasSize = () => atlas.size;
// The battle map is seen from above, so figures use a steeper view than the Arena's camera.
const pitch = .9;

export function soldierTile(pose: SoldierPose, direction: number, pixels: number) {
  const level = tileLevel(pixels);
  const key = `${pose.kind}/${pose.palette.coat}/${direction}/${pose.gait}/${pose.fire ? 1 : 0}/${pose.attack ?? 0}/${pose.hit ?? 0}/` +
    `${pose.recoil ?? 0}/${pose.fallen ? 1 : 0}/${pose.pose ?? 0}/${level}`;
  let tile = atlas.get(key);
  if (tile) return tile;
  tile = document.createElement("canvas");
  tile.width = tile.height = level;
  const context = tile.getContext("2d");
  if (context) paintSoldier(context, pose, direction * Math.PI / 8, pitch, level);
  atlas.set(key, tile);
  if (atlas.size > atlasLimit) atlas.delete(atlas.keys().next().value!);
  return tile;
}

/** Sprite direction (0–15) for a world facing angle. */
export const direction = (angle: number) => ((Math.round(angle / (Math.PI / 8)) % 16) + 16) % 16;
