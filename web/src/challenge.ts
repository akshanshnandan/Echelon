import type { Kind } from "./types";
import type { SetupState } from "./Setup";

export type CommandChallenge = {
  version: 1; ruleset_version: 4; map: "open_field" | "ridge_forest";
  seed: number; size: "skirmish" | "field" | "grand";
  human_army: "Blue" | "Red"; roster: Kind[];
  opponent_model_id: "command-general-balanced" | "command-general-aggressive" | "command-general-defensive";
};
const limits = {
  skirmish:{count:4,gold:13000,people:50},
  field:{count:8,gold:26000,people:100},
  grand:{count:15,gold:50000,people:180},
} as const;
const costs = {infantry:{gold:2000,people:15},cavalry:{gold:3500,people:10},artillery:{gold:4000,people:8}} as const;
const models = ["command-general-balanced","command-general-aggressive","command-general-defensive"] as const;

export function validateChallenge(input: unknown): CommandChallenge {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("Challenge must be an object");
  const value = input as Record<string,unknown>;
  const keys = ["version","ruleset_version","map","seed","size","human_army","roster","opponent_model_id"];
  if (Object.keys(value).length !== keys.length || keys.some((key)=>!(key in value))) throw new Error("Challenge fields are incomplete or unsupported");
  if (value.version !== 1 || value.ruleset_version !== 4 || !["open_field","ridge_forest"].includes(String(value.map)) ||
      !["Blue","Red"].includes(String(value.human_army)) || !Number.isInteger(value.seed) ||
      (value.seed as number) < 0 || (value.seed as number) > 2_147_483_647 ||
      !Object.keys(limits).includes(String(value.size))) throw new Error("Unsupported Command challenge configuration");
  if (!models.includes(value.opponent_model_id as typeof models[number])) throw new Error("Opponent model is unavailable for live play");
  const size = value.size as keyof typeof limits;
  if (!Array.isArray(value.roster) || value.roster.length < 2 || value.roster.length > limits[size].count ||
      value.roster.some((kind)=>!Object.keys(costs).includes(String(kind)))) throw new Error("Illegal challenge roster");
  const roster = value.roster as Kind[];
  if (roster.reduce((total,kind)=>total+costs[kind].gold,0) > limits[size].gold ||
      roster.reduce((total,kind)=>total+costs[kind].people,0) > limits[size].people) throw new Error("Challenge roster exceeds resources");
  return value as CommandChallenge;
}

export function challengeFromSetup(setup:SetupState, roster:Kind[]):CommandChallenge {
  if (setup.ruleset !== "Command") throw new Error("Only Command challenges can be shared");
  return validateChallenge({version:1,ruleset_version:4,map:setup.map,seed:setup.seed,
    size:setup.size,human_army:setup.human_army,roster,
    opponent_model_id:`command-general-${setup.opponent}`});
}

export function challengeLink(challenge:CommandChallenge, origin:string, pathname:string):string {
  const url = new URL(pathname, origin);
  url.searchParams.set("challenge",JSON.stringify(validateChallenge(challenge)));
  return url.toString();
}

export function parseChallenge(search:string):{setup?:SetupState;error?:string} {
  const params = new URLSearchParams(search);
  const raw = params.get("challenge");
  if (raw === null) return {};
  if (raw.length > 4096) return {error:"Challenge link is too large"};
  try {
    const challenge = validateChallenge(JSON.parse(raw));
    return {setup:{ruleset:"Command",map:challenge.map,size:challenge.size,
      human_army:challenge.human_army,opponent:challenge.opponent_model_id.replace("command-general-",""),
      first_army:"Blue",deployment:"fixed",seed:challenge.seed,roster:challenge.roster}};
  } catch (error) {return {error:(error as Error).message};}
}
