import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import type { Command, Credentials, RoomView } from "./protocol";
import { analyticsConsent, configureAnalytics, track } from "../analytics";
import { getConfig } from "../api";
import { OnlineBattle } from "./OnlineBattle";
import { OnlineLobby } from "./OnlineLobby";
import { RoomSocket, socketUrl } from "./socket-client";
import "../headquarters.css";
import "../gameplay/player.css";
import "../gameplay/battle.css";
import "../gameplay/recruitment.css";
import "./online.css";

const storage = "echelon-online-seat";
const seatLostMessage = "This seat is no longer valid. The room has closed or expired. Create or join a new room.";
const initialCode = new URLSearchParams(location.search).get("room")?.toUpperCase() ?? "";
// [B] Opt-in WebSocket push (`?transport=ws`); falls back to HTTP polling when the server lacks it.
const socketWanted = new URLSearchParams(location.search).get("transport") === "ws";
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
  if (!response.ok) throw Object.assign(Error(data.error ?? "Multiplayer request failed"), { status: response.status });
  return data as T;
}

function Online() {
  const [credentials, setCredentials] = useState(savedSeat);
  const [joinCode, setJoinCode] = useState(initialCode);
  const [room, setRoom] = useState<RoomView>();
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [offline, setOffline] = useState(false);
  // [B] Terminal state: the room expired or this browser's seat token is no longer valid (HTTP 403/404,
  // WebSocket close 4403/4404). Retrying cannot help, so stop and say so instead of "Reconnecting…".
  const [lost, setLost] = useState("");
  const generation = useRef(0);
  const completed = useRef(new Set<number>());
  const socket = useRef<RoomSocket | undefined>(undefined);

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
    setLost("");
    setNotice("");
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
      } catch (error) {
        const status = (error as { status?: number }).status;
        if (status === 403 || status === 404) { if (!stopped) setLost(seatLostMessage); return; }
        if (!stopped && revision === generation.current) setOffline(true);
        interval = 1000;
      }
      if (!stopped) timer = window.setTimeout(refresh, interval);
    }
    if (!socketWanted) void refresh();
    else socket.current = new RoomSocket(credentials, socketUrl(credentials.code, location), {
      view: state => { if (!stopped) { setRoom(state); setOffline(false); } },
      status: (status, detail) => {
        if (stopped) return;
        if (status === "closed" && detail === "seat") { setLost(seatLostMessage); return; }
        if (status === "reconnecting" || status === "closed") setOffline(true);
        if (status === "fallback") { socket.current = undefined; void refresh(); }
      },
    }).start();
    return () => { stopped = true; clearTimeout(timer); socket.current?.stop(); socket.current = undefined; };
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
  /** Sends a room action. Resolves to the server's error message, or null when it was accepted. */
  async function act(body: unknown): Promise<string | null> {
    if (!credentials) return "You are not seated in a room.";
    const revision = ++generation.current;
    setNotice("");
    try {
      if (socket.current?.open) {
        await socket.current.act(body);
        if ((body as {type?: string}).type === "start" && room) onlineTrack("multiplayer_match_started", {
          battle_size: room.settings.size, map: room.settings.map,
        });
        return null;
      }
      const state = await api<RoomView>(credentials.code + "/action", credentials, body);
      if (revision === generation.current) setRoom(state);
      if ((body as {type?: string}).type === "start") onlineTrack("multiplayer_match_started", {
        battle_size: state.settings.size, map: state.settings.map,
      });
      return null;
    } catch (error) { return (error as Error).message; }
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
  async function copyInvite(href: string) {
    try { await navigator.clipboard.writeText(href); setNotice("Invitation link copied. Send it to your opponent."); }
    catch { setNotice("Copy the invitation link below and send it to your opponent."); }
  }
  const invitation = new URL("multiplayer.html", location.href);
  if (room) invitation.searchParams.set("room", room.code);

  if (room?.match && !lost) return <OnlineBattle key={room.match.id} room={room} offline={offline}
    issue={(action: Command) => act({ type: "command", match: room.match!.id, action })}
    onDownload={() => void download()} onLobby={() => void act({ type: "lobby" })} onLeave={() => connect(null)} />;
  if (room && !lost) return <OnlineLobby key={room.code + room.settings.size} room={room} act={act} invitation={invitation.href}
    notice={offline ? "Connection lost. Reconnecting automatically…" : notice} onCopy={() => void copyInvite(invitation.href)}
    onLeave={() => connect(null)} />;

  return <main className="online">
    <header className="online-mast"><a className="site-wordmark" href="./" aria-label="Echelon home">Echelon</a>
      <nav aria-label="Echelon navigation"><a href="./field-command.html?v2preview=1&quick=1">Play</a><a href="./multiplayer.html" aria-current="page">Multiplayer</a>
        <a href="./experimental/battlefield/?arena=v2">AI Arena</a><a href="./?view=replays">Replays</a><a href="./?view=lab&tab=overview">Research</a></nav></header>
    <section className="online-landing" aria-labelledby="online-title">
      <div className="online-landing-copy">
        <p className="command-eyebrow">Private multiplayer</p>
        <h1 id="online-title">Private Multiplayer</h1>
        <p>Invite a friend and command opposing armies in real time. Each player recruits an army, then the battle begins on the same field.</p>
        <ol className="online-steps" aria-label="How it works">
          <li><b>I</b>Create a room and send the invitation.</li>
          <li><b>II</b>Both players recruit and mark ready.</li>
          <li><b>III</b>The host starts the battle.</li>
        </ol>
      </div>
      {!credentials ? <div className="online-entry">
        <section className="online-dispatch" aria-labelledby="online-host-title">
          <h2 id="online-host-title">Host a battle</h2>
          <p>You command Blue and choose the battlefield.</p>
          <button className="parchment-button parchment-button-primary parchment-button-large" disabled={busy} onClick={() => void enter("create")}>Create private room</button>
        </section>
        <form className="online-dispatch" aria-labelledby="online-join-title" onSubmit={event => { event.preventDefault(); void enter("join"); }}>
          <h2 id="online-join-title">Join a battle</h2>
          <label>Invitation code<input value={joinCode} maxLength={12} autoComplete="off" spellCheck={false} placeholder="12-character code"
            onChange={event => setJoinCode(event.target.value.toUpperCase())} /></label>
          <button className="parchment-button" disabled={busy || !/^[0-9A-F]{12}$/.test(joinCode.trim())}>Join room</button>
        </form>
      </div> : <div className="online-entry online-connecting">
        <p role="status">{lost || (offline ? "The room is unavailable. Reconnecting…" : "Connecting to your room…")}</p>
        <button className="parchment-button parchment-button-secondary" onClick={() => connect(null)}>Back to multiplayer</button>
      </div>}
      {notice && <p className="online-message" role="alert">{notice}</p>}
    </section>
  </main>;
}

createRoot(document.getElementById("root")!).render(<Online />);
