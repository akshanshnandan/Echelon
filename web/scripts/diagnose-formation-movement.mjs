import { createServer } from "vite";
import { readFile, writeFile } from "node:fs/promises";

const server = await createServer({ configFile: false, logLevel: "silent", appType: "custom",
  optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, watch: null, ws: false } });
try {
  const { FieldV5 } = await server.ssrLoadModule("/src/gameplay/field-v5.ts");
  const { advance, snapshot, verify } = await server.ssrLoadModule("/src/gameplay/recording.ts");
  const { distance, heading } = await server.ssrLoadModule("/src/gameplay/field.ts");
  const { budgetFor, draft } = await server.ssrLoadModule("/src/gameplay/catalog.ts");
  const delta = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
  class Probe extends FieldV5 {
    stats = { attempts: 0, positionSteps: 0, noMotionAttempts: 0, bunchedAttempts: 0, bypassSteps: 0,
      bypassSideFlips: 0, sharpCourseChanges: 0, oppositeAimTurns: 0, orderReplacements: 0, targetSwitches: 0,
      arrivals: 0, minimumSeparation: null, directionReversals: 0, slotReassignments: 0,
      opposingPairTicksBelow252: 0, stalledFormationTicks: 0, stationaryAimSwitches: 0 };
    previous = new Map();
    movementTurn = new Map();
    stalls = new Map();
    stationaryAim = new Map();
    advanceUnit(unit, goal, pace, occupied) {
      if (unit.routing) return super.advanceUnit(unit, goal, pace, occupied);
      this.stats.attempts++;
      const before = { x: unit.x, y: unit.y }, facing = unit.facing;
      const order = unit.orders[0];
      if (occupied.some(other => other !== unit && distance(before, other) < 3)) this.stats.bunchedAttempts++;
      const reached = super.advanceUnit(unit, goal, pace, occupied);
      const moved = distance(before, unit);
      this.movementTurn.set(unit.id, { tick: this.frame.tick, turn: delta(unit.facing, facing), moved });
      if (reached) this.stats.arrivals++;
      if (moved < .005) {
        if (!reached) {
          this.stats.noMotionAttempts++;
          const previousStall = this.stalls.get(unit.id);
          const ticks = previousStall?.order === order && previousStall?.tick === this.frame.tick - 1
            ? previousStall.ticks + 1 : 1;
          this.stalls.set(unit.id, { order, tick: this.frame.tick, ticks });
          if (ticks >= 4) this.stats.stalledFormationTicks++;
        }
        return reached;
      }
      this.stats.positionSteps++;
      const actual = heading(before, unit);
      const bypass = delta(actual, heading(before, goal));
      if (Math.abs(bypass) > .35) this.stats.bypassSteps++;
      const previous = this.previous.get(unit.id);
      if (previous && previous.order === order && this.frame.tick - previous.tick <= 3) {
        if (Math.abs(delta(actual, previous.actual)) > .65) this.stats.sharpCourseChanges++;
        if (Math.abs(delta(actual, previous.actual)) > Math.PI / 2) this.stats.directionReversals++;
        if (Math.abs(previous.bypass) > .35 && Math.abs(bypass) > .35 && previous.bypass * bypass < 0)
          this.stats.bypassSideFlips++;
      }
      this.previous.set(unit.id, { tick: this.frame.tick, order, actual, bypass });
      for (const other of occupied) {
        if (other === unit) continue;
        const gap = distance(unit, other);
        this.stats.minimumSeparation = Math.min(gap, this.stats.minimumSeparation ?? gap);
      }
      return reached;
    }
    shot(unit, enemies) {
      const previous = this.movementTurn.get(unit.id), facing = unit.facing;
      if (!unit.chargeApproach && previous?.tick !== this.frame.tick) {
        const preferred = unit.orders[0]?.target;
        const [min, max] = this.range(unit);
        let best = Infinity, target;
        for (const enemy of enemies) {
          const gap = distance(unit, enemy);
          if (gap < min || gap > max) continue;
          const score = enemy.id === preferred ? -1 : gap;
          if (score < best) { best = score; target = enemy.id; }
        }
        const last = this.stationaryAim.get(unit.id);
        if (last?.tick === this.frame.tick - 1 && target !== undefined && last.target !== target)
          this.stats.stationaryAimSwitches++;
        if (target !== undefined) this.stationaryAim.set(unit.id, { tick: this.frame.tick, target });
      }
      const shot = super.shot(unit, enemies);
      if (previous?.tick === this.frame.tick && previous.turn * delta(unit.facing, facing) < -.004)
        this.stats.oppositeAimTurns++;
      return shot;
    }
  }

  function measure(setup, apply, limit) {
    const field = new Probe(setup);
    while (field.frame.phase !== "result" && field.frame.tick < limit) {
      apply(field);
      const before = field.frame.units.map(unit => unit.orders[0]);
      advance(field);
      field.frame.units.forEach((unit, index) => {
        const a = before[index], b = unit.orders[0];
        if (!a || !b || a === b) return;
        if (distance(a.point, b.point) > .5 || a.target !== b.target) field.stats.orderReplacements++;
        if (a.target !== undefined && b.target !== undefined && a.target !== b.target) field.stats.targetSwitches++;
        if (a.target === undefined && b.target === undefined && distance(a.point, b.point) > .5)
          field.stats.slotReassignments++;
      });
      const units = field.frame.units.filter(unit => unit.alive);
      for (const blue of units.filter(unit => unit.side === "blue"))
        for (const red of units.filter(unit => unit.side === "red"))
          if (distance(blue, red) < 2.52) field.stats.opposingPairTicksBelow252++;
    }
    const events = Object.fromEntries(["charge_prepare", "charge_hit", "bayonet_hit", "volley", "cannon", "clash"].map(kind =>
      [kind, field.events.filter(event => event.type === kind).length]));
    return { ticks: field.frame.tick, metrics: field.stats, control: field.frame.control, events,
      formation2: { x: field.unit(2)?.x, y: field.unit(2)?.y, orders: field.unit(2)?.orders.length } };
  }

  const recording = JSON.parse(await readFile("../runs/phase34c/showcase.json", "utf8"));
  const fixed = { size: 4, budget: budgetFor(4), difficulty: "Officer", blue: ["line", "line", "line"], red: ["pike"] };
  const large = { ...recording.setup, size: 15, budget: budgetFor(15), blue: draft("Vanguard", 15),
    red: draft("Bulwark", 15), blueSpecial: [], redSpecial: [] };
  const applyLarge = field => {
    if (field.frame.tick !== 0) return;
    field.dispatch({ type: "begin" });
    for (const unit of field.frame.units.filter(unit => unit.side === "blue"))
      field.dispatch({ type: "order", ids: [unit.id], point: { x: 74 + unit.id % 2 * 4, y: 15 + unit.id * 5.3 } });
  };
  const results = {};
  for (const movement of [undefined, "stable-v1"]) {
    if (!movement && process.argv.includes("--stable-only")) continue;
    let index = 0;
    results[movement ?? "archived"] = {
      showcase: measure({ ...recording.setup, movement }, field => {
        while (recording.actions[index]?.tick === field.frame.tick) {
          const { action } = recording.actions[index++];
          if (!field.dispatch(action)) throw Error("Recorded input was rejected at tick " + field.frame.tick);
        }
      }, 180),
      isolated: measure({ ...fixed, blue: ["line"], movement }, field => {
        if (field.frame.tick !== 0) return;
        field.dispatch({ type: "begin" });
        field.dispatch({ type: "order", ids: [0], point: { x: 34, y: field.unit(0).y }, facing: 0 });
      }, 115),
      opposing: measure({ ...fixed, blue: ["pike"], movement }, field => {
        if (field.frame.tick !== 0) return;
        Object.assign(field.unit(0), { x: 50, y: 32, facing: 0 });
        Object.assign(field.unit(1), { x: 57, y: 32, facing: Math.PI });
        field.dispatch({ type: "begin" });
        field.dispatch({ type: "order", ids: [0], point: { x: 57, y: 32 }, target: 1 });
      }, 115),
      large: measure({ ...large, movement }, applyLarge, 250),
      stationaryNeighbors: measure({ ...fixed, movement }, field => {
        if (field.frame.tick !== 0) return;
        Object.assign(field.unit(0), { x: 23, y: 30 });
        Object.assign(field.unit(1), { x: 22, y: 33 });
        Object.assign(field.unit(2), { x: 16, y: 31.25 });
        Object.assign(field.unit(3), { x: 94, y: 53 });
        field.dispatch({ type: "begin" });
        field.dispatch({ type: "order", ids: [2], point: { x: 31, y: 31.25 }, facing: 0 });
      }, 120),
    };
    if (process.argv.includes("--record")) {
      const { setup, actions, version } = recording;
      const config = { ...setup, movement };
      const field = new FieldV5(config);
      const frames = [];
      let cursor = 0;
      while (field.frame.phase !== "result") {
        while (actions[cursor]?.tick === field.frame.tick) {
          if (!field.dispatch(actions[cursor++].action)) throw Error("Capture input was rejected");
        }
        frames.push(snapshot(field.frame));
        advance(field);
      }
      frames.push(snapshot(field.frame));
      if (!verify(config, field.actions, frames, field.events, version)) throw Error("Capture verification failed");
      await writeFile("../runs/phase34c/" + (movement ?? "archived") + ".json",
        JSON.stringify({ setup: config, actions: field.actions, version, frames, events: field.events }));
    }
    if (process.argv.includes("--baseline")) break;
  }
  const variants = Object.keys(results);
  const samples = Object.fromEntries(variants.map(key => [key, []]));
  for (let run = 0; run < 12; run++) {
    for (const revision of run % 2 ? [...variants].reverse() : variants) {
      const field = new FieldV5({ ...large, movement: revision === "archived" ? undefined : revision });
      applyLarge(field);
      const start = performance.now();
      while (field.frame.tick < 250 && field.frame.phase === "battle") advance(field);
      if (run >= 2) samples[revision].push((performance.now() - start) / field.frame.tick);
    }
  }
  for (const revision of variants) {
    const times = samples[revision].sort((a, b) => a - b);
    results[revision].largeMedianMsPerTick = +((times[4] + times[5]) / 2).toFixed(4);
  }
  const report = JSON.stringify(results, null, 2);
  if (process.argv.includes("--report")) await writeFile("../docs/phase35b-movement/metrics.json", report + "\n");
  console.log(report);
} finally { await server.close(); }
