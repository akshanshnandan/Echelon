import { interfaceModeLabels, useInterfaceMode, type InterfaceMode } from "./interfaceMode";

/** Compact pressed-state toggle for menus and toolbars. */
export function InterfaceModeToggle({ className }: { className?: string }) {
  const [mode, setMode] = useInterfaceMode();
  const commander = mode === "commander";
  return <button type="button" className={className} aria-pressed={commander}
    title={commander ? `Switch to Simple Mode. ${interfaceModeLabels.simple.summary}` : `Switch to Commander Mode. ${interfaceModeLabels.commander.summary}`}
    onClick={() => setMode(commander ? "simple" : "commander")}>Commander Mode</button>;
}

/** Radio choice between Simple and Commander Mode. Presentation only: it never changes a battle. */
export function InterfaceModeSetting() {
  const [mode, setMode] = useInterfaceMode();
  return <fieldset className="interface-mode-setting">
    <legend>Interface</legend>
    {(["simple", "commander"] as InterfaceMode[]).map(option => <label key={option} data-selected={mode === option || undefined}>
      <input type="radio" name="echelon-interface-mode" value={option} checked={mode === option} onChange={() => setMode(option)} />
      <strong>{interfaceModeLabels[option].name} Mode</strong>
      <small>{interfaceModeLabels[option].summary}</small>
    </label>)}
    <p>Both modes use the same rules and the same battle. You can switch at any time, even mid-battle, from the battle Menu.</p>
  </fieldset>;
}
