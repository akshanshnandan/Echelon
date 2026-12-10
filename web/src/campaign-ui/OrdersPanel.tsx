// Order sheet: the selected army's route, recruitment and the draft orders with the core validator's verdicts.
import { useState } from "react";
import { pathProblem, recruitProblem, validateOrders, world, type CampaignState, type NationId, type Order, type ProvinceId } from "../campaign";
import type { UnitKind } from "../gameplay/catalog";
import { describeOrder, provinceName, reasonText, unitName } from "./labels";

export type OrdersPanelProps = {
  state: CampaignState;
  player: NationId;
  draft: Order[];
  selectedArmy: number | null;
  route: ProvinceId[];
  recruitSite: ProvinceId | null;
  onAddOrder(order: Order): void;
  onRemoveOrder(index: number): void;
  onClearRoute(): void;
  onRecruitSite(id: ProvinceId): void;
};

export function OrdersPanel(props: OrdersPanelProps) {
  const { state, player, draft, selectedArmy, route, recruitSite } = props;
  const [kind, setKind] = useState<UnitKind>("line");
  const army = state.armies.find(a => a.id === selectedArmy && a.owner === player);
  const problem = army && route.length ? pathProblem(state, army, route) : null;
  const sites = state.provinces.filter(p => p.owner === player && world.provinceDef(state, p.id).city).map(p => p.id);
  const site = recruitSite && sites.includes(recruitSite) ? recruitSite : sites[0];
  const recruitIssue = site ? recruitProblem(state, player, site, kind) : "no-city";
  const verdict = validateOrders(state, { [player]: draft });
  const rejectedAt = new Map(verdict.rejected.map(r => [r.index, r.reason]));
  const regimentSummary = army && Object.entries(army.regiments.reduce<Record<string, number>>((m, r) => ({ ...m, [r.kind]: (m[r.kind] ?? 0) + 1 }), {}))
    .map(([k, n]) => `${n} × ${unitName(k as UnitKind)}`).join(", ");

  return (
    <section className="cmp-panel cmp-orders" aria-label="Orders">
      <h2 className="cmp-panel__title">Orders</h2>
      {army ? (
        <div className="cmp-orders__army">
          <h3>Army {army.id} at {provinceName(state, army.location)}</h3>
          <p>{regimentSummary}. Strength {world.armyStrength(army)}, movement {world.armyMovement(army)}.</p>
          <p className="cmp-orders__route">
            Route: {route.length ? route.map(id => provinceName(state, id)).join(" → ") : "click neighbouring provinces on the map to plot a march."}
          </p>
          {problem && <p className="cmp-warning" role="alert">{reasonText(problem)}</p>}
          <div className="cmp-actions">
            <button type="button" className="cmp-btn cmp-btn--primary" disabled={!route.length || !!problem}
              onClick={() => props.onAddOrder({ type: "move", army: army.id, path: route })}>Order march</button>
            <button type="button" className="cmp-btn" disabled={!route.length} onClick={props.onClearRoute}>Clear route</button>
            <button type="button" className="cmp-btn" onClick={() => props.onAddOrder({ type: "disband", army: army.id })}>Disband</button>
          </div>
        </div>
      ) : <p className="cmp-muted">Select one of your army banners on the map to give it orders.</p>}

      <fieldset className="cmp-recruit">
        <legend>Raise a regiment</legend>
        <label>City
          <select value={site ?? ""} onChange={e => props.onRecruitSite(e.target.value)} disabled={!sites.length}>
            {sites.map(id => <option key={id} value={id}>{provinceName(state, id)}</option>)}
          </select>
        </label>
        <label>Regiment
          <select value={kind} onChange={e => setKind(e.target.value as UnitKind)}>
            {world.unitKinds.map(k => <option key={k} value={k}>{unitName(k)} · {world.recruitCost(k)} gold · upkeep {world.upkeepOf(k)}</option>)}
          </select>
        </label>
        {recruitIssue && <p className="cmp-muted">{reasonText(recruitIssue)}</p>}
        <button type="button" className="cmp-btn" disabled={!site || !!recruitIssue}
          onClick={() => site && props.onAddOrder({ type: "recruit", province: site, kind })}>Add recruitment</button>
      </fieldset>

      <h3 className="cmp-orders__heading">This turn's orders</h3>
      {draft.length ? (
        <ol className="cmp-draft">
          {draft.map((order, index) => (
            <li key={index} data-rejected={rejectedAt.has(index) || undefined}>
              <span>{describeOrder(state, order)}</span>
              {rejectedAt.has(index) && <small className="cmp-warning"> · {reasonText(rejectedAt.get(index)!)}</small>}
              <button type="button" className="cmp-btn cmp-btn--small" aria-label={`Cancel: ${describeOrder(state, order)}`}
                onClick={() => props.onRemoveOrder(index)}>×</button>
            </li>
          ))}
        </ol>
      ) : <p className="cmp-muted">No orders yet. Armies without orders hold their ground.</p>}
    </section>
  );
}
