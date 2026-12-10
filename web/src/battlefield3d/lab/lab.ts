// Development lab for the 3D battlefield (not part of any production build input). Runs an
// authoritative Session exactly as the live game does and renders it with the 3D view.
// Query: size=4|8|15|25 map=crossroads|orchard archetype=<generator archetype> seed=N
//        quality=low|medium|high mode=classic|multiple advance=1 (blue advances) t=<seconds to pre-run>
// window.__lab exposes the view and session for Playwright captures.
import { budgetFor, draft, type Size } from "../../gameplay/catalog";
import { archetypes, type Archetype } from "../../gameplay/battlefield-generator";
import { centerOf, stepSeconds, type Setup } from "../../gameplay/field";
import { effectLimit, effectWindow } from "../../gameplay/effects";
import { coordinatedCommander, stableMovement, version5, type BattleMode } from "../../gameplay/rules-v5";
import { Session } from "../../gameplay/session";
import { createBattlefield3D } from "../index";
import type { Quality } from "../types";

const query = new URLSearchParams(location.search);
const size = (Number(query.get("size")) || 8) as Size;
const archetype = query.get("archetype") as Archetype | null;
const setup: Setup = {
  size, budget: budgetFor(size), blue: draft("Vanguard", size), red: draft("Bulwark", size), difficulty: "Officer",
  map: (query.get("map") as Setup["map"]) ?? "crossroads", doctrine: "balanced", commander: coordinatedCommander, movement: stableMovement,
  ...(archetype && archetypes.includes(archetype) ? { generated: { seed: Number(query.get("seed") ?? 7), archetype } } : {}),
  mode: (query.get("mode") as BattleMode | null) ?? "classic",
  blueFaction: (query.get("blueFaction") as Setup["blueFaction"]) ?? "france", redFaction: (query.get("redFaction") as Setup["redFaction"]) ?? "britain",
};
const session = new Session(setup, version5);
const canvas = document.getElementById("view") as HTMLCanvasElement;
const view = createBattlefield3D(canvas, { setup: { ...setup }, quality: (query.get("quality") as Quality) ?? "high", multiple: setup.mode === "multiple" });
const info = document.getElementById("info")!;
let running = query.get("paused") !== "1";
let pace = Number(query.get("pace") ?? 1);

function begin() {
  if (session.field.frame.phase !== "deploy") return;
  session.issue({ type: "begin" });
  if (query.get("advance") !== "0") {
    const center = centerOf(size);
    const blue = session.field.frame.units.filter(unit => unit.side === "blue").map(unit => unit.id);
    session.issue({ type: "order", ids: blue, point: { x: center.x + 4, y: center.y } });
  }
}
if (query.get("deploy") !== "1") begin();
/** Runs the authoritative simulation forward by whole seconds (deterministic). */
function advance(seconds: number) {
  begin();
  for (let t = 0; t < seconds; t += stepSeconds) session.update(stepSeconds, 1);
}
const pre = Number(query.get("t") ?? 0);
if (pre > 0) advance(pre);

const selected: number[] = [];
function recent(tick: number) {
  const events = session.recording.events;
  let end = events.length;
  while (end > 0 && events[end - 1].tick > tick) end--;
  let first = end;
  while (first > Math.max(0, end - effectLimit) && events[first - 1].tick >= tick - effectWindow) first--;
  return events.slice(first, end);
}
let last = performance.now(), frames = 0, fpsStart = last, fps = 0;
const times: number[] = [];
function loop(now: number) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (running && session.field.frame.phase !== "result") session.update(dt, pace);
  const tick = session.tick, frame = session.view;
  const start = performance.now();
  view.render(frame, tick, recent(tick), { selected, liveOrders: session.field.frame.units });
  times.push(performance.now() - start);
  if (times.length > 240) times.shift();
  frames++;
  if (now - fpsStart > 1000) { fps = frames * 1000 / (now - fpsStart); frames = 0; fpsStart = now; }
  if (frames % 15 === 0) {
    const sorted = [...times].sort((a, b) => a - b);
    info.textContent = `tick ${tick.toFixed(1)} ${frame.phase}  fps ${fps.toFixed(0)}  cpu p50 ${sorted[sorted.length >> 1]?.toFixed(2)} ms\n${JSON.stringify(view.stats())}`;
  }
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

// Simple controls: left-drag pan, right-drag rotate/tilt, wheel zoom, click selects, Q/E rotate.
let drag: { x: number; y: number; button: number } | undefined;
canvas.addEventListener("contextmenu", event => event.preventDefault());
canvas.addEventListener("pointerdown", event => { drag = { x: event.clientX, y: event.clientY, button: event.button }; canvas.setPointerCapture(event.pointerId); });
canvas.addEventListener("pointermove", event => {
  if (!drag) return;
  const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
  if (drag.button === 2) { view.rotate(dx * .005); view.tilt(dy * .004); } else view.panPixels(dx, dy);
  drag.x = event.clientX; drag.y = event.clientY;
});
canvas.addEventListener("pointerup", () => { drag = undefined; });
canvas.addEventListener("wheel", event => { event.preventDefault(); view.zoomAt(event.deltaY < 0 ? 1.15 : 1 / 1.15, event.clientX, event.clientY); }, { passive: false });
addEventListener("keydown", event => {
  if (event.key === "q") view.rotate(-.12);
  if (event.key === "e") view.rotate(.12);
  if (event.key === " ") running = !running;
  if (event.key === "1") view.preset("overhead");
  if (event.key === "2") view.preset("angled");
  if (event.key === "3") view.preset("ground");
  if (event.key === "0") view.preset("reset");
});

declare global { interface Window { __lab?: unknown } }
window.__lab = { view, session, setup, advance, select: (ids: number[]) => { selected.splice(0, selected.length, ...ids); },
  pause: (value = true) => { running = !value; }, setPace: (value: number) => { pace = value; } };
