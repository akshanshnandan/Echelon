import { createServer } from "vite";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "../..");
const work = resolve(root, "runs/field-arena/integrated");
const output = resolve(root, "docs/phase35c-trailer");
const server = await createServer({ root: resolve(root, "web"), configFile: false, logLevel: "silent",
  optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, watch: null, ws: false } });
try {
  const load = name => server.ssrLoadModule("/src/gameplay/" + name + ".ts");
  const { FieldV5 } = await load("field-v5");
  const { advance } = await load("recording");
  const { coordinatedCommander, stableMovement } = await load("rules-v5");
  const { active, distance } = await load("field");
  const { automaticSpecial } = await load("factions");
  const { groundAt } = await load("terrain");
  const { generateTactical, reproduceTactical } = await server.ssrLoadModule("/src/field-arena/tactical-replay.ts");
  const seed = Number(process.argv[2] ?? 34021);
  const blue = ["line","elite","line","pike","heavy","light","field","archer","line","elite","line","pike","heavy","light","field"];
  const red = ["line","line","elite","pike","light","heavy","field","archer","line","elite","line","pike","light","heavy","field"];
  const setup = { size: 15, budget: 2050, blue, red, difficulty: "Officer", map: "crossroads", mode: "multiple",
    generated: { seed, archetype: "countryside" }, blueFaction: "france", redFaction: "prussia",
    blueSpecial: automaticSpecial(blue, "france", 2050), redSpecial: automaticSpecial(red, "prussia", 2050),
    doctrine: "aggressive", commander: coordinatedCommander, movement: stableMovement };
  const field = new FieldV5(setup);
  const issue = action => { if (!field.dispatch(action)) throw new Error("Rejected showcase order " + JSON.stringify(action)); };
  const opening = [[31,30],[34,49],[31,67],[27,37],[34,22],[33,79],[25,53],[29,63],
    [27,46],[32,57],[31,72],[23,75],[27,25],[28,86],[26,42]];
  const goals = [[72,32],[76,48],[72,72],[73,27],[69,22],[74,78],[59,54],[66,66],
    [72,45],[76,57],[75,66],[70,78],[70,26],[71,86],[60,43]];
  opening.forEach(([x,y],id)=>issue({type:"deploy",ids:[id],point:{x,y}}));
  issue({type:"begin"});
  const foot = [0,1,2,8,9,10];
  issue({type:"formation",ids:foot,formation:"column"});
  goals.forEach(([x,y],id)=>issue({type:"order",ids:[id],point:{x,y}}));
  const spent = new Set();
  while (!field.frame.result) {
    const tick = field.frame.tick;
    if (tick === 84) {
      const ready = foot.filter(id=>active(field.unit(id))&&!field.unit(id).pendingFormation);
      if (ready.length) issue({type:"formation",ids:ready,formation:"line"});
    }
    if (tick > 48 && tick <= 245 && tick % 5 === 0) for (const id of [4,5,12,13,1,9]) {
      const unit = field.unit(id), cavalry = [4,5,12,13].includes(id);
      if (spent.has(id) || !active(unit) || unit.pendingFormation || !cavalry && unit.formation !== "line" ||
          cavalry && ["woods","marsh"].includes(groundAt(field.ground,unit))) continue;
      const targets = field.frame.units.filter(enemy=>enemy.side==="red"&&active(enemy)&&
        !["pike","heavy","light"].includes(enemy.kind)&&enemy.formation!=="square")
        .sort((a,b)=>distance(unit,a)-distance(unit,b));
      const target = targets[0];
      if (target && distance(unit,target) > 10.2 && distance(unit,target) < (cavalry ? 23 : 15) &&
          field.dispatch({type:cavalry?"charge":"bayonet",ids:[id],target:target.id})) spent.add(id);
    }
    advance(field);
  }
  const { recording } = generateTactical(setup,field.actions);
  const { frames } = reproduceTactical(recording);
  await mkdir(work,{recursive:true}); await mkdir(output,{recursive:true});
  await writeFile(resolve(output,"tactical-source.json"),JSON.stringify(recording)+"\n");
  await writeFile(resolve(work,"verified-frames.json"),JSON.stringify({digest:recording.digest,frames}));
  console.log(JSON.stringify({ seed, final:recording.final.result,ticks:recording.final.tick,digest:recording.digest,
    events:recording.events.filter(e=>["charge_hit","bayonet_hit","cannon","route"].includes(e.type)).map(({type,tick,point})=>({type,tick,point})) }));
} finally { await server.close(); }
