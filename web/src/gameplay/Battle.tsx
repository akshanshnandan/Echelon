import { useEffect, useRef, useState, type PointerEvent as ReactPointer } from "react";
import { catalog, defaultSpeed, speeds } from "./catalog";
import { EventCursor, FieldAudio } from "./audio";
import { clamp, dimensions, distance, heading, holdSeconds, stepSeconds, type Action, type Event, type Point } from "./field";
import { groundAt, maps, patches } from "./terrain";
import { version2 } from "./rules-v2";
import { mapView, paint, type Camera, type Overlay } from "./map";
import { sample, type Recording } from "./recording";
import type { Session } from "./session";
import { fieldMetric } from "./telemetry";

const lessons = [
  "Select a blue formation on the map or roster.",
  "Right-click inside the blue deployment zone to move it. On touch, use Order.",
  "Select several formations with a drag box or Select all, then move them together inside the zone.",
  "Begin Battle, then pause with Space or the Pause button.",
  "While paused, right-click a red formation to order an engagement. Resume when ready.",
  "Watch the morale bar. Routed formations retreat. Select one and use Rally when enemies are clear.",
];
const clock = (tick: number) => {
  const seconds = Math.floor(tick * stepSeconds);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
};

export function Battle({ session, recording, tutorial, audio, onResult, onExit, exitLabel }:
  { session?: Session; recording?: Recording; tutorial: boolean; audio: FieldAudio; onResult: () => void; onExit: () => void; exitLabel: string }) {
  const replay = !!recording;
  const stream = recording ?? session!.recording;
  const canvas = useRef<HTMLCanvasElement>(null);
  const camera = useRef<Camera>({ x: 0, y: 0, zoom: 1 });
  const cursor = useRef(new EventCursor());
  const selected = useRef<number[]>([]);
  const groups = useRef(new Map<string, number[]>());
  const keys = useRef(new Set<string>());
  const drag = useRef<{ start: Point; end: Point; order: boolean; shift: boolean } | null>(null);
  const hover = useRef<{ point: Point; queue: boolean } | undefined>(undefined);
  const replayAt = useRef(0);
  const running = useRef(false);
  const pace = useRef(replay ? 1 : defaultSpeed);
  const lesson = useRef(0);
  const [touchOrder, setTouchOrder] = useState(false);
  const [pan, setPan] = useState(false);
  const panStart = useRef<Point | undefined>(undefined);
  const [queue, setQueue] = useState(false);
  const [eventLog, setEventLog] = useState(false);
  const [sound, setSound] = useState({ volume: audio.volume, muted: audio.muted, music: audio.music });
  const [mixer, setMixer] = useState(false);
  const [message, setMessage] = useState("");
  const [, refresh] = useState(0);
  const rerender = () => refresh(n => n + 1);
  const size = stream.setup.size;
  const map = stream.version === version2 ? stream.setup.map ?? "crossroads" : undefined;
  const { events, frames } = stream;
  const end = frames.length - 1;
  const current = session?.field.frame ?? frames[Math.floor(replayAt.current)];
  const phase = current.phase;
  const picked = current.units.filter(unit => unit.alive && selected.current.includes(unit.id));
  const footing = map && picked.length === 1 ? groundAt(patches(size, map), picked[0]) : undefined;

  function playEvent(event: Event) {
    const width = dimensions(size).width;
    const cam = camera.current;
    const pan = event.point ? ((event.point.x + cam.x) / width - 0.5) * cam.zoom * 2 : 0;
    const winner = frames.at(-1)?.result?.winner;
    const cue = event.type === "result" ? winner === "blue" ? "victory" : winner === "red" ? "defeat" : "result" : event.type;
    audio.play(cue, pan, event.id);
  }

  function audioSettings(volume: number, muted: boolean) {
    audio.enable();
    audio.settings(volume, muted);
    setSound({ ...sound, volume, muted });
  }

  function setRunning(value: boolean) {
    running.current = value;
    audio.running(value);
    if (!value) lesson.current = lesson.current === 3 ? 4 : lesson.current;
    rerender();
  }

  function toggle() {
    if (session?.field.frame.phase === "deploy") return;
    audio.enable();
    if (replay && replayAt.current >= end) seek(0);
    setRunning(!running.current);
  }

  function seek(value: number) {
    replayAt.current = clamp(value, 0, end);
    cursor.current.seek(events, value);
    audio.silence();
    rerender();
  }

  function choose(ids: number[], additive = false) {
    selected.current = additive ? [...new Set([...selected.current, ...ids])] : ids;
    if (ids.length && lesson.current === 0) lesson.current++;
    rerender();
  }

  function issue(action: Action) {
    if (!session) return false;
    audio.enable();
    const accepted = session.issue(action);
    setMessage(accepted ? "" : action.type === "rally" ? "Rally requires a routed formation clear of nearby enemies." : "That order is unavailable here.");
    if (accepted && action.type === "begin") {
      fieldMetric("battle_started", stream.setup, { speed: pace.current });
      setRunning(true);
      canvas.current?.focus();
    }
    if (accepted && !running.current) {
      for (const event of cursor.current.take(events, session.field.frame.tick)) {
        if (event.type === "order" || event.type === "rally") playEvent(event);
      }
    }
    rerender();
    return accepted;
  }

  function send(point: Point, endPoint: Point, shift: boolean) {
    if (!session) return;
    const deploying = session.field.frame.phase === "deploy";
    const target = deploying ? undefined : session.view.units.find(unit => unit.side === "red" && unit.alive && distance(point, unit) <= 2.4);
    const facing = distance(point, endPoint) > 1.7 ? heading(point, endPoint) : undefined;
    const accepted = issue({ type: deploying ? "deploy" : "order", ids: selected.current, point, facing, target: target?.id, queue: shift });
    if (accepted && deploying && (lesson.current === 1 || (lesson.current === 2 && selected.current.length > 1))) lesson.current++;
    if (accepted && target && lesson.current === 4) lesson.current++;
  }

  useEffect(() => {
    if (replay) cursor.current.seek(events, 0);
    let request = 0, last = performance.now(), lastHud = last;
    const animate = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.1);
      last = now;
      const cam = camera.current;
      const motion = 32 * dt / cam.zoom;
      cam.x = clamp(cam.x + (Number(keys.current.has("a")) - Number(keys.current.has("d"))) * motion, -100, 100);
      cam.y = clamp(cam.y + (Number(keys.current.has("w")) - Number(keys.current.has("s"))) * motion, -85, 85);
      if (running.current) {
        if (session) session.update(dt, pace.current);
        else replayAt.current = Math.min(frames.length - 1, replayAt.current + dt * pace.current / stepSeconds);
      }
      const tick = session?.tick ?? replayAt.current;
      const view = session?.view ?? sample(frames, tick);
      const overlay: Overlay = { selected: selected.current };
      const gesture = drag.current;
      if (session && (gesture?.order || hover.current) && selected.current.length) {
        const point = gesture?.order ? gesture.start : hover.current!.point;
        const facing = gesture?.order && distance(gesture.start, gesture.end) > 1.7 ? heading(gesture.start, gesture.end) : undefined;
        overlay.slots = session.field.slots(selected.current, point, facing, gesture?.shift ?? hover.current?.queue)?.map(slot => slot.point);
        if (facing !== undefined && gesture) overlay.aim = [gesture.start, gesture.end];
      }
      if (gesture && !gesture.order && distance(gesture.start, gesture.end) > 1.4) overlay.box = [gesture.start, gesture.end];
      let start = 0, high = events.length;
      while (start < high) {
        const mid = (start + high) >>> 1;
        if (events[mid].tick <= tick) start = mid + 1;
        else high = mid;
      }
      let first = start;
      while (first > 0 && events[first - 1].tick >= tick - 6) first--;
      if (canvas.current) paint(canvas.current, size, cam, view, tick, events.slice(first, start), overlay, map);
      if (running.current) {
        if ((!replay && view.phase === "result") || (replay && tick >= frames.length - 1)) {
          setRunning(false);
          if (!replay) {
            onResult();
            return;
          }
          for (const event of cursor.current.take(events, tick)) if (event.type === "result") playEvent(event);
        } else for (const event of cursor.current.take(events, tick)) playEvent(event);
      }
      if (now - lastHud >= 110) { lastHud = now; rerender(); }
      request = requestAnimationFrame(animate);
    };
    request = requestAnimationFrame(animate);
    return () => { cancelAnimationFrame(request); audio.running(false); };
    // The mounted battle owns one simulation and animation loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session, recording]);

  useEffect(() => {
    function down(event: KeyboardEvent) {
      if (event.target instanceof HTMLElement && event.target.matches("input,select,textarea,button,a")) return;
      const key = event.key.toLowerCase();
      if ("wasd".includes(key) && key.length === 1) keys.current.add(key);
      if (event.repeat) return;
      if (event.code === "Space") { event.preventDefault(); toggle(); }
      if (event.key === "Escape") {
        if (selected.current.length && session?.field.frame.phase === "battle") issue({ type: "cancel", ids: selected.current });
        drag.current = null;
        hover.current = undefined;
        choose([]);
      }
      const group = /^(Digit|Numpad)([1-5])$/.exec(event.code)?.[2];
      if (!replay && group) {
        if (event.ctrlKey || event.shiftKey) { event.preventDefault(); groups.current.set(group, [...selected.current]); }
        else choose(groups.current.get(group) ?? []);
      }
    }
    const up = (event: KeyboardEvent) => keys.current.delete(event.key.toLowerCase());
    const blur = () => keys.current.clear();
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => { window.removeEventListener("keydown", down); window.removeEventListener("keyup", up); window.removeEventListener("blur", blur); };
  });

  const pointAt = (event: ReactPointer<HTMLCanvasElement>) => mapView(event.currentTarget, size, camera.current).point(event.clientX, event.clientY);
  const onDown = (event: ReactPointer<HTMLCanvasElement>) => {
    if (event.button !== 0 && event.button !== 1 && event.button !== 2) return;
    if (pan || event.button === 1) {
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      panStart.current = { x: event.clientX, y: event.clientY };
      return;
    }
    if (replay) return;
    event.currentTarget.focus();
    event.currentTarget.setPointerCapture(event.pointerId);
    const point = pointAt(event);
    drag.current = { start: point, end: point, order: event.button === 2 || touchOrder, shift: event.shiftKey || queue };
  };
  const onUp = (event: ReactPointer<HTMLCanvasElement>) => {
    panStart.current = undefined;
    const gesture = drag.current;
    drag.current = null;
    if (!gesture || !session) return;
    const point = pointAt(event);
    if (gesture.order) { send(gesture.start, point, gesture.shift); setTouchOrder(false); return; }
    const candidates = session.view.units.filter(unit => unit.side === "blue" && unit.alive);
    const { start } = gesture;
    if (distance(point, start) <= 1.4) {
      const unit = candidates.find(unit => distance(unit, point) < (event.pointerType === "touch" ? 3.1 : 2.3));
      if (unit && event.shiftKey && selected.current.includes(unit.id)) choose(selected.current.filter(id => id !== unit.id));
      else choose(unit ? [unit.id] : [], event.shiftKey);
    } else choose(candidates.filter(unit => unit.x >= Math.min(point.x, start.x) && unit.x <= Math.max(point.x, start.x) &&
      unit.y >= Math.min(point.y, start.y) && unit.y <= Math.max(point.y, start.y)).map(unit => unit.id), event.shiftKey);
  };

  return <main className="field-battle">
    <header className="field-hud">
      <button onClick={onExit}>{exitLabel}</button>
      <strong>{replay ? "Replay" : phase === "deploy" ? "Deployment" : running.current ? maps[map ?? "crossroads"] : "Paused"}</strong>
      <span className="field-clock">{clock(current.tick)}</span>
      <span className="field-control" title={`Accumulate ${holdSeconds(size)} seconds of uncontested control`}>
        <b>{clock(current.control.blue)}</b> · <em>{clock(current.control.red)}</em> / {clock(holdSeconds(size) / stepSeconds)}
      </span>
      {!replay && phase === "deploy" ? <button className="field-primary" onClick={() => issue({ type: "begin" })}>Begin Battle</button>
        : <button className="field-primary" onClick={toggle}>{running.current ? "Pause" : "Play"}</button>}
      <select aria-label="Battle speed" value={pace.current} onChange={event => {
        pace.current = +event.target.value;
        if (!replay) fieldMetric("field_speed_selected", stream.setup, { speed: pace.current });
        rerender();
      }}>
        {speeds.map(speed => <option key={speed} value={speed}>{speed}×</option>)}
      </select>
      <button aria-pressed={!sound.muted} onClick={() => audioSettings(sound.volume, !sound.muted)}>{sound.muted ? "Unmute" : "Mute"}</button>
      <input aria-label="Volume" type="range" min="0" max="1" step="0.05" value={sound.volume}
        onChange={event => audioSettings(+event.target.value, sound.muted)} />
      <button aria-pressed={sound.music} onClick={() => { audio.enable(); audio.setMusic(!sound.music); setSound({ ...sound, music: audio.music }); }}>Music</button>
      <button aria-expanded={mixer} onClick={() => setMixer(!mixer)}>Mix</button>
      <button aria-pressed={eventLog} onClick={() => setEventLog(!eventLog)}>Log</button>
    </header>
    <section className="field-stage">
      {mixer && <aside className="field-mixer">{(Object.keys(audio.levels) as (keyof FieldAudio["levels"])[]).map(track =>
        <label key={track}>{track}<input type="range" aria-label={`${track} level`} min="0" max="1" step="0.05"
          value={audio.levels[track]} onChange={event => { audio.setLevel(track, +event.target.value); rerender(); }} /></label>)}</aside>}
      <canvas ref={canvas} aria-label={`${maps[map ?? "crossroads"]} battlefield`} tabIndex={0} onPointerDown={onDown} onPointerUp={onUp}
        onPointerMove={event => {
          if (panStart.current) {
            const origin = panStart.current;
            const view = mapView(event.currentTarget, size, camera.current);
            camera.current.x = clamp(camera.current.x + (event.clientX - origin.x) / view.scale, -100, 100);
            camera.current.y = clamp(camera.current.y + (event.clientY - origin.y) / view.scale, -85, 85);
            panStart.current = { x: event.clientX, y: event.clientY };
            return;
          }
          if (drag.current) drag.current.end = pointAt(event);
          hover.current = event.pointerType === "mouse" && (event.altKey || touchOrder) ?
            { point: pointAt(event), queue: event.shiftKey || queue } : undefined;
        }} onPointerCancel={() => { drag.current = null; panStart.current = undefined; }} onPointerLeave={() => { hover.current = undefined; }}
        onContextMenu={event => event.preventDefault()} onWheel={event => {
          camera.current.zoom = clamp(camera.current.zoom * (event.deltaY < 0 ? 1.15 : 1 / 1.15), 0.8, 3.6);
        }} />
      {tutorial && lessons[lesson.current] && <aside className="field-lesson"><b>Field training</b> {lessons[lesson.current]}
        {lesson.current === 5 && <button onClick={() => {
          lesson.current++;
          fieldMetric("field_tutorial", stream.setup, { kind: "completed" });
          rerender();
        }}>Done</button>}</aside>}
      {message && <aside className="field-message" role="status">{message}</aside>}
      {phase === "deploy" && map && !tutorial && <aside className="field-lesson"><b>{maps[map]}</b>Roads speed movement. Woods slow movement, shield against ranged fire and silence artillery inside. Marsh slows movement and breaks charges.</aside>}
      {eventLog && <aside className="field-log"><b>Field dispatches</b>{events.filter(event => event.tick <= current.tick && ["wavering", "route", "rally", "destroyed", "begin", "result"].includes(event.type)).slice(-8).reverse().map(event =>
        <div key={event.id}>{clock(event.tick)} · {event.unit === undefined ? event.type : `${catalog[current.units[event.unit].kind].name} · ${event.type}`}</div>)}</aside>}
      <nav className="field-camera" aria-label="Camera">
        <button aria-pressed={pan} onClick={() => { setPan(!pan); setTouchOrder(false); }}>Pan</button>
        <button aria-label="Zoom in" onClick={() => { camera.current.zoom = clamp(camera.current.zoom * 1.25, 0.8, 3.6); }}>+</button>
        <button aria-label="Zoom out" onClick={() => { camera.current.zoom = clamp(camera.current.zoom / 1.25, 0.8, 3.6); }}>−</button>
        <button onClick={() => { camera.current = { x: 0, y: 0, zoom: 1 }; }}>Fit</button>
      </nav>
    </section>
    {replay ? <footer className="field-dock">
      <button onClick={() => seek(replayAt.current - 25)}>−5s</button>
      <input aria-label="Replay position" type="range" min="0" max={end} step="1" value={Math.floor(replayAt.current)} onChange={event => seek(+event.target.value)} />
      <button onClick={() => seek(replayAt.current + 25)}>+5s</button><span>{clock(end)}</span>
    </footer> : <footer className="field-dock">
      <div className="field-orderbar">
        <button onClick={() => choose(current.units.filter(unit => unit.side === "blue" && unit.alive).map(unit => unit.id))}>Select all</button>
        <button aria-pressed={touchOrder} disabled={!picked.length} onClick={() => { setTouchOrder(!touchOrder); setPan(false); }}>Order</button>
        <button aria-pressed={queue} onClick={() => setQueue(!queue)}>Queue</button>
        <button disabled={!picked.some(unit => unit.routing)} onClick={() => issue({ type: "rally", ids: selected.current })}>Rally</button>
        <span className="field-inspector">{picked.length === 1 ? `${picked[0].alive} fit · ${Math.round(picked[0].morale)} morale · ${picked[0].ammo} ammo · ${picked[0].orders.length} orders${footing ? ` · ${footing}` : ""}`
          : picked.length > 1 ? `${picked.length} formations selected` : "Select formations to issue orders"}</span>
      </div>
      <div className="field-roster">{current.units.filter(unit => unit.side === "blue").map((unit, i) =>
        <button key={unit.id} disabled={!unit.alive} aria-pressed={selected.current.includes(unit.id)} onClick={event =>
          selected.current.includes(unit.id) && event.shiftKey ? choose(selected.current.filter(id => id !== unit.id)) : choose([unit.id], event.shiftKey)}>
          <b>{catalog[unit.kind].art}</b><span>{i + 1}. {catalog[unit.kind].name}</span><small>{unit.routing ? "Routing" : `${unit.alive} fit`}</small>
        </button>)}</div>
    </footer>}
  </main>;
}
