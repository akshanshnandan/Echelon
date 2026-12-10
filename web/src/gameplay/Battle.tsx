import { playMenu } from "../MenuAudio";
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointer } from "react";
import { catalog, defaultSpeed, mounted, speeds } from "./catalog";
import { EventCursor, FieldAudio } from "./audio";
import { active, battleLimitSeconds, centerOf, clamp, dimensions, distance, heading, holdSeconds, stepSeconds, type Action, type Event, type Point, version } from "./field";
import { groundAt, maps, patches } from "./terrain";
import { FieldBook, FieldChart } from "./PlayerManual";
import { BattleRegiment, CommandIcon, mayRally, RegimentInspection, observedRange, chargeStatus, regimentName } from "./BattleHud";
import { battleNotices, clock } from "./battle-hud";
import { useInterfaceMode } from "../interfaceMode";
import { InterfaceModeToggle } from "../InterfaceModeSetting";
import { inspectUnit, version3 } from "./rules-v3";
import { infantryFormation, version4, type Formation, type UnitV4 } from "./rules-v4";
import { explainAction } from "./order-feedback";
import { ControlsHelp } from "./ControlsHelp";
import { version5, type UnitV5 } from "./rules-v5";
import { generatedLabel } from "./battlefield-generator";
import { closest, mapView, paint, zoomCamera, type Camera, type Overlay } from "./map";
import { sample, type Recording } from "./recording";
import type { Session } from "./session";
import { installLeaveGuard, type LeaveGuard } from "./leaveGuard";
import { fieldMetric } from "./telemetry";
import { cinematicTarget, effectLimit, effectWindow, FallenField } from "./effects";
import { graphicsKey, graphicsModes, parseGraphicsMode, qualityOf, readGraphicsMode, webglAvailable } from "../battlefield3d/graphics";
import type { GraphicsMode } from "../battlefield3d/types";
import type { Battlefield3DView } from "../battlefield3d/view3d";

const lessons = [
  "A draft can leave slots empty. Select a blue formation on the map or roster.",
  "Right-click inside the blue deployment zone to move it. On touch, use Order.",
  "Select several formations with a drag box or Select all, then move them together inside the zone.",
  "Begin Battle, then pause with Space or the Pause button.",
  "While paused, right-click a red formation to order an engagement. Resume when ready.",
  "Select cavalry, press C or tap Charge, then choose an enemy. The burst spends energy and starts recovery. Woods and marsh prevent charges.",
  "Press R or tap Retreat, then choose a destination. Controlled withdrawal briefly leaves troops exposed. Energy recovers at rest.",
  "Watch the morale bar. Routed formations retreat. Select one and use Rally when enemies are clear.",
];
const dispatchLabel: Record<string, string> = {
  charge_prepare: "Preparing charge", charge_cancel: "Charge cancelled", charge_failed: "Charge conditions lost",
  charge_hit: "Cavalry impact", bayonet: "Bayonet launched", bayonet_hit: "Bayonet impact",
  entrench: "Preparing earthworks", earthwork_ready: "Earthworks ready", earthwork_abandoned: "Earthworks abandoned",
  formation_ready: "Formation ready", route: "Routed", wavering: "Morale wavering",
};

export function Battle({ session, recording, tutorial, audio, onResult, onExit, exitLabel }:
  { session?: Session; recording?: Recording; tutorial: boolean; audio: FieldAudio; onResult: () => void; onExit: () => void; exitLabel: string }) {
  const replay = !!recording;
  const stream = recording ?? session!.recording;
  const canvas = useRef<HTMLCanvasElement>(null);
  const camera = useRef<Camera>(typeof window !== "undefined" && window.innerWidth <= 620 && window.innerHeight > window.innerWidth
    ? { x: dimensions(stream.setup.size).width * .2, y: 0, zoom: 1.8 }
    : { x: 0, y: 0, zoom: 1 });
  const cursor = useRef(new EventCursor());
  const selected = useRef<number[]>([]);
  const groups = useRef(new Map<string, number[]>(Array.from({ length: Math.ceil(stream.setup.blue.length / 5) }, (_, index) =>
    [String(index + 1), stream.setup.blue.slice(index * 5, index * 5 + 5).map((_, slot) => index * 5 + slot)] as [string, number[]])));
  const [groupView, setGroupView] = useState<string>();
  const keys = useRef(new Set<string>());
  const drag = useRef<{ start: Point; end: Point; order: boolean; shift: boolean; client?: [Point, Point] } | null>(null);
  const hover = useRef<{ point: Point; queue: boolean } | undefined>(undefined);
  const replayAt = useRef(0);
  const running = useRef(false);
  const redraw = useRef(true);
  const pace = useRef(replay || stream.version === version5 ? 1 : defaultSpeed);
  const lesson = useRef(0);
  const [orderMode, setOrderMode] = useState<"move" | "attack" | "charge" | "bayonet" | "withdraw" | "advance" | "defend">();
  const [inspected, setInspected] = useState<number>();
  const pin = useRef<number | undefined>(undefined);
  function inspect(id?: number) { pin.current = id; setInspected(id); redraw.current = true; }
  const [hovered, setHovered] = useState<number>();
  const observation = useRef<number | undefined>(undefined);
  const [menu, setMenu] = useState(false);
  const manual = useRef<HTMLDialogElement>(null);
  const homeConfirm = useRef<HTMLDialogElement>(null);
  /** Where the leave confirmation goes: the main menu, or back to army selection (the menu's exit button). */
  const [exitTo, setExitTo] = useState<"home" | "army">("home");
  const confirmLeave = (target: "home" | "army") => { if (running.current) setRunning(false); setExitTo(target); homeConfirm.current?.showModal(); };
  const briefing = useRef<HTMLDialogElement>(null);
  const briefingTitle = useRef<HTMLHeadingElement>(null);
  const [skipBriefing, setSkipBriefing] = useState(() => localStorage.getItem("field-briefing-dismissed") === "true");
  const [guidance, setGuidance] = useState(() => localStorage.getItem("field-guidance-dismissed") !== "true");
  const [interfaceMode] = useInterfaceMode();
  const dismissGuidance = () => { localStorage.setItem("field-guidance-dismissed", "true"); setGuidance(false); };
  function observe(id?: number) {
    if (observation.current === id) return;
    observation.current = id;
    setHovered(id);
    redraw.current = true;
  }
  const [pan, setPan] = useState(false);
  const panStart = useRef<Point | undefined>(undefined);
  // Graphics: the 2D tactical canvas (default) or the 3D battlefield, which is loaded lazily and
  // renders the same authoritative frames, events and overlay. Selection and orders are unchanged.
  const [graphics, setGraphics] = useState<GraphicsMode>(() => readGraphicsMode(location.search, localStorage, webglAvailable));
  const view3d = useRef<Battlefield3DView | null>(null);
  // While the 3D module loads, the canvas must not receive a 2D context (it could not become WebGL).
  const want3d = useRef(false);
  want3d.current = graphics !== "2d";
  const orbit = useRef(false);
  const [queue, setQueue] = useState(false);
  const [eventLog, setEventLog] = useState(false);
  const [mapOpen, setMapOpen] = useState(true);
  const [sound, setSound] = useState({ volume: audio.volume, muted: audio.muted, music: audio.music });
  const [mixer, setMixer] = useState(false);
  const [presentation, setPresentation] = useState(() => ({
    cinematic: false, clean: false,
    reduced: (localStorage.getItem("field-reduced-effects") ?? String(matchMedia("(prefers-reduced-motion: reduce)").matches)) === "true",
  }));
  const presentationRef = useRef(presentation);
  function present(next: Partial<typeof presentation>) {
    const updated = { ...presentationRef.current, ...next };
    presentationRef.current = updated;
    setPresentation(updated);
    redraw.current = true;
    if (next.reduced !== undefined) localStorage.setItem("field-reduced-effects", String(next.reduced));
  }
  const [message, setMessage] = useState("");
  const [, refresh] = useState(0);
  const rerender = () => { redraw.current = true; refresh(n => n + 1); };
  const size = stream.setup.size;
  const map = stream.version === version ? undefined : stream.setup.map ?? "crossroads";
  const generated = stream.version === version5 ? stream.setup.generated : undefined;
  const experimental = stream.version === version4 || stream.version === version5;
  const approachEnabled = stream.version === version5;
  const tactical = !replay && (stream.version === version3 || experimental);
  const targetMode = useRef(false);
  targetMode.current = orderMode === "attack" || orderMode === "charge" || orderMode === "bayonet" || orderMode === "withdraw";
  const { events, frames } = stream;
  const end = frames.length - 1;
  const current = session?.field.frame ?? frames[Math.floor(replayAt.current)];
  const phase = current.phase;
  const battleMode = stream.version === version5 ? stream.setup.mode ?? "classic" : "classic";
  const goal = holdSeconds(size) * (battleMode === "multiple" ? 2 : 1);
  const center = centerOf(size);
  const armedInCenter = current.units.filter(unit => active(unit) && distance(unit, center) < 10);
  const contested = armedInCenter.some(unit => unit.side === "blue") && armedInCenter.some(unit => unit.side === "red");
  const objective = battleMode === "elimination" ? "Break the enemy army" :
    current.objective === "blue" ? "You hold it" : current.objective === "red" ? "Opponent holds it"
    : contested ? "Contested" : "Unclaimed";
  const canOrder = current.units.some(unit => active(unit) && selected.current.includes(unit.id));
  useLayoutEffect(() => {
    if (replay || localStorage.getItem("field-briefing-dismissed") === "true") return;
    briefing.current?.showModal();
    briefingTitle.current?.focus({ preventScroll: true });
  }, [replay]);
  const picked = current.units.filter(unit => unit.alive && selected.current.includes(unit.id));
  const selectedUnits = current.units.filter(unit => selected.current.includes(unit.id));
  const canEntrench = approachEnabled && selectedUnits.length > 0 && selectedUnits.length <= (current.defenseBudget?.blue ?? 0) &&
    selectedUnits.every(unit => active(unit) && !mounted(unit.kind) && unit.kind !== "archer" &&
      !(unit as UnitV5).entrenched && !(unit as UnitV5).entrenchUntil && !(unit as UnitV5).pendingFormation);
  const ground = map ? patches(size, map, generated) : [];
  const retreatReason = phase !== "battle" ? "Begin the battle first." :
    !selectedUnits.length ? "Select a friendly formation." :
    selectedUnits.some(unit => !active(unit)) ? "Select formations that are still fit and not routing." : "";
  const chargeReason = retreatReason || (tactical ? selectedUnits.map(unit => {
    const status = chargeStatus(unit, current.tick, inspectUnit(unit, stream.version, current.tick), groundAt(ground, unit));
    return status === "Charge ready" || (approachEnabled && status === "Charge blocked by woods or marsh") ? ""
      : status === "Charging" ? "Cavalry is already charging." : status || "Select only cavalry to charge.";
  }).find(Boolean) ?? "" : "");
  const bayonetReason = retreatReason || (experimental ? selectedUnits.map(unit => {
    const soldier = unit as UnitV4;
    return !infantryFormation(unit) ? "Select line or elite infantry." : soldier.pendingFormation ? "Finish changing formation first."
      : soldier.formation === "square" ? "Leave square before charging." : soldier.energy < 45 ? "Bayonet requires 45 energy."
      : current.tick < soldier.bayonetReady ? "Bayonet is recovering." : "";
  }).find(Boolean) ?? "" : "");
  function selectOrder(mode: NonNullable<typeof orderMode>) {
    const reason = mode === "charge" ? chargeReason : mode === "bayonet" ? bayonetReason : mode === "withdraw" ? retreatReason : "";
    const open = orderMode !== mode;
    setOrderMode(open && !reason ? mode : undefined);
    redraw.current = true;
    setPan(false);
    setMessage(open ? reason ||
      (mode === "advance" ? "Choose where the selected group should advance while keeping its spacing." :
        mode === "defend" ? "Choose a position for the group to defend." :
        mode === "attack" ? "Choose an enemy formation to attack." :
        mode === "bayonet" ? approachEnabled ? "Choose a marked enemy. Distant targets receive an approach order; the bayonet charge starts in range." :
        "Choose an enemy within 10 field units." : mode === "charge" ?
        "Choose a marked enemy. Cavalry approaches first when distant." : mode === "withdraw" ? "Choose a withdrawal destination." : "") : "");
  }
  const examined = current.units.find(unit => unit.id === (inspected ?? picked[0]?.id));
  const rollOver = current.units.find(unit => unit.id === hovered);
  const frameViewport = canvas.current ? { width: canvas.current.clientWidth, height: canvas.current.clientHeight } : undefined;
  function navigate(point: Point) {
    present({ cinematic: false });
    const center = centerOf(size);
    camera.current.x = clamp(center.x - point.x, -center.x, center.x);
    camera.current.y = clamp(center.y - point.y, -center.y, center.y);
    rerender();
  }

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

  function openBriefing() {
    if (running.current) setRunning(false);
    setMenu(false);
    briefing.current?.showModal();
    briefingTitle.current?.focus({ preventScroll: true });
  }

  function closeBriefing() {
    if (replay) return;
    if (skipBriefing) localStorage.setItem("field-briefing-dismissed", "true");
    else localStorage.removeItem("field-briefing-dismissed");
  }

  function toggle() {
    if (briefing.current?.open) return;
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

  function clearTargeting() {
    setOrderMode(undefined);
    hover.current = undefined;
    if (canvas.current) delete canvas.current.dataset.command;
    redraw.current = true;
  }

  function choose(ids: number[], additive = false) {
    inspect();
    clearTargeting();
    selected.current = additive ? [...new Set([...selected.current, ...ids])] : ids;
    setGroupView(undefined);
    setMessage("");
    if (ids.length && lesson.current === 0) lesson.current++;
    rerender();
  }

  function issue(action: Action) {
    if (!session || briefing.current?.open) return false;
    audio.enable();
    // [B] v5 sessions: send only the regiments that can obey and say why the others did not (order-feedback.ts).
    const explained = stream.version === version5 ? explainAction(action, { frame: session.field.frame, side: "blue", size, ground },
      id => { const unit = session.field.frame.units.find(each => each.id === id); return unit ? regimentName(unit, stream.version) : "Regiment"; })
      : { action, message: "" };
    if (!explained.action) { setMessage(explained.message); rerender(); return false; }
    const accepted = session.issue(explained.action);
    setMessage(accepted ? [explained.message, action.type === "bayonet" || action.type === "charge" ?
      (approachEnabled && selected.current.some(id => (session.field.frame.units.find(unit => unit.id === id) as UnitV5 | undefined)?.chargeApproach)
        ? "Approaching target. Charge begins automatically when in range and ready."
        : "Charge launched.") : ""].filter(Boolean).join(" ") : action.type === "rally" ? "Rally requires a routed formation clear of nearby enemies."
      : action.type === "deploy" ? "Place the formation inside the blue zone, clear of other units."
      : action.type === "bayonet" ? "Bayonet needs line or elite infantry, 45 energy, a ready cooldown, and an active enemy. Finish any formation change first."
      : action.type === "charge" ? "Cavalry needs 35 energy, a ready cooldown, and an active enemy. Woods and marsh delay the charge."
      : action.type === "formation" ? "The selected infantry must finish its current formation change first."
      : action.type === "entrench" ? "Earthworks need stationary infantry or guns, an unused preparation slot, and no active formation change."
      : picked.length ? "That order is unavailable here." : "Select a blue formation first.");
    if (accepted && action.type === "begin") {
      lesson.current = Math.max(3, lesson.current);
      fieldMetric("battle_started", stream.setup, { speed: pace.current });
      setRunning(true);
      canvas.current?.focus();
    }
    if (accepted && !running.current) {
      for (const event of cursor.current.take(events, session.field.frame.tick)) {
        if (["order", "rally", "charge", "withdraw"].includes(event.type)) playEvent(event);
      }
    }
    rerender();
    return accepted;
  }

  function send(point: Point, endPoint: Point, shift: boolean, mode?: typeof orderMode) {
    if (!session) return;
    const deploying = session.field.frame.phase === "deploy";
    const target = deploying ? undefined : closest(session.field.frame.units.filter(unit => unit.side === "red" && active(unit)), point, 2.4);
    const ids = selected.current;
    if (mode === "charge" || mode === "bayonet" || mode === "withdraw") {
      const reason = mode === "charge" ? chargeReason : mode === "bayonet" ? bayonetReason : retreatReason;
      if (reason) { setMessage(reason); return; }
      const { width, height } = dimensions(size);
      if ((mode === "charge" || mode === "bayonet") && !target) { setMessage("Choose an enemy formation that is still fighting."); return; }
      if (!approachEnabled && mode === "bayonet" && selected.current.some(id => distance(session.field.frame.units.find(unit => unit.id === id)!, target!) > 10)) {
        setMessage("That enemy is beyond bayonet range (10 field units). Move closer first."); return;
      }
      if (mode === "withdraw" && (point.x < 2 || point.x > width - 2 || point.y < 2 || point.y > height - 2)) {
        setMessage("Choose a destination inside the battlefield.");
        return;
      }
      if (issue(mode === "charge" ? { type: "charge", ids, target: target!.id }
        : mode === "bayonet" ? { type: "bayonet", ids, target: target!.id } : { type: "withdraw", ids, point })) {
        clearTargeting();
        if ((mode === "charge" && lesson.current === 5) || (mode === "withdraw" && lesson.current === 6)) lesson.current++;
      }
      return;
    }
    if (mode === "attack" && !target) { setMessage("Choose an enemy formation to attack."); return; }
    setOrderMode(undefined);
    const facing = distance(point, endPoint) > 1.7 ? heading(point, endPoint) : undefined;
    const accepted = issue(!deploying && (mode === "advance" || mode === "defend") ?
      { type: mode, ids: selected.current, point } :
      { type: deploying ? "deploy" : "order", ids: selected.current, point, facing, target: target?.id, queue: shift });
    if (accepted && deploying && (lesson.current === 1 || (lesson.current === 2 && selected.current.length > 1))) lesson.current++;
    if (accepted && target && lesson.current === 4) lesson.current++;
  }

  useEffect(() => {
    if (replay) cursor.current.seek(events, 0);
    let request = 0, last = performance.now(), lastHud = last, paintedTick = -1, shot = -1, marched = -1;
    const fallen = new FallenField();
    let destination: Camera | undefined;
    const observer = new ResizeObserver(() => { redraw.current = true; refresh(n => n + 1); });
    if (canvas.current) observer.observe(canvas.current);
    const animate = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.1);
      last = now;
      const cam = camera.current;
      const v3 = view3d.current;
      const motion = 32 * dt / cam.zoom;
      const x = Number(keys.current.has("a")) - Number(keys.current.has("d"));
      const y = Number(keys.current.has("w")) - Number(keys.current.has("s"));
      if (v3) {
        if (x || y) v3.keyPan(x, y, dt);
        const turn = Number(keys.current.has("e")) - Number(keys.current.has("q"));
        const tilt = Number(keys.current.has("x")) - Number(keys.current.has("z"));
        if (turn) v3.rotate(turn * 1.6 * dt);
        if (tilt) v3.tilt(tilt * 0.9 * dt);
      } else if (x || y) {
        cam.x = clamp(cam.x + x * motion, -100, 100);
        cam.y = clamp(cam.y + y * motion, -85, 85);
        redraw.current = true;
      }
      if (running.current) {
        if (session) session.update(dt, pace.current);
        else replayAt.current = Math.min(frames.length - 1, replayAt.current + dt * pace.current / stepSeconds);
      }
      const tick = session?.tick ?? replayAt.current;
      const mode = presentationRef.current;
      if (mode.cinematic && destination) {
        const ease = 1 - Math.exp(-dt * (mode.reduced ? 1.2 : 2.05));
        if (Math.abs(cam.x - destination.x) + Math.abs(cam.y - destination.y) + Math.abs(cam.zoom - destination.zoom) > .004) {
          cam.x += (destination.x - cam.x) * ease;
          cam.y += (destination.y - cam.y) * ease;
          cam.zoom += (destination.zoom - cam.zoom) * ease;
          redraw.current = true;
        }
      } else if (!mode.cinematic) { shot = -1; destination = undefined; }
      if (canvas.current && (v3 || redraw.current || tick !== paintedTick)) {
        const view = session?.view ?? sample(frames, tick);
        const focus = view.units.find(unit => unit.alive && unit.id === (observation.current ?? pin.current ?? selected.current[0]));
        const range = focus && { id: focus.id, ...observedRange(focus, size, map, inspectUnit(focus, stream.version, view.tick)) };
        const overlay: Overlay = { range, selected: mode.clean ? [] : selected.current, liveOrders: session?.field.frame.units,
          clean: mode.clean, reduced: mode.reduced,
          fallen: fallen.update(events, frames, tick).slice(0, mode.reduced ? 48 : undefined) };
        if (!mode.clean && (orderMode === "bayonet" || orderMode === "charge") && selected.current.length) {
          const allies = view.units.filter(unit => selected.current.includes(unit.id));
          overlay.chargeTargets = view.units.filter(unit => unit.side === "red" && active(unit))
            .filter(unit => approachEnabled || allies.every(ally => distance(ally, unit) <= (orderMode === "bayonet" ? 10 : 9)))
            .map(unit => ({ id: unit.id, ready: allies.every(ally => distance(ally, unit) <=
              (orderMode === "bayonet" ? 10 : 9)) }));
        }
        const gesture = drag.current;
        if (!mode.clean && session && !targetMode.current && (gesture?.order || hover.current) && selected.current.length) {
          const point = gesture?.order ? gesture.start : hover.current!.point;
          const facing = gesture?.order && distance(gesture.start, gesture.end) > 1.7 ? heading(gesture.start, gesture.end) : undefined;
          overlay.slots = session.field.slots(selected.current, point, facing, gesture?.shift ?? hover.current?.queue)?.map(slot => slot.point);
          if (!overlay.slots) overlay.blocked = point;
          if (facing !== undefined && gesture) overlay.aim = [gesture.start, gesture.end];
        }
        if (!mode.clean && gesture && !gesture.order && distance(gesture.start, gesture.end) > 1.4 && !v3) overlay.box = [gesture.start, gesture.end];
        let start = 0, high = events.length;
        while (start < high) {
          const mid = (start + high) >>> 1;
          if (events[mid].tick <= tick) start = mid + 1;
          else high = mid;
        }
        let first = start;
        while (first > Math.max(0, start - effectLimit) && events[first - 1].tick >= tick - effectWindow) first--;
        const recent = events.slice(first, start);
        if (mode.cinematic && (shot !== Math.floor(tick / 30) || tick < paintedTick)) {
          shot = Math.floor(tick / 30);
          destination = cinematicTarget(size, view, recent);
        }
        // Benchmarks set window.__echelonPaintTimes to an array to collect paint durations.
        const paintTimes = (window as { __echelonPaintTimes?: number[] }).__echelonPaintTimes;
        const paintStart = paintTimes ? performance.now() : 0;
        if (v3) {
          const box = !mode.clean && gesture?.client && !gesture.order && distance(gesture.client[0], gesture.client[1]) > 6 ? gesture.client : undefined;
          v3.render(view, tick, recent, { ...overlay, screenBox: box && [v3.toLocal(box[0].x, box[0].y), v3.toLocal(box[1].x, box[1].y)],
            hovered: observation.current }, cam);
        } else if (!want3d.current) paint(canvas.current, size, cam, view, tick, recent, overlay, map, generated);
        if (paintTimes) paintTimes.push(performance.now() - paintStart);
        const beat = Math.floor(tick / 14);
        if (running.current && beat !== marched) {
          const marcher = view.units.find(unit => unit.alive && !unit.routing && tick - unit.lastMove < 1.6);
          if (marcher && beat > marched) audio.play("march", ((marcher.x + cam.x) / dimensions(size).width - .5) * 2, beat);
          marched = beat;
        } else if (!running.current) marched = beat;
        paintedTick = tick;
        redraw.current = false;
      }
      if (running.current) {
        if (session?.field.frame.phase === "result" || (replay && tick >= frames.length - 1)) {
          setRunning(false);
          if (!replay) {
            onResult();
            return;
          }
          for (const event of cursor.current.take(events, tick)) if (event.type === "result") playEvent(event);
        } else for (const event of cursor.current.take(events, tick)) playEvent(event);
      }
      if ((running.current || x || y || panStart.current || mode.cinematic) && now - lastHud >= 110) { lastHud = now; refresh(n => n + 1); }
      request = requestAnimationFrame(animate);
    };
    request = requestAnimationFrame(animate);
    return () => { cancelAnimationFrame(request); observer.disconnect(); audio.running(false); };
    // The mounted battle owns one simulation and animation loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session, recording]);

  useEffect(() => {
    const quality = qualityOf(graphics);
    const element = canvas.current;
    redraw.current = true;
    // The canvas is re-created when the graphics setting changes; keep repainting it on resize.
    const observer = new ResizeObserver(() => { redraw.current = true; });
    if (element) observer.observe(element);
    if (!quality || !element) return () => observer.disconnect();
    let disposed = false, created: Battlefield3DView | undefined;
    const fail = (error: unknown) => {
      console.warn("3D battlefield unavailable; using the 2D map.", error);
      if (!disposed) { setGraphics("2d"); setMessage("3D graphics could not start on this device. Showing the 2D map."); }
    };
    import("../battlefield3d").then(({ createBattlefield3D }) => {
      if (disposed) return;
      try {
        created = createBattlefield3D(element, { quality, multiple: battleMode === "multiple", setup: { size, map, generated,
          blue: stream.setup.blue, red: stream.setup.red, blueFaction: stream.setup.blueFaction, redFaction: stream.setup.redFaction } });
        view3d.current = created;
        // Automation (benchmarks, captures) requests a renderer in the URL and may inspect the view.
        if (new URLSearchParams(location.search).has("renderer")) (window as { __echelon3d?: Battlefield3DView }).__echelon3d = created;
      } catch (error) { fail(error); }
    }, fail);
    return () => {
      disposed = true; observer.disconnect(); view3d.current = null; redraw.current = true;
      const automation = window as { __echelon3d?: Battlefield3DView };
      if (created && automation.__echelon3d === created) delete automation.__echelon3d;
      created?.dispose();
    };
    // The 3D view is rebuilt only when the graphics setting changes; the battle setup is fixed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [graphics]);
  function chooseGraphics(value: string) {
    const mode = parseGraphicsMode(value) ?? "2d";
    localStorage.setItem(graphicsKey, mode);
    setGraphics(mode !== "2d" && !webglAvailable() ? "2d" : mode);
  }

  const leaveGuard = useRef<LeaveGuard | null>(null);
  useEffect(() => {
    if (replay || !session) return;
    const guard = installLeaveGuard(window, () => session.field.frame.phase !== "result");
    leaveGuard.current = guard;
    return () => { guard.dispose(); leaveGuard.current = null; };
  }, [session, replay]);

  useEffect(() => {
    function down(event: KeyboardEvent) {
      const target = event.target instanceof HTMLElement ? event.target : undefined;
      if (manual.current?.open || briefing.current?.open) return;
      if (event.key === "Escape") {
        if (event.repeat) return;
        if (presentationRef.current.clean) present({ clean: false });
        drag.current = null;
        panStart.current = undefined;
        setPan(false);
        clearTargeting();
        setMessage("");
        if (!orderMode && !pan) choose([]);
        return;
      }
      if (target?.closest("input,select,textarea,[contenteditable=true]")) return;
      const key = event.key.toLowerCase();
      if ("wasdqezx".includes(key) && key.length === 1) keys.current.add(key);
      if (event.repeat) return;
      if (event.code === "Space" && !target?.matches("button,a")) { event.preventDefault(); toggle(); }
      if (!replay && key === "o" && !event.ctrlKey && !event.metaKey && selected.current.length) {
        event.preventDefault(); selectOrder("move");
      }
      if (view3d.current && key === "f" && !event.ctrlKey && !event.metaKey && selected.current.length) view3d.current.followUnit(selected.current[0]);
      if (tactical && !event.ctrlKey && !event.metaKey && !event.altKey && (key === "c" || key === "r" || (experimental && key === "b"))) {
        event.preventDefault(); selectOrder(key === "c" ? "charge" : key === "b" ? "bayonet" : "withdraw");
      }
      const group = /^(Digit|Numpad)([1-9])$/.exec(event.code)?.[2];
      if (!replay && group) {
        if (event.ctrlKey || event.shiftKey) { event.preventDefault(); groups.current.set(group, [...selected.current]); rerender(); }
        else { choose(groups.current.get(group) ?? []); setGroupView(group); }
      }
    }
    const up = (event: KeyboardEvent) => keys.current.delete(event.key.toLowerCase());
    const blur = () => keys.current.clear();
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => { window.removeEventListener("keydown", down); window.removeEventListener("keyup", up); window.removeEventListener("blur", blur); };
  });

  // In 3D a screen point under a figure snaps to its regiment (the ground behind it is farther away).
  const pointAt = (event: Pick<ReactPointer<HTMLCanvasElement>, "currentTarget" | "clientX" | "clientY">, snap: "any" | "enemy" | "none" = "any") =>
    view3d.current ? view3d.current.point(event.clientX, event.clientY, snap === "none" ? undefined
      : (session?.view ?? current).units.filter(unit => snap === "any" || unit.side === "red"))
      : mapView(event.currentTarget, size, camera.current).point(event.clientX, event.clientY);
  const onDown = (event: ReactPointer<HTMLCanvasElement>) => {
    if (event.button !== 0 && event.button !== 1 && event.button !== 2) return;
    if (view3d.current?.gestureActive()) { drag.current = null; return; }
    if (pan || event.button === 1) {
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      panStart.current = { x: event.clientX, y: event.clientY };
      orbit.current = !!view3d.current && (event.shiftKey || event.ctrlKey || event.altKey);
      return;
    }
    if (replay && event.button !== 0) return;
    event.currentTarget.focus();
    event.currentTarget.setPointerCapture(event.pointerId);
    const order = event.button === 2 || !!orderMode;
    const point = pointAt(event, order ? "enemy" : "any");
    const client = { x: event.clientX, y: event.clientY };
    drag.current = { start: point, end: point, order, shift: event.shiftKey || queue, client: [client, client] };
    redraw.current = true;
  };
  const onUp = (event: ReactPointer<HTMLCanvasElement>) => {
    panStart.current = undefined;
    const gesture = drag.current;
    drag.current = null;
    if (!gesture) return;
    const point = pointAt(event, gesture.order ? "enemy" : "none");
    const units = (session?.view ?? current).units;
    const { start } = gesture;
    const v3 = view3d.current;
    const release = { x: event.clientX, y: event.clientY };
    // In 3D a click is judged in screen pixels: a field-unit threshold would depend on the zoom.
    const click = v3 && gesture.client ? distance(gesture.client[0], release) <= 6 : distance(point, start) <= 1.4;
    const unit = click ? closest(units.filter(unit => unit.alive), v3 ? pointAt(event) : point, event.pointerType === "touch" ? 3.1 : 2.3) : undefined;
    const selectFriendly = (orderMode === "charge" || orderMode === "bayonet") && event.button === 0 && unit?.side === "blue";
    if (gesture.order && session && !selectFriendly) {
      send(gesture.start, point, gesture.shift, event.button === 2 && orderMode === "attack" ? undefined : orderMode);
      hover.current = undefined; return;
    }
    if (click) {
      if (unit?.side === "red" || replay) { choose([]); inspect(unit?.id); return; }
      if (unit && event.shiftKey && selected.current.includes(unit.id)) choose(selected.current.filter(id => id !== unit.id));
      else choose(unit ? [unit.id] : [], event.shiftKey);
    } else if (v3 && gesture.client) choose(v3.unitsInScreenBox(gesture.client[0], release, units.filter(unit => unit.side === "blue" && unit.alive))
      .map(unit => unit.id), event.shiftKey);
    else choose(units.filter(unit => unit.side === "blue" && unit.alive && unit.x >= Math.min(point.x, start.x) && unit.x <= Math.max(point.x, start.x) &&
      unit.y >= Math.min(point.y, start.y) && unit.y <= Math.max(point.y, start.y)).map(unit => unit.id), event.shiftKey);
  };

  function zoom(multiplier: number, anchor?: Point) {
    if (presentationRef.current.cinematic) present({ cinematic: false });
    if (view3d.current) { view3d.current.zoomAt(multiplier); rerender(); return; }
    const center = centerOf(size), cam = camera.current;
    camera.current = zoomCamera(cam, multiplier, anchor ?? { x: center.x - cam.x, y: center.y - cam.y }, center);
    rerender();
  }

  const simple = interfaceMode === "simple";
  const divisions = [...groups.current.entries()].filter(([, ids]) => ids.length);
  const paper = "parchment-button parchment-button-small";
  const attackButton = <button className={paper} title={phase === "deploy" ? "Begin the battle before attacking." : canOrder ? "Choose an enemy to attack" : "Select a friendly formation that can still fight."} aria-pressed={orderMode === "attack"}
    disabled={phase !== "battle" || !canOrder} onClick={() => selectOrder("attack")}><CommandIcon command="attack" />Attack</button>;
  const holdButton = approachEnabled && <button className={paper} title="Stop at this position and recover when safe" disabled={phase !== "battle" || !canOrder}
    onClick={() => { issue({ type: "hold", ids: selected.current }); clearTargeting(); }}>Hold</button>;
  const chargeButton = tactical && selectedUnits.some(unit => mounted(unit.kind)) && <button className={paper} title={chargeReason || "Choose an enemy to charge (C)"} aria-pressed={orderMode === "charge"} aria-keyshortcuts="C" disabled={!!chargeReason}
    onClick={() => selectOrder("charge")}><CommandIcon command="charge" />Charge</button>;
  const bayonetButton = tactical && experimental && selectedUnits.some(unit => infantryFormation(unit)) && <button className={paper} title={bayonetReason || "Choose an enemy for a bayonet charge (B)"}
    aria-pressed={orderMode === "bayonet"} aria-keyshortcuts="B" disabled={!!bayonetReason}
    onClick={() => selectOrder("bayonet")}>Bayonet</button>;
  const retreatButton = tactical && <button className={paper} title={retreatReason || "Choose a withdrawal destination (R)"} aria-pressed={orderMode === "withdraw"} aria-keyshortcuts="R" disabled={!!retreatReason}
    onClick={() => selectOrder("withdraw")}><CommandIcon command="withdraw" />Retreat</button>;
  const tacticButtons = approachEnabled && <>
    <button className={paper} title="Advance together at the pace of the slowest selected formation" aria-pressed={orderMode === "advance"}
      disabled={phase !== "battle" || !canOrder} onClick={() => selectOrder("advance")}>Advance</button>
    <button className={paper} title="Move together and defend the chosen position" aria-pressed={orderMode === "defend"}
      disabled={phase !== "battle" || !canOrder} onClick={() => selectOrder("defend")}>Defend</button>
    {selectedUnits.some(unit => !mounted(unit.kind) && unit.kind !== "archer") &&
      <button className={paper} title={`Prepare earthworks in 4 seconds. ${current.defenseBudget?.blue ?? 0} placement slots remain. Moving abandons protection.`}
        disabled={phase !== "battle" || !canEntrench} onClick={() => issue({ type: "entrench", ids: selected.current })}>
        Earthworks {current.defenseBudget?.blue ?? 0}</button>}
    {selectedUnits.length > 0 && selectedUnits.every(unit => unit.kind === "archer" && active(unit)) &&
      <button className={paper} title="Maintain distance from nearby enemies" disabled={phase !== "battle"}
        onClick={() => { issue({ type: "skirmish", ids: selected.current }); clearTargeting(); }}>Skirmish</button>}
  </>;
  const formationButtons = experimental && selectedUnits.some(unit => infantryFormation(unit)) &&
    (["line", "column", "square"] as Formation[]).map(formation => <button key={formation} className={paper}
      title={`Change selected infantry to ${formation} formation`}
      disabled={phase !== "battle" || !selectedUnits.length || selectedUnits.some(unit => !active(unit) || !infantryFormation(unit) ||
        !!(unit as UnitV4).pendingFormation || (unit as UnitV4).formation === formation)}
      onClick={() => issue({ type: "formation", ids: selected.current, formation })}>{formation[0].toUpperCase() + formation.slice(1)}</button>);
  const utilityButtons = <>
    <button className={paper} title="Queue the next order (Shift)" aria-pressed={queue} onClick={() => setQueue(!queue)}>Queue</button>
    <button className={paper} title={picked.some(unit => unit.orders.length) ? "Cancel queued orders" : "Select a formation with a pending order."} disabled={phase !== "battle" || !picked.some(unit => unit.orders.length > 0)}
      onClick={() => issue({ type: "cancel", ids: selected.current })}><CommandIcon command="stop" />Stop</button>
    <button className={paper} title="Select a routed formation clear of enemies. Each formation can rally once." disabled={!picked.some(unit => mayRally(unit, current))}
      onClick={() => issue({ type: "rally", ids: selected.current })}><CommandIcon command="rally" />Rally</button>
  </>;

  return <main className="field-battle" data-clean={presentation.clean || undefined}>
    <header className="field-hud">
      <div className="field-hud-left">
      <button className="field-home-brand" onClick={() => confirmLeave("home")} aria-label="Echelon home">Echelon</button>
      <button className={`field-menu-button ${paper} parchment-button-secondary`} onClick={() => { if (running.current) setRunning(false); setMenu(!menu); }} aria-expanded={menu}>Menu</button>
      </div>
      <div className="field-hud-centre">
      <div className="field-title">
        <strong>{generated ? generatedLabel(generated) : maps[map ?? "crossroads"]}</strong>
        <small><span>{replay ? "Replay" : phase === "deploy" ? "Deployment" : running.current ? "Battle" : "Paused"}</span> · <span className="field-clock">{clock(current.tick)}</span></small>
      </div>
      <div className="field-control" aria-label={battleMode === "elimination" ? "Army strength" : "Objective control"}
        title={battleMode === "elimination" ? "Break the opposing army or have more fit troops at the time limit." :
          `Only uncontested time inside ${battleMode === "multiple" ? "the three strategic points" : "the central circle"} counts. Hold for ${goal} seconds in total to win.`}>
        <small>{battleMode === "elimination" ? "Victory" : battleMode === "multiple" ? "Three points" : "Objective"}: <b>{objective}</b></small>
        {battleMode === "elimination" ? <small>You {current.units.filter(unit => unit.side === "blue" && active(unit)).reduce((sum, unit) => sum + unit.alive, 0)} fit ·
          Opponent {current.units.filter(unit => unit.side === "red" && active(unit)).reduce((sum, unit) => sum + unit.alive, 0)} fit</small> :
        <div className="field-control-race">{(["blue", "red"] as const).map(side => <div key={side} className={`field-control-side ${side}`}>
          <span>{side === "blue" ? "You" : "Opponent"} {Math.floor(current.control[side] * stepSeconds)}/{goal}s</span>
          <progress aria-label={`${side} objective control`} max={goal / stepSeconds} value={current.control[side]} />
        </div>)}</div>}
      </div>
      </div>
      <div className="field-hud-right">
      <button className="field-help brass-icon-button" aria-label="Help" title="Battle briefing and controls" onClick={openBriefing}><span aria-hidden="true">?</span></button>
      {!replay && phase === "deploy" ? <button className={`field-primary ${paper} parchment-button-primary`} title="Lock in your deployment and start the battle clock" onClick={() => { playMenu("deploy"); issue({ type: "begin" }); }}>Begin Battle</button>
        : <button className={`field-primary ${paper} parchment-button-primary`} onClick={toggle}>{running.current ? "Pause" : "Play"}</button>}
      <select aria-label="Battle speed" value={pace.current} onChange={event => {
        pace.current = +event.target.value;
        if (!replay) fieldMetric("field_speed_selected", stream.setup, { speed: pace.current });
        rerender();
      }}>
        {speeds.map(speed => <option key={speed} value={speed}>{speed}×</option>)}
      </select>
      <details className="field-camera" aria-label="View options">
        <summary className={`${paper} parchment-button-secondary`}>View</summary><nav aria-label="Camera">
        <button className={paper} aria-pressed={pan} onClick={() => { setPan(!pan); setOrderMode(undefined); setMessage(""); }}>Pan</button>
        <button className="brass-icon-button" aria-label="Zoom in" onClick={() => zoom(1.25)}>+</button>
        <button className="brass-icon-button" aria-label="Zoom out" onClick={() => zoom(1 / 1.25)}>−</button>
        <button className={paper} onClick={() => { present({ cinematic: false }); camera.current = { x: 0, y: 0, zoom: 1 }; view3d.current?.preset("fit"); rerender(); }}>Fit</button>
        <button className={paper} aria-pressed={presentation.cinematic} onClick={() => present({ cinematic: !presentation.cinematic })}>Cinematic</button>
        <button className={paper} aria-pressed={presentation.reduced} onClick={() => present({ reduced: !presentation.reduced })}>Reduced effects</button>
        <button className={paper} onClick={() => present({ clean: true })}>Hide HUD</button>
        <label className="field-graphics">Graphics <select aria-label="Graphics" value={graphics} onChange={event => chooseGraphics(event.target.value)}>
          {graphicsModes.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
        {graphics !== "2d" && <>
          <button className={paper} title="Look straight down at the battlefield" onClick={() => { present({ cinematic: false }); view3d.current?.preset("overhead"); }}>Overhead</button>
          <button className={paper} title="Angled command view" onClick={() => { present({ cinematic: false }); view3d.current?.preset("angled"); }}>Angled</button>
          <button className={paper} title="Near-ground view" onClick={() => { present({ cinematic: false }); view3d.current?.preset("ground"); }}>Ground</button>
          <button className={paper} title="Follow the selected regiment (F)" disabled={!selected.current.length}
            onClick={() => { present({ cinematic: false }); view3d.current?.followUnit(selected.current[0]); }}>Follow</button>
          <button className="brass-icon-button" aria-label="Rotate left (Q)" onClick={() => view3d.current?.rotate(-Math.PI / 8)}>⟲</button>
          <button className="brass-icon-button" aria-label="Rotate right (E)" onClick={() => view3d.current?.rotate(Math.PI / 8)}>⟳</button>
          <button className={paper} title="Default angle and framing" onClick={() => { present({ cinematic: false }); view3d.current?.preset("reset"); }}>Reset view</button>
        </>}
        </nav>
      </details>
      </div>
    </header>
    <section className="field-stage">
      <dialog ref={homeConfirm} className="war-dialog field-exit-dialog" aria-labelledby="field-exit-title">
        <h2 id="field-exit-title">Leave the battlefield?</h2>
        <p>Your current battle will end when you return to {exitTo === "army" ? "army selection" : "the main menu"}.</p>
        <div className="field-exit-actions"><button className="parchment-button parchment-button-secondary" onClick={() => homeConfirm.current?.close()}>Stay in battle</button>
          {exitTo === "army"
            ? <button className="parchment-button parchment-button-primary" onClick={() => { homeConfirm.current?.close(); onExit(); }}>{exitLabel}</button>
            : <a className="parchment-button parchment-button-primary" href="./" onClick={() => leaveGuard.current?.allow()}>Return to Echelon</a>}</div>
      </dialog>
      {menu && <aside className="field-menu-panel" aria-label="Battle menu">
        <button className={paper} onClick={() => session && !replay && session.field.frame.phase !== "result" ? confirmLeave("army") : onExit()}>{exitLabel}</button>
        <button className={paper} onClick={() => confirmLeave("home")}>Main Menu</button>
        <button className={paper} onClick={() => manual.current?.showModal()}>Field Manual</button>
      {/* The label already states the action; a pressed state on top of a changing label is ambiguous. */}
      <button className={paper} onClick={() => audioSettings(sound.volume, !sound.muted)}>{sound.muted ? "Unmute" : "Mute"}</button>
      <button className={paper} aria-pressed={sound.music} onClick={() => { audio.enable(); audio.setMusic(!sound.music); setSound({ ...sound, music: audio.music }); }}>Music</button>
      <button className={paper} aria-expanded={mixer} onClick={() => setMixer(!mixer)}>Mix</button>
      <button className={paper} aria-pressed={eventLog} onClick={() => setEventLog(!eventLog)}>Log</button>
      <InterfaceModeToggle className={`field-mode-toggle ${paper}`} />
      {experimental && <p className="field-experimental-badge" title="Formations, bayonets, tactics and earthworks from the local preview ruleset">Experimental tactical rules</p>}
      </aside>}
      <dialog ref={briefing} className="war-dialog battle-briefing-dialog" aria-labelledby="field-briefing-title" onClose={closeBriefing}>
        <h2 ref={briefingTitle} tabIndex={-1} id="field-briefing-title">Battle briefing</h2>
        <div className="briefing-plan">
          <figure><FieldChart size={size} map={map} generated={generated} mode={stream.setup.mode} units={current.units} />
            <figcaption>{stream.setup.mode === "elimination" ? "Break the opposing army." :
              stream.setup.mode === "multiple" ? "Control the three marked points." : "The center circle is the objective."}</figcaption></figure>
          <div>
            <p><strong className="briefing-blue">Blue is your army.</strong> <strong className="briefing-red">Red is the opponent.</strong></p>
            <p>{battleMode === "elimination" ? "Win by breaking every opposing formation. At the time limit, the side with more fit troops wins." :
              battleMode === "multiple" ? `Hold any of the three points without an enemy inside it. Accumulate ${goal} total point-seconds or break the enemy army.` :
              `Win by breaking the opposing army or controlling the central objective alone for ${goal} seconds in total. The count pauses when both sides fight inside the circle.`}</p>
            <p>At {battleLimitSeconds(size)} seconds, {battleMode === "elimination" ? "fit troops decide the outcome" :
              "the side with more objective time wins; fit troops break a tie"}. Exact ties are draws.</p>
          </div>
        </div>
        <p><strong>Desktop.</strong> Select friendly formations, then right-click the ground to move or an enemy to attack. Press Space to pause and scroll to zoom.</p>
        <p><strong>Touch.</strong> Tap a friendly regiment, tap Order, then tap its destination or target. Use Pause and the zoom buttons.</p>
        <ControlsHelp replay={replay} tactical={tactical} bayonet={experimental} threeD={graphics !== "2d"} />
        <p>Troops attack automatically when an enemy is in range and their weapons are ready. Place your troops inside the blue zone during deployment. <strong>Begin Battle</strong> locks in deployment and starts the clock.</p>
        <div className="briefing-actions">
          <button className="parchment-button parchment-button-primary" onClick={() => briefing.current?.close()}>{phase === "deploy" && !replay ? "Continue to deployment" : "Return to battlefield"}</button>
          <button className="parchment-button parchment-button-secondary" onClick={() => manual.current?.showModal()}>Full Field Manual</button>
          {!replay && <label><input type="checkbox" checked={skipBriefing}
            onChange={event => setSkipBriefing(event.target.checked)} /> Don't show again</label>}
        </div>
      </dialog>
      <dialog ref={manual} className="war-dialog" aria-label="Field Manual">
        <button className="war-dialog-close" onClick={() => manual.current?.close()}>Close</button><FieldBook tactical={tactical} />
      </dialog>
      {mixer && <aside className="field-mixer">
        <label>Master <input aria-label="Volume" type="range" min="0" max="1" step="0.05" value={sound.volume}
          onChange={event => audioSettings(+event.target.value, sound.muted)} /></label>
        {(Object.keys(audio.levels) as (keyof FieldAudio["levels"])[]).map(track =>
        <label key={track}>{track}<input type="range" aria-label={`${track} level`} min="0" max="1" step="0.05"
          value={audio.levels[track]} onChange={event => { audio.setLevel(track, +event.target.value); rerender(); }} /></label>)}</aside>}
      <canvas key={graphics} ref={canvas} aria-label={`${maps[map ?? "crossroads"]} battlefield`} tabIndex={0} onPointerDown={onDown} onPointerUp={onUp}
        onPointerMove={event => {
          if (panStart.current) {
            const origin = panStart.current;
            if (view3d.current) {
              const dx = event.clientX - origin.x, dy = event.clientY - origin.y;
              if (orbit.current) { view3d.current.rotate(dx * .005); view3d.current.tilt(dy * .004); }
              else view3d.current.panPixels(dx, dy);
              if (presentationRef.current.cinematic) present({ cinematic: false });
              panStart.current = { x: event.clientX, y: event.clientY };
              return;
            }
            const view = mapView(event.currentTarget, size, camera.current);
            camera.current.x = clamp(camera.current.x + (event.clientX - origin.x) / view.scale, -100, 100);
            camera.current.y = clamp(camera.current.y + (event.clientY - origin.y) / view.scale, -85, 85);
            panStart.current = { x: event.clientX, y: event.clientY };
            redraw.current = true;
            return;
          }
          if (view3d.current?.gestureActive()) { drag.current = null; redraw.current = true; return; }
          if (drag.current) {
            drag.current.end = pointAt(event, view3d.current ? "none" : "any");
            if (drag.current.client) drag.current.client[1] = { x: event.clientX, y: event.clientY };
            redraw.current = true;
          }
          const position = pointAt(event);
          if (event.pointerType === "mouse") observe(closest((session?.view ?? current).units.filter(unit => unit.alive), position, 2.3)?.id);
          const previous = hover.current;
          hover.current = event.pointerType === "mouse" && (event.altKey || orderMode === "move") ?
            { point: position, queue: event.shiftKey || queue } : undefined;
          if (previous || hover.current) redraw.current = true;
          const orderPoint = orderMode ? position : hover.current?.point ?? (drag.current?.order ? drag.current.end : undefined);
          const target = orderPoint && session?.view.units.some(unit =>
            unit.side === "red" && unit.alive && distance(unit, orderPoint) < 2.3);
          const command = orderPoint ? (orderMode !== "withdraw" && target ? "target" : "move") : "";
          if (event.currentTarget.dataset.command !== command) event.currentTarget.dataset.command = command;
        }} onPointerCancel={() => { drag.current = null; panStart.current = undefined; redraw.current = true; }}
        onPointerLeave={event => {
          if (hover.current) redraw.current = true;
          hover.current = undefined;
          observe();
          delete event.currentTarget.dataset.command;
        }}
        onContextMenu={event => event.preventDefault()}
        onWheel={event => {
          if (!view3d.current) { zoom(event.deltaY < 0 ? 1.15 : 1 / 1.15, pointAt(event)); return; }
          if (presentationRef.current.cinematic) present({ cinematic: false });
          view3d.current.zoomAt(event.deltaY < 0 ? 1.15 : 1 / 1.15, event.clientX, event.clientY);
        }} />
      {tutorial && lessons[lesson.current] && <aside className="field-lesson"><b>Field training</b> {lessons[lesson.current]}
        {lesson.current >= 5 && <button className={paper} onClick={() => {
          lesson.current = lessons.length;
          fieldMetric("field_tutorial", stream.setup, { kind: "completed" });
          rerender();
        }}>{lesson.current === lessons.length - 1 ? "Done" : "Finish training"}</button>}</aside>}
      {message && <aside className="field-message" role="status">{message}</aside>}
      {(orderMode === "bayonet" || orderMode === "charge") && selectedUnits.length > 0 &&
        <aside className="field-target-list" role="region" aria-label="Charge targets">
          <strong>Choose a target</strong>
          {current.units.filter(unit => unit.side === "red" && active(unit))
            .filter(unit => approachEnabled || selectedUnits.every(ally => distance(ally, unit) <= (orderMode === "bayonet" ? 10 : 9)))
            .map(unit => {
              const gap = Math.round(Math.max(...selectedUnits.map(ally => distance(ally, unit))));
              const immediate = gap <= (orderMode === "bayonet" ? 10 : 9);
              return <button key={unit.id} className={paper} onClick={() => send(unit, unit, false, orderMode)}
                title={immediate ? "Charge can begin now" : "Approach first; energy is spent only when the charge begins"}>
                {catalog[unit.kind].name} · {gap} away · {immediate ? "Charge" : "Approach"}
              </button>;
            })}
        </aside>}
      {guidance && phase === "deploy" && !tutorial && !replay && <aside className="field-lesson"><b>Set your line</b>
        {picked.length ? <>
          <span className="field-mouse-hint">Right-click inside the blue zone to move. Right-drag to set facing.</span>
          <span className="field-touch-hint">Tap Order, then tap inside the blue zone. Drag to set facing.</span>
        </>
          : "Select a blue formation to reposition it. Begin Battle starts the clock."}
        <button className={`${paper} parchment-button-secondary`} aria-label="Dismiss battle guidance" onClick={dismissGuidance}>Dismiss</button>
      </aside>}
      {guidance && phase === "battle" && current.tick < 45 && !tutorial && !replay &&
        <aside className="field-lesson"><span className="field-mouse-hint">Right-click to move or attack. Space pauses.</span>
          <span className="field-touch-hint">Select a regiment, tap Order, then tap its destination.</span>
          <button className={`${paper} parchment-button-secondary`} aria-label="Dismiss battle guidance" onClick={dismissGuidance}>Dismiss</button></aside>}
      {rollOver && rollOver.id !== examined?.id && <aside className="field-observation"><RegimentInspection unit={rollOver} frame={current} size={size} map={map} ruleset={stream.version} brief simple={simple} /></aside>}
      {(replay || phase === "battle") && !eventLog && <div className="field-notices" aria-live="polite">
        {battleNotices(events, current.units, current.tick, unit => regimentName(unit, stream.version)).map(notice =>
          <p key={notice.id} data-tone={notice.tone}>{notice.text}</p>)}</div>}
      {eventLog &&
        <aside className="field-log" aria-label="Battle events">
          <b>Field dispatches</b>{events.filter(event => event.tick <= current.tick && ["wavering", "route", "rally", "destroyed", "begin", "result", "charge", "charge_hit", "charge_prepare", "charge_cancel", "charge_failed", "withdraw", "formation", "formation_ready", "bayonet", "bayonet_hit", "entrench", "earthwork_ready", "earthwork_abandoned", "hold", "advance", "defend", "skirmish"].includes(event.type)).slice(-12).reverse().map(event =>
          <div key={event.id}>{clock(event.tick)} · {event.unit === undefined ? "Battle" : catalog[current.units[event.unit].kind].name} · {dispatchLabel[event.type] ?? event.type}</div>)}</aside>}
      <div className="battle-minimap-frame" data-collapsed={!mapOpen || undefined}>
        {mapOpen && <FieldChart size={size} map={map} generated={generated} mode={stream.setup.mode} units={current.units} camera={camera.current} viewport={frameViewport} onNavigate={navigate} />}
        <button className="battle-minimap-toggle" title="Show or hide the battlefield map" aria-expanded={mapOpen} onClick={() => setMapOpen(!mapOpen)}>{mapOpen ? "Hide map" : "Show map"}</button>
      </div>
      {presentation.clean && <button className={`field-show-hud ${paper}`} onClick={() => present({ clean: false })}>Show HUD</button>}
    </section>
    {replay ? <footer className="field-dock">
      <button className={paper} title="Back 5 seconds" onClick={() => seek(replayAt.current - 25)}>&minus;5s</button>
      <input aria-label="Replay position" type="range" min="0" max={end} step="1" value={Math.floor(replayAt.current)} onChange={event => seek(+event.target.value)} />
      <button className={paper} title="Forward 5 seconds" onClick={() => seek(replayAt.current + 25)}>+5s</button><span>{clock(end)}</span>
      {examined && <RegimentInspection unit={examined} frame={current} size={size} map={map} ruleset={stream.version} brief />}
    </footer> : <footer className="field-dock battle-command-deck" data-interface-mode={interfaceMode}>
      {picked.length > 1 ? <div className="regiment-inspection"><strong>{picked.length} formations selected</strong><span>{picked.reduce((total, unit) => total + unit.alive, 0)} fit personnel</span></div>
        : <RegimentInspection unit={examined} frame={current} size={size} map={map} ruleset={stream.version} simple={simple} />}
      <section className="battle-roster-section" aria-label="Formation orders">
        <div className="field-orderbar">
          <button className={`battle-select-all ${paper}`} onClick={() => choose(current.units.filter(unit => unit.side === "blue" && unit.alive).map(unit => unit.id))}>Select all</button>
          {divisions.length > 1 && <div className="field-groups" role="group" aria-label="Regiment divisions">
            <button className="brass-icon-button" aria-pressed={!groupView} aria-label="All regiments" title="Show every regiment" onClick={() => setGroupView(undefined)}>All</button>
            {divisions.map(([key, ids]) =>
              <button key={key} className="brass-icon-button" aria-pressed={groupView === key} aria-label={`Division ${key}, ${ids.length} regiments`}
                title={`Select division ${key} (${ids.length} regiments). Ctrl+${key} saves the current selection.`}
                onClick={() => { choose(ids); setGroupView(key); }}>{key}</button>)}
          </div>}
          <button title={canOrder ? "Move or assign an attack (O)" : "Select a friendly formation that can still fight."} aria-label="Order" className={paper} aria-pressed={orderMode === "move"}
            disabled={!canOrder} onClick={() => selectOrder("move")}><CommandIcon command="move" /><span className="field-mouse-hint">Move</span><span className="field-touch-hint">Order</span></button>
          {simple ? <>
            {attackButton}{holdButton}{retreatButton}
            <details className="field-tactics battle-more-orders"><summary className={`${paper} parchment-button-secondary`} title="Charges, tactics, formations, queued orders, and rally">More orders</summary>
              <div className="field-tactics-menu">{chargeButton}{bayonetButton}{tacticButtons}{formationButtons}{utilityButtons}</div></details>
          </> : <>
            {approachEnabled && <>
              {holdButton}
              <details className="field-tactics">
                <summary className={`${paper} parchment-button-secondary`} title="Advance, defend, earthworks, and ranged skirmish orders">Tactics</summary>
                <div className="field-tactics-menu">{tacticButtons}</div>
              </details>
            </>}
            {attackButton}{chargeButton}{bayonetButton}{retreatButton}
            {formationButtons && <details className="field-tactics field-formation-controls" aria-label="Infantry formation"><summary className={`${paper} parchment-button-secondary`}>Formation</summary>
              <div className="field-tactics-menu">{formationButtons}</div></details>}
            <details className="field-tactics battle-more-orders"><summary className={`${paper} parchment-button-secondary`}>More orders</summary><div className="field-tactics-menu">{utilityButtons}</div></details>
          </>}
        </div>
        <div className="field-roster" data-size={size}>{current.units.filter(unit => unit.side === "blue" && (!groupView || groups.current.get(groupView)?.includes(unit.id)))
          .map(unit =>
          <BattleRegiment key={unit.id} unit={unit} index={unit.id} active={selected.current.includes(unit.id)} frame={current} size={size} map={map} ruleset={stream.version}
            hovered={hovered === unit.id} group={divisions.length < 2 ? undefined : divisions.find(([, ids]) => ids.includes(unit.id))?.[0]}
            simple={simple} onInspect={observe} onPick={shift => selected.current.includes(unit.id) && shift
              ? choose(selected.current.filter(id => id !== unit.id)) : choose([unit.id], shift)} />)}</div>
      </section>
    </footer>}
  </main>;
}
