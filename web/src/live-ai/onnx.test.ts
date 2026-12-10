import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createOnnxNetwork, maskedArgmax, type PolicyNetwork } from "./network";
import { observationLength } from "./observation";
import { findPolicy } from "./registry";

type Sample = { observation: number[]; mask: number[]; action: number; logits: number[] };

const root = resolve(process.cwd(), "src/live-ai");
const fixture = JSON.parse(readFileSync(resolve(root, "fixtures/shaped-100k-parity.json"), "utf8")) as { samples: Sample[] };
const entry = findPolicy("field-candidates-shaped-100k")!;

/**
 * Node-side parity of the onnxruntime-web (wasm) path against PyTorch/MaskablePPO outputs exported with
 * the model (24 development-split decisions, seeds 71001-71002). The browser runs this same runtime.
 */
describe("onnxruntime-web policy parity", () => {
  let network: PolicyNetwork;
  const model = readFileSync(resolve(process.cwd(), "..", entry.onnx.path));

  beforeAll(async () => {
    network = await createOnnxNetwork(new Uint8Array(model), {
      wasmPaths: pathToFileURL(resolve(process.cwd(), "node_modules/onnxruntime-web/dist")).href + "/",
    });
  }, 60_000);
  afterAll(async () => { await network?.dispose?.(); });

  it("ships the registered model bytes", () => {
    expect(model.byteLength).toBe(entry.onnx.bytes);
    expect(createHash("sha256").update(model).digest("hex")).toBe(entry.onnx.sha256);
  });

  it("reproduces exported logits and deterministic masked actions", async () => {
    expect(fixture.samples.length).toBeGreaterThanOrEqual(24);
    for (const sample of fixture.samples) {
      const logits = await network.logits(Float32Array.from(sample.observation));
      sample.logits.forEach((value, index) => expect(Math.abs(logits[index] - value)).toBeLessThan(1e-4));
      expect(maskedArgmax(logits, sample.mask.map(Boolean))).toBe(sample.action);
    }
  });

  it("serialises concurrent decisions and rejects malformed observations", async () => {
    const [a, b] = await Promise.all(fixture.samples.slice(0, 2).map(s => network.logits(Float32Array.from(s.observation))));
    expect(maskedArgmax(a, fixture.samples[0].mask.map(Boolean))).toBe(fixture.samples[0].action);
    expect(maskedArgmax(b, fixture.samples[1].mask.map(Boolean))).toBe(fixture.samples[1].action);
    await expect(network.logits(new Float32Array(observationLength - 1))).rejects.toThrow(/length/);
  });
});
