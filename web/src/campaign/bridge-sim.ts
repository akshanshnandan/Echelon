// TacticalBridge adapter that fights the battle in the existing deterministic battle engine.
//
// Until Workstream B ships `resolveBattle`, this adapter calls the Arena V2 headless runner (`playV2`),
// which runs the shared validated FieldV5 engine through `OnlineMatch` with two trusted programmed
// generals and returns an `arena-v2-match-v1` recording whose SHA-256 digest is re-verifiable with
// `reproduceV2`. The campaign never imports the Field classes directly. Server-side / Node only.
import { playV2, reproduceV2, type ArenaReplay } from "../arena-v2/runner";
import type { BattleEncounter, BattleOutcome, TacticalBridge } from "./bridge";
import { detachments } from "./detachments";
import type { Regiment } from "./types";

export { detachments };

/** Arena V2 accepts only the development seed pool [1000, 1999]; reserved pools are never touched. */
export const arenaSeed = (seed: number) => 1000 + (seed >>> 0) % 1000;

export type SimOutcome = BattleOutcome & { replay: ArenaReplay };

export const simBridge = {
  id: "field-v5-arena-v2",
  resolve(encounter: BattleEncounter): SimOutcome {
    const { size, attacker, defender } = detachments(encounter);
    if (!attacker.kinds.length || !defender.kinds.length) throw new Error("Battle needs regiments on both sides");
    const { recording } = playV2({
      seed: arenaSeed(encounter.seed), size, map: encounter.terrain === "plains" ? "crossroads" : "orchard",
      blue: "aggressive", red: "defensive", swapped: false, cadence: 10, rosters: [attacker.kinds, defender.kinds],
    });
    const final = recording.battle.final;
    // Blue formations use ids 0..n-1 and red follows (rules-v3 formationId), in roster order.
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
    return {
      resolver: "field-v5-arena-v2",
      winner: final.result?.winner === "blue" ? "attacker" : "defender",
      attacker: surviving(encounter.attacker.regiments, attacker.picked, 0),
      defender: surviving(encounter.defender.regiments, defender.picked, attacker.kinds.length),
      digest: recording.battle.digest,
      replay: recording,
    };
  },
} satisfies TacticalBridge & { resolve(encounter: BattleEncounter): SimOutcome };

/** Re-runs a stored battle and checks its digest (throws on divergence). */
export const verifySimBattle = (replay: ArenaReplay) => reproduceV2(replay).recording.battle.digest;
