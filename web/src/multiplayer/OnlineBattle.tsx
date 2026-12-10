// The multiplayer battle screen. It reuses the single-player battle layout
// (full-screen battlefield, compact top bar, command deck with regiment cards)
// so both modes feel like the same game. The server stays authoritative: this
// component only paints the frames it receives and sends commands.
import { useEffect, useRef, useState, type PointerEvent as ReactPointer, type ReactNode } from "react";
import { mounted } from "../gameplay/catalog";
import { active, battleLimitSeconds, centerOf, clamp, distance, heading, holdSeconds, stepSeconds, type Frame, type Point, type Side, type Unit } from "../gameplay/field";
import { closest, mapView, paint, zoomCamera, type Camera, type Overlay } from "../gameplay/map";
import { sample } from "../gameplay/recording";
import { maps } from "../gameplay/terrain";
import { BattleRegiment, CommandIcon, RegimentInspection, observedRange, regimentName } from "../gameplay/BattleHud";
import { battleNotices, clock, keyMoments } from "../gameplay/battle-hud";
import { FieldChart } from "../gameplay/PlayerManual";
import { ControlsHelp } from "../gameplay/ControlsHelp";
import { inspectUnit } from "../gameplay/rules-v3";
import { infantryFormation, type Formation } from "../gameplay/rules-v4";
import { useInterfaceMode } from "../interfaceMode";
import { InterfaceModeToggle } from "../InterfaceModeSetting";
import { BattleChronicle, armReason, controlGroupKey, destinationPreview, fieldVersionFor, marchNote, orderReasons, prepareCommand, recallGroup, resolveClick, rulesetLabel, type OrderMode } from "./orders";
import type { Command, RoomView } from "./protocol";
import { graphicsModes } from "../battlefield3d/graphics";
import { useBattlefield3D } from "../battlefield3d/useBattlefield3D";

const guidanceKey = "online-guidance-dismissed";
const paper = "parchment-button parchment-button-small";

const prompts: Partial<Record<OrderMode, string>> = {
  move: "Choose a destination, or an enemy to attack.",
  attack: "Choose an enemy formation to attack.",
  charge: "Choose a marked enemy. Cavalry approaches first when distant.",
  bayonet: "Choose a marked enemy. Distant targets receive an approach order first.",
  withdraw: "Choose a withdrawal destination.",
  advance: "Choose where the selected group should advance while keeping its spacing.",
  defend: "Choose a position for the group to defend.",
};

/** The result reason, told from this player's side of the field. */
export function resultReason(result: { winner: "blue" | "red" | null; reason: string }, side: "blue" | "red") {
  const winner = result.winner === side ? "Your army" : "Your opponent";
  if (result.reason === "Army broken") return result.winner
    ? `${result.winner === side ? "The opposing army" : "Your army"} broke. None of its formations could still fight.` : "Both armies broke.";
  if (result.winner && / secured$/.test(result.reason)) return `${winner} held the central objective for the time needed to win.`;
  if (result.reason === "Time limit") return result.winner ? `Time ran out. ${winner} won on objective time or troops still fighting.`
    : "Time ran out. Both sides tied on objective time and troops still fighting.";
  return result.reason;
}

/** [B, M-B3] Room status slots rendered by main.tsx (RoomStatus.tsx); all optional, absent on older servers. */
export type BattleSlots = { indicator?: ReactNode; banner?: ReactNode; rematch?: ReactNode };

export function OnlineBattle({ room, offline, issue, onDownload, onLobby, onLeave, extras }: {
  room: RoomView; offline: boolean; issue: (command: Command) => Promise<string | null>;
  onDownload: () => void; onLobby: () => void; onLeave: () => void; extras?: BattleSlots;
}) {
  const { frame, events } = room.match!;
  const { side } = room;
  const enemySide: Side = side === "blue" ? "red" : "blue";
  const { size, map } = room.settings;
  // [B] Inspection, names and ranges follow the room's ruleset (FieldV6 tables on a v6 server; online armies have only core regiment types).
  const ruleset = fieldVersionFor(room.ruleset);
  const name = (unit: Unit) => regimentName(unit, ruleset);
  const [interfaceMode] = useInterfaceMode();
  const simple = interfaceMode === "simple";
  const canvas = useRef<HTMLCanvasElement>(null);
  const camera = useRef<Camera>(typeof window !== "undefined" && window.innerWidth <= 620 && window.innerHeight > window.innerWidth
    ? { x: centerOf(size).x * .4 * (side === "blue" ? 1 : -1), y: 0, zoom: 1.8 } : { x: 0, y: 0, zoom: 1 });
  const [picked, setPicked] = useState<number[]>([]);
  const [mode, setMode] = useState<OrderMode>();
  const [inspected, setInspected] = useState<number>();
  const [hovered, setHovered] = useState<number>();
  const [message, setMessage] = useState("");
  const [menu, setMenu] = useState(false);
  const [pan, setPan] = useState(false);
  const [mapOpen, setMapOpen] = useState(() => typeof window === "undefined" || window.innerWidth > 620);
  const [guidance, setGuidance] = useState(() => localStorage.getItem(guidanceKey) !== "true");
  const [, rerender] = useState(0);
  const leaveDialog = useRef<HTMLDialogElement>(null);
  const helpDialog = useRef<HTMLDialogElement>(null);
  const chronicle = useRef(new BattleChronicle());
  // origin/client are screen points (press and latest), used for 3D click and box tests and for panning.
  const gesture = useRef<{ start: Point; end: Point; origin: Point; client: Point; button: number; pan: boolean; touch: boolean } | null>(null);
  const moving = useRef<{ previous: Frame; latest: Frame; received: number }>({ previous: frame, latest: frame, received: performance.now() });
  // Control groups (Ctrl/Shift + 1-9) and the pointer position for destination markers.
  const groups = useRef(new Map<string, number[]>());
  const aimAt = useRef<{ point: Point; queue: boolean } | undefined>(undefined);
  // Graphics: the 2D map (default) or the 3D battlefield, drawn from the same server frames, events and
  // overlay. Orders still go through prepareCommand/send; the renderer never touches the match.
  const { graphics, chooseGraphics, view: view3d, want3d } = useBattlefield3D(canvas, {
    setup: () => {
      const kinds = (owner: Side) => moving.current.latest.units.filter(unit => unit.side === owner).map(unit => unit.kind);
      return { size, map, blue: kinds("blue"), red: kinds("red"), player: side };
    },
    onFallback: setMessage,
  });

  const battle = frame.phase === "battle" && !frame.result;
  const own = frame.units.filter(unit => unit.side === side);
  const selected = picked.filter(id => own.some(unit => unit.id === id && active(unit)));
  const selectedUnits = own.filter(unit => selected.includes(unit.id));
  const canOrder = battle && !offline && selected.length > 0;
  const reasons = orderReasons(frame, side, selected, size, map);
  // Special orders open when at least one selected regiment can obey; send() trims the rest.
  const ready = { charge: armReason("charge", frame, side, selected, size, map), bayonet: armReason("bayonet", frame, side, selected, size, map) };
  const dig = prepareCommand({ type: "entrench", ids: selected }, frame, side, size, map);
  const unitName = (id: number) => { const unit = frame.units.find(each => each.id === id); return unit ? name(unit) : "Regiment"; };
  const slots = frame.defenseBudget?.[side] ?? 0;
  const examined = frame.units.find(unit => unit.id === (inspected ?? selected[0]));
  const rollOver = frame.units.find(unit => unit.id === hovered);
  const opponent = room.seats[enemySide];
  const goal = holdSeconds(size);

  // Keep the latest view state for the animation loop without restarting it.
  const visual = useRef({ selected, mode, hovered, inspected, events });
  visual.current = { selected, mode, hovered, inspected, events };
  useEffect(() => {
    const old = moving.current;
    if (frame.tick !== old.latest.tick) moving.current = { previous: old.latest, latest: frame, received: performance.now() };
    else moving.current = { ...old, latest: frame };
    chronicle.current.update(events, frame);
  }, [frame, events]);

  useEffect(() => {
    let request = 0;
    const draw = (now: number) => {
      const element = canvas.current;
      if (element) {
        const { previous, latest, received } = moving.current;
        const tick = previous.tick + (latest.tick - previous.tick) * clamp((now - received) / 200, 0, 1);
        const view = sample([previous, latest], tick);
        const state = visual.current;
        const focus = view.units.find(unit => unit.alive && unit.id === (state.hovered ?? state.inspected ?? state.selected[0]));
        const overlay: Overlay = { selected: state.selected, fallen: chronicle.current.fallen,
          range: focus && { id: focus.id, ...observedRange(focus, size, map, inspectUnit(focus, ruleset, view.tick)) } };
        if ((state.mode === "charge" || state.mode === "bayonet") && state.selected.length) {
          const allies = view.units.filter(unit => state.selected.includes(unit.id));
          const reach = state.mode === "bayonet" ? 10 : 9;
          overlay.chargeTargets = view.units.filter(unit => unit.side !== side && active(unit))
            .map(unit => ({ id: unit.id, ready: allies.every(ally => distance(ally, unit) <= reach) }));
        }
        const pointer = gesture.current;
        // Destination markers: where the selection would stand for a move order, before it is sent.
        const aiming = pointer && !pointer.pan && pointer.button === 2 ? pointer : undefined;
        const target = aiming ? { point: aiming.start, queue: false } : aimAt.current;
        const overEnemy = view.units.some(unit => unit.id === state.hovered && unit.side !== side);
        if (state.selected.length && (!state.mode || state.mode === "move") && target && !(overEnemy && !aiming)) {
          const facing = aiming && distance(aiming.start, aiming.end) > 1.7 ? heading(aiming.start, aiming.end) : undefined;
          const preview = destinationPreview(latest, side, state.selected, target.point, size, facing, target.queue);
          overlay.slots = preview.slots;
          overlay.blocked = preview.blocked;
          if (aiming && facing !== undefined) overlay.aim = [aiming.start, aiming.end];
        }
        const v3 = view3d.current;
        const boxing = pointer && !pointer.pan && pointer.button === 0 && !state.mode ? pointer : undefined;
        if (v3) {
          // In 3D the selection box is drawn in screen space, like the single-player battle.
          const box = boxing && distance(boxing.origin, boxing.client) > 6 ? [boxing.origin, boxing.client] : undefined;
          v3.render(view, tick, state.events, { ...overlay, hovered: state.hovered,
            screenBox: box && [v3.toLocal(box[0].x, box[0].y), v3.toLocal(box[1].x, box[1].y)] }, camera.current);
        } else if (!want3d.current) {
          if (boxing && distance(boxing.start, boxing.end) > 1.4) overlay.box = [boxing.start, boxing.end];
          paint(element, size, camera.current, view, tick, state.events, overlay, map);
        }
      }
      request = requestAnimationFrame(draw);
    };
    request = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(request);
  }, [size, map, side]);

  useEffect(() => {
    const keys = (event: KeyboardEvent) => {
      const group = controlGroupKey(event);
      if (group && !document.querySelector("dialog[open]") && !(event.target instanceof HTMLInputElement)) {
        event.preventDefault();
        if (group.assign) {
          const ids = [...visual.current.selected];
          groups.current.set(group.group, ids);
          setMessage(ids.length ? `Group ${group.group} stores ${ids.length} ${ids.length === 1 ? "regiment" : "regiments"}. Press ${group.group} to select it.` : `Group ${group.group} cleared.`);
        } else {
          const ids = recallGroup(groups.current, group.group, moving.current.latest, side);
          choose(ids);
          if (!ids.length) setMessage(`Group ${group.group} has no regiments that can take orders. Shift+${group.group} stores the selection.`);
        }
        return;
      }
      if (event.key !== "Escape" || document.querySelector("dialog[open]")) return;
      if (mode) { setMode(undefined); setMessage(""); }
      else { setPicked([]); setInspected(undefined); }
    };
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, [mode, side]);

  function choose(ids: number[]) {
    setPicked(ids);
    setMode(undefined);
    setInspected(undefined);
    setMessage("");
  }
  function arm(next: OrderMode) {
    const reason = next === "charge" ? ready.charge : next === "bayonet" ? ready.bayonet : next === "withdraw" ? reasons.retreat : "";
    const open = mode !== next && !reason;
    setMode(open ? next : undefined);
    setPan(false);
    setMessage(mode === next ? "" : reason || (prompts[next] ?? ""));
  }
  async function send(command: Command) {
    // Mixed selections act with the regiments that can obey, and the player is told why the others did not.
    const prepared = prepareCommand(command, frame, side, size, map, unitName);
    if (!prepared.command) { setMessage(prepared.message); return false; }
    const error = await issue(prepared.command);
    if (error) {
      const prefix = "Order rejected by the battlefield";
      setMessage(error === prefix ? "That order is unavailable here." : error.startsWith(`${prefix}: `) ? error.slice(prefix.length + 2) : error);
      return false;
    }
    setMode(undefined);
    const charged = command.type === "charge" || command.type === "bayonet" ? "Charge ordered. It begins automatically when in range and ready." : "";
    setMessage([prepared.partial ? prepared.message : "", charged, marchNote(prepared.command, frame, side, unitName)].filter(Boolean).join(" "));
    return true;
  }
  // In 3D the ground is raycast; a press on a figure snaps to its regiment (the ground behind is farther away).
  const pointAt = (event: Pick<ReactPointer<HTMLCanvasElement>, "currentTarget" | "clientX" | "clientY">, snap: "any" | "enemy" | "none" = "any") =>
    view3d.current ? view3d.current.point(event.clientX, event.clientY, snap === "none" ? undefined
      : moving.current.latest.units.filter(unit => unit.alive && (snap === "any" || unit.side !== side)))
      : mapView(event.currentTarget, size, camera.current).point(event.clientX, event.clientY);
  function zoom(multiplier: number, anchor?: Point) {
    if (view3d.current) { view3d.current.zoomAt(multiplier); rerender(n => n + 1); return; }
    const center = centerOf(size), cam = camera.current;
    camera.current = zoomCamera(cam, multiplier, anchor ?? { x: center.x - cam.x, y: center.y - cam.y }, center);
    rerender(n => n + 1);
  }
  function navigate(point: Point) {
    const center = centerOf(size);
    camera.current = { ...camera.current, x: clamp(center.x - point.x, -center.x, center.x), y: clamp(center.y - point.y, -center.y, center.y) };
    rerender(n => n + 1);
  }

  const onDown = (event: ReactPointer<HTMLCanvasElement>) => {
    if (![0, 1, 2].includes(event.button)) return;
    if (view3d.current?.gestureActive()) { gesture.current = null; return; }
    event.currentTarget.setPointerCapture(event.pointerId);
    const point = pointAt(event, event.button === 2 || mode ? "enemy" : "any");
    const touch = event.pointerType === "touch";
    // Touch drags on open ground pan the camera; mouse drags draw a selection box.
    const empty = !closest(frame.units.filter(unit => unit.alive), point, touch ? 3.1 : 2.3);
    const client = { x: event.clientX, y: event.clientY };
    gesture.current = { start: point, end: point, origin: client, client, button: event.button,
      touch, pan: pan || event.button === 1 || (touch && !mode && empty) };
  };
  const onMove = (event: ReactPointer<HTMLCanvasElement>) => {
    const pointer = gesture.current;
    if (pointer?.pan && view3d.current) {
      // Drag pans the 3D view; with Shift, Ctrl or Alt it orbits and tilts.
      const dx = event.clientX - pointer.client.x, dy = event.clientY - pointer.client.y;
      if (event.shiftKey || event.ctrlKey || event.altKey) { view3d.current.rotate(dx * .005); view3d.current.tilt(dy * .004); }
      else view3d.current.panPixels(dx, dy);
      pointer.client = { x: event.clientX, y: event.clientY };
      return;
    }
    if (pointer?.pan) {
      const view = mapView(event.currentTarget, size, camera.current);
      camera.current = { ...camera.current,
        x: clamp(camera.current.x + (event.clientX - pointer.client.x) / view.scale, -100, 100),
        y: clamp(camera.current.y + (event.clientY - pointer.client.y) / view.scale, -85, 85) };
      pointer.client = { x: event.clientX, y: event.clientY };
      return;
    }
    if (view3d.current?.gestureActive()) { gesture.current = null; return; }
    const point = pointAt(event);
    if (pointer) { pointer.end = view3d.current ? pointAt(event, "none") : point; pointer.client = { x: event.clientX, y: event.clientY }; }
    aimAt.current = event.pointerType === "mouse" ? { point, queue: event.shiftKey } : undefined;
    if (event.pointerType === "mouse") {
      const near = closest(frame.units.filter(unit => unit.alive), point, 2.3)?.id;
      if (near !== hovered) setHovered(near);
    }
  };
  const onUp = (event: ReactPointer<HTMLCanvasElement>) => {
    const pointer = gesture.current;
    gesture.current = null;
    if (!pointer || pointer.pan) return;
    const point = pointAt(event, pointer.button === 2 || mode ? "enemy" : "none");
    const v3 = view3d.current, release = { x: event.clientX, y: event.clientY };
    // In 3D a drag is judged in screen pixels: a field-unit threshold would depend on the zoom.
    if (pointer.button === 0 && !mode && v3 && distance(pointer.origin, release) > 6) {
      const boxed = v3.unitsInScreenBox(pointer.origin, release, own.filter(active)).map(unit => unit.id);
      choose(event.shiftKey ? [...new Set([...selected, ...boxed])] : boxed);
      return;
    }
    if (pointer.button === 0 && !mode && !v3 && distance(point, pointer.start) > 1.4) {
      const [low, high] = [{ x: Math.min(point.x, pointer.start.x), y: Math.min(point.y, pointer.start.y) },
        { x: Math.max(point.x, pointer.start.x), y: Math.max(point.y, pointer.start.y) }];
      const boxed = own.filter(unit => active(unit) && unit.x >= low.x && unit.x <= high.x && unit.y >= low.y && unit.y <= high.y).map(unit => unit.id);
      choose(event.shiftKey ? [...new Set([...selected, ...boxed])] : boxed);
      return;
    }
    const hit = closest(frame.units.filter(unit => unit.alive), pointer.start, pointer.touch ? 3.1 : 2.3);
    // Right-drag from the destination sets the facing, as in single player.
    const facing = pointer.button === 2 && distance(point, pointer.start) > 1.7 ? heading(pointer.start, point) : undefined;
    const result = resolveClick({ button: pointer.button, mode, hit, side, ids: selected, point: pointer.start,
      shift: event.shiftKey, queue: false, size, battle: battle && !offline, facing });
    if (result.kind === "select") choose(result.ids);
    else if (result.kind === "inspect") setInspected(result.id);
    else if (result.kind === "clear") choose([]);
    else if (result.kind === "none") setMessage(result.message);
    else void send(result.command);
  };

  const control = <div className="field-control" aria-label="Objective control"
    title={`Only uncontested time inside the central circle counts. Hold for ${goal} seconds in total to win.`}>
    <small>Objective: <b>{frame.objective === side ? "You hold it" : frame.objective === enemySide ? "Opponent holds it" : "Contested or open"}</b></small>
    <div className="field-control-race">{[side, enemySide].map(owner => <div key={owner} className={`field-control-side ${owner}`}>
      <span>{owner === side ? "You" : "Opponent"} {Math.floor(frame.control[owner] * stepSeconds)}/{goal}s</span>
      <progress aria-label={`${owner} objective control`} max={goal / stepSeconds} value={frame.control[owner]} />
    </div>)}</div>
  </div>;

  const attackButton = <button className={paper} aria-pressed={mode === "attack"} disabled={!canOrder}
    title={canOrder ? "Choose an enemy to attack" : "Select a formation that can still fight."} onClick={() => arm("attack")}>
    <CommandIcon command="attack" />Attack</button>;
  const holdButton = <button className={paper} disabled={!canOrder} title="Stop at this position and recover when safe"
    onClick={() => void send({ type: "hold", ids: selected })}>Hold</button>;
  const retreatButton = <button className={paper} aria-pressed={mode === "withdraw"} disabled={!canOrder || !!reasons.retreat}
    title={reasons.retreat || "Choose a withdrawal destination"} onClick={() => arm("withdraw")}><CommandIcon command="withdraw" />Retreat</button>;
  const chargeButton = selectedUnits.some(unit => mounted(unit.kind)) && <button className={paper} aria-pressed={mode === "charge"}
    disabled={offline || !!ready.charge} title={ready.charge || "Choose an enemy to charge"} onClick={() => arm("charge")}>
    <CommandIcon command="charge" />Charge</button>;
  const bayonetButton = selectedUnits.some(unit => infantryFormation(unit)) && <button className={paper} aria-pressed={mode === "bayonet"}
    disabled={offline || !!ready.bayonet} title={ready.bayonet || "Choose an enemy for a bayonet charge"} onClick={() => arm("bayonet")}>Bayonet</button>;
  const tacticButtons = <>
    <button className={paper} aria-pressed={mode === "advance"} disabled={!canOrder} title="Advance together at the pace of the slowest regiment"
      onClick={() => arm("advance")}>Advance</button>
    <button className={paper} aria-pressed={mode === "defend"} disabled={!canOrder} title="Move together and defend the chosen position"
      onClick={() => arm("defend")}>Defend</button>
    {selectedUnits.some(unit => !mounted(unit.kind) && unit.kind !== "archer") && <button className={paper} disabled={offline || !dig.command}
      title={(!dig.command && dig.message) || `Prepare earthworks in 4 seconds. ${slots} placement slots remain. Moving abandons protection.`}
      onClick={() => void send({ type: "entrench", ids: selected })}>Earthworks {slots}</button>}
    {selectedUnits.length > 0 && selectedUnits.every(unit => unit.kind === "archer") && <button className={paper} disabled={!canOrder}
      title="Maintain distance from nearby enemies" onClick={() => void send({ type: "skirmish", ids: selected })}>Skirmish</button>}
  </>;
  const formationButtons = selectedUnits.some(unit => infantryFormation(unit)) &&
    (["line", "column", "square"] as Formation[]).map(formation => <button key={formation} className={paper}
      title={`Change selected infantry to ${formation} formation`}
      disabled={!canOrder || !prepareCommand({ type: "formation", ids: selected, formation }, frame, side, size, map).command}
      onClick={() => void send({ type: "formation", ids: selected, formation })}>{formation[0].toUpperCase() + formation.slice(1)}</button>);
  const utilityButtons = <>
    <button className={paper} disabled={offline || !reasons.cancel} title="Cancel queued orders" onClick={() => void send({ type: "cancel", ids: selected })}>
      <CommandIcon command="stop" />Stop</button>
    <button className={paper} disabled={offline || !reasons.rally} title="Rally a routed formation clear of enemies. Each formation can rally once."
      onClick={() => void send({ type: "rally", ids: selected })}><CommandIcon command="rally" />Rally</button>
  </>;

  const result = frame.result;
  const outcome = !result ? undefined : result.winner === null ? "draw" : result.winner === side ? "victory" : "defeat";
  const moments = result ? keyMoments(chronicle.current.moments, frame.units, name, result, 8, side) : undefined;
  const fit = (owner: "blue" | "red") => frame.units.filter(unit => unit.side === owner && active(unit)).reduce((sum, unit) => sum + unit.alive, 0);
  // A banner slot (pause or reconnect countdown) replaces the plain connection sentences.
  const status = extras?.banner ? message : offline ? "Connection lost. Reconnecting automatically…"
    : opponent && !opponent.connected ? "Opponent disconnected. Their seat is reserved." : message;

  return <main className="field-battle online-battle" data-side={side}>
    <header className="field-hud">
      <div className="field-hud-left">
        <button className="field-home-brand" aria-label="Echelon home" onClick={() => leaveDialog.current?.showModal()}>Echelon</button>
        <button className={`field-menu-button ${paper} parchment-button-secondary`} aria-expanded={menu} onClick={() => setMenu(!menu)}>Menu</button>
      </div>
      <div className="field-hud-centre">
        <div className="field-title">
          <strong>{maps[map]}</strong>
          <small><span>Room {room.code}</span> · <span className="field-clock">{clock(frame.tick)}</span>
            {rulesetLabel(room.ruleset) && <> · <span className="field-ruleset" title="This server runs the experimental v6 field rules: routed regiments can regroup once, artillery weakens at long range, squares volley cavalry at full strength, charges keep their sector and special regiments use their advertised range.">{rulesetLabel(room.ruleset)}</span></>}</small>
        </div>
        {control}
      </div>
      <div className="field-hud-right">
        {extras?.indicator}
        <span className={`online-side-chip ${side}`}>You command {side === "blue" ? "Blue" : "Red"}</span>
        <button className="field-help brass-icon-button" aria-label="Help" title="Battle briefing and controls" onClick={() => helpDialog.current?.showModal()}>
          <span aria-hidden="true">?</span></button>
        <details className="field-camera" aria-label="View options">
          <summary className={`${paper} parchment-button-secondary`}>View</summary>
          <nav aria-label="Camera">
            <button className={paper} aria-pressed={pan} onClick={() => { setPan(!pan); setMode(undefined); }}>Pan</button>
            <button className="brass-icon-button" aria-label="Zoom in" onClick={() => zoom(1.25)}>+</button>
            <button className="brass-icon-button" aria-label="Zoom out" onClick={() => zoom(1 / 1.25)}>−</button>
            <button className={paper} onClick={() => { camera.current = { x: 0, y: 0, zoom: 1 }; view3d.current?.preset("fit"); rerender(n => n + 1); }}>Fit</button>
            <label className="field-graphics">Graphics <select aria-label="Graphics" value={graphics} onChange={event => chooseGraphics(event.target.value)}>
              {graphicsModes.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
            {graphics !== "2d" && <>
              <button className={paper} title="Look straight down at the battlefield" onClick={() => view3d.current?.preset("overhead")}>Overhead</button>
              <button className={paper} title="Angled command view" onClick={() => view3d.current?.preset("angled", selected[0] ?? inspected)}>Angled</button>
              <button className={paper} title="Near-ground view" onClick={() => view3d.current?.preset("ground", selected[0] ?? inspected)}>Ground</button>
              <button className={paper} title="Follow the selected regiment" disabled={!selected.length} onClick={() => view3d.current?.followUnit(selected[0])}>Follow</button>
              <button className="brass-icon-button" aria-label="Rotate left" onClick={() => view3d.current?.rotate(-Math.PI / 8)}>⟲</button>
              <button className="brass-icon-button" aria-label="Rotate right" onClick={() => view3d.current?.rotate(Math.PI / 8)}>⟳</button>
              <button className={paper} title="Default angle and framing" onClick={() => view3d.current?.preset("reset")}>Reset view</button>
            </>}
          </nav>
        </details>
      </div>
    </header>
    <section className="field-stage">
      <dialog ref={leaveDialog} className="war-dialog field-exit-dialog" aria-labelledby="online-exit-title">
        <h2 id="online-exit-title">Leave this battle?</h2>
        <p>This browser will forget its seat in room {room.code}. The battle continues on the server without your orders.</p>
        <div className="field-exit-actions">
          <button className="parchment-button parchment-button-secondary" onClick={() => leaveDialog.current?.close()}>Stay in battle</button>
          <button className="parchment-button parchment-button-primary" onClick={() => { leaveDialog.current?.close(); onLeave(); }}>Leave room</button>
        </div>
      </dialog>
      <dialog ref={helpDialog} className="war-dialog battle-briefing-dialog" aria-labelledby="online-help-title">
        <h2 id="online-help-title">Battle briefing</h2>
        <p><strong className={`briefing-${side}`}>You command {side === "blue" ? "Blue" : "Red"}.</strong> Your opponent commands the other army in real time.</p>
        <p>Win by breaking the opposing army or holding the central objective alone for {goal} seconds in total. At {battleLimitSeconds(size)} seconds,
          the side with more objective time wins; troops still fighting break a tie.</p>
        <p><strong>Desktop.</strong> Click a regiment to select it, Shift-click or drag a box to add more, then right-click the ground to move or an enemy to attack. Right-drag sets the facing; Shift queues the order. Ctrl+1–9 or Shift+1–9 stores a group and 1–9 selects it again. Scroll to zoom. Escape clears the selection.</p>
        <p><strong>Touch.</strong> Tap a regiment, tap Order, then tap its destination or target. Drag open ground to look around.</p>
        <ControlsHelp online />
        <p>{room.room ? "If a player's connection drops, the battle pauses while they reconnect, for a limited time per player."
          : "The battle clock never pauses in multiplayer."} The server checks every order.</p>
        <div className="briefing-actions"><button className="parchment-button parchment-button-primary" onClick={() => helpDialog.current?.close()}>Return to battlefield</button></div>
      </dialog>
      {menu && <aside className="field-menu-panel" aria-label="Battle menu">
        <button className={paper} onClick={() => { setMenu(false); leaveDialog.current?.showModal(); }}>Leave room</button>
        <button className={paper} onClick={() => { setMenu(false); helpDialog.current?.showModal(); }}>Controls</button>
        <InterfaceModeToggle className={`field-mode-toggle ${paper}`} />
      </aside>}
      <canvas key={graphics} ref={canvas} aria-label="Multiplayer battlefield" tabIndex={0} data-command={mode ? "target" : undefined}
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp}
        onPointerCancel={() => { gesture.current = null; }} onPointerLeave={() => { setHovered(undefined); aimAt.current = undefined; }}
        onContextMenu={event => event.preventDefault()} onWheel={event => view3d.current
          ? view3d.current.zoomAt(event.deltaY < 0 ? 1.15 : 1 / 1.15, event.clientX, event.clientY)
          : zoom(event.deltaY < 0 ? 1.15 : 1 / 1.15, pointAt(event))} />
      {extras?.banner}
      {status && <aside className="field-message" role="status">{status}</aside>}
      {(mode === "charge" || mode === "bayonet") && selectedUnits.length > 0 && <aside className="field-target-list" role="region" aria-label="Charge targets">
        <strong>Choose a target</strong>
        {frame.units.filter(unit => unit.side === enemySide && active(unit)).map(unit => {
          const gap = Math.round(Math.max(...selectedUnits.map(ally => distance(ally, unit))));
          const immediate = gap <= (mode === "bayonet" ? 10 : 9);
          return <button key={unit.id} className={paper} onClick={() => void send({ type: mode, ids: selected, target: unit.id })}
            title={immediate ? "Charge can begin now" : "Approach first; energy is spent only when the charge begins"}>
            {name(unit)} · {gap} away · {immediate ? "Charge" : "Approach"}</button>;
        })}
      </aside>}
      {guidance && battle && frame.tick < 60 && <aside className="field-lesson">
        <span className="field-mouse-hint">Select a regiment, then right-click to move or attack.</span>
        <span className="field-touch-hint">Tap a regiment, tap Order, then tap its destination.</span>
        <button className={`${paper} parchment-button-secondary`} aria-label="Dismiss battle guidance"
          onClick={() => { localStorage.setItem(guidanceKey, "true"); setGuidance(false); }}>Dismiss</button>
      </aside>}
      {rollOver && rollOver.id !== examined?.id && <aside className="field-observation">
        <RegimentInspection unit={rollOver} frame={frame} size={size} map={map} ruleset={ruleset} brief simple={simple} own={side} /></aside>}
      {battle && <div className="field-notices" aria-live="polite">
        {battleNotices(events, frame.units, frame.tick, name, 4, 3, side).map(notice => <p key={notice.id} data-tone={notice.tone}>{notice.text}</p>)}</div>}
      <div className="battle-minimap-frame" data-collapsed={!mapOpen || undefined}>
        {mapOpen && <FieldChart size={size} map={map} units={frame.units} camera={camera.current}
          viewport={canvas.current ? { width: canvas.current.clientWidth, height: canvas.current.clientHeight } : undefined} onNavigate={navigate} />}
        <button className="battle-minimap-toggle" title="Show or hide the battlefield map" aria-expanded={mapOpen} onClick={() => setMapOpen(!mapOpen)}>
          {mapOpen ? "Hide map" : "Show map"}</button>
      </div>
      {result && moments && <aside className="online-result" data-outcome={outcome} aria-labelledby="online-result-title">
        <p className="command-eyebrow">{maps[map]} · After-action report</p>
        <h2 id="online-result-title">{outcome === "victory" ? "Victory" : outcome === "defeat" ? "Defeat" : "Draw"}</h2>
        <p className="online-result-reason">{resultReason(result, side)}</p>
        <p className="online-result-meta">{clock(frame.tick)} of battle · {size} regiments per side · You {fit(side)} fit · Opponent {fit(enemySide)} fit</p>
        {moments.moments.length > 0 && <ol className="online-result-moments">{moments.moments.map(moment =>
          <li key={moment.id} data-tone={moment.tone}><time>{moment.time}</time> {moment.text}</li>)}</ol>}
        {extras?.rematch}
        <div className="online-result-actions">
          {side === "blue" ? <button className="parchment-button parchment-button-primary" onClick={onLobby}>Return both players to lobby</button>
            : <p>{extras?.rematch ? "The host can return both players to the lobby to change armies." : "The host can return both players to the lobby for a rematch."}</p>}
          <button className="parchment-button" onClick={onDownload}>Download verified replay</button>
          <button className="parchment-button parchment-button-secondary" onClick={onLeave}>Leave room</button>
        </div>
      </aside>}
    </section>
    <footer className="field-dock battle-command-deck" data-interface-mode={interfaceMode}>
      {selected.length > 1 && inspected === undefined ? <div className="regiment-inspection"><strong>{selected.length} formations selected</strong>
        <span>{selectedUnits.reduce((total, unit) => total + unit.alive, 0)} fit personnel</span></div>
        : <RegimentInspection unit={examined} frame={frame} size={size} map={map} ruleset={ruleset} simple={simple} own={side} />}
      <section className="battle-roster-section" aria-label="Formation orders">
        <div className="field-orderbar">
          <button className={`battle-select-all ${paper}`} onClick={() => choose(own.filter(active).map(unit => unit.id))}>Select all</button>
          <button aria-label="Order" className={paper} aria-pressed={mode === "move"} disabled={!canOrder}
            title={canOrder ? "Move or assign an attack" : "Select a friendly formation that can still fight."} onClick={() => arm("move")}>
            <CommandIcon command="move" /><span className="field-mouse-hint">Move</span><span className="field-touch-hint">Order</span></button>
          {attackButton}{holdButton}{retreatButton}
          {simple ? <details className="field-tactics battle-more-orders">
            <summary className={`${paper} parchment-button-secondary`} title="Charges, tactics, formations, and rally">More orders</summary>
            <div className="field-tactics-menu">{chargeButton}{bayonetButton}{tacticButtons}{formationButtons}{utilityButtons}</div></details>
            : <>
              {chargeButton}{bayonetButton}
              <details className="field-tactics"><summary className={`${paper} parchment-button-secondary`}>Tactics</summary>
                <div className="field-tactics-menu">{tacticButtons}</div></details>
              {formationButtons && <details className="field-tactics field-formation-controls" aria-label="Infantry formation">
                <summary className={`${paper} parchment-button-secondary`}>Formation</summary><div className="field-tactics-menu">{formationButtons}</div></details>}
              <details className="field-tactics battle-more-orders"><summary className={`${paper} parchment-button-secondary`}>More orders</summary>
                <div className="field-tactics-menu">{utilityButtons}</div></details>
            </>}
        </div>
        <div className="field-roster" data-size={size}>{own.map(unit =>
          <BattleRegiment key={unit.id} unit={unit} index={own.indexOf(unit)} active={selected.includes(unit.id)} frame={frame} size={size} map={map}
            ruleset={ruleset} hovered={hovered === unit.id} simple={simple} onInspect={setHovered}
            onPick={shift => choose(shift ? selected.includes(unit.id) ? selected.filter(id => id !== unit.id) : [...selected, unit.id] : [unit.id])} />)}</div>
      </section>
    </footer>
  </main>;
}
