// Settings ledger: only preferences that genuinely exist today (interface mode, interface sounds,
// optional analytics). Nothing here changes battle rules. Every change is stored as soon as it is
// made, so the ledger has no Save or Cancel; "Restore defaults" resets the interface and sound
// preferences only and never touches the analytics consent.
import { useState, type CSSProperties } from "react";
import { InterfaceModeSetting } from "../InterfaceModeSetting";
import { defaultMenuAudio, playMenu, useMenuAudioPreferences } from "../MenuAudio";
import { defaultInterfaceMode, useInterfaceMode } from "../interfaceMode";
import { HistoricalPanel, HistoricalSlider, HistoricalTabs, HistoricalToggle, PageHeading, ParchmentButton, tabPanelProps,
  type HistoricalTab } from "./components";

type Section = "interface" | "sound" | "privacy";

export interface AnalyticsSetting {
  /** Whether the deployment has analytics configured at all. */
  available: boolean;
  /** The browser sends Global Privacy Control / Do Not Track, so analytics must stay off. */
  blocked: boolean;
  on: boolean;
  choose: (enabled: boolean) => void;
}

const tabs: HistoricalTab[] = [
  { id: "interface", label: "Interface", icon: "telescope" },
  { id: "sound", label: "Sound", icon: "horn" },
  { id: "privacy", label: "Privacy", icon: "seal" },
];

export function SettingsPage({ analytics, onPrivacy }: { analytics: AnalyticsSetting; onPrivacy: () => void }) {
  const [section, setSection] = useState<Section>("interface");
  const [audio, updateAudio] = useMenuAudioPreferences();
  const [mode, setMode] = useInterfaceMode();
  const [restored, setRestored] = useState(false);
  const atDefaults = mode === defaultInterfaceMode && audio.enabled === defaultMenuAudio.enabled && audio.volume === defaultMenuAudio.volume;
  // The plate stays live (a greyed-out button reads as broken on parchment); at defaults it only confirms.
  function restoreDefaults() {
    setMode(defaultInterfaceMode);
    updateAudio({ ...defaultMenuAudio });
    setRestored(true);
  }
  return <div className="imp-page imp-settings" style={{ "--page-art": "url(/imperial/hero/owner-1920.webp)" } as CSSProperties}>
    <main className="imp-page__main">
      <PageHeading laurels title="Settings">
        <p>Preferences are kept in this browser. They never change how a battle is decided.</p>
      </PageHeading>
      <HistoricalPanel className="imp-settings__ledger">
        <div className="imp-settings__layout">
          <HistoricalTabs tabs={tabs} value={section} onChange={id => { setSection(id as Section); setRestored(false); }}
            label="Settings sections" idBase="settings" orientation="vertical" className="imp-settings__index" />
          <div className="imp-settings__body">
            {section === "interface" && <section {...tabPanelProps("settings", "interface")}>
              <h2 className="imp-section-bar imp-settings__bar">Command interface</h2>
              <InterfaceModeSetting />
            </section>}
            {section === "sound" && <section {...tabPanelProps("settings", "sound")}>
              <h2 className="imp-section-bar imp-settings__bar">Sound</h2>
              <div className="imp-settings__rows">
                <HistoricalToggle label="Interface sounds" hint="Short paper and brass cues on menu clicks. Off by default."
                  checked={audio.enabled} onChange={enabled => { updateAudio({ ...audio, enabled }); if (enabled) playMenu("confirm"); }} />
                <HistoricalSlider label="Interface volume" min={0} max={100} step={5} value={Math.round(audio.volume * 100)}
                  format={value => `${value}%`} disabled={!audio.enabled}
                  onChange={event => updateAudio({ ...audio, volume: Number(event.target.value) / 100 })} />
              </div>
            </section>}
            {section === "privacy" && <section {...tabPanelProps("settings", "privacy")}>
              <h2 className="imp-section-bar imp-settings__bar">Privacy</h2>
              <div className="imp-settings__rows">
                <HistoricalToggle label="Optional usage analytics"
                  hint={!analytics.available ? "Analytics are not configured on this server." : analytics.blocked
                    ? "Your browser's privacy signal keeps analytics off." : "Named page and game events only. No accounts or recordings."}
                  checked={analytics.on} disabled={!analytics.available || (analytics.blocked && !analytics.on)}
                  onChange={enabled => analytics.choose(enabled)} />
                <div><ParchmentButton size="compact" icon="scroll" onClick={onPrivacy}>Read privacy details</ParchmentButton></div>
              </div>
            </section>}
          </div>
        </div>
        <footer className="imp-settings__footer">
          <ParchmentButton className="imp-settings__restore" onClick={restoreDefaults}
            aria-describedby="settings-restore-note">Restore defaults</ParchmentButton>
          <p id="settings-restore-note" role="status">
            {restored ? "Interface and sound preferences restored. Analytics consent is unchanged."
              : atDefaults ? "Interface and sound are at their defaults. Changes are saved as you make them."
              : "Changes are saved as you make them. Restoring defaults leaves analytics consent unchanged."}
          </p>
        </footer>
      </HistoricalPanel>
    </main>
  </div>;
}
