import { describe, expect, it } from "vitest";
import { budgetFor, catalog, draft, presets, sizes, type Size, type UnitKind } from "./catalog";
import { command } from "./commander";
import { EventCursor } from "./audio";
import { centerOf, distance, Field, stepSeconds, validSetup, type Setup, type Side } from "./field";
import { readRecording, report, sample, verify } from "./recording";
import { Session } from "./session";

const setup = (size: Size = 4): Setup => ({
  size, budget: budgetFor(size), blue: draft("Vanguard", size), red: draft("Bulwark", size), difficulty: "Officer",
});

describe("Field Command", () => {
  it("validates all preset drafts and enforces the artillery cap", () => {
    for (const size of sizes) for (const preset of Object.keys(presets)) {
      const config = setup(size);
      config.blue = draft(preset, size);
      expect(validSetup(config)).toBe(true);
    }
    expect(validSetup({ ...setup(), budget: 660, blue: ["siege", "siege", "pike", "pike"] })).toBe(false);
  });

  it("keeps deployment frozen, enforces its zone and places distinct rotated slots", () => {
    const field = new Field(setup());
    const a = field.frame.units[0], b = field.frame.units[1];
    const separation = distance(a, b);
    field.step();
    expect(field.frame.tick).toBe(0);
    expect(field.dispatch({ type: "deploy", ids: [0, 1], point: { x: 50, y: 30 } })).toBe(false);
    expect(field.dispatch({ type: "deploy", ids: [4], point: { x: 19, y: 30 } })).toBe(false);
    expect(field.dispatch({ type: "deploy", ids: [0], point: b })).toBe(false);
    expect(field.dispatch({ type: "deploy", ids: [0, 1], point: { x: 16, y: 19 }, facing: Math.PI / 2 })).toBe(true);
    expect(distance(a, b)).toBeCloseTo(separation);
    expect(a.facing).toBe(Math.PI / 2);
    expect(field.dispatch({ type: "begin" })).toBe(true);
    expect(field.dispatch({ type: "deploy", ids: [0], point: { x: 19, y: 30 } })).toBe(false);
  });

  it("uses the slowest formation's pace and resolves queued destinations in order", () => {
    const session = new Session(setup());
    session.issue({ type: "begin" });
    const units = [0, 3].map(id => session.field.frame.units[id]);
    const gap = distance(units[0], units[1]);
    expect(session.issue({ type: "order", ids: [0, 3], point: { x: 20, y: 32 } })).toBe(true);
    expect(session.issue({ type: "order", ids: [0, 3], point: { x: 26, y: 32 }, queue: true })).toBe(true);
    expect(session.field.frame.tick).toBe(0);
    expect(units[0].orders).toHaveLength(2);
    session.update(0.05, 4);
    expect(distance(units[0], units[1])).toBeCloseTo(gap);
    for (let i = 0; i < 26; i++) session.update(0.05, 4);
    expect(units[0].orders).toHaveLength(1);
    expect(units[0].orders[0].point.x).toBe(26);
    expect(session.issue({ type: "cancel", ids: [0, 3] })).toBe(true);
    expect(units[0].orders).toHaveLength(0);
  });

  it("conserves personnel and attributes only actual casualties, including overkill", () => {
    const field = new Field(setup());
    field.dispatch({ type: "begin" });
    const source = field.frame.units[0], target = field.frame.units[4];
    target.alive = 1;
    target.wounded = catalog[target.kind].people - 1;
    target.x = source.x + 5;
    target.y = source.y;
    field.step();
    expect(target.alive).toBe(0);
    expect(source.inflictedKilled + source.inflictedWounded).toBe(1);
    expect(target.alive + target.killed + target.wounded).toBe(catalog[target.kind].people);
  });

  it("wards off a frontal cavalry charge with pikes and rewards a flank", () => {
    const losses = (facing: number) => {
      const field = new Field(setup());
      field.dispatch({ type: "begin" });
      const cavalry = field.frame.units[3], pikes = field.frame.units[4];
      cavalry.momentum = 7;
      Object.assign(pikes, { x: cavalry.x + 2.8, y: cavalry.y, facing });
      field.step();
      expect(field.events.some(event => event.type === "charge")).toBe(true);
      return pikes.killed + pikes.wounded;
    };
    expect(losses(0)).toBeGreaterThan(losses(Math.PI) * 2);
  });

  it("requires artillery setup and range before using ammunition", () => {
    const field = new Field({ ...setup(), blue: ["field", "pike", "pike", "line"] });
    field.dispatch({ type: "begin" });
    const gun = field.frame.units[0], target = field.frame.units[4];
    Object.assign(target, { x: gun.x + 4, y: gun.y });
    field.step();
    expect(gun.ammo).toBe(catalog.field.ammo);
    target.x += 10;
    gun.lastMove = field.frame.tick;
    for (let i = 0; i < 5; i++) field.step();
    expect(gun.ammo).toBe(catalog.field.ammo);
    field.step();
    expect(gun.ammo).toBe(catalog.field.ammo - 1);
  });

  it("records routing independently from losses and permits a single safe rally", () => {
    const field = new Field(setup());
    field.dispatch({ type: "begin" });
    const source = field.frame.units[0], target = field.frame.units[4];
    source.morale = 25;
    target.x = source.x + 2;
    target.y = source.y;
    field.step();
    expect(source.routing).toBe(true);
    const survivors = source.alive;
    expect(field.dispatch({ type: "rally", ids: [0] })).toBe(false);
    target.x += 30;
    expect(field.dispatch({ type: "rally", ids: [0] })).toBe(true);
    expect(source.alive).toBe(survivors);
    expect(source.rallied).toBe(1);
    expect(field.dispatch({ type: "rally", ids: [0] })).toBe(false);
  });

  it("reconstructs recordings exactly and interpolates positions without speculative damage", () => {
    const config = setup();
    const session = new Session(config);
    session.issue({ type: "deploy", ids: [0], point: { x: 24, y: 12 } });
    session.issue({ type: "begin" });
    session.issue({ type: "order", ids: [0, 1, 2, 3], point: { x: 55, y: 32 } });
    while (session.field.frame.phase === "battle") session.update(0.05, 4);
    const { actions, events, frame } = session.field;
    const frames = session.frames;
    expect(verify(config, actions, frames, events)).toBe(true);
    expect(verify(config, actions, frames, events.slice(1))).toBe(false);
    expect(readRecording(JSON.stringify(session.recording)).frames).toHaveLength(frames.length);
    expect(() => readRecording(JSON.stringify({ ...session.recording, frames: [] }))).toThrow(/verified/);
    expect(sample(frames, 1.5).units[0].x).toBeCloseTo((frames[1].units[0].x + frames[2].units[0].x) / 2);
    const summary = report(config, frame, events);
    for (const [i, army] of summary.armies.entries()) {
      expect(army.starting).toBe(army.survivors + army.killed + army.wounded);
      const enemy = summary.armies[1 - i];
      expect(army.inflicted).toBe(enemy.killed + enemy.wounded);
    }
  });

  it("deduplicates events and skips historical cues after a seek", () => {
    const cursor = new EventCursor();
    const events = [{ id: 0, tick: 0, type: "order" }, { id: 1, tick: 0, type: "begin" }, { id: 2, tick: 4, type: "cannon" }];
    expect(cursor.take(events, 0).map(event => event.id)).toEqual([0, 1]);
    expect(cursor.take(events, 3)).toEqual([]);
    expect(cursor.take(events, 4)).toEqual([events[2]]);
    cursor.seek(events, 4);
    expect(cursor.take(events, 4)).toEqual([]);
    cursor.seek(events, 2);
    expect(cursor.take(events, 4)).toEqual([events[2]]);
  });

  it("runs bounded development balance pairings and profiles grand simulation", { timeout: 20_000 }, () => {
    const teams: Record<string, UnitKind[]> = {
      Mixed: ["line", "pike", "archer", "heavy"], Battery: ["siege", "pike", "elite", "line"],
      Mounted: ["heavy", "light", "light", "pike"], Infantry: ["elite", "line", "pike", "archer"],
    };
    const records: { left: string; right: string; winner: Side | null | undefined; seconds: number }[] = [];
    for (const [left, blue] of Object.entries(teams)) for (const [right, red] of Object.entries(teams)) {
      for (const spread of [0, 2.5]) {
        const field = new Field({ ...setup(), budget: 500, blue, red });
        for (const unit of field.frame.units) unit.y += (unit.side === "blue" ? 1 : -1) * spread;
        field.dispatch({ type: "begin" });
        while (field.frame.phase === "battle" && field.frame.tick < 900) {
          command(field, "blue"); command(field, "red"); field.step();
        }
        expect(field.frame.result).toBeDefined();
        records.push({ left, right, winner: field.frame.result?.winner, seconds: Math.round(field.frame.tick * stepSeconds) });
      }
    }
    const timings = [];
    for (let i = 0; i < 5; i++) {
      const session = new Session(setup(15));
      session.issue({ type: "begin" });
      session.issue({ type: "order", ids: Array.from({ length: 15 }, (_, id) => id), point: centerOf(15) });
      const start = performance.now();
      while (session.field.frame.phase === "battle" && session.field.frame.tick < 1300) session.update(0.05, 4);
      expect(session.field.frame.result).toBeDefined();
      timings.push({ seconds: Math.round(session.field.frame.tick * stepSeconds), ms: Math.round(performance.now() - start) });
    }
    const wins = Object.fromEntries(Object.keys(teams).map(team => [team, records.filter(match => match.left !== match.right &&
      ((match.winner === "blue" && match.left === team) || (match.winner === "red" && match.right === team))).length]));
    const duration = records.map(match => match.seconds).sort((a, b) => a - b);
    console.info("Field balance", { matches: records.length, wins, draws: records.filter(match => !match.winner).length,
      medianSeconds: (duration[15] + duration[16]) / 2,
      seconds: [Math.min(...records.map(match => match.seconds)), Math.max(...records.map(match => match.seconds))], timings });
  });
});
