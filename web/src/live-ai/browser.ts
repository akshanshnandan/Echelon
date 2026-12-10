/**
 * Browser loader for registered policies. Nothing here is fetched until a learned opponent is chosen:
 * the model is an emitted asset URL, and onnxruntime-web (wasm build, single thread, no proxy worker)
 * is a dynamic import split into its own chunk. The model bytes are checked against the registry's
 * SHA-256 before a session is created, so a stale or tampered asset falls back to the scripted general.
 */
import { createOnnxNetwork, type PolicyNetwork } from "./network";
import type { PolicyEntry } from "./registry";

const models = import.meta.glob("./models/*.onnx", { query: "?url", import: "default" }) as Record<string, () => Promise<string>>;

export async function sha256Hex(bytes: Uint8Array) {
  const digest = await crypto.subtle.digest("SHA-256", bytes as BufferSource);
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

export function modelAsset(entry: PolicyEntry) {
  const name = entry.onnx.path.split("/").at(-1);
  return models[`./models/${name}`];
}

/** Fetches, verifies and opens one policy. Rejects on any mismatch; callers fall back to the scripted general. */
export async function loadBrowserPolicy(entry: PolicyEntry, fetcher: typeof fetch = fetch): Promise<PolicyNetwork> {
  const asset = modelAsset(entry);
  if (!asset) throw Error(`No bundled model for ${entry.id}`);
  // The default onnxruntime-web/wasm entry embeds its JS glue; only the wasm binary is a separate asset.
  const [url, wasm] = await Promise.all([asset(),
    import("onnxruntime-web/ort-wasm-simd-threaded.wasm?url").then(module => module.default as string)]);
  const response = await fetcher(url);
  if (!response.ok) throw Error(`Model request failed (${response.status})`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.byteLength !== entry.onnx.bytes || await sha256Hex(bytes) !== entry.onnx.sha256)
    throw Error(`Model bytes do not match the registry for ${entry.id}`);
  return createOnnxNetwork(bytes, { wasmPaths: { wasm } });
}
