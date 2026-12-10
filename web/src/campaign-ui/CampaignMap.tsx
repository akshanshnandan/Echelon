// Parchment campaign map (M-D3). It draws the core's state over pre-generated organic geography
// (mapArt.ts) and reports clicks; it decides nothing. Everything that does not change during play is
// drawn in memoised layers, so hovering, selecting and plotting only touch the interactive layer.
import { memo, useCallback, useMemo, useRef, type KeyboardEvent, type MouseEvent, type FocusEvent } from "react";
import { scenarioById, world, type Army, type CampaignState, type NationId, type ProvinceDef, type ProvinceId, type Scenario } from "../campaign";
import { nationColours, type Point } from "./geometry";
import { nationName } from "./labels";
import { layout, mapArtFor, type MapArt } from "./mapArt";
import { MapTooltip, type TooltipApi } from "./MapTooltip";

export type CampaignMapProps = {
  state: CampaignState;
  player: NationId;
  selectedArmy: number | null;
  selectedProvince: ProvinceId | null;
  /** Route being drawn for the selected army (excluding its current province). */
  route: ProvinceId[];
  /** Routes already in the draft orders, by army id. */
  plannedRoutes: { army: number; path: ProvinceId[] }[];
  onProvince(id: ProvinceId): void;
  onArmy(id: number): void;
};

const activate = (fn: () => void) => (event: KeyboardEvent) => {
  if (event.key === "Enter" || event.key === " ") { event.preventDefault(); fn(); }
};
const f = (n: number) => Math.round(n * 100) / 100;
/** Draws a mark at layout.markScale around its own anchor. */
const scaleAbout = (x: number, y: number) => {
  const k = layout.markScale;
  return `matrix(${k} 0 0 ${k} ${f(x * (1 - k))} ${f(y * (1 - k))})`;
};

/** Strength pips on a standard: 3 at three quarters of paper strength or more, 2 at two fifths, else 1. */
export function strengthPips(army: Army): number {
  const full = army.regiments.reduce((sum, r) => sum + world.fullStrength(r.kind), 0) || 1;
  const ratio = world.armyStrength(army) / full;
  return ratio >= 0.75 ? 3 : ratio >= 0.4 ? 2 : 1;
}

/** A smooth hand-drawn route through province centres (Catmull-Rom), trimmed so the arrowhead stops short. */
export function routePath(points: Point[]): string {
  if (points.length < 2) return "";
  const pts = points.map(p => [...p] as Point);
  const trim = (from: Point, toward: Point, by: number) => {
    const dx = toward[0] - from[0], dy = toward[1] - from[1], len = Math.hypot(dx, dy) || 1;
    return [from[0] + (dx / len) * by, from[1] + (dy / len) * by] as Point;
  };
  pts[0] = trim(pts[0], pts[1], 1.6);
  pts[pts.length - 1] = trim(pts[pts.length - 1], pts[pts.length - 2], 2.2);
  if (pts.length === 2) {
    const [[ax, ay], [bx, by]] = pts;
    const bow = 0.12; // a gentle bow, like a quill stroke
    const cx = (ax + bx) / 2 - (by - ay) * bow, cy = (ay + by) / 2 + (bx - ax) * bow;
    return `M${f(ax)} ${f(ay)}Q${f(cx)} ${f(cy)} ${f(bx)} ${f(by)}`;
  }
  let d = `M${f(pts[0][0])} ${f(pts[0][1])}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
    const c1: Point = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2: Point = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += `C${f(c1[0])} ${f(c1[1])} ${f(c2[0])} ${f(c2[1])} ${f(p2[0])} ${f(p2[1])}`;
  }
  return d;
}

function Settlement({ at, size, fortress, capital, besieged }: { at: Point; size: number; fortress: number; capital: boolean; besieged: boolean }) {
  const [x, y] = at;
  return (
    <g className="cmp-settlement" aria-hidden="true" transform={scaleAbout(x, y)}>
      {fortress > 0 && (fortress === 2
        ? <path className="cmp-fort" d={`M${x} ${y - 3.4}l1.1 1.5h1.9l-.6 1.8l1.2 1.5l-1.9.4l-.6 1.8l-1.1-1.3l-1.1 1.3l-.6-1.8l-1.9-.4l1.2-1.5l-.6-1.8h1.9z`} />
        : <path className="cmp-fort" d={`M${x - 1.6} ${y + 1.8}v-3.2h.8v.8h.8v-.8h.8v.8h.8v-.8h.8v3.2z`} />)}
      {size > 0 && fortress === 0 && Array.from({ length: size }, (_, i) =>
        <path key={i} className="cmp-house" d={`M${x - 2.2 + i * 1.6} ${y + 1.6}v-1.8l.8-.9l.8.9v1.8z`} />)}
      {size > 0 && fortress > 0 && <circle className="cmp-house" cx={x} cy={y} r={0.55} />}
      {capital && <path className="cmp-crown" d={`M${x - 1.5} ${y - 4.2}l.5-1.4l.5.8l.5-1.2l.5 1.2l.5-.8l.5 1.4z`} />}
      {besieged && <circle className="cmp-siege" cx={x} cy={y} r={3.6} />}
    </g>
  );
}

/** An army standard: brass base, pole, swallowtail flag in the nation colour, and strength pips. */
const Standard = memo(function Standard({ army, x, y, colour, mine, selected, onArmy }: { army: Army; x: number; y: number; colour: string; mine: boolean; selected: boolean; onArmy(id: number): void }) {
  const onClick = () => onArmy(army.id);
  const full = army.regiments.reduce((sum, r) => sum + world.fullStrength(r.kind), 0);
  const label = `Army ${army.id}, ${army.regiments.length} regiments, strength ${world.armyStrength(army)} of ${full}`;
  const pips = strengthPips(army);
  const px = x - 1.7;
  return (
    <g className="cmp-standard" data-selected={selected || undefined} data-mine={mine || undefined} data-pips={pips} transform={scaleAbout(x, y)}
      role={mine ? "button" : "img"} tabIndex={mine ? 0 : undefined} aria-label={label} aria-pressed={mine ? selected : undefined}
      onClick={mine ? (e) => { e.stopPropagation(); onClick(); } : undefined}
      onKeyDown={mine ? activate(onClick) : undefined}>
      <title>{label}</title>
      {mine && <rect className="cmp-standard__hit" x={x - 3} y={y - 4.6} width={6.6} height={8.4} />}
      <ellipse className="cmp-standard__shadow" cx={x + 0.3} cy={y + 2.9} rx={2.6} ry={0.75} />
      <ellipse className="cmp-standard__base" cx={x} cy={y + 2.6} rx={2.4} ry={0.8} />
      <path className="cmp-standard__pole" d={`M${f(px)} ${f(y + 2.6)}V${f(y - 4.3)}`} />
      <path className="cmp-standard__flag" style={{ fill: colour }}
        d={`M${f(px)} ${f(y - 4)}h4.7l-1.2 1.6l1.2 1.6h-4.7z`} />
      <text className="cmp-standard__count" x={f(px + 2)} y={f(y - 2.35)}>{army.regiments.length}</text>
      {[0, 1, 2].map(i => (
        <circle key={i} className="cmp-pip" data-on={i < pips || undefined} cx={f(x - 0.95 + i * 0.95)} cy={f(y + 2.6)} r={0.32} />
      ))}
    </g>
  );
});

type MapEvents = {
  onProvince(id: ProvinceId): void;
  onArmy(id: number): void;
  enter(id: ProvinceId, target: Element): void;
  leave(id: ProvinceId): void;
};

type ProvinceHitsProps = { art: MapArt; labels: Map<ProvinceId, string>; colours: Record<NationId, string>; ownership: string; events: MapEvents };

/**
 * The provinces' invisible hit areas: the buttons, the hover tint and the tooltip triggers. They do not
 * depend on the selection (that is drawn by the highlight layer), so a click never re-renders them.
 */
const ProvinceHits = memo(function ProvinceHits({ art, labels, colours, ownership, events }: ProvinceHitsProps) {
  const owners = ownership.split(",") as NationId[];
  return (
    <g className="cmp-provinces">
      {art.provinces.map(({ id, d }, i) => (
        <g key={id} className="cmp-province" data-owner={owners[i]} data-province={id} role="button" tabIndex={0} aria-label={labels.get(id)}
          onClick={() => events.onProvince(id)} onKeyDown={activate(() => events.onProvince(id))}
          onMouseEnter={(e: MouseEvent) => events.enter(id, e.currentTarget)}
          onMouseLeave={() => events.leave(id)}
          onFocus={(e: FocusEvent) => events.enter(id, e.currentTarget)}
          onBlur={() => events.leave(id)}>
          <path className="cmp-province__hit" d={d} style={{ fill: colours[owners[i]] }} />
        </g>
      ))}
    </g>
  );
});

type StandardsProps = { placed: { army: Army; x: number; y: number }[]; colours: Record<NationId, string>; player: NationId; selectedArmy: number | null; onArmy(id: number): void };

const Standards = memo(function Standards({ placed, colours, player, selectedArmy, onArmy }: StandardsProps) {
  return (
    <g className="cmp-standards">
      {placed.map(({ army, x, y }) => (
        <Standard key={army.id} army={army} colour={colours[army.owner]} mine={army.owner === player} selected={army.id === selectedArmy}
          x={x} y={y} onArmy={onArmy} />
      ))}
    </g>
  );
});

/** Eight-point compass rose. The diagonal points use cos 45° written out, so no trigonometry runs. */
function Compass({ at: [x, y], r }: { at: Point; r: number }) {
  const s = r * 0.22, d = r * 0.55 * 0.7071, n = s * 0.7071;
  const points = [[0, -r], [0, r], [r, 0], [-r, 0]] as const;
  return (
    <g className="cmp-compass" aria-hidden="true">
      <circle className="cmp-compass__ring" cx={x} cy={y} r={r * 0.72} />
      <circle className="cmp-compass__ring" cx={x} cy={y} r={r * 0.62} />
      {[[d, -d], [d, d], [-d, d], [-d, -d]].map(([dx, dy], i) => (
        <path key={`d${i}`} className="cmp-compass__minor" d={`M${f(x)} ${f(y)}L${f(x + dx)} ${f(y + dy)}L${f(x + (dy ? n * Math.sign(dx) : 0))} ${f(y - n * Math.sign(dy))}Z`} />
      ))}
      {points.map(([dx, dy], i) => {
        const [lx, ly] = dx ? [0, s] : [s, 0];
        return (
          <g key={i}>
            <path className="cmp-compass__light" d={`M${f(x)} ${f(y)}L${f(x + dx)} ${f(y + dy)}L${f(x + lx)} ${f(y + ly)}Z`} />
            <path className="cmp-compass__dark" d={`M${f(x)} ${f(y)}L${f(x + dx)} ${f(y + dy)}L${f(x - lx)} ${f(y - ly)}Z`} />
          </g>
        );
      })}
      <text className="cmp-compass__n" x={x} y={y - r - 0.9}>N</text>
    </g>
  );
}

/** Ink that never changes during play: terrain, borders, rivers, coast, ridges and decoration. */
const StaticInk = memo(function StaticInk({ art }: { art: MapArt }) {
  return (
    <>
      <g className="cmp-deco cmp-terrain" aria-hidden="true">
        {art.provinces.map(p => p.fill && <path key={`f${p.id}`} className="cmp-glyph-fill" d={p.fill} />)}
        {art.provinces.map(p => <path key={`i${p.id}`} className="cmp-glyph-ink" d={p.ink} />)}
      </g>
      <g className="cmp-deco cmp-features" aria-hidden="true">
        {art.features.map((ft, i) => (
          <g key={i} className={`cmp-feature cmp-feature--${ft.kind}`}>
            <path className="cmp-feature__body" d={ft.d} />
            {ft.fill && <path className="cmp-feature__fill" d={ft.fill} />}
            <path className="cmp-feature__ink" d={ft.ink} />
          </g>
        ))}
      </g>
      <g className="cmp-deco cmp-edges" aria-hidden="true">
        {art.edges.map(e => <path key={e.between.join("-")} className="cmp-edge" d={e.d} />)}
      </g>
    </>
  );
});

const UpperInk = memo(function UpperInk({ art }: { art: MapArt }) {
  return (
    <>
      <g className="cmp-deco cmp-rivers" aria-hidden="true">
        {art.rivers.map(river => river.segments.map((d, i) => {
          const w = 0.45 + (0.6 * i) / Math.max(1, river.segments.length - 1);
          return (
            <g key={`${river.name}${i}`}>
              <path className="cmp-river__bank" d={d} style={{ strokeWidth: w + 0.7 }} />
              <path className="cmp-river" d={d} style={{ strokeWidth: w }} />
            </g>
          );
        }))}
        {/* Estuaries are clipped to the land, so each mouth ends on the coast's ink line. */}
        <clipPath id="cmp-clip-land"><path d={art.land} /></clipPath>
        {art.rivers.map(river => river.mouth && (
          <g key={`${river.name}-mouth`} className="cmp-estuary" clipPath="url(#cmp-clip-land)">
            <path className="cmp-estuary__water" d={river.mouth.fill} />
            <path className="cmp-estuary__banks" d={river.mouth.banks} />
          </g>
        ))}
      </g>
      <g className="cmp-deco cmp-coast" aria-hidden="true">
        <path className="cmp-coast__bleed" d={art.land} />
        <path className="cmp-coast__ink" d={art.land} />
      </g>
      <g className="cmp-deco cmp-ridges" aria-hidden="true">
        {art.barriers.map(b => (
          <g key={b.between.join("-")}>
            <path className="cmp-ridge__shade" d={b.shade} />
            <path className="cmp-ridge" d={b.ridge} />
          </g>
        ))}
      </g>
    </>
  );
});

const Labels = memo(function Labels({ art, scenario }: { art: MapArt; scenario: Scenario }) {
  return (
    <g className="cmp-deco cmp-labels" aria-hidden="true">
      {art.provinces.map(p => {
        const name = scenario.provinces.find(d => d.id === p.id)!.name;
        const font = layout.labelFont(name);
        const lines = layout.labelLines(name);
        return (
          <text key={p.id} className="cmp-label" x={p.centre[0]} y={f(p.centre[1] + layout.labelY)} style={{ fontSize: `${f(font)}px` }}>
            {lines.length === 1 ? name : lines.map((text, i) => (
              <tspan key={i} x={p.centre[0]} dy={i ? f(layout.lineStep(font)) : 0}>{text}</tspan>
            ))}
          </text>
        );
      })}
      {art.seaLabels.map(s => (
        <text key={s.text} className="cmp-sea-label" style={{ fontSize: `${s.size}px` }} transform={`translate(${s.at[0]} ${s.at[1]}) rotate(${s.rotate})`}>{s.text}</text>
      ))}
    </g>
  );
});

function Cartouche({ box: { x, y, w, h }, title, turn }: { box: MapArt["cartouche"]; title: string; turn: number }) {
  return (
    <g className="cmp-deco cmp-cartouche" aria-hidden="true">
      <path className="cmp-cartouche__scroll" d={`M${x} ${y + 1.5}q0-1.5 1.5-1.5h${w - 3}q1.5 0 1.5 1.5v${h - 3}q0 1.5-1.5 1.5h${-(w - 3)}q-1.5 0-1.5-1.5z`} />
      <rect className="cmp-cartouche__rule" x={x + 1.1} y={y + 1.1} width={w - 2.2} height={h - 2.2} />
      <text className="cmp-cartouche__title" x={x + w / 2} y={y + h * 0.52}>{title}</text>
      <text className="cmp-cartouche__sub" x={x + w / 2} y={y + h * 0.8}>The realms · turn {turn}</text>
    </g>
  );
}

export function CampaignMap({ state, player, selectedArmy, selectedProvince, route, plannedRoutes, onProvince, onArmy }: CampaignMapProps) {
  const scenario = scenarioById(state.scenarioId);
  const art = useMemo(() => mapArtFor(scenario), [scenario]);
  const colours = useMemo(() => nationColours(scenario), [scenario]);
  const defs = useMemo(() => new Map(scenario.provinces.map(p => [p.id, p] as const)), [scenario]);
  const centres = useMemo(() => new Map(art.provinces.map(p => [p.id, p.centre] as const)), [art]);
  const tip = useRef<TooltipApi>(null);
  const host = useRef<HTMLDivElement>(null);
  const selected = state.armies.find(a => a.id === selectedArmy);
  const centre = (id: ProvinceId) => centres.get(id)!;
  const [vx, vy, vw, vh] = art.viewBox;
  const viewBox = `${vx} ${vy} ${vw} ${vh}`;
  const owner = (id: ProvinceId) => world.ownerOf(state, id)!;

  // The ground layer is redrawn only when a province changes hands or a siege starts or ends.
  const ownership = art.provinces.map(p => owner(p.id)).join(",");
  const sieges = art.provinces.filter(p => world.besieged(state, p.id)).map(p => p.id).join(",");

  const describe = useCallback((id: ProvinceId) => {
    const def = defs.get(id)!;
    const held = owner(id);
    const siege = state.provinces.find(p => p.id === id)?.siege;
    const armies = world.armiesAt(state, id).sort((a, b) => a.id - b.id);
    return (
      <>
        <strong className="cmp-tooltip__name">{def.name}</strong>
        <span className="cmp-tooltip__owner"><span className="cmp-swatch" style={{ background: colours[held] }} aria-hidden="true" />{nationName(state, held)}</span>
        <dl className="cmp-tooltip__facts">
          <dt>Terrain</dt><dd>{def.terrain} · move cost {world.terrainCost[def.terrain]}</dd>
          <dt>Income</dt><dd>{world.provinceIncome(state, id)} gold a turn</dd>
          {def.city && <><dt>City</dt><dd>{def.city.name} (size {def.city.size})</dd></>}
          {def.fortress > 0 && <><dt>Defences</dt><dd>{def.fortress === 2 ? "Fortress" : "Fort"}</dd></>}
          {siege && <><dt>Siege</dt><dd>Besieged by {nationName(state, siege.by)}, progress {siege.progress}</dd></>}
          <dt>Armies</dt><dd>{armies.length ? armies.map(a => `Army ${a.id} (${nationName(state, a.owner)}, ${world.armyStrength(a)})`).join("; ") : "None"}</dd>
        </dl>
      </>
    );
  }, [state, defs, colours]);

  // Accessible names and standard placements change only with the campaign state, not with selection.
  const provinceLabels = useMemo(() => new Map(art.provinces.map(shape => {
    const p = defs.get(shape.id)!;
    const held = world.ownerOf(state, shape.id)!;
    return [shape.id, `${p.name}, held by ${nationName(state, held)}, ${p.terrain}${p.city ? `, city of ${p.city.name}` : ""}` +
      `${p.fortress ? (p.fortress === 2 ? ", fortress" : ", fort") : ""}${world.besieged(state, shape.id) ? ", under siege" : ""}`] as const;
  })), [art, defs, state]);
  const placed = useMemo(() => scenario.provinces.flatMap((p: ProvinceDef) => {
    const here = world.armiesAt(state, p.id).sort((x, y) => x.id - y.id);
    const xs = layout.tokenX(here.length);
    const [cx, cy] = centres.get(p.id)!;
    return here.map((army, i) => ({ army, x: f(cx + xs[i]), y: f(cy + layout.tokenY) }));
  }), [scenario, state, centres]);

  // Stable handlers, so memoised provinces and standards re-render only when their own props change.
  const latest = useRef({ onProvince, onArmy });
  latest.current = { onProvince, onArmy };
  const events = useMemo<MapEvents>(() => ({
    onProvince: id => latest.current.onProvince(id),
    onArmy: id => latest.current.onArmy(id),
    // The tooltip stands beside the province's on-screen bounds, so it never hides the province itself.
    enter: (id, target) => tip.current?.show(id, target.getBoundingClientRect()),
    leave: id => tip.current?.hide(id),
  }), []);
  const routePoints = (from: ProvinceId, path: ProvinceId[]) => [from, ...path].map(centre);

  // Four stacked SVGs share one viewBox, each on its own compositor layer (see .cmp-layer):
  //   base (sea, land, paper filters) · ground (washes, terrain, borders, rivers, settlements)
  //   · interactive (province hit areas, highlights, routes, standards) · top (labels, cartouche, frame).
  // Hovering, selecting and plotting repaint only the sparse interactive layer.
  // On phones the map keeps a legible scale and pans sideways inside .cmp-mapscroll instead of shrinking labels.
  return (
    <>
    <div className="cmp-mapscroll" role="region" aria-label="Map viewport" tabIndex={0} ref={host}>
      <div className="cmp-mapstack">
        <BaseLayer art={art} viewBox={viewBox} />
        <GroundLayer art={art} scenario={scenario} viewBox={viewBox} colours={colours} ownership={ownership} sieges={sieges} />
        <svg className="cmp-map cmp-layer" viewBox={viewBox} role="group" aria-label="Campaign map" preserveAspectRatio="xMidYMid meet">
          <defs>
            <marker id="cmp-arrow" viewBox="0 0 6 6" refX="4.6" refY="3" markerWidth="3.4" markerHeight="3.4" orient="auto-start-reverse">
              <path d="M0 .4L6 3L0 5.6L1.4 3z" className="cmp-arrowhead" />
            </marker>
            <marker id="cmp-arrow-ink" viewBox="0 0 6 6" refX="4.6" refY="3" markerWidth="3.4" markerHeight="3.4" orient="auto-start-reverse">
              <path d="M0 .4L6 3L0 5.6L1.4 3z" className="cmp-arrowhead cmp-arrowhead--ink" />
            </marker>
          </defs>

          <ProvinceHits art={art} labels={provinceLabels} colours={colours} ownership={ownership} events={events} />

          <g className="cmp-deco cmp-highlights" aria-hidden="true">
            {route.map(id => <path key={id} className="cmp-highlight cmp-highlight--route" d={art.provinces.find(p => p.id === id)!.d} />)}
            {selectedProvince && <path className="cmp-highlight" data-testid="cmp-selected-outline" d={art.provinces.find(p => p.id === selectedProvince)!.d} />}
          </g>

          <g className="cmp-deco cmp-routes" aria-hidden="true">
            {plannedRoutes.map(r => {
              const army = state.armies.find(a => a.id === r.army);
              return army && <path key={r.army} className="cmp-route cmp-route--planned" d={routePath(routePoints(army.location, r.path))} markerEnd="url(#cmp-arrow-ink)" />;
            })}
            {selected && route.length > 0 && (
              <path className="cmp-route" data-testid="cmp-selected-route" d={routePath(routePoints(selected.location, route))} markerEnd="url(#cmp-arrow)" />
            )}
          </g>

          <Standards placed={placed} colours={colours} player={player} selectedArmy={selectedArmy} onArmy={events.onArmy} />
        </svg>
        <TopLayer art={art} scenario={scenario} viewBox={viewBox} turn={state.turn} />
      </div>
      <MapTooltip api={tip} host={host} render={describe} />
    </div>
    <p className="cmp-maphint">Swipe sideways to pan the map.</p>
    </>
  );
}

/** Sea, waterlines, land and paper grain: drawn once, so no interaction ever re-runs the filters. */
const BaseLayer = memo(function BaseLayer({ art, viewBox }: { art: MapArt; viewBox: string }) {
  const [vx, vy, vw, vh] = art.viewBox;
  return (
    <svg className="cmp-map--base cmp-layer" viewBox={viewBox} aria-hidden="true" focusable="false" preserveAspectRatio="xMidYMid meet">
      <defs>
        <filter id="cmp-fibres" x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.75" numOctaves="3" seed="11" result="noise" />
          <feColorMatrix in="noise" type="matrix" values="0 0 0 0 0.33  0 0 0 0 0.23  0 0 0 0 0.13  0 0 0 0.3 0" result="grain" />
          <feComposite in="grain" in2="SourceGraphic" operator="in" result="clipped" />
          <feBlend in="clipped" in2="SourceGraphic" mode="multiply" />
        </filter>
        <filter id="cmp-wash" x="-5%" y="-5%" width="110%" height="110%">
          <feTurbulence type="fractalNoise" baseFrequency="0.06" numOctaves="2" seed="3" result="blot" />
          <feDisplacementMap in="SourceGraphic" in2="blot" scale="1.6" />
        </filter>
      </defs>
      <g filter="url(#cmp-fibres)">
        <rect className="cmp-sea" x={vx} y={vy} width={vw} height={vh} />
        <path className="cmp-waterline cmp-waterline--3" d={art.land} />
        <path className="cmp-waterline cmp-waterline--2" d={art.land} />
        <path className="cmp-waterline cmp-waterline--1" d={art.land} />
        <path className="cmp-land" d={art.land} filter="url(#cmp-wash)" />
      </g>
    </svg>
  );
});

type GroundProps = { art: MapArt; scenario: Scenario; viewBox: string; colours: Record<NationId, string>; ownership: string; sieges: string };

/** Province washes in the holder's colour, terrain, borders, rivers, coast, ridges and settlements. */
const GroundLayer = memo(function GroundLayer({ art, scenario, viewBox, colours, ownership, sieges }: GroundProps) {
  const owners = ownership.split(",") as NationId[];
  const held = new Map(art.provinces.map((p, i) => [p.id, owners[i]] as const));
  const besieged = new Set(sieges.split(","));
  const capitals = new Set(scenario.nations.map(n => n.capital));
  const centre = new Map(art.provinces.map(p => [p.id, p.centre] as const));
  const realmBorders = art.edges.filter(e => held.get(e.between[0]) !== held.get(e.between[1]));
  return (
    <svg className="cmp-map--ground cmp-layer" viewBox={viewBox} aria-hidden="true" focusable="false" preserveAspectRatio="xMidYMid meet">
      <defs>
        {art.provinces.map(p => <clipPath key={p.id} id={`cmp-clip-${p.id}`}><path d={p.d} /></clipPath>)}
      </defs>
      <g className="cmp-washes">
        {art.provinces.map(p => (
          <g key={p.id} data-owner={held.get(p.id)}>
            <path className="cmp-province__wash" d={p.d} style={{ fill: colours[held.get(p.id)!] }} />
            <path className="cmp-province__pool" d={p.d} clipPath={`url(#cmp-clip-${p.id})`} style={{ stroke: colours[held.get(p.id)!] }} />
          </g>
        ))}
      </g>
      <StaticInk art={art} />
      <g className="cmp-realms">
        {realmBorders.map(e => (
          <g key={e.between.join("-")}>
            <path className="cmp-realm__bleed" d={e.d} />
            <path className="cmp-realm" d={e.d} />
          </g>
        ))}
      </g>
      <UpperInk art={art} />
      <g className="cmp-settlements">
        {scenario.provinces.map(p => (p.city || p.fortress > 0) && (
          <Settlement key={p.id} at={[centre.get(p.id)![0] + layout.settlement[0], centre.get(p.id)![1] + layout.settlement[1]]} size={p.city?.size ?? 0}
            fortress={p.fortress} capital={capitals.has(p.id)} besieged={besieged.has(p.id)} />
        ))}
      </g>
    </svg>
  );
});

/** Names, sea names, cartouche, compass, vignette and frame, above the routes so a route never strikes through a name. */
const TopLayer = memo(function TopLayer({ art, scenario, viewBox, turn }: { art: MapArt; scenario: Scenario; viewBox: string; turn: number }) {
  const [vx, vy, vw, vh] = art.viewBox;
  return (
    <svg className="cmp-map--top cmp-layer" viewBox={viewBox} aria-hidden="true" focusable="false" preserveAspectRatio="xMidYMid meet">
      <defs>
        <radialGradient id="cmp-vignette" cx="50%" cy="50%" r="72%">
          <stop offset="58%" stopColor="#3a2414" stopOpacity="0" />
          <stop offset="100%" stopColor="#3a2414" stopOpacity="0.3" />
        </radialGradient>
      </defs>
      <Labels art={art} scenario={scenario} />
      <Cartouche box={art.cartouche} title={scenario.name} turn={turn} />
      <Compass at={art.compass.at} r={art.compass.r} />
      <rect className="cmp-vignette" x={vx} y={vy} width={vw} height={vh} fill="url(#cmp-vignette)" />
      <rect className="cmp-frame" x={vx + 0.8} y={vy + 0.8} width={vw - 1.6} height={vh - 1.6} />
      <rect className="cmp-frame cmp-frame--inner" x={vx + 1.8} y={vy + 1.8} width={vw - 3.6} height={vh - 3.6} />
    </svg>
  );
});
