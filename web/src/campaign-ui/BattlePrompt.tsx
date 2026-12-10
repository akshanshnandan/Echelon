// Battle prompt (M-D6): when one of the player's armies meets an enemy, the turn pauses on this parchment
// dialog. Auto-resolve uses the analytic bridge; Fight it hands the battle to Field Command. Everything shown
// comes from battleSummary / battleReport, which read the headless core.
import { useEffect, useRef, type KeyboardEvent as ReactKeyboard, type ReactNode } from "react";
import type { BattleRole } from "../campaign";
import { BattlefieldPreview } from "../gameplay/RecruitmentParts";
import type { Size } from "../gameplay/catalog";
import type { BattleReport, BattleSummary, SideSummary } from "./battleFlow";

const roleLabel: Record<BattleRole, string> = { attacker: "Attacker", defender: "Defender" };

/** Modal shell: focuses the first action on open and keeps Tab inside the dialog. */
function BattleDialog({ labelledBy, describedBy, children }: { labelledBy: string; describedBy?: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  // Focus the first action without scrolling to it, so a tall dialog on a phone opens at its title (verifier #553.2).
  useEffect(() => {
    ref.current?.querySelector<HTMLButtonElement>("[data-autofocus]")?.focus({ preventScroll: true });
    if (ref.current) ref.current.scrollTop = 0;
  }, []);
  const trap = (e: ReactKeyboard) => {
    if (e.key !== "Tab" || !ref.current) return;
    const items = [...ref.current.querySelectorAll<HTMLElement>("button:not(:disabled)")];
    if (!items.length) return;
    const first = items[0], last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };
  return (
    <div className="cmp-backdrop cmp-backdrop--battle">
      <div className="cmp-dialog cmp-battle" role="dialog" aria-modal="true" aria-labelledby={labelledBy} aria-describedby={describedBy}
        tabIndex={-1} ref={ref} onKeyDown={trap}>
        {children}
      </div>
    </div>
  );
}

function Side({ side, colour }: { side: SideSummary; colour: string }) {
  return (
    <section className="cmp-battle__side" data-role={side.role} aria-label={`${roleLabel[side.role]}: ${side.name}`}>
      <header className="cmp-battle__sidehead">
        <span className="cmp-swatch" style={{ background: colour }} aria-hidden="true" />
        <span>
          <span className="cmp-eyebrow">{roleLabel[side.role]}{side.you ? " · you" : ""}</span>
          <strong>{side.name}</strong>
        </span>
      </header>
      <p className="cmp-battle__strength">
        Strength <strong>{side.strength}</strong> · {side.fielded} on the field{side.reserve ? `, ${side.reserve} in reserve` : ""}
      </p>
      <ul className="cmp-battle__regiments">
        {side.regiments.map((r, i) => (
          <li key={i} data-reserve={r.fielded ? undefined : true}>
            <span>{r.name}</span><span>{r.strength}{r.fielded ? "" : " · reserve"}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function BattlePrompt({ summary, colours, onAuto, onFight }: {
  summary: BattleSummary; colours: Record<string, string>; onAuto(): void; onFight(): void;
}) {
  const you = summary.attacker.you ? summary.attacker : summary.defender;
  const forecastWinner = summary[summary.forecast.winner];
  return (
    <BattleDialog labelledBy="cmp-battle-title" describedBy="cmp-battle-where">
      <span className="cmp-eyebrow">Battle · turn paused</span>
      <h2 id="cmp-battle-title" className="cmp-battle__title">Battle of {summary.province}</h2>
      <p id="cmp-battle-where" className="cmp-battle__where">
        {summary.terrain}{summary.fortress ? ` · ${summary.fortress}` : ""} · Field Command map: {summary.map}, size {summary.size}
      </p>
      <div className="cmp-battle__body">
        <div className="cmp-battle__sides">
          <Side side={summary.attacker} colour={colours[summary.attacker.nation]} />
          <span className="cmp-battle__versus" aria-hidden="true">vs</span>
          <Side side={summary.defender} colour={colours[summary.defender.nation]} />
        </div>
        <figure className="cmp-battle__map">
          <BattlefieldPreview size={summary.size as Size} map={summary.map === "Crossroads" ? "crossroads" : "orchard"} />
          <figcaption>{summary.map}: you deploy as Blue{you.role === "attacker" ? ", attacking" : ", defending"}.</figcaption>
        </figure>
      </div>
      <p className="cmp-battle__forecast" role="note">
        Auto-resolve forecast: <strong>{forecastWinner.name}</strong> holds the field.
        Strength after: {summary.attacker.name} {summary.attacker.strength} → {summary.attacker.forecast},{" "}
        {summary.defender.name} {summary.defender.strength} → {summary.defender.forecast}.
      </p>
      <ul className="cmp-battle__limits">{summary.limits.map(text => <li key={text}>{text}</li>)}</ul>
      {summary.worn.attacker + summary.worn.defender > 0 && (
        <p className="cmp-warning cmp-battle__worn" role="note">
          Worn regiments: {summary.attacker.name} {summary.worn.attacker}, {summary.defender.name} {summary.worn.defender} take the field
          below full strength. Field Command fields them at full establishment, so fighting by hand favours a worn side;
          auto-resolve counts their real strength.
        </p>
      )}
      <div className="cmp-actions cmp-actions--end">
        <button type="button" className="cmp-btn" onClick={onAuto}>Auto-resolve</button>
        <button type="button" className="cmp-btn cmp-btn--primary" data-autofocus onClick={onFight}>Fight it</button>
      </div>
    </BattleDialog>
  );
}

export function BattleReportCard({ report, onContinue }: { report: BattleReport; onContinue(): void }) {
  const won = report.winner === report.you;
  const { names } = report;
  return (
    <BattleDialog labelledBy="cmp-report-title">
      <span className="cmp-eyebrow">Battle report · fought in Field Command</span>
      <h2 id="cmp-report-title" className="cmp-battle__title">{won ? "Victory" : "Defeat"} at {report.province}</h2>
      <p>{names[report.winner]} holds the field. The campaign re-fought your orders to confirm the result.</p>
      <table className="cmp-table cmp-battle__report">
        <thead><tr><th scope="col">Side</th><th scope="col">Before</th><th scope="col">After</th></tr></thead>
        <tbody>
          {(["attacker", "defender"] as const).map(role => (
            <tr key={role}><th scope="row">{names[role]}{report.you === role ? " (you)" : ""}</th><td>{report.before[role]}</td><td>{report.after[role]}</td></tr>
          ))}
        </tbody>
      </table>
      <div className="cmp-actions cmp-actions--end">
        <button type="button" className="cmp-btn cmp-btn--primary" data-autofocus onClick={onContinue}>Continue</button>
      </div>
    </BattleDialog>
  );
}
