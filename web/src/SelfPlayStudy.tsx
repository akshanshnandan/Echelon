import { useState } from "react";
import type { AdvancedCurvesData } from "./AdvancedResearch";

type Metric = "mean_terminal_reward_100" | "policy_loss" | "value_loss" | "entropy_loss";
type Point = {steps:number;mean_terminal_reward_100:number|null;policy_loss:number|null;
  value_loss:number|null;entropy_loss:number|null};
type Stage = {stage:number;steps:number;episodes:number;invalid_actions:number;
  training_wall_seconds:number;opponent_selections:Record<string,number>;rollouts:Point[]};
export type SelfPlayData = {schema_version:number;scenario_pool:string;reserved_final_test_opened:boolean;
  source_steps:number;steps_per_stage:number;
  runs:{id:string;source_sha256:string;stages:Stage[]}[];
  comparisons:{stage:number;opponent_kind:"scripted"|"candidate";opponent:string;
    network_seeds:number;deployment_seeds:number;mean_score:number;
    scores_by_run:number[];score_ci95_hierarchical_bootstrap:[number,number]}[]};
const labels:Record<Metric,string> = {
  mean_terminal_reward_100:"Mean terminal reward, last 100 episodes",
  policy_loss:"Policy loss",value_loss:"Value loss",entropy_loss:"Entropy loss",
};
const percent=(value:number)=>`${(value*100).toFixed(1)}%`;

export function SelfPlayStudy({data,sparse}:{data:SelfPlayData;sparse:AdvancedCurvesData}) {
  const [metric,setMetric]=useState<Metric>("mean_terminal_reward_100");
  const runs=data.runs;
  const allPoints=runs.flatMap((run)=>run.stages.flatMap((stage)=>stage.rollouts));
  const values=allPoints.map((point)=>point[metric]).filter((value):value is number=>
    typeof value==="number" && Number.isFinite(value));
  const low=Math.min(0,...values),high=Math.max(0,...values),span=Math.max(high-low,1e-6);
  const maxSteps=data.steps_per_stage*2;
  const colors=["#d4b77e","#8ec3b0","#c9938b"];
  const points=(stage:Stage)=>stage.rollouts.filter((point)=>point[metric]!==null &&
    Number.isFinite(point[metric])).map((point)=>`${(48+(point.steps-data.source_steps)/maxSteps*594).toFixed(2)},${(224-(point[metric]! -low)/span*186).toFixed(2)}`).join(" ");
  if (runs.length!==3 || runs.some((run)=>run.stages.length!==2) ||
      data.comparisons.length!==10 || data.reserved_final_test_opened) {
    return <p role="alert">Self-play research artifact is incomplete.</p>;
  }
  return <section className="research-view architecture-study" aria-label="Staged self-play experiment">
    <div className="research-context"><div><h2>AI learning by fighting itself</h2><p>We gave three trained generals more practice against a mix of programmed opponents and saved versions of learned generals. Their average score against the balanced programmed general fell from 22.3% to 18.3%. Finding a practice mix that helps against unfamiliar opponents remains open.</p></div></div>
    <div className="research-filters"><label>Training metric <select aria-label="Self-play training metric" value={metric} onChange={(event)=>setMetric(event.target.value as Metric)}>{Object.entries(labels).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label></div>
    <details className="research-details"><summary>Technical Details</summary>
      <p className="research-note">Three independent 50K PPO checkpoints continued through two 8,192-decision stages. The panel includes scripted and equal-command-budget opponents.</p>
      <svg className="research-chart" viewBox="0 0 680 270" role="img" aria-label={`${labels[metric]} across self-play training rollouts`}>
        {[0,.5,1].map((fraction)=><g key={fraction}><line x1="48" x2="642" y1={224-fraction*186} y2={224-fraction*186} stroke="#506567"/><text x="4" y={228-fraction*186} fill="#bbc9c3" fontSize="11">{(low+fraction*span).toFixed(2)}</text></g>)}
        {runs.flatMap((run,index)=>run.stages.map((stage)=><polyline key={`${run.id}-${stage.stage}`} points={points(stage)} fill="none" stroke={colors[index]} strokeWidth="1.5"><title>{run.id}, stage {stage.stage}</title></polyline>))}
        <text x="48" y="254" fill="#bbc9c3" fontSize="11">0 added decisions</text><text x="522" y="254" fill="#bbc9c3" fontSize="11">{maxSteps.toLocaleString()} added</text>
      </svg>
      <div className="research-chart-legend">{runs.map((run,index)=><span key={run.id} style={{color:colors[index]}}>self-play · seed {index}</span>)}</div>
      <div className="research-table-scroll"><table className="experiment-table"><thead><tr><th>Stage</th><th>Opponent</th><th>Source sparse score</th><th>Self-play score</th><th>95% interval</th><th>Battles</th></tr></thead><tbody>{data.comparisons.map((row)=>{
        const baseline=row.opponent_kind==="scripted"?sparse.comparisons.find((item)=>item.training_distribution==="mixture" && item.steps===data.source_steps && item.opponent===row.opponent):undefined;
        return <tr key={`${row.stage}-${row.opponent_kind}-${row.opponent}`}><th scope="row">{row.stage}</th><td>{row.opponent_kind==="scripted"?row.opponent:`vs ${row.opponent} PPO`}</td><td>{baseline?percent(baseline.mean_score):"—"}</td><td>{percent(row.mean_score)}</td><td>{percent(row.score_ci95_hierarchical_bootstrap[0])}–{percent(row.score_ci95_hierarchical_bootstrap[1])}</td><td>{row.network_seeds*row.deployment_seeds*8}</td></tr>;
      })}</tbody></table></div>
      <p className="research-note">Source scores against scripted generals are from the same development grid at 50,048 decisions. Candidate comparisons give each army one simultaneous decision every 30 ticks; scripted generals can issue several orders. Intervals resample training runs and deployment seeds. The rolling training metric restarts at each stage boundary. The study excluded reserved final-test scenarios.</p>
      <a className="research-data-link" href="/research/selfplay_v2_curves_v1.json" download>Download self-play curves and grouped comparisons</a>
      <a className="research-data-link" href="/research/selfplay_v2_battles_v1.json" download>Download every matched self-play battle row</a>
    </details>
  </section>;
}
