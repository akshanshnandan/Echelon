import { useState } from "react";
import type { AdvancedCurvesData } from "./AdvancedResearch";
import { EPISODE_WINDOW_WARMUP, ResumeMarks, ResumeNote, resumeSteps, rolloutPath } from "./researchChart";

type Metric = "mean_terminal_reward_100" | "policy_loss" | "value_loss" | "entropy_loss";
type Comparison = {opponent:string;entity_mean_score:number;mlp_mean_score:number;
  entity_minus_mlp:number;paired_ci95_hierarchical:[number,number];battle_count_per_architecture:number};
export type EntityComparisonData = {schema_version:number;steps:number;scenario_pool:string;
  reserved_final_test_opened:boolean;comparisons:Comparison[];
  runs:{network_seed:number;entity:{parameter_count:number;training_wall_seconds:number;
    deployment_scores:Record<string,number[]>};mlp:{parameter_count:number;training_wall_seconds:number}}[]};
const labels:Record<Metric,string>={mean_terminal_reward_100:"Mean terminal reward, last 100 episodes",
  policy_loss:"Policy loss",value_loss:"Value loss",entropy_loss:"Entropy loss"};
const percent=(value:number)=>`${(value*100).toFixed(1)}%`;

export function EntityAdvancedStudy({curves,comparison}:{curves:AdvancedCurvesData;comparison:EntityComparisonData}) {
  const [metric,setMetric]=useState<Metric>("mean_terminal_reward_100");
  if(curves.runs.length!==3 || comparison.runs.length!==3 || comparison.comparisons.length!==3 ||
     comparison.steps!==25024 || comparison.reserved_final_test_opened) {
    return <p role="alert">The extended entity comparison is incomplete.</p>;
  }
  const values=curves.runs.flatMap((run)=>run.rollouts.map((point)=>point[metric])
    .filter((value):value is number=>value!==null && Number.isFinite(value)));
  const low=Math.min(0,...values),high=Math.max(0,...values),span=Math.max(high-low,1e-6);
  const colors=["#d4b77e","#8ec3b0","#c9938b"];
  const x=(steps:number)=>48+steps/comparison.steps*594;
  const windowed=metric==="mean_terminal_reward_100";
  const line=(run:AdvancedCurvesData["runs"][number])=>rolloutPath(run.rollouts,(point)=>point[metric],run.segments,x,(value)=>224-(value-low)/span*186,windowed?EPISODE_WINDOW_WARMUP:0);
  const resumes=resumeSteps(curves.runs);
  return <section className="research-view architecture-study" aria-label="Extended entity encoder comparison">
    <div className="research-context"><div><h2>Which AI understands the battlefield better?</h2><p>We compared two ways for an AI to read the battlefield. The smaller model looked at formations using the same rules for each. It scored lower than the model that read the battlefield as a single list, so this version did not improve play.</p></div></div>
    <div className="research-filters"><label>Entity training metric <select aria-label="Entity training metric" value={metric} onChange={(event)=>setMetric(event.target.value as Metric)}>{Object.entries(labels).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label></div>
    <details className="research-details"><summary>Technical Details</summary>
      <p className="research-note">Three explicit-scenario runs per architecture, matched by network seed and development deployment. Command v4 and sparse action/reward v1 were unchanged.</p>
      <svg className="research-chart" viewBox="0 0 680 270" role="img" aria-label={`${labels[metric]} across three entity encoder runs`}>
        {[0,.5,1].map((fraction)=><g key={fraction}><line x1="48" x2="642" y1={224-fraction*186} y2={224-fraction*186} stroke="#506567"/><text x="4" y={228-fraction*186} fill="#bbc9c3" fontSize="11">{(low+fraction*span).toFixed(2)}</text></g>)}
        <ResumeMarks steps={resumes} x={x}/>
        {curves.runs.map((run,index)=><path key={run.experiment_id} d={line(run)} fill="none" stroke={colors[index]} strokeWidth="1.5"><title>Entity seed {run.network_seed}</title></path>)}
        <text x="48" y="254" fill="#bbc9c3" fontSize="11">0 decisions</text><text x="642" y="254" textAnchor="end" fill="#bbc9c3" fontSize="11">25,024 decisions</text>
      </svg>
      <ResumeNote steps={resumes} windowed={windowed}/>
      <div className="research-chart-legend">{curves.runs.map((run,index)=><span key={run.experiment_id} style={{color:colors[index]}}>entity · seed {run.network_seed}</span>)}</div>
      <div className="research-table-scroll"><table className="experiment-table"><thead><tr><th>Opponent</th><th>MLP score</th><th>Entity score</th><th>Entity − MLP</th><th>Paired 95% interval</th><th>Battles each</th></tr></thead><tbody>{comparison.comparisons.map((row)=><tr key={row.opponent}><th scope="row">{row.opponent}</th><td>{percent(row.mlp_mean_score)}</td><td>{percent(row.entity_mean_score)}</td><td>{percent(row.entity_minus_mlp)}</td><td>{percent(row.paired_ci95_hierarchical[0])} to {percent(row.paired_ci95_hierarchical[1])}</td><td>{row.battle_count_per_architecture}</td></tr>)}</tbody></table></div>
      <p className="research-note">The entity model has 37,456 parameters versus 134,800 for the MLP. Paired intervals resample training runs and deployment seeds; only development scenarios were opened. The rolling training metric restarts at the 8K continuation boundary, so the line breaks there and resumes after the warm-up described under the chart. Entity seed 0 had an anomalous local wall-time stall, so training speed is not a controlled inference result. The 8K historical study below used a different training stream.</p>
      <a className="research-data-link" href="/research/entity_advanced_curves_v1.json" download>Download entity training curves</a>
      <a className="research-data-link" href="/research/entity_architecture_25k_v1.json" download>Download paired scores and provenance</a>
      <a className="research-data-link" href="/research/entity_architecture_25k_battles_v1.json" download>Download all matched battle rows</a>
    </details>
  </section>;
}
