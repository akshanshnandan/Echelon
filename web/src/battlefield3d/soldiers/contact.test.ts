import { describe, expect, it } from "vitest";
import { ContactShadows, contactSize, contactTexture } from "./contact";

describe("contact shadows", () => {
  it("sizes footprints by model: guns > horses > men, longer than wide", () => {
    const [gl, gw] = contactSize("gun"), [hl, hw] = contactSize("light"), [ml, mw] = contactSize("line");
    expect(gl * gw).toBeGreaterThan(hl * hw);
    expect(hl * hw).toBeGreaterThan(ml * mw);
    expect(hl).toBeGreaterThan(hw);
    expect(contactSize("heavyStandard")).toEqual(contactSize("heavy"));
  });

  it("fades from an opaque centre to a transparent rim", () => {
    const size = 16, data = contactTexture(size).image.data as Uint8Array;
    const alpha = (i: number, j: number) => data[(j * size + i) * 4 + 3];
    expect(alpha(8, 8)).toBeGreaterThan(200);
    expect(alpha(0, 0)).toBe(0);
    expect(alpha(8, 8)).toBeGreaterThan(alpha(12, 8));
    expect(alpha(12, 8)).toBeGreaterThan(alpha(15, 8));
  });

  it("packs oriented ellipses, respects the cap and hides when empty", () => {
    const shadows = new ContactShadows(2, .5);
    shadows.begin();
    expect(shadows.end()).toBe(0);
    expect(shadows.mesh.visible).toBe(false);
    shadows.begin();
    shadows.add("gun", 10, 2, 20, Math.PI / 2, .3);
    shadows.add("line", 0, 0, 0, 0, .3);
    shadows.add("line", 5, 0, 5, 0, .3);
    expect(shadows.end()).toBe(1);
    expect(shadows.mesh.count).toBe(2);
    const m = shadows.mesh.instanceMatrix.array as Float32Array;
    // Facing +Z (field +y): the length axis maps onto Z.
    expect(m[0]).toBeCloseTo(0);
    expect(m[2]).toBeCloseTo(3.4 * .3);
    expect(m[12]).toBe(10);
    expect(m[13]).toBeGreaterThan(2);
    expect(m[14]).toBe(20);
    shadows.dispose();
  });
});
