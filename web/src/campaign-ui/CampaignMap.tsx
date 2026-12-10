// Parchment SVG map of the campaign. It draws the core's state and reports clicks; it decides nothing.
import { useMemo, type KeyboardEvent } from "react";
import { scenarioById, world, type Army, type CampaignState, type NationId, type ProvinceId, type Terrain } from "../campaign";
import { mapGeometry, nationColours, type Point } from "./geometry";
import { nationName } from "./labels";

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

function TerrainMark({ terrain, at }: { terrain: Terrain; at: Point }) {
  const [x, y] = at;
  switch (terrain) {
    case "hills": return <path className="cmp-terrain" d={`M${x - 3} ${y + 1}q1.5-2.4 3 0q1.5-2.4 3 0`} />;
    case "mountains": return <path className="cmp-terrain" d={`M${x - 3.4} ${y + 1.4}l1.7-3.2l1.7 3.2l1.2-2.2l1.6 2.2M${x - 2.3} ${y - 0.4}l.6.5`} />;
    case "forest": return <g className="cmp-terrain">{[-2.2, 0, 2.2].map(dx => <path key={dx} d={`M${x + dx} ${y + 1.4}v-1M${x + dx - 1} ${y + .4}l1-2.4l1 2.4z`} />)}</g>;
    case "marsh": return <path className="cmp-terrain" d={`M${x - 3} ${y + 1}h2M${x} ${y + 1}h2.6M${x - 1.6} ${y - .3}h2.2M${x - 1} ${y + 1}v-1.6M${x + 1.4} ${y + 1}v-1.2`} />;
    default: return <path className="cmp-terrain cmp-terrain--faint" d={`M${x - 2.6} ${y}h1.6M${x + .2} ${y + .8}h2`} />;
  }
}

function Settlement({ at, size, fortress, capital, besieged }: { at: Point; size: number; fortress: number; capital: boolean; besieged: boolean }) {
  const [x, y] = at;
  return (
    <g className="cmp-settlement" aria-hidden="true">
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

function Token({ army, at, colour, mine, selected, onClick }: { army: Army; at: Point; colour: string; mine: boolean; selected: boolean; onClick(): void }) {
  const [x, y] = at;
  const label = `Army ${army.id}, ${army.regiments.length} regiments, strength ${world.armyStrength(army)}`;
  return (
    <g className="cmp-token" data-selected={selected || undefined} data-mine={mine || undefined}
      role={mine ? "button" : "img"} tabIndex={mine ? 0 : undefined} aria-label={label} aria-pressed={mine ? selected : undefined}
      onClick={mine ? (e) => { e.stopPropagation(); onClick(); } : undefined}
      onKeyDown={mine ? activate(onClick) : undefined}>
      <title>{label}</title>
      <path className="cmp-token__shield" style={{ fill: colour }} d={`M${x - 2.2} ${y - 2.4}h4.4v2.4q0 2.2-2.2 3.2q-2.2-1-2.2-3.2z`} />
      <text className="cmp-token__count" x={x} y={y + 0.5}>{army.regiments.length}</text>
    </g>
  );
}

export function CampaignMap({ state, player, selectedArmy, selectedProvince, route, plannedRoutes, onProvince, onArmy }: CampaignMapProps) {
  const scenario = scenarioById(state.scenarioId);
  const geometry = useMemo(() => mapGeometry(scenario), [scenario]);
  const colours = useMemo(() => nationColours(scenario), [scenario]);
  const capitals = new Set(scenario.nations.map(n => n.capital));
  const def = (id: ProvinceId) => scenario.provinces.find(p => p.id === id)!;
  const centre = (id: ProvinceId): Point => [def(id).x, def(id).y];
  const selected = state.armies.find(a => a.id === selectedArmy);
  const routeLine = (from: ProvinceId, path: ProvinceId[]) => [from, ...path].map(id => centre(id).join(" ")).join("L");
  const pad = 3;

  // On phones the map keeps a legible scale and pans sideways inside .cmp-mapscroll instead of shrinking labels to ~5px.
  return (
    <>
    <div className="cmp-mapscroll" role="region" aria-label="Map viewport" tabIndex={0}>
    <svg className="cmp-map" viewBox={`${-pad} ${-pad} ${geometry.width + pad * 2} ${geometry.height + pad * 2}`}
      role="group" aria-label="Campaign map" preserveAspectRatio="xMidYMid meet">
      <defs>
        <filter id="cmp-fibres" x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7" result="noise" />
          <feColorMatrix in="noise" type="matrix" values="0 0 0 0 0.35  0 0 0 0 0.25  0 0 0 0 0.14  0 0 0 0.22 0" />
          <feComposite in2="SourceGraphic" operator="in" />
          <feBlend in2="SourceGraphic" mode="multiply" />
        </filter>
        <radialGradient id="cmp-vignette" cx="50%" cy="50%" r="70%">
          <stop offset="60%" stopColor="#3a2414" stopOpacity="0" />
          <stop offset="100%" stopColor="#3a2414" stopOpacity="0.38" />
        </radialGradient>
        <marker id="cmp-arrow" viewBox="0 0 6 6" refX="5" refY="3" markerWidth="3.2" markerHeight="3.2" orient="auto-start-reverse">
          <path d="M0 0L6 3L0 6z" className="cmp-arrowhead" />
        </marker>
      </defs>
      <rect className="cmp-paper" x={-pad} y={-pad} width={geometry.width + pad * 2} height={geometry.height + pad * 2} filter="url(#cmp-fibres)" />

      <g className="cmp-provinces">
        {geometry.provinces.map(shape => {
          const p = def(shape.id);
          const owner = world.ownerOf(state, shape.id)!;
          const label = `${p.name}, held by ${nationName(state, owner)}, ${p.terrain}${p.city ? `, city of ${p.city.name}` : ""}` +
            `${p.fortress ? (p.fortress === 2 ? ", fortress" : ", fort") : ""}${world.besieged(state, shape.id) ? ", under siege" : ""}`;
          const inRoute = route.includes(shape.id);
          return (
            <g key={shape.id} className="cmp-province" data-owner={owner} data-selected={selectedProvince === shape.id || undefined}
              data-route={inRoute || undefined} role="button" tabIndex={0} aria-label={label}
              onClick={() => onProvince(shape.id)} onKeyDown={activate(() => onProvince(shape.id))}>
              <title>{label}</title>
              <path className="cmp-province__wash" d={shape.d} style={{ fill: colours[owner] }} />
              <path className="cmp-province__edge" d={shape.d} />
            </g>
          );
        })}
      </g>

      <g className="cmp-borders" aria-hidden="true">
        {geometry.barriers.map(b => <path key={b.between.join("-")} className="cmp-barrier" d={b.d} />)}
      </g>

      <g className="cmp-features" aria-hidden="true">
        {scenario.provinces.map(p => (
          <g key={p.id}>
            <TerrainMark terrain={p.terrain} at={[p.x + 5, p.y - 5]} />
            {(p.city || p.fortress > 0) && <Settlement at={[p.x - 5, p.y - 4.5]} size={p.city?.size ?? 0} fortress={p.fortress}
              capital={capitals.has(p.id)} besieged={world.besieged(state, p.id)} />}
            <text className="cmp-label" x={p.x} y={p.y + 7.6}>{p.name}</text>
          </g>
        ))}
      </g>

      <g className="cmp-routes" aria-hidden="true">
        {plannedRoutes.map(r => {
          const army = state.armies.find(a => a.id === r.army);
          return army && <path key={r.army} className="cmp-route cmp-route--planned" d={`M${routeLine(army.location, r.path)}`} markerEnd="url(#cmp-arrow)" />;
        })}
        {selected && route.length > 0 && <path className="cmp-route" d={`M${routeLine(selected.location, route)}`} markerEnd="url(#cmp-arrow)" />}
      </g>

      <g className="cmp-tokens">
        {scenario.provinces.map(p => {
          const here = world.armiesAt(state, p.id).sort((x, y) => x.id - y.id);
          return here.map((army, i) => (
            <Token key={army.id} army={army} colour={colours[army.owner]} mine={army.owner === player} selected={army.id === selectedArmy}
              at={[p.x + (i - (here.length - 1) / 2) * 5.2, p.y + 1.2]} onClick={() => onArmy(army.id)} />
          ));
        })}
      </g>
      <rect className="cmp-vignette" x={-pad} y={-pad} width={geometry.width + pad * 2} height={geometry.height + pad * 2} fill="url(#cmp-vignette)" pointerEvents="none" />
      <rect className="cmp-frame" x={-pad + 0.6} y={-pad + 0.6} width={geometry.width + pad * 2 - 1.2} height={geometry.height + pad * 2 - 1.2} pointerEvents="none" />
    </svg>
    </div>
    <p className="cmp-maphint">Swipe sideways to pan the map.</p>
    </>
  );
}
