export type SizeTransferData = {
  schema_version:number;scenario_pool:string;reserved_final_test_opened:boolean;
  simulator_seeds:number[];total_battles:number;total_decisions:number;
  field_live_play_supported:boolean;
  comparisons:{training_distribution:string;opponent:string;score_4v4:number;score_8v8:number;
    field_minus_skirmish:number;field_minus_skirmish_ci95_seed_bootstrap:[number,number]}[];
};
const percent=(value:number)=>`${(value*100).toFixed(1)}%`;

export function SizeTransferStudy({data}:{data:SizeTransferData}) {
  return <section className="research-view architecture-study size-transfer-study" aria-label="Experimental size transfer">
    <div className="research-context"><div><h2>Can a small-army general command a bigger army?</h2><p>We took two generals that had practiced with four formations per side and tried them with eight. Their scores dropped sharply against balanced and defensive opponents. These models remain limited to four formations per side in local live play.</p></div></div>
    <details className="research-details"><summary>Technical Details</summary>
      <p className="research-note">Two 4v4-trained PPO checkpoints faced matched 4v4 controls and unfamiliar 8v8 battles on five explicit simulator seeds.</p>
      <div className="research-table-scroll"><table className="experiment-table"><thead><tr><th>50K policy</th><th>Opponent</th><th>4v4 score</th><th>8v8 score</th><th>8v8 − 4v4</th><th>95% paired interval</th></tr></thead><tbody>{data.comparisons.map((row)=><tr key={`${row.training_distribution}-${row.opponent}`}><th scope="row">{row.training_distribution}</th><td>{row.opponent}</td><td>{percent(row.score_4v4)}</td><td>{percent(row.score_8v8)}</td><td>{percent(row.field_minus_skirmish)}</td><td>{percent(row.field_minus_skirmish_ci95_seed_bootstrap[0])} to {percent(row.field_minus_skirmish_ci95_seed_bootstrap[1])}</td></tr>)}</tbody></table></div>
      <p className="research-note">{data.total_battles} real battles; {data.total_decisions.toLocaleString()} decisions. Intervals resample only five simulator seeds and exclude training-run variation. Size, roster, and battlefield dimensions change together. This experiment used development scenarios only.</p>
      <a className="research-data-link" href="/research/size_transfer_v1.json" download>Download all 480 battle rows and paired comparisons</a>
    </details>
  </section>;
}
