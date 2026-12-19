// Production shows the future vision. The unified preview links to the real,
// still experimental Five Crowns loop behind an explicit URL flag.
import type { CSSProperties } from "react";
import { HistoricalPanel, ImperialButton, MilitaryDispatch, PageHeading, ParchmentButton } from "./components";
import { Icon, type IconName } from "./Icons";
import { customBattleHref, isUnifiedPreview } from "./routes";

const github = "https://github.com/akshanshnandan/Echelon";

// A design direction, written in the conditional: none of these steps exist in the game.
const movements: { icon: IconName; numeral: string; title: string; text: string }[] = [
  { icon: "flag", numeral: "I", title: "Muster", text: "Raise one army under one banner before the first engagement." },
  { icon: "sabres", numeral: "II", title: "Engage", text: "Each engagement would be an ordinary Echelon battle, decided by the same deterministic rules." },
  { icon: "laurel", numeral: "III", title: "Carry forward", text: "The regiments that survive, and the ground you hold, would pass into the next battle." },
];
const previewMovements: typeof movements = [
  { icon: "flag", numeral: "I", title: "Shared command", text: "More than one player could direct the armies of a country." },
  { icon: "sabres", numeral: "II", title: "Delegated watch", text: "An AI general could follow bounded orders while a player is away." },
  { icon: "laurel", numeral: "III", title: "Persistent fronts", text: "A hosted world could keep strategic turns and military dispatches between visits." },
];

export function CampaignPage({ preview = isUnifiedPreview() }: { preview?: boolean }) {
  const vision = preview ? previewMovements : movements;
  return <div className="imp-page imp-campaign" style={{ "--page-art": "url(/imperial/campaign-borodino-1920.webp)" } as CSSProperties}>
    <main className="imp-page__main">
      <PageHeading laurels eyebrow={preview ? "Development prototype · local saves" : "Future vision · not yet playable"} title="Campaign">
        <p>{preview ? "The Five Crowns campaign links turns, armies and verified Field Command battles. This prototype is still being tested." : "A campaign of linked battles is a direction we are exploring for Echelon. It does not exist in the game today."}</p>
      </PageHeading>
      <div className="imp-campaign__grid">
        <MilitaryDispatch from="From the development staff" title={preview ? "Play the Five Crowns prototype" : "What a campaign could become"}>
          <p>{preview ? "Choose a country, move armies, advance turns and fight encounters on the real battlefield. Save files stay on your device." : "Battles fought one after another, where what happens in one engagement shapes the next."}</p>
          <p>{preview ? "This is a development preview. It is not a hosted persistent world, and worn regiments currently fight at full field strength." : "Nothing about campaign maps, provinces, sieges or saved progress is implemented yet, and no date is promised."}</p>
          {preview && <ImperialButton href="./?campaign-dev=1" icon="flag" size="compact">Open campaign prototype</ImperialButton>}
        </MilitaryDispatch>
        <HistoricalPanel title="Available today">
          <p>Every battle you can play now uses Echelon's deterministic simulation.</p>
          <div className="imp-campaign__actions">
            <ImperialButton href={customBattleHref()} icon="flag" size="compact">Custom Battle</ImperialButton>
            <ParchmentButton href={github} target="_blank" rel="noreferrer" icon="scroll" size="compact">Follow on GitHub</ParchmentButton>
          </div>
        </HistoricalPanel>
      </div>
      <HistoricalPanel material="wood" className="imp-campaign__concept" title={preview ? "The wider campaign vision" : "A campaign in three movements"}
        actions={<span className="imp-campaign__tag">{preview ? "Long-term vision · not implemented" : "Concept only · not implemented"}</span>}>
        <ol className="imp-campaign__movements">
          {vision.map(step => <li key={step.title}>
            <span className="imp-medallion" aria-hidden="true"><Icon name={step.icon} /></span>
            <div>
              <h3><span className="imp-campaign__numeral">{step.numeral}.</span> {step.title}</h3>
              <p>{step.text}</p>
            </div>
          </li>)}
        </ol>
      </HistoricalPanel>
      <p className="imp-credit">Background: Peter von Hess, <i>The Battle of Borodino</i> (1843), public domain. Concept art, not gameplay.</p>
    </main>
  </div>;
}
