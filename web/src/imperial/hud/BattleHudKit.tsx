// Battle HUD kit: presentational Imperial components for the live battle screen.
// No game state and no rules: Battle.tsx (owned functionally by the 3D battlefield workstream)
// passes data and handlers in. Styling lives in ./hud.css and uses only shared tokens.
import { useId, useLayoutEffect, useRef, type ReactNode, type RefObject } from "react";
import { Crest } from "../Crest";
import { imperialHref } from "../routes";
import "./hud.css";

/** Joins the kit class with an optional caller class (Battle.tsx keeps its e2e and capture hooks on kit elements). */
const cx = (base: string, extra?: string) => extra ? `${base} ${extra}` : base;

export type HudCommandIcon = "move" | "attack" | "hold" | "retreat" | "charge" | "bayonet" | "stop" | "rally"
  | "advance" | "defend" | "entrench" | "skirmish" | "queue" | "formation";

const commandDrawings: Record<HudCommandIcon, ReactNode> = {
  move: <path d="M3 12h14m-5-5 5 5-5 5" />,
  attack: <><circle cx="12" cy="12" r="5" /><path d="M12 2v5m0 10v5M2 12h5m10 0h5" /></>,
  hold: <><path d="M12 3l7 3v6c0 4.5-3 7.6-7 9-4-1.4-7-4.5-7-9V6z" /><path d="M9 12h6" /></>,
  retreat: <path d="M20 7H10a5 5 0 0 0 0 10h7m-3-3 3 3-3 3" />,
  charge: <path d="M13 2 5 13h6l-1 9 8-12h-6z" />,
  bayonet: <path d="M4 20 15 9m0 0 5-6-1 5zM7 14l3 3" />,
  stop: <rect x="6" y="6" width="12" height="12" />,
  rally: <path d="M6 21V3l11 1.5-3 4 3 4L6 11" />,
  advance: <path d="M12 20V5m-6 6 6-6 6 6M6 19h12" />,
  defend: <><path d="M4 18h16" /><path d="M6 18V9l6-4 6 4v9" /></>,
  entrench: <path d="M3 16c3-4 5-4 9-4s6 0 9 4M5 20h14M8 12l2-5h4l2 5" />,
  skirmish: <><path d="M4 12h3m3 0h3m3 0h4" /><path d="m17 8 4 4-4 4" /></>,
  queue: <path d="M5 6h14M5 12h14M5 18h8m3-2 3 2-3 2" />,
  formation: <><rect x="4" y="5" width="16" height="4" /><rect x="4" y="11" width="16" height="4" /><path d="M4 19h16" /></>,
};

/** Engraved order glyph on the shared 24-unit grid, inheriting currentColor. */
export function HudIcon({ name }: { name: HudCommandIcon }) {
  return <svg className="imp-hud-icon" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false">
    {commandDrawings[name]}
  </svg>;
}

/** Compact crest + wordmark that asks to leave the battle (the caller opens LeaveBattleDialog). */
export function HudBrand({ onHome, label = "Echelon home" }: { onHome: () => void; label?: string }) {
  return <button type="button" className="imp-hud-brand" aria-label={label} onClick={onHome}>
    <Crest size={30} className="imp-hud-brand__crest" />
    <span className="imp-hud-brand__word" aria-hidden="true">Echelon</span>
  </button>;
}

/** Native <dialog> leave confirmation. Text matches the shipped battle screen so tests stay valid. */
export function LeaveBattleDialog({ dialogRef, destination, exitLabel, onStay, onLeaveArmy, onLeaveHome,
  homeHref = imperialHref("home") }: {
  dialogRef: RefObject<HTMLDialogElement | null>; destination: "home" | "army"; exitLabel: string;
  onStay: () => void; onLeaveArmy: () => void; onLeaveHome?: () => void; homeHref?: string;
}) {
  const titleId = useId();
  return <dialog ref={dialogRef} className="war-dialog imp-hud-leave field-exit-dialog" aria-labelledby={titleId}>
    <h2 id={titleId}>Leave the battlefield?</h2>
    <p>Your current battle will end when you return to {destination === "army" ? "army selection" : "the main menu"}.</p>
    <div className="field-exit-actions">
      <button type="button" className="parchment-button parchment-button-secondary" onClick={onStay}>Stay in battle</button>
      {destination === "army"
        ? <button type="button" className="parchment-button parchment-button-primary" onClick={onLeaveArmy}>{exitLabel}</button>
        : <a className="parchment-button parchment-button-primary" href={homeHref} onClick={onLeaveHome}>Return to Echelon</a>}
    </div>
  </dialog>;
}

export interface HudSideProgress { side: "blue" | "red"; label: string; text: string; value: number; max: number }

/** Central objective plaque: field name, phase and clock, then the brass progress race or army strength. */
export function HudObjective({ title, status, clock, label, value, hint, sides, strength, className }: {
  title: ReactNode; status: string; clock: string; mode?: "objective" | "multiple" | "elimination";
  label: string; value: ReactNode; hint?: string;
  sides?: HudSideProgress[]; strength?: { you: number; opponent: number }; className?: string;
}) {
  return <div className={cx("imp-hud-objective", className)}>
    <div className="imp-hud-objective__title">
      <strong>{title}</strong>
      <small><span>{status}</span> · <span className="field-clock">{clock}</span></small>
    </div>
    <div className="imp-hud-objective__race" aria-label={strength ? "Army strength" : "Objective control"} title={hint}>
      <small className="imp-hud-objective__label">{label}: <b>{value}</b></small>
      {strength ? <small>You {strength.you} fit · Opponent {strength.opponent} fit</small>
        : sides?.map(entry => <div key={entry.side} className="imp-hud-objective__side" data-side={entry.side}>
          <span>{entry.label} {entry.text}</span>
          <progress aria-label={`${entry.side} objective control`} max={entry.max} value={entry.value} />
        </div>)}
    </div>
  </div>;
}

/** Begin / pause / play, battle speed and help, plus a slot for the View or Graphics menu. */
export function HudTimeControls({ phase, running, onBegin, onToggle, speed, speeds, onSpeed, onHelp, children }: {
  phase: "deploy" | "battle" | "replay"; running: boolean; onBegin: () => void; onToggle: () => void;
  speed: number; speeds: readonly number[]; onSpeed: (speed: number) => void; onHelp: () => void; children?: ReactNode;
}) {
  return <div className="imp-hud-time">
    <button type="button" className="imp-hud-round" aria-label="Help" title="Battle briefing and controls" onClick={onHelp}>
      <span aria-hidden="true">?</span></button>
    {phase === "deploy"
      ? <button type="button" className="field-primary parchment-button parchment-button-small parchment-button-primary"
        title="Lock in your deployment and start the battle clock" onClick={onBegin}>Begin Battle</button>
      : <button type="button" className="field-primary parchment-button parchment-button-small parchment-button-primary"
        onClick={onToggle}>{running ? "Pause" : "Play"}</button>}
    <label className="imp-hud-speed"><span className="imp-visually-hidden">Battle speed</span>
      <select aria-label="Battle speed" value={speed} onChange={event => onSpeed(+event.target.value)}>
        {speeds.map(entry => <option key={entry} value={entry}>{entry}×</option>)}
      </select>
    </label>
    {children}
  </div>;
}

export type RegimentKind = "infantry" | "grenadier" | "light" | "cavalry" | "lancer" | "archer" | "artillery" | string;

function portraitFor(kind: RegimentKind) {
  if (/cav|hussar|dragoon|cuirass|lancer|horse/i.test(kind)) return "cavalry";
  if (/art|gun|cannon/i.test(kind)) return "artillery";
  if (/archer|light|rifle|skirm|jäger|jaeger/i.test(kind)) return "light";
  if (/grenad|guard/i.test(kind)) return "grenadier";
  return "infantry";
}

const portraits: Record<string, ReactNode> = {
  infantry: <><path d="M20 10h8l1 7h-10z" /><circle cx="24" cy="21" r="4" /><path d="M15 40c0-9 4-14 9-14s9 5 9 14z" /><path d="M33 8v32" strokeWidth="1.6" stroke="currentColor" fill="none" /></>,
  grenadier: <><path d="M19 4c3-2 7-2 10 0l1 13H18z" /><circle cx="24" cy="21" r="4" /><path d="M15 40c0-9 4-14 9-14s9 5 9 14z" /><path d="M33 6v34" strokeWidth="1.6" stroke="currentColor" fill="none" /></>,
  light: <><path d="M19 13h10l-1 4h-8z" /><circle cx="24" cy="21" r="4" /><path d="M16 40c0-8 3.5-13 8-13s8 5 8 13z" /><path d="M13 30l20-14" strokeWidth="1.6" stroke="currentColor" fill="none" /></>,
  cavalry: <><path d="M8 34c2-7 7-10 14-10h8l6-6 3 2-3 6 2 8h-3l-2-5h-14l-3 7h-3l1-7z" /><circle cx="25" cy="14" r="3.4" /><path d="M22 10h7l-1-3h-5z" /><path d="M23 18l2 6" strokeWidth="2.4" stroke="currentColor" /></>,
  artillery: <><circle cx="17" cy="32" r="7" fill="none" stroke="currentColor" strokeWidth="2.2" /><path d="M17 32l20-10 2 4-20 9z" /><path d="M10 39h28" strokeWidth="1.6" stroke="currentColor" /></>,
};

/**
 * Illustrated regiment card: engraved portrait, name, strength and morale. Wrap custom content as children.
 * `tone` is passed through as data-tone (the roster colours state by tone). `portrait` replaces the engraved
 * silhouette with the regiment's painted portrait (an <img>), framed the same way.
 */
export function HudRegimentCard({ id, name, kind, side = "blue", alive, total, morale, status, selected, hovered, group, disabled,
  onPick, onInspect, title, tone, portrait, className, children }: {
  id: number; name: string; kind: RegimentKind; side?: "blue" | "red"; alive: number; total: number; morale: number;
  status: string; selected?: boolean; hovered?: boolean; group?: string; disabled?: boolean;
  onPick: (shift: boolean) => void; onInspect: (id?: number) => void; title?: string; tone?: string; portrait?: ReactNode;
  className?: string; children?: ReactNode;
}) {
  const art = portraitFor(kind);
  return <button type="button" className={cx("imp-hud-card", className)} aria-pressed={!!selected} disabled={disabled ?? alive <= 0}
    data-side={side} data-tone={tone} data-hovered={hovered || undefined} title={title}
    onClick={event => onPick(event.shiftKey)} onFocus={() => onInspect(id)} onBlur={() => onInspect()}
    onMouseEnter={() => onInspect(id)} onMouseLeave={() => onInspect()}>
    <span className="imp-hud-card__art" aria-hidden="true">
      {portrait ?? <svg viewBox="0 0 48 44" fill="currentColor">{portraits[art]}</svg>}
      {group && <b className="imp-hud-card__group">{group}</b>}
    </span>
    <span className="imp-hud-card__name">{name}</span>
    <small className="imp-hud-card__status">{status}</small>
    <span className="imp-hud-card__bars">
      <progress aria-label="Fit personnel" value={alive} max={Math.max(1, total)} />
      <progress className="imp-hud-card__morale" aria-label="Morale" value={Math.round(morale * 100)} max={100} />
    </span>
    {children}
  </button>;
}

export function HudRoster({ label = "Regiments", size, children }: { label?: string; size?: string | number; children: ReactNode }) {
  return <div className="imp-hud-roster" role="group" aria-label={label} data-size={size}>{children}</div>;
}

/** Engraved command bar on dark wood. */
export function CommandBar({ label = "Formation orders", children }: { label?: string; children: ReactNode }) {
  return <div className="imp-hud-commands" role="toolbar" aria-label={label}>{children}</div>;
}

/**
 * One engraved order. `keys` is the keyboard shortcut in aria-keyshortcuts syntax ("M", "Shift+H"); it is exposed
 * to assistive technology, and shown as a small engraved key cap unless `hint` overrides the visible text.
 */
export function CommandButton({ icon, label, hint, keys, pressed, disabled, title, onClick, ariaLabel, className }: {
  icon?: HudCommandIcon; label: ReactNode; hint?: string; keys?: string; pressed?: boolean; disabled?: boolean; title?: string;
  onClick: () => void; ariaLabel?: string; className?: string;
}) {
  const cap = hint ?? keys?.split(" ")[0];
  return <button type="button" className={cx("imp-hud-command", className)} aria-pressed={pressed} disabled={disabled}
    title={title} aria-label={ariaLabel} aria-keyshortcuts={keys} onClick={onClick}>
    {icon && <HudIcon name={icon} />}<span>{label}</span>{cap && <kbd aria-hidden={keys ? true : undefined}>{cap}</kbd>}
  </button>;
}

export function CommandMenu({ label, icon, title, className, children }: {
  label: ReactNode; icon?: HudCommandIcon; title?: string; className?: string; children: ReactNode;
}) {
  return <details className={cx("imp-hud-command-menu", className)}>
    <summary className="imp-hud-command" title={title}>{icon && <HudIcon name={icon} />}<span>{label}</span></summary>
    <div className="imp-hud-command-menu__list">{children}</div>
  </details>;
}

/** Antique brass-and-wood frame around the battlefield chart. */
export function MinimapFrame({ open, onToggle, children }: { open: boolean; onToggle: () => void; children?: ReactNode }) {
  return <div className="imp-hud-minimap battle-minimap-frame" data-collapsed={!open || undefined}>
    {open && <div className="imp-hud-minimap__chart">{children}</div>}
    <button type="button" className="imp-hud-minimap__toggle battle-minimap-toggle" title="Show or hide the battlefield map"
      aria-expanded={open} onClick={onToggle}>{open ? "Hide map" : "Show map"}</button>
  </div>;
}

export interface UnitStat { label: string; value: ReactNode; tone?: "good" | "warn" | "bad" }

/** Parchment dispatch for the selected regiment. Pass RegimentInspection as children if preferred. */
export function UnitDetailsPanel({ title, subtitle, stats = [], className, children }: {
  title?: ReactNode; subtitle?: ReactNode; stats?: UnitStat[]; className?: string; children?: ReactNode;
}) {
  return <section className={cx("imp-hud-details", className)} aria-label="Selected regiment">
    {title && <h3 className="imp-hud-details__title">{title}</h3>}
    {subtitle && <p className="imp-hud-details__subtitle">{subtitle}</p>}
    {stats.length > 0 && <dl className="imp-hud-details__stats">
      {stats.map(stat => <div key={stat.label} data-tone={stat.tone}><dt>{stat.label}</dt><dd>{stat.value}</dd></div>)}
    </dl>}
    {children}
  </section>;
}

export interface HudLayoutClassNames { root?: string; top?: string; stage?: string; deck?: string }

/**
 * Optional grid shell: wooden top bar, battlefield stage, command table.
 * Publishes the measured band heights as `--hud-top` / `--hud-bottom` (px) on the layout element, so the
 * battle screen can use them as camera insets when the bands overlay the canvas (0px when `clean`).
 * `classNames` appends caller classes to the root and each slot (e.g. `.field-hud`, `.field-stage`).
 */
export function BattleHudLayout({ top, stage, bottom, clean, classNames = {} }: {
  top: ReactNode; stage: ReactNode; bottom?: ReactNode; clean?: boolean; classNames?: HudLayoutClassNames;
}) {
  const shell = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const root = shell.current;
    if (!root) return;
    const publish = () => {
      const band = (selector: string) => clean ? 0 : (root.querySelector<HTMLElement>(selector)?.offsetHeight ?? 0);
      root.style.setProperty("--hud-top", `${band(":scope > .imp-hud-top")}px`);
      root.style.setProperty("--hud-bottom", `${band(":scope > .imp-hud-deck")}px`);
    };
    publish();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(publish);
    for (const band of root.querySelectorAll(":scope > .imp-hud-top, :scope > .imp-hud-deck")) observer.observe(band);
    return () => observer.disconnect();
  }, [clean, !!bottom]);
  return <div ref={shell} className={cx("imp-hud-layout", classNames.root)} data-clean={clean || undefined}>
    <header className={cx("imp-hud-top", classNames.top)}>{top}</header>
    <section className={cx("imp-hud-stage", classNames.stage)}>{stage}</section>
    {bottom && <footer className={cx("imp-hud-deck", classNames.deck)}>{bottom}</footer>}
  </div>;
}
