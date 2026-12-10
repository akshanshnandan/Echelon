// Homepage hero art variants. The painting is decorative concept art, never gameplay.
// Swap DEFAULT_HERO to change the production homepage; `?hero=<id>` previews another variant.

export type HeroId = "owner" | "wagram";

export interface HeroArt {
  id: HeroId;
  src1920: string;
  src1280: string;
  portrait: string;
  /** The painting already contains a banner drape on the left, so the SVG drape is hidden. */
  bakedDrape: boolean;
  /** The painting already contains a foreground command table, so the SVG table is hidden. */
  bakedTable: boolean;
  /**
   * Optional cut-out of the painted command table, drawn above the drape and the legibility veil at the
   * painting's own scale and offset (x/y/width in px of the 1920x1080 painting), so the props stay lit.
   */
  tableCut?: { src: string; x: number; y: number; width: number };
  /** Honest credit shown in the About dialog. */
  credit: string;
}

const base = "/imperial/hero";

export const heroArt: Record<HeroId, HeroArt> = {
  owner: {
    id: "owner",
    src1920: `${base}/owner-1920.webp`, src1280: `${base}/owner-1280.webp`, portrait: `${base}/owner-portrait.webp`,
    // The painted drape survives only as deep shadow after the menu area was cleared, so the SVG drape frames the menu.
    bakedDrape: false, bakedTable: true,
    tableCut: { src: "/imperial/scenery/owner-table.webp", x: 0, y: 800, width: 1160 },
    credit: "The homepage scene is Echelon concept art supplied by the project owner. It illustrates the setting; it is not gameplay.",
  },
  wagram: {
    id: "wagram",
    src1920: "/imperial/hero-wagram-1920.webp", src1280: "/imperial/hero-wagram-1280.webp", portrait: "/imperial/hero-wagram-portrait.webp",
    bakedDrape: false, bakedTable: false,
    credit: "The homepage painting is Horace Vernet's Napoleon at Wagram (1836, public domain), used as concept art, not gameplay.",
  },
};

export const DEFAULT_HERO: HeroId = "owner";

export function currentHero(search = typeof location === "undefined" ? "" : location.search): HeroArt {
  const requested = new URLSearchParams(search).get("hero");
  return requested && Object.prototype.hasOwnProperty.call(heroArt, requested) ? heroArt[requested as HeroId] : heroArt[DEFAULT_HERO];
}
