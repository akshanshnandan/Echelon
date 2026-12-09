// Settings ledger: only preferences that genuinely exist today (interface mode, interface sounds,
// optional analytics). Nothing here changes battle rules.
import { useState, type CSSProperties } from "react";
import { InterfaceModeSetting } from "../InterfaceModeSetting";
import { playMenu, useMenuAudioPreferences } from "../MenuAudio";
import { HistoricalPanel, HistoricalSlider, HistoricalTabs, HistoricalToggle, PageHeading, ParchmentButton, tabPanelProps } from "./components";

type Section = "interface" | "sound" | "privacy";

export interface AnalyticsSetting {
  /** Whether the deployment has analytics configured at all. */
  available: boolean;
  /** The browser sends Global Privacy Control / Do Not Track, so analytics must stay off. */
  blocked: boolean;
  on: boolean;
  choose: (enabled: boolean) => void;
}

export function SettingsPage({ analytics, onPrivacy }: { analytics: AnalyticsSetting; onPrivacy: () => void }) {
  const [section, setSection] = useState<Section>("interface");
  const [audio, updateAudio] = useMenuAudioPreferences();
  const tabs = [
    { id: "interface", label: "Interface" },
    { id: "sound", label: "Sound" },
    { id: "privacy", label: "Privacy" },
  ];
  return <div className="imp-page imp-settings" style={{ "--page-art": "url(/imperial/campaign-borodino-1920.webp)" } as CSSProperties}>
    <main className="imp-page__main">
      <PageHeading title="Settings">
        <p>Preferences are kept in this browser. They never change how a battle is decided.</p>
      </PageHeading>
      <HistoricalPanel className="imp-settings__ledger">
        <div className="imp-settings__layout">
          <HistoricalTabs tabs={tabs} value={section} onChange={id => setSection(id as Section)} label="Settings sections"
            idBase="settings" orientation="vertical" />
          <div className="imp-settings__body">
            {section === "interface" && <section {...tabPanelProps("settings", "interface")}>
              <h2 className="imp-section-bar">Command interface</h2>
              <InterfaceModeSetting />
            </section>}
            {section === "sound" && <section {...tabPanelProps("settings", "sound")}>
              <h2 className="imp-section-bar">Sound</h2>
              <div className="imp-settings__rows">
                <HistoricalToggle label="Interface sounds" hint="Short paper and brass cues on menu clicks. Off by default."
                  checked={audio.enabled} onChange={enabled => { updateAudio({ ...audio, enabled }); if (enabled) playMenu("confirm"); }} />
                <HistoricalSlider label="Interface volume" min={0} max={100} step={5} value={Math.round(audio.volume * 100)}
                  format={value => `${value}%`} disabled={!audio.enabled}
                  onChange={event => updateAudio({ ...audio, volume: Number(event.target.value) / 100 })} />
              </div>
            </section>}
            {section === "privacy" && <section {...tabPanelProps("settings", "privacy")}>
              <h2 className="imp-section-bar">Privacy</h2>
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
      </HistoricalPanel>
    </main>
  </div>;
}
