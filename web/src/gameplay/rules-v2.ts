import { catalog, type UnitKind } from "./catalog";

export const version2 = "field-command-v2";
type Review = { [K in keyof (typeof catalog)[UnitKind]]: (typeof catalog)[UnitKind][K] extends number ? number : string };
export const rulesV2: Record<UnitKind, Review> = {
  line: { ...catalog.line, damage: 11 },
  elite: { ...catalog.elite, cooldown: 6.6, damage: 14 },
  pike: { ...catalog.pike, health: 0.93, morale: 98, damage: 12 },
  archer: { ...catalog.archer, range: 17, damage: 9 },
  light: { ...catalog.light, speed: 3.2, damage: 16 },
  heavy: { ...catalog.heavy, health: 1.4, damage: 23 },
  field: { ...catalog.field, speed: 1.35, range: 27, cooldown: 9.5, damage: 29 },
  siege: { ...catalog.siege, cooldown: 16.5, damage: 37 },
};
