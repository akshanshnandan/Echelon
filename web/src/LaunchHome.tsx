import { useRef, useState } from "react";
import { FieldBook } from "./gameplay/PlayerManual";
import { MenuAudio } from "./MenuAudio";
import { InterfaceModeSetting } from "./InterfaceModeSetting";
import { track } from "./analytics";
import "./launch.css";

export function LaunchHome({ onArena, onResearch, onReplays, onPrivacy, playtestSignup }: {
  onArena: () => void; onResearch: () => void; onReplays: () => void; onPrivacy: () => void;
  playtestSignup: boolean;
}) {
  const [panel, setPanel] = useState<"manual" | "settings" | "trailer" | "playtest" | "about">();
  const [email, setEmail] = useState("");
  const [website, setWebsite] = useState("");
  const [consent, setConsent] = useState(false);
  const [signupStatus, setSignupStatus] = useState("");
  const [signupBusy, setSignupBusy] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const unifiedV2 = import.meta.env.VITE_UNIFIED_PREVIEW === "1";
  const localV2 = unifiedV2 || (import.meta.env.VITE_LOCAL_EXPERIMENTAL === "1" &&
    ["localhost", "127.0.0.1"].includes(location.hostname));
  function open(next: NonNullable<typeof panel>) {
    setPanel(next);
    dialog.current?.showModal();
  }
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
  return <div className="war-menu">
    <div className="war-menu-scene" aria-hidden="true" />
    <section className="war-menu-plate" aria-label="Echelon main menu">
      <img src="/favicon.svg" width={57} height={57} alt="" />
      <h1>Echelon</h1>
      <p className="war-menu-intro">Historical real-time tactics</p>
      <nav aria-label="Game menu">
        <div className="war-menu-primary-actions">
        <a className="parchment-button parchment-button-primary war-menu-primary" href={localV2 ? "./field-command.html?v2preview=1&quick=1" : "./field-command.html?quick=1"}>Quick Battle</a>
        <a className="parchment-button" href={localV2 ? "./field-command.html?v2preview=1&army=custom" : "./field-command.html?army=custom"}>Custom Battle</a>
        <a className="parchment-button" href="./multiplayer.html" onClick={() => void track("multiplayer_interest")}>Multiplayer</a>
        {localV2 ? <a className="parchment-button" href="./experimental/battlefield/?arena=v2" onClick={() => void track("arena_interest")}>AI Arena</a> :
          <button className="parchment-button" onClick={() => { void track("arena_interest"); onArena(); }}>AI Arena</button>}
        </div>
        <div className="war-menu-secondary-actions" aria-label="Explore Echelon">
        <button onClick={() => open("manual")}>Field Manual</button>
        <button onClick={onReplays}>Replays</button>
        <button onClick={onResearch}>AI Research</button>
        <button onClick={() => open("trailer")}>Watch Trailer</button>
        <button onClick={() => open("settings")}>Settings</button>
        <button onClick={() => open("about")}>About Echelon</button>
        <a href="https://github.com/akshanshnandan/Echelon" target="_blank" rel="noreferrer">GitHub ↗</a>
        {playtestSignup && <button onClick={() => { void track("multiplayer_interest"); open("playtest"); }}>V2 playtest signup</button>}
        </div>
      </nav>
    </section>
    <dialog className={`war-dialog${panel === "settings" ? " war-dialog-settings" : ""}`} ref={dialog} aria-label={panel === "manual" ? "Field Manual" : panel === "trailer" ? "Gameplay trailer" : panel === "playtest" ? "V2 playtest signup" : panel === "about" ? "About Echelon" : "Settings"}
      onClose={() => { dialog.current?.querySelector("video")?.pause(); setPanel(undefined); }}>
      <button className="war-dialog-close" onClick={() => dialog.current?.close()}>Close</button>
      {panel === "manual" && <FieldBook />}
      {panel === "about" && <><h2>About Echelon</h2><p>Command formations in real-time historical battles, watch autonomous generals compete, and inspect the research behind them.</p><p>Battle outcomes come from Echelon's deterministic simulation. Trained-general showcases are verified recordings, not live model inference.</p>
        <p className="war-about-links">Echelon is open source. <a className="ink-link" href="https://github.com/akshanshnandan/Echelon" target="_blank" rel="noreferrer">Source code on GitHub</a> · <a className="ink-link" href="https://github.com/akshanshnandan/Echelon/blob/feat/phase40b-directed-redesign/docs/phase38c/SDK.md" target="_blank" rel="noreferrer">Developer guide for AI generals</a></p></>}
      {panel === "settings" && <><h2>Settings</h2><p>Set the sound and interface for your command table. Privacy choices are always yours.</p><InterfaceModeSetting /><MenuAudio listen={false} />
        <button onClick={() => { dialog.current?.close(); onPrivacy(); }}>Privacy and analytics</button></>}
      {panel === "playtest" && <section className="war-playtest">
        <h2>V2 playtest</h2>
        <p>Echelon V2 is in development. Join the optional email list for private playtest invitations. Signing up does not create an account or grant immediate access.</p>
        <form onSubmit={event => void signup(event)}>
          <label className="war-playtest-trap" aria-hidden="true">Leave blank<input name="website"
            tabIndex={-1} autoComplete="off" value={website} onChange={event => setWebsite(event.target.value)} /></label>
          <label className="war-playtest-email">Email address<input type="email" autoComplete="email" value={email} maxLength={254}
            onChange={event => setEmail(event.target.value)} required /></label>
          <label className="war-playtest-consent"><input type="checkbox" checked={consent}
            onChange={event => setConsent(event.target.checked)} required /> I agree to receive Echelon V2 playtest emails.</label>
          <button disabled={signupBusy || !consent}>Request invitation</button>
        </form>
        <p className="war-playtest-privacy">We store your email and consent date privately for playtest invitations. Entries older than 90 days are removed when the contact store is next accessed. We do not publish your email or include it in analytics. You can remove a new signup from this browser below. Optional site analytics remain a separate choice.</p>
        <button disabled={!localStorage.getItem("echelon-playtest-removal")} onClick={() => void removeSignup()}>Remove my signup</button>
        <p role="status">{signupStatus}</p>
      </section>}
      {panel === "trailer" && <video controls autoPlay playsInline width={1920} height={1080}
        poster="/launch/field-command.jpg" aria-label="Field Command gameplay trailer">
          <source src="/launch/echelon-trailer.mp4" type="video/mp4" />
          <track kind="captions" src="/launch/echelon-trailer.vtt" srcLang="en" label="English" />
        </video>}
    </dialog>
  </div>;
}
