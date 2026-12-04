import { createInterface } from "node:readline";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { createServer } from "vite";

const server = await createServer({ root: resolve(import.meta.dirname, ".."), configFile: false,
  logLevel: "silent", optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, watch: null, ws: false } });
try {
  const { ResearchMatch, learningVersion, actionCount, observationSize } =
    await server.ssrLoadModule("/src/arena-v2/learning.ts");
  const candidate = process.argv[2] === "--candidates";
  const { CandidateMatch, candidateVersion, candidateCount, candidateObservationSize } = candidate
    ? await server.ssrLoadModule("/src/arena-v2/candidates.ts") : {};
  const protocol = candidate ? candidateVersion : learningVersion;
  const { verifyOnline } = await server.ssrLoadModule("/src/multiplayer/match.ts");
  if (process.argv[2] === "--diagnose") {
    const { diagnosePilot } = await server.ssrLoadModule("/src/arena-v2/diagnose-pilot.ts");
    const side = process.argv[4];
    if (side !== "blue" && side !== "red") throw Error("Specify the learner seat");
    console.log(JSON.stringify(diagnosePilot(JSON.parse(await readFile(process.argv[3], "utf8")), side)));
  } else if (process.argv[2] === "--verify") {
    console.log(verifyOnline(JSON.parse(await readFile(process.argv[3], "utf8"))).digest);
  } else if (process.argv[2] === "--example") {
    const { createObjectivePatrol } = await server.ssrLoadModule("/src/arena-v2/example-general.ts");
    const episode = new ResearchMatch({ seed: 2001, size: 4, map: "crossroads", mode: "classic",
      cadence: 10, roster: "Vanguard", opponentRoster: "Vanguard", side: "blue", opponent: "balanced" },
    createObjectivePatrol());
    while (!episode.advance().terminated) { /* step the shared simulation */ }
    console.log(JSON.stringify(episode.summary(true)));
  } else if (process.argv[2] === "--benchmark") {
    const { benchmark } = await server.ssrLoadModule("/src/arena-v2/research-benchmark.ts");
    console.log(JSON.stringify(benchmark(process.argv[3])));
  } else {
    let episode;
    const respond = result => process.stdout.write(JSON.stringify(result) + "\n");
    const lines = createInterface({ input: process.stdin, crlfDelay: Infinity });
    for await (const line of lines) {
      try {
        if (line.length > 4096) throw Error("Request too large");
        const request = JSON.parse(line);
        if (request.op === "hello") respond({ protocol, actionCount: candidate ? candidateCount : actionCount,
          observationSize: candidate ? candidateObservationSize : observationSize });
        else if (request.protocol !== protocol) throw Error("Unsupported protocol");
        else if (request.op === "reset") {
          const { reference, shaping, ...scenario } = request.scenario;
          if (candidate && ((reference !== undefined && !["uniform", "heuristic", "legacy"].includes(reference)) ||
              (shaping !== undefined && typeof shaping !== "boolean"))) throw Error("Invalid candidate scenario");
          const next = candidate ? new CandidateMatch(scenario, shaping, reference) : new ResearchMatch(request.scenario);
          episode = next;
          respond(episode.observe());
        } else if (!episode) throw Error("Reset required");
        else if (request.op === "step") {
          const transition = episode.advance(request.action);
          respond({ ...episode.observe(), ...transition, ...(transition.terminated ? { summary: episode.summary() } : {}) });
        } else if (request.op === "replay") respond(verifyOnline(episode.match.recording()));
        else throw Error("Unknown operation");
      } catch (error) {
        respond({ error: error.message });
      }
    }
  }
} finally {
  await server.close();
}
