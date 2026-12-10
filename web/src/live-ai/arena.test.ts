// @vitest-environment node
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { onlineRecordingView } from "../arena-v2/recording-view";
import { OnlineMatch, verifyOnline } from "../multiplayer/match";
import { learnedArenaGenerals, learnedArenaRequest, learnedPolicyId, type LearnedArenaRequest } from "./arena-menu";
import { learnedArenaSetup, playLearnedArenaMatch } from "./arena";
import { playGame } from "./evaluate";
import { createOnnxNetwork, type PolicyNetwork } from "./network";
import { decodeOnlineCommand } from "./online-command";
import { findPolicy } from "./registry";

const id = "field-candidates-shaped-100k";
const entry = findPolicy(id)!;
const request: LearnedArenaRequest = { policyId: id, policySide: "red", opponent: "balanced", seed: 1000, size: 4, map: "crossroads" };
type Decoder = { decode(side: string, input: unknown): unknown };

describe("learned generals in the Arena", () => {
  let network: PolicyNetwork;
  beforeAll(async () => {
    const model = readFileSync(resolve(process.cwd(), "..", entry.onnx.path));
    network = await createOnnxNetwork(new Uint8Array(model), {
      wasmPaths: pathToFileURL(resolve(process.cwd(), "node_modules/onnxruntime-web/dist")).href + "/" });
  }, 60_000);
  afterAll(async () => { await network?.dispose?.(); });

  it("lists registry policies with honest labels, army and distinct Arena results", () => {
    const [general] = learnedArenaGenerals();
    expect(general).toMatchObject({ value: `learned:${id}`, policyId: id, label: entry.label, preview: true, army: "Vanguard",
      sizes: [4], maps: ["crossroads", "orchard"] });
    expect(general.evaluation).toMatchObject({ wins: 73, games: 80, distinctWins: 73, distinctGames: 80 });
    expect(learnedPolicyId(`learned:${id}`)).toBe(id);
    expect(learnedPolicyId("learned:nope")).toBeNull();
    expect(learnedPolicyId("balanced")).toBeNull();
  });

  it("accepts only supported learned-general matches", () => {
    const choice = { blue: "maneuver", red: `learned:${id}`, seed: 1000, size: 4, map: "crossroads" };
    expect(learnedArenaRequest({ ...choice, red: "balanced" })).toBeNull();
    expect(learnedArenaRequest(choice)).toEqual({ problem: null,
      request: { policyId: id, policySide: "red", opponent: "maneuver", seed: 1000, size: 4, map: "crossroads" } });
    expect(learnedArenaRequest({ ...choice, blue: `learned:${id}` })?.problem).toMatch(/cannot yet face each other/);
    expect(learnedArenaRequest({ ...choice, blue: "hybrid" })?.problem).toMatch(/four handcrafted/);
    expect(learnedArenaRequest({ ...choice, size: 8 })?.problem).toMatch(/4 regiments/);
    expect(learnedArenaRequest({ ...choice, map: "countryside" })?.problem).toMatch(/Crossroads or Orchard/);
    for (const seed of [999, 2000, 1_000_000, 1.5]) expect(learnedArenaRequest({ ...choice, seed })?.problem).toMatch(/seed from 1000/);
  });

  it("produces a field-v5-online-v1 recording that verifies without the model and matches the evaluation path", async () => {
    const match = await playLearnedArenaMatch(request, { loader: async () => network });
    const verified = verifyOnline(match.recording);
    expect(verified.digest).toBe(match.recording.digest);
    expect(onlineRecordingView(match.recording).frames.at(-1)?.result).toEqual(match.recording.final.result);
    expect(match.stats.decisions).toBeGreaterThan(0);
    expect(match.stats.rejected).toBe(0);
    // The same game through the M-C1 evaluation path (PolicyBattle, raw dispatch) ends identically.
    const evaluated = await playGame({ kind: "arena", seed: request.seed, size: 4, map: "crossroads", side: "red",
      opponent: "balanced", roster: "Vanguard", opponentRoster: "Vanguard" }, network);
    expect(evaluated.winner).toBe(match.recording.final.result?.winner ?? null);
    expect(evaluated.ticks).toBe(match.recording.final.tick);
    expect(evaluated.commands).toBe(match.stats.commands);
  }, 120_000);

  it("fails instead of substituting another general when the model cannot load", async () => {
    await expect(playLearnedArenaMatch(request, { loader: () => Promise.reject(Error("offline")) })).rejects.toThrow("offline");
    await expect(playLearnedArenaMatch({ ...request, size: 8 }, { loader: async () => network })).rejects.toThrow(/4 regiments/);
  });

  it("decodes commands exactly as OnlineMatch does", async () => {
    const match = await playLearnedArenaMatch({ ...request, opponent: "aggressive", policySide: "blue", map: "orchard" },
      { loader: async () => network });
    const online = new OnlineMatch(learnedArenaSetup(request));
    const field = online.field;
    const unit = (side: string) => field.frame.units.find(item => item.side === side)!.id;
    const inputs: [string, unknown][] = [
      ...match.recording.commands.map(({ side, action }) => [side, action] as [string, unknown]),
      ["blue", { type: "order", point: { x: 10, y: 10, z: 1 }, ids: [unit("blue")], facing: 1, queue: true, extra: 1 }],
      ["blue", { type: "order", ids: [unit("blue")], point: { x: 1, y: 10 } }],
      ["blue", { type: "order", ids: [unit("blue")], point: { x: 10, y: 10 }, facing: 99 }],
      ["blue", { type: "withdraw", ids: [unit("blue")], point: { x: 10, y: 10 }, target: unit("red") }],
      ["blue", { type: "charge", ids: [unit("blue")] }],
      ["blue", { type: "charge", ids: [unit("blue")], target: unit("blue") }],
      ["blue", { type: "formation", ids: [unit("blue")], formation: "wedge" }],
      ["blue", { type: "rally", ids: [unit("red")] }],
      ["blue", { type: "hold", ids: [unit("blue"), unit("blue")] }],
      ["blue", { type: "hold", ids: [] }],
      ["green", { type: "hold", ids: [unit("blue")] }],
      ["red", null], ["red", [1]], ["red", { type: "teleport", ids: [unit("red")] }],
    ];
    for (const [side, input] of inputs)
      expect(decodeOnlineCommand(field, side as "blue", input)).toEqual((online as unknown as Decoder).decode(side, input));
    for (const [side, input] of inputs)
      expect(JSON.stringify(decodeOnlineCommand(field, side as "blue", input)))
        .toBe(JSON.stringify((online as unknown as Decoder).decode(side, input)));
  }, 120_000);
});
