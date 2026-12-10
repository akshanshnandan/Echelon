// @vitest-environment node
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { canonicalJson, sha256 } from "./digest";
import { hash32, mulberry32, shuffled } from "./rng";

describe("campaign digest and randomness", () => {
  it("matches Node's SHA-256 on known and multi-block inputs", () => {
    expect(sha256("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    expect(sha256("")).toBe("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
    for (const text of ["x".repeat(55), "x".repeat(56), "x".repeat(64), "Valdheim — Kesharn ✦".repeat(40)])
      expect(sha256(text)).toBe(createHash("sha256").update(text).digest("hex"));
  });

  it("canonical JSON ignores key order and rejects non-JSON values", () => {
    expect(canonicalJson({ b: 1, a: { d: [2, { y: 1, x: 0 }], c: null } })).toBe('{"a":{"c":null,"d":[2,{"x":0,"y":1}]},"b":1}');
    expect(canonicalJson({ a: 1, b: 2 })).toBe(canonicalJson({ b: 2, a: 1 }));
    expect(() => canonicalJson({ a: undefined })).toThrow(/Undefined/);
    expect(() => canonicalJson({ a: Number.NaN })).toThrow(/Non-finite/);
  });

  it("seeded streams and shuffles are reproducible", () => {
    const a = mulberry32(hash32("seed")), b = mulberry32(hash32("seed"));
    expect(Array.from({ length: 5 }, a)).toEqual(Array.from({ length: 5 }, b));
    const items = ["a", "b", "c", "d", "e", "f"];
    expect(shuffled(items, mulberry32(7))).toEqual(shuffled(items, mulberry32(7)));
    expect([...shuffled(items, mulberry32(7))].sort()).toEqual(items);
  });
});
