// Field Command, hosted by the campaign (M-D6). Loaded lazily, so the campaign page does not pull in the
// battle renderer until a player chooses to fight. The battle itself is the unchanged Field Command
// component and engine; the campaign only builds the Session from the core's handoff setup.
import { useEffect, useMemo } from "react";
import { FieldAudio } from "../gameplay/audio";
import { Battle } from "../gameplay/Battle";
import type { Session } from "../gameplay/session";
import "../headquarters.css";
import "../gameplay/field.css";
import "../gameplay/player.css";
import "../gameplay/battle.css";

export default function CampaignField({ session, onResult, onExit }: { session: Session; onResult(): void; onExit(): void }) {
  const audio = useMemo(() => new FieldAudio(), []);
  useEffect(() => () => audio.close(), [audio]);
  return <Battle session={session} tutorial={false} audio={audio} onResult={onResult} onExit={onExit} exitLabel="Back to campaign" />;
}
