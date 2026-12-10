// Hover/focus tooltip for the campaign map. It keeps its own state and is driven through an api ref,
// so pointer movement repositions one absolutely placed element without re-rendering the map.
import { memo, useImperativeHandle, useLayoutEffect, useRef, useState, type ReactNode, type Ref, type RefObject } from "react";

export type TooltipApi = {
  /** Show the tooltip for `id`, anchored at a viewport (client) point. */
  show(id: string, clientX: number, clientY: number): void;
  move(clientX: number, clientY: number): void;
  hide(id?: string): void;
};

export type MapTooltipProps = {
  api: Ref<TooltipApi>;
  /** Positioned element the tooltip is placed in; it flips to stay inside it. */
  host: RefObject<HTMLElement | null>;
  render(id: string): ReactNode;
};

const gap = 14;

export const MapTooltip = memo(function MapTooltip({ api, host, render }: MapTooltipProps) {
  const [shown, setShown] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const at = useRef({ x: 0, y: 0 });

  const place = () => {
    const el = box.current, frame = host.current;
    if (!el || !frame) return;
    const r = frame.getBoundingClientRect();
    const x = at.current.x - r.left + frame.scrollLeft, y = at.current.y - r.top + frame.scrollTop;
    const w = el.offsetWidth, h = el.offsetHeight;
    const maxX = frame.scrollLeft + frame.clientWidth, maxY = frame.scrollTop + frame.clientHeight;
    let left = x + gap, top = y + gap;
    if (left + w > maxX) left = x - gap - w;
    if (top + h > maxY) top = y - gap - h;
    left = Math.max(frame.scrollLeft + 4, left);
    top = Math.max(frame.scrollTop + 4, top);
    el.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
  };

  useImperativeHandle(api, () => ({
    show(id, clientX, clientY) { at.current = { x: clientX, y: clientY }; setShown(id); place(); },
    move(clientX, clientY) { at.current = { x: clientX, y: clientY }; place(); },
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
