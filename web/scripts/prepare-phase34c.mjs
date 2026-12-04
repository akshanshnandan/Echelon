import { createServer } from "vite";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const output = resolve("../runs/phase34c");
await mkdir(output, { recursive: true });
const server = await createServer({ configFile: false, logLevel: "silent", appType: "custom",
  optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, watch: null, ws: false } });
try {
  const load = name => server.ssrLoadModule("/src/gameplay/" + name + ".ts");
  const { FieldV5 } = await load("field-v5");
  const { advance, snapshot, verify } = await load("recording");
  const { draft, budgetFor } = await load("catalog");
  const { automaticSpecial, specialRegiments } = await load("factions");
  const { coordinatedCommander, version5 } = await load("rules-v5");
  const { active, distance } = await load("field");

  function battle(setup, controls) {
    const field = new FieldV5(setup);
    const issue = action => {
      if (!field.dispatch(action)) throw Error("Rejected showcase order " + JSON.stringify(action));
    };
    controls.deploy?.(issue);
    issue({ type: "begin" });
    const frames = [];
    while (field.frame.phase === "battle") {
      controls.tick(field, issue);
      frames.push(snapshot(field.frame));
      advance(field);
    }
    frames.push(snapshot(field.frame));
    if (!verify(setup, field.actions, frames, field.events, version5)) throw Error("Showcase recording failed verification");
    return { version: version5, setup, frames, actions: field.actions, events: field.events };
  }

  function profile(recording, end) {
    const frames = recording.frames.slice(0, end + 1);
    const result = {};
    for (const side of ["blue", "red"]) {
      const ids = frames[0].units.filter(unit => unit.side === side).map(unit => unit.id);
      let reversals = 0, replacements = 0, targetSwitches = 0, fixedGoalReversals = 0;
      const moved = ids.filter(id => frames.some(frame => distance(frame.units[id], frames[0].units[id]) > 8));
      for (const id of ids) {
        let lastDirection = 0;
        for (let i = 10; i < frames.length; i += 10) {
          const previous = frames[i - 10].units[id], current = frames[i].units[id];
          if (!active(previous) || !active(current)) continue;
          const a = previous.orders[0], b = current.orders[0];
          const changed = a && b && (distance(a.point, b.point) > 3 || a.target !== b.target);
          if (changed) replacements++;
          if (a?.target !== undefined && b?.target !== undefined && a.target !== b.target) targetSwitches++;
          const dx = current.x - previous.x;
          if (Math.abs(dx) < .65) continue;
          const direction = Math.sign(dx);
          if (lastDirection && lastDirection !== direction) {
            reversals++;
            if (a && b && !changed) fixedGoalReversals++;
          }
          lastDirection = direction;
        }
      }
      result[side] = { marched: moved.length, reversals, fixedGoalReversals, replacements, targetSwitches };
    }
    return result;
  }

  const prior = { size: 8, budget: budgetFor(8), blue: draft("Vanguard", 8), red: draft("Bulwark", 8),
    difficulty: "Cadet", doctrine: "balanced", map: "crossroads", mode: "multiple",
    generated: { seed: 34021, archetype: "river" }, blueFaction: "france", redFaction: "prussia" };
  prior.blueSpecial = automaticSpecial(prior.blue, prior.blueFaction, prior.budget);
  prior.redSpecial = automaticSpecial(prior.red, prior.redFaction, prior.budget);
  const fixedInput = { tick(field, issue) {
    if (field.frame.tick === 0) issue({ type: "formation", ids: [0], formation: "column" });
    if (field.frame.tick === 35) issue({ type: "bayonet", ids: [0], target: 8 });
  } };
  const comparison = {
    ticks: 250, legacy: profile(battle(prior, fixedInput), 250),
    revised: profile(battle({ ...prior, commander: coordinatedCommander }, fixedInput), 250),
  };

  const setup = { ...prior, budget: 1010, difficulty: "Officer", commander: coordinatedCommander,
    blue: ["line", "elite", "line", "pike", "heavy", "light", "field", "archer"],
    red: ["pike", "line", "elite", "field", "archer", "pike", "line", "light"],
    generated: { seed: 34021, archetype: "countryside" },
  };
  setup.blueSpecial = automaticSpecial(setup.blue, setup.blueFaction, setup.budget);
  setup.redSpecial = automaticSpecial(setup.red, setup.redFaction, setup.budget);
  const selected = battle(setup, {
    deploy(issue) {
      const stations = [[28, 32], [28, 41], [28, 50], [23, 54], [28, 24], [28, 61], [23, 38], [24, 45]];
      stations.forEach(([x, y], i) => issue({ type: "deploy", ids: [i], point: { x, y } }));
    },
    tick(field, issue) {
      const {tick} = field.frame;
      if (tick === 0) {
        issue({ type: "formation", ids: [0, 1, 2], formation: "column" });
        issue({ type: "advance", ids: [0, 1, 2, 3], point: { x: 63, y: 43 } });
        issue({ type: "order", ids: [4], point: { x: 56, y: 25 } });
        issue({ type: "order", ids: [5], point: { x: 65, y: 61 } });
        issue({ type: "order", ids: [6], point: { x: 49, y: 40 } });
        issue({ type: "order", ids: [7], point: { x: 56, y: 48 } });
      }
      if (tick === 75) issue({ type: "formation", ids: [0, 1, 2], formation: "line" });
      if (tick < 40 || tick > 150 || tick % 5) return;
      for (const id of [4, 5]) {
        const unit = field.unit(id);
        if (!active(unit) || unit.chargeApproach || unit.chargeReady || field.actions.some(({action}) =>
          action.type === "charge" && action.ids.includes(id))) continue;
        const enemy = field.frame.units.filter(other => other.side === "red" && active(other) &&
          ["archer", "field", "line", "elite"].includes(other.kind) && other.formation !== "square")
          .sort((a, b) => distance(unit, a) - distance(unit, b))[0];
        if (enemy && distance(unit, enemy) > 10 && distance(unit, enemy) < 26)
          issue({ type: "charge", ids: [id], target: enemy.id });
      }
    },
  });
  const phaseEvents = selected.events.filter(event => ["charge_prepare", "charge", "charge_hit", "formation_ready", "cannon"].includes(event.type));
  const approach = phaseEvents.find(event => event.type === "charge_prepare" &&
    phaseEvents.some(hit => hit.type === "charge_hit" && hit.unit === event.unit && hit.target === event.target && hit.tick > event.tick));
  const control = selected.frames.find(frame => frame.control.blue + frame.control.red > 0);
  if (!approach || !control) throw Error("The showcase did not record both a charge impact after approach and objective progress");
  const specials = [setup.blueSpecial, setup.redSpecial].flat().filter(Boolean).map(id => specialRegiments[id].name);
  const summary = { comparison, showcase: { seed: setup.generated.seed, archetype: setup.generated.archetype,
    profile: profile(selected, 140), approach, controlTick: control.tick, specials,
    result: selected.frames.at(-1).result, events: phaseEvents.slice(0, 50) } };
  await writeFile(resolve(output, "showcase.json"), JSON.stringify(selected));
  await writeFile(resolve(output, "evidence.json"), JSON.stringify(summary, null, 2) + "\n");
  console.log(JSON.stringify(summary, null, 2));
} finally { await server.close(); }
