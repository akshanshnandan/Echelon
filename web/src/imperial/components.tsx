// Imperial design system: the shared components every Echelon page is built from.
// Materials and states live in imperial.css; these components only decide structure and
// accessibility. See docs/DESIGN_SYSTEM.md for usage rules.
import {
  useEffect, useId, useRef,
  type AnchorHTMLAttributes, type ButtonHTMLAttributes, type CSSProperties, type InputHTMLAttributes, type KeyboardEvent,
  type ReactNode, type SelectHTMLAttributes,
} from "react";
import { Icon, type IconName } from "./Icons";
import { LaurelBranch, OrnamentRule } from "./Crest";

function cx(...names: (string | false | null | undefined)[]) {
  return names.filter(Boolean).join(" ");
}

type ButtonSize = "hero" | "default" | "compact";
type CommonButton = { icon?: IconName; size?: ButtonSize; children: ReactNode; className?: string };
type AsButton = CommonButton & ButtonHTMLAttributes<HTMLButtonElement> & { href?: undefined };
type AsLink = CommonButton & AnchorHTMLAttributes<HTMLAnchorElement> & { href: string };
export type ImperialButtonProps = AsButton | AsLink;

function MaterialButton({ material, icon, size = "default", children, className, ...rest }: ImperialButtonProps & { material: "crimson" | "parchment" }) {
  const classes = cx("imp-btn", `imp-btn--${material}`, size !== "default" && `imp-btn--${size}`, icon && "imp-btn--with-icon", className);
  const face = <>
    {icon && <span className="imp-btn__icon" aria-hidden="true"><Icon name={icon} /></span>}
    <span className="imp-btn__label">{children}</span>
  </>;
  if (typeof rest.href === "string") {
    return <a className={classes} {...(rest as AnchorHTMLAttributes<HTMLAnchorElement>)}>{face}</a>;
  }
  const buttonProps = rest as ButtonHTMLAttributes<HTMLButtonElement>;
  return <button type="button" className={classes} {...buttonProps}>{face}</button>;
}

/** Primary command: crimson leather framed in aged brass. One per view. */
export function ImperialButton(props: ImperialButtonProps) {
  return <MaterialButton material="crimson" {...props} />;
}

/** Secondary command: fibrous parchment plate in a brass frame with dark ink lettering. */
export function ParchmentButton(props: ImperialButtonProps) {
  return <MaterialButton material="parchment" {...props} />;
}

/** Square brass-rimmed button carrying a single engraved icon. A label is mandatory. */
export function EngravedIconButton({ icon, label, pressed, className, ...rest }: {
  icon: IconName; label: string; pressed?: boolean;
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children">) {
  return <button type="button" className={cx("imp-icon-btn", className)} aria-label={label} title={label}
    aria-pressed={pressed} {...rest}>
    <Icon name={icon} aria-hidden="true" />
  </button>;
}

/** Engraved page title: optional small-caps eyebrow, display serif title, ornamental rule, lede. */
export function PageHeading({ eyebrow, title, children, level = 1, className, laurels = false }: {
  eyebrow?: ReactNode; title: ReactNode; children?: ReactNode; level?: 1 | 2; className?: string;
  /** Frame the title between two upright laurel branches, as on the archive and settings pages. */
  laurels?: boolean;
}) {
  const Heading = level === 1 ? "h1" : "h2";
  const title_ = <Heading className="imp-heading__title">{title}</Heading>;
  return <header className={cx("imp-heading", laurels && "imp-heading--laurels", className)}>
    {eyebrow && <p className="imp-heading__eyebrow">{eyebrow}</p>}
    {laurels
      ? <div className="imp-heading__crown">
        <LaurelBranch side="left" className="imp-heading__laurel" />{title_}<LaurelBranch side="right" className="imp-heading__laurel" />
      </div>
      : title_}
    <OrnamentRule className="imp-heading__rule" />
    {children && <div className="imp-heading__lede">{children}</div>}
  </header>;
}

/** A framed surface. `wood` for command furniture, `parchment` for documents. Brass only at the corners. */
export function HistoricalPanel({ material = "parchment", title, actions, children, className, labelledBy, as = "section" }: {
  material?: "parchment" | "wood"; title?: ReactNode; actions?: ReactNode; children: ReactNode;
  className?: string; labelledBy?: string; as?: "section" | "div" | "article" | "aside";
}) {
  const generated = useId();
  const headingId = title ? `${generated}-title` : labelledBy;
  const Tag = as;
  return <Tag className={cx("imp-panel", `imp-panel--${material}`, className)} aria-labelledby={headingId}>
    {(title || actions) && <div className="imp-panel__head">
      {title && <h2 className="imp-panel__title" id={`${generated}-title`}>{title}</h2>}
      {actions && <div className="imp-panel__actions">{actions}</div>}
    </div>}
    <div className="imp-panel__body">{children}</div>
  </Tag>;
}

export interface LedgerColumn<Row> {
  key: string;
  label: ReactNode;
  render: (row: Row) => ReactNode;
  align?: "start" | "end" | "center";
}

/** Ruled parchment ledger for tabular records (armies, replays, results). Real table semantics. */
export function ParchmentLedger<Row>({ caption, columns, rows, rowKey, empty, className, onRowSelect, selectedKey }: {
  caption: ReactNode; columns: LedgerColumn<Row>[]; rows: Row[]; rowKey: (row: Row) => string;
  empty?: ReactNode; className?: string; onRowSelect?: (row: Row) => void; selectedKey?: string;
}) {
  return <div className={cx("imp-ledger", className)}>
    <table>
      <caption>{caption}</caption>
      <thead><tr>{columns.map(column => <th key={column.key} scope="col" data-align={column.align}>{column.label}</th>)}</tr></thead>
      <tbody>
        {rows.length === 0 && <tr><td className="imp-ledger__empty" colSpan={columns.length}>{empty ?? "No entries recorded."}</td></tr>}
        {rows.map(row => {
          const key = rowKey(row);
          return <tr key={key} aria-selected={onRowSelect ? selectedKey === key : undefined}
            tabIndex={onRowSelect ? 0 : undefined}
            onClick={onRowSelect ? () => onRowSelect(row) : undefined}
            onKeyDown={onRowSelect ? event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onRowSelect(row); } } : undefined}>
            {columns.map(column => <td key={column.key} data-align={column.align}>{column.render(row)}</td>)}
          </tr>;
        })}
      </tbody>
    </table>
  </div>;
}

/** Modal built on the native <dialog>: focus trap, Escape and backdrop come from the browser. */
export function ImperialDialog({ open, onClose, title, children, actions, className, wide }: {
  open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; actions?: ReactNode;
  className?: string; wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      if (typeof dialog.showModal === "function") dialog.showModal(); else dialog.setAttribute("open", "");
    } else if (!open && dialog.open) {
      if (typeof dialog.close === "function") dialog.close(); else dialog.removeAttribute("open");
    }
  }, [open]);
  return <dialog ref={ref} className={cx("imp-dialog", wide && "imp-dialog--wide", className)} aria-labelledby={titleId}
    onCancel={event => { event.preventDefault(); onClose(); }}
    onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="imp-dialog__sheet">
      <div className="imp-dialog__head">
        <h2 id={titleId}>{title}</h2>
        <EngravedIconButton icon="close" label="Close" className="imp-dialog__close" onClick={onClose} />
      </div>
      <div className="imp-dialog__body">{children}</div>
      {actions && <div className="imp-dialog__actions">{actions}</div>}
    </div>
  </dialog>;
}

/** A field order or letter: parchment sheet, sender line, ink body and an optional wax seal. */
export function MilitaryDispatch({ from, title, children, sealed = true, className }: {
  from?: ReactNode; title: ReactNode; children: ReactNode; sealed?: boolean; className?: string;
}) {
  return <article className={cx("imp-dispatch", className)}>
    {from && <p className="imp-dispatch__from">{from}</p>}
    <h3 className="imp-dispatch__title">{title}</h3>
    <div className="imp-dispatch__body">{children}</div>
    {sealed && <WaxSeal className="imp-dispatch__seal" />}
  </article>;
}

const STATUS_CODE = /\s*\((HTTP \d{3})\)$/;
/**
 * The words inside an alert slip (`.form-error` / `.imp-notice`). A trailing "(HTTP 502)" from
 * `requestFailureMessage` is set in small print after the sentence, so the player reads the
 * explanation first and the code stays available for a bug report.
 */
export function NoticeMessage({ text }: { text: string }) {
  const match = STATUS_CODE.exec(text);
  if (!match) return <>{text}</>;
  return <>
    <span className="imp-notice__text">{text.slice(0, match.index)}</span>
    <small className="imp-notice__code">{match[1]}</small>
  </>;
}

/** Original wax seal: crimson disc with the Echelon chevrons pressed in. Decorative. */
export function WaxSeal({ className }: { className?: string }) {
  const id = useId().replace(/:/g, "");
  return <svg className={cx("imp-seal", className)} viewBox="0 0 64 64" aria-hidden="true" focusable="false">
    <defs>
      <radialGradient id={`${id}w`} cx="40%" cy="35%" r="70%">
        <stop offset="0" stopColor="#a3352b" /><stop offset=".6" stopColor="#701d18" /><stop offset="1" stopColor="#3d0f0c" />
      </radialGradient>
    </defs>
    <path fill={`url(#${id}w)`} d="M32 3c5 0 7 3 11 4s7 0 9 4 1 7 3 10 5 6 4 11-4 6-5 10 0 8-4 11-7 1-11 4-6 4-11 4-7-3-11-4-7 0-9-4-1-7-3-10-5-6-4-11 4-6 5-10 0-8 4-11 7-1 11-4 6-4 11-4z" />
    <circle cx="32" cy="32" r="18" fill="none" stroke="#3d0f0c" strokeWidth="2" opacity=".7" />
    <circle cx="32" cy="32" r="18" fill="none" stroke="#c4584a" strokeWidth=".8" opacity=".55" transform="translate(-.8 -.8)" />
    <path d="M21 38l11-8 11 8M21 31l11-8 11 8" fill="none" stroke="#3d0f0c" strokeWidth="3.2" strokeLinejoin="round" strokeLinecap="round" />
    <path d="M21 38l11-8 11 8M21 31l11-8 11 8" fill="none" stroke="#c4584a" strokeWidth="1" strokeLinejoin="round" strokeLinecap="round" opacity=".6" transform="translate(-.6 -.8)" />
  </svg>;
}

export type FactionId = "france" | "britain" | "prussia" | "neutral";

const factionArt: Record<FactionId, { name: string; field: string; second: string; device: string }> = {
  france: { name: "French standard", field: "#26365f", second: "#e9dcc0", device: "#c8a05c" },
  britain: { name: "British colour", field: "#701d18", second: "#e9dcc0", device: "#c8a05c" },
  prussia: { name: "Prussian colour", field: "#1d1a17", second: "#e9dcc0", device: "#e9dcc0" },
  neutral: { name: "Echelon standard", field: "#5a4632", second: "#d8bc88", device: "#c8a05c" },
};

/** Swallow-tailed regimental standard with an original device per faction. */
export function FactionStandard({ faction = "neutral", label, size = 64, className }: {
  faction?: FactionId; label?: string; size?: number; className?: string;
}) {
  const art = factionArt[faction];
  return <svg className={cx("imp-standard", className)} width={size} height={size * 1.1} viewBox="0 0 60 66"
    role="img" aria-label={label ?? art.name}>
    <path d="M7 2v63" stroke="#4a3018" strokeWidth="2.4" strokeLinecap="round" />
    <circle cx="7" cy="3" r="2.6" fill="#c8a05c" stroke="#5c4320" strokeWidth=".6" />
    <path d="M8 8h46l-7 14 7 14H8z" fill={art.field} stroke="#2a1b10" strokeWidth=".8" />
    {faction === "france" && <path d="M8 8h15v28H8z" fill={art.second} opacity=".95" />}
    {faction === "britain" && <path d="M26 8h6v28h-6zM8 19h46" stroke={art.second} strokeWidth="0" fill={art.second} opacity=".9" />}
    {faction === "prussia" && <path d="M8 8h46l-3.5 7H8zM8 36h46l-3.5-7H8z" fill={art.second} opacity=".9" />}
    <g transform="translate(29 22)" fill={art.device} stroke="#2a1b10" strokeWidth=".5">
      {faction === "prussia"
        ? <path d="M0-8l2 6 6 2-6 2-2 6-2-6-6-2 6-2z" />
        : <>
          <path d="M-8 4l8-6 8 6M-8-1l8-6 8 6" fill="none" stroke={art.device} strokeWidth="2.2" strokeLinejoin="round" />
          <circle r="10" fill="none" stroke={art.device} strokeWidth=".9" />
        </>}
    </g>
    <path d="M8 36c4 2 6 6 4 10" fill="none" stroke="#c8a05c" strokeWidth="1.4" />
    <circle cx="12.4" cy="47" r="1.6" fill="#c8a05c" />
  </svg>;
}

export interface RegimentStat { label: string; value: ReactNode }

/** Regiment card: portrait plate, name, arm of service and a short ruled stat list. */
export function RegimentCard({ name, kind, portrait, portraitAlt = "", stats = [], faction, selected, disabled, onSelect, children, className }: {
  name: ReactNode; kind: ReactNode; portrait?: string; portraitAlt?: string; stats?: RegimentStat[];
  faction?: FactionId; selected?: boolean; disabled?: boolean; onSelect?: () => void; children?: ReactNode; className?: string;
}) {
  const body = <>
    <span className="imp-regiment__portrait">
      {portrait ? <img src={portrait} alt={portraitAlt} loading="lazy" decoding="async" /> : <span className="imp-regiment__blank" />}
      {faction && <FactionStandard faction={faction} size={26} className="imp-regiment__standard" />}
    </span>
    <span className="imp-regiment__text">
      <span className="imp-regiment__kind">{kind}</span>
      <span className="imp-regiment__name">{name}</span>
      {stats.length > 0 && <span className="imp-regiment__stats">
        {stats.map(stat => <span key={stat.label} className="imp-regiment__stat"><span>{stat.label}</span><b>{stat.value}</b></span>)}
      </span>}
      {children}
    </span>
  </>;
  const classes = cx("imp-regiment", selected && "is-selected", className);
  return onSelect
    ? <button type="button" className={classes} aria-pressed={selected} disabled={disabled} onClick={onSelect}>{body}</button>
    : <article className={classes} aria-disabled={disabled || undefined}>{body}</article>;
}

export interface HistoricalTab { id: string; label: ReactNode; disabled?: boolean; /** Engraved icon shown before the label. */ icon?: IconName }

/** Tab row in the style of ledger index tabs. Arrow keys move between tabs (WAI-ARIA tabs pattern). */
export function HistoricalTabs({ tabs, value, onChange, label, idBase, className, orientation = "horizontal" }: {
  tabs: HistoricalTab[]; value: string; onChange: (id: string) => void; label: string; idBase: string; className?: string;
  /** `vertical` is the ledger side index used by Settings; arrow keys follow the orientation. */
  orientation?: "horizontal" | "vertical";
}) {
  const forward = orientation === "vertical" ? "ArrowDown" : "ArrowRight";
  const back = orientation === "vertical" ? "ArrowUp" : "ArrowLeft";
  const refs = useRef(new Map<string, HTMLButtonElement>());
  function move(event: KeyboardEvent<HTMLDivElement>) {
    const enabled = tabs.filter(tab => !tab.disabled);
    const index = enabled.findIndex(tab => tab.id === value);
    let next = -1;
    if (event.key === forward) next = (index + 1) % enabled.length;
    else if (event.key === back) next = (index - 1 + enabled.length) % enabled.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = enabled.length - 1;
    if (next < 0) return;
    event.preventDefault();
    onChange(enabled[next].id);
    refs.current.get(enabled[next].id)?.focus();
  }
  return <div className={cx("imp-tabs", orientation === "vertical" && "imp-tabs--vertical", className)} role="tablist"
    aria-label={label} aria-orientation={orientation} onKeyDown={move}>
    {tabs.map(tab => <button key={tab.id} type="button" role="tab" id={`${idBase}-tab-${tab.id}`}
      aria-controls={`${idBase}-panel-${tab.id}`} aria-selected={tab.id === value} tabIndex={tab.id === value ? 0 : -1}
      disabled={tab.disabled} ref={node => { if (node) refs.current.set(tab.id, node); else refs.current.delete(tab.id); }}
      onClick={() => onChange(tab.id)}>{tab.icon && <Icon name={tab.icon} className="imp-tabs__icon" aria-hidden="true" />}{tab.label}</button>)}
  </div>;
}

/** Props for the panel a HistoricalTabs row controls. */
export function tabPanelProps(idBase: string, id: string) {
  return { role: "tabpanel", id: `${idBase}-panel-${id}`, "aria-labelledby": `${idBase}-tab-${id}`, tabIndex: 0 } as const;
}

function Field({ label, hint, id, children, className }: { label: ReactNode; hint?: ReactNode; id: string; children: ReactNode; className?: string }) {
  return <div className={cx("imp-field", className)}>
    <label className="imp-field__label" htmlFor={id}>{label}</label>
    {children}
    {hint && <p className="imp-field__hint" id={`${id}-hint`}>{hint}</p>}
  </div>;
}

/** Text field: inked label above a recessed parchment slot. */
export function HistoricalInput({ label, hint, className, id, ...rest }: { label: ReactNode; hint?: ReactNode } & InputHTMLAttributes<HTMLInputElement>) {
  const generated = useId();
  const inputId = id ?? generated;
  return <Field label={label} hint={hint} id={inputId} className={className}>
    <input className="imp-input" id={inputId} aria-describedby={hint ? `${inputId}-hint` : undefined} {...rest} />
  </Field>;
}

/** Native select dressed as a recessed parchment slot with an engraved chevron. */
export function HistoricalSelect({ label, hint, options, className, id, ...rest }: {
  label: ReactNode; hint?: ReactNode; options: { value: string; label: string; disabled?: boolean }[];
} & SelectHTMLAttributes<HTMLSelectElement>) {
  const generated = useId();
  const selectId = id ?? generated;
  return <Field label={label} hint={hint} id={selectId} className={className}>
    <span className="imp-select">
      <select id={selectId} aria-describedby={hint ? `${selectId}-hint` : undefined} {...rest}>
        {options.map(option => <option key={option.value} value={option.value} disabled={option.disabled}>{option.label}</option>)}
      </select>
      <Icon name="chevron" aria-hidden="true" />
    </span>
  </Field>;
}

/** Range input on an engraved brass rail, with the current value printed beside it. */
export function HistoricalSlider({ label, hint, value, format = String, className, id, ...rest }: {
  label: ReactNode; hint?: ReactNode; value: number; format?: (value: number) => string;
} & Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "type">) {
  const generated = useId();
  const sliderId = id ?? generated;
  const min = Number(rest.min ?? 0), max = Number(rest.max ?? 100);
  const fill = max > min ? ((value - min) / (max - min)) * 100 : 0;
  return <Field label={label} hint={hint} id={sliderId} className={cx("imp-slider", className)}>
    <span className="imp-slider__row">
      <input type="range" id={sliderId} value={value} style={{ "--fill": `${fill}%` } as CSSProperties}
        aria-valuetext={format(value)} aria-describedby={hint ? `${sliderId}-hint` : undefined} {...rest} />
      <output htmlFor={sliderId}>{format(value)}</output>
    </span>
  </Field>;
}

/** Two-position brass lever (role="switch"). The state is always written out, never colour alone. */
export function HistoricalToggle({ label, hint, checked, onChange, onLabel = "On", offLabel = "Off", disabled, className }: {
  label: ReactNode; hint?: ReactNode; checked: boolean; onChange: (checked: boolean) => void;
  onLabel?: string; offLabel?: string; disabled?: boolean; className?: string;
}) {
  const id = useId();
  return <div className={cx("imp-toggle", className)}>
    <span className="imp-toggle__text">
      <span className="imp-field__label" id={`${id}-label`}>{label}</span>
      {hint && <span className="imp-field__hint" id={`${id}-hint`}>{hint}</span>}
    </span>
    <button type="button" role="switch" aria-checked={checked} aria-labelledby={`${id}-label`}
      aria-describedby={hint ? `${id}-hint` : undefined} disabled={disabled} onClick={() => onChange(!checked)}>
      <span className="imp-toggle__segment" data-active={checked || undefined}>{onLabel}</span>
      <span className="imp-toggle__segment" data-active={!checked || undefined}>{offLabel}</span>
    </button>
  </div>;
}
