// [B, M-B3] Read-only spectator screen. It paints the delayed frames the server sends to a spectator
// credential (both sides' intent hidden while the battle runs) and never issues commands: the server
// answers any spectator action with 403. Draws the 2D battlefield painter by default, or the 3D
// battlefield (M-A5, battlefield-3d) from the same delayed frames and events when the Graphics
// setting asks for it; the 3D camera opens neutrally on both armies. Styling hooks:
// `.spectator-battle`, `.spectator-chip`, plus the `.net-indicator` and `.room-banner` pieces from
// RoomStatus.tsx.
import { useEffect, useRef, useState, type PointerEvent as ReactPointer, type ReactNode } from "react";
import { graphicsModes } from "../battlefield3d/graphics";
import { useBattlefield3D } from "../battlefield3d/useBattlefield3D";
import { centerOf, clamp, holdSeconds, stepSeconds, type Frame, type Side } from "../gameplay/field";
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
  const [notice, setNotice] = useState("");
  const frame = view.match?.frame;
  const events = view.match?.events ?? [];
  const moving = useRef<{ previous?: Frame; latest?: Frame; received: number }>({ received: 0 });
  const latestEvents = useRef(events);
  latestEvents.current = events;
  // Graphics: 2D (default) or 3D, from the same delayed frames. The 3D view needs the armies, so it
  // is built once the first frame arrives; it frames both armies, favouring neither side.
  const { graphics, chooseGraphics, view: view3d, want3d } = useBattlefield3D(canvas, {
    ready: !!frame,
    setup: () => {
      const units = moving.current.latest?.units ?? frame?.units ?? [];
      const kinds = (owner: Side) => units.filter(unit => unit.side === owner).map(unit => unit.kind);
      return { size, map, blue: kinds("blue"), red: kinds("red"), player: "neutral" };
    },
    onFallback: setNotice,
  });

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
        const sampled = sample([previous, latest], tick), v3 = view3d.current;
        if (v3) v3.render(sampled, tick, latestEvents.current, { selected: [] }, camera.current);
        else if (!want3d.current) paint(element, size, camera.current, sampled, tick, latestEvents.current, { selected: [] }, map);
      }
      request = requestAnimationFrame(draw);
    };
    request = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(request);
  }, [size, map]);

  function zoom(multiplier: number, anchor?: { x: number; y: number }) {
    if (view3d.current) { view3d.current.zoomAt(multiplier); rerender(n => n + 1); return; }
    const center = centerOf(size), cam = camera.current;
    camera.current = zoomCamera(cam, multiplier, anchor ?? { x: center.x - cam.x, y: center.y - cam.y }, center);
    rerender(n => n + 1);
  }
  const onMove = (event: ReactPointer<HTMLCanvasElement>) => {
    if (!drag.current) return;
    const v3 = view3d.current;
    if (v3) {
      // Drag pans the 3D view; with Shift, Ctrl or Alt it orbits and tilts. Two fingers are the view's own.
      if (v3.gestureActive()) { drag.current = null; return; }
      const dx = event.clientX - drag.current.x, dy = event.clientY - drag.current.y;
      if (event.shiftKey || event.ctrlKey || event.altKey) { v3.rotate(dx * .005); v3.tilt(dy * .004); }
      else v3.panPixels(dx, dy);
      drag.current = { x: event.clientX, y: event.clientY };
      return;
    }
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
        <details className="field-camera" aria-label="View options">
          <summary className={`${paper} parchment-button-secondary`}>View</summary>
          <nav aria-label="Camera">
          <button className="brass-icon-button" aria-label="Zoom in" onClick={() => zoom(1.25)}>+</button>
          <button className="brass-icon-button" aria-label="Zoom out" onClick={() => zoom(1 / 1.25)}>−</button>
          <button className={paper} onClick={() => { camera.current = { x: 0, y: 0, zoom: 1 }; view3d.current?.preset("fit"); rerender(n => n + 1); }}>Fit</button>
          <label className="field-graphics">Graphics <select aria-label="Graphics" value={graphics} onChange={event => chooseGraphics(event.target.value)}>
            {graphicsModes.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
          {graphics !== "2d" && <>
            <button className={paper} title="Look straight down at the battlefield" onClick={() => view3d.current?.preset("overhead")}>Overhead</button>
            <button className={paper} title="Angled view" onClick={() => view3d.current?.preset("angled")}>Angled</button>
            <button className={paper} title="Near-ground view" onClick={() => view3d.current?.preset("ground")}>Ground</button>
            <button className="brass-icon-button" aria-label="Rotate left" onClick={() => view3d.current?.rotate(-Math.PI / 8)}>⟲</button>
            <button className="brass-icon-button" aria-label="Rotate right" onClick={() => view3d.current?.rotate(Math.PI / 8)}>⟳</button>
            <button className={paper} title="Both armies, side-on" onClick={() => view3d.current?.preset("reset")}>Reset view</button>
          </>}
          </nav>
        </details>
      </div>
    </header>
    <section className="field-stage">
      <canvas key={graphics} ref={canvas} aria-label="Spectated battlefield" tabIndex={0}
        onPointerDown={event => { event.currentTarget.setPointerCapture(event.pointerId); drag.current = { x: event.clientX, y: event.clientY }; }}
        onPointerMove={onMove} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}
        onContextMenu={event => event.preventDefault()}
        onWheel={event => view3d.current
          ? view3d.current.zoomAt(event.deltaY < 0 ? 1.15 : 1 / 1.15, event.clientX, event.clientY)
          : zoom(event.deltaY < 0 ? 1.15 : 1 / 1.15, mapView(event.currentTarget, size, camera.current).point(event.clientX, event.clientY))} />
      {banner}
      {notice && <aside className="field-message" role="status">{notice}</aside>}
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
