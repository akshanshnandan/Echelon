/**
 * Policy network contract for live inference. The ONNX graph maps one `field-v5-candidates-v1`
 * observation (float32[1, 580]) to 121 logits; legality masking stays outside the graph, matching
 * MaskablePPO.predict(deterministic=True): argmax(where(mask, logits, -inf)).
 */
import { actionLength, observationLength } from "./observation";

export type PolicyNetwork = {
  /** Resolves the 121 candidate logits for one observation. */
  logits(observation: Float32Array): Promise<Float32Array>;
  dispose?(): Promise<void> | void;
};

export function maskedArgmax(logits: ArrayLike<number>, mask: readonly boolean[]) {
  if (logits.length !== actionLength || mask.length !== actionLength || !mask[0])
    throw Error("Invalid candidate logits or legal-action mask");
  let best = 0;
  for (let i = 1; i < actionLength; i++) {
    if (!Number.isFinite(logits[i])) throw Error("Non-finite policy logits");
    // Strict comparison keeps the first maximum, as numpy.argmax does.
    if (mask[i] && logits[i] > logits[best]) best = i;
  }
  if (!Number.isFinite(logits[0])) throw Error("Non-finite policy logits");
  return best;
}

type OrtModule = typeof import("onnxruntime-web/wasm");

export type OnnxOptions = {
  /** Loader for the onnxruntime-web module; the default is a lazy dynamic import. */
  runtime?: () => Promise<OrtModule>;
  /** Overrides for the wasm binary location (browser asset URL or Node file path). */
  wasmPaths?: string | { wasm?: string; mjs?: string };
};

/** Creates an onnxruntime-web (wasm, single thread) network from model bytes. Loaded on demand only. */
export async function createOnnxNetwork(model: Uint8Array, options: OnnxOptions = {}): Promise<PolicyNetwork> {
  const ort = await (options.runtime ?? (() => import("onnxruntime-web/wasm")))();
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.proxy = false;
  if (options.wasmPaths) ort.env.wasm.wasmPaths = options.wasmPaths as never;
  const session = await ort.InferenceSession.create(model, { executionProviders: ["wasm"], graphOptimizationLevel: "all" });
  if (!session.inputNames.includes("observation") || !session.outputNames.includes("logits"))
    throw Error("Model does not expose the observation -> logits contract");
  let queue: Promise<unknown> = Promise.resolve();
  return {
    logits(observation) {
      if (observation.length !== observationLength) return Promise.reject(Error("Observation length mismatch"));
      // onnxruntime sessions are not re-entrant; serialise calls.
      const run = queue.then(async () => {
        const output = await session.run({ observation: new ort.Tensor("float32", observation, [1, observationLength]) });
        const data = output.logits.data;
        if (!(data instanceof Float32Array) || data.length !== actionLength) throw Error("Unexpected logits tensor");
        return data;
      });
      queue = run.catch(() => undefined);
      return run;
    },
    dispose: () => session.release(),
  };
}
