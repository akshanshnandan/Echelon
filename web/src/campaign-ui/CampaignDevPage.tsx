// Opt-in Grand Campaign map (M-D2). Reached through `?campaign-dev=1` in Vite
// development or the unified preview (see devGate.ts). The page owns UI state and calls the headless core:
// every rule, validation and resolution happens in web/src/campaign.
import { lazy, Profiler, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ProfilerOnRenderCallback } from "react";
import {
  analyticBridge, foughtBattle, loadCampaign, newSession, saveCampaign, scenarioById, scriptedOrderSet, stateDigest, world,
  type CampaignEvent, type CampaignSession, type NationId, type Order, type OrderSet, type PendingBattle, type ProvinceId,
} from "../campaign";
import { Session } from "../gameplay/session";
import { version3 } from "../gameplay/rules-v3";
import { battleReport, battleSummary, finishTurn, nextBattle, startTurn, type BattleReport, type TurnInProgress } from "./battleFlow";
import { BattlePrompt, BattleReportCard } from "./BattlePrompt";
import { ImperialHeader } from "../imperial/ImperialHeader";
import { CampaignMap } from "./CampaignMap";
import { DiplomacyDialog } from "./DiplomacyDialog";
import { Ledger } from "./Ledger";
import { OrdersPanel } from "./OrdersPanel";
import { nationColours } from "./geometry";
import { nationName, provinceName, upsertOrder } from "./labels";
import "./campaign-ui.css";

export type CampaignDevPageProps = { seed?: number; initialSession?: CampaignSession; initialPlayer?: NationId };

// Field Command is loaded only when the player chooses to fight a battle.
const CampaignField = lazy(() => import("./CampaignField"));

type Fighting = { pending: PendingBattle; session: Session };

// Timing hook for the M-D3 performance check: with ?campaign-perf=1 each map commit's render time (ms) is
// appended to window.__campaignMapRenders. It only records numbers; it changes nothing on the page.
const recordMapRender: ProfilerOnRenderCallback = (_id, _phase, actualDuration) => {
  if (typeof window === "undefined" || !new URLSearchParams(window.location.search).has("campaign-perf")) return;
  const w = window as unknown as { __campaignMapRenders?: number[] };
  (w.__campaignMapRenders ??= []).push(actualDuration);
};

export function CampaignDevPage({ seed = 42, initialSession, initialPlayer = "valdoria" }: CampaignDevPageProps) {
  const [session, setSession] = useState<CampaignSession>(() => initialSession ?? newSession(seed, analyticBridge));
  const [player, setPlayer] = useState<NationId>(initialPlayer);
  const [draft, setDraft] = useState<Order[]>([]);
  const [selectedArmy, setSelectedArmy] = useState<number | null>(null);
  const [route, setRoute] = useState<ProvinceId[]>([]);
  const [selectedProvince, setSelectedProvince] = useState<ProvinceId | null>(null);
  const [diplomacy, setDiplomacy] = useState(false);
  const [notice, setNotice] = useState("");
  const [routeHint, setRouteHint] = useState("");
  // Battle prompt flow (M-D6): the turn being resolved, the battle awaiting a decision, the battle being
  // fought in Field Command, and the report of the last fought battle.
  const [turn, setTurn] = useState<TurnInProgress | null>(null);
  const [prompt, setPrompt] = useState<PendingBattle | null>(null);
  const [fighting, setFighting] = useState<Fighting | null>(null);
  const [report, setReport] = useState<BattleReport | null>(null);
  const diplomacyButton = useRef<HTMLButtonElement>(null);
  const diplomacyWasOpen = useRef(false);
  const { state } = session;
  const scenario = scenarioById(state.scenarioId);
  const colours = useMemo(() => nationColours(scenario), [scenario]);
  const me = world.nationState(state, player);
  const digest = useMemo(() => stateDigest(state), [state]);
  // The chronicle is the last turn's record, so a loaded save shows what happened just as a played turn does.
  const chronicle = useMemo<CampaignEvent[]>(() => {
    const last = session.history[session.history.length - 1];
    return last ? last.events.filter(e => e.type !== "turn") : [];
  }, [session]);

  const resetSelection = () => { setSelectedArmy(null); setRoute([]); setRouteHint(""); };
  const addOrder = (order: Order) => {
    setDraft(d => upsertOrder(d, order));
    if (order.type === "move" || order.type === "disband") resetSelection();
  };

  function clickProvince(id: ProvinceId) {
    const army = state.armies.find(a => a.id === selectedArmy);
    if (army) {
      const last = route.length ? route[route.length - 1] : army.location;
      if (id === last && route.length) { setRoute(route.slice(0, -1)); setRouteHint(""); return; }
      if (world.provinceDef(state, last).adjacent.includes(id)) { setRoute([...route, id]); setRouteHint(""); return; }
      // A miss keeps the plotted route and the selection; only clicking the army's own province (with no
      // route plotted) or its standard lets go of it.
      if (id !== army.location || route.length) {
        setRouteHint(`${provinceName(state, id)} is not adjacent to ${provinceName(state, last)}. Each step must cross into a neighbouring province; the route so far is kept.`);
        return;
      }
    }
    resetSelection();
    setSelectedProvince(id);
  }

  function clickArmy(id: number) {
    if (selectedArmy === id) { resetSelection(); return; }
    setSelectedArmy(id);
    const planned = draft.find((o): o is Extract<Order, { type: "move" }> => o.type === "move" && o.army === id);
    setRoute(planned ? planned.path : []);
  }

  function endTurn() {
    const ai = scriptedOrderSet(state);
    delete ai[player];
    const orders: OrderSet = me && !me.eliminated ? { ...ai, [player]: draft } : ai;
    advance(startTurn(orders));
  }

  /** Asks about the next of the player's battles, or plays the turn once every battle is decided. */
  function advance(next: TurnInProgress) {
    const pending = nextBattle(session, next, player);
    setTurn(next);
    setPrompt(pending);
    if (pending) return;
    const { session: played, result } = finishTurn(session, next);
    setSession(played);
    setTurn(null);
    setNotice(result.rejected.filter(r => r.nation === player).length ? "Some of your orders were rejected by the validator." : "");
    setDraft([]);
    resetSelection();
  }

  function autoResolve() {
    if (turn && prompt) advance({ ...turn, auto: [...turn.auto, prompt.encounter.id] });
  }

  function fight() {
    if (!prompt) return;
    setFighting({ pending: prompt, session: new Session(prompt.handoff.setup, version3) });
    setPrompt(null);
  }

  function battleOver() {
    if (!fighting || !turn) return;
    const { pending } = fighting;
    try {
      const fought = foughtBattle(pending.encounter, pending.nation, fighting.session.recording);
      setTurn({ ...turn, fought: [...turn.fought, fought] });
      setReport(battleReport(pending, fought, session));
    } catch (e) {
      // The core refused the recording; the battle goes back to the prompt rather than counting.
      setNotice(`The battle could not be confirmed: ${(e as Error).message}`);
      setPrompt(pending);
    }
    setFighting(null);
  }

  function leaveBattle() {
    if (!fighting) return;
    setPrompt(fighting.pending);
    setFighting(null);
  }

  function continueTurn() {
    setReport(null);
    if (turn) advance(turn);
  }

  function save() {
    const text = saveCampaign(session);
    const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url; a.download = `campaign-${state.scenarioId}-turn-${state.turn}.json`; a.click();
    URL.revokeObjectURL(url);
    setNotice(`Saved turn ${state.turn} (digest ${digest.slice(0, 12)}).`);
  }

  async function load(file: File) {
    try {
      const loaded = loadCampaign(await file.text());
      if (loaded.bridge !== analyticBridge.id) throw new Error(`This map plays ${analyticBridge.id}, the save uses ${loaded.bridge}.`);
      setSession(loaded); setDraft([]); resetSelection();
      setNotice(`Loaded turn ${loaded.state.turn}.`);
    } catch (e) { setNotice(`Could not load the save: ${(e as Error).message}`); }
  }

  const closeDiplomacy = useCallback(() => setDiplomacy(false), []);
  // Return focus to the button that opened the dialog once it closes (Esc or Close).
  useEffect(() => {
    if (diplomacyWasOpen.current && !diplomacy) diplomacyButton.current?.focus();
    diplomacyWasOpen.current = diplomacy;
  }, [diplomacy]);
  const plannedRoutes = draft.flatMap(o => o.type === "move" && o.army !== selectedArmy ? [{ army: o.army, path: o.path }] : []);
  const summary = useMemo(() => (prompt ? battleSummary(prompt, player, session) : null), [prompt, player, session]);
  const resolving = turn !== null;

  if (fighting) {
    return (
      <Suspense fallback={<main className="cmp-page"><p className="cmp-notice" role="status">Marching to the field…</p></main>}>
        <CampaignField session={fighting.session} onResult={battleOver} onExit={leaveBattle} />
      </Suspense>
    );
  }

  return (<>
    <ImperialHeader active="campaign" leaveMessage={draft.length || turn || state.turn > 1 ? "Leave the campaign? Save this campaign first if you want to resume it." : null} />
    <main className="cmp-page" data-digest={digest}>
      <header className="cmp-turnbar" aria-label="Turn bar">
        <div className="cmp-turnbar__title">
          <span className="cmp-eyebrow">Grand Campaign · dev prototype</span>
          <strong>{scenario.name}</strong>
        </div>
        <div className="cmp-turnbar__turn" aria-live="polite">Turn {state.turn}</div>
        <label className="cmp-turnbar__nation">
          <span className="cmp-swatch" style={{ background: colours[player] }} aria-hidden="true" />
          <span className="cmp-visually-hidden">Play as</span>
          <select value={player} onChange={e => { setPlayer(e.target.value); setDraft([]); resetSelection(); }}>
            {scenario.nations.map(n => <option key={n.id} value={n.id}>{n.name}</option>)}
          </select>
        </label>
        <div className="cmp-actions">
          <button type="button" className="cmp-btn" ref={diplomacyButton} onClick={() => setDiplomacy(true)} disabled={!me || me.eliminated}>Diplomacy</button>
          <button type="button" className="cmp-btn" onClick={save}>Save</button>
          <label className="cmp-btn cmp-file">Load<input type="file" accept="application/json,.json" onChange={e => { const f = e.target.files?.[0]; if (f) void load(f); e.target.value = ""; }} /></label>
          <button type="button" className="cmp-btn cmp-btn--primary" onClick={endTurn} disabled={resolving}>End turn</button>
        </div>
      </header>
      {/* Notices float over the top of the layout, so saving or loading never pushes the map down. */}
      <div className="cmp-notices">
        {notice && <p key={notice} className="cmp-notice cmp-notice--transient" role="status">{notice}</p>}
        {me?.eliminated && <p className="cmp-notice" role="status">{nationName(state, player)} has fallen. Ending the turn lets the other courts play on.</p>}
      </div>

      <div className="cmp-layout">
        <div className="cmp-mapframe">
          <p className="cmp-routehint" role="status">{routeHint}</p>
          <Profiler id="campaign-map" onRender={recordMapRender}>
            <CampaignMap state={state} player={player} selectedArmy={selectedArmy} selectedProvince={selectedProvince}
              route={route} plannedRoutes={plannedRoutes} onProvince={clickProvince} onArmy={clickArmy} />
          </Profiler>
          <ul className="cmp-legend" aria-label="Nations">
            {scenario.nations.map(n => (
              <li key={n.id} data-eliminated={world.nationState(state, n.id)?.eliminated || undefined}>
                <span className="cmp-swatch" style={{ background: colours[n.id] }} aria-hidden="true" />{n.name}
              </li>
            ))}
          </ul>
        </div>
        <aside className="cmp-side">
          {me && !me.eliminated && <Ledger state={state} player={player} draft={draft} />}
          {me && !me.eliminated && (
            <OrdersPanel state={state} player={player} draft={draft} selectedArmy={selectedArmy} route={route} recruitSite={selectedProvince}
              onAddOrder={addOrder} onRemoveOrder={i => setDraft(d => d.filter((_, j) => j !== i))}
              onClearRoute={() => setRoute([])} onRecruitSite={setSelectedProvince} />
          )}
          <section className="cmp-panel cmp-chronicle" aria-label="Chronicle">
            <h2 className="cmp-panel__title">Chronicle{state.turn > 1 ? ` · turn ${state.turn - 1}` : ""}</h2>
            {chronicle.length
              ? <ul>{chronicle.map((e, i) => <li key={i} data-type={e.type}>{e.text}</li>)}</ul>
              : <p className="cmp-muted">Nothing has happened yet. Give orders and end the turn.</p>}
          </section>
        </aside>
      </div>
      {diplomacy && me && (
        <DiplomacyDialog state={state} player={player} draft={draft} onOrder={addOrder} onClose={closeDiplomacy} />
      )}
      {summary && <BattlePrompt summary={summary} colours={colours} onAuto={autoResolve} onFight={fight} />}
      {report && <BattleReportCard report={report} onContinue={continueTurn} />}
    </main>
  </>);
}

export default CampaignDevPage;
