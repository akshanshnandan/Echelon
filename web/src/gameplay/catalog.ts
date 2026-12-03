// Field Command v1 uses seconds, field units, and whole personnel.
export const catalog = {
  line: { name: "Line infantry", role: "Versatile front line", cost: 100, people: 120, health: 1, morale: 100, speed: 1.6, range: 12, cooldown: 7, ammo: 19, damage: 12, art: "▰", audio: "volley" },
  elite: { name: "Elite infantry", role: "Stubborn reserve", cost: 145, people: 100, health: 1.2, morale: 112, speed: 1.55, range: 11, cooldown: 7.5, ammo: 17, damage: 13, art: "◆", audio: "volley" },
  pike: { name: "Pikemen", role: "Stops mounted charges", cost: 80, people: 140, health: 1, morale: 104, speed: 1.5, range: 2.6, cooldown: 4.8, ammo: 0, damage: 14, art: "▲", audio: "clash" },
  archer: { name: "Archers", role: "Long-range skirmishers", cost: 90, people: 90, health: 0.85, morale: 88, speed: 1.85, range: 18, cooldown: 6, ammo: 23, damage: 10, art: "⌁", audio: "arrows" },
  light: { name: "Light cavalry", role: "Fast flankers", cost: 105, people: 75, health: 1.05, morale: 100, speed: 3, range: 2.8, cooldown: 4.1, ammo: 0, damage: 15, art: "❯", audio: "charge" },
  heavy: { name: "Heavy cavalry", role: "Shock against exposed infantry", cost: 155, people: 80, health: 1.35, morale: 112, speed: 2.45, range: 3, cooldown: 5.4, ammo: 0, damage: 22, art: "❯❯", audio: "charge" },
  field: { name: "Field artillery", role: "Mobile pressure at range", cost: 130, people: 55, health: 0.8, morale: 82, speed: 1.15, range: 26, cooldown: 13.5, ammo: 11, damage: 22, art: "⊕", audio: "cannon" },
  siege: { name: "Heavy artillery", role: "Siege fire with a wide dead zone", cost: 165, people: 65, health: 0.85, morale: 86, speed: 0.85, range: 34, cooldown: 19, ammo: 9, damage: 32, art: "✦", audio: "cannon" },
} as const;

export type UnitKind = keyof typeof catalog;
export type Size = 4 | 8 | 15 | 25;
// Public and historical rulesets remain limited to these sizes.
export const sizes: Size[] = [4, 8, 15];
export const speeds = [0.1, 0.25, 0.5, 1, 2, 4];
export const defaultSpeed = 0.25;
export const artillery = (kind: UnitKind) => kind === "field" || kind === "siege";
export const mounted = (kind: UnitKind) => kind === "light" || kind === "heavy";
export const budgetFor = (size: Size) => size * 115;
export const presets: Record<string, UnitKind[]> = {
  Vanguard: ["line", "pike", "archer", "heavy", "elite", "light", "line", "field"],
  Bulwark: ["pike", "line", "elite", "field", "archer", "pike", "line", "light"],
  Outriders: ["light", "line", "pike", "heavy", "archer", "light", "line", "field"],
};

export function draft(preset: string, size: Size, budget = budgetFor(size)): UnitKind[] {
  const choices = presets[preset] ?? presets.Vanguard;
  let available = budget;
  return Array.from({ length: size }, (_, index) => {
    const preferred = choices[index % choices.length];
    const kind = available - catalog[preferred].cost >= (size - index - 1) * catalog.pike.cost ? preferred : "pike";
    available -= catalog[kind].cost;
    return kind;
  });
}

export function legalArmy(army: UnitKind[], size: Size, budget: number) {
  return Array.isArray(army) && army.length === size
    && army.every(kind => Object.hasOwn(catalog, kind))
    && army.reduce((sum, kind) => sum + catalog[kind].cost, 0) <= budget
    && army.filter(artillery).length <= Math.ceil(size / 4);
}
