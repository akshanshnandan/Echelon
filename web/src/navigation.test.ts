import { describe, expect, it } from "vitest";
import { locationFromSearch, sameLocation, searchFor } from "./navigation";

describe("site navigation URLs", () => {
  it("round-trips every screen through the query string", () => {
    for (const view of ["home", "play", "replay", "lab", "campaign", "settings"] as const) {
      for (const tab of ["arena", "experiments", "overview"] as const) {
        const parsed = locationFromSearch(searchFor(view, tab));
        expect(parsed.view).toBe(view);
        if (view === "lab") expect(parsed.tab).toBe(tab);
      }
    }
  });

  it("keeps legacy entry links working", () => {
    expect(locationFromSearch("?challenge=abc").view).toBe("play");
    expect(locationFromSearch("?view=legacy").view).toBe("play");
    expect(locationFromSearch("?view=lab&tab=overview")).toEqual({ view: "lab", tab: "overview" });
    expect(locationFromSearch("?view=lab&tab=bogus")).toEqual({ view: "lab", tab: "arena" });
    expect(locationFromSearch("?result=xyz").view).toBe("home");
    expect(locationFromSearch("?view=privacy").view).toBe("home");
    expect(locationFromSearch("?view=replay").view).toBe("replay");
    expect(locationFromSearch("").view).toBe("home");
    expect(locationFromSearch("?view=campaign").view).toBe("campaign");
    expect(locationFromSearch("?view=settings").view).toBe("settings");
    expect(searchFor("settings", "arena")).toBe("?view=settings");
  });

  it("does not push a new entry when the URL already matches", () => {
    expect(sameLocation("?challenge=abc", "play", "arena")).toBe(true);
    expect(sameLocation("?result=xyz", "home", "arena")).toBe(true);
    expect(sameLocation("?view=lab&tab=arena", "lab", "overview")).toBe(false);
    expect(sameLocation("", "replay", "arena")).toBe(false);
  });
});
