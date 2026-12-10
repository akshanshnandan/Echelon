import { useEffect, useRef, useState } from "react";
import { Battlefield } from "./Battlefield";
import { CommandView, createCommand } from "./CommandView";
import type { CommandGame } from "./CommandView";
import { CommandReplayView } from "./CommandReplayView";
import { ResearchLab } from "./ResearchLab";
import { validateCommandReplay } from "./commandReplay";
import { challengeLink, parseChallenge, parseResult } from "./challenge";
import type { CommandReplay } from "./commandReplay";
import { LaunchHome } from "./LaunchHome";
import { ImperialHeader } from "./imperial/ImperialHeader";
import { Crest } from "./imperial/Crest";
import { SettingsPage } from "./imperial/SettingsPage";
import { CampaignPage } from "./imperial/CampaignPage";
import { NoticeMessage, PageHeading } from "./imperial/components";
import { ArchiveLedger, type ArchiveRecording } from "./imperial/ArchiveLedger";
import { isUnifiedPreview, type ImperialDestination } from "./imperial/routes";
import "./headquarters.css";
import { locationFromSearch, sameLocation, searchFor, type AppView, type LabTab } from "./navigation";
import { analyticsBlocked, analyticsConsent, configureAnalytics, setAnalyticsConsent, track, trackCompletion, trackError } from "./analytics";
import {
  commandSampleReplay,
  createGame,
  getConfig,
  getReplay,
  readStaticJson,
  sendFeedback,
  sampleReplay,
  submitOrder,
} from "./api";
import { replaySnapshot, validateReplay } from "./replay";
import { Setup, initialSetup } from "./Setup";
import type { SetupState } from "./Setup";
import type { Config, Game, Order, OrderKind, Replay } from "./types";

type View = AppView;
const orderKinds: OrderKind[] = ["HOLD", "ADVANCE", "ATTACK", "RETREAT"];
const github = "https://github.com/akshanshnandan/Echelon";
/** The unified preview plays the V5 ruleset everywhere, so every Play entry must carry ?v2preview=1. */
const unifiedPreview = import.meta.env.VITE_UNIFIED_PREVIEW === "1";

function brand() {
  return (
    <span className="brand imp-colophon">
      <Crest size={26} /> Echelon
    </span>
  );
}

export default function App() {
  const [incomingChallenge] = useState(() => parseChallenge(window.location.search));
  const [incomingResult] = useState(() => parseResult(window.location.search));
  const [view, setView] = useState<View>(() => locationFromSearch(window.location.search).view);
  const [labStart, setLabStart] = useState<LabTab>(() => locationFromSearch(window.location.search).tab);
  // Keep the address bar in step with the screen so Back/Forward stay inside Echelon.
  useEffect(() => {
    if (sameLocation(window.location.search, view, labStart)) return;
    window.history.pushState(null, "", `${window.location.pathname}${searchFor(view, labStart)}`);
  }, [view, labStart]);
  useEffect(() => {
    function restore() {
      const next = locationFromSearch(window.location.search);
      setLabStart(next.tab);
      setView(next.view);
    }
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, []);
  const [config, setConfig] = useState<Config | null>(null);
  const [game, setGame] = useState<Game | null>(null);
  const [commandGame, setCommandGame] = useState<CommandGame | null>(null);
  const [setup, setSetup] = useState<SetupState>(incomingChallenge.setup ?? initialSetup);
  const [error, setError] = useState(incomingChallenge.error ?? "");
  const [busy, setBusy] = useState(false);
  const [expiredGame, setExpiredGame] = useState(false);
  const [consent, setConsent] = useState<"on" | "off" | null>(analyticsConsent);
  const [privacyOpen, setPrivacyOpen] = useState(() => new URLSearchParams(window.location.search).get("view") === "privacy");
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [feedbackStatus, setFeedbackStatus] = useState("");
  const [feedbackBusy, setFeedbackBusy] = useState(false);
  const [rating, setRating] = useState(3);
  const [category, setCategory] = useState("gameplay");
  const visited = useRef<View | null>(null);
  const returnChecked = useRef(false);
  const battleStarted = useRef(new Map<string, number>());
  const [selected, setSelected] = useState<string | null>(null);
  const [mode, setMode] = useState<OrderKind>("ADVANCE");
  const [replay, setReplay] = useState<Replay | null>(null);
  const [commandReplay, setCommandReplay] = useState<CommandReplay | null>(null);
  const [commandReplayVerified, setCommandReplayVerified] = useState(false);
  const [replayIndex, setReplayIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => {
    getConfig()
      .then((next) => {setConfig(next); if (next.analytics) configureAnalytics(next.analytics);})
      .catch((e) => setError(e.message));
  }, []);
  useEffect(() => {
    if (!config || visited.current === view) return;
    visited.current = view;
    document.title = ({ home: "Echelon | Field Command", play: "Legacy Battles | Echelon",
      replay: "Battle Replays | Echelon", lab: "Research Laboratory | Echelon",
      campaign: "Campaign (future vision) | Echelon", settings: "Settings | Echelon" })[view];
    void track("page_view", {page:view});
    if (view === "play") void track("play_opened");
  }, [config, view]);
  useEffect(() => {
    if (!config || consent !== "on" || returnChecked.current) return;
    returnChecked.current = true;
    const previous = localStorage.getItem("echelon-last-consented-visit");
    if (previous && Date.now() - Number(previous) > 24 * 60 * 60 * 1000) void track("returning_player");
    localStorage.setItem("echelon-last-consented-visit", String(Date.now()));
  }, [config, consent]);

  function chooseAnalytics(enabled: boolean) {
    if (enabled && analyticsBlocked()) return;
    setAnalyticsConsent(enabled);
    setConsent(enabled ? "on" : "off");
    if (enabled && consent !== "on") void track("page_view", { page: view });
  }

  async function feedback() {
    setFeedbackBusy(true);
    setFeedbackStatus("");
    try { await sendFeedback(rating,category); setFeedbackStatus("Thanks. Your rating was received."); }
    catch (e) { setFeedbackStatus((e as Error).message); trackError("feedback","network"); }
    finally { setFeedbackBusy(false); }
  }
  useEffect(() => {
    if (!playing || !replay) return;
    const timer = window.setInterval(
      () =>
        setReplayIndex((index) => {
          if (index >= replay.decisions.length) {
            setPlaying(false);
            return index;
          }
          return index + 1;
        }),
      950 / speed,
    );
    return () => window.clearInterval(timer);
  }, [playing, replay, speed]);

  async function start(next: SetupState) {
    setBusy(true);
    setError("");
    setExpiredGame(false);
    try {
      if (next.ruleset === "Command") {
        const created = await createCommand({human_army: next.human_army, opponent: next.opponent, map: next.map, seed: next.seed, size: next.size, roster: next.roster});
        battleStarted.current.set(created.id, performance.now());
        void track("battle_started", {mode:"Command",map:next.map,opponent:next.opponent});
        setCommandGame(created);
        setGame(null);
        setSetup(next);
        return;
      }
      const { map: _map, size: _size, ...legacySetup } = next;
      const created = await createGame(legacySetup);
      battleStarted.current.set(created.id, performance.now());
      void track("battle_started", {mode:created.ruleset,opponent:created.opponent});
      setCommandGame(null);
      setSetup(next);
      setGame(created);
      setSelected(null);
      setMode("ADVANCE");
    } catch (e) {
      setError((e as Error).message);
      trackError("setup","rejected");
    } finally {
      setBusy(false);
    }
  }
  async function order(chosen: Order) {
    if (!game || busy || expiredGame || game.state.finished) return;
    setBusy(true);
    setError("");
    try {
      const updated = await submitOrder(game.id, chosen);
      setGame(updated);
      if (updated.state.finished) trackCompletion(updated.id, {mode:updated.ruleset,opponent:updated.opponent,
        duration_seconds:Math.round((performance.now()-(battleStarted.current.get(updated.id) ?? performance.now()))/1000),
        winner:updated.state.winner ?? "draw"});
      setSelected(null);
    } catch (e) {
      setError((e as Error).message);
      const expired=(e as Error).message.startsWith("Game session expired");
      if (expired) setExpiredGame(true);
      trackError("order",expired?"expired":"rejected");
    } finally {
      setBusy(false);
    }
  }
  function changeMode(kind: OrderKind) {
    setMode(kind);
    if (kind === "HOLD" && selected) {
      const hold = game?.legal_orders.find(
        (o) => o.unit_id === selected && o.kind === "HOLD",
      );
      if (hold) void order(hold);
    }
  }
  function selectUnit(id: string) {
    if (mode === "HOLD") {
      const hold = game?.legal_orders.find(
        (candidate) => candidate.unit_id === id && candidate.kind === "HOLD",
      );
      if (hold) void order(hold);
    } else {
      setSelected(id);
    }
  }
  function newBattle() {
    setGame(null);
    setCommandGame(null);
    setSelected(null);
    setExpiredGame(false);
    setView("play");
  }
  function openLab(tab: LabTab) {
    setLabStart(tab);
    setView("lab");
  }
  /** Header destinations that live inside this single-page app switch views without a reload. */
  function navigate(id: ImperialDestination): boolean {
    if (id === "home") setView("home");
    else if (id === "replays") setView("replay");
    else if (id === "research") openLab("overview");
    else if (id === "campaign" || id === "settings") setView(id);
    else if (id === "arena" && !isUnifiedPreview()) openLab("arena");
    else return false;
    window.scrollTo(0, 0);
    return true;
  }
  const activeDestination: ImperialDestination | undefined = view === "replay" ? "replays"
    : view === "lab" ? (labStart === "arena" ? "arena" : "research")
    : view === "campaign" || view === "settings" ? view
    : view === "play" ? "play" : undefined;
  async function download() {
    if (!game) return;
    try {
      const record = await getReplay(game.id);
      void track("replay_downloaded", {mode:game.ruleset});
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(record, null, 2)], {
          type: "application/json",
        }),
      );
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `echelon-${game.ruleset.toLowerCase()}-${game.seed}.json`;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      setError((e as Error).message);
      const expired=(e as Error).message.startsWith("Game session expired");
      if (expired) setExpiredGame(true);
      trackError("replay",expired?"expired":"network");
    }
  }
  async function loadSample(ruleset: "classic" | "expanded") {
    setError("");
    try {
      setReplay(validateReplay(await sampleReplay(ruleset)));
      setCommandReplay(null);
      setReplayIndex(0);
      setPlaying(false);
      setView("replay");
    } catch (e) {
      setError((e as Error).message);
      trackError("replay","network");
    }
  }
  function openCommandRecording(load: () => Promise<unknown>) {
    setError("");
    void load().then((record) => {setCommandReplay(validateCommandReplay(record));setCommandReplayVerified(true);setReplay(null);}).catch((e) => {setError(e.message);trackError("replay","network");});
  }
  const openCommandSample = () => openCommandRecording(commandSampleReplay);
  const openRecordedDuel = () => openCommandRecording(() => readStaticJson("/research/balanced_vs_cem.json", "AI duel recording"));
  // The recordings bundled with Echelon. The archive lists only what can genuinely be opened here.
  const archive: ArchiveRecording[] = [
    { key: "command", title: "Command sample battle", detail: "Ridge and Forest · Blue commanded against the Balanced general", ruleset: "Command", icon: "sabres", open: openCommandSample },
    { key: "duel", title: "Recorded AI duel", detail: "Open Field · the Balanced general against a CEM-trained policy", ruleset: "Command", icon: "scales", open: openRecordedDuel },
    { key: "classic", title: "Classic sample", detail: "Original research environment · against the heuristic opponent", ruleset: "Classic", icon: "book", open: () => void loadSample("classic") },
    { key: "expanded", title: "Expanded sample", detail: "Expanded research environment · two AI armies, seed 42", ruleset: "Expanded", icon: "regiments", open: () => void loadSample("expanded") },
  ];
  // Archive actions: the top strip of the archive frame, or above an open replay.
  const replayToolbar = <div className="replay-toolbar">
    <button className="parchment-button parchment-button-primary" onClick={() => file.current?.click()}>Upload JSON replay</button>
    <a className="parchment-button parchment-button-secondary" href={unifiedPreview ? "./field-command.html?v2preview=1#replay-upload" : "./field-command.html#replay-upload"}>Open Field Command replay</a>
    <details className="replay-samples"><summary className="parchment-button parchment-button-secondary">Watch a sample battle</summary><div onClick={event => {
      if ((event.target as HTMLElement).closest("button")) event.currentTarget.closest("details")?.removeAttribute("open");
    }}>
      <button onClick={openCommandSample}>Open Command sample</button>
      <button onClick={openRecordedDuel}>Open recorded AI duel</button>
      <button onClick={() => void loadSample("classic")}>Open Classic sample</button>
      <button onClick={() => void loadSample("expanded")}>Open Expanded sample</button>
    </div></details>
    <input ref={file} type="file" accept=".json,application/json" hidden onChange={(e) => void upload(e)} />
  </div>;
  async function upload(event: React.ChangeEvent<HTMLInputElement>) {
    const upload = event.target.files?.[0];
    if (!upload) return;
    setError("");
    try {
      if (upload.size > 6_000_000) throw new Error("Replay exceeds 6 MB");
      const value = JSON.parse(await upload.text());
      if ([3,4,5].includes(value?.version) && value?.ruleset === "Command") {
        setCommandReplay(validateCommandReplay(value));
        setCommandReplayVerified(false);
        setReplay(null);
      } else {
        setReplay(validateReplay(value));
        setCommandReplay(null);
      }
      setReplayIndex(0);
      setPlaying(false);
    } catch (e) {
      setError((e as Error).message);
      trackError("replay","rejected");
    }
    event.target.value = "";
  }
  const last = game?.history[game.history.length - 1];
  const selectedUnit = selected ? game?.state.units[selected] : null;
  const survivors = game
    ? Object.values(game.state.units).filter(
        (u) => u.army === game.human_army && u.effective,
      ).length
    : 0;
  const damage =
    game?.history
      .filter((step) => step.army === game.human_army)
      .reduce((sum, step) => sum + step.damage, 0) ?? 0;

  return (
    <div className={view === "home" ? "app-shell app-shell--home" : "app-shell"}>
      {view !== "home" && <ImperialHeader active={activeDestination} onNavigate={navigate} />}

      {view === "home" && (
        <LaunchHome onArena={() => openLab("arena")} onReplays={() => setView("replay")}
          onSettings={() => setView("settings")} onCampaign={() => setView("campaign")}
          onPrivacy={() => setPrivacyOpen(true)} onFeedback={() => {setFeedbackStatus("");setFeedbackOpen(true);}}
          playtestSignup={!!config?.playtest_signup}
          notice={<>
            {incomingResult.result && <section className="shared-result imp-panel imp-panel--parchment" aria-label="Shared battle result">
              <span className="eyebrow">SHARED AFTER ACTION REPORT</span>
              <h2>{incomingResult.result.outcome.winner ? `${incomingResult.result.outcome.winner} victory` : "Drawn battle"}</h2>
              <p>{incomingResult.result.challenge.map === "open_field" ? "Open Field" : "Ridge and Forest"} · Seed {incomingResult.result.challenge.seed} · {incomingResult.result.outcome.reason.replace("_"," ")} · {incomingResult.result.outcome.time.toFixed(1)} seconds</p>
              <p>Surviving formations: Blue {incomingResult.result.outcome.surviving.Blue}, Red {incomingResult.result.outcome.surviving.Red}. This is a locally shared claim, not a global leaderboard result. The original recording is needed to verify it independently.</p>
              <p className="result-hash">Recording SHA-256: {incomingResult.result.outcome.recording_sha256}</p>
              <a href={challengeLink(incomingResult.result.challenge,window.location.origin,window.location.pathname)}>Recreate this challenge</a>
            </section>}
            {incomingResult.error && <p className="form-error" role="alert"><NoticeMessage text={incomingResult.error} /></p>}
          </>} />
      )}

      {view === "campaign" && <CampaignPage />}
      {view === "settings" && <SettingsPage onPrivacy={() => setPrivacyOpen(true)} analytics={{
        available: !!config?.analytics?.token, blocked: analyticsBlocked(), on: consent === "on", choose: chooseAnalytics }} />}

      {view === "play" && (
        <main className="content-wrap">
          {!game && !commandGame ? (
            config ? (
              <Setup
                config={config}
                initial={setup}
                onStart={start}
                busy={busy}
                error={error}
              />
            ) : error ? (
              <p className="form-error imp-notice--page" role="alert"><NoticeMessage text={error} /></p>
            ) : (
              <p className="imp-wait" role="status">Preparing command center…</p>
            )
          ) : commandGame ? (
            <CommandView initial={commandGame} onNew={newBattle} onReplay={(record) => {setCommandReplay(validateCommandReplay(record));setCommandReplayVerified(true);setReplay(null);setView("replay");}} />
          ) : game ? (
            <div className="game-view page-enter">
              <div className="battle-header">
                <div>
                  <span className="eyebrow">
                    LIVE BATTLE · {game.ruleset.toUpperCase()}
                  </span>
                  <h1>
                    {game.human_army} command{" "}
                    <span className="versus">vs.</span> {game.opponent}
                  </h1>
                </div>
                <div className="battle-status">
                  <span>
                    ROUND <strong>{game.round} / 30</strong>
                  </span>
                  <span>
                    ACTIVE{" "}
                    <strong>
                      {game.state.finished
                        ? "BATTLE ENDED"
                        : game.state.active_army}
                    </strong>
                  </span>
                </div>
              </div>
              <div className="game-layout">
                <section className="board-panel panel">
                  <div className="board-topline">
                    <span>THE BATTLEFIELD</span>
                    <span>
                      SEED {game.seed} · {game.first_army.toUpperCase()} FIRST
                    </span>
                  </div>
                  <Battlefield
                    state={game.state}
                    human={game.human_army}
                    orders={game.legal_orders}
                    selected={selected}
                    mode={mode}
                    latest={last}
                    onSelect={selectUnit}
                    onOrder={(o) => void order(o)}
                  />
                  <div className="board-legend">
                    <span>
                      <i className="legend-dot blue-dot" /> BLUE
                    </span>
                    <span>
                      <i className="legend-dot red-dot" /> RED
                    </span>
                    <span>
                      <i className="legend-dot move-dot" /> LEGAL MOVE
                    </span>
                    <span>
                      <i className="legend-dot attack-dot" /> ATTACK TARGET
                    </span>
                  </div>
                </section>
                <aside className="command-column">
                  <section className="panel command-panel">
                    <div className="panel-title">
                      <span className="panel-index">01</span>
                      <h2>Issue an order</h2>
                    </div>
                    {game.state.finished ? (
                      <div className="result-block" data-testid="battle-result">
                        <span className="eyebrow">BATTLE COMPLETE</span>
                        <h2>
                          {game.state.winner === game.human_army
                            ? "Victory"
                            : game.state.winner
                              ? "Defeat"
                              : "Draw"}
                        </h2>
                        <p>
                          {game.state.winner ?? "Neither army"}{" "}
                          {game.state.winner ? "wins" : "holds"} by{" "}
                          {game.state.reason === "elimination"
                            ? "elimination"
                            : "30-round tiebreak"}
                          .
                        </p>
                        <div className="result-stats">
                          <span>{survivors} SURVIVORS</span>
                          <span>{damage} DAMAGE DEALT</span>
                        </div>
                        <div className="result-actions">
                          <button onClick={() => void start(setup)}>
                            Restart
                          </button>
                          <button onClick={newBattle}>New battle</button>
                          <button onClick={() => void download()}>
                            Download replay ↓
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <p className="instruction">
                          {selectedUnit
                            ? `${selected} · ${selectedUnit.kind.toUpperCase()} · ${selectedUnit.health} HP · ${selectedUnit.morale} morale`
                            : "Select one of your living formations on the board."}
                        </p>
                        <div className="order-grid">
                          {orderKinds.map((kind, index) => (
                            <button
                              data-testid={`order-${kind.toLowerCase()}`}
                              key={kind}
                              className={mode === kind ? "order-active" : ""}
                              onClick={() => changeMode(kind)}
                            >
                              <span>0{index + 1}</span>
                              {kind}
                            </button>
                          ))}
                        </div>
                        <p className="order-hint">
                          {mode === "HOLD"
                            ? "Hold issues immediately after a formation is selected."
                            : mode === "ATTACK"
                              ? "Select a gold-ringed enemy target."
                              : `Select a highlighted ${mode === "RETREAT" ? "blue" : "green"} square.`}
                        </p>
                      </>
                    )}
                    {error && (
                      <p className="form-error" role="alert"><NoticeMessage text={error} /> {expiredGame && <button onClick={newBattle}>New battle</button>}</p>
                    )}
                  </section>
                  <section className="panel log-panel">
                    <div className="panel-title">
                      <span className="panel-index">02</span>
                      <h2>Battle dispatches</h2>
                    </div>
                    <div className="battle-log">
                      {game.history.length ? (
                        game.history
                          .slice(-7)
                          .reverse()
                          .map((step, i) => (
                            <div
                              className="log-item"
                              key={game.history.length - i}
                            >
                              <span className={step.army.toLowerCase()}>
                                {step.army.slice(0, 1)} · R{step.round}
                              </span>
                              <p>{step.message}</p>
                            </div>
                          ))
                      ) : (
                        <p className="empty-log">
                          The field is quiet. Your first command awaits.
                        </p>
                      )}
                    </div>
                  </section>
                </aside>
              </div>
            </div>
          ) : null}
        </main>
      )}

      {view === "replay" && (
        <main className="content-wrap replay-page page-enter">
          <PageHeading laurels eyebrow="Battle archive" title="Replays" className="archive-heading">
            <p>Open a recording from your device or watch a recorded battle.</p>
          </PageHeading>
          {(commandReplay || replay) && replayToolbar}
          {error && (
            <p className="form-error" role="alert">
              <NoticeMessage text={error} />
            </p>
          )}
          {commandReplay ? <CommandReplayView record={commandReplay} verified={commandReplayVerified} /> : replay ? (
            <div className="replay-layout">
              <section className="panel board-panel">
                <div className="board-topline">
                  <span>REPLAY / {replay.ruleset ?? "CLASSIC"}</span>
                  <span>SEED {replay.seed}</span>
                </div>
                <Battlefield
                  state={replaySnapshot(replay, replayIndex)}
                  latest={replay.decisions[Math.max(0, replayIndex - 1)]}
                />
                <div className="replay-controls">
                  <button
                    aria-label="Previous action"
                    onClick={() => {
                      setPlaying(false);
                      setReplayIndex(Math.max(0, replayIndex - 1));
                    }}
                  >
                    ←
                  </button>
                  <button
                    aria-label={playing ? "Pause replay" : "Play replay"}
                    onClick={() => setPlaying(!playing)}
                  >
                    {playing ? "Pause" : "Play"}
                  </button>
                  <button
                    aria-label="Next action"
                    onClick={() => {
                      setPlaying(false);
                      setReplayIndex(
                        Math.min(replay.decisions.length, replayIndex + 1),
                      );
                    }}
                  >
                    →
                  </button>
                  <select
                    aria-label="Replay speed"
                    value={speed}
                    onChange={(e) => setSpeed(Number(e.target.value))}
                  >
                    <option value={0.5}>0.5×</option>
                    <option value={1}>1×</option>
                    <option value={2}>2×</option>
                    <option value={4}>4×</option>
                  </select>
                  <span>
                    {replayIndex} / {replay.decisions.length} ORDERS
                  </span>
                </div>
              </section>
              <aside className="panel replay-notes">
                <span className="eyebrow">RECORDED COMMAND</span>
                <h2>
                  {replayIndex
                    ? replay.decisions[replayIndex - 1].action
                    : "Deployment"}
                </h2>
                <p>
                  {replayIndex
                    ? replay.decisions[replayIndex - 1].message
                    : "The armies take their starting positions."}
                </p>
                <div className="replay-meter">
                  <div
                    style={{
                      width: `${(replayIndex / replay.decisions.length) * 100}%`,
                    }}
                  />
                </div>
                {replayIndex === replay.decisions.length && (
                  <div className="replay-end">
                    <strong>{replay.final.winner ?? "Draw"}</strong>
                    <span>
                      {replay.final.reason === "elimination"
                        ? "DECISIVE VICTORY"
                        : "TIME-LIMIT RESULT"}
                    </span>
                  </div>
                )}
                <div className="archive-meta">
                  {replay.agent_army} perspective · {replay.opponent} opponent ·{" "}
                  {replay.first_army} first
                </div>
              </aside>
            </div>
          ) : (
            <ArchiveLedger recordings={archive} toolbar={replayToolbar} />
          )}
        </main>
      )}

      {view === "lab" && <>
        {labStart === "experiments" && <nav className="content-wrap legacy-access" aria-label="Research tools">
          <button className="parchment-button parchment-button-small parchment-button-secondary" onClick={() => setView("play")}>Open Legacy Simulators</button>
        </nav>}
        <ResearchLab key={labStart} initialView={labStart} />
      </>}


      {consent === null && !!config?.analytics?.token && <section className="beta-notice" aria-label="Analytics choice">
        <p>Optional usage analytics help improve the beta. Analytics stay off until you choose. No accounts, session recordings, or automatic click tracking.</p>
        <button onClick={() => chooseAnalytics(true)}>Enable analytics</button>
        <button onClick={() => chooseAnalytics(false)}>Keep off</button>
        <button onClick={() => setPrivacyOpen(true)}>Privacy details</button>
      </section>}
      {privacyOpen && <section id="privacy" className="beta-panel" aria-labelledby="privacy-heading">
        <h2 id="privacy-heading" tabIndex={-1} ref={element => element?.focus()}>Privacy and analytics</h2>
        <p>Echelon works without an account. Optional PostHog analytics record only named page and game events, mode, map, opponent, battle duration, result, battle size, selected speed, replay downloads, and broad error categories. We do not send game IDs, seeds, orders, typed text, or raw errors. PostHog receives network metadata when events are delivered; location enrichment is disabled. Automatic capture, session replay, and person profiles are disabled. Analytics remain off by default. Your browser's Global Privacy Control or Do Not Track signal keeps them off.</p>
        <p>Game sessions live temporarily in server memory. Optional feedback sends only a rating and fixed category to server logs. The hosting provider may process request metadata under its own retention settings. You can change your analytics choice here at any time.</p>
        <button className="parchment-button parchment-button-small" disabled={analyticsBlocked() || !config?.analytics?.token} onClick={() => chooseAnalytics(true)}>Enable analytics</button>
        <button className="parchment-button parchment-button-small" onClick={() => chooseAnalytics(false)}>Turn analytics off</button>
        <span role="status">Analytics: {!config?.analytics?.token ? "unavailable" : consent === "on" ? "on" : "off"}{analyticsBlocked() ? " (browser privacy signal)" : ""}</span>
        <button className="parchment-button parchment-button-small parchment-button-secondary" onClick={() => setPrivacyOpen(false)}>Close</button>
      </section>}
      {feedbackOpen && <section className="beta-panel" aria-label="Player feedback">
        <h2>Beta feedback</h2><p>No account or written response needed. Choose a rating and topic.</p>
        <label>Rating <select aria-label="Feedback rating" value={rating} onChange={(e) => setRating(Number(e.target.value))}>{[1,2,3,4,5].map((n) => <option key={n} value={n}>{n} / 5</option>)}</select></label>
        <label>Topic <select aria-label="Feedback topic" value={category} onChange={(e) => setCategory(e.target.value)}>{["gameplay","controls","performance","bug","other"].map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
        <button className="parchment-button parchment-button-small parchment-button-primary" disabled={feedbackBusy} onClick={() => void feedback()}>{feedbackBusy ? "Sending…" : "Send feedback"}</button>
        <button className="parchment-button parchment-button-small parchment-button-secondary" onClick={() => setFeedbackOpen(false)}>Close</button>
        {feedbackStatus && <p role="status">{feedbackStatus}</p>}
      </section>}
      {view !== "home" && <footer>
        <span>{brand()}</span>
        <button onClick={() => setPrivacyOpen(true)}>Privacy and analytics</button>
        <button onClick={() => {setFeedbackStatus("");setFeedbackOpen(true);}}>Give feedback</button>
        <a href={github} target="_blank" rel="noreferrer">Source code</a>
      </footer>}
    </div>
  );
}
