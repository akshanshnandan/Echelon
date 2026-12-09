import { shareOrigin } from "../shareOrigin";
import { useEffect, useState } from "react";
import { artillery, catalog as catalogV1, budgetFor, draft, legalArmy, presets, sizes, type Size, type UnitKind } from "./catalog";
import { FieldAudio } from "./audio";
import { Battle } from "./Battle";
import { BattleRating } from "./BattleRating";
import { version, type Difficulty, type Setup } from "./field";
import { readRecording, report, type Recording } from "./recording";
import { Session } from "./session";
import { rulesV2, version2 } from "./rules-v2";
import { legalArmyV3, validSetupForVersion, version3 } from "./rules-v3";
import { doctrine } from "./commander-v2";
import { version4, type TacticalDoctrine } from "./rules-v4";
import { coordinatedCommander, stableMovement, version5 } from "./rules-v5";
import type { BattleMode } from "./rules-v5";
import { archetypes, type Archetype } from "./battlefield-generator";
import { automaticSpecial, factions, specialRegiments, validFactions, variantCost, type FactionId, type SpecialRegimentId } from "./factions";
import { maps } from "./terrain";
import { fieldPageView, fieldMetric } from "./telemetry";
import "../headquarters.css";
import { MenuAudio } from "../MenuAudio";
import { useInterfaceMode } from "../interfaceMode";
import { InterfaceModeToggle } from "../InterfaceModeSetting";
import "./field.css";
import "./player.css";
import "./battle40b.css";
import "./battle-selection.css";
import "./recruitment40b.css";
import { branches, FieldChart, Portrait } from "./PlayerManual";

const regimentGuide: Record<UnitKind, { role: string; strength: string; weakness: string }> = {
  line: { role: "Hold the front line", strength: "Fires volleys at approaching troops.", weakness: "Archers can shoot from farther away." },
  elite: { role: "Hold under pressure", strength: "Tougher than line infantry and starts with higher morale.", weakness: "Costs more and fires at a shorter range." },
  pike: { role: "Stop cavalry charges", strength: "Pikes are most effective when facing charging cavalry.", weakness: "Has to get close to fight." },
  archer: { role: "Shoot from behind your line", strength: "Outranges infantry volleys.", weakness: "Vulnerable when enemies close the distance." },
  light: { role: "Reach exposed sides quickly", strength: "The fastest regiment can swing around a slow line.", weakness: "Pikemen are dangerous from the front." },
  heavy: { role: "Charge exposed troops", strength: "Hits hard and has more staying power than light cavalry.", weakness: "Expensive, and frontal charges struggle against pikes." },
  field: { role: "Support the line with cannon fire", strength: "Moves and reloads faster than heavy artillery.", weakness: "Cannot fire on targets that are too close or from inside woods." },
  siege: { role: "Fire on distant formations", strength: "The longest attack range and the hardest cannon hit.", weakness: "Slow to move and reload, with a wide gap at close range." },
};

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
    return { challenge, invalid: query.has("challenge") && !challenge, quick: !query.has("challenge") && query.get("quick") === "1",
      preview: localPreview() };
  });
  const [setup, setSetup] = useState<Setup>(() => entry.challenge?.setup ??
    (entry.preview ? { ...quick(4), doctrine: "balanced", commander: coordinatedCommander, movement: stableMovement } : quick(4)));
  const [view, setView] = useState<"draft" | "battle" | "report" | "replay">(entry.quick ? "battle" : "draft");
  const [session, setSession] = useState<Session | undefined>(() => entry.quick ?
    new Session(setup, entry.preview ? version5 : version3) : undefined);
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
  const [customStage, setCustomStage] = useState<"field" | "recruit" | "review">("field");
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
  const start = (config: Setup, source = "draft", ruleset: Recording["version"] = entry.preview ? version5 : version3) => {
    if (ruleset === version5 && source !== "rematch" && config !== entry.challenge?.setup)
      config = { ...config, commander: coordinatedCommander, movement: stableMovement };
    if (ruleset === version4 || ruleset === version5) config = { ...config, doctrine: config.doctrine ?? setup.doctrine ?? "balanced" };
    fieldMetric(source === "rematch" ? "field_rematch" : "field_draft_completed", config, { source });
    if (source === "tutorial") fieldMetric("field_tutorial", config, { kind: "started" });
    setSetup(config); setDraftSlot(undefined); setNotice(undefined); setSession(new Session(config, ruleset)); setView("battle"); setTutorial(source === "tutorial"); setLink(""); setCopied(false); setImported(undefined);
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
    exitLabel={view === "replay" && !imported ? "Report" : "Draft"}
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
    return <main className="field-paper field-report dispatch-report">
      <header><p>{maps[summary.version === version ? "crossroads" : summary.setup.map ?? "crossroads"]} · After-action report</p><h1>{summary.result?.winner === "blue" ? "Victory" : summary.result?.winner === "red" ? "Defeat" : "Draw"}</h1>
        <p>{reason} · {summary.duration}s</p></header>
      <div className="field-actions">
        <button className="field-primary" onClick={() => start(setup, "rematch", session.recording.version)}>Rematch</button>
        <a href="./">Return to Menu</a>
        <button onClick={() => { setCustom(true); setView("draft"); }}>Edit Army</button><button onClick={() => setView("replay")}>Watch Replay</button>
        <button onClick={() => save("field-command-report.json", summary, 2)}>Download Report</button>
        <button onClick={() => { save("field-command-replay.json", session.recording); fieldMetric("replay_downloaded", session.field.setup); }}>Download Replay</button>
        <button onClick={() => void share()}>Share Challenge</button>
      </div>
      {link && <label>{copied ? "Challenge copied" : "Challenge link"} <input readOnly value={link} onFocus={event => event.target.select()} /></label>}
      <div className="field-summary">{summary.armies.map(army => <section key={army.side} className={`field-report-army ${army.side}`}>
        <h2>{army.side === "blue" ? "Your army" : "Opposing army"}</h2>
        <div className="field-personnel" role="img" aria-label={`${army.survivors} fit, ${army.wounded} wounded, ${army.killed} killed`}>
          <span style={{ flex: army.survivors }} /><span style={{ flex: army.wounded }} /><span style={{ flex: army.killed }} />
        </div>
        <dl>{Object.entries(army).filter(([key]) => key !== "side" && key !== "inflicted").map(([key, value]) =>
          <div key={key}><dt>{({ controlSeconds: "Objective control (s)", enemyKilled: "Enemy killed", enemyWounded: "Enemy wounded", survivors: "Fit survivors" } as Record<string, string>)[key] ?? key}</dt><dd>{value}</dd></div>)}</dl>
      </section>)}</div>
      <div className="field-table"><table><caption>Formation performance</caption><thead><tr>
        {["Formation", "Start", "Killed", "Wounded", "Fit", "Enemy killed", "Enemy wounded", "Shots", "Routes", "Rallies", "Status"].map(label => <th key={label}>{label}</th>)}
      </tr></thead><tbody>{summary.formations.map(unit => <tr key={unit.id}>
        <th scope="row"><Portrait kind={session.field.frame.units[unit.id].kind} />{unit.side} &middot; {unit.unit}</th><td>{unit.starting}</td><td>{unit.killed}</td><td>{unit.wounded}</td><td>{unit.survivors}</td>
        <td>{unit.inflictedKilled}</td><td>{unit.inflictedWounded}</td><td>{unit.ammunition}</td><td>{unit.routes}</td><td>{unit.rallies}</td>
        <td>{unit.destroyed ? "Destroyed" : unit.routing ? "Routing" : "In formation"}</td>
      </tr>)}</tbody></table></div>
      <BattleRating sent={ratedSessions.has(session)} onSent={() => { ratedSessions.add(session); refreshRating(n => n + 1); }} />
    </main>;
  }

  const ruleset = setup === entry.challenge?.setup ? entry.challenge.version : entry.preview ? version5 : version3;
  const catalog = ruleset === version ? catalogV1 : rulesV2;
  const spend = setup.blue.reduce((sum, kind, index) => sum + (ruleset === version5 ?
    variantCost(kind, setup.blueSpecial?.[index]) : catalog[kind].cost), 0);
  const personnel = setup.blue.reduce((sum, kind, index) => sum + (ruleset === version5 && setup.blueSpecial?.[index] ?
    specialRegiments[setup.blueSpecial[index]!].people : catalog[kind].people), 0);
  const count = setup.blue.filter(artillery).length;
  const cap = Math.ceil(setup.size / 4);
  const replacing = draftSlot === undefined ? undefined : setup.blue[draftSlot];
  const legalSetup = validSetupForVersion(setup, ruleset);
  const recruitLimit = (kind: UnitKind, special?: SpecialRegimentId) => {
    const nextCost = spend + (special ? specialRegiments[special].cost : catalog[kind].cost) -
      (replacing ? variantCost(replacing, setup.blueSpecial?.[draftSlot!]) : 0);
    const nextArtillery = count + Number(artillery(kind)) - Number(!!replacing && artillery(replacing));
    if (!replacing && setup.blue.length >= setup.size) return "Your roster is full. Remove a regiment or select its roster slot to replace it.";
    if (nextCost > setup.budget) return `You need ${nextCost - setup.budget} more crowns for this regiment.`;
    if (nextArtillery > cap) return `Artillery limit reached (${cap}). Remove or replace an artillery regiment.`;
    return "";
  };
  const recruit = (kind: UnitKind, special?: SpecialRegimentId) => {
    const reason = recruitLimit(kind, special);
    if (reason) {
      setNotice({ text: reason, error: true });
      return;
    }
    const blueSpecial = [...(setup.blueSpecial ?? [])];
    if (replacing) blueSpecial[draftSlot!] = special ?? null;
    else blueSpecial.push(special ?? null);
    setSetup({ ...setup, blue: replacing ? setup.blue.map((existing, index) => index === draftSlot ? kind : existing) : [...setup.blue, kind],
      ...(entry.preview ? { blueSpecial } : {}) });
    setDraftSlot(undefined);
    const name = special ? specialRegiments[special].name : catalog[kind].name;
    setNotice({ text: replacing ? `Replaced ${catalog[replacing].name} with ${name}.` : `Added ${name}.` });
  };
  const quickSetup = () => {
    const base = quick(setup.size, setup.difficulty);
    const blueFaction = setup.blueFaction ?? "neutral", redFaction = setup.redFaction ?? "neutral";
    return { ...base, map: setup.map, generated: setup.generated, mode: setup.mode, blueFaction, redFaction,
      blueSpecial: automaticSpecial(base.blue, blueFaction, base.budget), redSpecial: automaticSpecial(base.red, redFaction, base.budget) };
  };
  return <main className={custom ? "field-paper recruitment" : "field-paper recruitment battle-selection"}>
    <nav className="recruit-navigation" aria-label="Echelon navigation">
      <a className="field-brand" href="./" aria-label="Echelon home">Echelon</a><MenuAudio /><InterfaceModeToggle className="recruit-mode-toggle" /><a href="./?view=lab&amp;tab=experiments">Research Laboratory</a>
      <a href="./?view=privacy">Privacy and analytics</a>
    </nav>
    {custom ? <header className="army-entry army-entry-compact">
      <h1>Recruit an army</h1>
      <div className="field-actions">
        {!entry.challenge && <button onClick={() => setCustom(false)}>Army options</button>}
        <button onClick={() => start(quickSetup(), "quick")}>Quick Battle</button>
      </div>
      <button onClick={() => start(quick(4), "tutorial")}>Field Training</button>
    </header> : <>
      <header className="selection-heading"><h1>Select a battle</h1></header>
      <div className="selection-modes">
        <section className="selection-mode selection-quick" aria-labelledby="quick-battle-title">
          <div className="selection-copy">
            <p className="selection-recommendation">Recommended for your first battle</p>
            <h2 id="quick-battle-title">Quick Battle</h2>
            <p>Take a prepared army straight to deployment.</p>
            <button className="field-primary" data-hq-cue="deploy" onClick={() =>
              start(quickSetup(), "quick")}>Quick Battle</button>
          </div>
        </section>
        <section className="selection-mode selection-custom" aria-labelledby="custom-battle-title">
          <div className="selection-copy">
            <h2 id="custom-battle-title">Custom Battle</h2>
            <p>Choose the battlefield and recruit your own army.</p>
            <button aria-controls="custom-army" onClick={() => {
              setCustom(true);
              requestAnimationFrame(() => document.getElementById("battle-size")?.focus());
            }}>Build a custom army</button>
          </div>
        </section>
      </div>
      <section className="selection-training" aria-labelledby="field-training-title">
        <div><h2 id="field-training-title">Field Training</h2><p>Learn to select formations, issue orders, and take the objective.</p></div>
        <button onClick={() => start(quick(4), "tutorial")}>Field Training</button>
      </section>
    </>}
    {entry.invalid && <p role="alert">This Field Command challenge is invalid. Choose a new battle below.</p>}
    <div id="custom-army" className="custom-army" data-stage={entry.preview ? customStage : undefined} hidden={!custom}>
    {custom && entry.preview && <nav className="recruit-steps" aria-label="Custom Battle stages">
      <button className="parchment-button" aria-current={customStage === "field" ? "step" : undefined} onClick={() => setCustomStage("field")}>Battlefield</button>
      <button className="parchment-button" aria-current={customStage === "recruit" ? "step" : undefined} onClick={() => setCustomStage("recruit")}>Recruit</button>
      <button className="parchment-button" aria-current={customStage === "review" ? "step" : undefined} onClick={() => setCustomStage("review")}>Review &amp; deploy</button>
    </nav>}
    <div className="army-builder">
    <section className="army-settings" aria-labelledby="army-settings-title">
      <h2 id="army-settings-title">Choose the battlefield</h2>
      <div className="battlefield-choices" role="group" aria-label="Battlefield">
        {Object.entries(maps).map(([id, name]) => <button className="battlefield-choice" key={id}
          type="button" aria-pressed={!setup.generated && (setup.map ?? "crossroads") === id}
          onClick={() => setSetup({ ...setup, map: id as Setup["map"], generated: undefined })}>
          <FieldChart size={setup.size} map={id as Setup["map"]} mode={setup.mode} />
          <strong>{name}</strong><span>{id === "crossroads" ? "Open crossing, woods on the flanks" : "Orchards and broken ground"}</span>
          <small>Classic objective, strategic points, or elimination</small>
        </button>)}
        {entry.preview && <button className="battlefield-choice" type="button" aria-pressed={!!setup.generated}
          onClick={() => setSetup({ ...setup, map: "crossroads", generated: { seed: 1, archetype: "countryside" } })}>
          <FieldChart size={setup.size} map="crossroads" generated={setup.generated ?? { seed: 1, archetype: "countryside" }} mode={setup.mode} />
          <strong>Generated field</strong><span>Seeded countryside terrain</span><small>Custom conditions available</small>
        </button>}
      </div>
      {entry.preview && <div className="faction-banners" role="group" aria-label="Your faction">
        {Object.entries(factions).map(([id, faction]) => <button type="button" key={id} aria-pressed={(setup.blueFaction ?? "neutral") === id}
          onClick={() => setSetup({ ...setup, blueFaction: id as FactionId, blueSpecial: [] })}>
          <b style={{ borderColor: faction.color }}>{faction.sign}</b><span><strong>{faction.name}</strong><small>{faction.identity}</small></span>
        </button>)}
      </div>}
      <div className="recruit-conditions">
        {entry.preview && <p role="status">V2 tactical rules · verified replay compatible</p>}
        <label>Formation limit <select id="battle-size" aria-label="Battle size" value={setup.size} onChange={event => {
          setDraftSlot(undefined); setNotice(undefined);
          const base = quick(+event.target.value as Size, setup.difficulty);
          setSetup({ ...base, map: setup.map, generated: setup.generated, mode: setup.mode,
            ...(entry.preview ? { doctrine: setup.doctrine ?? "balanced", blueFaction: setup.blueFaction,
              redFaction: setup.redFaction, blueSpecial: automaticSpecial(base.blue, setup.blueFaction ?? "neutral", base.budget),
              redSpecial: automaticSpecial(base.red, setup.redFaction ?? "neutral", base.budget) } : {}) });
        }}>{sizes.map(size => <option key={size} value={size}>{size} per side</option>)}</select></label>
        <label>Opponent <select value={setup.difficulty} onChange={event => setSetup({ ...setup, difficulty: event.target.value as Difficulty })}>
          {difficulties.map(item => <option key={item}>{item}</option>)}</select></label>
        <details className="recruit-advanced" open={!entry.preview || commander ? true : undefined}><summary>Advanced options</summary><div>
        {entry.preview && <label>Opponent doctrine <select aria-label="Opponent doctrine" value={setup.doctrine ?? "balanced"}
          onChange={event => setSetup({ ...setup, doctrine: event.target.value as TacticalDoctrine })}>
          {(["aggressive", "balanced", "defensive"] as const).map(item => <option key={item} value={item}>{item}</option>)}
        </select></label>}
        {entry.preview && <>
          <label>Your faction <select aria-label="Your faction" value={setup.blueFaction ?? "neutral"}
            onChange={event => setSetup({ ...setup, blueFaction: event.target.value as FactionId, blueSpecial: [] })}>
            {Object.entries(factions).map(([id, faction]) => <option key={id} value={id}>{faction.name}</option>)}
          </select></label>
          <label>Opponent faction <select aria-label="Opponent faction" value={setup.redFaction ?? "neutral"}
            onChange={event => {
              const redFaction = event.target.value as FactionId;
              setSetup({ ...setup, redFaction, redSpecial: automaticSpecial(setup.red, redFaction, setup.budget) });
            }}>
            {Object.entries(factions).map(([id, faction]) => <option key={id} value={id}>{faction.name}</option>)}
          </select></label>
          <small className="faction-identity" style={{ color: factions[setup.blueFaction ?? "neutral"].color }}>
            {factions[setup.blueFaction ?? "neutral"].sign} · {factions[setup.blueFaction ?? "neutral"].identity}{" "}
            {factions[setup.blueFaction ?? "neutral"].advantage}; {factions[setup.blueFaction ?? "neutral"].drawback}.
          </small>
        </>}
        {entry.preview && <label>Victory mode <select aria-label="Victory mode" value={setup.mode ?? "classic"}
          onChange={event => setSetup({ ...setup, mode: event.target.value as BattleMode })}>
          <option value="classic">Classic objective</option>
          <option value="multiple">Three strategic points</option>
          <option value="elimination">Elimination</option>
        </select></label>}
        <label>Battlefield <select aria-label="Battle map" value={setup.generated ? "generated" : setup.map ?? "crossroads"} onChange={event =>
          setSetup(event.target.value === "generated" ? { ...setup, map: "crossroads", generated: { seed: 1, archetype: "countryside" } } :
            { ...setup, map: event.target.value as Setup["map"], generated: undefined })}>
          {Object.entries(maps).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          {entry.preview && <option value="generated">Generated battlefield</option>}
        </select></label>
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
          <button type="button" onClick={() => setSetup({ ...setup, generated: { ...setup.generated!,
            seed: Math.floor(Math.random() * 0x100000000) } })}>Regenerate map</button>
        </>}
        </div></details>
        <span><strong>{setup.budget}</strong> crowns budget</span>
        <small>{doctrine[setup.difficulty]}</small>
      </div>
      <details className="army-map-preview" open={setup.generated ? true : undefined}><summary>Battlefield preview</summary>
        <FieldChart size={setup.size} map={ruleset === version ? undefined : setup.map ?? "crossroads"} generated={setup.generated} mode={setup.mode} />
      </details>
      {entry.challenge && setup === entry.challenge.setup && <p>Shared challenge &middot; Field Command {ruleset.split("-").at(-1)}. Editing the setup starts a new v3 battle.</p>}
      {entry.preview && <button className="parchment-button parchment-button-primary recruit-next" onClick={() => setCustomStage("recruit")}>Continue to recruitment</button>}
    </section>
    <section className="recruit-catalog" aria-labelledby="recruit-catalog-title">
      <div className="recruit-catalog-heading"><h2 id="recruit-catalog-title">Available regiments</h2>
        <p>{replacing ? `Replacing ${catalog[replacing].name}. Choose its replacement.`
          : setup.blue.length === setup.size ? "Roster full. Select a filled slot to replace it, or remove a regiment to make room."
            : "Adding to your army. Choose a regiment to fill the next open slot."}</p></div>
      <div className="recruit-feedback">
        <p className="mobile-army-summary">{setup.budget - spend} crowns left &middot; {setup.size - setup.blue.length} slots open &middot; {cap - count} artillery left &middot; <a href="#army-review">Review army</a></p>
        <div className="recruit-notice" data-error={notice?.error || undefined}>
          <span role="alert">{notice?.error ? notice.text : ""}</span>
          <span role="status">{notice && !notice.error ? notice.text : ""}</span>
        </div>
      </div>
      <div className="recruit-tabs" role="tablist" aria-label="Regiment categories">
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
          }}>{branch.name}</button>)}
      </div>
      {branches.map((branch, index) => <div key={branch.name} className="recruit-card-row" role="tabpanel"
        id={`regiment-panel-${index}`} aria-labelledby={`regiment-tab-${index}`} hidden={index !== category}>
        {branch.units.map(kind => {
          const spec = catalog[kind], guide = regimentGuide[kind];
          return <article className="recruit-card" key={kind}>
            <Portrait kind={kind} />
            <div className="regiment-card-content">
              <h3>{spec.name}</h3>
              <p><strong>{guide.role}</strong></p>
              <p>{guide.strength} {guide.weakness}</p>
              <button aria-label={`${replacing ? "Replace with" : "Add"} ${spec.name}, ${spec.role}, ${spec.cost} crowns`}
                onClick={() => recruit(kind)}>{replacing ? "Replace" : "Add"} &middot; {spec.cost} crowns</button>
              <details open={commander || undefined}><summary>Regiment statistics</summary>
                <p>{spec.people} personnel &middot; {spec.morale} morale &middot; {spec.range} range &middot; {spec.cooldown}s reload
                  &middot; {spec.ammo ? `${spec.ammo} ammunition` : "Melee"} &middot; {spec.health} toughness &middot; {spec.speed} pace</p>
              </details>
            </div>
          </article>;
        })}
        {entry.preview && factions[setup.blueFaction ?? "neutral"].special && (() => {
          const id = factions[setup.blueFaction ?? "neutral"].special as SpecialRegimentId;
          const regiment = specialRegiments[id];
          if (!branch.units.includes(regiment.base)) return null;
          return <article className="recruit-card recruit-special" key={id}>
            <Portrait kind={regiment.base} />
            <div className="regiment-card-content">
              <h3>{regiment.name}</h3><p><strong>{regiment.role}</strong></p>
              <p>{regiment.strength} {regiment.weakness}</p>
              <button onClick={() => recruit(regiment.base, id)}>
                {replacing ? "Replace" : "Add"} · {regiment.cost} crowns</button>
              <small>{factions[regiment.faction].name} · {regiment.people} personnel · {regiment.morale} morale</small>
            </div>
          </article>;
        })()}
      </div>)}
    </section>
    </div>
    <section id="army-review" className="recruit-roster" aria-label="Army roster">
      {customStage === "review" && <p className="review-battle-brief">{setup.generated ? "Generated battlefield" : maps[setup.map ?? "crossroads"]} · {setup.size} formations per side · {setup.difficulty} opponent · {setup.mode ?? "classic"} victory</p>}
      <div className="recruit-roster-header"><h2>Review your army</h2><div className="recruit-presets">
        {Object.keys(presets).map(preset => <button key={preset} onClick={() => {setDraftSlot(undefined); const blue = draft(preset, setup.size, setup.budget);
          setSetup({ ...setup, blue, blueSpecial: automaticSpecial(blue, setup.blueFaction ?? "neutral", setup.budget) });}}>{preset}</button>)}
        <button onClick={() => {setDraftSlot(undefined); setSetup({ ...setup, blue: [], blueSpecial: [] });}}>Clear</button>
      </div></div>
        <div className="recruit-limits" role="group" aria-label="Remaining recruitment allowances">
          <span><b>{setup.budget - spend}</b> crowns left</span>
          <span><b>{setup.size - setup.blue.length}</b> formation {setup.size - setup.blue.length === 1 ? "slot" : "slots"} open</span>
          <span><b>{cap - count}</b> artillery {cap - count === 1 ? "slot" : "slots"} left</span>
        </div>
      <p>{setup.blue.length} friendly vs {setup.red.length} opposing formations</p>
      <div className="recruit-lineup">{Array.from({ length: setup.size }, (_, index) => {
        const kind = setup.blue[index];
        return kind ? <div key={index} className="recruit-slot">
          <button aria-pressed={draftSlot === index} onClick={() => { setDraftSlot(draftSlot === index ? undefined : index); setNotice(undefined); }}>
            <Portrait kind={kind} /><span>{index + 1}. {setup.blueSpecial?.[index] ? specialRegiments[setup.blueSpecial[index]!].name : catalog[kind].name}</span>
          </button>
          <button className="recruit-remove" aria-label={`Remove formation ${index + 1}: ${catalog[kind].name}`}
            onClick={() => { setDraftSlot(undefined); setSetup({ ...setup, blue: setup.blue.filter((_, i) => i !== index),
              blueSpecial: setup.blueSpecial?.filter((_, i) => i !== index) }); setNotice({ text: `Removed ${catalog[kind].name}.` }); }}>&times;</button>
        </div> : <div key={index} className="recruit-slot recruit-empty">Slot {index + 1}</div>;
      })}</div>
      <div className="recruit-roster-footer">
        <span aria-live="polite"><b>{setup.blue.length}/{setup.size}</b> formations &middot; <b>{personnel}</b> personnel &middot; <b>{setup.budget - spend}</b> crowns left &middot; <b>{count}/{cap}</b> artillery</span>
        {entry.preview && customStage === "recruit" && <button className="parchment-button parchment-button-primary" onClick={() => setCustomStage("review")}>Review army</button>}
        {entry.preview && customStage === "review" && <button className="parchment-button" onClick={() => setCustomStage("recruit")}>Back to recruitment</button>}
        <button id="deploy-army" className="field-primary" data-hq-cue="deploy" disabled={!legalSetup} onClick={() =>
          start(setup, "draft", ruleset)} hidden={entry.preview && customStage !== "review"}>Deploy Army</button>
      </div>
      {!legalSetup && <small>{setup.blue.length === 0 ? "Recruit at least one formation." :
        "Keep both armies within the crown budget and artillery limit."}</small>}
    </section>
    </div>
    <section className="recruit-tools" aria-label="Battle tools">
      <details className="field-presets"><summary>Saved armies</summary>
        <div className="field-actions"><label>Preset name <input value={presetName} maxLength={32} onChange={event => setPresetName(event.target.value)} /></label>
          <button disabled={!legalSetup || !presetName.trim()} onClick={() => {
            const name = presetName.trim();
            store([{ name, size: setup.size, budget: setup.budget, blue: [...setup.blue], version: ruleset,
              blueFaction: setup.blueFaction, blueSpecial: setup.blueSpecial?.slice() },
              ...saved.filter(item => item.name !== name)].slice(0, 12));
            setPresetName("");
          }}>Save Army</button>
          {saved.map(item => <span key={item.name}><button onClick={() => {
            const red = draft("Bulwark", item.size, item.budget);
            setCustom(true); setDraftSlot(undefined); setSetup({ ...setup, size: item.size, budget: item.budget,
              blue: [...item.blue], blueFaction: item.blueFaction ?? "neutral", blueSpecial: item.blueSpecial?.slice() ?? [],
              red, redSpecial: automaticSpecial(red, setup.redFaction ?? "neutral", item.budget) });
          }}>{item.name}</button><button aria-label={`Delete ${item.name}`} onClick={() => store(saved.filter(other => other !== item))}>&times;</button></span>)}
        </div>
      </details>
      <details><summary>Advanced setup</summary><label>Budget <input type="number" min={setup.size * 80} max={setup.size * 165} value={setup.budget}
        onChange={event => { setCustom(true); const budget = +event.target.value;
          const red = draft("Bulwark", setup.size, budget);
          setSetup({ ...setup, budget, red, redSpecial: automaticSpecial(red, setup.redFaction ?? "neutral", budget) }); }} /></label></details>
      <details><summary>Battle challenges</summary><div className="field-actions">
        {challenges.map(challenge => <button title={challenge.brief} key={challenge.name} onClick={() => start(challenge.setup, "challenge")}>{challenge.name}</button>)}
      </div></details>
      <details open={location.hash === "#replay-upload"}><summary>Replay import</summary>
        <label className="field-import">Open Replay <input id="replay-upload" aria-label="Open Replay" type="file" accept=".json,application/json" onChange={async event => {
          const file = event.target.files?.[0]; event.target.value = "";
          if (!file) return;
          try { if (file.size > 24_000_000) throw new Error("Recording is too large.");
            setImported(readRecording(await file.text())); setUploadError(""); setView("replay");
          } catch (error) { setUploadError(error instanceof Error ? error.message : "Unable to open recording."); }
        }}/></label>{uploadError && <p role="alert">{uploadError}</p>}
      </details>
    </section>
  </main>;
}
