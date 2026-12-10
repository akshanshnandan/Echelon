import { useEffect, useState } from "react";
import { CommandBattlefield } from "./CommandBattlefield";
import type { CommandState } from "./CommandBattlefield";
import { validateCommandReplay } from "./commandReplay";
import type { CommandReplay } from "./commandReplay";
import { CommandReplayView } from "./CommandReplayView";
import { HistoricalPanel, ImperialButton, NoticeMessage, ParchmentButton } from "./imperial/components";
import { reach, requestFailureMessage } from "./api";
import { LaurelSpray } from "./imperial/Crest";
import { Icon } from "./imperial/Icons";
import type { IconName } from "./imperial/Icons";

type ArenaState = { id:string; agents:{Blue:string;Red:string}; decision_counts:{Blue:number;Red:number}; battle:CommandState };
type Config = {arena_agents:string[]};
const names:Record<string,string> = {
  balanced:"Balanced · programmed", aggressive:"Aggressive · programmed", defensive:"Defensive · programmed",
  ppo_b_seed1:"PPO-B 8K · learned", ppo_fixed_seed1_50k:"PPO fixed 50K · learned",
  ppo_mixed_seed1_50k:"PPO mixed 50K · learned",
};
const rosters:Record<string,string[]> = {
  balanced:["infantry","infantry","cavalry","artillery"],
  cavalry:["infantry","cavalry","cavalry","artillery"],
  infantry:["infantry","infantry","infantry","infantry"],
};
type GeneralArt = { portrait:string; icon:IconName; doctrine:string; strength:string; weakness:string };
/** Doctrines, strengths and weaknesses paraphrase the rules CommandGeneral follows in
 *  echelon/command_general_v4.py; they describe behaviour, not measured results.
 *  Portraits are period prints used as emblems. */
export const ARENA_GENERAL_ART:Record<string,GeneralArt> = {
  balanced:{portrait:"officer",icon:"scales",doctrine:"Secures the central objective while the enemy is far off, then attacks the nearest formation. Cavalry hunts the enemy guns.",
    strength:"Takes the objective early, then fights for it",weakness:"Turns on whatever is nearest, so it can be drawn away"},
  aggressive:{portrait:"chasseur",icon:"sabres",doctrine:"Leaves the objective alone and sends every formation straight at the nearest enemy. Cavalry hunts the enemy guns.",
    strength:"Constant pressure from every formation",weakness:"Ignores the objective entirely"},
  defensive:{portrait:"grenadier",icon:"shield",doctrine:"Secures the central objective and halts to receive an enemy at close range instead of charging home.",
    strength:"Holds the objective and receives the attack",weakness:"Never charges home, so it rarely seizes the initiative"},
};
export const LEARNED_GENERAL_ART:GeneralArt = {portrait:"cuirassier",icon:"book",
  doctrine:"A policy learned in the research simulator. It runs only where a local setup enables it, and only in 4 vs 4 battles.",
  strength:"Learned from simulated practice, not written rules",weakness:"4 vs 4 only; never tested against human players"};
const mapNames:Record<string,string> = {open_field:"Open Field",ridge_forest:"Ridge and Forest"};
/** A battle finished on this page during this visit. Nothing is stored or sent anywhere. */
type FoughtBattle = { id:string; blue:string; red:string; winner:string|null; reason:string; map:string; seed:number };

function GeneralCard({side,code,available,onChange}:{side:"Blue"|"Red";code:string;available:string[];onChange:(code:string)=>void}) {
  const art = ARENA_GENERAL_ART[code] ?? LEARNED_GENERAL_ART;
  const [label,kind] = (names[code] ?? code).split(" · ");
  return <article className={`arena-general arena-general--${side.toLowerCase()}`}>
    <figure className="arena-general__portrait">
      <img src={`/imperial/portraits/portrait-${art.portrait}.webp`} alt="" width="360" height="480" loading="lazy" decoding="async"/>
      <span className="arena-general__emblem"><Icon name={art.icon}/></span>
    </figure>
    <div className="arena-general__body">
      <p className="arena-general__side">{side} army{kind ? ` · ${kind} general` : ""}</p>
      <h3>{label}</h3>
      <p className="arena-general__doctrine">{art.doctrine}</p>
      <dl className="arena-general__traits"><div><dt>Strength</dt><dd>{art.strength}</dd></div><div><dt>Weakness</dt><dd>{art.weakness}</dd></div></dl>
      <label>{side} general<select aria-label={`${side} Arena general`} value={code} onChange={(e)=>onChange(e.target.value)}>{available.map((option)=><option key={option} value={option}>{names[option] ?? option}</option>)}</select></label>
    </div>
  </article>;
}
async function api<T>(path:string, body?:unknown):Promise<T> {
  const response = await reach(path, body === undefined ? undefined : {
    method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(body),
  });
  // A proxy error page is not JSON: fall back to the honest sentence instead of a parser error.
  const result = await response.json().catch(()=>({}));
  if (!response.ok) throw new Error(typeof result.detail === "string" ? result.detail : requestFailureMessage(response.status));
  return result as T;
}

export function LiveArena({onOpenRecorded}:{onOpenRecorded?:()=>void} = {}) {
  const [available,setAvailable] = useState<string[]>([]);
  const [blue,setBlue] = useState("balanced");
  const [red,setRed] = useState("aggressive");
  const [map,setMap] = useState("open_field");
  const [size,setSize] = useState("skirmish");
  const [blueRoster,setBlueRoster] = useState("balanced");
  const [redRoster,setRedRoster] = useState("balanced");
  const [seed,setSeed] = useState(42);
  const [session,setSession] = useState<ArenaState|null>(null);
  const [replay,setReplay] = useState<CommandReplay|null>(null);
  const [running,setRunning] = useState(false);
  const [busy,setBusy] = useState(false);
  const [speed,setSpeed] = useState(1);
  const [error,setError] = useState("");
  const [fought,setFought] = useState<FoughtBattle[]>([]);
  useEffect(()=>{void api<Config>("/api/config").then((data)=>setAvailable(data.arena_agents ?? []))
    .catch((reason)=>setError((reason as Error).message));},[]);
  const learned = blue.startsWith("ppo_") || red.startsWith("ppo_");
  async function start() {
    setError("");setReplay(null);setRunning(false);setBusy(true);
    try {
      const result = await api<ArenaState>("/api/arena", {blue,red,map,size,seed,
        blue_roster:size==="skirmish"?rosters[blueRoster]:undefined,
        red_roster:size==="skirmish"?rosters[redRoster]:undefined});
      setSession(result);setRunning(true);
    } catch (reason) {setError((reason as Error).message);} finally {setBusy(false);}
  }
  useEffect(()=>{
    if (!running || !session || session.battle.finished) return;
    let cancelled=false;
    const timer=setTimeout(()=>{
      void api<ArenaState>(`/api/arena/${session.id}/advance`,{ticks:30}).then((next)=>{
        if (cancelled) return;
        setSession(next);
        if (next.battle.finished) {
          setRunning(false);
          setFought((list)=>list.some((item)=>item.id===next.id) ? list : [{id:next.id,blue:next.agents.Blue,red:next.agents.Red,
            winner:next.battle.winner ?? null,reason:next.battle.reason ?? "",map,seed},...list].slice(0,5));
          void api<unknown>(`/api/arena/${next.id}/replay`).then((record)=>{
            setReplay(validateCommandReplay(record));
          }).catch((reason)=>setError((reason as Error).message));
        }
      }).catch((reason)=>{if (!cancelled){setRunning(false);setError((reason as Error).message);}});
    },Math.max(80,300/speed));
    return ()=>{cancelled=true;clearTimeout(timer);};
  },[running,session,speed,map,seed]);
  function download() {
    if (!replay) return;
    const url=URL.createObjectURL(new Blob([JSON.stringify(replay,null,2)],{type:"application/json"}));
    const link=document.createElement("a");link.href=url;link.download=`echelon-arena-${replay.seed}.json`;
    link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  return <section className="research-view live-arena" aria-label="Live AI Arena">
    <HistoricalPanel material="wood" title="Choose the generals" className="arena-duel-panel">
      <div className="arena-duel">
        <GeneralCard side="Blue" code={blue} available={available} onChange={setBlue}/>
        <span className="arena-versus" aria-hidden="true">vs</span>
        <GeneralCard side="Red" code={red} available={available} onChange={setRed}/>
      </div>
    </HistoricalPanel>
    <div className="arena-orders">
    <HistoricalPanel material="parchment" title="Battle settings" className="arena-settings">
    <div className="arena-config">
      <label>Map<select aria-label="Arena map" value={map} onChange={(e)=>setMap(e.target.value)}><option value="open_field">Open Field</option><option value="ridge_forest">Ridge and Forest</option></select></label>
      <label>Battle size<select aria-label="Arena battle size" value={size} onChange={(e)=>setSize(e.target.value)}><option value="skirmish">4 vs 4</option><option value="field" disabled={learned}>8 vs 8</option><option value="grand" disabled={learned}>15 vs 15</option></select></label>
      {size==="skirmish" && <><label>Blue roster<select aria-label="Blue Arena roster" value={blueRoster} onChange={(e)=>setBlueRoster(e.target.value)}>{Object.keys(rosters).map((name)=><option key={name} value={name}>{name}</option>)}</select></label><label>Red roster<select aria-label="Red Arena roster" value={redRoster} onChange={(e)=>setRedRoster(e.target.value)}>{Object.keys(rosters).map((name)=><option key={name} value={name}>{name}</option>)}</select></label></>}
      <label>Seed<input aria-label="Arena seed" type="number" min="0" max="2147483647" value={seed} onChange={(e)=>setSeed(Number(e.target.value))}/></label>
    </div>
    </HistoricalPanel>
    <HistoricalPanel material="wood" title="Battles this visit" className="arena-log"
      actions={onOpenRecorded && <ParchmentButton size="compact" onClick={onOpenRecorded}>Recorded battles</ParchmentButton>}>
      {fought.length ? <ol className="arena-log__list">{fought.map((item)=><li key={item.id}>
        <Icon name="sabres"/><span className="arena-log__match">{(names[item.blue] ?? item.blue).split(" · ")[0]} <i>vs</i> {(names[item.red] ?? item.red).split(" · ")[0]}</span>
        <span className="arena-log__where">{mapNames[item.map] ?? item.map} · seed {item.seed}</span>
        <strong className={`arena-log__result arena-log__result--${(item.winner ?? "draw").toLowerCase()}`}>{item.winner ? `${item.winner} won` : "Draw"}</strong>
      </li>)}</ol> : <p className="arena-log__empty">No battles fought yet. Finished battles from this visit are listed here; nothing is saved when you leave.</p>}
    </HistoricalPanel>
    </div>
    <div className="arena-launch">
      <LaurelSpray side="left" className="arena-launch__laurel"/>
      <ImperialButton size="hero" icon="sabres" onClick={()=>void start()} disabled={busy || !available.length || (learned && size!=="skirmish")}>Start live battle</ImperialButton>
      <LaurelSpray side="right" className="arena-launch__laurel"/>
    </div>
    {error && <p role="alert" className="form-error"><NoticeMessage text={error} /></p>}
    {session && <><div className="arena-status"><strong>{names[session.agents.Blue] ?? session.agents.Blue} vs {names[session.agents.Red] ?? session.agents.Red}</strong><span>Tick {session.battle.tick} · decisions {session.decision_counts.Blue}/{session.decision_counts.Red}</span><button className="parchment-button parchment-button-small" onClick={()=>setRunning(!running)} disabled={session.battle.finished}>{running?"Pause":"Resume"}</button><label>Speed<select aria-label="Live Arena speed" value={speed} onChange={(e)=>setSpeed(Number(e.target.value))}>{[.5,1,2,4].map((n)=><option key={n} value={n}>{n}×</option>)}</select></label></div><CommandBattlefield state={session.battle} activeEvents={session.battle.events.slice(-6)}/><details className="research-details"><summary>Technical Details</summary><p className="research-note">Blue and Red each receive one decision opportunity every 30 ticks. Scripted generals may issue several formation orders per opportunity. Blue acts before Red at each decision tick.</p></details>{session.battle.finished && <p role="status">{session.battle.winner ?? "Draw"} · {session.battle.reason}. {replay?"The completed recording passed server verification.":"Verifying recording…"}</p>}{replay && <><button className="parchment-button parchment-button-small parchment-button-secondary" onClick={download}>Download verified recording</button><CommandReplayView record={replay} verified/></>}</>}
  </section>;
}
