export type FinalTestSummary = {
  schema_version: number;
  scenario_pool: string;
  total_battles: number;
  simulator_seed_count: number;
  comparisons: {group: "fixed" | "mixed" | "cem"; opponent: string;
    mean_score: number; score_ci95_hierarchical: [number, number];
    scores_by_run: number[]; battles: number}[];
  models: {id: string; group: string; by_map: Record<string, number>}[];
};

const percent = (value: number) => `${(value * 100).toFixed(1)}%`;
const names = {fixed: "PPO fixed 50K", mixed: "PPO mixed 50K", cem: "CEM generation 8"};

export function FinalTestStudy({data, map}: {data: FinalTestSummary; map: string}) {
  if (data.schema_version !== 1 || data.scenario_pool !== "reserved-final-v1" ||
      data.total_battles !== 8640 || data.comparisons.length !== 9 || data.models.length !== 9) {
    return <p role="alert">The frozen final-test artifact is incompatible.</p>;
  }
  return <section className="research-view" aria-label="Frozen final test">
    <div className="research-context"><div><h2>The final AI tournament</h2>
      <p>Nine trained generals played {data.total_battles.toLocaleString()} battles against programmed opponents on battle setups set aside for this test. All three groups scored below 50% against the balanced and defensive generals. The mixed-practice group scored above 50% against the aggressive general. Scores count a win as one point and a draw as half a point.</p>
    </div></div>
    <details className="research-details"><summary>Technical Details</summary>
      <p className="research-note">Reserved deployment seeds 200000–200019 · 9 pinned checkpoints · {data.total_battles.toLocaleString()} battles. Model choices and metrics were committed before these outcomes were opened.</p>
      {map === "all" ? <div className="research-table-scroll"><table className="experiment-table"><thead><tr><th>Model group</th><th>Opponent</th><th>Score</th><th>95% interval</th><th>Three independent runs</th><th>Battles</th></tr></thead>
        <tbody>{data.comparisons.map((item)=><tr key={`${item.group}:${item.opponent}`}><th scope="row">{names[item.group]}</th><td>{item.opponent}</td><td>{percent(item.mean_score)}</td><td>{percent(item.score_ci95_hierarchical[0])}–{percent(item.score_ci95_hierarchical[1])}</td><td>{item.scores_by_run.map(percent).join(" · ")}</td><td>{item.battles}</td></tr>)}</tbody></table></div> :
        <div className="research-table-scroll"><table className="experiment-table"><thead><tr><th>Checkpoint</th><th>{map === "open_field" ? "Open Field" : "Ridge and Forest"} score</th><th>Battles</th></tr></thead>
        <tbody>{data.models.map((item)=><tr key={item.id}><th scope="row">{item.id}</th><td>{percent(item.by_map[map])}</td><td>480</td></tr>)}</tbody></table></div>}
      <p className="research-note">Win plus half draw against each scripted opponent. Intervals resample three training runs and 20 simulator seeds; only three runs make them imprecise. Scripted generals can issue several orders per turn, while each candidate agent issues one. Map scores combine all three opponents and have no interval. These are 4v4 Command v4 results, not public live model rankings.</p>
      <div className="final-downloads"><a className="research-data-link" href="/research/command_final_summary_v1.json" download>Download frozen summary</a>
      <a className="research-data-link" href="/research/command_final_battles_v1.json" download>Download every battle row</a></div>
    </details>
  </section>;
}
