// [B, M-B3] Read-only spectator screen. It paints the delayed frames the server sends to a spectator
// credential (both sides' intent hidden while the battle runs) and never issues commands: the server
// answers any spectator action with 403. Reuses the 2D battlefield painter; the 3D seam stays in
// OnlineBattle (battlefield-3d). Styling hooks: `.spectator-battle`, `.spectator-chip`, plus the
// `.net-indicator` and `.room-banner` pieces from RoomStatus.tsx.
import { useEffect, useRef, useState, type PointerEvent as ReactPointer, type ReactNode } from "react";
import { centerOf, clamp, holdSeconds, stepSeconds, type Frame } from "../gameplay/field";
import { mapView, paint, zoomCamera, type Camera } from "../gameplay/map";
import { sample } from "../gameplay/recording";
import { maps } from "../gameplay/terrain";
import { clock } from "../gameplay/battle-hud";
import { rulesetLabel } from "./orders";
import { spectatorLabel } from "./presence";
import type { SpectatorView } from "./protocol";

const paper = "parchment-button parchment-button-small";
const sideName = { blue: "Blue", red: "Red" } as const;

/** The result told neutrally, for someone who commands neither army. */
export function spectatorResult(result: { winner: "blue" | "red" | null; reason: string }) {
  if (!result.winner) return result.reason === "Army broken" ? "Both armies broke." : "The battle ended in a draw.";
  const winner = sideName[result.winner], loser = sideName[result.winner === "blue" ? "red" : "blue"];
  if (result.reason === "Army broken") return `${winner} won. ${loser}'s army broke.`;
  if (/ secured$/.test(result.reason)) return `${winner} won by holding the central objective.`;
  if (result.reason === "Time limit") return `${winner} won on objective time or troops still fighting when time ran out.`;
  return `${winner} won. ${result.reason}`;
}

export function SpectatorBattle({ view, indicator, banner, onDownload, onLeave }: {
  view: SpectatorView; indicator?: ReactNode; banner?: ReactNode; onDownload: () => void; onLeave: () => void;
}) {
  const { size, map } = view.settings;
  const canvas = useRef<HTMLCanvasElement>(null);
  const camera = useRef<Camera>({ x: 0, y: 0, zoom: 1 });
  const drag = useRef<{ x: number; y: number } | null>(null);
  const [, rerender] = useState(0);
  const frame = view.match?.frame;
  const events = view.match?.events ?? [];
  const moving = useRef<{ previous?: Frame; latest?: Frame; received: number }>({ received: 0 });
  const latestEvents = useRef(events);
  latestEvents.current = events;

  useEffect(() => {
    if (!frame) return;
    const old = moving.current;
    moving.current = old.latest && frame.tick !== old.latest.tick && frame.tick > old.latest.tick
      ? { previous: old.latest, latest: frame, received: performance.now() }
      : { previous: frame, latest: frame, received: performance.now() };
  }, [frame]);

  useEffect(() => {
    let request = 0;
    const draw = (now: number) => {
      const element = canvas.current;
      const { previous, latest, received } = moving.current;
      if (element && previous && latest) {
        const tick = previous.tick + (latest.tick - previous.tick) * clamp((now - received) / 200, 0, 1);
        paint(element, size, camera.current, sample([previous, latest], tick), tick, latestEvents.current, { selected: [] }, map);
      }
      request = requestAnimationFrame(draw);
    };
    request = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(request);
  }, [size, map]);

  function zoom(multiplier: number, anchor?: { x: number; y: number }) {
    const center = centerOf(size), cam = camera.current;
    camera.current = zoomCamera(cam, multiplier, anchor ?? { x: center.x - cam.x, y: center.y - cam.y }, center);
    rerender(n => n + 1);
  }
  const onMove = (event: ReactPointer<HTMLCanvasElement>) => {
    if (!drag.current) return;
    const scale = mapView(event.currentTarget, size, camera.current).scale;
    camera.current = { ...camera.current, x: clamp(camera.current.x + (event.clientX - drag.current.x) / scale, -100, 100),
      y: clamp(camera.current.y + (event.clientY - drag.current.y) / scale, -85, 85) };
    drag.current = { x: event.clientX, y: event.clientY };
  };

  const goal = holdSeconds(size);
  const result = frame?.result;
  return <main className="field-battle online-battle spectator-battle" data-side="spectator">
    <header className="field-hud">
      <div className="field-hud-left">
        <button className={`${paper} parchment-button-secondary`} onClick={onLeave}>Stop watching</button>
      </div>
      <div className="field-hud-centre">
        <div className="field-title">
          <strong>{maps[map]}</strong>
          <small><span>Room {view.code}</span>{frame && <> · <span className="field-clock">{clock(frame.tick)}</span></>}
            {rulesetLabel(view.ruleset) && <> · <span className="field-ruleset">{rulesetLabel(view.ruleset)}</span></>}</small>
        </div>
        {frame && <div className="field-control" aria-label="Objective control">
          <div className="field-control-race">{(["blue", "red"] as const).map(owner => <div key={owner} className={`field-control-side ${owner}`}>
            <span>{sideName[owner]} {Math.floor(frame.control[owner] * stepSeconds)}/{goal}s</span>
            <progress aria-label={`${owner} objective control`} max={goal / stepSeconds} value={frame.control[owner]} />
          </div>)}</div>
        </div>}
      </div>
      <div className="field-hud-right">
        {indicator}
        <span className="spectator-chip" title="Spectators see the battle late and cannot see either side's orders.">{spectatorLabel(view)}</span>
        <span className="field-camera">
          <button className="brass-icon-button" aria-label="Zoom in" onClick={() => zoom(1.25)}>+</button>
          <button className="brass-icon-button" aria-label="Zoom out" onClick={() => zoom(1 / 1.25)}>−</button>
          <button className={paper} onClick={() => { camera.current = { x: 0, y: 0, zoom: 1 }; rerender(n => n + 1); }}>Fit</button>
        </span>
      </div>
    </header>
    <section className="field-stage">
      <canvas ref={canvas} aria-label="Spectated battlefield" tabIndex={0}
        onPointerDown={event => { event.currentTarget.setPointerCapture(event.pointerId); drag.current = { x: event.clientX, y: event.clientY }; }}
        onPointerMove={onMove} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}
        onContextMenu={event => event.preventDefault()}
        onWheel={event => zoom(event.deltaY < 0 ? 1.15 : 1 / 1.15, mapView(event.currentTarget, size, camera.current).point(event.clientX, event.clientY))} />
      {banner}
      {!frame && <aside className="field-message" role="status">Waiting for the battle to begin. {(["blue", "red"] as const).map(side =>
        `${sideName[side]}: ${view.seats[side] ? view.seats[side]!.ready ? "ready" : "recruiting" : "empty seat"}`).join(" · ")}</aside>}
      {result && <aside className="online-result" aria-labelledby="spectator-result-title">
        <p className="command-eyebrow">{maps[map]} · After-action report</p>
        <h2 id="spectator-result-title">{result.winner ? `${sideName[result.winner]} victory` : "Draw"}</h2>
        <p className="online-result-reason">{spectatorResult(result)}</p>
        <div className="online-result-actions">
          <button className="parchment-button" onClick={onDownload}>Download verified replay</button>
          <button className="parchment-button parchment-button-secondary" onClick={onLeave}>Stop watching</button>
        </div>
      </aside>}
    </section>
  </main>;
}
