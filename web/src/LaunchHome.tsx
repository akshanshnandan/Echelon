import { useRef, useState } from "react";
import { FieldBook } from "./gameplay/PlayerManual";
import { MenuAudio } from "./MenuAudio";
import "./launch.css";

export function LaunchHome({ onArena, onResearch, onReplays, onPrivacy }: {
  onArena: () => void; onResearch: () => void; onReplays: () => void; onPrivacy: () => void;
}) {
  const [panel, setPanel] = useState<"manual" | "settings" | "trailer">();
  const dialog = useRef<HTMLDialogElement>(null);
  function open(next: NonNullable<typeof panel>) {
    setPanel(next);
    dialog.current?.showModal();
  }
  return <div className="war-menu">
    <div className="war-menu-scene" aria-hidden="true" />
    <section className="war-menu-plate" aria-label="Echelon main menu">
      <img src="/favicon.svg" width={57} height={57} alt="" />
      <h1>Echelon</h1>
      <p>Historical real-time tactics</p>
      <nav aria-label="Game menu">
        <a className="war-menu-primary" href="./field-command.html">Play Battle</a>
        <a href="./field-command.html?quick=1">Quick Battle</a>
        <a href="./multiplayer.html">Private Multiplayer</a>
        <button onClick={onArena}>AI Arena</button>
        <button onClick={() => open("manual")}>Field Manual</button>
        <button onClick={onResearch}>Research</button>
        <button onClick={onReplays}>Replays</button>
        <button onClick={() => open("settings")}>Settings</button>
      </nav>
    </section>
    <button className="war-trailer" onClick={() => open("trailer")}>Watch trailer <span>0:35</span></button>
    <dialog className="war-dialog" ref={dialog} aria-label={panel === "manual" ? "Field Manual" : panel === "trailer" ? "Gameplay trailer" : "Settings"}
      onClose={() => { dialog.current?.querySelector("video")?.pause(); setPanel(undefined); }}>
      <button className="war-dialog-close" onClick={() => dialog.current?.close()}>Close</button>
      {panel === "manual" && <FieldBook />}
      {panel === "settings" && <><h2>Settings</h2><MenuAudio listen={false} />
        <button onClick={() => { dialog.current?.close(); onPrivacy(); }}>Privacy and analytics</button></>}
      {panel === "trailer" && <video controls autoPlay playsInline width={1920} height={1080}
        poster="/launch/field-command.jpg" aria-label="Field Command gameplay trailer">
          <source src="/launch/echelon-trailer.mp4" type="video/mp4" />
          <track kind="captions" src="/launch/echelon-trailer.vtt" srcLang="en" label="English" />
        </video>}
    </dialog>
  </div>;
}
