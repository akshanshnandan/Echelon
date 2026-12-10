import { useEffect, useMemo, useState } from "react";
import { CommandReplayView } from "./CommandReplayView";
import { AdvancedResearch } from "./AdvancedResearch";
import { LiveArena } from "./LiveArena";
import { SizeTransferStudy } from "./SizeTransferStudy";
import { RewardShapingStudy } from "./RewardShapingStudy";
import { SelfPlayStudy } from "./SelfPlayStudy";
import { EntityAdvancedStudy } from "./EntityAdvancedStudy";
import { FinalTestStudy } from "./FinalTestStudy";
import type { FinalTestSummary } from "./FinalTestStudy";
import type { EntityComparisonData } from "./EntityAdvancedStudy";
import type { SelfPlayData } from "./SelfPlayStudy";
import type { SizeTransferData } from "./SizeTransferStudy";
import type { AdvancedCurvesData } from "./AdvancedResearch";
import { validateCommandReplay } from "./commandReplay";
import type { CommandReplay } from "./commandReplay";
import { LaurelBranch } from "./imperial/Crest";
import { HistoricalPanel, ImperialButton, ParchmentButton } from "./imperial/components";
import { Icon } from "./imperial/Icons";
import type { IconName } from "./imperial/Icons";
import "./researchLab.css";
import "./research40b.css";

type View = "overview" | "arena" | "leaderboard" | "experiments" | "registry";
type OverviewGeneral = { name: string; portrait: string; icon: IconName; doctrine: string; trained?: boolean };
/** Doctrines summarise the V2 Arena handcrafted generals in arena-v2/general.ts. */
export const OVERVIEW_GENERALS: readonly OverviewGeneral[] = [
  { name: "Balanced", portrait: "officer", icon: "scales", doctrine: "Forms up just behind the objective and charges from medium range." },
  { name: "Aggressive", portrait: "chasseur", icon: "sabres", doctrine: "Fixes bayonets, advances early, and charges from long range." },
  { name: "Defensive", portrait: "grenadier", icon: "shield", doctrine: "Entrenches near the objective and charges only at close range." },
  { name: "Maneuver", portrait: "horseman", icon: "map", doctrine: "Marches in column, sends cavalry around the flanks, and spreads across objective points." },
  { name: "Candidate PPO", portrait: "cuirassier", icon: "book", trained: true, doctrine: "A learned policy that picks one order from a menu of legal candidates. Shown here as verified recordings." },
];
type Matchup = { battles: number; wins: number; draws: number; losses: number; score: number;
  score_ci95_seed_bootstrap: [number, number]; by_map: Record<string, number>; mean_ticks: number; objective_outcomes: number };
type Tournament = { schema_version: number; scenario_pool: string; ruleset_version: number;
  agents: string[]; matrix: Record<string, Record<string, Matchup>>; seeds: number[] };
type Run = { id: string; group: "A" | "B"; seed: number;
  training: { completed_steps: number; wall_seconds: number; rollouts: {steps:number;policy_loss:number|null;value_loss:number|null}[] };
  evaluation_2048: { summary: { score: number } }; evaluation: { summary: { score: number; mean_inference_ms: number } } };
type Experiments = { schema_version: number; scenario_pool: string; runs: Run[];
  summary: Record<string, {mean_score:number;score_ci95_hierarchical_bootstrap:[number,number]}> };
type ArchitectureStudy = { scores_by_architecture: Record<"mlp"|"entity", number[]>;
  mean_scores: Record<"mlp"|"entity",number>;
  entity_minus_mlp_ci95_paired_hierarchical:[number,number] };
type Registry = { schema_version: number; models: { id:string;display_name:string;algorithm:string;architecture:string;
  training_method:string;training_decisions?:number;training_battles?:number;parameter_count:number;
  development_score:number;supported_battle_sizes:string[];action_version:number;status:string[];artifact_distributed:boolean;
  available_for_live_play:boolean;checkpoint_sha256:string;known_limitations:string[];artifact_location:string;
  local_live_opt_in?:boolean;public_live_enabled?:boolean;
  inference_artifact?:string;inference_artifact_sha256?:string;
  final_test?:{scenario_pool:string;battles:number;score_by_opponent:Record<string,number>} }[] };
const archives = [
  { label: "Balanced vs evolved", path: "/research/balanced_vs_cem.json" },
  { label: "Defensive vs evolved", path: "/research/defensive_vs_cem.json" },
  { label: "PPO-A vs balanced", path: "/research/ppo_a0_vs_balanced.json" },
];
/** Research tabs share the design-system parchment button; unselected tabs use the muted paper. */
export const tabClass = (selected:boolean) => `parchment-button parchment-button-small${selected?"":" parchment-button-secondary"}`;
const percent = (value:number) => `${(value*100).toFixed(1)}%`;
async function readJson<T>(path:string):Promise<T> {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`Research artifact unavailable: ${path}`);
  return response.json() as Promise<T>;
}

function ScorePlot({runs}:{runs:Run[]}) {
  const colors = {A:"#d4b77e",B:"#8ec3b0"};
  const coordinates = (run:Run) => [[2048,run.evaluation_2048.summary.score],[8192,run.evaluation.summary.score]]
    .map(([steps,score])=>`${44+(steps-2048)/6144*420},${200-score*350}`).join(" ");
  return <svg className="research-chart" viewBox="0 0 500 235" role="img" aria-label="Development score at 2048 and 8192 training decisions for six independent runs">
    {[0,.2,.4].map((value)=><g key={value}><line x1="44" x2="464" y1={200-value*350} y2={200-value*350} stroke="#506567"/><text x="4" y={204-value*350} fill="#bbc9c3" fontSize="11">{Math.round(value*100)}%</text></g>)}
    {runs.map((run)=><g key={run.id}><polyline points={coordinates(run)} fill="none" stroke={colors[run.group]} strokeWidth="2" opacity={.65+run.seed*.13}/>{[run.evaluation_2048.summary.score,run.evaluation.summary.score].map((score,i)=><circle key={i} cx={i?464:44} cy={200-score*350} r="4" fill={colors[run.group]}/>)}</g>)}
    <text x="44" y="225" fill="#bbc9c3" fontSize="11">2,048 decisions</text><text x="365" y="225" fill="#bbc9c3" fontSize="11">8,192</text>
  </svg>;
}

export function ResearchLab({initialView="arena"}: {initialView?:View}) {
  const [view,setView]=useState<View>(initialView);
  const [archive,setArchive]=useState(archives[0].path);
  const [arenaMode,setArenaMode]=useState<"live"|"archive">("live");
  const [record,setRecord]=useState<CommandReplay|null>(null);
  const [tournament,setTournament]=useState<Tournament|null>(null);
  const [finalTest,setFinalTest]=useState<FinalTestSummary|null>(null);
  const [experiments,setExperiments]=useState<Experiments|null>(null);
  const [architecture,setArchitecture]=useState<ArchitectureStudy|null>(null);
  const [curves,setCurves]=useState<AdvancedCurvesData|null>(null);
  const [shapedCurves,setShapedCurves]=useState<AdvancedCurvesData|null>(null);
  const [selfPlay,setSelfPlay]=useState<SelfPlayData|null>(null);
  const [entityCurves,setEntityCurves]=useState<AdvancedCurvesData|null>(null);
  const [entityComparison,setEntityComparison]=useState<EntityComparisonData|null>(null);
  const [sizeTransfer,setSizeTransfer]=useState<SizeTransferData|null>(null);
  const [registry,setRegistry]=useState<Registry|null>(null);
  const [map,setMap]=useState("all");
  const [model,setModel]=useState<string|null>(null);
  const [error,setError]=useState("");
  useEffect(()=>{
    let current=true;
    setError("");
    if (view==="arena" && arenaMode==="archive") {
      setRecord(null);
      void readJson<unknown>(archive).then((battle)=>{
        if(current)setRecord(validateCommandReplay(battle));
      }).catch((reason)=>{if(current)setError((reason as Error).message);});
    } else if (view==="leaderboard" && (!tournament || !finalTest)) {
      void Promise.all([readJson<Tournament>("/research/tournament_mixed_v1.json"),
                        readJson<FinalTestSummary>("/research/command_final_summary_v1.json")]).then(([development,final])=>{
        if(current){setTournament(development);setFinalTest(final);}
      }).catch((reason)=>{if(current)setError((reason as Error).message);});
    } else if (view==="experiments" && (!experiments || !architecture || !curves || !shapedCurves || !selfPlay || !sizeTransfer || !entityCurves || !entityComparison)) {
      void Promise.all([readJson<Experiments>("/research/ppo_development_v1.json"),
                        readJson<ArchitectureStudy>("/research/architecture_dev_v1.json"),
                        readJson<AdvancedCurvesData>("/research/advanced_curves_v1.json"),
                        readJson<AdvancedCurvesData>("/research/reward_shaping_curves_v1.json"),
                        readJson<SelfPlayData>("/research/selfplay_v2_curves_v1.json"),
                        readJson<AdvancedCurvesData>("/research/entity_advanced_curves_v1.json"),
                        readJson<EntityComparisonData>("/research/entity_architecture_25k_v1.json"),
                        readJson<SizeTransferData>("/research/size_transfer_v1.json")]).then(([runs,study,advanced,shaped,selfplay,entity,entityStudy,transfer])=>{
        if(current){setExperiments(runs);setArchitecture(study);setCurves(advanced);setShapedCurves(shaped);setSelfPlay(selfplay);setEntityCurves(entity);setEntityComparison(entityStudy);setSizeTransfer(transfer);}
      }).catch((reason)=>{if(current)setError((reason as Error).message);});
    } else if (view==="registry" && !registry) {
      void readJson<Registry>("/research/model_registry_v3.json").then((data)=>{
        if(current)setRegistry(data);
      }).catch((reason)=>{if(current)setError((reason as Error).message);});
    }
    return ()=>{current=false;};
  },[view,arenaMode,archive,tournament,finalTest,experiments,architecture,curves,shapedCurves,selfPlay,entityCurves,entityComparison,sizeTransfer,registry]);
  const loading = view==="overview" ? false : view==="arena" ? arenaMode==="archive" && !record : view==="leaderboard" ? !tournament || !finalTest :
    view==="experiments" ? !experiments || !architecture || !curves || !shapedCurves || !selfPlay || !entityCurves || !entityComparison || !sizeTransfer : !registry;
  const selected=useMemo(()=>registry?.models.find((item)=>item.id===model) ?? registry?.models[0], [registry,model]);
  return <main className="content-wrap research-lab page-enter">
    <header className={`research-heading${view==="arena"?" research-heading--arena":""}`}><div><p className="eyebrow">{view==="arena"?"Programmed and trained generals":"Military intelligence · Echelon"}</p>
      <div className="research-title"><LaurelBranch side="left" className="research-title__laurel"/><h1>{view==="arena"?"AI Arena":"Can AI learn to command an army?"}</h1><LaurelBranch side="right" className="research-title__laurel"/></div>
      <p>{view==="arena"?"Choose two generals, set the field, and watch them fight in the research simulator. Every finished battle is checked by replaying its orders.":"Meet the programmed and trained generals, watch verified battles, and examine the evidence behind their decisions."}</p></div>{view!=="arena" && <a href="https://github.com/akshanshnandan/Echelon/tree/main/docs" target="_blank" rel="noreferrer">Methods and data ↗</a>}</header>
    {view!=="arena" && <nav className="research-tabs" aria-label="AI Laboratory views">{(["overview","arena","leaderboard","experiments","registry"] as View[]).map((tab)=><button key={tab} className={tabClass(view===tab)} aria-pressed={view===tab} onClick={()=>setView(tab)}>{tab==="registry"?"Model registry":tab==="overview"?"AI Overview":tab==="experiments"?"Research Lab":tab[0].toUpperCase()+tab.slice(1)}</button>)}</nav>}
    {view==="overview" && <section className="intelligence-dossier" aria-label="AI Overview">
      <HistoricalPanel material="wood" className="dossier-generals" labelledBy="dossier-generals-title"><header className="dossier-lead"><span className="command-eyebrow">Dispatch 01 · Intelligence office</span><h2 id="dossier-generals-title">Generals by design and by experience</h2><p>Programmed generals follow tactical rules written by people. Trained generals choose from learned policies built through simulated practice. Echelon records their orders so you can see what happened without guessing at private reasoning.</p></header>
      <div className="dossier-commanders">
        {OVERVIEW_GENERALS.map((general)=><article key={general.name} className={`dossier-general${general.trained?" dossier-general--trained":""}`}><figure className="dossier-general__portrait"><img src={`/imperial/portraits/portrait-${general.portrait}.webp`} alt="" width="360" height="480" loading="lazy" decoding="async"/><span className="dossier-general__emblem" aria-hidden="true"><Icon name={general.icon}/></span></figure><div className="dossier-general__body"><p className="dossier-general__kind">{general.trained?"Trained policy":"Programmed general"}</p><h3>{general.name}</h3><p className="dossier-general__doctrine">{general.doctrine}</p></div></article>)}
      </div></HistoricalPanel>
      <HistoricalPanel material="parchment" className="dossier-findings" labelledBy="dossier-findings-title"><div className="dossier-findings__text"><span className="command-eyebrow">Verified research record</span><h3 id="dossier-findings-title">What changed in training?</h3><p>The first PPO pilot won 0 of its 64 held-out battles (56 distinct games). A later general chose from a menu of candidate orders and was trained with feedback on soldiers lost and inflicted. After 100,000 decisions it won 70 of 72 held-out 4v4 battles (62 of 64 distinct games) against the four programmed generals. Continuing to 500,000 decisions dropped it to 61 of 72 (53 of 64 distinct). The action menu, observations, reward, and training budget all changed between the pilot and the candidate general, so extra training time alone does not explain the improvement.</p><p className="dossier-scope">Held-out grid: three unseen seeds, three maps, both sides. Two seeds replay identically on the fixed Crossroads map, so distinct games are counted separately. One trained seed. These results do not cover larger armies, multiplayer, or human opponents.</p></div><dl className="dossier-record"><div><dt>Original pilot</dt><dd>0 of 64 <small>(56 distinct)</small></dd></div><div><dt>Candidate-based 100k</dt><dd>70 of 72 <small>(62 of 64 distinct)</small></dd></div><div><dt>500k continuation</dt><dd>61 of 72 <small>(53 of 64 distinct)</small></dd></div></dl></HistoricalPanel>
      <div className="dossier-actions"><ImperialButton icon="sabres" onClick={()=>setView("arena")}>Watch the generals</ImperialButton><ParchmentButton icon="telescope" onClick={()=>setView("experiments")}>Open Research Lab</ParchmentButton><ParchmentButton icon="scroll" onClick={()=>setView("registry")}>Model records</ParchmentButton></div>
      <p className="dossier-provenance">Recorded trained-general playback is a verified replay, not live inference. The live arena uses programmed generals unless a local setup explicitly enables learned models. The candidate general was trained in the Field Command arena environment. The Research Lab tab also reports a separate Command v4 simulator study with different rules and results.</p>
    </section>}
    {error && <p className="form-error" role="alert">{error}</p>}
    {!error && loading && <p className="imp-wait" role="status">Loading verified research artifacts…</p>}
    {view==="arena" && arenaMode==="live" && <LiveArena onOpenRecorded={()=>setArenaMode("archive")}/>}
    {view==="experiments" && curves && <AdvancedResearch data={curves}/>}
    {view==="experiments" && curves && shapedCurves && <RewardShapingStudy sparse={curves} shaped={shapedCurves}/>}
    {view==="experiments" && curves && selfPlay && <SelfPlayStudy data={selfPlay} sparse={curves}/>}
    {view==="experiments" && entityCurves && entityComparison && <EntityAdvancedStudy curves={entityCurves} comparison={entityComparison}/>}
    {view==="experiments" && sizeTransfer && <SizeTransferStudy data={sizeTransfer}/>}
    {view==="leaderboard" && finalTest && <FinalTestStudy data={finalTest} map={map}/>}
    {view==="arena" && arenaMode==="archive" && <div className="arena-mode-back"><ParchmentButton size="compact" className="arena-mode-back__button" onClick={()=>setArenaMode("live")}>Live competition</ParchmentButton></div>}
    {view==="arena" && arenaMode==="archive" && record && <section className="research-view"><div className="research-context"><div><h2>Recorded AI battles</h2><p>Watch past battles between computer generals. Each recording was checked by replaying the orders that produced it.</p></div><label>Battle<select aria-label="Archived AI battle" value={archive} onChange={(event)=>setArchive(event.target.value)}>{archives.map((item)=><option value={item.path} key={item.path}>{item.label}</option>)}</select></label></div><CommandReplayView record={record} verified/><details className="research-details"><summary>Technical Details</summary><p className="research-note">Independent Python agents ran these battles. Playback interpolates saved states. Both armies act every 30 simulation ticks. Scripted generals may issue multiple orders per opportunity; candidate generals issue at most one.</p></details></section>}
    {view==="leaderboard" && tournament && <section className="research-view"><div className="research-context"><div><h2>Head to head</h2><p>These practice matchups show how each general fared against the others before the final test. Select a map to compare results. A win counts for one point and a draw for half a point.</p></div><label>Map<select aria-label="Leaderboard map" value={map} onChange={(event)=>setMap(event.target.value)}><option value="all">Both maps</option><option value="open_field">Open Field</option><option value="ridge_forest">Ridge and Forest</option></select></label></div><details className="research-details"><summary>Technical Details</summary><p className="research-note">Matched development pool · {tournament.seeds.length} deployment seeds · mirrored sides · two rosters. This matrix does not use the reserved final-test pool.</p><div className="research-table-scroll"><table className="matchup-matrix"><thead><tr><th>Blue or Red agent</th>{tournament.agents.map((name)=><th key={name}>vs {name}</th>)}</tr></thead><tbody>{tournament.agents.map((name)=><tr key={name}><th scope="row">{name}</th>{tournament.agents.map((opponent)=>{const cell=tournament.matrix[name][opponent];return <td key={opponent}>{cell?<div className="matrix-cell" style={{backgroundColor:`rgba(114,183,150,${.12+(map==="all"?cell.score:cell.by_map[map])*.48})`}}><strong>{percent(map==="all"?cell.score:cell.by_map[map])}</strong><small>{map==="all"?cell.battles:cell.battles/2} battles</small></div>:<span className="matrix-empty">—</span>}</td>})}</tr>)}</tbody></table></div><p className="research-note">Cells show score: wins plus half draws. In the full data, each matchup includes a 95% bootstrap interval grouped by deployment seed, map results, duration, and objective outcomes. These selected PPO checkpoints are development examples, not a frozen ranking.</p><a className="research-data-link" href="/research/tournament_mixed_v1.json" download>Download battle-level JSON</a></details></section>}
    {view==="experiments" && experiments && <section className="research-view"><div className="research-context"><div><h2>Can AI learn from the result alone?</h2><p>In these early trials, the generals got feedback only when a battle ended. One group practiced against one opponent and the other against several. Some improved with practice, while others lost ground, so we report all the runs.</p></div></div><details className="research-details"><summary>Technical Details</summary><p className="research-note">Two MaskablePPO configurations, three independent training seeds each. Training used Blue on Open Field; evaluation includes both sides and maps.</p><div className="experiment-layout"><div><ScorePlot runs={experiments.runs}/><p className="research-chart-legend"><span className="legend-a">PPO-A · fixed balanced</span><span className="legend-b">PPO-B · opponent mixture</span></p></div><div className="experiment-summary">{(["A","B"] as const).map((group)=><div key={group}><h3>PPO-{group}</h3><strong>{percent(experiments.summary[group].mean_score)}</strong><p>Mean development score at 8,192 decisions across three runs. 95% hierarchical interval {percent(experiments.summary[group].score_ci95_hierarchical_bootstrap[0])}–{percent(experiments.summary[group].score_ci95_hierarchical_bootstrap[1])}.</p></div>)}</div></div><div className="research-table-scroll"><table className="experiment-table"><thead><tr><th>Run</th><th>2,048 decisions</th><th>8,192 decisions</th><th>Training time</th><th>Inference</th></tr></thead><tbody>{experiments.runs.map((run)=><tr key={run.id}><td>{run.id}</td><td>{percent(run.evaluation_2048.summary.score)}</td><td>{percent(run.evaluation.summary.score)}</td><td>{run.training.wall_seconds.toFixed(1)} s</td><td>{run.evaluation.summary.mean_inference_ms.toFixed(2)} ms</td></tr>)}</tbody></table></div><p className="research-note">Individual runs regress or fail; the chart shows every seed. The artifact also includes per-rollout policy, value, and entropy losses. No causal explanation is inferred from action probabilities or losses alone.</p><a className="research-data-link" href="/research/ppo_development_v1.json" download>Download runs and battle-level JSON</a></details></section>}
    {view==="experiments" && architecture && <section className="research-view architecture-study"><h2>An early test of how AI reads the field</h2><p className="research-note">In a shorter practice run, we tested whether a smaller model could make better decisions by looking at formations individually. The trial found no clear improvement.</p><details className="research-details"><summary>Technical Details</summary><p className="research-note">Same 8,192-decision mixed-opponent budget and matched development scenarios. The shared encoder has 37,456 parameters versus 134,800 for the MLP. Its fixed action head does not support a variable army count.</p><div className="research-table-scroll"><table className="experiment-table"><thead><tr><th>Encoder</th><th>Seed 0</th><th>Seed 1</th><th>Seed 2</th><th>Mean score</th></tr></thead><tbody>{(["mlp","entity"] as const).map((kind)=><tr key={kind}><th scope="row">{kind==="mlp"?"MLP":"Shared entities"}</th>{architecture.scores_by_architecture[kind].map((score,index)=><td key={index}>{percent(score)}</td>)}<td>{percent(architecture.mean_scores[kind])}</td></tr>)}</tbody></table></div><p className="research-note">Entity minus MLP: 95% paired interval {percent(architecture.entity_minus_mlp_ci95_paired_hierarchical[0])} to {percent(architecture.entity_minus_mlp_ci95_paired_hierarchical[1])}. No score improvement is established.</p><a className="research-data-link" href="/research/architecture_dev_v1.json" download>Download architecture data</a></details></section>}
    {view==="registry" && registry && <section className="research-view"><div className="research-context"><div><h2>Meet the AI generals</h2><p>{registry.models.length} generals trained for battles with four formations per side. Select one to see how it practiced and where it struggled.</p></div></div><div className="registry-layout"><div className="registry-list">{registry.models.map((item)=><button key={item.id} className={selected?.id===item.id?"selected":""} onClick={()=>setModel(item.id)}><strong>{item.display_name}</strong><span>{item.algorithm} · {percent(item.development_score)} vs balanced</span></button>)}</div>{selected && <article className="registry-detail"><h3>{selected.display_name}</h3><p>{percent(selected.development_score)} practice score against the balanced programmed general.</p><details className="research-details"><summary>Technical Details</summary><p className="research-note">PPO entries share one algorithm; self-play is a training method, and CEM is a separate optimization algorithm.</p><p>{selected.training_method}</p><dl><div><dt>Architecture</dt><dd>{selected.architecture}</dd></div><div><dt>Parameters</dt><dd>{selected.parameter_count.toLocaleString()}</dd></div><div><dt>Training</dt><dd>{selected.training_decisions?.toLocaleString() ?? "—"} decisions{selected.training_battles?` · ${selected.training_battles} battles`:""}</dd></div><div><dt>Supported</dt><dd>Command v4 · {selected.supported_battle_sizes.join(", ")} · observation v1 / action v{selected.action_version}</dd></div><div><dt>Artifact</dt><dd>{selected.inference_artifact?<a href={`https://github.com/akshanshnandan/Echelon/blob/main/${selected.inference_artifact}`}>Verified ONNX policy in source</a>:selected.artifact_distributed?"Source repository numeric checkpoint":"Local checkpoint only"}</dd></div><div><dt>Live play</dt><dd>{selected.public_live_enabled?"Public":selected.local_live_opt_in?"Local opt-in":"Unavailable"}</dd></div><div><dt>SHA-256</dt><dd className="registry-hash">{selected.inference_artifact_sha256 ?? selected.checkpoint_sha256}</dd></div></dl>{selected.final_test && <><h4>Reserved final test</h4><p>4v4 · {selected.final_test.battles} battles · score vs balanced {percent(selected.final_test.score_by_opponent.balanced)}, aggressive {percent(selected.final_test.score_by_opponent.aggressive)}, defensive {percent(selected.final_test.score_by_opponent.defensive)}. Frozen checkpoint and scenario pool.</p></>}<h4>Known limits</h4><ul>{selected.known_limitations.map((item)=><li key={item}>{item}</li>)}</ul><a className="research-data-link" href="/research/model_registry_v3.json" download>Download registry JSON</a></details></article>}</div></section>}
  </main>;
}
