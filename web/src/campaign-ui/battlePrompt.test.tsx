import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import {
  analyticBridge, foughtBattle, newSession, playTurn, previewBattle, scriptedOrderSet, stateDigest,
  type BattleEncounter, type CampaignSession, type OrderSet,
} from "../campaign";
import type { Session } from "../gameplay/session";
import { battleReport, battleSummary, finishTurn, nextBattle, playerRole, startTurn } from "./battleFlow";
import { CampaignDevPage } from "./CampaignDevPage";

// Field Command itself (canvas, WebGL, audio) cannot run in jsdom. The stand-in receives the real Session the
// page built from the core's handoff and plays it headlessly through the real engine: begin, then let the
// AI's Red army act until the result. Nothing about the outcome is faked.
const field = vi.hoisted(() => ({ sessions: [] as Session[] }));
vi.mock("./CampaignField", () => ({
  default: ({ session, onResult, onExit }: { session: Session; onResult(): void; onExit(): void }) => (
    <main aria-label="Field Command stand-in">
      <button type="button" onClick={() => {
        field.sessions.push(session);
        session.issue({ type: "begin" });
        while (session.field.frame.phase === "battle") session.update(0.1, 30);
        onResult();
      }}>Fight to the end</button>
      <button type="button" onClick={onExit}>Back to campaign</button>
    </main>
  ),
}));

afterEach(cleanup);

const page = () => document.querySelector("main.cmp-page") as HTMLElement;
// Seed 77: Valdoria declares war on the Brenn Confederacy on turn 1; on turn 2 its army 10 marches on Brennholt.
const war = (): CampaignSession => playTurn(newSession(77, analyticBridge), { valdoria: [{ type: "declareWar", target: "brenn" }] }, analyticBridge).session;
const march = [{ type: "move" as const, army: 10, path: ["brennholt"] }];
/** The order set the page builds on End turn: the scripted AI for every other court plus the player's draft. */
function pageOrders(session: CampaignSession): OrderSet {
  const ai = scriptedOrderSet(session.state);
  delete ai.valdoria;
  return { ...ai, valdoria: march };
}
function plotMarch() {
  const map = screen.getByRole("group", { name: "Campaign map" });
  fireEvent.click(within(map).getByRole("button", { name: /^Army 10,/ }));
  fireEvent.click(screen.getByLabelText(/^Brennholt, held by/));
  fireEvent.click(screen.getByRole("button", { name: "Order march" }));
}

describe("battle flow (core calls only)", () => {
  it("knows the player's side and asks only about the player's own battles", () => {
    const encounter = { attacker: { nation: "valdoria" }, defender: { nation: "brenn" } } as BattleEncounter;
    expect(playerRole(encounter, "valdoria")).toBe("attacker");
    expect(playerRole(encounter, "brenn")).toBe("defender");
    expect(playerRole(encounter, "ostmark")).toBeNull();

    const session = war();
    const turn = startTurn(pageOrders(session));
    const pending = nextBattle(session, turn, "valdoria")!;
    expect(pending.encounter.id).toMatch(/^t2-brennholt-\d+$/);
    expect(pending.role).toBe("attacker");
    // A court with no army in the battle is never asked.
    expect(nextBattle(session, turn, "ostmark")).toBeNull();
    // Choosing auto-resolve moves on; with every battle decided the turn plays exactly like playTurn.
    const auto = { ...turn, auto: [pending.encounter.id] };
    expect(nextBattle(session, auto, "valdoria")).toBeNull();
    expect(stateDigest(finishTurn(session, auto).session.state)).toBe(stateDigest(playTurn(session, turn.orders, analyticBridge).session.state));
  });

  it("summarises both sides, the Field Command map and the auto-resolve forecast from the core", () => {
    const session = war();
    const pending = nextBattle(session, startTurn(pageOrders(session)), "valdoria")!;
    const summary = battleSummary(pending, "valdoria", session);
    const preview = previewBattle(pending.encounter);
    expect(summary.province).toBe("Brennholt");
    expect(summary.size).toBe(pending.handoff.setup.size);
    expect(summary.map).toBe(pending.handoff.setup.map === "crossroads" ? "Crossroads" : "Orchard");
    expect(summary.attacker).toMatchObject({ nation: "valdoria", you: true, fielded: pending.handoff.blue.length });
    expect(summary.defender).toMatchObject({ nation: "brenn", you: false, fielded: pending.handoff.red.length });
    expect(summary.attacker.strength).toBe(pending.encounter.attacker.regiments.reduce((t, r) => t + r.strength, 0));
    expect(summary.attacker.forecast).toBe(preview.attacker.reduce((t, v) => t + v, 0));
    expect(summary.forecast.winner).toBe(preview.winner);
    expect(summary.limits.join(" ")).toMatch(/full establishment/);
    expect(summary.limits.join(" ")).toMatch(/auto-resolve only/);
    expect(summary.worn).toEqual({ attacker: 0, defender: 0 });
    // A worn fielded regiment is counted and flagged (verifier-2 #517.2: it fights at full strength by hand).
    const worn = structuredClone(pending);
    worn.encounter.attacker.regiments[pending.handoff.blue[0]].strength -= 10;
    expect(battleSummary(worn, "valdoria", session).worn).toEqual({ attacker: 1, defender: 0 });
  });
});

describe("battle prompt on the campaign page", { timeout: 120_000 }, () => {
  it("pauses the turn on a parchment dialog and auto-resolves exactly as the core does", () => {
    const session = war();
    render(<CampaignDevPage initialSession={session} />);
    plotMarch();
    const focus = vi.spyOn(HTMLElement.prototype, "focus");
    fireEvent.click(screen.getByRole("button", { name: "End turn" }));

    const dialog = screen.getByRole("dialog", { name: "Battle of Brennholt" });
    // The first action takes focus without scrolling a tall phone dialog away from its title.
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
    focus.mockRestore();
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(within(dialog).getByRole("region", { name: /^Attacker: Kingdom of Valdoria/ })).toBeTruthy();
    expect(within(dialog).getByRole("region", { name: /^Defender: Brenn Confederacy/ })).toBeTruthy();
    expect(dialog.textContent).toMatch(/Field Command map: (Crossroads|Orchard), size \d+/);
    expect(dialog.textContent).toContain("Auto-resolve forecast");
    // The turn has not resolved yet, focus starts on the primary action and End turn waits.
    expect(screen.getByLabelText("Turn bar").textContent).toContain("Turn 2");
    expect(document.activeElement).toBe(within(dialog).getByRole("button", { name: "Fight it" }));
    expect((screen.getByRole("button", { name: "End turn" }) as HTMLButtonElement).disabled).toBe(true);
    // Tab stays inside the dialog.
    fireEvent.keyDown(document.activeElement!, { key: "Tab" });
    expect(document.activeElement).toBe(within(dialog).getByRole("button", { name: "Auto-resolve" }));

    fireEvent.click(within(dialog).getByRole("button", { name: "Auto-resolve" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    const expected = playTurn(session, pageOrders(session), analyticBridge).session;
    expect(page().dataset.digest).toBe(stateDigest(expected.state));
    expect(screen.getByLabelText("Turn bar").textContent).toContain("Turn 3");
  });

  it("hands the battle to Field Command, reports the re-fought result and records it in the turn", async () => {
    field.sessions.length = 0;
    const session = war();
    const orders = pageOrders(session);
    const pending = nextBattle(session, startTurn(orders), "valdoria")!;
    render(<CampaignDevPage initialSession={session} />);
    plotMarch();
    fireEvent.click(screen.getByRole("button", { name: "End turn" }));

    // Leaving the field without a result goes back to the prompt; nothing is recorded.
    fireEvent.click(screen.getByRole("button", { name: "Fight it" }));
    fireEvent.click(await screen.findByRole("button", { name: "Back to campaign" }));
    expect(screen.getByRole("dialog", { name: "Battle of Brennholt" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Fight it" }));
    await act(async () => { fireEvent.click(await screen.findByRole("button", { name: "Fight to the end" })); });
    const [fieldSession] = field.sessions;
    expect(JSON.parse(JSON.stringify(fieldSession.field.setup))).toEqual(JSON.parse(JSON.stringify(pending.handoff.setup)));
    const fought = foughtBattle(pending.encounter, pending.nation, fieldSession.recording);
    const report = battleReport(pending, fought, session);

    const card = screen.getByRole("dialog", { name: /(Victory|Defeat) at Brennholt/ });
    expect(card.textContent).toContain(`${report.names[report.winner]} holds the field`);
    expect(within(card).getByRole("row", { name: /Kingdom of Valdoria \(you\)/ }).textContent).toContain(`${report.before.attacker}${report.after.attacker}`);
    expect(screen.getByLabelText("Turn bar").textContent).toContain("Turn 2");

    fireEvent.click(within(card).getByRole("button", { name: "Continue" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    const expected = playTurn(session, orders, analyticBridge, [fought]).session;
    expect(page().dataset.digest).toBe(stateDigest(expected.state));
    expect(expected.history[expected.history.length - 1].battles).toEqual([fought]);
    // The hand-fought battle is not the auto-resolve: the events differ from the analytic turn.
    const analytic = playTurn(session, orders, analyticBridge).session;
    expect(JSON.stringify(expected.history[expected.history.length - 1].events)).not.toBe(JSON.stringify(analytic.history[analytic.history.length - 1].events));
  });
});
