import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DEFAULT_HERO, currentHero, heroArt } from "./heroArt";

describe("homepage hero art", () => {
  it("defaults to the owner concept art and previews the alternate with ?hero=", () => {
    expect(DEFAULT_HERO).toBe("owner");
    expect(currentHero("").id).toBe("owner");
    expect(currentHero("?hero=wagram").id).toBe("wagram");
  });

  it("ignores unknown and inherited keys instead of breaking the page", () => {
    expect(currentHero("?hero=nope").id).toBe(DEFAULT_HERO);
    expect(currentHero("?hero=toString").id).toBe(DEFAULT_HERO);
  });

  it("labels every variant honestly as concept art, not gameplay, with web-sized sources", () => {
    for (const art of Object.values(heroArt)) {
      expect(art.credit).toMatch(/concept art/i);
      expect(art.credit).toMatch(/not gameplay/i);
      for (const src of [art.src1920, art.src1280, art.portrait]) expect(src).toMatch(/^\/imperial\/.+\.webp$/);
    }
  });

  it("keeps decorative cut-outs inside the 1920x1080 painting and shipped as files", () => {
    for (const art of Object.values(heroArt)) {
      if (!art.tableCut) continue;
      const { src, x, y, width } = art.tableCut;
      expect(art.bakedTable).toBe(true);
      expect(src).toMatch(/^\/imperial\/scenery\/.+\.webp$/);
      expect(existsSync(join(__dirname, "../../public", src))).toBe(true);
      expect(x).toBeGreaterThanOrEqual(0); expect(y).toBeGreaterThanOrEqual(0);
      expect(x + width).toBeLessThanOrEqual(1920); expect(y).toBeLessThan(1080);
    }
    expect(existsSync(join(__dirname, "../../public/imperial/scenery/drape.webp"))).toBe(true);
  });
});
