import { shareOrigin } from "./shareOrigin";
import type { Kind } from "./types";
import type { SetupState } from "./Setup";

export type CommandChallenge = {
  version: 1; ruleset_version: 4; map: "open_field" | "ridge_forest";
  seed: number; size: "skirmish" | "field" | "grand";
  human_army: "Blue" | "Red"; roster: Kind[];
  opponent_model_id: "command-general-balanced" | "command-general-aggressive" | "command-general-defensive" |
    "command-ppo-b-seed1-8k" | "command-ppo-fixed-seed1-50k" | "command-ppo-mixed-seed1-50k";
};
export type CommandResult = {version:1;challenge:CommandChallenge;outcome:{
  winner:"Blue"|"Red"|null;reason:"elimination"|"objective"|"time_limit";
  tick:number;time:number;objective:{Blue:number;Red:number};
  surviving:{Blue:number;Red:number};recording_sha256:string;
}};
const limits = {
  skirmish:{count:4,gold:13000,people:50},
  field:{count:8,gold:26000,people:100},
  grand:{count:15,gold:50000,people:180},
} as const;
const costs = {infantry:{gold:2000,people:15},cavalry:{gold:3500,people:10},artillery:{gold:4000,people:8}} as const;
const trainedModels = {ppo_b_seed1:"command-ppo-b-seed1-8k",
  ppo_fixed_seed1_50k:"command-ppo-fixed-seed1-50k",
  ppo_mixed_seed1_50k:"command-ppo-mixed-seed1-50k"} as const;
const models = ["command-general-balanced","command-general-aggressive","command-general-defensive",...Object.values(trainedModels)] as const;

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
  if (Object.values(trainedModels).includes(value.opponent_model_id as typeof trainedModels[keyof typeof trainedModels]) && (size !== "skirmish" || !Array.isArray(value.roster) || value.roster.length !== 4))
    throw new Error("Trained opponent supports four-formation skirmishes only");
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
    opponent_model_id:trainedModels[setup.opponent as keyof typeof trainedModels] ?? `command-general-${setup.opponent}`});
}

export function challengeLink(challenge:CommandChallenge, origin:string, pathname:string):string {
  const url = new URL(pathname, shareOrigin(origin));
  url.searchParams.set("challenge",JSON.stringify(validateChallenge(challenge)));
  return url.toString();
}

/** A hand-edited or truncated link is reported in plain words, never as the JSON parser's message. */
export const DAMAGED_CHALLENGE = "This challenge link is damaged or incomplete, so it cannot be opened.";
export const DAMAGED_RESULT = "This shared result link is damaged or incomplete, so it cannot be shown.";

export function parseChallenge(search:string):{setup?:SetupState;error?:string} {
  const params = new URLSearchParams(search);
  const raw = params.get("challenge");
  if (raw === null) return {};
  if (raw.length > 4096) return {error:"Challenge link is too large"};
  try {
    const challenge = validateChallenge(JSON.parse(raw));
    return {setup:{ruleset:"Command",map:challenge.map,size:challenge.size,
      human_army:challenge.human_army,opponent:Object.entries(trainedModels).find(([,id])=>id===challenge.opponent_model_id)?.[0] ?? challenge.opponent_model_id.replace("command-general-",""),
      first_army:"Blue",deployment:"fixed",seed:challenge.seed,roster:challenge.roster}};
  } catch (error) {return {error:error instanceof SyntaxError ? DAMAGED_CHALLENGE : (error as Error).message};}
}

export function validateResult(input:unknown):CommandResult {
  if (!input || typeof input!=="object" || Array.isArray(input)) throw new Error("Result must be an object");
  const value=input as Record<string,unknown>;
  if (Object.keys(value).length!==3 || value.version!==1 || !("challenge" in value) || !("outcome" in value)) throw new Error("Unsupported result fields");
  const challenge=validateChallenge(value.challenge);
  if (!value.outcome || typeof value.outcome!=="object" || Array.isArray(value.outcome)) throw new Error("Invalid result outcome");
  const outcome=value.outcome as Record<string,unknown>;
  const keys=["winner","reason","tick","time","objective","surviving","recording_sha256"];
  if (Object.keys(outcome).length!==keys.length || keys.some((key)=>!(key in outcome)) ||
      !["Blue","Red",null].includes(outcome.winner as string|null) ||
      !["elimination","objective","time_limit"].includes(String(outcome.reason)) ||
      !Number.isInteger(outcome.tick) || (outcome.tick as number)<1 || (outcome.tick as number)>1800 ||
      typeof outcome.time!=="number" || !Number.isFinite(outcome.time) || outcome.time<0 || outcome.time>180.1 ||
      !/^[a-f0-9]{64}$/.test(String(outcome.recording_sha256))) throw new Error("Invalid result outcome");
  for (const field of ["objective","surviving"] as const) {
    const values=outcome[field];
    if (!values || typeof values!=="object" || Array.isArray(values) ||
        Object.keys(values).sort().join()!=="Blue,Red") throw new Error("Invalid result statistics");
    for (const number of Object.values(values)) {
      if (typeof number!=="number" || !Number.isFinite(number) || number<0 || number>(field==="surviving"?15:180.1) ||
          (field==="surviving" && !Number.isInteger(number))) throw new Error("Invalid result statistics");
    }
  }
  return {version:1,challenge,outcome:outcome as CommandResult["outcome"]};
}

export function resultLink(result:CommandResult,origin:string,pathname:string):string {
  const url=new URL(pathname,shareOrigin(origin));
  url.searchParams.set("result",JSON.stringify(validateResult(result)));
  return url.toString();
}

export function parseResult(search:string):{result?:CommandResult;error?:string} {
  const raw=new URLSearchParams(search).get("result");
  if (raw===null) return {};
  if (raw.length>4096) return {error:"Result link is too large"};
  try {return {result:validateResult(JSON.parse(raw))};}
  catch {return {error:DAMAGED_RESULT};}
}
