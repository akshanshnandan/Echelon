// Uniform looks for the 3D army layer. Side decides the coat colour (Blue coats are blue, Red
// coats are red, exactly as the 2D figures in gameplay/soldiers.ts); faction decides headgear,
// facings, trousers and the flag device. A readability filter keeps red off Blue figures so the
// two sides never blur together. Original palette, no external assets.
import type { FactionId } from "../../gameplay/factions";
import type { Side } from "../../gameplay/field";

export type Headgear = "shako" | "belgic" | "bearskin" | "tallShako" | "morion" | "archerHat" | "riflesShako" | "cap"
  | "bicorne" | "busby" | "helmet";
export type Device = "diamond" | "cross" | "eagle";

export type Look = {
  coat: number; facing: number; trousers: number; belts: number; skin: number; boots: number; metal: number;
  brass: number; wood: number; hat: number; plume: number; flag: number; flagDevice: number; device: Device; gold: number;
  carriage: number; horse: readonly number[]; saddle: number; headgear: Record<"line" | "elite" | "light" | "crew", Headgear>;
  pompom: number | null;
};

export const coatColor: Record<Side, number> = { blue: 0x4a7fb8, red: 0xa34539 };
const flagColor: Record<Side, number> = { blue: 0x2c5a9a, red: 0xa3342b };
export const riflesGreen = 0x33503a;

type FactionStyle = { facing: number; trousers: number; plume: number; device: Device; deviceColor: number; carriage: number;
  headgear: Look["headgear"]; pompom: number | null };
const factionStyle: Record<FactionId, FactionStyle> = {
  france: { facing: 0xc8402f, trousers: 0xe4dfd0, plume: 0xc8402f, device: "diamond", deviceColor: 0xf2eee2, carriage: 0x5b6b3a,
    headgear: { line: "shako", elite: "bearskin", light: "shako", crew: "shako" }, pompom: null },
  britain: { facing: 0xe0c25a, trousers: 0x8a8d93, plume: 0xf0ede4, device: "cross", deviceColor: 0xf2eee2, carriage: 0x5f6e78,
    headgear: { line: "belgic", elite: "bearskin", light: "busby", crew: "belgic" }, pompom: null },
  prussia: { facing: 0xb8342c, trousers: 0x5a5d63, plume: 0x1e1e22, device: "eagle", deviceColor: 0xf2eee2, carriage: 0x4a5560,
    headgear: { line: "shako", elite: "tallShako", light: "busby", crew: "shako" }, pompom: 0xf2eee2 },
  neutral: { facing: 0x2f6b47, trousers: 0xd8d0b4, plume: 0x2f6b47, device: "diamond", deviceColor: 0xf2eee2, carriage: 0x6b5a3a,
    headgear: { line: "shako", elite: "bearskin", light: "shako", crew: "shako" }, pompom: null },
};

/** True for colours a viewer would call red/orange (hue near 0, saturated). */
export function reddish(hex: number) {
  const r = (hex >> 16) & 255, g = (hex >> 8) & 255, b = hex & 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  if (max - min < 40) return false;
  let h: number;
  if (max === r) h = ((g - b) / (max - min) + 6) % 6; else if (max === g) h = (b - r) / (max - min) + 2; else h = (r - g) / (max - min) + 4;
  return h < 0.55 || h > 5.4;
}

const cache = new Map<string, Look>();
export function lookFor(side: Side, faction: FactionId): Look {
  const key = `${side}|${faction}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const style = factionStyle[faction] ?? factionStyle.neutral;
  const blue = side === "blue";
  // Readability: never red on a Blue figure; never a facing that matches its own coat.
  let facing = style.facing;
  if (blue && reddish(facing)) facing = 0xe4dccb;
  if (!blue && reddish(facing)) facing = 0xece5d0;
  let plume = style.plume;
  if (blue && reddish(plume)) plume = 0xf0ede4;
  const look: Look = {
    coat: coatColor[side], facing, trousers: style.trousers, belts: 0xeae6da, skin: 0xd9a77f, boots: 0x1b1a1a, metal: 0xb9bec4,
    brass: 0xc9a44a, wood: 0x6b4a2c, hat: 0x17171a, plume, flag: flagColor[side], flagDevice: style.deviceColor,
    device: style.device, gold: 0xd8b04a, carriage: style.carriage, horse: [0x4a3020, 0x2b1d14, 0x6e4a2e, 0x1d1714, 0x8a6a4a],
    saddle: blue ? 0x2c4a78 : 0x7a2a22, headgear: style.headgear, pompom: style.pompom,
  };
  cache.set(key, look);
  return look;
}
