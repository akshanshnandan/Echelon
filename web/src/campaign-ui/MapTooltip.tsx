// Hover/focus tooltip for the campaign map. It keeps its own state and is driven through an api ref,
// so hovering a province places one absolutely positioned element without re-rendering the map.
// The tooltip stands beside the province it describes, never over it, so the province's own name,
// settlement and standards stay visible while the details are read.
import { memo, useImperativeHandle, useLayoutEffect, useRef, useState, type ReactNode, type Ref, type RefObject } from "react";

/** A viewport (client) rectangle, as returned by getBoundingClientRect. */
export type ClientRect = { left: number; top: number; right: number; bottom: number };

export type TooltipApi = {
  /** Show the tooltip for `id` beside `rect`, the province's on-screen bounds. */
  show(id: string, rect: ClientRect): void;
  hide(id?: string): void;
};

export type MapTooltipProps = {
  api: Ref<TooltipApi>;
  /** Positioned, scrolling element the tooltip is placed in; it stays inside its visible area. */
  host: RefObject<HTMLElement | null>;
  render(id: string): ReactNode;
};

const gap = 10;
const edge = 4;

/**
 * Where to put a w×h box next to `anchor` inside `view` (all in the same coordinates): right of the
 * anchor if it fits, else left, else below, else above; failing all four, the side with the most room.
 * The result is clamped inside the view.
 */
export function placeBeside(anchor: ClientRect, w: number, h: number, view: ClientRect): { left: number; top: number; side: "right" | "left" | "below" | "above" } {
  const clampX = (x: number) => Math.max(view.left + edge, Math.min(x, view.right - edge - w));
  const clampY = (y: number) => Math.max(view.top + edge, Math.min(y, view.bottom - edge - h));
  const midY = clampY((anchor.top + anchor.bottom) / 2 - h / 2), midX = clampX((anchor.left + anchor.right) / 2 - w / 2);
  const room = {
    right: view.right - edge - (anchor.right + gap),
    left: anchor.left - gap - (view.left + edge),
    below: view.bottom - edge - (anchor.bottom + gap),
    above: anchor.top - gap - (view.top + edge),
  };
  if (room.right >= w) return { left: anchor.right + gap, top: midY, side: "right" };
  if (room.left >= w) return { left: anchor.left - gap - w, top: midY, side: "left" };
  if (room.below >= h) return { left: midX, top: anchor.bottom + gap, side: "below" };
  if (room.above >= h) return { left: midX, top: anchor.top - gap - h, side: "above" };
  const side = (Object.keys(room) as (keyof typeof room)[]).reduce((a, b) => (room[b] > room[a] ? b : a));
  if (side === "right") return { left: clampX(anchor.right + gap), top: midY, side };
  if (side === "left") return { left: clampX(anchor.left - gap - w), top: midY, side };
  if (side === "below") return { left: midX, top: clampY(anchor.bottom + gap), side };
  return { left: midX, top: clampY(anchor.top - gap - h), side };
}

export const MapTooltip = memo(function MapTooltip({ api, host, render }: MapTooltipProps) {
  const [shown, setShown] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const anchor = useRef<ClientRect>({ left: 0, top: 0, right: 0, bottom: 0 });

  const place = () => {
    const el = box.current, frame = host.current;
    if (!el || !frame) return;
    const r = frame.getBoundingClientRect();
    // Work in the host's scrolled content coordinates, where the tooltip is positioned.
    const toLocal = (x: number, y: number) => [x - r.left + frame.scrollLeft, y - r.top + frame.scrollTop] as const;
    const [l, t] = toLocal(anchor.current.left, anchor.current.top);
    const [rr, b] = toLocal(anchor.current.right, anchor.current.bottom);
    const view = { left: frame.scrollLeft, top: frame.scrollTop, right: frame.scrollLeft + frame.clientWidth, bottom: frame.scrollTop + frame.clientHeight };
    const spot = placeBeside({ left: l, top: t, right: rr, bottom: b }, el.offsetWidth, el.offsetHeight, view);
    el.dataset.side = spot.side;
    el.style.transform = `translate(${Math.round(spot.left)}px, ${Math.round(spot.top)}px)`;
  };

  useImperativeHandle(api, () => ({
    show(id, rect) { anchor.current = { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom }; setShown(id); place(); },
    hide(id) { setShown(current => (id === undefined || current === id ? null : current)); },
  }));

  useLayoutEffect(place, [shown]);

  if (shown === null) return null;
  return (
    <div ref={box} className="cmp-tooltip" role="tooltip" id="cmp-map-tooltip">
      {render(shown)}
    </div>
  );
});
