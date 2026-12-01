import { useState } from "react";
import "./launch.css";

export function LaunchHome({ onLegacy }: { onLegacy: () => void }) {
  const [watching, setWatching] = useState(false);
  return <div className="launch-home">
    <section className="launch-hero" aria-labelledby="launch-title">
      <div className="launch-copy">
        <h1 id="launch-title">Field Command</h1>
        <p>A real-time strategy game of infantry, cavalry, and artillery. Muster an army and fight for the field.</p>
        <div className="launch-actions">
          <a className="launch-play" href="./field-command.html">Play Field Command</a>
          <a href="./field-command.html?quick=1">Quick Battle</a>
        </div>
        <button className="launch-link" onClick={onLegacy} aria-label="Classic, Expanded &amp; Command v4 · Play Echelon legacy modes">Other battle modes</button>
      </div>
      <figure className="launch-field">
        {watching ? <video controls autoPlay playsInline width={1920} height={1080}
          poster="/launch/field-command.jpg" aria-label="Field Command gameplay trailer"
          ref={element => element?.focus()}>
          <source src="/launch/echelon-trailer.mp4" type="video/mp4" />
          <track kind="captions" src="/launch/echelon-trailer.vtt" srcLang="en" label="English" />
        </video> : <>
          <img src="/launch/field-command.jpg" width={1280} height={720}
            alt="Blue and Red formations clash around the Crossroads objective in Field Command." fetchPriority="high" />
        </>}
        <figcaption>Crossroads &middot; 15v15 Field Command
          {!watching && <button className="launch-watch" onClick={() => setWatching(true)}>Watch trailer <span>0:27</span></button>}
        </figcaption>
      </figure>
    </section>
  </div>;
}
