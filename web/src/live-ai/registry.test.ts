import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { findPolicy, policies, policyRegistry, type PolicyRegistry } from "./registry";
import { registryProblems } from "./registry-check";
import { liveEvaluationSeeds, playEvaluationGrid, playEvaluationSeeds } from "./evaluate";

// vitest runs from web/; registry paths are repository-relative.
const file = (path: string) => resolve(process.cwd(), "..", path);
const sha256 = (path: string) => createHash("sha256").update(readFileSync(file(path))).digest("hex");

describe("policy registry", () => {
  it("is valid for the live runtime", () => {
    expect(registryProblems(policyRegistry)).toEqual([]);
    expect(findPolicy("field-candidates-shaped-100k")?.label).toBe("Learned General (100k)");
  });

  it("points at the exact checkpoint, ONNX file and export report", () => {
    for (const entry of policies) {
      expect(sha256(entry.checkpoint.path)).toBe(entry.checkpoint.sha256);
      expect(sha256(entry.onnx.path)).toBe(entry.onnx.sha256);
      expect(readFileSync(file(entry.onnx.path)).length).toBe(entry.onnx.bytes);
      const report = JSON.parse(readFileSync(file(entry.onnx.export), "utf8"));
      expect(report).toMatchObject({ protocol: entry.encoding, sourceSha256: entry.checkpoint.sha256,
        onnxSha256: entry.onnx.sha256, mismatchedActions: 0, publishedDigestMismatches: 0 });
      for (const evaluation of entry.evaluations) readFileSync(file(evaluation.artifact));
    }
  });

  it("never lists reserved final-test seeds among training seeds (Command v4 >= 200000, field arena 1M-2M)", () => {
    for (const entry of policies)
      for (const [low, high] of entry.training.seedRanges) {
        expect(low).toBeGreaterThanOrEqual(60_000);
        expect(high).toBeLessThanOrEqual(200_000);
        expect(low).toBeLessThan(high);
      }
  });

  it("never evaluates a policy on its own training seeds", () => {
    for (const entry of policies)
      for (const evaluation of entry.evaluations)
        for (const seed of evaluation.seeds)
          for (const [low, high] of entry.training.seedRanges) expect(seed >= low && seed < high).toBe(false);
  });

  it("never reports evaluations on reserved final-test pools (Command v4 >= 200000, field arena 1M-2M)", () => {
    for (const entry of policies)
      for (const evaluation of entry.evaluations)
        for (const seed of evaluation.seeds) expect(seed).toBeLessThan(200_000);
  });

  it("rejects entries the runtime cannot serve", () => {
    const entry = { ...policies[0], encoding: "field-v4-candidates" };
    const broken = { schemaVersion: 1, policies: [entry, entry] } as PolicyRegistry;
    expect(registryProblems(broken).join("\n")).toMatch(/unsupported encoding[\s\S]*duplicate id/);
    const army = { ...policies[0], army: "Phalanx" } as unknown as PolicyRegistry["policies"][number];
    expect(registryProblems({ schemaVersion: 1, policies: [army] })).toEqual([`${army.id}: unknown army Phalanx`]);
  });

  it("fields an army each policy was trained with", () => {
    for (const entry of policies)
      expect(entry.training.roster.split("(")[0].split(",").map(name => name.trim())).toContain(entry.army);
    expect(findPolicy("field-candidates-shaped-100k")?.training.roster).toBe("Vanguard");
  });

  it("keeps the frozen evaluation pools fresh and disjoint", () => {
    const live = new Set(liveEvaluationSeeds), play = playEvaluationGrid().map(spec => spec.seed);
    for (const seed of [...live, ...playEvaluationSeeds]) {
      for (const entry of policies)
        for (const [low, high] of entry.training.seedRanges) expect(seed >= low && seed < high).toBe(false);
      expect(seed).toBeGreaterThan(81_003);
      expect(seed).toBeLessThan(200_000);
    }
    for (const seed of play) expect(live.has(seed)).toBe(false);
    expect(playEvaluationGrid()).toHaveLength(90);
  });
});
