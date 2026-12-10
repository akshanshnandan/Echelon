import { controlsHelp, feedbackHelp, type ControlsContext } from "./controls-help";

/** Keyboard and mouse reference shown in the battle briefings. Styling hooks: `.controls-help`. */
export function ControlsHelp(context: ControlsContext) {
  return <details className="controls-help">
    <summary>Keyboard and mouse controls</summary>
    {controlsHelp(context).map(section => <section key={section.title} aria-label={section.title}>
      <h3>{section.title}</h3>
      <dl>{section.entries.map(entry => <div key={entry.keys}><dt><kbd>{entry.keys}</kbd></dt><dd>{entry.action}</dd></div>)}</dl>
    </section>)}
    <section aria-label="Order feedback"><h3>When a regiment does not obey</h3>
      <ul>{feedbackHelp.map(line => <li key={line}>{line}</li>)}</ul></section>
  </details>;
}
