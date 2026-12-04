import { artillery, mounted } from "../gameplay/catalog";
import { distance } from "../gameplay/field";
import type { ArenaAction, Observation } from "./protocol";

export const competitiveIds = ["tactical", "strategist", "formation", "planner", "hybrid"] as const;
export type CompetitiveId = typeof competitiveIds[number];
export const competitiveNames: Record<CompetitiveId, string> = {
  tactical: "Tactical utility", strategist: "Objective strategy", formation: "Formation coordination",
  planner: "Bounded lookahead", hybrid: "Hybrid planning",
};
export function competitive(id: string): id is CompetitiveId {
  return competitiveIds.some(candidate => candidate === id);
}

export function decide(id: CompetitiveId, state: Observation, actions: readonly ArenaAction[]) {
  const byId = new Map(state.units.map(unit => [unit.id, unit]));
  const fit = state.units.filter(unit => unit.personnel && !unit.routing);
  const friends = fit.filter(unit => unit.side === state.side);
  const enemies = fit.filter(unit => unit.side !== state.side);
  const local = friends.filter(unit => distance(unit, state.center) < 9).length;
  const opposition = enemies.filter(unit => distance(unit, state.center) < 9).length;
  const scored = actions.flatMap((action, index) => {
    if (action.kind === "pass" || action.kind === "stop") return [];
    const unit = byId.get(action.unit)!;
    const onPoint = distance(unit, state.center) < 8;
    const enemy = "target" in action ? byId.get(action.target) : undefined;
    const point = "point" in action ? action.point : enemy!;
    if (unit.order && distance(unit.order.point, point) < .9 && action.kind !== "charge") return [];
    const gap = distance(unit, point);
    const nearest = enemies.reduce((value, other) => Math.min(value, distance(point, other)), 80);
    const support = friends.filter(other => other.id !== unit.id && distance(point, other.order?.point ?? other) < 7).length;
    let mission = 0, combat = 0, cohesion = 0, risk = 0;
    if (action.kind === "move") {
      mission = onPoint ? -9 : 17 + Math.max(-4, opposition - local) * 2 - gap * .13;
      if (artillery(unit.kind)) mission -= 20;
      cohesion = Math.min(3, support) * 3 - Math.max(0, support - 3) * 4;
    } else if (action.kind === "withdraw") {
      risk = unit.morale < 40 && enemies.some(other => distance(unit, other) < 7) ? 26 - unit.morale * .3 : -26;
      mission = onPoint ? -9 : 0;
    } else if (enemy) {
      mission = distance(enemy, state.center) < 8 ? 7 : 0;
      if (onPoint && gap > unit.maximumRange) mission -= 16;
      combat = 14 + (90 - enemy.morale) * .12 + Number(artillery(enemy.kind)) * 4 - gap * .63;
      if (action.kind === "charge") combat += enemy.kind === "pike" ? -38 : 17;
      if (artillery(unit.kind) && gap > unit.maximumRange) combat -= 18;
      cohesion = Math.min(support, 3) * 2;
    }
    risk += unit.order ? -9 : 0;
    const immediate = mission * (id === "strategist" ? 1.7 : 1) + combat * (id === "strategist" ? .53 : 1)
      + cohesion * (id === "formation" ? 2.7 : .5) + risk;
    return [{ index, immediate, mission, combat, cohesion, risk, point, nearest, gap, reach: unit.maximumRange,
      mobile: mounted(unit.kind), onPoint }];
  }).sort((a, b) => b.immediate - a.immediate || a.index - b.index);
  let index = 0, value = 0;
  let components: Record<string, number> = {};
  for (const candidate of scored.slice(0, id === "planner" || id === "hybrid" ? 12 : 1)) {
    // Three abstract travel horizons. No additional engine ticks or hidden observations.
    const projection = id === "planner" || id === "hybrid" ? [1, 2, 3].reduce((sum, horizon) => {
      const remaining = Math.max(0, candidate.gap - horizon * (candidate.mobile ? 4 : 2));
      const influence = Math.max(0, 10 - distance(candidate.point, state.center) - remaining);
      const exposure = Math.max(0, 7 - candidate.nearest - remaining);
      return sum + influence * .6 - exposure * .35;
    }, 0) : 0;
    const score = candidate.immediate + projection * (id === "planner" ? 1.4 : .65);
    if (score <= value) continue;
    value = score;
    index = candidate.index;
    const { mission, combat, cohesion, risk, immediate } = candidate;
    components = { mission, combat, cohesion, risk, immediate, projection, score };
  }
  return { index, components };
}
