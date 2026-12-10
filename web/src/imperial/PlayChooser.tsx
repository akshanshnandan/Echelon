// The one "Choose your battle" dialog. The homepage PLAY button and the header's Play link both
// open it, so there is a single entry into play: Quick Battle (no recruitment), Custom Battle,
// and optional Field Training. Every choice is a real link into Field Command.
import { ImperialButton, ImperialDialog, ParchmentButton } from "./components";
import { customBattleHref, fieldTrainingHref, isUnifiedPreview, quickBattleHref } from "./routes";

export function PlayChooser({ open, onClose, unified = isUnifiedPreview() }: {
  open: boolean; onClose: () => void; unified?: boolean;
}) {
  return <ImperialDialog open={open} onClose={onClose} title="Choose your battle">
    <ul className="imp-play-choice">
      <li>
        <ImperialButton href={quickBattleHref(unified)} icon="sabres">Quick Battle</ImperialButton>
        <p>Start at once with a prepared army. No recruitment.</p>
      </li>
      <li>
        <ParchmentButton href={customBattleHref(unified)} icon="flag">Custom Battle</ParchmentButton>
        <p>Recruit your own regiments, then choose the field and opponent.</p>
      </li>
      <li>
        <ParchmentButton href={fieldTrainingHref(unified)} icon="telescope">Field Training</ParchmentButton>
        <p>A guided first battle that teaches orders step by step.<small>Optional.</small></p>
      </li>
    </ul>
  </ImperialDialog>;
}
