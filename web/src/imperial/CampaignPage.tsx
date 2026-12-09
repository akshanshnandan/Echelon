// Campaign: an honestly labelled future-vision page. No campaign is playable yet, so this page
// never offers fake progress, saves, provinces or sieges; it points to what does work today.
import type { CSSProperties } from "react";
import { HistoricalPanel, ImperialButton, MilitaryDispatch, PageHeading, ParchmentButton } from "./components";
import { customBattleHref } from "./routes";

const github = "https://github.com/akshanshnandan/Echelon";

export function CampaignPage() {
  return <div className="imp-page imp-campaign" style={{ "--page-art": "url(/imperial/campaign-borodino-1920.webp)" } as CSSProperties}>
    <main className="imp-page__main">
      <PageHeading eyebrow="Future vision · not yet playable" title="Campaign">
        <p>A campaign of linked battles is a direction we are exploring for Echelon. It does not exist in the game today.</p>
      </PageHeading>
      <div className="imp-campaign__grid">
        <MilitaryDispatch from="From the development staff" title="What a campaign could become">
          <p>Battles fought one after another, where the regiments you keep alive, and the ground you hold, carry into the next engagement.</p>
          <p>Nothing about campaign maps, provinces, sieges or saved progress is implemented yet, and no date is promised.</p>
        </MilitaryDispatch>
        <HistoricalPanel title="Available today">
          <p>Every battle you can play now uses Echelon's deterministic simulation.</p>
          <div className="imp-campaign__actions">
            <ImperialButton href={customBattleHref()} icon="flag" size="compact">Custom Battle</ImperialButton>
            <ParchmentButton href={github} target="_blank" rel="noreferrer" icon="scroll" size="compact">Follow on GitHub</ParchmentButton>
          </div>
        </HistoricalPanel>
      </div>
      <p className="imp-credit">Background: Peter von Hess, <i>The Battle of Borodino</i> (1843), public domain. Concept art, not gameplay.</p>
    </main>
  </div>;
}
