import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { OVERVIEW_GENERALS, ResearchLab, tabClass } from "./ResearchLab";
import { ARENA_GENERAL_ART, LEARNED_GENERAL_ART } from "./LiveArena";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("AI Overview dossier", () => {
  it("introduces every Arena general and the trained policy without fetching data", () => {
    const fetch = vi.fn(() => new Promise<Response>(() => undefined));
    vi.stubGlobal("fetch", fetch);
    render(<ResearchLab initialView="overview" />);
    const dossier = screen.getByRole("region", { name: "AI Overview" });
    for (const name of ["Balanced", "Aggressive", "Defensive", "Maneuver", "Candidate PPO"])
      expect(within(dossier).getByRole("heading", { name })).toBeTruthy();
    expect(OVERVIEW_GENERALS.filter((general) => "trained" in general && general.trained)).toHaveLength(1);
    // Every general is introduced with an original portrait on the shared wood panel.
    const portraits = [...dossier.querySelectorAll<HTMLImageElement>(".dossier-general__portrait img")].map((img) => img.getAttribute("src"));
    expect(portraits).toHaveLength(5);
    for (const src of portraits) expect(src).toMatch(/^\/imperial\/portraits\/portrait-[a-z]+\.webp$/);
    expect(dossier.querySelector(".imp-panel--wood .dossier-commanders")).not.toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("reports the verified figures with their honesty caveats", () => {
    render(<ResearchLab initialView="overview" />);
    const dossier = screen.getByRole("region", { name: "AI Overview" });
    // #180: battle counts always carry the distinct-game count (two seeds replay identically on Crossroads).
    const record = [...dossier.querySelectorAll(".dossier-record dd")].map((dd) => dd.textContent);
    expect(record).toEqual(["0 of 64 (56 distinct)", "70 of 72 (62 of 64 distinct)", "61 of 72 (53 of 64 distinct)"]);
    expect(dossier.textContent).toContain("70 of 72 held-out 4v4 battles (62 of 64 distinct games)");
    expect(dossier.textContent).toContain("61 of 72 (53 of 64 distinct)");
    expect(dossier.textContent).not.toMatch(/\d+\s*\/\s*\d+/);
    expect(dossier.textContent).toContain("extra training time alone does not explain the improvement");
    expect(dossier.textContent).toContain("verified replay, not live inference");
    expect(dossier.textContent).toContain("separate Command v4 simulator study");
  });

  it("switches between the overview and the research views", () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(() => undefined)));
    render(<ResearchLab initialView="overview" />);
    const tabs = screen.getByRole("navigation", { name: "AI Laboratory views" });
    expect(within(tabs).getByRole("button", { name: "AI Overview" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Open Research Lab" }));
    expect(within(tabs).getByRole("button", { name: "Research Lab" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.queryByRole("region", { name: "AI Overview" })).toBeNull();
    expect(screen.getByRole("status").textContent).toContain("Loading verified research artifacts");
    fireEvent.click(within(tabs).getByRole("button", { name: "AI Overview" }));
    expect(screen.getByRole("region", { name: "AI Overview" })).toBeTruthy();
  });
});

describe("research view tabs", () => {
  it("are design-system parchment buttons: muted when unselected, pressed when selected", () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(() => undefined)));
    render(<ResearchLab initialView="overview" />);
    const tabs = within(screen.getByRole("navigation", { name: "AI Laboratory views" })).getAllByRole("button");
    expect(tabs).toHaveLength(5);
    for (const tab of tabs) {
      expect(tab.classList.contains("parchment-button")).toBe(true);
      expect(tab.classList.contains("parchment-button-small")).toBe(true);
      const selected = tab.textContent === "AI Overview";
      expect(tab.getAttribute("aria-pressed")).toBe(String(selected));
      expect(tab.classList.contains("parchment-button-secondary")).toBe(!selected);
    }
    expect(tabClass(true)).not.toContain("secondary");
  });
});

describe("AI Arena", () => {
  const config = { arena_agents: ["balanced", "aggressive", "defensive", "ppo_b_seed1"] };
  const respond = () => vi.fn(() => Promise.resolve(new Response(JSON.stringify(config), { status: 200 })));

  it("gives the arena one heading and no laboratory tabs; the research views keep theirs", async () => {
    vi.stubGlobal("fetch", respond());
    const { unmount } = render(<ResearchLab initialView="arena" />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("AI Arena");
    expect(screen.queryByRole("navigation", { name: "AI Laboratory views" })).toBeNull();
    expect(screen.queryByRole("heading", { level: 2, name: "Live AI Arena" })).toBeNull();
    expect(screen.queryByRole("link", { name: /Methods and data/ })).toBeNull();
    fireEvent.click(await screen.findByRole("button", { name: "Recorded battles" }));
    expect(screen.getByRole("button", { name: "Live competition" })).toBeTruthy();
    unmount();
    render(<ResearchLab initialView="overview" />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Can AI learn to command an army?");
    expect(screen.getByRole("navigation", { name: "AI Laboratory views" })).toBeTruthy();
    expect(screen.getByRole("link", { name: /Methods and data/ })).toBeTruthy();
  });

  it("shows each chosen general as a portrait card with its doctrine", async () => {
    vi.stubGlobal("fetch", respond());
    render(<ResearchLab initialView="arena" />);
    const blue = await screen.findByRole("combobox", { name: "Blue Arena general" });
    await within(blue).findByRole("option", { name: "Defensive · programmed" });
    const card = (select: HTMLElement) => select.closest("article")!;
    expect(within(card(blue)).getByRole("heading", { name: "Balanced" })).toBeTruthy();
    expect(card(blue).textContent).toContain(ARENA_GENERAL_ART.balanced.doctrine);
    expect(card(blue).textContent).toContain(ARENA_GENERAL_ART.balanced.strength);
    expect(card(blue).textContent).toContain(ARENA_GENERAL_ART.balanced.weakness);
    expect(screen.getByText(/No battles fought yet/)).toBeTruthy();
    const red = screen.getByRole("combobox", { name: "Red Arena general" });
    expect(within(card(red)).getByRole("heading", { name: "Aggressive" })).toBeTruthy();
    fireEvent.change(blue, { target: { value: "defensive" } });
    expect(within(card(blue)).getByRole("heading", { name: "Defensive" })).toBeTruthy();
    expect(card(blue).querySelector("img")?.getAttribute("src")).toBe("/imperial/portraits/portrait-grenadier.webp");
    fireEvent.change(red, { target: { value: "ppo_b_seed1" } });
    expect(card(red).textContent).toContain("learned general");
    expect(card(red).textContent).toContain(LEARNED_GENERAL_ART.doctrine);
    expect(screen.getByRole("button", { name: "Start live battle" })).toBeTruthy();
  });
});