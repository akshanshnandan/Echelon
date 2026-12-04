import { FieldV3 } from "../gameplay/field-v3";
import { applyChoice, decisionTicks, decodeChoice, legalActions, observe, protocol, sides } from "./protocol";
import { developmentGrid, seedDeployment } from "./scenarios";

export const bridgeVersion = "field-arena-local-bridge-v1";
export const actionCapacity = 526;
type Reset = { size: 4 | 8 | 15; seed: number; map: "crossroads" | "orchard"; mirrored: boolean };

export function localEnvironments() {
  let fields: FieldV3[] = [];
  function snapshot(field: FieldV3) {
    return {
      tick: field.frame.tick, result: field.frame.result ?? null,
      seats: sides.map(side => {
        const actions = legalActions(field, side);
        const mask = Array.from({ length: actionCapacity }, (_, index) => Number(field.frame.phase === "battle" && index < actions.length));
        return { observation: observe(field, side), actions, mask };
      }),
    };
  }
  return {
    reset(configs: Reset[]) {
      if (!Array.isArray(configs) || !configs.length || configs.length > 8) throw new Error("Expected one through eight environments");
      fields = configs.map(config => {
        if (![4, 8, 15].includes(config.size) || typeof config.mirrored !== "boolean") throw new Error("Unsupported environment");
        const scenario = developmentGrid([config.seed], [config.size])
          .find(item => item.setup.map === config.map && item.mirrored === config.mirrored);
        if (!scenario) throw new Error("Unknown battlefield");
        const field = new FieldV3(scenario.setup);
        seedDeployment(field, scenario);
        field.dispatch({ type: "begin" });
        return field;
      });
      return { version: bridgeVersion, protocol, actionCapacity, environments: fields.map(snapshot) };
    },
    step(indexes: (readonly [number, number] | null)[]) {
      if (!fields.length || !Array.isArray(indexes) || indexes.length !== fields.length) throw new Error("Expected an action pair per environment");
      const choices = fields.map((field, environment) => {
        const pair = indexes[environment];
        if (field.frame.result) {
          if (pair !== null) throw new Error("Completed environments require null");
          return null;
        }
        if (!Array.isArray(pair) || pair.length !== 2) throw new Error("Expected both seat indexes");
        return sides.map((side, i) => {
          const choice = { side, index: pair[i], tick: field.frame.tick };
          decodeChoice(field, side, choice);
          return choice;
        });
      });
      fields.forEach((field, i) => {
        const batch = choices[i];
        if (!batch) return;
        for (const choice of batch) applyChoice(field, choice.side, choice);
        for (let tick = 0; tick < decisionTicks && !field.frame.result; tick++) field.step();
      });
      return { environments: fields.map(snapshot) };
    },
  };
}
