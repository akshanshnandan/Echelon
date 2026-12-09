import { useEffect, useRef, useState, type PointerEvent } from "react";
import { createRoot } from "react-dom/client";
import { artillery, budgetFor, catalog, draft, mounted, presets, sizes, type UnitKind } from "../gameplay/catalog";
import { clamp, dimensions, holdSeconds, type Frame } from "../gameplay/field";
import { closest, mapView, paint, zoomCamera } from "../gameplay/map";
import { sample } from "../gameplay/recording";
import { maps } from "../gameplay/terrain";
import type { Command, Credentials, RoomView } from "./protocol";
import { analyticsConsent, configureAnalytics, track } from "../analytics";
import { getConfig } from "../api";
import "../headquarters.css";
import "./online.css";

const storage = "echelon-online-seat";
const initialCode = new URLSearchParams(location.search).get("room")?.toUpperCase() ?? "";
let analyticsReady: Promise<void> | undefined;
function onlineTrack(event: Parameters<typeof track>[0], properties: Parameters<typeof track>[1] = {}) {
  if (analyticsConsent() !== "on") return;
  analyticsReady ??= getConfig().then(config => {
    if (config.analytics) configureAnalytics(config.analytics);
  }).catch(() => { analyticsReady = undefined; });
  void analyticsReady.then(() => track(event, properties));
}
function savedSeat(): Credentials | null {
  try {
    const seat = JSON.parse(sessionStorage.getItem(storage) ?? "null");
    return seat && (!initialCode || seat.code === initialCode) ? seat : null;
  } catch { return null; }
}

async function api<T>(path: string, credentials?: Credentials | null, body?: unknown): Promise<T> {
  const response = await fetch("/api/multiplayer/" + path, {
    method: body === undefined ? "GET" : "POST", cache: "no-store", signal: AbortSignal.timeout(8000),
    headers: { ...(credentials ? { Authorization: "Bearer " + credentials.token } : {}),
      ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok) throw Error(data.error ?? "Multiplayer request failed");
  return data as T;
}

function Online() {
  const [credentials, setCredentials] = useState(savedSeat);
  const [joinCode, setJoinCode] = useState(initialCode);
  const [room, setRoom] = useState<RoomView>();
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [offline, setOffline] = useState(false);
  const generation = useRef(0);
  const completed = useRef(new Set<number>());

  useEffect(() => {
    onlineTrack("page_view", { page: "multiplayer" });
  }, []);
  useEffect(() => {
    const current = room;
    const match = current?.match;
    if (!current || !match?.frame.result || completed.current.has(match.id)) return;
    completed.current.add(match.id);
    onlineTrack("multiplayer_match_completed", { battle_size: current.settings.size,
      map: current.settings.map, winner: match.frame.result.winner ?? "draw" });
  }, [room]);

  function connect(seat: Credentials | null) {
    generation.current++;
    setRoom(undefined);
    setCredentials(seat);
    setOffline(false);
    if (seat) sessionStorage.setItem(storage, JSON.stringify(seat));
    else sessionStorage.removeItem(storage);
    const url = new URL(location.href);
    if (seat) url.searchParams.set("room", seat.code);
    else url.searchParams.delete("room");
    history.replaceState(null, "", url);
  }

  useEffect(() => {
    if (!credentials) return;
    let stopped = false;
    let timer = 0;
    async function refresh() {
      const revision = generation.current;
      let interval = 200;
      try {
        const state = await api<RoomView>(credentials!.code + "/state", credentials);
        if (!stopped && revision === generation.current) {
          setRoom(state);
          setOffline(false);
        }
        if (state.match?.frame.phase !== "battle") interval = 600;
      } catch {
        if (!stopped && revision === generation.current) setOffline(true);
        interval = 1000;
      }
      if (!stopped) timer = window.setTimeout(refresh, interval);
    }
    void refresh();
    return () => { stopped = true; clearTimeout(timer); };
  }, [credentials]);

  async function enter(action: "create" | "join") {
    setBusy(true); setNotice("");
    try {
      connect(await api<Credentials>(action, null, action === "create" ? {} : { code: joinCode.trim().toUpperCase() }));
      if (action === "create") onlineTrack("multiplayer_room_created");
    }
    catch (error) { setNotice((error as Error).message); }
    finally { setBusy(false); }
  }
  async function act(body: unknown) {
    if (!credentials) return;
    const revision = ++generation.current;
    setNotice("");
    try {
      const state = await api<RoomView>(credentials.code + "/action", credentials, body);
      if (revision === generation.current) setRoom(state);
      if ((body as {type?: string}).type === "start") onlineTrack("multiplayer_match_started", {
        battle_size: state.settings.size, map: state.settings.map,
      });
    } catch (error) { if (revision === generation.current) setNotice((error as Error).message); }
  }
  async function download() {
    if (!credentials) return;
    try {
      const replay = await api(credentials.code + "/replay", credentials);
      const url = URL.createObjectURL(new Blob([JSON.stringify(replay)], { type: "application/json" }));
      const link = document.createElement("a");
      link.href = url; link.download = "echelon-online-" + credentials.code + ".json"; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) { setNotice((error as Error).message); }
  }
  const invitation = new URL("multiplayer.html", location.href);
  if (room) invitation.searchParams.set("room", room.code);
  return <main className="online">
    <header className="online-mast"><a className="site-wordmark" href="./" aria-label="Echelon home">Echelon</a><nav aria-label="Echelon navigation"><a href="./field-command.html?v2preview=1&quick=1">Play</a><a href="./multiplayer.html" aria-current="page">Multiplayer</a><a href="./experimental/battlefield/?arena=v2">AI Arena</a><a href="./?view=replays">Replays</a><a href="./?view=lab&tab=overview">Research</a></nav><span>PRIVATE MULTIPLAYER</span></header>
    {!room && <section className="online-landing">
      <h1>Private Multiplayer</h1><p>Invite a friend and command opposing armies in real time.</p>
      {!credentials ? <div className="online-entry">
        <section><h2>Host a battle</h2><button className="parchment-button parchment-button-primary" disabled={busy} onClick={() => void enter("create")}>Create private room</button></section>
        <form onSubmit={event => { event.preventDefault(); void enter("join"); }}><h2>Join a battle</h2>
          <label>Invitation code<input value={joinCode} maxLength={12} autoComplete="off" onChange={event => setJoinCode(event.target.value.toUpperCase())} /></label>
          <button className="parchment-button" disabled={busy || !/^[0-9A-F]{12}$/.test(joinCode.trim())}>Join room</button></form></div> :
        <><p>{offline ? "The room is unavailable. Reconnecting…" : "Connecting to your room…"}</p>
          <button className="parchment-button" onClick={() => connect(null)}>Back to multiplayer</button></>}
    </section>}
    {room && <header className="online-room-bar"><div><strong>Room {room.code}</strong><span className={room.side}>You command {room.side}</span></div>
      <div><button onClick={async () => {
        try { await navigator.clipboard.writeText(invitation.href); setNotice("Invitation link copied"); }
        catch { setNotice("Copy the invitation from the link below."); }
      }}>Copy invite</button><a href={invitation.href}>Invitation link</a>
      <button onClick={() => connect(null)}>Leave this browser</button></div></header>}
    <p className="online-message" role="status">{offline ? "Connection lost. Reconnecting automatically…" : notice ||
      (room?.seats[room.side === "blue" ? "red" : "blue"]?.connected === false ? "Opponent disconnected. Their seat is reserved." : "")}</p>
    {room && !room.match && <Lobby key={room.code + room.settings.size} room={room} act={act} />}
    {room?.match && <Battle key={room.match.id} room={room} offline={offline} issue={action => void act({ type: "command", match: room.match!.id, action })} />}
    {room?.match?.frame.result && <section className="online-result"><h2>{room.match.frame.result.winner === null ? "Draw" :
      room.match.frame.result.winner === room.side ? "Victory" : "Defeat"}</h2><p>{room.match.frame.result.reason}</p>
      <button className="parchment-button" onClick={() => void download()}>Download verified replay</button>
      {room.side === "blue" ? <button className="parchment-button parchment-button-primary" onClick={() => void act({ type: "lobby" })}>Return both players to lobby</button> :
        <p>The host can return both players to the lobby.</p>}</section>}
  </main>;
}

function Lobby({ room, act }: { room: RoomView; act: (body: unknown) => Promise<void> }) {
  const { settings, seats, side } = room;
  const own = seats[side]!;
  const [army, setArmy] = useState<(UnitKind | "")[]>(own.army);
  const budget = budgetFor(settings.size);
  const formations = army.filter((kind): kind is UnitKind => !!kind);
  const cost = formations.reduce((total, kind) => total + catalog[kind].cost, 0);
  const guns = formations.filter(artillery).length;
  const maxGuns = Math.ceil(settings.size / 4);
  const dirty = formations.join() !== own.army.join();
  const legal = formations.length > 0 && cost <= budget && guns <= maxGuns;
  return <div className="online-lobby">
    <section className="online-panel">
      <h1>Battle room</h1>
      <div className="online-seats" aria-label="Player readiness">{(["blue", "red"] as const).map(color => <p className={color} key={color}>{color === "blue" ? "Blue · Host" : "Red · Guest"} · {
        seats[color] ? seats[color].connected ? seats[color].ready ? "Ready" : "Recruiting" : "Disconnected" : "Waiting for player"}</p>)}</div>
      <label>Battlefield<select disabled={side !== "blue"} value={settings.map}
        onChange={event => void act({ type: "settings", size: settings.size, map: event.target.value })}>
        {Object.entries(maps).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
      <label>Formation limit<select disabled={side !== "blue"} value={settings.size}
        onChange={event => void act({ type: "settings", size: Number(event.target.value), map: settings.map })}>
        {sizes.map(size => <option key={size} value={size}>{size} per side</option>)}</select></label>
      {side === "blue" && <button className="parchment-button parchment-button-primary" disabled={dirty || !seats.blue?.ready || !seats.red?.ready || !seats.red.connected}
        onClick={() => void act({ type: "start" })}>Start match</button>}
    </section>
    <section className="online-panel">
      <h2>Your army</h2><p>{formations.length}/{settings.size} formations · {cost}/{budget} crowns · {guns}/{maxGuns} artillery</p>
      <div className="online-buttons">{Object.keys(presets).map(preset => <button key={preset}
        onClick={() => setArmy(draft(preset, settings.size))}>{preset}</button>)}</div>
      <div className="online-slots">{Array.from({ length: settings.size }, (_, index) => <label key={index}>Regiment {index + 1}
        <select value={army[index] ?? ""} onChange={event => {
          const change = [...army]; change[index] = event.target.value as UnitKind | ""; setArmy(change);
        }}><option value="">Empty slot</option>{Object.entries(catalog).map(([id, unit]) =>
          <option key={id} value={id}>{unit.name} · {unit.cost} crowns</option>)}</select></label>)}</div>
      <div className="online-buttons"><button className="parchment-button" disabled={!dirty || !legal} onClick={() => void act({ type: "army", army: formations })}>Save army</button>
      <button className="parchment-button parchment-button-primary" disabled={dirty || !legal} onClick={() => void act({ type: "ready", ready: !own.ready })}>
        {own.ready ? "Cancel ready" : "Ready to fight"}</button></div>
    </section>
  </div>;
}

function Battle({ room, issue, offline }: { room: RoomView; issue: (action: Command) => void; offline: boolean }) {
  const { frame, events } = room.match!;
  const canvas = useRef<HTMLCanvasElement>(null);
  const camera = useRef({ x: 0, y: 0, zoom: 1 });
  const [picked, setPicked] = useState<number[]>([]);
  const [mode, setMode] = useState<"order" | "charge" | "withdraw" | "bayonet">("order");
  const selected = picked.filter(id => frame.units.some(unit => unit.id === id && unit.side === room.side && unit.alive && !unit.routing));
  const moving = useRef<{ previous: Frame; latest: Frame; received: number }>({ previous: frame, latest: frame, received: performance.now() });
  const visual = useRef({ events, selected });
  useEffect(() => {
    const old = moving.current;
    moving.current = frame.tick !== old.latest.tick ? { previous: old.latest, latest: frame, received: performance.now() } :
      { ...old, latest: frame };
    visual.current = { events, selected };
  });
  useEffect(() => {
    let request = 0;
    const draw = (now: number) => {
      if (canvas.current) {
        const { previous, latest, received } = moving.current;
        const tick = previous.tick + (latest.tick - previous.tick) * clamp((now - received) / 200, 0, 1);
        paint(canvas.current, room.settings.size, camera.current, sample([previous, latest], tick), tick, visual.current.events,
          { selected: visual.current.selected }, room.settings.map);
      }
      request = requestAnimationFrame(draw);
    };
    request = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(request);
  }, [room.settings.map, room.settings.size]);
  const available = !offline && frame.phase === "battle" && selected.length > 0;
  const own = frame.units.filter(unit => unit.side === room.side);
  const commands = (event: PointerEvent<HTMLCanvasElement>) => {
    if (![0, 2].includes(event.button)) return;
    const view = mapView(event.currentTarget, room.settings.size, camera.current);
    const point = view.point(event.clientX, event.clientY);
    const hit = closest(frame.units.filter(unit => unit.alive), point, 3);
    if (event.button === 0 && hit?.side === room.side) {
      setPicked(event.shiftKey ? picked.includes(hit.id) ? picked.filter(id => id !== hit.id) : [...picked, hit.id] : [hit.id]);
      setMode("order");
      return;
    }
    if (!available) return;
    const { width, height } = dimensions(room.settings.size);
    const destination = { x: clamp(point.x, 2, width - 2), y: clamp(point.y, 2, height - 2) };
    if (mode === "charge" || mode === "bayonet") {
      if (!hit || hit.side === room.side) return;
      issue({ type: mode, ids: selected, target: hit.id });
    } else if (mode === "withdraw") issue({ type: "withdraw", ids: selected, point: destination });
    else issue({ type: "order", ids: selected, point: destination,
      ...(hit && hit.side !== room.side ? { target: hit.id } : {}), queue: event.shiftKey });
    setMode("order");
  };
  const zoom = (amount: number) => {
    const { width, height } = dimensions(room.settings.size);
    const center = { x: width / 2, y: height / 2 };
    camera.current = zoomCamera(camera.current, amount, center, center);
  };
  return <section className="online-battle">
    <div className="online-battle-bar"><strong>{maps[room.settings.map]}</strong>
      <span>Battle time {Math.floor(frame.tick / 5)}s</span>
      <span className="blue">Blue {Math.floor(frame.control.blue / 5)}/{holdSeconds(room.settings.size)}s</span>
      <span className="red">Red {Math.floor(frame.control.red / 5)}/{holdSeconds(room.settings.size)}s</span>
      <span>Objective {frame.objective ? frame.objective + " holds" : "contested or open"}</span></div>
    <canvas aria-label="Multiplayer battlefield" ref={canvas} onContextMenu={event => event.preventDefault()} onPointerUp={commands} />
    <div className="online-buttons"><button onClick={() => zoom(1.2)} aria-label="Zoom in">+</button>
      <button onClick={() => zoom(1 / 1.2)} aria-label="Zoom out">−</button><button onClick={() => { camera.current = { x: 0, y: 0, zoom: 1 }; }}>Fit</button>
      <button onClick={() => { setPicked(own.filter(unit => unit.alive && !unit.routing).map(unit => unit.id)); setMode("order"); }}>Select all</button>
      <button disabled={!available || !selected.every(id => mounted(frame.units[id].kind))} aria-pressed={mode === "charge"}
        onClick={() => setMode(mode === "charge" ? "order" : "charge")}>Charge</button>
      <button disabled={!available || !selected.every(id => ["line", "elite"].includes(frame.units[id].kind))} aria-pressed={mode === "bayonet"}
        onClick={() => setMode(mode === "bayonet" ? "order" : "bayonet")}>Bayonet</button>
      <button disabled={!available} aria-pressed={mode === "withdraw"} onClick={() => setMode(mode === "withdraw" ? "order" : "withdraw")}>Withdraw</button>
      <button disabled={!available} onClick={() => issue({ type: "hold", ids: selected })}>Hold</button>
      <button disabled={!available || !selected.every(id => ["line", "elite"].includes(frame.units[id].kind))}
        onClick={() => issue({ type: "formation", ids: selected, formation: "column" })}>Column</button>
    </div>
    <p>{mode === "charge" || mode === "bayonet" ? "Choose an enemy formation." : mode === "withdraw" ? "Choose a withdrawal destination." :
      "Select a regiment, then click or tap ground to move, or an enemy to attack. Shift-click selects more formations."}</p>
    <div className="online-roster">{own.map(unit => <button key={unit.id} className={room.side} disabled={!unit.alive || unit.routing}
      aria-pressed={selected.includes(unit.id)} onClick={event => {
        setPicked(event.shiftKey ? picked.includes(unit.id) ? picked.filter(id => id !== unit.id) : [...picked, unit.id] : [unit.id]);
        setMode("order");
      }}>{catalog[unit.kind].name}<small>{unit.alive} fit · {Math.round(unit.morale)} morale</small></button>)}</div>
  </section>;
}

createRoot(document.getElementById("root")!).render(<Online />);
