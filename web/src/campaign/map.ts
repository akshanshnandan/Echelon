// The first campaign scenario. Every nation, province, city and person named here is fictional;
// the map makes no historical claim.
import type { ProvinceDef, ProvinceId, Scenario, Terrain } from "./types";

type Row = [id: ProvinceId, name: string, owner: string, terrain: Terrain, col: number, row: number,
  income: number, city: ProvinceDef["city"], fortress: ProvinceDef["fortress"]];

// A 5 × 5 lattice of provinces. Grid neighbours are adjacent unless a barrier below removes the link.
const rows: Row[] = [
  ["frostmere", "Frostmere", "valdoria", "hills", 0, 0, 6, null, 0],
  ["valdheim", "Valdheim", "valdoria", "plains", 1, 0, 10, { name: "Valdheim", size: 3 }, 2],
  ["highcairn", "Highcairn", "brenn", "mountains", 2, 0, 4, null, 1],
  ["kesharn", "Kesharn", "kesh", "hills", 3, 0, 10, { name: "Kesharn", size: 3 }, 2],
  ["windrake", "Windrake Steppe", "kesh", "plains", 4, 0, 7, null, 0],
  ["greywold", "Greywold", "valdoria", "forest", 0, 1, 5, null, 0],
  ["ashford", "Ashford Vale", "valdoria", "plains", 1, 1, 8, { name: "Ashford", size: 1 }, 0],
  ["brennholt", "Brennholt", "brenn", "plains", 2, 1, 10, { name: "Brennholt", size: 3 }, 2],
  ["ironspur", "Ironspur Pass", "kesh", "mountains", 3, 1, 4, null, 1],
  ["saltreach", "Saltreach", "kesh", "plains", 4, 1, 8, { name: "Saltreach", size: 1 }, 0],
  ["morrow", "Morrow Fen", "valdoria", "marsh", 0, 2, 4, null, 0],
  ["tallow", "Tallow Downs", "brenn", "hills", 1, 2, 6, null, 0],
  ["crossmere", "Crossmere", "brenn", "plains", 2, 2, 9, { name: "Crossmere", size: 2 }, 0],
  ["seravel", "Seravel Ford", "brenn", "plains", 3, 2, 6, null, 1],
  ["duskwater", "Duskwater", "kesh", "marsh", 4, 2, 4, null, 0],
  ["thalardent", "Thal Ardent", "thalor", "plains", 0, 3, 10, { name: "Thal Ardent", size: 3 }, 2],
  ["emberfield", "Emberfield", "thalor", "plains", 1, 3, 8, { name: "Emberfield", size: 1 }, 0],
  ["vellan", "Vellan Gap", "corvane", "hills", 2, 3, 5, null, 1],
  ["corvanekeep", "Corvane Keep", "corvane", "hills", 3, 3, 10, { name: "Corvane Keep", size: 3 }, 2],
  ["gullcrest", "Gullcrest", "corvane", "plains", 4, 3, 8, { name: "Gullcrest", size: 1 }, 0],
  ["lowmarch", "Lowmarch", "thalor", "forest", 0, 4, 5, null, 0],
  ["coldharbor", "Coldharbor", "thalor", "plains", 1, 4, 8, { name: "Coldharbor", size: 2 }, 0],
  ["briar", "Briar Hollow", "thalor", "forest", 2, 4, 5, null, 0],
  ["redwater", "Redwater Mire", "corvane", "marsh", 3, 4, 4, null, 0],
  ["stormwatch", "Stormwatch", "corvane", "mountains", 4, 4, 4, null, 1],
];

/** Impassable ridges and rivers between otherwise neighbouring provinces. */
const barriers: [ProvinceId, ProvinceId][] = [["highcairn", "kesharn"], ["duskwater", "gullcrest"], ["morrow", "thalardent"]];

function build(): Scenario {
  const at = new Map(rows.map(row => [`${row[4]},${row[5]}`, row[0]]));
  const blocked = new Set(barriers.flatMap(([a, b]) => [`${a}|${b}`, `${b}|${a}`]));
  const provinces: ProvinceDef[] = rows.map(([id, name, , terrain, col, row, baseIncome, city, fortress]) => ({
    id, name, terrain, x: 10 + col * 20, y: 10 + row * 20, baseIncome, city, fortress,
    adjacent: [[col - 1, row], [col + 1, row], [col, row - 1], [col, row + 1]]
      .map(([c, r]) => at.get(`${c},${r}`))
      .filter((other): other is ProvinceId => !!other && !blocked.has(`${id}|${other}`))
      .sort(),
  }));
  return {
    id: "five-crowns-v1",
    name: "The Five Crowns",
    nations: [
      { id: "brenn", name: "Brenn Confederacy", adjective: "Brennish", capital: "brennholt" },
      { id: "corvane", name: "Duchy of Corvane", adjective: "Corvanese", capital: "corvanekeep" },
      { id: "kesh", name: "Kesh Marches", adjective: "Keshite", capital: "kesharn" },
      { id: "thalor", name: "Thalorin League", adjective: "Thalorin", capital: "thalardent" },
      { id: "valdoria", name: "Kingdom of Valdoria", adjective: "Valdorian", capital: "valdheim" },
    ],
    provinces,
    owners: Object.fromEntries(rows.map(row => [row[0], row[2]])),
    startingTreasury: 120,
    startingArmies: [
      { owner: "brenn", location: "brennholt", regiments: ["line", "line", "pike", "archer", "light"] },
      { owner: "brenn", location: "crossmere", regiments: ["line", "pike", "field"] },
      { owner: "corvane", location: "corvanekeep", regiments: ["line", "elite", "pike", "archer"] },
      { owner: "corvane", location: "vellan", regiments: ["line", "light", "field"] },
      { owner: "kesh", location: "kesharn", regiments: ["line", "light", "light", "archer"] },
      { owner: "kesh", location: "saltreach", regiments: ["heavy", "line", "pike"] },
      { owner: "thalor", location: "thalardent", regiments: ["line", "line", "pike", "archer"] },
      { owner: "thalor", location: "emberfield", regiments: ["light", "line", "field"] },
      { owner: "valdoria", location: "valdheim", regiments: ["line", "elite", "pike", "light"] },
      { owner: "valdoria", location: "ashford", regiments: ["line", "archer", "field"] },
    ],
  };
}

export const fiveCrowns: Scenario = build();
export const scenarios: Record<string, Scenario> = { [fiveCrowns.id]: fiveCrowns };

export function scenarioById(id: string): Scenario {
  const scenario = Object.hasOwn(scenarios, id) ? scenarios[id] : undefined;
  if (!scenario) throw new Error(`Unknown campaign scenario ${id}`);
  return scenario;
}

/** Structural checks every scenario must pass. Returns a list of problems; empty means valid. */
export function validateScenario(scenario: Scenario): string[] {
  const problems: string[] = [];
  const ids = new Set(scenario.provinces.map(p => p.id));
  const nations = new Set(scenario.nations.map(n => n.id));
  if (nations.size < 4 || nations.size > 6) problems.push("needs 4–6 nations");
  if (ids.size < 20 || ids.size > 30) problems.push("needs 20–30 provinces");
  if (ids.size !== scenario.provinces.length) problems.push("duplicate province ids");
  const byId = new Map(scenario.provinces.map(p => [p.id, p]));
  for (const province of scenario.provinces) {
    if (!nations.has(scenario.owners[province.id])) problems.push(`${province.id} has no valid owner`);
    if (!Number.isInteger(province.baseIncome) || province.baseIncome < 0) problems.push(`${province.id} income`);
    for (const other of province.adjacent) {
      if (other === province.id) problems.push(`${province.id} is adjacent to itself`);
      if (!byId.get(other)?.adjacent.includes(province.id)) problems.push(`${province.id}-${other} is not symmetric`);
    }
  }
  const seen = new Set<string>();
  const queue = scenario.provinces.length ? [scenario.provinces[0].id] : [];
  while (queue.length) {
    const id = queue.shift()!;
    if (seen.has(id)) continue;
    seen.add(id);
    queue.push(...(byId.get(id)?.adjacent ?? []));
  }
  if (seen.size !== ids.size) problems.push("map is not connected");
  for (const nation of scenario.nations) {
    const capital = byId.get(nation.capital);
    if (!capital) problems.push(`${nation.id} capital missing`);
    else {
      if (scenario.owners[capital.id] !== nation.id) problems.push(`${nation.id} does not own its capital`);
      if (!capital.city) problems.push(`${nation.id} capital has no city`);
    }
  }
  for (const army of scenario.startingArmies) {
    if (scenario.owners[army.location] !== army.owner) problems.push(`starting army of ${army.owner} outside its land`);
  }
  return problems;
}
