import type { PolicyEntry } from "./registry";

export type OpponentPickerProps = {
  /** Registered learned generals (registry order). */
  policies: readonly PolicyEntry[];
  /** Selected policy id, or null for the scripted general. */
  selectedId: string | null;
  onSelect(id: string | null): void;
  /** Why the selected policy cannot command the current battle (it then falls back to scripted), or null. */
  disabledReason: string | null;
  className?: string;
};

/**
 * Minimal, unstyled opponent chooser. It only renders semantics; the imperial UI layer owns its look.
 * The description shown is the registry's honest summary of what the policy was trained and tested on.
 */
export function OpponentPicker({ policies, selectedId, onSelect, disabledReason, className }: OpponentPickerProps) {
  const selected = policies.find(entry => entry.id === selectedId) ?? null;
  return <fieldset className={className} data-opponent-picker="">
    <legend>Opposing general</legend>
    <select aria-label="Opposing general" value={selected?.id ?? ""}
      onChange={event => onSelect(event.target.value || null)}>
      <option value="">Scripted general</option>
      {policies.map(entry => <option key={entry.id} value={entry.id}>{entry.label}</option>)}
    </select>
    {selected && <small data-policy-description="">{selected.description}</small>}
    {selected && disabledReason && <small role="note" data-policy-unavailable="">{disabledReason} The scripted general will command instead.</small>}
  </fieldset>;
}
