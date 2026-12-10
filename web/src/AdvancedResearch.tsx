import { useMemo, useState } from "react";
import { EPISODE_WINDOW_WARMUP, ResumeMarks, ResumeNote, resumeSteps, rolloutPath, type TrainingSegment } from "./researchChart";

type Metric = "mean_terminal_reward_100" | "policy_loss" | "value_loss" | "entropy_loss";
type Rollout = { steps:number;mean_terminal_reward_100:number|null;policy_loss:number|null;
  value_loss:number|null;entropy_loss:number|null;invalid_actions:number;decisions_per_second:number };
export type AdvancedCurvesData = { schema_version:number;scenario_pool:string;reserved_final_test_opened:boolean;
  runs:{experiment_id:string;network_seed:number;opponent_distribution:string;reward_version?:number;completed_steps:number;
    completed_episodes:number;invalid_actions:number;rollouts:Rollout[];segments?:TrainingSegment[];
    milestones:{steps:number;checkpoint_sha256:string;development_scores:Record<string,number>}[]}[];
  comparisons:{training_distribution:string;steps:number;opponent:string;network_seeds:number;
    deployment_seeds:number;scores_by_run:number[];mean_score:number;
    score_ci95_hierarchical_bootstrap:[number,number]}[] };

const metrics:Record<Metric,string> = {
  mean_terminal_reward_100:"Mean terminal reward, last 100 episodes",
  policy_loss:"Policy loss",
  value_loss:"Value loss",
  entropy_loss:"Entropy loss",
};
const percentage=(value:number)=>`${(value*100).toFixed(1)}%`;

export function AdvancedResearch({data}:{data:AdvancedCurvesData}) {
  const [metric,setMetric]=useState<Metric>("mean_terminal_reward_100");
  const [distribution,setDistribution]=useState("all");
  const runs=useMemo(()=>data.runs.filter((run)=>distribution==="all" || run.opponent_distribution===distribution),[data,distribution]);
  const values=runs.flatMap((run)=>run.rollouts.map((point)=>point[metric]).filter((value):value is number=>value!==null && Number.isFinite(value)));
  const low=Math.min(...values,0),high=Math.max(...values,0);
  const span=Math.max(1e-6,high-low);
  const maxSteps=Math.max(...data.runs.map((run)=>run.completed_steps));
  const colors=["#d4b77e","#8ec3b0","#c9938b","#8da9ca","#c0a8cc","#9dba8d"];
  const x=(steps:number)=>48+steps/maxSteps*594;
  const windowed=metric==="mean_terminal_reward_100";
  const line=(run:AdvancedCurvesData["runs"][number])=>rolloutPath(run.rollouts,(point)=>point[metric],run.segments,x,(value)=>224-(value-low)/span*186,windowed?EPISODE_WINDOW_WARMUP:0);
  const resumes=resumeSteps(runs);
  const comparisons=data.comparisons.filter((row)=>distribution==="all" || row.training_distribution===distribution);
  return <section className="research-view architecture-study" aria-label="Advanced PPO training study">
    <div className="research-context"><div><h2>Does more practice make AI better?</h2><p>We tested the same generals at about 25,000, 50,000 and 100,000 practice decisions. The generals that trained against one opponent improved at first, then slipped against all three opponents by the last check. More practice alone did not make these generals more reliable.</p></div></div>
    <details className="research-details"><summary>Technical Details</summary>
      <p className="research-note">Actual rollout metrics and matched development checkpoint scores. Three independent network seeds per training distribution.</p>
      <div className="research-filters"><label>Training distribution <select aria-label="Training distribution" value={distribution} onChange={(event)=>setDistribution(event.target.value)}><option value="all">Both</option><option value="balanced">Fixed balanced</option><option value="mixture">Mixed opponents</option></select></label><label>Training metric <select aria-label="Training metric" value={metric} onChange={(event)=>setMetric(event.target.value as Metric)}>{Object.entries(metrics).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label></div>
      <svg className="research-chart" viewBox="0 0 680 270" role="img" aria-label={`${metrics[metric]} across all recorded training rollouts`}>
        {[0,.5,1].map((fraction)=><g key={fraction}><line x1="48" x2="642" y1={224-fraction*186} y2={224-fraction*186} stroke="#506567"/><text x="4" y={228-fraction*186} fill="#bbc9c3" fontSize="11">{(low+fraction*span).toFixed(2)}</text></g>)}
        <ResumeMarks steps={resumes} x={x}/>
        {runs.map((run)=>{const color=colors[data.runs.indexOf(run)%colors.length];return <path key={run.experiment_id} d={line(run)} fill="none" stroke={color} strokeWidth="1.5" opacity=".85"><title>{run.experiment_id}</title></path>;})}
        <text x="48" y="254" fill="#bbc9c3" fontSize="11">0 decisions</text><text x="642" y="254" textAnchor="end" fill="#bbc9c3" fontSize="11">{maxSteps.toLocaleString()} decisions</text>
      </svg>
      <ResumeNote steps={resumes} windowed={windowed}/>
      <div className="research-chart-legend">{runs.map((run)=><span key={run.experiment_id} style={{color:colors[data.runs.indexOf(run)%colors.length]}}>{run.opponent_distribution} · seed {run.network_seed}</span>)}</div>
      <div className="research-table-scroll"><table className="experiment-table"><thead><tr><th>Training</th><th>Decisions</th><th>Opponent</th><th>Mean score</th><th>95% interval</th><th>Battles</th></tr></thead><tbody>{comparisons.map((row)=><tr key={`${row.training_distribution}-${row.steps}-${row.opponent}`}><th scope="row">{row.training_distribution}</th><td>{row.steps.toLocaleString()}</td><td>{row.opponent}</td><td>{percentage(row.mean_score)}</td><td>{percentage(row.score_ci95_hierarchical_bootstrap[0])}–{percentage(row.score_ci95_hierarchical_bootstrap[1])}</td><td>{row.network_seeds*row.deployment_seeds*8}</td></tr>)}</tbody></table></div>
      <p className="research-note">Intervals resample independent training runs and deployment seeds. The pools use development scenarios only. Group commands in action v2 use a different order budget and are reported separately.</p>
      <a className="research-data-link" href="/research/advanced_curves_v1.json" download>Download every recorded rollout and checkpoint comparison</a>
    </details>
  </section>;
}
