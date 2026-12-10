// Treasury ledger: last turn's audited ledger plus a projection from the core's income and upkeep rules.
import { world, type CampaignState, type NationId, type Order } from "../campaign";
import { nationName } from "./labels";

export function Ledger({ state, player, draft }: { state: CampaignState; player: NationId; draft: Order[] }) {
  const nation = world.nationState(state, player)!;
  const income = world.nationIncome(state, player);
  const upkeep = world.nationUpkeep(state, player);
  const recruiting = draft.reduce((sum, o) => sum + (o.type === "recruit" ? world.recruitCost(o.kind) : 0), 0);
  const projected = nation.treasury + income - recruiting - upkeep;
  const last = nation.ledger;
  const rows: [string, number | string][] = [
    ["Treasury", nation.treasury],
    ["Income (current holdings)", `+${income}`],
    ["Recruitment ordered", recruiting ? `−${recruiting}` : "0"],
    ["Upkeep (regiments and forts)", `−${upkeep}`],
  ];
  return (
    <section className="cmp-panel cmp-ledger" aria-label="Treasury ledger">
      <h2 className="cmp-panel__title">Treasury · {nationName(state, player)}</h2>
      <table className="cmp-table">
        <tbody>
          {rows.map(([label, value]) => <tr key={label}><th scope="row">{label}</th><td>{value}</td></tr>)}
        </tbody>
        <tfoot>
          <tr data-warn={projected < 0 || undefined}>
            <th scope="row">Projected after this turn</th><td>{projected}</td>
          </tr>
        </tfoot>
      </table>
      {projected < 0 && <p className="cmp-warning" role="note">Upkeep would go unpaid and regiments would desert. Disband an army or cancel recruitment.</p>}
      {last && (
        <p className="cmp-ledger__last">
          Last turn: {last.start} + {last.income} income − {last.recruitment} recruitment − {last.upkeepPaid} upkeep
          {last.upkeepPaid < last.upkeepDue ? ` (of ${last.upkeepDue} due)` : ""} = {last.end}
        </p>
      )}
      <p className="cmp-ledger__note">Projection uses current holdings; sieges and captures during the turn can change income.</p>
    </section>
  );
}
