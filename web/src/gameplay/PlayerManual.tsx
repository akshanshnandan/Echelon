import { useRef, type ReactNode } from "react";
import { rulesV2 } from "./rules-v2";
import { type Size, type UnitKind } from "./catalog";
import { centerOf, dimensions, type Point, type Unit } from "./field";
import { patches, type MapId } from "./terrain";
import type { GeneratedBattlefield } from "./battlefield-generator";
import type { BattleMode } from "./rules-v5";
import type { Camera } from "./map";

export const branches: { name: string; units: UnitKind[] }[] = [
  { name: "Infantry", units: ["line", "elite", "pike"] },
  { name: "Ranged", units: ["archer"] },
  { name: "Cavalry", units: ["light", "heavy"] },
  { name: "Artillery", units: ["field", "siege"] },
];

export function Portrait({ kind }: { kind: UnitKind }) {
  return <img className="regiment-portrait" width={252} height={336} src={`/regiments/${kind}.webp`} alt="" draggable={false} />;
}

export function FieldChart({ size, map, generated, mode = "classic", units, camera, viewport, onNavigate }: {
  size: Size; map?: MapId; generated?: GeneratedBattlefield; mode?: BattleMode; units?: readonly Unit[]; camera?: Camera; viewport?: { width: number; height: number };
  onNavigate?: (point: Point) => void;
}) {
  const { width, height } = dimensions(size), center = centerOf(size);
  const scale = camera && viewport ? Math.min(viewport.width / width, viewport.height / height) * camera.zoom : 0;
  const sight = scale && viewport && camera ? {
    width: viewport.width / scale, height: viewport.height / scale,
    x: center.x - camera.x - viewport.width / scale / 2,
    y: center.y - camera.y - viewport.height / scale / 2,
  } : undefined;
  const svg = useRef<SVGSVGElement>(null);
  const drawing = <svg ref={svg} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
    <rect width={width} height={height} fill="#716c50" />
    {map && patches(size, map, generated).map((piece, i) => <ellipse key={i} cx={piece.x} cy={piece.y} rx={piece.rx} ry={piece.ry}
      fill={{ road: "#bc9b69", woods: "#354936", marsh: "#465957" }[piece.kind]} />)}
    {mode === "classic" && <circle cx={center.x} cy={center.y} r={10} fill="#ddc592" fillOpacity={.26} stroke="#fff4cb" strokeWidth={1.1} />}
    {mode === "multiple" && [-.22, 0, .22].map(offset => <circle key={offset} cx={center.x} cy={center.y + height * offset} r={8}
      fill="#ddc592" fillOpacity={.26} stroke="#fff4cb" strokeWidth={1.1} />)}
    {units?.filter(unit => unit.alive).map(unit => <circle key={unit.id} cx={unit.x} cy={unit.y} r={1.75}
      fill={unit.side === "blue" ? "#85cfff" : "#ff9987"} stroke="#161b25" strokeWidth={.55} />)}
    {sight && <rect {...sight} fill="none" stroke="#fff0bd" strokeWidth={1.15} />}
  </svg>;
  if (!onNavigate) return <div className="field-chart">{drawing}</div>;
  return <button className="field-chart field-minimap" aria-label="Minimap. Click to pan, or use arrow keys." onClick={event => {
    if (event.detail === 0) { onNavigate(center); return; }
    const matrix = svg.current?.getScreenCTM();
    if (!matrix) return;
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    onNavigate({ x: Math.max(0, Math.min(width, point.x)), y: Math.max(0, Math.min(height, point.y)) });
  }} onKeyDown={event => {
    const delta: Record<string, Point> = { ArrowLeft: { x: -8, y: 0 }, ArrowRight: { x: 8, y: 0 }, ArrowUp: { x: 0, y: -8 }, ArrowDown: { x: 0, y: 8 } };
    const step = delta[event.key];
    if (step && camera) { event.preventDefault(); onNavigate({ x: center.x - camera.x + step.x, y: center.y - camera.y + step.y }); }
  }}>{drawing}</button>;
}

const tradeoffs: Record<UnitKind, string> = {
  line: "Holds a front with volleys. Keep cavalry off its flanks.",
  elite: "Higher morale and staying power. Its cost limits the rest of the army.",
  pike: "Braces against mounted formations. Has to close with ranged troops.",
  archer: "Fires at long range. Screen it from formations that close the distance.",
  light: "Reaches exposed flanks quickly. Avoid braced pikemen.",
  heavy: "Strong impact against exposed infantry. Expensive and vulnerable to pikes.",
  field: "More mobile than siege guns. Cannot fire shells at close targets or from woods.",
  siege: "Longest range and high damage. Slow, costly, and has the largest close-range gap.",
};

export function FieldBook({ children, tactical = true }: { children?: ReactNode; tactical?: boolean }) {
  return <div className="field-book">
    <h2>Field Manual</h2>
    <ol className="field-drills">
      <li><svg viewBox="0 0 100 34" aria-hidden="true"><rect x="21" y="4" width="56" height="26" fill="none" stroke="currentColor" strokeDasharray="3 2"/><rect x="30" y="11" width="14" height="12"/><rect x="53" y="11" width="14" height="12"/></svg><b>Choose your formations.</b> Click a friendly unit or card. Drag a box to select several. Shift adds to the selection.</li>
      <li><svg viewBox="0 0 100 34" aria-hidden="true"><rect x="17" y="11" width="17" height="12"/><path d="M42 15h29v-5l12 7-12 7v-5H42z"/></svg><b>Move as a group.</b> Right-click the ground. Right-drag to set facing. On touch, tap Order then tap the destination.</li>
      <li><svg viewBox="0 0 100 34" aria-hidden="true"><rect x="17" y="11" width="17" height="12"/><path d="M42 16h21v2H42z"/><circle cx="74" cy="17" r="9" fill="none" stroke="currentColor"/><path d="M73 3h2v28h-2zM60 16h28v2H60z"/></svg><b>Attack or inspect.</b> Right-click an enemy to engage. Left-click to inspect. Units fire automatically when a target is in range and their weapons are ready.</li>
    </ol>
    <dl className="field-shortcuts">
      <dt>Space</dt><dd>Pause or resume</dd><dt>W A S D</dt><dd>Pan camera</dd><dt>Wheel</dt><dd>Zoom toward pointer</dd>
      <dt>O</dt><dd>Target an order</dd><dt>Escape</dt><dd>Cancel order mode or clear selection</dd>
      {tactical && <><dt>C</dt><dd>Select an enemy to charge</dd><dt>R</dt><dd>Choose a controlled withdrawal destination</dd></>}
      <dt>Shift</dt><dd>Extend selection or queue an order</dd><dt>Ctrl + 1–5 / 1–5</dt><dd>Save / recall a control group</dd>
    </dl>
    <h3>Terrain and morale</h3>
    <p>Roads speed up movement. Woods slow formations, protect against ranged fire, and block artillery fire from inside. Marsh slows movement and breaks mounted momentum. Artillery also has a minimum firing range, marked inside its range ring.</p>
    <p>Weapons reload after an attack. Formations with empty ammunition close to melee. Routed troops retreat. Use Rally on a routed friendly formation when enemy troops are clear.</p>
    {tactical && <>
      <h3>Recruitment, energy and special orders</h3>
      <p>Recruit at least one formation. Each army can leave slots empty if it stays within its crown and artillery limits, so the armies can be different sizes.</p>
      <p>Marching and fighting use energy. Troops recover energy when resting. Low energy and morale reduce pace and combat effectiveness. The inspection panel shows the pace modifier before terrain and charge bonuses.</p>
      <p>Ready cavalry can spend 30 energy on a short charge when it has at least 35. Select only ready cavalry, press C or tap Charge, then select an enemy. Woods and marsh break the charge, and pikes blunt a frontal impact. The card shows recovery before another charge is available.</p>
      <p>Press R or tap Retreat, then select a destination. Your formations withdraw together at the slowest regiment's pace. They are briefly more vulnerable and deal less damage. Routing is involuntary and can only be stopped with a successful rally.</p>
    </>}
    <h3>Formation handbook</h3>
    <div className="field-manual-regiments">{branches.flatMap(branch => branch.units).map(kind => <article key={kind}>
      <Portrait kind={kind} /><div><h4>{rulesV2[kind].name}</h4><p>{tradeoffs[kind]}</p></div>
    </article>)}</div>
    {children}
  </div>;
}
