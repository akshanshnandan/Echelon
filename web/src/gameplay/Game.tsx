import { useEffect, useState } from "react";
import { artillery, budgetFor, draft, legalArmy, presets, sizes, type Size, type UnitKind } from "./catalog";
import { FieldAudio } from "./audio";
import { Battle } from "./Battle";
import { BattleRating } from "./BattleRating";
import { validSetup, version, type Difficulty, type Setup } from "./field";
import { readRecording, report, type Recording } from "./recording";
import { Session } from "./session";
import { rulesV2 as catalog, version2 } from "./rules-v2";
import { doctrine } from "./commander-v2";
import { maps } from "./terrain";
import { fieldMetric } from "./telemetry";
import "../headquarters.css";
import { MenuAudio } from "../MenuAudio";
import "./field.css";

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
    return (value.version === version || value.version === version2) && validSetup(value.setup) &&
      (!value.setup.map || Object.hasOwn(maps, value.setup.map)) ? { setup: value.setup, version: value.version } : null;
  } catch { return null; }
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
    return { challenge, invalid: query.has("challenge") && !challenge, quick: !query.has("challenge") && query.get("quick") === "1" };
  });
  const [setup, setSetup] = useState(() => entry.challenge?.setup ?? quick(4));
  const [view, setView] = useState<"draft" | "battle" | "report" | "replay">(entry.quick ? "battle" : "draft");
  const [session, setSession] = useState<Session | undefined>(() => entry.quick ? new Session(setup, version2) : undefined);
  const [imported, setImported] = useState<Recording>();
  const [uploadError, setUploadError] = useState("");
  const [tutorial, setTutorial] = useState(false);
  const [link, setLink] = useState("");
  const [copied, setCopied] = useState(false);
  const [audio] = useState(() => new FieldAudio());
  const [presetName, setPresetName] = useState("");
  const [draftSlot, setDraftSlot] = useState<number>();
  const [ratedSessions] = useState(() => new WeakSet<Session>());
  const [, refreshRating] = useState(0);
  const [saved, setSaved] = useState<{ name: string; size: Size; budget: number; blue: UnitKind[] }[]>(() => {
    try {
      const value = JSON.parse(localStorage.getItem("field-armies") ?? "[]");
      return Array.isArray(value) ? value.filter(item => item && typeof item.name === "string" && sizes.includes(item.size)
        && Number.isInteger(item.budget) && item.budget >= item.size * 80 && item.budget <= item.size * 165
        && legalArmy(item.blue, item.size, item.budget)).slice(0, 12) : [];
    } catch { return []; }
  });
  function store(next: typeof saved) {
    localStorage.setItem("field-armies", JSON.stringify(next));
    setSaved(next);
  }
  useEffect(() => () => audio.close(), [audio]);
  useEffect(() => { if (entry.quick) fieldMetric("field_draft_completed", quick(4), { source: "quick" }); }, [entry.quick]);
  const start = (config: Setup, source = "draft", ruleset: Recording["version"] = version2) => {
    fieldMetric(source === "rematch" ? "field_rematch" : "field_draft_completed", config, { source });
    if (source === "tutorial") fieldMetric("field_tutorial", config, { kind: "started" });
    setSetup(config); setDraftSlot(undefined); setSession(new Session(config, ruleset)); setView("battle"); setTutorial(source === "tutorial"); setLink(""); setCopied(false); setImported(undefined);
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
    const share = async () => {
      const url = new URL(location.href);
      url.searchParams.delete("quick");
      url.hash = "";
      url.searchParams.set("challenge", btoa(JSON.stringify({ version: session.recording.version, setup: session.field.setup })));
      setLink(url.href);
      try { await navigator.clipboard.writeText(url.href); setCopied(true); } catch { setCopied(false); }
    };
    return <main className="field-paper field-report">
      <header><p>{maps[summary.setup.map ?? "crossroads"]} · After-action report</p><h1>{summary.result?.winner === "blue" ? "Victory" : summary.result?.winner === "red" ? "Defeat" : "Draw"}</h1>
        <p>{summary.result?.reason} · {summary.duration}s</p></header>
      <div className="field-actions">
        <button className="field-primary" onClick={() => start(setup, "rematch", session.recording.version)}>Rematch</button>
        <button onClick={() => setView("draft")}>Edit Army</button><button onClick={() => setView("replay")}>Watch Replay</button>
        <button onClick={() => save("field-command-report.json", summary, 2)}>Download Report</button>
        <button onClick={() => save("field-command-replay.json", session.recording)}>Download Replay</button>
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
        <th>{unit.side} · {unit.unit}</th><td>{unit.starting}</td><td>{unit.killed}</td><td>{unit.wounded}</td><td>{unit.survivors}</td>
        <td>{unit.inflictedKilled}</td><td>{unit.inflictedWounded}</td><td>{unit.ammunition}</td><td>{unit.routes}</td><td>{unit.rallies}</td>
        <td>{unit.destroyed ? "Destroyed" : unit.routing ? "Routing" : "In formation"}</td>
      </tr>)}</tbody></table></div>
      <BattleRating sent={ratedSessions.has(session)} onSent={() => { ratedSessions.add(session); refreshRating(n => n + 1); }} />
    </main>;
  }

  const spend = setup.blue.reduce((sum, kind) => sum + catalog[kind].cost, 0);
  const personnel = setup.blue.reduce((sum, kind) => sum + catalog[kind].people, 0);
  const count = setup.blue.filter(artillery).length;
  const cap = Math.ceil(setup.size / 4);
  const legal = legalArmy(setup.blue, setup.size, setup.budget);
  const replacing = draftSlot === undefined ? undefined : setup.blue[draftSlot];
  return <main className="field-paper field-headquarters">
    <header>
      <nav className="field-actions field-links" aria-label="Echelon navigation">
        <a className="field-brand" href="./">Echelon</a>
        <MenuAudio />
        <a href="./?view=lab&amp;tab=experiments">Research Laboratory</a>
        <a href="./?view=privacy">Privacy and analytics</a>
      </nav>
      <h1>Field Command</h1>
      <p>Choose a battlefield, muster your army, and take command against a scripted opponent.</p>
    </header>
    {entry.invalid && <p role="alert">This Field Command challenge is invalid. Start a new battle below.</p>}
    {entry.challenge?.version === version && setup === entry.challenge.setup && <p>Shared challenge · Field Command v1</p>}
    <div className="field-actions field-missions">
      <button className="field-primary" onClick={() => start({ ...quick(setup.size, setup.difficulty), map: setup.map }, "quick")}>Quick Battle</button>
      <button onClick={() => start(quick(4), "tutorial")}>Field Training</button>

    </div>
    <section className="field-draft">
      <h2>Draft your army</h2>
      <div className="field-briefing">
        <div className="field-orders">
          <div className="field-actions">
            <label>Size <select aria-label="Battle size" value={setup.size} onChange={event => {
              setDraftSlot(undefined);
              setSetup({ ...quick(+event.target.value as Size, setup.difficulty), map: setup.map });
            }}>
              {sizes.map(size => <option key={size} value={size}>{size}v{size}</option>)}</select></label>
            <label>Opponent <select value={setup.difficulty} onChange={event => setSetup({ ...setup, difficulty: event.target.value as Difficulty })}>
              {difficulties.map(item => <option key={item}>{item}</option>)}</select></label>
            <label>Map <select aria-label="Battle map" value={setup.map ?? "crossroads"} onChange={event => setSetup({ ...setup, map: event.target.value as Setup["map"] })}>
              {Object.entries(maps).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
            <label>Budget <input type="number" min={setup.size * 80} max={setup.size * 165} value={setup.budget} onChange={event => {
              const budget = +event.target.value;
              setSetup({ ...setup, budget, red: draft("Bulwark", setup.size, budget) });
            }}/></label>
            {Object.keys(presets).map(preset => <button key={preset} onClick={() => { setDraftSlot(undefined); setSetup({ ...setup, blue: draft(preset, setup.size, setup.budget) }); }}>{preset}</button>)}
            <button onClick={() => { setDraftSlot(undefined); setSetup({ ...setup, blue: [] }); }}>Clear</button>
          </div>
          <p>{doctrine[setup.difficulty]}</p>
        </div>
        <div className="field-recruitment">
          <div className="field-muster" aria-live="polite">
            <span><b>{setup.blue.length}/{setup.size}</b> formations</span><span><b>{personnel}</b> personnel</span>
            <span><b>{setup.budget - spend}</b> crowns left</span><span><b>{count}/{cap}</b> artillery</span>
          </div>
          <p className="field-hint field-roster-hint">{replacing ? `Choose a replacement for ${catalog[replacing].name}.`
            : setup.blue.length ? "Select a roster slot to replace its formation." : "Choose formations below to fill your army."}</p>
          <div className="field-actions">{setup.blue.map((kind, index) => <span key={index} className="field-draft-slot">
            <button aria-pressed={draftSlot === index} onClick={() => setDraftSlot(draftSlot === index ? undefined : index)}>
              {index + 1}. {catalog[kind].name}
            </button>
            <button aria-label={`Remove formation ${index + 1}: ${catalog[kind].name}`} onClick={() => {
              setDraftSlot(undefined);
              setSetup({ ...setup, blue: setup.blue.filter((_, i) => i !== index) });
            }}>×</button>
          </span>)}</div>
          <div className="field-actions field-draft-footer">
            <span>{legal && validSetup(setup) ? "Army ready for deployment" : "Fill every roster slot within the budget and artillery limit."}</span>
            <button className="field-primary" data-hq-cue="deploy" disabled={!legal || !validSetup(setup)} onClick={() =>
              start(setup, "draft", setup === entry.challenge?.setup ? entry.challenge.version : version2)}>Deploy Army</button>
          </div>
        </div>
      </div>
      <details className="field-presets" open={saved.length > 0}>
        <summary>Saved armies</summary>
      <div className="field-actions">
        <label>Preset name <input value={presetName} maxLength={32} onChange={event => setPresetName(event.target.value)} /></label>
        <button disabled={!validSetup(setup) || !presetName.trim()} onClick={() => {
          const name = presetName.trim();
          store([{ name, size: setup.size, budget: setup.budget, blue: [...setup.blue] }, ...saved.filter(item => item.name !== name)].slice(0, 12));
          setPresetName("");
        }}>Save Army</button>
        {saved.map(item => <span key={item.name}>
          <button onClick={() => { setDraftSlot(undefined); setSetup({ ...setup, size: item.size, budget: item.budget, blue: [...item.blue], red: draft("Bulwark", item.size, item.budget) }); }}>{item.name}</button>
          <button aria-label={`Delete ${item.name}`} onClick={() => store(saved.filter(other => other !== item))}>×</button>
        </span>)}
      </div>
      </details>
      <h3>Available formations</h3>
      <div className="field-catalog">{(Object.keys(catalog) as UnitKind[]).map(kind => {
        const spec = catalog[kind];
        const nextCost = spend + spec.cost - (replacing ? catalog[replacing].cost : 0);
        const nextGuns = count + Number(artillery(kind)) - Number(!!replacing && artillery(replacing));
        return <button key={kind} disabled={(!replacing && setup.blue.length >= setup.size) || nextCost > setup.budget || nextGuns > cap}
          onClick={() => {
            setSetup({ ...setup, blue: replacing ? setup.blue.map((existing, index) => index === draftSlot ? kind : existing) : [...setup.blue, kind] });
            setDraftSlot(undefined);
          }}>
          <b>{spec.name} <span>{spec.cost}</span></b><span>{spec.role}</span>
          <small>{spec.people} personnel · {spec.health} toughness · {spec.morale} morale</small>
          <small>{spec.speed} pace · {spec.range} range · {spec.damage} power</small>
          <small>{spec.cooldown}s cooldown · {spec.ammo || "Melee"}{spec.ammo ? " ammo" : ""}</small>
        </button>;
      })}</div>
    </section>
    <details className="field-challenges">
      <summary>Battle challenges</summary>
      <div className="field-actions">
      {challenges.map(challenge => <button title={challenge.brief} key={challenge.name} onClick={() => start(challenge.setup, "challenge")}>{challenge.name}</button>)}
      </div>
    </details>
    <section className="field-archive" aria-label="Field Command replays">
    <label className="field-import">Open Replay <input id="replay-upload" aria-label="Open Replay" type="file" accept=".json,application/json" onChange={async event => {
      const file = event.target.files?.[0];
      event.target.value = "";
      if (!file) return;
      try {
        if (file.size > 24_000_000) throw new Error("Recording is too large.");
        setImported(readRecording(await file.text()));
        setUploadError(""); setView("replay");
      } catch (error) { setUploadError(error instanceof Error ? error.message : "Unable to open recording."); }
    }} /></label>
    {uploadError && <p role="alert">{uploadError}</p>}
    </section>
    <details><summary>Controls</summary><p>Click to select, drag a box to select several, and right-click to move or engage. Drag with the right button to set facing.
      Hold Shift to queue orders. Ctrl+1–5 saves a group. Press its number to recall it. Space pauses, WASD pans, and the wheel zooms toward the pointer.
      Escape clears your selection. Stop cancels queued orders for the selected formations.</p>
      <p>Roads speed movement. Woods slow movement, shield against ranged fire, and silence artillery inside. Marsh slows movement and breaks charges.</p>
      <p>On touch, select on the map or roster, then use Order and tap a destination. Use Select all for group movement and Pan to move the camera.</p></details>
  </main>;
}
