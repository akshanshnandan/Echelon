import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { analyticBridge, fiveCrowns, newSession, playTurn, scriptedOrderSet, stateDigest, world, type Order } from "../campaign";
import { CampaignDevPage } from "./CampaignDevPage";
import { campaignDevEnabled } from "./devGate";
import { mapGeometry, nationColours } from "./geometry";
import { describeOrder, reasonText, upsertOrder } from "./labels";

afterEach(cleanup);

const page = () => document.querySelector("main.cmp-page") as HTMLElement;

describe("dev gate", () => {
  it("is off by default and in production builds", () => {
    expect(campaignDevEnabled("", true)).toBe(false);
    expect(campaignDevEnabled("?campaign-dev=0", true)).toBe(false);
    expect(campaignDevEnabled("?campaign-dev=1", false)).toBe(false);
    expect(campaignDevEnabled("?view=lab&campaign-dev=1", true)).toBe(true);
  });
});

describe("map geometry", () => {
  const geometry = mapGeometry(fiveCrowns);
  it("draws one closed outline per province and is deterministic", () => {
    expect(geometry.provinces).toHaveLength(fiveCrowns.provinces.length);
    for (const shape of geometry.provinces) expect(shape.d).toMatch(/^M.*Z$/);
    expect(mapGeometry(fiveCrowns)).toEqual(geometry);
  });
  it("shares border points between neighbours so the ink lines meet", () => {
    const points = (id: string) => new Set(geometry.provinces.find(p => p.id === id)!.d.slice(1, -1).split("L"));
    const a = points("ashford"), b = points("brennholt");
    expect([...a].filter(p => b.has(p)).length).toBeGreaterThanOrEqual(5);
  });
  it("marks exactly the scenario's impassable borders", () => {
    expect(geometry.barriers.map(b => b.between.join("|")).sort()).toEqual(["duskwater|gullcrest", "highcairn|kesharn", "morrow|thalardent"]);
  });
  it("gives every nation its own heraldic colour", () => {
    const colours = Object.values(nationColours(fiveCrowns));
    expect(new Set(colours).size).toBe(fiveCrowns.nations.length);
  });
});

describe("draft bookkeeping", () => {
  it("keeps one order per army and per diplomatic target", () => {
    let draft: Order[] = [];
    draft = upsertOrder(draft, { type: "move", army: 9, path: ["ashford"] });
    draft = upsertOrder(draft, { type: "declareWar", target: "brenn" });
    draft = upsertOrder(draft, { type: "disband", army: 9 });
    draft = upsertOrder(draft, { type: "proposeAlliance", target: "brenn" });
    draft = upsertOrder(draft, { type: "recruit", province: "valdheim", kind: "line" });
    draft = upsertOrder(draft, { type: "recruit", province: "valdheim", kind: "line" });
    expect(draft.map(o => o.type)).toEqual(["disband", "proposeAlliance", "recruit", "recruit"]);
  });
  it("words orders and validator reasons in plain language", () => {
    const state = newSession(1, analyticBridge).state;
    expect(describeOrder(state, { type: "move", army: 10, path: ["valdheim", "frostmere"] })).toBe("Army 10 marches to Frostmere via Valdheim");
    expect(reasonText("insufficient-funds")).toBe("The treasury cannot pay for this.");
  });
});

describe("campaign dev page", { timeout: 30_000 }, () => {
  it("renders the parchment map, ledger, orders and turn bar from the core state", () => {
    render(<CampaignDevPage seed={42} />);
    const map = screen.getByRole("group", { name: "Campaign map" });
    expect(within(map).getAllByRole("button", { name: /held by/ })).toHaveLength(25);
    // Only the player's armies are commandable tokens; foreign banners are images.
    expect(within(map).getAllByRole("button", { name: /^Army \d+/ })).toHaveLength(2);
    expect(within(map).getAllByRole("img", { name: /^Army \d+/ })).toHaveLength(8);
    expect(screen.getByLabelText("Turn bar").textContent).toContain("Turn 1");
    const ledger = screen.getByRole("region", { name: "Treasury ledger" });
    const state = newSession(42, analyticBridge).state;
    const projected = 120 + world.nationIncome(state, "valdoria") - world.nationUpkeep(state, "valdoria");
    expect(within(ledger).getByText("Projected after this turn").nextSibling?.textContent).toBe(String(projected));
    expect(screen.getByLabelText(/Valdheim, held by Kingdom of Valdoria/).getAttribute("aria-label")).toContain("city of Valdheim, fortress");
  });

  it("plots a march on the map and resolves the turn exactly as the core does", () => {
    render(<CampaignDevPage seed={42} />);
    const map = screen.getByRole("group", { name: "Campaign map" });
    fireEvent.click(within(map).getByRole("button", { name: /^Army 10,/ }));
    fireEvent.click(screen.getByLabelText(/^Valdheim, held by/));
    expect(screen.getByText(/Route: Valdheim/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Order march" }));
    const orders = screen.getByRole("region", { name: "Orders" });
    expect(within(orders).getByText("Army 10 marches to Valdheim")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "End turn" }));

    const start = newSession(42, analyticBridge);
    const ai = scriptedOrderSet(start.state);
    const expected = playTurn(start, { ...ai, valdoria: [{ type: "move", army: 10, path: ["valdheim"] }] }, analyticBridge);
    expect(page().dataset.digest).toBe(stateDigest(expected.session.state));
    expect(screen.getByLabelText("Turn bar").textContent).toContain("Turn 2");
    expect(within(orders).queryByText("Army 10 marches to Valdheim")).toBeNull();
  }, 30_000);

  it("shows the validator's rejection when the treasury cannot pay", () => {
    const session = newSession(42, analyticBridge);
    session.state.nations.find(n => n.id === "valdoria")!.treasury = 0;
    render(<CampaignDevPage initialSession={session} />);
    fireEvent.click(screen.getByRole("button", { name: "Add recruitment" }));
    const orders = screen.getByRole("region", { name: "Orders" });
    expect(within(orders).getByText(/The treasury cannot pay for this/)).toBeTruthy();
  });

  it("offers diplomacy through the dialog and queues the order", () => {
    render(<CampaignDevPage seed={42} />);
    fireEvent.click(screen.getByRole("button", { name: "Diplomacy" }));
    const dialog = screen.getByRole("dialog", { name: "Diplomacy" });
    const brenn = within(dialog).getByRole("listitem", { name: "Brenn Confederacy" });
    const peace = within(brenn).getByRole("button", { name: /Offer peace/ });
    expect((peace as HTMLButtonElement).disabled).toBe(true);
    expect(peace.getAttribute("title")).toBe("You are not at war.");
    fireEvent.click(within(brenn).getByRole("button", { name: "Declare war" }));
    expect(within(brenn).getByRole("button", { name: "Declare war" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText("Declare war on Brenn Confederacy")).toBeTruthy();
  });
});
