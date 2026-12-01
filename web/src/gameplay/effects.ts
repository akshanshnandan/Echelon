import { centerOf, clamp, type Event, type Frame, type Point, type Setup, type Side } from "./field";
import type { Camera } from "./map";

export const fallenLimit = 168;
export const effectWindow = 36;
export const effectLimit = 38;
export type Fallen = Point & { tick: number; side: Side; angle: number };

export function noise(seed: number) {
  const mixed = Math.imul(Math.imul(seed ^ (seed >>> 16), 0x45d9f3b) ^ (seed << 7), 0x45d9f3b);
  return ((mixed ^ (mixed >>> 16)) >>> 0) / 4294967296;
}

export class FallenField {
  private next = 0;
  private marks: Fallen[] = [];

  update(events: readonly Event[], frames: readonly Frame[], tick: number) {
    while (this.next < events.length && events[this.next].tick <= tick && this.marks.length < fallenLimit) {
      const event = events[this.next++];
      if (!event.killed || event.killed < 0 || event.target === undefined) continue;
      const target = frames[event.tick]?.units[event.target];
      if (!target) continue;
      const count = Math.min(3, Math.ceil(event.killed / 8));
      for (let i = 0; i < count && this.marks.length < fallenLimit; i++) {
        const seed = event.id * 16 + i * 4;
        this.marks.push({ tick: event.tick, side: target.side,
          x: target.x + (noise(seed + 1) - .5) * 2.7,
          y: target.y + (noise(seed + 2) - .5) * 2.7,
          angle: target.facing + (noise(seed + 3) - .5) * Math.PI });
      }
    }
    let low = 0, high = this.marks.length;
    while (low < high) {
      const mid = (low + high) >>> 1;
      if (this.marks[mid].tick <= tick) low = mid + 1;
      else high = mid;
    }
    return this.marks.slice(0, low);
  }
}

export function cinematicTarget(size: Setup["size"], frame: Frame, recent: readonly Event[]): Camera {
  const center = centerOf(size);
  const cut = [...recent].reverse();
  const action = cut.find(event => event.type === "route" || event.type === "destroyed")
    ?? cut.find(event => event.type === "cannon" || event.type === "charge" || event.type === "volley");
  const target = action?.target === undefined ? undefined : frame.units[action.target];
  const point = action?.point;
  const focus = point && target ? { x: (point.x + target.x * 2) / 3, y: (point.y + target.y * 2) / 3 } : point ?? center;
  const zoom = !action ? 1.14 : action.type === "route" || action.type === "destroyed" ? 2.18 : 1.8;
  return { x: clamp(center.x - focus.x, -center.x * .48, center.x * .48),
    y: clamp(center.y - focus.y, -center.y * .48, center.y * .48), zoom };
}
