import { artillery } from "../gameplay/catalog";
import { distance } from "../gameplay/field";
import { protocol, type ArenaAction, type Observation } from "./protocol";
import { competitive, type CompetitiveId } from "./competitive";

export const agentIds = ["scripted", "random", "objective", "utility"] as const;
export type AgentId = typeof agentIds[number] | CompetitiveId;
export type Agent = { id: AgentId; revision: 1; compatibility: typeof protocol };

export function builtin(id: AgentId): Agent {
  return { id, revision: 1, compatibility: { ...protocol } };
}

export function validateAgent(agent: Agent) {
  if ((!agentIds.some(id => id === agent?.id) && !competitive(agent?.id)) || agent.revision !== 1 ||
      Object.keys(agent).length !== 3 ||
      Object.entries(protocol).some(([key, value]) => agent.compatibility?.[key as keyof typeof protocol] !== value)) {
    throw new Error("Unknown or incompatible Arena agent");
  }
}

export function selectAction(id: Exclude<typeof agentIds[number], "scripted">, observation: Observation, actions: readonly ArenaAction[], random: () => number) {
  if (id === "random") return Math.floor(random() * actions.length);
  const formations = new Map(observation.units.map(unit => [unit.id, unit]));
  const center = observation.center;
  function score(action: ArenaAction) {
    if (action.kind === "pass") return 0;
    const unit = formations.get(action.unit)!;
    const gap = distance(unit, center);
    if (action.kind === "move") {
      if (gap < 8 || unit.order && distance(unit.order.point, action.point) < 1) return -1;
      const crowd = observation.units.filter(other => other.id !== unit.id && other.side === unit.side &&
        distance(other.order?.point ?? other, action.point) < 3).length;
      return 22 - gap * .16 - crowd * 5 - (unit.order ? 12 : 0);
    }
    if (id === "objective") return -1;
    if ("target" in action) {
      const enemy = formations.get(action.target)!;
      const separation = distance(unit, enemy);
      if (action.kind === "charge") return enemy.kind === "pike" ? -1 : 27 - separation * .35;
      if (unit.order?.target === enemy.id || separation > Math.max(12, unit.maximumRange + 4)) return -1;
      return 18 - separation * .45 + (100 - enemy.morale) * .1 + (artillery(enemy.kind) ? 4 : 0)
        - (gap < 9 || artillery(unit.kind) ? 12 : 0);
    }
    if (action.kind === "withdraw" && artillery(unit.kind) && !unit.order &&
        observation.units.some(enemy => enemy.side !== unit.side && !enemy.routing && enemy.personnel > 0 && distance(unit, enemy) < 7)) return 24;
    return -1;
  }
  let best = 0, value = 0;
  actions.forEach((action, index) => {
    const candidate = score(action);
    if (candidate > value) { best = index; value = candidate; }
  });
  return best;
}
