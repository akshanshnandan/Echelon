// Battle bridge (M-D5): auto-resolve, or hand a campaign battle to a player to fight in Field Command and
// map the verified result back to campaign strength. See docs/CAMPAIGN_DESIGN.md §10.
//
// Nothing a client reports is trusted. The battle setup is derived from the encounter, the client supplies
// only its timed actions, and the outcome comes from re-running the public field-command-v3 engine with
// them. The engine, rules-v1 and replay formats are unchanged.
import { budgetFor } from "../gameplay/catalog";
import type { Frame, Setup } from "../gameplay/field";
import { FieldV3 } from "../gameplay/field-v3";
import { advance, verify, type Recording } from "../gameplay/recording";
import { validSetupForVersion, version3 } from "../gameplay/rules-v3";
import { analyticBridge, checkOutcome, type BattleEncounter, type BattleOutcome, type TacticalBridge } from "./bridge";
import { resolveTurn } from "./campaign";
import { detachments } from "./detachments";
import { canonicalJson, digestOf } from "./digest";
import type { BattleRole, CampaignState, FoughtBattle, NationId, OrderSet, Regiment } from "./types";

export const handoffVersion = "field-handoff-v1" as const;
export const handoffResolver = "field-command-v3-handoff" as const;
/** Same bounds as Field Command's own `verify` / `readRecording`: 1,276 frames, 20,000 actions. */
export const maxFieldTicks = 1275;
export const maxFieldActions = 20_000;

export type FieldHandoff = {
  version: typeof handoffVersion;
  encounter: string;
  role: BattleRole;
  ruleset: typeof version3;
  /** Field Command setup: the player is Blue, the Field Command AI is Red. */
  setup: Setup;
  /** Encounter regiment indices fielded by each Field Command side, in formation order. */
  blue: number[];
  red: number[];
};

const roles: readonly BattleRole[] = ["attacker", "defender"];
const other = (role: BattleRole): BattleRole => (role === "attacker" ? "defender" : "attacker");

/** What auto-resolve would do, without changing anything: the analytic outcome, for showing the odds. */
export const previewBattle = (encounter: BattleEncounter): BattleOutcome => checkOutcome(encounter, analyticBridge.resolve(encounter));

/** The Field Command battle a player fights for `role` in this encounter. Deterministic; never client-supplied. */
export function fieldHandoff(encounter: BattleEncounter, role: BattleRole): FieldHandoff {
  if (!roles.includes(role)) throw new Error(`Unknown battle role ${String(role)}`);
  const { size, attacker, defender } = detachments(encounter);
  if (!attacker.kinds.length || !defender.kinds.length) throw new Error("Battle needs regiments on both sides");
  const [player, ai] = role === "attacker" ? [attacker, defender] : [defender, attacker];
  const setup: Setup = {
    size, budget: budgetFor(size), blue: [...player.kinds], red: [...ai.kinds], difficulty: "Officer",
    map: encounter.terrain === "plains" ? "crossroads" : "orchard",
  };
  if (!validSetupForVersion(setup, version3)) throw new Error("Handoff produced an invalid Field Command setup");
  return { version: handoffVersion, encounter: encounter.id, role, ruleset: version3, setup, blue: [...player.picked], red: [...ai.picked] };
}

/**
 * Re-runs a battle from its setup and timed actions with the same loop as Field Command's `verify`: actions
 * apply at their tick, the battle must begin at tick 0 and reach a result within `maxFieldTicks`, and every
 * action must be accepted. Returns the final frame, or null when the actions do not make a valid battle.
 */
export function refight(setup: Setup, actions: FoughtBattle["actions"]): Frame | null {
  if (!Array.isArray(actions) || actions.length > maxFieldActions) return null;
  const field = new FieldV3(setup);
  let index = 0;
  for (let tick = 0; ; tick++) {
    if (field.frame.tick !== tick) return null;
    while (actions[index]?.tick === tick) if (!field.dispatch(actions[index++].action)) return null;
    if (field.frame.phase === "result") break;
    if (field.frame.phase !== "battle" || tick >= maxFieldTicks) return null;
    advance(field);
  }
  return index === actions.length ? JSON.parse(JSON.stringify(field.frame)) as Frame : null;
}

/** Shape checks for stored fought battles (save loading). Re-fighting them is replay's job. */
export function foughtProblem(battles: unknown, turn?: number): string | null {
  if (!Array.isArray(battles) || !battles.length) return "battles must be a non-empty list";
  const ids = new Set<string>();
  for (const [i, battle] of battles.entries()) {
    if (!battle || typeof battle !== "object" || Array.isArray(battle)) return `battle ${i} is not an object`;
    if (Object.keys(battle).sort().join() !== "actions,encounter,nation,role") return `battle ${i} has unexpected fields`;
    const { encounter, nation, role, actions } = battle as FoughtBattle;
    if (typeof encounter !== "string" || !encounter || ids.has(encounter)) return `battle ${i} has a missing or duplicate encounter id`;
    if (turn !== undefined && !encounter.startsWith(`t${turn}-`)) return `battle ${i} belongs to another turn`;
    ids.add(encounter);
    if (typeof nation !== "string" || !nation) return `battle ${i} has no nation`;
    if (!roles.includes(role)) return `battle ${i} has an unknown role`;
    if (!Array.isArray(actions) || actions.length > maxFieldActions) return `battle ${i} actions must be a list of at most ${maxFieldActions}`;
    const bad = actions.findIndex((entry, k) => !entry || typeof entry !== "object" || !Number.isInteger(entry.tick) || entry.tick < 0 ||
      entry.tick > maxFieldTicks || (k > 0 && entry.tick < actions[k - 1].tick) ||
      !entry.action || typeof entry.action !== "object" || typeof entry.action.type !== "string");
    if (bad >= 0) return `battle ${i} action ${bad} is malformed`;
  }
  return null;
}

/** The side `nation` fights on in `encounter`, or null when it is not a party to the battle. */
export function sideOf(encounter: BattleEncounter, nation: NationId): BattleRole | null {
  return roles.find(role => encounter[role].nation === nation) ?? null;
}

/**
 * The authoritative outcome of a battle fought by hand: re-fights it from the encounter-derived setup and
 * the player's actions, then maps survivors back as `floor(strength × alive / initial)`. Reserves keep
 * their strength and a draw goes to the defender. Throws when the battle does not replay, or when the
 * fought battle's nation is not the side it claims to have commanded.
 */
export function outcomeOfFought(encounter: BattleEncounter, fought: FoughtBattle): BattleOutcome {
  if (fought.encounter !== encounter.id) throw new Error(`Fought battle ${fought.encounter} is not encounter ${encounter.id}`);
  if (sideOf(encounter, fought.nation) !== fought.role)
    throw new Error(`Fought battle ${encounter.id}: ${String(fought.nation)} did not command the ${String(fought.role)}`);
  const handoff = fieldHandoff(encounter, fought.role);
  const final = refight(handoff.setup, fought.actions);
  if (!final || !final.result) throw new Error(`Fought battle ${encounter.id} does not replay to a result`);
  const blueCount = handoff.setup.blue.length;
  const surviving = (regiments: Regiment[], picked: number[], offset: number) => {
    const after = regiments.map(r => r.strength);
    picked.forEach((regimentIndex, slot) => {
      const unit = final.units.find(u => u.id === offset + slot);
      if (!unit) throw new Error("Battle engine lost a formation");
      const initial = unit.alive + unit.killed + unit.wounded;
      const strength = regiments[regimentIndex].strength;
      after[regimentIndex] = initial > 0 ? Math.floor((strength * unit.alive) / initial) : strength;
    });
    return after;
  };
  const player = fought.role, ai = other(player);
  const sides = { [player]: { picked: handoff.blue, offset: 0 }, [ai]: { picked: handoff.red, offset: blueCount } } as
    Record<BattleRole, { picked: number[]; offset: number }>;
  const winnerSide = final.result.winner;
  const winner: BattleRole = winnerSide === "blue" ? player : winnerSide === "red" ? ai : "defender";
  const actions = JSON.parse(JSON.stringify(fought.actions)) as FoughtBattle["actions"];
  return checkOutcome(encounter, {
    resolver: handoffResolver, winner,
    attacker: surviving(encounter.attacker.regiments, sides.attacker.picked, sides.attacker.offset),
    defender: surviving(encounter.defender.regiments, sides.defender.picked, sides.defender.offset),
    digest: digestOf({ handoff: handoffVersion, encounter, role: player, actions, final }),
  });
}

/**
 * Turns a finished Field Command recording (e.g. `Session.recording`) into a compact `FoughtBattle` for the
 * player of `nation`. The side is derived from the encounter, never supplied: a nation can only fight its
 * own side. Rejects a nation that is not a party, another ruleset, a setup other than the handoff's, and a
 * recording that fails `verify`.
 */
export function foughtBattle(encounter: BattleEncounter, nation: NationId, recording: Recording): FoughtBattle {
  const role = sideOf(encounter, nation);
  if (!role) throw new Error(`${String(nation)} is not a party to battle ${encounter.id}`);
  const handoff = fieldHandoff(encounter, role);
  const plain = JSON.parse(JSON.stringify(recording)) as Recording;
  if (!plain || plain.version !== version3) throw new Error("Fought battle must be a field-command-v3 recording");
  if (canonicalJson(plain.setup) !== canonicalJson(handoff.setup)) throw new Error("Fought battle setup does not match the encounter");
  if (!Array.isArray(plain.actions) || plain.actions.length > maxFieldActions || !Array.isArray(plain.frames) || !Array.isArray(plain.events) ||
      !verify(plain.setup, plain.actions, plain.frames, plain.events, version3)) throw new Error("Fought battle recording does not verify");
  const fought: FoughtBattle = { encounter: encounter.id, nation, role, actions: plain.actions };
  const problem = foughtProblem([fought]);
  if (problem) throw new Error(`Fought battle rejected: ${problem}`);
  outcomeOfFought(encounter, fought);
  return fought;
}

/**
 * Resolves encounters that have a `FoughtBattle` from the re-fought battle and every other encounter with
 * `fallback`. Keeps the fallback's id, so a session never changes bridge. `used` lists the encounters it
 * took from `fought`.
 */
export function handoffBridge(fallback: TacticalBridge, fought: readonly FoughtBattle[]): TacticalBridge & { used: Set<string> } {
  const byId = new Map(fought.map(battle => [battle.encounter, battle]));
  const used = new Set<string>();
  return {
    id: fallback.id, used,
    resolve(encounter) {
      const battle = byId.get(encounter.id);
      if (!battle) return fallback.resolve(encounter);
      used.add(encounter.id);
      return outcomeOfFought(encounter, battle);
    },
  };
}

export type PendingBattle = { encounter: BattleEncounter; nation: NationId; role: BattleRole; handoff: FieldHandoff };
class Pending {
  constructor(readonly battle: PendingBattle) {}
}

/**
 * Re-runs the turn and stops at the first encounter that `choose` gives to the player and that has not been
 * fought yet. Returns that battle, or null when every chosen battle has been fought and the turn can be
 * played with `playTurn(session, orders, bridge, fought)`. `orders` must be the full order set (for governed
 * turns, `governedOrderSet(...).orders`). Pure: nothing is changed.
 */
export function pendingBattle(
  state: CampaignState, orders: OrderSet, bridge: TacticalBridge, fought: readonly FoughtBattle[],
  choose: (encounter: BattleEncounter) => BattleRole | null,
): PendingBattle | null {
  const inner = handoffBridge(bridge, fought);
  const done = new Set(fought.map(battle => battle.encounter));
  const probe: TacticalBridge = {
    id: bridge.id,
    resolve(encounter) {
      if (!done.has(encounter.id)) {
        const role = choose(structuredClone(encounter));
        if (role) throw new Pending({ encounter: structuredClone(encounter), nation: encounter[role].nation, role, handoff: fieldHandoff(encounter, role) });
      }
      return inner.resolve(encounter);
    },
  };
  try {
    resolveTurn(state, JSON.parse(JSON.stringify(orders ?? {})) as OrderSet, probe);
    return null;
  } catch (error) {
    if (error instanceof Pending) return error.battle;
    throw error;
  }
}
