import { shareOrigin } from "../shareOrigin";
import { useEffect, useRef, useState } from "react";
import { artillery, catalog as catalogV1, budgetFor, draft, legalArmy, presets, sizes, type Size, type UnitKind } from "./catalog";
import { FieldAudio } from "./audio";
import { Battle } from "./Battle";
import { BattleRating } from "./BattleRating";
import { stepSeconds, version, type Difficulty, type Setup } from "./field";
import { readRecording, report, type Recording } from "./recording";
import { Session } from "./session";
import { rulesV2, version2 } from "./rules-v2";
import { legalArmyV3, validSetupForVersion, version3 } from "./rules-v3";
import { doctrine } from "./commander-v2";
import { version4, type TacticalDoctrine } from "./rules-v4";
import { coordinatedCommander, stableMovement, version5 } from "./rules-v5";
import type { BattleMode } from "./rules-v5";
import { archetypes, type Archetype, type GeneratedBattlefield } from "./battlefield-generator";
import { automaticSpecial, factions, specialRegiments, validFactions, variantCost, type FactionId, type SpecialRegimentId } from "./factions";
import { maps, type MapId } from "./terrain";
import { fieldPageView, fieldMetric } from "./telemetry";
import "../headquarters.css";
import { ImperialHeader } from "../imperial/ImperialHeader";
import { PageHeading } from "../imperial/components";
import { Icon } from "../imperial/Icons";
import { useInterfaceMode } from "../interfaceMode";
import { InterfaceModeToggle } from "../InterfaceModeSetting";
import "./field.css";
import "./player.css";
import "./battle.css";
import "./battle-selection.css";
import "./recruitment.css";
import { branches, Portrait } from "./PlayerManual";
import { BattlefieldPreview, ClassIcon, UnitCard } from "./RecruitmentParts";
import { completeArmy, pushHistory, recruitBlock, regimentGuide, terrainFeatures, unitClass, type ArmySnapshot, type RecruitClass } from "./recruitment";
import { casualties, clock, keyMoments, survival } from "./battle-hud";
import { regimentName } from "./BattleHud";
import { createBattleSession, opponentInfo, opponentPolicies, opponentSetup, policyFromQuery, readAnyRecording, replayFor, unavailableReason } from "../live-ai/play";
import { OpponentPicker } from "../live-ai/OpponentPicker";
import { findPolicy } from "../live-ai/registry";

const difficulties: Difficulty[] = ["Cadet", "Officer", "Veteran"];
const quick = (size: Size, difficulty: Difficulty = "Cadet"): Setup => ({
  size, budget: budgetFor(size), blue: draft("Vanguard", size), red: draft("Bulwark", size), difficulty, map: "crossroads",
});
const challenges: { name: string; brief: string; setup: Setup }[] = [
  { name: "Break the Battery", brief: "Use the flanks to get inside the guns’ minimum range.", setup: {
    ...quick(4, "Officer"), budget: 505, blue: ["light", "heavy", "pike", "archer"], red: ["siege", "pike", "elite", "line"],
  } },
  { name: "Hold the Crossing", brief: "Secure the objective against a mounted attack.", setup: {
    ...quick(8, "Veteran"), budget: 1010, blue: draft("Bulwark", 8), red: ["heavy", "light", "light", "line", "elite", "archer", "pike", "field"],
  } },
];

function shared(): { setup: Setup; version: Recording["version"] } | null {
  try {
    const encoded = new URLSearchParams(location.search).get("challenge");
    if (!encoded || encoded.length > 2200) return null;
    const value = JSON.parse(atob(encoded));
    return (value.version === version || value.version === version2 || value.version === version3 ||
      (localPreview() && (value.version === version4 || value.version === version5))) &&
      validSetupForVersion(value.setup, value.version) &&
      (!value.setup.map || Object.hasOwn(maps, value.setup.map)) ? { setup: value.setup, version: value.version } : null;
  } catch { return null; }
}

function localPreview() {
  return (import.meta.env.VITE_UNIFIED_PREVIEW === "1" ||
    ((import.meta.env.DEV || import.meta.env.VITE_LOCAL_EXPERIMENTAL === "1") &&
    ["localhost", "127.0.0.1"].includes(location.hostname))) &&
    new URLSearchParams(location.search).get("v2preview") === "1";
}

function save(name: string, data: unknown, indent?: number) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, indent)], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function Game() {
  const [entry] = useState(() => {
    const challenge = shared(), query = new URLSearchParams(location.search);
    const preview = localPreview();
    // Local preview only: ?quick=1&size=15|25 opens a larger prepared battle so the
    // battle HUD can be exercised at scale. 25v25 stays experimental (rules-v3).
    const requested = Number(query.get("size"));
    const quickSize: Size = preview && (requested === 8 || requested === 15 || requested === 25) ? requested : 4;
    return { challenge, invalid: query.has("challenge") && !challenge, quick: !query.has("challenge") && query.get("quick") === "1",
      // ?training=1 (the homepage Play choice) opens the optional guided Field Training battle.
      training: !query.has("challenge") && query.get("quick") !== "1" && query.get("training") === "1",
      preview, quickSize };
  });
  const [setup, setSetup] = useState<Setup>(() => entry.challenge?.setup ??
    (entry.preview ? { ...quick(entry.quickSize), doctrine: "balanced", commander: coordinatedCommander, movement: stableMovement } : quick(4)));
  // Learned opponent (local preview only): ?opponent=<policy id> or the picker; null means the scripted general.
  const [opponentPolicy, setOpponentPolicy] = useState<string | null>(() => entry.preview ? policyFromQuery(location.search) : null);
  const [view, setView] = useState<"draft" | "battle" | "report" | "replay">(entry.quick ? "battle" : "draft");
  const [session, setSession] = useState<Session | undefined>(() => entry.quick ?
    createBattleSession(setup, entry.preview ? version5 : version3, opponentPolicy) : undefined);
  const [imported, setImported] = useState<Recording>();
  const [uploadError, setUploadError] = useState("");
  const [tutorial, setTutorial] = useState(false);
  const [interfaceMode] = useInterfaceMode();
  const commander = interfaceMode === "commander";
  const [link, setLink] = useState("");
  const [copied, setCopied] = useState(false);
  const [audio] = useState(() => new FieldAudio());
  const [presetName, setPresetName] = useState("");
  const [draftSlot, setDraftSlot] = useState<number>();
  const [notice, setNotice] = useState<{ text: string; error?: boolean }>();
  const [custom, setCustom] = useState(() => !!entry.challenge || new URLSearchParams(location.search).get("army") === "custom");
  const [customStage, setCustomStage] = useState<"field" | "recruit" | "review">(() => entry.challenge ? "review" : "field");
  const [history, setHistory] = useState<ArmySnapshot[]>([]);
  const [category, setCategory] = useState(0);
  const [ratedSessions] = useState(() => new WeakSet<Session>());
  const [, refreshRating] = useState(0);
  const [saved, setSaved] = useState<{ name: string; size: Size; budget: number; blue: UnitKind[]; version?: Recording["version"];
    blueFaction?: FactionId; blueSpecial?: (SpecialRegimentId | null)[] }[]>(() => {
    try {
      const value = JSON.parse(localStorage.getItem("field-armies") ?? "[]");
      return Array.isArray(value) ? value.filter(item => item && typeof item.name === "string" && sizes.includes(item.size)
        && Number.isInteger(item.budget) && item.budget >= item.size * 80 && item.budget <= item.size * 165
        && (item.version === version3 || item.version === version4 || item.version === version5 ? legalArmyV3 : legalArmy)(item.blue, item.size, item.budget)
        && (item.version !== version5 || validFactions({ ...setup, size: item.size, budget: item.budget,
          blue: item.blue, red: [], blueFaction: item.blueFaction ?? "neutral", blueSpecial: item.blueSpecial,
          redSpecial: [] }))
        && [undefined, version, version2, version3, ...(entry.preview ? [version4, version5] : [])].includes(item.version)).slice(0, 12) : [];
    } catch { return []; }
  });
  function store(next: typeof saved) {
    localStorage.setItem("field-armies", JSON.stringify(next));
    setSaved(next);
  }
  useEffect(() => () => audio.close(), [audio]);
  useEffect(() => { fieldPageView(); }, []);
  useEffect(() => { if (entry.quick) fieldMetric("field_draft_completed", quick(4), { source: "quick" }); }, [entry.quick]);
  const trainingStarted = useRef(false);
  useEffect(() => {
    if (!entry.training || trainingStarted.current) return;
    trainingStarted.current = true;
    start(quick(4), "tutorial");
    // Runs once for the ?training=1 entry; `start` is stable enough for a single mount call.
  }, [entry.training]);
  const start = (config: Setup, source = "draft", ruleset: Recording["version"] = entry.preview ? version5 : version3) => {
    if (ruleset === version5 && source !== "rematch" && config !== entry.challenge?.setup)
      config = { ...config, commander: coordinatedCommander, movement: stableMovement };
    if (ruleset === version4 || ruleset === version5) config = { ...config, doctrine: config.doctrine ?? setup.doctrine ?? "balanced" };
    fieldMetric(source === "rematch" ? "field_rematch" : "field_draft_completed", config, { source });
    if (source === "tutorial") fieldMetric("field_tutorial", config, { kind: "started" });
    setSetup(config); setDraftSlot(undefined); setNotice(undefined); setSession(createBattleSession(config, ruleset, entry.preview ? opponentPolicy : null, { tutorial: source === "tutorial" })); setView("battle"); setTutorial(source === "tutorial"); setLink(""); setCopied(false); setImported(undefined);
  };
  if ((view === "battle" && session) || (view === "replay" && (imported || session))) return <Battle key={view}
    session={view === "battle" ? session : undefined} recording={view === "replay" ? imported ?? session?.recording : undefined}
    tutorial={view === "battle" && tutorial} audio={audio}
    onResult={() => {
      if (!session) return;
      const result = session.field.frame.result?.winner;
      fieldMetric("battle_completed", session.field.setup, { winner: result ?? "draw", duration_seconds: Math.round(session.field.frame.tick / 5) });
      setView("report"); setTimeout(() => audio.play(result === "blue" ? "victory" : result === "red" ? "defeat" : "result"), 100);
    }}
    exitLabel={view === "replay" && !imported ? "Report" : "Change army"}
    onExit={() => { setView(view === "replay" && !imported ? "report" : "draft"); setImported(undefined); }} />;
  if (view === "report" && session) {
    const summary = report(session.field.setup, session.field.frame, session.field.events, session.recording.version);
    const result = summary.result;
    const winner = result?.winner === "blue" ? "Your army" : "The opponent";
    const reason = result?.reason === "Army broken"
      ? result.winner ? `${result.winner === "blue" ? "The opposing army" : "Your army"} broke. None of its formations could still fight.` : "Both armies broke."
      : result?.reason === "Crossroads secured" ? `${winner} held the central objective for the time needed to win.`
      : result?.reason === "Time limit" ? !result.winner ? "Time ran out. Both sides tied on objective time and troops still fighting."
        : `Time ran out. ${winner} won on ${session.field.frame.control.blue !== session.field.frame.control.red ? "total objective time" : "the number of troops still fighting"}.`
      : result?.reason;
    const share = async () => {
      const url = new URL(location.pathname, shareOrigin(location.origin));
      url.searchParams.set("challenge", btoa(JSON.stringify({ version: session.recording.version, setup: session.field.setup })));
      setLink(url.href);
      try { await navigator.clipboard.writeText(url.href); setCopied(true); } catch { setCopied(false); }
    };
    const outcome = result?.winner === "blue" ? "victory" : result?.winner === "red" ? "defeat" : "draw";
    const moments = keyMoments(session.field.events, session.field.frame.units, unit => regimentName(unit, session.recording.version), result);
    const objectiveBattle = summary.setup.mode !== "elimination";
    const learned = opponentInfo(session);
    return <main className="field-paper field-report after-action" data-outcome={outcome}>
      <header className="after-action-banner">
        <p className="command-eyebrow">{maps[summary.version === version ? "crossroads" : summary.setup.map ?? "crossroads"]} · After-action report</p>
        <h1>{outcome === "victory" ? "Victory" : outcome === "defeat" ? "Defeat" : "Draw"}</h1>
        <p className="after-action-reason">{reason}</p>
        <p className="after-action-meta">{clock(summary.duration / stepSeconds)} of battle · {summary.setup.size} regiments per side</p>
        {learned && <p className="after-action-meta" data-learned-opponent={learned.id}>Opponent: {learned.label}{learned.fallbackFromTick !== null
          ? ` (the scripted general took over at ${clock(learned.fallbackFromTick)})` : ""}</p>}
      </header>
      <nav className="after-action-actions" aria-label="Next battle">
        <button className="parchment-button parchment-button-primary parchment-button-large" onClick={() => start(setup, "rematch", session.recording.version)}>Rematch</button>
        <button className="parchment-button" onClick={() => { setCustom(true); setView("draft"); }}>Change army</button>
        <button className="parchment-button" onClick={() => setView("replay")}>Watch Replay</button>
        <a className="parchment-button parchment-button-secondary" href="./">Home</a>
      </nav>
      <div className="field-summary">{summary.armies.map(army => <article key={army.side} className={`field-report-army ${army.side}`} data-side={army.side}>
        <h2>{army.side === "blue" ? "Your army" : "Opposing army"}</h2>
        <p className="after-action-survival"><b>{survival(army)}%</b> still fit to fight · {casualties(army)} casualties</p>
        <div className="field-personnel" role="img" aria-label={`${army.survivors} fit, ${army.wounded} wounded, ${army.killed} killed`}>
          <span style={{ flex: army.survivors }} /><span style={{ flex: army.wounded }} /><span style={{ flex: army.killed }} />
        </div>
        <dl>{([["Started", army.starting], ["Fit survivors", army.survivors], ["Killed", army.killed], ["Wounded", army.wounded],
          ["Enemy killed", army.enemyKilled], ["Enemy wounded", army.enemyWounded], ["Regiments routed", army.routed], ["Regiments destroyed", army.destroyed],
          ...(objectiveBattle ? [["Objective control (s)", army.controlSeconds]] : [])] as [string, number][]).map(([term, value]) =>
          <div key={term}><dt>{term}</dt><dd>{value}</dd></div>)}</dl>
      </article>)}</div>
      {moments.moments.length > 0 && <section className="after-action-moments" aria-labelledby="after-action-moments-title">
        <h2 id="after-action-moments-title">Key moments</h2>
        <ol>{moments.moments.map(moment => <li key={moment.id} data-tone={moment.tone}><time>{moment.time}</time> {moment.text}</li>)}</ol>
        {moments.more > 0 && <p className="after-action-more">{moments.more} more events in the full ledger and replay.</p>}
      </section>}
      <div className="after-action-records">
        <button className="parchment-button parchment-button-small parchment-button-secondary" onClick={() => save("field-command-report.json", summary, 2)}>Download Report</button>
        <button className="parchment-button parchment-button-small parchment-button-secondary" onClick={() => { save("field-command-replay.json", replayFor(session)); fieldMetric("replay_downloaded", session.field.setup); }}>Download Replay</button>
        <button className="parchment-button parchment-button-small parchment-button-secondary" onClick={() => void share()}>Share Challenge</button>
        {link && <label>{copied ? "Challenge copied" : "Challenge link"} <input readOnly value={link} onFocus={event => event.target.select()} /></label>}
      </div>
      <details className="after-action-ledger"><summary>Full regiment ledger</summary>
      <div className="field-table"><table><caption>Formation performance</caption><thead><tr>
        {["Formation", "Start", "Killed", "Wounded", "Fit", "Enemy killed", "Enemy wounded", "Shots", "Routes", "Rallies", "Status"].map(label => <th key={label}>{label}</th>)}
      </tr></thead><tbody>{summary.formations.map(unit => <tr key={unit.id}>
        <th scope="row"><Portrait kind={session.field.frame.units[unit.id].kind} />{unit.side} &middot; {unit.unit}</th><td>{unit.starting}</td><td>{unit.killed}</td><td>{unit.wounded}</td><td>{unit.survivors}</td>
        <td>{unit.inflictedKilled}</td><td>{unit.inflictedWounded}</td><td>{unit.ammunition}</td><td>{unit.routes}</td><td>{unit.rallies}</td>
        <td>{unit.destroyed ? "Destroyed" : unit.routing ? "Routing" : "In formation"}</td>
      </tr>)}</tbody></table></div></details>
      <BattleRating sent={ratedSessions.has(session)} onSent={() => { ratedSessions.add(session); refreshRating(n => n + 1); }} />
    </main>;
  }

  const ruleset = setup === entry.challenge?.setup ? entry.challenge.version : entry.preview ? version5 : version3;
  const learnedPolicy = entry.preview && opponentPolicy ? findPolicy(opponentPolicy) : undefined;
  const learnedReason = learnedPolicy ? unavailableReason(learnedPolicy, setup, ruleset) : null;
  // The army the enemy will actually field (a learned general brings the army it was trained with).
  const enemy = learnedPolicy && !learnedReason ? opponentSetup(setup, ruleset, opponentPolicy) : setup;
  const catalog = ruleset === version ? catalogV1 : rulesV2;
  const costAt = (army: readonly UnitKind[], specials: Setup["blueSpecial"], index: number) =>
    ruleset === version5 ? variantCost(army[index], specials?.[index]) : catalog[army[index]].cost;
  const peopleAt = (army: readonly UnitKind[], specials: Setup["blueSpecial"], index: number) =>
    ruleset === version5 && specials?.[index] ? specialRegiments[specials[index]!].people : catalog[army[index]].people;
  const nameAt = (army: readonly UnitKind[], specials: Setup["blueSpecial"], index: number) =>
    specials?.[index] ? specialRegiments[specials[index]!].name : catalog[army[index]].name;
  const spend = setup.blue.reduce((sum, _, index) => sum + costAt(setup.blue, setup.blueSpecial, index), 0);
  const personnel = setup.blue.reduce((sum, _, index) => sum + peopleAt(setup.blue, setup.blueSpecial, index), 0);
  const redPersonnel = enemy.red.reduce((sum, _, index) => sum + peopleAt(enemy.red, enemy.redSpecial, index), 0);
  const count = setup.blue.filter(artillery).length;
  const cap = Math.ceil(setup.size / 4);
  const replacing = draftSlot === undefined ? undefined : setup.blue[draftSlot];
  const legalSetup = validSetupForVersion(setup, ruleset);
  const mapName = setup.generated ? "Generated battlefield" : maps[setup.map ?? "crossroads"];
  const victory = { classic: "Hold the central objective", multiple: "Hold three strategic points", elimination: "Break the enemy army" }[setup.mode ?? "classic"];
  const blockFor = (kind: UnitKind, special?: SpecialRegimentId) => recruitBlock({
    cost: special ? specialRegiments[special].cost : catalog[kind].cost, isArtillery: artillery(kind),
    replacing: replacing ? { cost: variantCost(replacing, setup.blueSpecial?.[draftSlot!]), artillery: artillery(replacing) } : undefined,
    filled: setup.blue.length, size: setup.size, spend, budget: setup.budget, artilleryCount: count, cap,
  });
  // Every roster edit is undoable. Size and budget changes reset the history
  // because an older roster may not be legal under the new limits.
  const editArmy = (blue: UnitKind[], blueSpecial: Setup["blueSpecial"], text?: string) => {
    setHistory(pushHistory(history, { blue: setup.blue, blueSpecial: setup.blueSpecial }));
    setSetup({ ...setup, blue, blueSpecial });
    setDraftSlot(undefined);
    setNotice(text ? { text } : undefined);
  };
  const recruit = (kind: UnitKind, special?: SpecialRegimentId) => {
    const block = blockFor(kind, special);
    if (block) {
      setNotice({ text: block.detail, error: true });
      return;
    }
    const blueSpecial = [...(setup.blueSpecial ?? [])];
    if (replacing) blueSpecial[draftSlot!] = special ?? null;
    else blueSpecial.push(special ?? null);
    const name = special ? specialRegiments[special].name : catalog[kind].name;
    editArmy(replacing ? setup.blue.map((existing, index) => index === draftSlot ? kind : existing) : [...setup.blue, kind],
      entry.preview ? blueSpecial : setup.blueSpecial,
      replacing ? `Replaced ${nameAt(setup.blue, setup.blueSpecial, draftSlot!)} with ${name}.` : `Recruited ${name}.`);
  };
  const remove = (index: number) => editArmy(setup.blue.filter((_, i) => i !== index),
    setup.blueSpecial?.filter((_, i) => i !== index), `Removed ${nameAt(setup.blue, setup.blueSpecial, index)}.`);
  const undo = () => {
    const last = history.at(-1);
    if (!last) return;
    setHistory(history.slice(0, -1));
    setSetup({ ...setup, blue: last.blue, blueSpecial: last.blueSpecial });
    setDraftSlot(undefined);
    setNotice({ text: "Undid the last change." });
  };
  const complete = () => {
    const blue = completeArmy(setup.blue, setup.size, setup.budget, spend);
    const added = blue.length - setup.blue.length;
    if (!added) {
      setNotice({ text: setup.blue.length >= setup.size ? "Your army is already complete." : "Not enough crowns left for another regiment.", error: true });
      return;
    }
    editArmy(blue, entry.preview ? blue.map((_, index) => setup.blueSpecial?.[index] ?? null) : setup.blueSpecial,
      `Auto-complete recruited ${added} ${added === 1 ? "regiment" : "regiments"} within your crowns and artillery limit.`);
  };
  const changeSize = (size: Size) => {
    setDraftSlot(undefined); setNotice(undefined); setHistory([]);
    const base = quick(size, setup.difficulty);
    setSetup({ ...base, map: setup.map, generated: setup.generated, mode: setup.mode,
      ...(entry.preview ? { doctrine: setup.doctrine ?? "balanced", blueFaction: setup.blueFaction,
        redFaction: setup.redFaction, blueSpecial: automaticSpecial(base.blue, setup.blueFaction ?? "neutral", base.budget),
        redSpecial: automaticSpecial(base.red, setup.redFaction ?? "neutral", base.budget) } : {}) });
  };
  const quickSetup = () => {
    const base = quick(setup.size, setup.difficulty);
    const blueFaction = setup.blueFaction ?? "neutral", redFaction = setup.redFaction ?? "neutral";
    return { ...base, map: setup.map, generated: setup.generated, mode: setup.mode, blueFaction, redFaction,
      blueSpecial: automaticSpecial(base.blue, blueFaction, base.budget), redSpecial: automaticSpecial(base.red, redFaction, base.budget) };
  };
  const fieldChoices: { id: string; name: string; description: string; map: MapId; generated?: GeneratedBattlefield }[] = [
    { id: "crossroads", name: maps.crossroads, description: "An open crossing with woods on every flank.", map: "crossroads" },
    { id: "orchard", name: maps.orchard, description: "Orchards and marsh break up the line of advance.", map: "orchard" },
    ...(entry.preview ? [{ id: "generated", name: "Generated field", description: "Seeded countryside. Change the seed under Advanced options.",
      map: "crossroads" as MapId, generated: setup.generated ?? { seed: 1, archetype: "countryside" as Archetype } }] : []),
  ];
  const armyList = (army: readonly UnitKind[], specials: Setup["blueSpecial"]) => <ol className="muster-order">
    {army.map((kind, index) => <li key={index}><Portrait kind={kind} /><span>{nameAt(army, specials, index)}</span>
      <small><ClassIcon name={unitClass[kind]} />{unitClass[kind]}</small></li>)}
  </ol>;
  const blueFaction = factions[setup.blueFaction ?? "neutral"], redFaction = factions[setup.redFaction ?? "neutral"];
  const smallButton = "parchment-button parchment-button-small";
  const toolSummary = `${smallButton} parchment-button-secondary`;
  return <>
    {/* The one global header, identical to every other interior page. */}
    <ImperialHeader active="play"
      leaveMessage={custom && history.length > 0 ? "Your recruited army has not been saved. Leave recruitment?" : null}
      controls={<InterfaceModeToggle className="recruit-mode-toggle parchment-button parchment-button-small parchment-button-secondary" />} />
    <main className={custom ? "field-paper recruitment muster" : "field-paper recruitment battle-selection"}>
    {custom ? <header className="muster-header">
      <h1>Recruit an army</h1>
      <div className="muster-header-actions">
        {!entry.challenge && <button type="button" className={`${smallButton} parchment-button-secondary`} onClick={() => setCustom(false)}>Battle selection</button>}
        <button type="button" className={`${smallButton} parchment-button-secondary`} onClick={() => start(quick(4), "tutorial")}>Field Training</button>
        <button type="button" className={smallButton} onClick={() => start(quickSetup(), "quick")}>Quick Battle</button>
      </div>
    </header> : <>
      <PageHeading laurels eyebrow="Field Command" title="Select a battle" className="selection-heading">
        <p>Take a prepared army straight to the field, or choose the ground and recruit your own.</p>
      </PageHeading>
      <div className="selection-modes">
        <section className="selection-mode selection-quick" aria-labelledby="quick-battle-title">
          <div className="selection-copy">
            <p className="selection-recommendation">Recommended for your first battle</p>
            <h2 id="quick-battle-title">Quick Battle</h2>
            <p>Take a prepared army straight to deployment.</p>
            <button className="field-primary parchment-button parchment-button-primary parchment-button-large" data-hq-cue="deploy" onClick={() =>
              start(quickSetup(), "quick")}>March to deployment</button>
          </div>
        </section>
        <section className="selection-mode selection-custom" aria-labelledby="custom-battle-title">
          <div className="selection-copy">
            <h2 id="custom-battle-title">Custom Battle</h2>
            <p>Choose the battlefield and recruit your own army.</p>
            <button className="parchment-button parchment-button-large" aria-controls="custom-army" onClick={() => {
              setCustom(true); setCustomStage("field");
              requestAnimationFrame(() => document.getElementById("battle-size")?.focus());
            }}>Build a custom army</button>
          </div>
        </section>
      </div>
      <section className="selection-training" aria-labelledby="field-training-title">
        <span className="selection-training-seal" aria-hidden="true"><Icon name="manual" /></span>
        <div><h2 id="field-training-title">Field Training</h2><p>Learn to select formations, issue orders, and take the objective.</p></div>
        <button className="parchment-button" onClick={() => start(quick(4), "tutorial")}>Field Training</button>
      </section>
    </>}
    {entry.invalid && <p role="alert">This Field Command challenge is invalid. Choose a new battle below.</p>}
    <div id="custom-army" className="custom-army" data-stage={customStage} hidden={!custom}>
    {custom && <nav className="muster-steps" aria-label="Custom Battle stages">
      {(["field", "recruit", "review"] as const).map((stage, index) => <button key={stage} type="button"
        className="parchment-button muster-step" aria-current={customStage === stage ? "step" : undefined} onClick={() => setCustomStage(stage)}>
        <span className="muster-step-number" aria-hidden="true">{index + 1}</span>{{ field: "Battlefield", recruit: "Recruit", review: "Review & deploy" }[stage]}
      </button>)}
    </nav>}
    {custom && entry.challenge && setup === entry.challenge.setup && <p className="muster-challenge-note">Shared challenge &middot; Field Command {ruleset.split("-").at(-1)}. Editing the setup starts a new v3 battle.</p>}
    <section className="muster-panel muster-field army-settings" aria-labelledby="army-settings-title" hidden={customStage !== "field"}>
      <h2 id="army-settings-title">Choose the battlefield</h2>
      <div className="battlefield-choices" role="group" aria-label="Battlefield">
        {fieldChoices.map(choice => <button className="battlefield-choice" key={choice.id} type="button"
          aria-pressed={choice.generated ? !!setup.generated : !setup.generated && (setup.map ?? "crossroads") === choice.id}
          onClick={() => setSetup({ ...setup, map: choice.map, generated: choice.generated })}>
          <BattlefieldPreview size={setup.size} map={ruleset === version ? undefined : choice.map} generated={choice.generated} mode={setup.mode} />
          <strong>{choice.name}</strong><span>{choice.description}</span>
          <span className="terrain-tags">{terrainFeatures(setup.size, choice.map, choice.generated).map(feature =>
            <span key={feature.kind} data-kind={feature.kind} title={feature.effect}><b>{feature.label}</b> {feature.effect}</span>)}</span>
        </button>)}
      </div>
      {entry.preview && <div className="faction-banners" role="group" aria-label="Your faction">
        {Object.entries(factions).map(([id, faction]) => <button type="button" key={id} aria-pressed={(setup.blueFaction ?? "neutral") === id}
          onClick={() => { setHistory([]); setDraftSlot(undefined); setSetup({ ...setup, blueFaction: id as FactionId, blueSpecial: [] }); }}>
          <b style={{ borderColor: faction.color }}>{faction.sign}</b><span><strong>{faction.name}</strong><small>{faction.identity}</small></span>
        </button>)}
      </div>}
      {entry.preview && <p className="faction-identity">{blueFaction.name}: {blueFaction.advantage}; {blueFaction.drawback}.</p>}
      <div className="muster-conditions">
        <fieldset className="muster-choice"><legend>Army size</legend><div className="muster-segments">
          {sizes.map((size, index) => <button key={size} type="button" id={index === 0 ? "battle-size" : undefined}
            aria-pressed={setup.size === size} onClick={() => changeSize(size)}>{size} <small>regiments</small></button>)}
        </div></fieldset>
        <fieldset className="muster-choice"><legend>Opponent</legend><div className="muster-segments">
          {difficulties.map(item => <button key={item} type="button" aria-pressed={setup.difficulty === item}
            onClick={() => setSetup({ ...setup, difficulty: item })}>{item}</button>)}
        </div><small>{doctrine[setup.difficulty]}</small></fieldset>
        {entry.preview && <OpponentPicker className="muster-choice" policies={opponentPolicies} selectedId={opponentPolicy}
          onSelect={setOpponentPolicy} disabledReason={learnedReason} />}
        {entry.preview && <fieldset className="muster-choice"><legend>Victory condition</legend><div className="muster-segments">
          {([["classic", "Objective"], ["multiple", "Three points"], ["elimination", "Elimination"]] as const).map(([mode, label]) =>
            <button key={mode} type="button" aria-pressed={(setup.mode ?? "classic") === mode}
              onClick={() => setSetup({ ...setup, mode: mode as BattleMode })}>{label}</button>)}
        </div><small>{victory}.</small></fieldset>}
      </div>
      <details className="recruit-advanced" open={commander || undefined}><summary>Advanced options</summary><div>
        {entry.preview && <label>Opponent doctrine <select aria-label="Opponent doctrine" value={setup.doctrine ?? "balanced"}
          onChange={event => setSetup({ ...setup, doctrine: event.target.value as TacticalDoctrine })}>
          {(["aggressive", "balanced", "defensive"] as const).map(item => <option key={item} value={item}>{item}</option>)}
        </select></label>}
        {entry.preview && <label>Opponent faction <select aria-label="Opponent faction" value={setup.redFaction ?? "neutral"}
          onChange={event => {
            const redFaction = event.target.value as FactionId;
            setSetup({ ...setup, redFaction, redSpecial: automaticSpecial(setup.red, redFaction, setup.budget) });
          }}>
          {Object.entries(factions).map(([id, faction]) => <option key={id} value={id}>{faction.name}</option>)}
        </select></label>}
        <label>Crown budget <input aria-label="Crown budget" type="number" min={setup.size * 80} max={setup.size * 165} value={setup.budget}
          onChange={event => { const budget = +event.target.value;
            const red = draft("Bulwark", setup.size, budget);
            setHistory([]);
            setSetup({ ...setup, budget, red, redSpecial: automaticSpecial(red, setup.redFaction ?? "neutral", budget) }); }} /></label>
        {entry.preview && setup.generated && <>
          <label>Terrain <select aria-label="Terrain archetype" value={setup.generated.archetype}
            onChange={event => setSetup({ ...setup, generated: { ...setup.generated!, archetype: event.target.value as Archetype } })}>
            {archetypes.map(item => <option key={item} value={item}>{item}</option>)}
          </select></label>
          <label>Map seed <input aria-label="Map seed" type="number" min="0" max="4294967295" step="1"
            value={setup.generated.seed} onChange={event => {
              const seed = Number(event.target.value);
              if (Number.isInteger(seed) && seed >= 0 && seed <= 0xffffffff)
                setSetup({ ...setup, generated: { ...setup.generated!, seed } });
            }} /></label>
          <button type="button" className={`${smallButton} parchment-button-secondary`} onClick={() => setSetup({ ...setup, generated: { ...setup.generated!,
            seed: Math.floor(Math.random() * 0x100000000) } })}>Regenerate map</button>
        </>}
      </div></details>
      <div className="muster-stage-actions">
        <button type="button" className="parchment-button parchment-button-primary recruit-next" onClick={() => setCustomStage("recruit")}>Continue to recruitment</button>
      </div>
    </section>
    <div className="muster-recruit" hidden={customStage !== "recruit"}>
    <section className="muster-panel recruit-catalog" aria-labelledby="recruit-catalog-title">
      <div className="recruit-catalog-heading"><h2 id="recruit-catalog-title">Available regiments</h2>
        <p>{replacing ? `Replacing ${nameAt(setup.blue, setup.blueSpecial, draftSlot!)}. Choose its replacement, or select the slot again to cancel.`
          : setup.blue.length === setup.size ? "Your army is full. Select a regiment in your army to replace it."
            : "Click Recruit to add a regiment to the next open slot."}</p></div>
      <p className="mobile-army-summary">{setup.budget - spend} crowns left &middot; {setup.blue.length}/{setup.size} regiments &middot; <a href="#army-ledger">Your army</a></p>
      <div className="recruit-notice" data-error={notice?.error || undefined}>
        <span role="alert">{notice?.error ? notice.text : ""}</span>
        <span role="status">{notice && !notice.error ? notice.text : ""}</span>
      </div>
      <div className="recruit-tabs historical-tabs" role="tablist" aria-label="Regiment categories">
        {branches.map((branch, index) => <button key={branch.name} type="button" role="tab" id={`regiment-tab-${index}`}
          aria-selected={index === category} aria-controls={`regiment-panel-${index}`} tabIndex={index === category ? 0 : -1}
          onClick={() => setCategory(index)} onKeyDown={event => {
            const next = event.key === "ArrowRight" ? (index + 1) % branches.length
              : event.key === "ArrowLeft" ? (index + branches.length - 1) % branches.length
                : event.key === "Home" ? 0 : event.key === "End" ? branches.length - 1 : undefined;
            if (next === undefined) return;
            event.preventDefault();
            setCategory(next);
            document.getElementById(`regiment-tab-${next}`)?.focus();
          }}><ClassIcon name={branch.name as RecruitClass} />{branch.name}
          <small aria-hidden="true" title="Recruited">
            {setup.blue.filter(kind => unitClass[kind] === branch.name).length}</small></button>)}
      </div>
      {branches.map((branch, index) => <div key={branch.name} className="muster-units" role="tabpanel"
        id={`regiment-panel-${index}`} aria-labelledby={`regiment-tab-${index}`} hidden={index !== category}>
        {branch.units.map(kind => {
          const spec = catalog[kind], guide = regimentGuide[kind];
          return <UnitCard key={kind} kind={kind} unitClass={unitClass[kind]} replacing={!!replacing} commander={commander}
            block={blockFor(kind)} onRecruit={() => recruit(kind)}
            info={{ ...spec, role: guide.role, strength: guide.strength, weakness: guide.weakness }} />;
        })}
        {entry.preview && blueFaction.special && (() => {
          const id = blueFaction.special as SpecialRegimentId;
          const regiment = specialRegiments[id];
          if (!branch.units.includes(regiment.base)) return null;
          return <UnitCard key={id} kind={regiment.base} unitClass={unitClass[regiment.base]} replacing={!!replacing} commander={commander}
            block={blockFor(regiment.base, id)} onRecruit={() => recruit(regiment.base, id)}
            info={{ ...regiment, speed: catalog[regiment.base].speed, faction: factions[regiment.faction].name }} />;
        })()}
      </div>)}
    </section>
    <aside id="army-ledger" className="muster-ledger" aria-labelledby="army-ledger-title">
      <div className="muster-ledger-head"><h2 id="army-ledger-title">Your army</h2>
        {entry.preview && <b className="muster-banner" style={{ borderColor: blueFaction.color }} title={blueFaction.name}>{blueFaction.sign}</b>}</div>
      <div className="muster-treasury">
        <p><b>{setup.budget - spend}</b> crowns left <small>of {setup.budget}</small></p>
        <span className="muster-treasury-bar" aria-hidden="true"><span style={{ width: `${Math.min(100, spend / setup.budget * 100)}%` }} /></span>
        <ul className="recruit-limits" aria-label="Recruitment allowances">
          <li><b>{setup.blue.length}/{setup.size}</b> regiments</li>
          <li><b>{count}/{cap}</b> artillery</li>
          <li><b>{personnel}</b> men</li>
        </ul>
      </div>
      <ol className="muster-slots">{Array.from({ length: setup.size }, (_, index) => {
        const kind = setup.blue[index];
        if (!kind) return <li key={index} className="muster-slot muster-slot-empty"><span>Open slot</span></li>;
        const name = nameAt(setup.blue, setup.blueSpecial, index);
        return <li key={index} className="muster-slot">
          <button type="button" aria-pressed={draftSlot === index} title="Select to replace"
            onClick={() => { setDraftSlot(draftSlot === index ? undefined : index); setNotice(undefined); }}>
            <Portrait kind={kind} /><span>{index + 1}. {name}</span><small>{costAt(setup.blue, setup.blueSpecial, index)} crowns</small>
          </button>
          <button type="button" className="recruit-remove" aria-label={`Remove formation ${index + 1}: ${name}`} onClick={() => remove(index)}>&times;</button>
        </li>;
      })}</ol>
      <div className="muster-ledger-tools">
        <button type="button" className={`${smallButton} parchment-button-secondary`} disabled={!history.length} onClick={undo}>Undo</button>
        <button type="button" className={`${smallButton} parchment-button-secondary`} disabled={setup.blue.length >= setup.size} onClick={complete}
          title="Fill the open slots with a balanced mix you can afford">Auto-complete</button>
        <button type="button" className={`${smallButton} parchment-button-secondary`} disabled={!setup.blue.length}
          onClick={() => editArmy([], [], "Cleared your army.")}>Clear</button>
      </div>
      <div className="muster-presets" role="group" aria-label="Preset armies"><span>Presets</span>
        {Object.keys(presets).map(preset => <button key={preset} type="button" className={`${smallButton} parchment-button-secondary`} onClick={() => {
          const blue = draft(preset, setup.size, setup.budget);
          editArmy(blue, automaticSpecial(blue, setup.blueFaction ?? "neutral", setup.budget), `Loaded the ${preset} preset.`);
        }}>{preset}</button>)}
      </div>
      <div className="muster-stage-actions">
        {!legalSetup && <small className="muster-block">{setup.blue.length === 0 ? "Recruit at least one regiment." :
          "Keep your army within the crown budget and artillery limit."}</small>}
        <button type="button" className="parchment-button parchment-button-primary" onClick={() => setCustomStage("review")}>Review army</button>
      </div>
    </aside>
    </div>
    <section id="army-review" className="muster-panel muster-review" aria-labelledby="army-review-title" hidden={customStage !== "review"}>
      <header><h2 id="army-review-title">Order of battle</h2>
        <p className="review-battle-brief">{mapName} · {setup.size} formations per side · {setup.difficulty} opponent · {setup.mode ?? "classic"} victory</p></header>
      <div className="muster-review-grid">
        <section className="muster-side" data-side="blue" aria-labelledby="review-blue-title">
          <h3 id="review-blue-title">Your army</h3>
          <p>{entry.preview ? `${blueFaction.name} · ` : ""}{setup.blue.length} regiments · {personnel} men · {spend} of {setup.budget} crowns</p>
          {setup.blue.length ? armyList(setup.blue, setup.blueSpecial) : <p className="muster-block">No regiments recruited yet.</p>}
        </section>
        <figure className="muster-review-field">
          <BattlefieldPreview size={setup.size} map={ruleset === version ? undefined : setup.map ?? "crossroads"} generated={setup.generated} mode={setup.mode} />
          <figcaption><dl>
            <div><dt>Battlefield</dt><dd>{mapName}</dd></div>
            <div><dt>Victory</dt><dd>{victory}</dd></div>
            <div><dt>Opponent</dt><dd>{learnedPolicy && !learnedReason ? `${learnedPolicy.label}. ${learnedPolicy.description}`
              : `${setup.difficulty} general. ${doctrine[setup.difficulty]}`}</dd></div>
            <div><dt>Deployment</dt><dd>You deploy in the blue zone on the left; the enemy deploys on the right.</dd></div>
          </dl></figcaption>
        </figure>
        <section className="muster-side" data-side="red" aria-labelledby="review-red-title">
          <h3 id="review-red-title">Enemy army</h3>
          <p>{entry.preview ? `${redFaction.name} · ` : ""}{enemy.red.length} regiments · {redPersonnel} men</p>
          {armyList(enemy.red, enemy.redSpecial)}
        </section>
      </div>
      <footer className="muster-review-actions">
        {!legalSetup && <p className="muster-block" role="alert">{setup.blue.length === 0 ? "Recruit at least one regiment before you deploy." :
          "Keep your army within the crown budget and artillery limit before you deploy."}</p>}
        <button type="button" className="parchment-button parchment-button-secondary" onClick={() => setCustomStage("recruit")}>Back to recruitment</button>
        <button id="deploy-army" type="button" className="parchment-button parchment-button-primary parchment-button-large" data-hq-cue="deploy"
          disabled={!legalSetup} onClick={() => start(setup, "draft", ruleset)}>Deploy Army</button>
      </footer>
    </section>
    </div>
    <section className="recruit-tools" aria-label="Battle tools">
      <details className="field-presets"><summary className={toolSummary}>Saved armies</summary>
        <div className="field-actions"><label>Army name <input value={presetName} maxLength={32} onChange={event => setPresetName(event.target.value)} /></label>
          <button type="button" className={smallButton} disabled={!legalSetup || !presetName.trim()} onClick={() => {
            const name = presetName.trim();
            store([{ name, size: setup.size, budget: setup.budget, blue: [...setup.blue], version: ruleset,
              blueFaction: setup.blueFaction, blueSpecial: setup.blueSpecial?.slice() },
              ...saved.filter(item => item.name !== name)].slice(0, 12));
            setPresetName("");
          }}>Save Army</button>
          {saved.map(item => <span key={item.name} className="saved-army"><button type="button" className={`${smallButton} parchment-button-secondary`} onClick={() => {
            const red = draft("Bulwark", item.size, item.budget);
            setCustom(true); setCustomStage("recruit"); setDraftSlot(undefined); setHistory([]);
            setSetup({ ...setup, size: item.size, budget: item.budget,
              blue: [...item.blue], blueFaction: item.blueFaction ?? "neutral", blueSpecial: item.blueSpecial?.slice() ?? [],
              red, redSpecial: automaticSpecial(red, setup.redFaction ?? "neutral", item.budget) });
          }}>{item.name}</button><button type="button" className="recruit-remove" aria-label={`Delete ${item.name}`} onClick={() => store(saved.filter(other => other !== item))}>&times;</button></span>)}
        </div>
      </details>
      <details><summary className={toolSummary}>Battle challenges</summary><div className="field-actions">
        {challenges.map(challenge => <button type="button" className={`${smallButton} parchment-button-secondary`} title={challenge.brief} key={challenge.name}
          onClick={() => start(challenge.setup, "challenge")}>{challenge.name}</button>)}
      </div></details>
      <details open={location.hash === "#replay-upload"}><summary className={toolSummary}>Replay import</summary>
        <label className="field-import">Open Replay <input id="replay-upload" aria-label="Open Replay" type="file" accept=".json,application/json" onChange={async event => {
          const file = event.target.files?.[0]; event.target.value = "";
          if (!file) return;
          try { if (file.size > 24_000_000) throw new Error("Recording is too large.");
            const text = await file.text();
            setImported(entry.preview ? readAnyRecording(text).recording : readRecording(text)); setUploadError(""); setView("replay");
          } catch (error) { setUploadError(error instanceof Error ? error.message : "Unable to open recording."); }
        }}/></label>{uploadError && <p role="alert">{uploadError}</p>}
      </details>
    </section>
    <p className="recruit-legal"><a href="./?view=privacy">Privacy and analytics</a></p>
  </main>
  </>;
}

