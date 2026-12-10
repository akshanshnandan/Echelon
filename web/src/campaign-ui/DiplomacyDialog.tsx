// Diplomacy dialog: relations with every other nation and the orders the core would accept this turn.
import { useEffect, useRef } from "react";
import { acceptsAlliance, acceptsPeace, diplomacyProblem, world, type CampaignState, type NationId, type Order } from "../campaign";
import { nationName, reasonText } from "./labels";

type Diplomatic = Extract<Order, { target: NationId }>;
const actions: { type: Diplomatic["type"]; label: string }[] = [
  { type: "declareWar", label: "Declare war" },
  { type: "proposePeace", label: "Offer peace" },
  { type: "proposeAlliance", label: "Propose alliance" },
  { type: "breakAlliance", label: "Break alliance" },
];
const relationLabel = { peace: "At peace", war: "At war", alliance: "Allied", truce: "Truce" } as const;

export function DiplomacyDialog({ state, player, draft, onOrder, onClose }: {
  state: CampaignState; player: NationId; draft: Order[]; onOrder(order: Diplomatic): void; onClose(): void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);
  const others = state.nations.filter(n => n.id !== player && !n.eliminated).map(n => n.id);
  const pending = (target: NationId) => draft.find((o): o is Diplomatic => "target" in o && o.target === target);

  return (
    <div className="cmp-backdrop" onClick={onClose}>
      <div className="cmp-dialog" role="dialog" aria-modal="true" aria-labelledby="cmp-diplomacy-title" tabIndex={-1} ref={ref}
        onClick={e => e.stopPropagation()}>
        <h2 id="cmp-diplomacy-title" className="cmp-panel__title">Diplomacy</h2>
        <p className="cmp-muted">Proposals are answered when the turn resolves, by each court's fixed rule; the forecast reflects the map as it stands now.</p>
        <ul className="cmp-courts">
          {others.map(other => {
            const entry = world.relationEntry(state, player, other);
            const state_ = world.relation(state, player, other);
            const queued = pending(other);
            return (
              <li key={other} className="cmp-court" aria-label={nationName(state, other)}>
                <div className="cmp-court__head">
                  <strong>{nationName(state, other)}</strong>
                  <span className="cmp-relation" data-relation={state_}>
                    {state_ === "self" ? "" : relationLabel[state_]}{state_ === "truce" && entry?.until != null ? ` until turn ${entry.until}` : ""}
                  </span>
                </div>
                <div className="cmp-actions">
                  {actions.map(({ type, label }) => {
                    const order = { type, target: other } as Diplomatic;
                    const problem = diplomacyProblem(state, player, order);
                    const forecast = type === "proposePeace" && !problem ? (acceptsPeace(state, other, player) ? "likely accepted" : "likely refused")
                      : type === "proposeAlliance" && !problem ? (acceptsAlliance(state, other, player) ? "likely accepted" : "likely refused") : null;
                    return (
                      <button key={type} type="button" className={`cmp-btn${type === "declareWar" ? " cmp-btn--primary" : ""}`}
                        disabled={!!problem} aria-pressed={queued?.type === type} title={problem ? reasonText(problem) : forecast ?? undefined}
                        onClick={() => onOrder(order)}>
                        {label}{forecast ? <small> · {forecast}</small> : null}
                      </button>
                    );
                  })}
                </div>
              </li>
            );
          })}
        </ul>
        <div className="cmp-actions cmp-actions--end">
          <button type="button" className="cmp-btn" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}
