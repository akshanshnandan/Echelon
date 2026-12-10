import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import { archetypes } from "../../gameplay/battlefield-generator";
import type { BattlefieldSetup } from "../types";
import { bandAlpha, dressingMargin, meadowZoneColour, planFieldDressing } from "./fieldDressing";
import { groundMaterial, swell } from "./groundMaterial";
import { mulberry } from "./noise";
import { ground, planTerrain } from "./plan";

const setup = (over: Partial<BattlefieldSetup> = {}): BattlefieldSetup => ({ size: 25, map: "crossroads", blue: [], red: [], ...over });
const all: BattlefieldSetup[] = [setup(), setup({ map: "orchard", size: 8 }), setup({ size: 4 }),
  ...archetypes.map((archetype, i) => setup({ size: ([4, 8, 15, 25] as const)[i % 4], generated: { seed: 5 + i * 7, archetype } }))];

vi.setConfig({ testTimeout: 60_000 });

describe("field interior dressing (visual only)", () => {
  it("plans mown swathes, soil patches and drifts inside the field, on open ground, deterministically", () => {
    for (const s of all) {
      const plan = planTerrain(s);
      const d = planFieldDressing(plan, mulberry(plan.seed ^ 0x5eed5));
      expect(planFieldDressing(plan, mulberry(plan.seed ^ 0x5eed5))).toEqual(d);
      expect(d.drifts.length).toBeGreaterThanOrEqual(6);
      expect(d.soil.length).toBeGreaterThan(plan.width * plan.height / 650 * .5);
      for (const w of d.swathes) {
        expect(w.x).toBeGreaterThanOrEqual(dressingMargin - 1e-9);
        expect(w.y).toBeGreaterThanOrEqual(dressingMargin - 1e-9);
        expect(w.x + w.w).toBeLessThanOrEqual(plan.width - dressingMargin + 1e-9);
        expect(w.y + w.h).toBeLessThanOrEqual(plan.height - dressingMargin + 1e-9);
        expect(w.band).toBeGreaterThan(2); expect(w.band).toBeLessThan(4);
        const probes = [[.5, .5], [.2, .2], [.8, .2], [.2, .8], [.8, .8]].map(([u, v]) => ground(plan, { x: w.x + w.w * u, y: w.y + w.h * v }));
        expect(probes.filter(g => g === "open").length).toBeGreaterThanOrEqual(4);
      }
      for (const p of d.soil) {
        expect(ground(plan, p)).toBe("open");
        expect(Math.min(p.x, p.y, plan.width - p.x, plan.height - p.y)).toBeGreaterThan(dressingMargin);
        expect(p.blobs.length).toBeGreaterThanOrEqual(4);
      }
    }
    // A full-size field always gets several swathes to break up its interior.
    const big = planTerrain(setup());
    expect(planFieldDressing(big, mulberry(big.seed ^ 0x5eed5)).swathes.length).toBeGreaterThanOrEqual(2);
  });

  it("spreads large meadow hue zones of contrasting tones across the whole field, faintly", () => {
    for (const s of all) {
      const plan = planTerrain(s);
      const { meadows } = planFieldDressing(plan, mulberry(plan.seed ^ 0x5eed5));
      expect(meadows.length).toBeGreaterThanOrEqual(4);
      // Both the dry and the cool tone appear, so the interior is never a single green.
      expect(new Set(meadows.map(m => m.tone)).size).toBeGreaterThanOrEqual(2);
      expect(meadows.some(m => m.tone === "dry") && meadows.some(m => m.tone === "cool")).toBe(true);
      for (const m of meadows) {
        expect(m.x).toBeGreaterThan(0); expect(m.x).toBeLessThan(plan.width);
        expect(m.y).toBeGreaterThan(0); expect(m.y).toBeLessThan(plan.height);
        expect(m.r).toBeGreaterThanOrEqual(22);
      }
      // Every quarter of the field holds a zone centre, so the variation covers the interior.
      for (const [qx, qy] of [[0, 0], [1, 0], [0, 1], [1, 1]])
        expect(meadows.some(m => Math.floor(m.x / plan.width * 2) === qx && Math.floor(m.y / plan.height * 2) === qy)).toBe(true);
    }
    // Washes stay faint so units, selection and order markers remain readable.
    for (const colour of Object.values(meadowZoneColour)) expect(Number(colour.match(/,([\d.]+)\)$/)![1])).toBeLessThanOrEqual(.22);
  });

  it("alternates light and dark bands that fade out at the swathe sides", () => {
    const n = 9, a = Array.from({ length: n }, (_, k) => bandAlpha(k, n));
    expect(Math.max(...a)).toBeLessThanOrEqual(.13);
    expect(a[0]).toBeLessThan(a[4]);
    expect(a[n - 1]).toBeLessThan(a[4]);
    expect(a.every(v => v > 0)).toBe(true);
  });

  it("shades swells through the normal only: vertex positions keep the authoritative heights", () => {
    const map = new THREE.Texture();
    const material = groundMaterial(map);
    const shader = { uniforms: {} as Record<string, unknown>, vertexShader: THREE.ShaderLib.standard.vertexShader,
      fragmentShader: THREE.ShaderLib.standard.fragmentShader } as unknown as THREE.WebGLProgramParametersWithUniforms;
    const vertexBefore = shader.vertexShader;
    material.onBeforeCompile(shader, undefined as unknown as THREE.WebGLRenderer);
    expect(shader.fragmentShader).toContain("Visual-only swells");
    expect(shader.fragmentShader).toContain(`/ ${swell.scale.toFixed(1)}`);
    // The only vertex change is the field-coordinate varying; `transformed` is untouched.
    const added = shader.vertexShader.replace(vertexBefore.replace("#include <begin_vertex>", "#include <begin_vertex>\n  vField = position.xz;"), "");
    expect(added).toBe("varying vec2 vField;\n");
    material.dispose();
  });
});
