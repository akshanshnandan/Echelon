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
});
