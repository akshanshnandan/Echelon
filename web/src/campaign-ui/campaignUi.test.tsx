import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { analyticBridge, fiveCrowns, newSession, playTurn, scriptedOrderSet, stateDigest, world, type Order } from "../campaign";
import { CampaignDevPage } from "./CampaignDevPage";
import { routePath, strengthPips } from "./CampaignMap";
import { campaignDevEnabled } from "./devGate";
import { nationColours } from "./geometry";
import { describeOrder, reasonText, upsertOrder } from "./labels";
import { mapArtFor } from "./mapArt";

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

describe("map drawing helpers", () => {
  it("gives every nation its own heraldic colour", () => {
    const colours = Object.values(nationColours(fiveCrowns));
    expect(new Set(colours).size).toBe(fiveCrowns.nations.length);
  });
  it("rates a standard's strength with one to three pips", () => {
    const army = newSession(42, analyticBridge).state.armies[0];
    expect(strengthPips(army)).toBe(3);
    const scaled = (k: number) => ({ ...army, regiments: army.regiments.map(r => ({ ...r, strength: Math.floor(world.fullStrength(r.kind) * k) })) });
    expect(strengthPips(scaled(0.74))).toBe(2);
    expect(strengthPips(scaled(0.4))).toBe(2);
    expect(strengthPips(scaled(0.39))).toBe(1);
  });
  it("draws routes as smooth curves that stop short of the destination", () => {
    expect(routePath([[10, 10]])).toBe("");
    expect(routePath([[10, 10], [30, 10]])).toMatch(/^M11\.6 10Q\S+ \S+ 27\.8 10$/);
    expect(routePath([[10, 10], [30, 10], [30, 30]]).match(/C/g)).toHaveLength(2);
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
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Diplomacy" }));
  });

  it("shows a province tooltip from the core on hover and on keyboard focus", () => {
    render(<CampaignDevPage seed={42} />);
    const state = newSession(42, analyticBridge).state;
    const valdheim = screen.getByLabelText(/^Valdheim, held by/);
    fireEvent.mouseEnter(valdheim, { clientX: 100, clientY: 100 });
    const tip = screen.getByRole("tooltip");
    expect(tip.textContent).toContain("Valdheim");
    expect(tip.textContent).toContain("Kingdom of Valdoria");
    expect(tip.textContent).toContain(`${world.provinceIncome(state, "valdheim")} gold a turn`);
    expect(tip.textContent).toContain("Fortress");
    fireEvent.mouseLeave(valdheim);
    expect(screen.queryByRole("tooltip")).toBeNull();
    const brennholt = screen.getByLabelText(/^Brennholt, held by/);
    fireEvent.focus(brennholt);
    expect(screen.getByRole("tooltip").textContent).toContain("Brenn Confederacy");
    fireEvent.blur(brennholt);
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("outlines the selected province and draws standards with strength pips", () => {
    const { container } = render(<CampaignDevPage seed={42} />);
    fireEvent.click(screen.getByLabelText(/^Crossmere, held by/));
    const outline = container.querySelector("[data-testid=cmp-selected-outline]");
    expect(outline?.getAttribute("d")).toBe(mapArtFor(fiveCrowns).provinces.find(p => p.id === "crossmere")!.d);
    const map = screen.getByRole("group", { name: "Campaign map" });
    const standards = within(map).getAllByRole("img", { name: /^Army \d+, \d+ regiments, strength \d+ of \d+$/ });
    expect(standards).toHaveLength(8);
    for (const standard of standards) {
      expect(standard.getAttribute("data-pips")).toBe("3");
      expect(standard.querySelectorAll(".cmp-pip")).toHaveLength(3);
      expect(standard.querySelectorAll(".cmp-pip[data-on]")).toHaveLength(3);
    }
  });

  it("draws the plotted route with an arrowhead and keeps it when a far province is clicked", () => {
    const { container } = render(<CampaignDevPage seed={42} />);
    const map = screen.getByRole("group", { name: "Campaign map" });
    fireEvent.click(within(map).getByRole("button", { name: /^Army 10,/ }));
    fireEvent.click(screen.getByLabelText(/^Valdheim, held by/));
    const route = container.querySelector("[data-testid=cmp-selected-route]")!;
    expect(route.getAttribute("marker-end")).toBe("url(#cmp-arrow)");
    expect(route.getAttribute("d")).toMatch(/^M[\d.]+ [\d.]+[QC]/);
    fireEvent.click(screen.getByLabelText(/^Coldharbor, held by/));
    expect(screen.getByText(/Route: Valdheim/)).toBeTruthy();
    expect(screen.getByText(/Coldharbor is not adjacent to Valdheim/)).toBeTruthy();
    expect(within(map).getByRole("button", { name: /^Army 10,/ }).getAttribute("aria-pressed")).toBe("true");
  });

  it("stacks the map in layers: only the interactive one is exposed, and names sit above the routes", () => {
    const { container } = render(<CampaignDevPage seed={42} />);
    const layers = [...container.querySelectorAll(".cmp-mapstack > svg")];
    expect(layers.map(l => l.getAttribute("class"))).toEqual(["cmp-map--base cmp-layer", "cmp-map--ground cmp-layer", "cmp-map cmp-layer", "cmp-map--top cmp-layer"]);
    const map = screen.getByRole("group", { name: "Campaign map" });
    expect(layers[2]).toBe(map);
    for (const layer of [layers[0], layers[1], layers[3]]) expect(layer.getAttribute("aria-hidden")).toBe("true");
    expect(new Set(layers.map(l => l.getAttribute("viewBox"))).size).toBe(1);
    // Washes follow the holder, the names live in the top layer, and routes and standards in the interactive one.
    expect(layers[1].querySelectorAll(".cmp-province__wash")).toHaveLength(25);
    expect(layers[3].querySelectorAll(".cmp-label")).toHaveLength(25);
    expect(map.querySelectorAll(".cmp-label")).toHaveLength(0);
    fireEvent.click(within(map).getByRole("button", { name: /^Army 10,/ }));
    fireEvent.click(screen.getByLabelText(/^Valdheim, held by/));
    expect(map.querySelector("[data-testid=cmp-selected-route]")).not.toBeNull();
  });
});
