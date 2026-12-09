// Echelon homepage: the imperial war-room title screen. Built from shared Imperial components;
// the painting, drape and command table are separate decorative layers, never a flattened mockup.
import { useState, type ReactNode } from "react";
import { FieldBook } from "./gameplay/PlayerManual";
import { track } from "./analytics";
import { Crest, LaurelSpray, OrnamentRule } from "./imperial/Crest";
import { CommandTable, CrimsonDrape } from "./imperial/Scenery";
import { currentHero } from "./imperial/heroArt";
import { ImperialHeader } from "./imperial/ImperialHeader";
import { EngravedIconButton, ImperialButton, ImperialDialog, ParchmentButton } from "./imperial/components";
import { customBattleHref, fieldTrainingHref, imperialHref, isUnifiedPreview, quickBattleHref } from "./imperial/routes";

type Panel = "play" | "manual" | "trailer" | "playtest" | "about";
const github = "https://github.com/akshanshnandan/Echelon";

export function LaunchHome({ onArena, onReplays, onSettings, onCampaign, onPrivacy, onFeedback, playtestSignup, notice }: {
  onArena: () => void; onReplays: () => void; onSettings: () => void; onCampaign: () => void;
  onPrivacy: () => void; onFeedback: () => void; playtestSignup: boolean; notice?: ReactNode;
}) {
  const [panel, setPanel] = useState<Panel>();
  const [email, setEmail] = useState("");
  const [website, setWebsite] = useState("");
  const [consent, setConsent] = useState(false);
  const [signupStatus, setSignupStatus] = useState("");
  const [signupBusy, setSignupBusy] = useState(false);
  const v2Routes = isUnifiedPreview();
  const close = () => setPanel(undefined);
  const [hero] = useState(() => currentHero());

  async function signup(event: React.FormEvent) {
    event.preventDefault();
    setSignupBusy(true); setSignupStatus("");
    try {
      const response = await fetch("/api/playtest-signup", { method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, consent, website }) });
      const result = await response.json();
      if (!response.ok) throw Error(result.detail ?? "Signup is unavailable");
      if (result.removal_token) localStorage.setItem("echelon-playtest-removal", result.removal_token);
      setEmail(""); setConsent(false);
      setSignupStatus("Request received. We may email you about V2 playtesting.");
      void track("playtest_signup");
    } catch (error) { setSignupStatus((error as Error).message); }
    finally { setSignupBusy(false); }
  }
  async function removeSignup() {
    const token = localStorage.getItem("echelon-playtest-removal");
    if (!token) return;
    try {
      const response = await fetch("/api/playtest-signup/remove", { method: "POST",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) });
      if (!response.ok) throw Error("Removal is unavailable; try again later.");
      localStorage.removeItem("echelon-playtest-removal");
      setSignupStatus("Your playtest email was removed.");
    } catch (error) { setSignupStatus((error as Error).message); }
  }

  /** Same-page destinations stay in the single-page app; plain clicks only. */
  function inApp(action: () => void) {
    return (event: React.MouseEvent<HTMLAnchorElement>) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault(); action();
    };
  }

  return <div className="imp-home" data-hero={hero.id}>
    <div className="imp-home__art" aria-hidden="true">
      <picture>
        <source media="(max-width: 700px) and (orientation: portrait)" srcSet={hero.portrait} />
        <img src={hero.src1920} srcSet={`${hero.src1280} 1280w, ${hero.src1920} 1920w`}
          sizes="100vw" width={1920} height={1080} alt="" decoding="async" fetchPriority="high" />
      </picture>
      {!hero.bakedDrape && <CrimsonDrape className="imp-home__drape" />}
      {!hero.bakedTable && <CommandTable className="imp-home__table" />}
      {hero.tableCut && <img className="imp-home__table-cut" src={hero.tableCut.src} alt="" decoding="async"
        style={{ "--cut-x": hero.tableCut.x, "--cut-y": hero.tableCut.y, "--cut-w": hero.tableCut.width } as React.CSSProperties} />}
    </div>

    <ImperialHeader variant="home" controls={<EngravedIconButton icon="manual" label="Field Manual" onClick={() => setPanel("manual")} />} />

    <main className="imp-home__main">
      <div className="imp-home__brand">
        <div className="imp-home__arms">
          <LaurelSpray side="left" className="imp-home__laurel" />
          <Crest className="imp-home__crest" size={120} />
          <LaurelSpray side="right" className="imp-home__laurel" />
        </div>
        <h1 className="imp-logo">Echelon</h1>
        <OrnamentRule className="imp-home__rule" />
      </div>
      <nav className="imp-home__menu" aria-label="Main menu">
        <ImperialButton size="hero" icon="sabres" aria-haspopup="dialog" onClick={() => setPanel("play")}>Play</ImperialButton>
        <ParchmentButton icon="book" href={imperialHref("campaign")} onClick={inApp(onCampaign)}>Campaign</ParchmentButton>
        <ParchmentButton icon="regiments" href={imperialHref("multiplayer")} onClick={() => void track("multiplayer_interest")}>Multiplayer</ParchmentButton>
        <ParchmentButton icon="laurel" href={imperialHref("arena", v2Routes)}
          onClick={v2Routes ? () => void track("arena_interest") : inApp(() => { void track("arena_interest"); onArena(); })}>AI Arena</ParchmentButton>
        <ParchmentButton icon="clapper" href={imperialHref("replays")} onClick={inApp(onReplays)}>Replays</ParchmentButton>
        <ParchmentButton icon="cog" href={imperialHref("settings")} onClick={inApp(onSettings)}>Settings</ParchmentButton>
      </nav>
      {notice && <div className="imp-home__notice">{notice}</div>}
    </main>

    <nav className="imp-home__links" aria-label="More from Echelon">
      <button type="button" onClick={() => setPanel("trailer")}>Watch trailer</button>
      <a href={imperialHref("research")}>AI research</a>
      <button type="button" onClick={() => setPanel("about")}>About</button>
      <a href={github} target="_blank" rel="noreferrer">Source on GitHub</a>
      {playtestSignup && <button type="button" onClick={() => { void track("multiplayer_interest"); setPanel("playtest"); }}>V2 playtest signup</button>}
      <button type="button" onClick={onPrivacy}>Privacy</button>
      <button type="button" onClick={onFeedback}>Feedback</button>
    </nav>

    <ImperialDialog open={panel === "play"} onClose={close} title="Choose your battle">
      <ul className="imp-play-choice">
        <li>
          <ImperialButton href={quickBattleHref(v2Routes)} icon="sabres">Quick Battle</ImperialButton>
          <p>Start at once with a prepared army. No recruitment.</p>
        </li>
        <li>
          <ParchmentButton href={customBattleHref(v2Routes)} icon="flag">Custom Battle</ParchmentButton>
          <p>Recruit your own regiments, then choose the field and opponent.</p>
        </li>
        <li>
          <ParchmentButton href={fieldTrainingHref(v2Routes)} icon="telescope">Field Training</ParchmentButton>
          <p>A guided first battle that teaches orders step by step.<small>Optional.</small></p>
        </li>
      </ul>
    </ImperialDialog>

    <ImperialDialog open={panel === "manual"} onClose={close} title="Field Manual" wide>
      {panel === "manual" && <FieldBook />}
    </ImperialDialog>

    <ImperialDialog open={panel === "about"} onClose={close} title="About Echelon">
      <p>Command formations in real-time historical battles, watch autonomous generals compete, and inspect the research behind them.</p>
      <p>Battle outcomes come from Echelon's deterministic simulation. Trained-general showcases are verified recordings, not live model inference.</p>
      <p>{hero.credit}</p>
      <p>Echelon is open source. <a className="imp-link" href={github} target="_blank" rel="noreferrer">Source code on GitHub</a> · <a className="imp-link" href={`${github}/blob/main/docs/phase38c/SDK.md`} target="_blank" rel="noreferrer">Developer guide for AI generals</a></p>
    </ImperialDialog>

    <ImperialDialog open={panel === "trailer"} onClose={close} title="Gameplay trailer" wide>
      {panel === "trailer" && <video className="imp-video" controls autoPlay playsInline width={1920} height={1080}
        poster="/launch/field-command.jpg" aria-label="Field Command gameplay trailer">
        <source src="/launch/echelon-trailer.mp4" type="video/mp4" />
        <track kind="captions" src="/launch/echelon-trailer.vtt" srcLang="en" label="English" />
      </video>}
    </ImperialDialog>

    <ImperialDialog open={panel === "playtest"} onClose={close} title="V2 playtest">
      <section className="imp-playtest">
        <p>Echelon V2 is in development. Join the optional email list for private playtest invitations. Signing up does not create an account or grant immediate access.</p>
        <form onSubmit={event => void signup(event)}>
          <label className="imp-visually-hidden" aria-hidden="true">Leave blank<input name="website"
            tabIndex={-1} autoComplete="off" value={website} onChange={event => setWebsite(event.target.value)} /></label>
          <label className="imp-field">
            <span className="imp-field__label">Email address</span>
            <input className="imp-input" type="email" autoComplete="email" value={email} maxLength={254}
              onChange={event => setEmail(event.target.value)} required />
          </label>
          <label className="imp-check"><input type="checkbox" checked={consent}
            onChange={event => setConsent(event.target.checked)} required /> I agree to receive Echelon V2 playtest emails.</label>
          <ImperialButton type="submit" size="compact" disabled={signupBusy || !consent}>Request invitation</ImperialButton>
        </form>
        <p className="imp-fine-print">We store your email and consent date privately for playtest invitations. Entries older than 90 days are removed when the contact store is next accessed. We do not publish your email or include it in analytics. You can remove a new signup from this browser below. Optional site analytics remain a separate choice.</p>
        <ParchmentButton size="compact" disabled={!localStorage.getItem("echelon-playtest-removal")} onClick={() => void removeSignup()}>Remove my signup</ParchmentButton>
        <p role="status">{signupStatus}</p>
      </section>
    </ImperialDialog>
  </div>;
}
