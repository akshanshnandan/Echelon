// [M-B4] Quick match and "Watch a battle" for the multiplayer landing page. Both render nothing unless
// the server enables them (MATCHMAKING.md), so the default page is unchanged. Style hooks for imperial-ui:
// .quick-match, .quick-match-status, .room-list, .room-list-row, .room-list-empty.
import { useEffect, useRef, useState } from "react";
import { sizes, type Size } from "../gameplay/catalog";
import type { Credentials, ListedRoom } from "./protocol";
import { listedRooms, quickAvailable, quickLabel, QuickSearch, roomLabel } from "./matchmaking";
import { spectatorLink } from "./presence";

export function QuickMatchPanel({ onMatched }: { onMatched: (seat: Credentials) => void }) {
  const [available, setAvailable] = useState(false);
  const [size, setSize] = useState<Size>(4);
  const [status, setStatus] = useState("");
  const [searching, setSearching] = useState(false);
  const search = useRef<QuickSearch | undefined>(undefined);
  useEffect(() => {
    let live = true;
    void quickAvailable().then(on => { if (live) setAvailable(on); });
    return () => { live = false; search.current?.cancel(); };
  }, []);
  if (!available) return null;

  function look() {
    search.current?.cancel();
    setSearching(true);
    setStatus("Joining the queue…");
    search.current = new QuickSearch(size, {
      waiting: state => setStatus(quickLabel(state)),
      matched: seat => { setSearching(false); setStatus(""); onMatched(seat); },
      failed: message => { setSearching(false); setStatus(message); },
    });
    void search.current.start();
  }
  function stop() {
    search.current?.cancel();
    search.current = undefined;
    setSearching(false);
    setStatus("");
  }

  return <section className="online-dispatch quick-match" aria-labelledby="quick-match-title">
    <h2 id="quick-match-title">Quick match</h2>
    <p>Play the next commander who is looking. You land in an ordinary battle room and recruit as usual.</p>
    <fieldset className="muster-choice"><legend>Army size</legend><div className="muster-segments">
      {sizes.map(option => <button key={option} type="button" aria-pressed={size === option} disabled={searching || size === option}
        onClick={() => setSize(option)}>{option} <small>regiments</small></button>)}
    </div></fieldset>
    {searching
      ? <button type="button" className="parchment-button parchment-button-secondary" onClick={stop}>Stop looking</button>
      : <button type="button" className="parchment-button" onClick={look}>Find an opponent</button>}
    <p className="quick-match-status" role="status">{status}</p>
  </section>;
}

export function BattleList({ href }: { href: string }) {
  const [rooms, setRooms] = useState<ListedRoom[] | null>(null);
  useEffect(() => {
    let live = true, timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = async () => {
      const list = await listedRooms();
      if (!live) return;
      setRooms(list);
      // A server without the list answers 404 once; there is no point asking again.
      if (list) timer = setTimeout(() => void refresh(), 10_000);
    };
    void refresh();
    return () => { live = false; clearTimeout(timer); };
  }, []);
  if (!rooms) return null;
  return <section className="online-dispatch room-list" aria-labelledby="room-list-title">
    <h2 id="room-list-title">Watch a battle</h2>
    <p>Public battles in progress. Spectators watch with a delay and cannot see either side's orders.</p>
    {rooms.length
      ? <ul>{rooms.map(room => <li key={room.code} className="room-list-row">
          <span>{roomLabel(room)}</span>
          {room.spectators < room.maxSpectators && <a className="parchment-button parchment-button-small" href={spectatorLink(room.code, href)}>Watch</a>}
        </li>)}</ul>
      : <p className="room-list-empty">No public battles right now. Quick-match battles appear here while they are fought.</p>}
  </section>;
}
