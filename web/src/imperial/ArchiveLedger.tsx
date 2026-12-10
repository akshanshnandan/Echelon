// The battle archive's ledger of recordings that can genuinely be opened on this page.
// Structure only: materials live in imperial.css.
import type { ReactNode } from "react";
import { HistoricalPanel, ImperialButton, ParchmentLedger } from "./components";
import { Icon, type IconName } from "./Icons";

export interface ArchiveRecording {
  key: string;
  title: string;
  /** Battlefield and opponents, written as a short italic subtitle. */
  detail: string;
  ruleset: "Command" | "Classic" | "Expanded";
  icon: IconName;
  open: () => void;
}

export function ArchiveLedger({ recordings, toolbar }: { recordings: ArchiveRecording[]; toolbar?: ReactNode }) {
  return <HistoricalPanel material="wood" className="archive" title="Recordings in the archive" actions={toolbar}>
    <p className="archive__note">
      These battles ship with Echelon. A battle you play appears here when you open the JSON recording you downloaded after it.
    </p>
    <div className="archive__sheet">
      <ParchmentLedger<ArchiveRecording>
        caption="Bundled recordings"
        rowKey={row => row.key}
        rows={recordings}
        columns={[
          { key: "battle", label: "Battle", render: row => <span className="archive__entry">
            <span className="archive__medal" aria-hidden="true"><Icon name={row.icon} /></span>
            <span className="archive__name"><strong>{row.title}</strong><em>{row.detail}</em></span>
          </span> },
          { key: "ruleset", label: "Ruleset", align: "center", render: row => <span className="archive__ruleset">{row.ruleset}</span> },
          { key: "armies", label: "Armies", align: "center", render: () => <span className="archive__armies">
            <span className="archive__army archive__army--blue">Blue</span><span className="archive__vs">vs</span>
            <span className="archive__army archive__army--red">Red</span>
          </span> },
          { key: "open", label: <span className="imp-visually-hidden">Action</span>, align: "end", render: row =>
            <ImperialButton icon="chevron" onClick={row.open} aria-label={`View replay: ${row.title}`}>View replay</ImperialButton> },
        ]}
      />
    </div>
  </HistoricalPanel>;
}
