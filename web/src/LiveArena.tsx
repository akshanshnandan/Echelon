import { useEffect, useState } from "react";
import { CommandBattlefield } from "./CommandBattlefield";
import type { CommandState } from "./CommandBattlefield";
import { validateCommandReplay } from "./commandReplay";
import type { CommandReplay } from "./commandReplay";
import { CommandReplayView } from "./CommandReplayView";
import { HistoricalPanel } from "./imperial/components";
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
type GeneralArt = { portrait:string; icon:IconName; doctrine:string };
/** Doctrines paraphrase CommandGeneral in echelon/command_general_v4.py; portraits are period prints used as emblems. */
export const ARENA_GENERAL_ART:Record<string,GeneralArt> = {
  balanced:{portrait:"officer",icon:"scales",doctrine:"Secures the central objective while the enemy is far off, then attacks the nearest formation. Cavalry hunts the enemy guns."},
  aggressive:{portrait:"hussar",icon:"sabres",doctrine:"Leaves the objective alone and sends every formation straight at the nearest enemy. Cavalry hunts the enemy guns."},
  defensive:{portrait:"grenadier",icon:"shield",doctrine:"Secures the central objective and halts to receive an enemy at close range instead of charging home."},
};
export const LEARNED_GENERAL_ART:GeneralArt = {portrait:"cuirassier",icon:"book",
  doctrine:"A policy learned in the research simulator. It runs only where a local setup enables it, and only in 4 vs 4 battles."};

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
      <label>{side} general<select aria-label={`${side} Arena general`} value={code} onChange={(e)=>onChange(e.target.value)}>{available.map((option)=><option key={option} value={option}>{names[option] ?? option}</option>)}</select></label>
    </div>
  </article>;
}
async function api<T>(path:string, body?:unknown):Promise<T> {
  const response = await fetch(path, body === undefined ? undefined : {
    method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.detail ?? `Arena request failed (${response.status})`);
  return result as T;
}

export function LiveArena() {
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
          void api<unknown>(`/api/arena/${next.id}/replay`).then((record)=>{
            setReplay(validateCommandReplay(record));
          }).catch((reason)=>setError((reason as Error).message));
        }
      }).catch((reason)=>{if (!cancelled){setRunning(false);setError((reason as Error).message);}});
    },Math.max(80,300/speed));
    return ()=>{cancelled=true;clearTimeout(timer);};
  },[running,session,speed]);
  function download() {
    if (!replay) return;
    const url=URL.createObjectURL(new Blob([JSON.stringify(replay,null,2)],{type:"application/json"}));
    const link=document.createElement("a");link.href=url;link.download=`echelon-arena-${replay.seed}.json`;
    link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  return <section className="research-view live-arena">
    <div className="research-context"><div><h2>Live AI Arena</h2><p>Pick two programmed generals and watch them compete in the Command v4 research simulator. Learned generals are available only in local setups that enable them.</p></div></div>
    <HistoricalPanel material="wood" title="Choose the generals" className="arena-duel-panel">
      <div className="arena-duel">
        <GeneralCard side="Blue" code={blue} available={available} onChange={setBlue}/>
        <span className="arena-versus" aria-hidden="true">vs</span>
        <GeneralCard side="Red" code={red} available={available} onChange={setRed}/>
      </div>
    </HistoricalPanel>
    <HistoricalPanel material="parchment" title="Battle settings" className="arena-settings">
    <div className="arena-config">
      <label>Map<select aria-label="Arena map" value={map} onChange={(e)=>setMap(e.target.value)}><option value="open_field">Open Field</option><option value="ridge_forest">Ridge and Forest</option></select></label>
      <label>Battle size<select aria-label="Arena battle size" value={size} onChange={(e)=>setSize(e.target.value)}><option value="skirmish">4 vs 4</option><option value="field" disabled={learned}>8 vs 8</option><option value="grand" disabled={learned}>15 vs 15</option></select></label>
      {size==="skirmish" && <><label>Blue roster<select aria-label="Blue Arena roster" value={blueRoster} onChange={(e)=>setBlueRoster(e.target.value)}>{Object.keys(rosters).map((name)=><option key={name} value={name}>{name}</option>)}</select></label><label>Red roster<select aria-label="Red Arena roster" value={redRoster} onChange={(e)=>setRedRoster(e.target.value)}>{Object.keys(rosters).map((name)=><option key={name} value={name}>{name}</option>)}</select></label></>}
      <label>Seed<input aria-label="Arena seed" type="number" min="0" max="2147483647" value={seed} onChange={(e)=>setSeed(Number(e.target.value))}/></label>
    </div>
    </HistoricalPanel>
    <div className="arena-launch">
      <LaurelSpray side="left" className="arena-launch__laurel"/>
      <button className="parchment-button parchment-button-primary" onClick={()=>void start()} disabled={busy || !available.length || (learned && size!=="skirmish")}><Icon name="sabres"/>Start live battle</button>
      <LaurelSpray side="right" className="arena-launch__laurel"/>
    </div>
    {error && <p role="alert" className="form-error">{error}</p>}
    {session && <><div className="arena-status"><strong>{names[session.agents.Blue] ?? session.agents.Blue} vs {names[session.agents.Red] ?? session.agents.Red}</strong><span>Tick {session.battle.tick} · decisions {session.decision_counts.Blue}/{session.decision_counts.Red}</span><button className="parchment-button parchment-button-small" onClick={()=>setRunning(!running)} disabled={session.battle.finished}>{running?"Pause":"Resume"}</button><label>Speed<select aria-label="Live Arena speed" value={speed} onChange={(e)=>setSpeed(Number(e.target.value))}>{[.5,1,2,4].map((n)=><option key={n} value={n}>{n}×</option>)}</select></label></div><CommandBattlefield state={session.battle} activeEvents={session.battle.events.slice(-6)}/><details className="research-details"><summary>Technical Details</summary><p className="research-note">Blue and Red each receive one decision opportunity every 30 ticks. Scripted generals may issue several formation orders per opportunity. Blue acts before Red at each decision tick.</p></details>{session.battle.finished && <p role="status">{session.battle.winner ?? "Draw"} · {session.battle.reason}. {replay?"The completed recording passed server verification.":"Verifying recording…"}</p>}{replay && <><button className="parchment-button parchment-button-small parchment-button-secondary" onClick={download}>Download verified recording</button><CommandReplayView record={replay} verified/></>}</>}
  </section>;
}
