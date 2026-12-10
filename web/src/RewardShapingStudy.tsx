import { useState } from "react";
import type { AdvancedCurvesData } from "./AdvancedResearch";
import { EPISODE_WINDOW_WARMUP, ResumeMarks, ResumeNote, resumeSteps, rolloutPath } from "./researchChart";

type Point = {steps:number;mean_episode_return_100?:number|null;policy_loss:number|null;
  value_loss:number|null;entropy_loss:number|null};
type Metric = "mean_episode_return_100" | "policy_loss" | "value_loss" | "entropy_loss";
const labels:Record<Metric,string> = {
  mean_episode_return_100:"Episode return, last 100 episodes",
  policy_loss:"Policy loss", value_loss:"Value loss", entropy_loss:"Entropy loss",
};
const percent=(value:number)=>`${(value*100).toFixed(1)}%`;

export function RewardShapingStudy({sparse,shaped}:{sparse:AdvancedCurvesData;shaped:AdvancedCurvesData}) {
  const [metric,setMetric]=useState<Metric>("mean_episode_return_100");
  const runs=shaped.runs;
  const values=runs.flatMap((run)=>run.rollouts.map((point)=>(point as Point)[metric])
    .filter((value):value is number=>typeof value==="number" && Number.isFinite(value)));
  const low=Math.min(0,...values),high=Math.max(0,...values),span=Math.max(high-low,1e-6);
  const maxSteps=Math.max(...runs.map((run)=>run.completed_steps));
  const colors=["#d4b77e","#8ec3b0","#c9938b"];
  const x=(steps:number)=>48+steps/maxSteps*594;
  const windowed=metric==="mean_episode_return_100";
  const line=(run:AdvancedCurvesData["runs"][number])=>rolloutPath(run.rollouts as Point[],(point)=>point[metric],run.segments,x,(value)=>224-(value-low)/span*186,windowed?EPISODE_WINDOW_WARMUP:0);
  const resumes=resumeSteps(runs);
  const comparisons=shaped.comparisons.map((row)=>({row,sparse:sparse.comparisons.find((baseline)=>
    baseline.training_distribution==="mixture" && baseline.steps===row.steps && baseline.opponent===row.opponent)}));
  if (runs.length!==3 || runs.some((run)=>run.reward_version!==2) ||
      comparisons.length!==6 || comparisons.some((item)=>!item.sparse)) {
    return <p role="alert">Reward comparison artifact is incomplete.</p>;
  }
  return <section className="research-view architecture-study" aria-label="Potential reward experiment">
    <div className="research-context"><div><h2>Do hints during battle help AI learn?</h2><p>We gave the generals feedback during battle as well as at the end. In these trials, the extra feedback lowered average scores against every opponent at both checks. We kept end-of-battle feedback as the default.</p></div></div>
    <div className="research-filters"><label>Training metric <select aria-label="Shaped training metric" value={metric} onChange={(event)=>setMetric(event.target.value as Metric)}>{Object.entries(labels).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label></div>
    <details className="research-details"><summary>Technical Details</summary>
      <p className="research-note">Three new mixed-opponent PPO runs used potential-based reward shaping and were compared with sparse-reward runs at the same decision budgets and development scenarios.</p>
      <svg className="research-chart" viewBox="0 0 680 270" role="img" aria-label={`${labels[metric]} across shaped-reward training rollouts`}>
        {[0,.5,1].map((fraction)=><g key={fraction}><line x1="48" x2="642" y1={224-fraction*186} y2={224-fraction*186} stroke="#506567"/><text x="4" y={228-fraction*186} fill="#bbc9c3" fontSize="11">{(low+fraction*span).toFixed(2)}</text></g>)}
        <ResumeMarks steps={resumes} x={x}/>
        {runs.map((run,index)=><path key={run.experiment_id} d={line(run)} fill="none" stroke={colors[index]} strokeWidth="1.5"><title>{run.experiment_id}</title></path>)}
        <text x="48" y="254" fill="#bbc9c3" fontSize="11">0 decisions</text><text x="642" y="254" textAnchor="end" fill="#bbc9c3" fontSize="11">{maxSteps.toLocaleString()} decisions</text>
      </svg>
      <ResumeNote steps={resumes} windowed={windowed}/>
      <div className="research-chart-legend">{runs.map((run,index)=><span key={run.experiment_id} style={{color:colors[index]}}>shaped · seed {run.network_seed}</span>)}</div>
      <div className="research-table-scroll"><table className="experiment-table"><thead><tr><th>Decisions</th><th>Opponent</th><th>Sparse score</th><th>Sparse 95% interval</th><th>Shaped score</th><th>Shaped 95% interval</th><th>Battles per reward</th></tr></thead><tbody>{comparisons.map(({row,sparse:baseline})=><tr key={`${row.steps}-${row.opponent}`}><th scope="row">{row.steps.toLocaleString()}</th><td>{row.opponent}</td><td>{percent(baseline!.mean_score)}</td><td>{percent(baseline!.score_ci95_hierarchical_bootstrap[0])}–{percent(baseline!.score_ci95_hierarchical_bootstrap[1])}</td><td>{percent(row.mean_score)}</td><td>{percent(row.score_ci95_hierarchical_bootstrap[0])}–{percent(row.score_ci95_hierarchical_bootstrap[1])}</td><td>{row.network_seeds*row.deployment_seeds*8}</td></tr>)}</tbody></table></div>
      <p className="research-note">Scores come from the development pool; intervals resample training runs and deployment seeds. The rolling 100-episode metric restarts at the 25,024-decision continuation, so the line breaks there at a logging boundary, not a change in play. Training scenario allocation uses the same generator, but different episode lengths can change later alignment. This table is descriptive, not a reserved final-test comparison.</p>
      <a className="research-data-link" href="/research/reward_shaping_curves_v1.json" download>Download shaped training curves and checkpoint comparisons</a>
    </details>
  </section>;
}
