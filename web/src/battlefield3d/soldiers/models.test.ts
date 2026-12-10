import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { buildModel, horseHipY, horseKneeY, PART, RIDER, TINT } from "./models";
import { lookFor, reddish } from "./palette";
import { figureScale, gunScale, gunWheelRadius, modelIds } from "./presentation";
import { MELEE_VARIANTS, createSoldierMaterials, meleeVariant, soldierHeader } from "./materials";

const validParts = new Set<number>([...Object.values(PART), ...[1, 2, 3, 4, 5, 6, 7, 8].map(p => p + RIDER)]);

describe("procedural models", () => {
  for (const model of modelIds) for (const hi of [true, false]) {
    it(`builds ${model} (${hi ? "hi" : "lo"})`, () => {
      const g = buildModel(model, "blue", "france", hi);
      const pos = g.getAttribute("position"), part = g.getAttribute("aPart");
      expect(pos.count).toBeGreaterThan(50);
      expect(g.getAttribute("normal").count).toBe(pos.count);
      expect(g.getAttribute("color").count).toBe(pos.count);
      expect(part.itemSize).toBe(4);
      expect(g.getIndex()!.count % 3).toBe(0);
      g.computeBoundingBox();
      const box = g.boundingBox!;
      expect(box.min.y).toBeGreaterThan(-0.05);
      const height = box.max.y - box.min.y;
      if (model === "gun") expect(height).toBeLessThan(1.4);
      else expect(height).toBeGreaterThan(1.7);
      for (let i = 0; i < part.count; i++) expect(validParts.has(part.getW(i) % TINT)).toBe(true);
      g.dispose();
    });
  }

  it("keeps low detail cheaper than high detail", () => {
    for (const model of ["line", "heavy", "gun"] as const) {
      const hi = buildModel(model, "red", "britain", true), lo = buildModel(model, "red", "britain", false);
      expect(lo.getAttribute("position").count).toBeLessThan(hi.getAttribute("position").count);
    }
  });

  it("puts riders on horses and keeps standards tall", () => {
    const g = buildModel("lightStandard", "red", "prussia", true);
    const part = g.getAttribute("aPart");
    let horse = 0, rider = 0, flag = 0;
    for (let i = 0; i < part.count; i++) {
      const p = part.getW(i) % TINT;
      if (p >= PART.horse && p <= PART.tail) horse++;
      if (p > RIDER) rider++;
      if (p === PART.flag + RIDER) flag++;
    }
    expect(horse).toBeGreaterThan(0); expect(rider).toBeGreaterThan(0); expect(flag).toBeGreaterThan(0);
  });

  it("gives every horse leg a knee: a lower segment pivoting at the knee, below it and above the hoof", () => {
    for (const hi of [true, false]) {
      const g = buildModel("lightStandard", "red", "prussia", hi);
      const pos = g.getAttribute("position"), part = g.getAttribute("aPart");
      const shins = [PART.shinFL, PART.shinFR, PART.shinHL, PART.shinHR];
      for (const [k, leg] of [PART.legFL, PART.legFR, PART.legHL, PART.legHR].entries()) {
        let upperMin = Infinity, lowerMax = -Infinity, lowerMin = Infinity, n = 0;
        for (let i = 0; i < part.count; i++) {
          const p = part.getW(i) % TINT;
          if (p === leg) upperMin = Math.min(upperMin, pos.getY(i));
          if (p === shins[k]) {
            n++; lowerMax = Math.max(lowerMax, pos.getY(i)); lowerMin = Math.min(lowerMin, pos.getY(i));
            expect(part.getY(i)).toBeCloseTo(horseKneeY);
          }
        }
        expect(n).toBeGreaterThan(0);
        expect(upperMin).toBeGreaterThan(horseKneeY - 0.05);
        expect(lowerMax).toBeLessThan(horseKneeY + 0.1);
        expect(lowerMin).toBeLessThan(0.01);
      }
    }
    expect(soldierHeader).toContain(`vec3(piv.x, ${horseHipY.toFixed(4)}, piv.z)`);
  });

  it("gives guns spoked wheels that roll about their axle and meet the ground (gunWheelRadius)", () => {
    for (const hi of [true, false]) {
      const g = buildModel("gun", "blue", "france", hi);
      const pos = g.getAttribute("position"), part = g.getAttribute("aPart");
      let n = 0, rim = 0, low = Infinity;
      for (let i = 0; i < part.count; i++) {
        if (part.getW(i) % TINT !== PART.wheel) continue;
        n++;
        // Every wheel vertex pivots on the axle, so the shader turns the wheel about its own hub.
        expect(part.getX(i)).toBeCloseTo(0); expect(part.getY(i)).toBeCloseTo(gunWheelRadius); expect(part.getZ(i)).toBeCloseTo(0);
        rim = Math.max(rim, Math.hypot(pos.getX(i), pos.getY(i) - gunWheelRadius));
        low = Math.min(low, pos.getY(i));
      }
      expect(n).toBeGreaterThan(100);
      // The tyre's outer edge is the rolling radius the presentation uses for the stride.
      expect(Math.abs(rim - gunWheelRadius)).toBeLessThan(0.03);
      expect(Math.abs(low)).toBeLessThan(0.03);
      g.dispose();
    }
  });

  it("sizes gun wheels to a man and keeps them visibly spoked in the far model", () => {
    // A field gun's wheel stood about 0.8 of a man's height; drawn smaller it reads as a log at range.
    for (const kind of ["field", "siege"] as const)
      expect(2 * gunWheelRadius * gunScale(kind) / (1.75 * figureScale)).toBeGreaterThan(0.7);
    const width: Record<string, number> = {};
    for (const hi of [true, false]) {
      const g = buildModel("gun", "blue", "britain", hi);
      const pos = g.getAttribute("position"), part = g.getAttribute("aPart"), col = g.getAttribute("color");
      const colours = new Map<string, { n: number; lo: number; hi: number }>();
      const keyOf = (i: number) => [col.getX(i), col.getY(i), col.getZ(i)].map(v => v.toFixed(3)).join(",");
      for (let i = 0; i < part.count; i++) {
        if (part.getW(i) % TINT !== PART.wheel) continue;
        const key = keyOf(i);
        const r = Math.hypot(pos.getX(i), pos.getY(i) - gunWheelRadius);
        const c = colours.get(key) ?? { n: 0, lo: Infinity, hi: -Infinity };
        colours.set(key, { n: c.n + 1, lo: Math.min(c.lo, r), hi: Math.max(c.hi, r) });
      }
      // Felloe wood, iron tyre/hub and lighter spoke wood: the spokes contrast with the rim.
      expect(colours.size).toBeGreaterThanOrEqual(3);
      // One colour runs from the hub out to just inside the rim without reaching the tyre: the
      // spokes, in their own lighter wood.
      const spokes = [...colours.entries()].filter(([, c]) => c.lo < 0.15 && c.hi > gunWheelRadius - 0.2 && c.hi < gunWheelRadius - 0.04);
      expect(spokes.length).toBe(1);
      // Width of the 12 o'clock spoke: its vertices are the only spoke ones high above the hub
      // near x = 0 (the neighbouring spokes lean 30-45 degrees away).
      let w = 0;
      for (let i = 0; i < part.count; i++) {
        if (part.getW(i) % TINT !== PART.wheel || keyOf(i) !== spokes[0][0]) continue;
        if (pos.getY(i) - gunWheelRadius > 0.3 && Math.abs(pos.getX(i)) < 0.1) w = Math.max(w, Math.abs(pos.getX(i)) * 2);
      }
      width[hi ? "hi" : "lo"] = w;
      g.dispose();
    }
    // The far model (drawn at the default zoom) has much thicker spokes than the near one.
    expect(width.lo).toBeGreaterThan(width.hi);
    expect(width.lo).toBeGreaterThanOrEqual(0.08);
  });

  it("subdivides flag cloth and devices so they bend together with the wave", () => {
    // The shader displaces flag vertices by a function of x; a long straight triangle would cut
    // through the curved cloth and the device would break up into fragments.
    for (const faction of ["france", "britain", "prussia"] as const) for (const model of ["standard", "heavyStandard"] as const) {
      const g = buildModel(model, "blue", faction, true);
      const pos = g.getAttribute("position"), part = g.getAttribute("aPart"), index = g.getIndex()!;
      const isFlag = (v: number) => part.getW(v) % TINT % RIDER === PART.flag;
      let triangles = 0;
      for (let t = 0; t < index.count; t += 3) {
        const a = index.getX(t), b = index.getX(t + 1), c = index.getX(t + 2);
        if (!isFlag(a) || !isFlag(b) || !isFlag(c)) continue;
        triangles++;
        const xs = [pos.getX(a), pos.getX(b), pos.getX(c)];
        expect(Math.max(...xs) - Math.min(...xs)).toBeLessThan(0.2);
      }
      expect(triangles).toBeGreaterThan(20);
      g.dispose();
    }
  });
});

describe("uniform readability", () => {
  it("never puts red facings or plumes on blue figures", () => {
    for (const faction of ["france", "britain", "prussia", "neutral"] as const) {
      const look = lookFor("blue", faction);
      expect(reddish(look.facing)).toBe(false);
      expect(reddish(look.plume)).toBe(false);
      expect(reddish(look.coat)).toBe(false);
      expect(reddish(lookFor("red", faction).coat)).toBe(true);
    }
  });
});

describe("soldier materials", () => {
  it("patches colour and depth shaders with the pose system", () => {
    const m = createSoldierMaterials();
    const shader = { uniforms: {} as Record<string, unknown>, vertexShader: THREE.ShaderLib.lambert.vertexShader,
      fragmentShader: "" } as unknown as THREE.WebGLProgramParametersWithUniforms;
    m.color.onBeforeCompile(shader, undefined as unknown as THREE.WebGLRenderer);
    expect(shader.vertexShader).toContain("soldierPose();");
    expect(shader.vertexShader).toContain("vec3 transformed = pPos;");
    expect(shader.vertexShader).toContain("soldierTint()");
    const depth = { uniforms: {} as Record<string, unknown>, vertexShader: THREE.ShaderLib.depth.vertexShader,
      fragmentShader: "" } as unknown as THREE.WebGLProgramParametersWithUniforms;
    m.depth.onBeforeCompile(depth, undefined as unknown as THREE.WebGLRenderer);
    expect(depth.vertexShader).toContain("vec3 transformed = pPos;");
    expect(soldierHeader).not.toContain("${");
    m.dispose();
  });

  it("splits a melee into thrust, parry and butt-stroke men by seed (crews always thrust)", () => {
    const counts = { thrust: 0, parry: 0, butt: 0 };
    for (let i = 0; i < 1000; i++) counts[meleeVariant((i + 0.5) / 1000)]++;
    expect(counts.thrust).toBeGreaterThan(300);
    expect(counts.parry).toBeGreaterThan(150);
    expect(counts.butt).toBeGreaterThan(150);
    for (let i = 0; i < 50; i++) expect(meleeVariant(i / 50, true)).toBe("thrust");
    // The shader makes the same choice from the same constants.
    expect(soldierHeader).toContain("fract(seed * 3.7)");
    expect(soldierHeader).toContain(`v < ${MELEE_VARIANTS.thrust.toFixed(4)}`);
    expect(soldierHeader).toContain(`v < ${MELEE_VARIANTS.parry.toFixed(4)}`);
  });
});
