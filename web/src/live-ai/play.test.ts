// @vitest-environment node
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { Setup } from "../gameplay/field";
import { version3 } from "../gameplay/rules-v3";
import { coordinatedCommander, stableMovement, version5 } from "../gameplay/rules-v5";
import { Session } from "../gameplay/session";
import { draft, budgetFor } from "../gameplay/catalog";
import { loadBrowserPolicy, modelAsset, sha256Hex } from "./browser";
import type { PolicyNetwork } from "./network";
import { actionLength } from "./observation";
import { createBattleSession, opponentInfo, opponentPolicies, opponentSetup, policyFromQuery, readAnyRecording, replayFor, unavailableReason } from "./play";
import { findPolicy } from "./registry";
import { PolicySession } from "./session";

const id = "field-candidates-shaped-100k";
const entry = findPolicy(id)!;
const setup = (size: 4 | 8 | 15 | 25 = 4): Setup => ({ size, budget: budgetFor(size), blue: draft("Vanguard", size),
  red: draft("Bulwark", size), difficulty: "Cadet", map: "crossroads", doctrine: "balanced",
  commander: coordinatedCommander, movement: stableMovement });

const network: PolicyNetwork = {
  async logits(observation) {
    let sum = 0;
    for (let i = 0; i < observation.length; i++) sum += observation[i] * ((i % 5) + 1);
    return Float32Array.from({ length: actionLength }, (_, i) => Math.sin(i * 3.7 + sum));
  },
};

/** Drives a session the way Battle.tsx does (frame updates), yielding so async decisions resolve. */
async function play(session: Session) {
  session.issue({ type: "begin" });
  for (let guard = 0; session.field.frame.phase === "battle" && guard < 20_000; guard++) {
    session.update(0.1, 8);
    await new Promise(resolve => setTimeout(resolve, 0));
  }
  return session;
}

describe("learned opponent play flow", () => {
  it("reads only registered policy ids from the query", () => {
    expect(policyFromQuery(`?opponent=${id}`)).toBe(id);
    expect(policyFromQuery("?opponent=nope")).toBeNull();
    expect(policyFromQuery("")).toBeNull();
    expect(opponentPolicies.map(policy => policy.id)).toContain(id);
  });

  it("uses the scripted session whenever the policy cannot command the battle", () => {
    expect(createBattleSession(setup(), version5, null)).not.toBeInstanceOf(PolicySession);
    expect(createBattleSession(setup(), version3, id)).not.toBeInstanceOf(PolicySession);
    expect(createBattleSession(setup(25), version5, id)).not.toBeInstanceOf(PolicySession);
    expect(createBattleSession(setup(8), version5, id)).not.toBeInstanceOf(PolicySession);
    expect(createBattleSession(setup(), version5, id, { tutorial: true })).not.toBeInstanceOf(PolicySession);
    expect(unavailableReason(entry, setup(8), version5)).toMatch(/supports 4 regiments/);
    expect(unavailableReason(entry, setup(), version5)).toBeNull();
    expect(opponentInfo(new Session(setup(), version5))).toBeNull();
  });

  it("gives the learned general the army it was trained with, and leaves scripted battles alone", () => {
    const base = setup();
    const learned = opponentSetup(base, version5, id);
    expect(learned.red).toEqual(draft(entry.army, 4, base.budget));
    expect(learned.blue).toEqual(base.blue);
    expect(opponentSetup(base, version5, null)).toBe(base);
    expect(opponentSetup(setup(8), version5, id)).toEqual(setup(8));
    expect(createBattleSession(base, version5, id, { loader: async () => network }).field.setup.red).toEqual(learned.red);
    expect(createBattleSession(base, version5, null).field.setup.red).toEqual(base.red);
  });

  it("plays a full battle against the learned general and downloads a verifiable replay", async () => {
    const session = createBattleSession(setup(), version5, id, { loader: async () => network });
    expect(session).toBeInstanceOf(PolicySession);
    await play(session);
    const info = opponentInfo(session)!;
    expect(session.field.frame.phase).toBe("result");
    expect(info).toMatchObject({ id, label: entry.label, status: "ready", fallbackFromTick: null });
    const stats = (session as PolicySession).stats!;
    expect(stats.decisions).toBeGreaterThan(10);
    expect(stats.latenciesMs).toHaveLength(stats.decisions);
    const replay = replayFor(session);
    expect(replay.version).toBe("field-v5-policy-v1");
    const read = readAnyRecording(JSON.stringify(replay));
    expect(read.policy).toMatchObject({ id, side: "red", modelSha256: entry.onnx.sha256 });
    expect(read.recording.version).toBe(version5);
    expect(read.recording.frames.at(-1)).toEqual(session.field.frame);
  }, 120_000);

  it("falls back to the scripted general when the model cannot load", async () => {
    const session = await play(createBattleSession(setup(), version5, id, { loader: () => Promise.reject(Error("offline")) }));
    const info = opponentInfo(session)!;
    expect(info.status).toBe("fallback");
    expect(info.fallbackFromTick).toBe(0);
    expect(info.fallbackReason).toBe("load-failed");
    expect(readAnyRecording(JSON.stringify(replayFor(session))).policy?.id).toBe(id);
  }, 120_000);

  it("still reads classic replays and rejects corrupted files", async () => {
    const scripted = await play(createBattleSession(setup(), version5, null));
    expect(readAnyRecording(JSON.stringify(replayFor(scripted))).policy).toBeNull();
    expect(() => readAnyRecording("{\"version\":\"field-v5-policy-v1\"}")).toThrow(/could not be verified/);
  }, 120_000);
});

describe("browser policy loader", () => {
  it("bundles the registered model and refuses bytes that do not match the registry", async () => {
    expect(modelAsset(entry)).toBeTypeOf("function");
    const bytes = readFileSync(resolve(process.cwd(), "..", entry.onnx.path));
    expect(await sha256Hex(new Uint8Array(bytes))).toBe(entry.onnx.sha256);
    const tampered = new Uint8Array(bytes);
    tampered[100] ^= 1;
    const fetcher = (async () => new Response(tampered)) as typeof fetch;
    await expect(loadBrowserPolicy(entry, fetcher)).rejects.toThrow(/do not match/);
    const missing = (async () => new Response("", { status: 404 })) as typeof fetch;
    await expect(loadBrowserPolicy(entry, missing)).rejects.toThrow(/404/);
  }, 60_000);
});
