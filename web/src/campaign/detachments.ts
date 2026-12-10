// Which regiments take the field in an engine-fought battle. Shared by `simBridge` (Node) and the M-D5
// Field Command handoff (browser-safe: imports only the catalog and the rules-v3 army check).
import { budgetFor, sizes, type Size, type UnitKind } from "../gameplay/catalog";
import { legalArmyV3 } from "../gameplay/rules-v3";
import type { BattleEncounter } from "./bridge";
import type { Regiment } from "./types";

export type Detachment = { picked: number[]; kinds: UnitKind[] };

/**
 * Picks the battle size and the regiments that take the field. The smallest supported size whose
 * budget fits both full stacks is used; otherwise each side fields, in stack order, the regiments that
 * fit a size-15 battle and the rest stay in reserve (unengaged, no losses).
 */
export function detachments(encounter: BattleEncounter): { size: Size; attacker: Detachment; defender: Detachment } {
  const fielded = (regiments: Regiment[], size: Size) => {
    const picked: number[] = [];
    const kinds: UnitKind[] = [];
    regiments.forEach((regiment, index) => {
      if (regiment.strength <= 0) return;
      if (legalArmyV3([...kinds, regiment.kind], size, budgetFor(size))) {
        picked.push(index);
        kinds.push(regiment.kind);
      }
    });
    return { picked, kinds };
  };
  const all = (regiments: Regiment[]) => regiments.filter(r => r.strength > 0).length;
  for (const size of sizes) {
    const a = fielded(encounter.attacker.regiments, size), d = fielded(encounter.defender.regiments, size);
    if (a.picked.length === all(encounter.attacker.regiments) && d.picked.length === all(encounter.defender.regiments))
      return { size, attacker: a, defender: d };
  }
  const size = sizes[sizes.length - 1];
  return { size, attacker: fielded(encounter.attacker.regiments, size), defender: fielded(encounter.defender.regiments, size) };
}
