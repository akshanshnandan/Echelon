import { catalog as rulesV1, mounted } from "./catalog";
import { distance, stepSeconds, type Frame, type Side, type Unit, version } from "./field";
import { inspectUnit, v5Family, version3, type FieldVersion, type UnitInspection, type UnitV3 } from "./rules-v3";
import { rulesV2 } from "./rules-v2";
import { groundAt, patches, type MapId } from "./terrain";
import { type Size } from "./catalog";
import { version4, type UnitV4 } from "./rules-v4";
import { type UnitV5 } from "./rules-v5";
import { factions, specialRegiments } from "./factions";
import { Portrait } from "./PlayerManual";
import { ClassIcon } from "./RecruitmentParts";
import { unitClass } from "./recruitment";
import { regimentState } from "./battle-hud";

/** The regiment name the player sees, including V2 special regiments. */
export function regimentName(unit: Unit, ruleset: FieldVersion) {
  const special = v5Family(ruleset) ? (unit as UnitV5).special : null;
  return special ? specialRegiments[special].name : (ruleset === version ? rulesV1 : rulesV2)[unit.kind].name;
}

export function observedRange(unit: Unit, size: Size, map: MapId | undefined, reading: UnitInspection) {
  const { minimumRange: minimum, maximumRange: maximum } = reading;
  return { minimum, maximum, blocked: !!minimum && !!map && groundAt(patches(size, map), unit) === "woods" };
}

export function chargeStatus(unit: Unit, tick: number, reading: UnitInspection, ground?: ReturnType<typeof groundAt>) {
  if (!mounted(unit.kind) || reading.chargeReady === null || !unit.alive || unit.routing) return "";
  if (reading.chargeActive) return "Charging";
  if (reading.chargeReady) return ground === "woods" || ground === "marsh" ? "Charge blocked by woods or marsh" : "Charge ready";
  const recovery = ((unit as UnitV3).chargeReady - tick) * stepSeconds;
  return recovery > 0 ? `Charge recovery ${recovery.toFixed(1)}s` : "Charge requires 35 energy";
}

function unitReading(unit: Unit, frame: Frame, size: Size, map: MapId | undefined, ruleset: FieldVersion) {
  const roster = ruleset === version ? rulesV1 : rulesV2;
  const special = v5Family(ruleset) ? (unit as UnitV5).special : null;
  const spec = special ? { ...roster[unit.kind], ...specialRegiments[special] } : roster[unit.kind];
  const reading = inspectUnit(unit, ruleset, frame.tick);
  const { minimum, maximum, blocked } = observedRange(unit, size, map, reading);
  const settling = minimum > 0 && frame.tick - unit.lastMove < (unit.kind === "siege" ? 10 : 6);
  const order = unit.orders[0];
  const target = order?.target === undefined ? undefined : frame.units[order.target];
  const reload = reading.reloadRemainingSeconds;
  const withdrawing = (ruleset === version3 || ruleset === version4 || v5Family(ruleset)) && (unit as UnitV3).withdrawalActive;
  const activity = !reading.personnel ? "Destroyed" : unit.routing ? "Routing" : frame.phase === "deploy" ? "Deploying"
    : reading.chargeActive ? withdrawing ? "Charging · Withdrawing" : "Charging"
    : withdrawing ? "Withdrawing"
    : blocked ? "Artillery blocked by woods" : settling ? "Setting up guns"
    : reading.activity ? reading.activity[0].toUpperCase() + reading.activity.slice(1) : "";
  // The range shown is the range the simulation uses (v5 specials keep the base kind's; v6 honours the advertised one).
  return { spec, reading, reload, minimum, maximum,
    activity, order, target: target && (v5Family(ruleset) && (target as UnitV5).special ?
      specialRegiments[(target as UnitV5).special!].name : roster[target.kind].name),
    withdrawing, charge: chargeStatus(unit, frame.tick, reading, map && groundAt(patches(size, map), unit)) };
}

/** Whether `own` may rally this routed formation: it must be clear of fit enemies. */
export function mayRally(unit: Unit, frame: Frame, own: Side = "blue") {
  return frame.phase === "battle" && unit.side === own && unit.alive && unit.routing && !unit.rallied
    && !frame.units.some(enemy => enemy.side !== own && enemy.alive && !enemy.routing && distance(enemy, unit) < 13);
}

export function RegimentInspection({ unit, frame, size, map, brief, ruleset, simple, own = "blue" }: {
  unit?: Unit; frame: Frame; size: Size; map?: MapId; brief?: boolean; ruleset: FieldVersion; simple?: boolean; own?: Side;
}) {
  if (!unit) return <div className="regiment-inspection"><strong>Regiment orders</strong><small>Select a formation to inspect it.</small></div>;
  const info = unitReading(unit, frame, size, map, ruleset);
  const experimental = ruleset === version4 || v5Family(ruleset) ? unit as UnitV4 : null;
  const approach = v5Family(ruleset) ? (unit as UnitV5).chargeApproach : null;
  return <div className="regiment-inspection" data-army={unit.side}>
    <strong>{info.spec.name}</strong>
    {v5Family(ruleset) && <small style={{ color: factions[(unit as UnitV5).faction].color }}>
      {factions[(unit as UnitV5).faction].sign} · {factions[(unit as UnitV5).faction].name}</small>}
    <small>{unit.side !== own ? "Enemy observation · " : ""}{info.spec.role}</small>
    <span title="Fit troops can still fight. Morale measures resolve, and ammunition is the supply of shots left.">{info.reading.personnel} fit &middot; {Math.round(info.reading.morale)} morale &middot; {info.spec.ammo ? `${info.reading.ammunition} ammo` : "Melee"}</span>
    {(info.activity || info.reload > 0) && <span>{[info.activity, info.reload > 0 ? `Ready in ${info.reload.toFixed(1)}s` : ""].filter(Boolean).join(" · ")}</span>}
    {!simple && <>{info.reading.stamina !== null && <span title="Moving and fighting spend energy. Rest restores it.">{Math.round(info.reading.stamina)} energy{info.charge ? ` · ${info.charge}` : ""}</span>}
    {experimental && <span>{experimental.pendingFormation ? `Changing to ${experimental.pendingFormation}` : `${experimental.formation} formation`}
      {approach ? ` · Approaching for ${approach === "bayonet" ? "bayonet" : "cavalry"} charge` : ""}
      {v5Family(ruleset) && (unit as UnitV5).stance ? ` · ${(unit as UnitV5).stance} order` : ""}
      {v5Family(ruleset) && (unit as UnitV5).entrenched ? " · Behind earthworks" :
        v5Family(ruleset) && (unit as UnitV5).entrenchUntil > frame.tick ?
          ` · Preparing earthworks ${((unit as UnitV5).entrenchUntil - frame.tick) * stepSeconds}s` : ""}
      {experimental.bayonetUntil > frame.tick ? " · Bayonet charge" : experimental.bayonetReady > frame.tick ?
        ` · Bayonet ready in ${((experimental.bayonetReady - frame.tick) * stepSeconds).toFixed(1)}s` : ""}
      {experimental.lastEngagement !== "front" && experimental.lastEngagement && frame.tick - experimental.lastEngagementTick < 10 ?
        ` · ${experimental.lastEngagement} attack received` : ""}</span>}
    <span title="Attack distance in field units. Artillery may also have a minimum range. Base pace excludes terrain and charges.">{info.minimum ? `${info.minimum}–` : ""}{info.maximum} range{info.reading.movementModifier !== null ? ` · ${Math.round(info.reading.movementModifier * 100)}% base pace` : ""}</span>
    {!brief && info.reload > 0 && <progress aria-label="Reload progress"
      value={Math.max(0, info.spec.cooldown - info.reload)} max={info.spec.cooldown} />}
    {!brief && <>
      <span>{unit.killed} killed &middot; {unit.wounded} wounded</span>
      {unit.side === own && <span>{unit.orders.length} orders{info.order
        ? info.target ? ` · Engage ${info.target}` : " · Move" : ""}</span>}
    </>}</>}
  </div>;
}

export function BattleRegiment({ unit, index, active, hovered, group, frame, size, map, onPick, onInspect, ruleset, simple }: {
  unit: Unit; index: number; active: boolean; hovered?: boolean; group?: string; frame: Frame; size: Size; map?: MapId;
  onPick: (shift: boolean) => void; onInspect: (id?: number) => void; ruleset: FieldVersion; simple?: boolean;
}) {
  const info = unitReading(unit, frame, size, map, ruleset);
  const state = regimentState(unit, frame, info.reading.chargeActive ? "charging" : info.withdrawing ? "withdrawing" : info.reading.activity);
  const kind = unitClass[unit.kind];
  return <button className="battle-regiment" disabled={!unit.alive} aria-pressed={active} data-routing={unit.routing || undefined}
    data-hovered={hovered || undefined} data-tone={state.tone}
    onFocus={() => onInspect(unit.id)} onBlur={() => onInspect()} onMouseEnter={() => onInspect(unit.id)}
    onMouseLeave={() => onInspect()} onClick={event => onPick(event.shiftKey)}
    title={`${info.spec.name} · ${info.spec.role} · ${unit.alive} fit · ${Math.round(unit.morale)} morale${info.spec.ammo ? ` · ${unit.ammo} shots` : ""} · ${state.label}${group ? ` · Division ${group}` : ""}`}>
    <span className="regiment-card-art" aria-hidden="true"><Portrait kind={unit.kind} />
      <i className="regiment-card-class" title={kind}><ClassIcon name={kind} /></i>
      {group && <b className="regiment-card-group">{group}</b>}
      <em className="regiment-card-overlay"><small className="regiment-card-state" data-tone={state.tone}>{state.label}</small>
        <small className="regiment-card-strength">{unit.alive}</small></em></span>
    <span className="regiment-card-name">{index + 1}. {info.spec.name}</span><small className="regiment-card-count">{unit.routing ? "Routing" : `${unit.alive} fit${info.spec.ammo ? ` · ${unit.ammo} shots` : ""}`}</small>
    <span className="regiment-card-bars"><progress className="regiment-fitness" aria-label="Fit personnel" value={info.reading.personnel} max={info.spec.people} />
    <progress className="regiment-morale" aria-label="Morale" value={info.reading.morale} max={info.spec.morale} />
    {info.spec.ammo > 0 && <progress className="regiment-ammo" aria-label="Ammunition" value={unit.ammo} max={info.spec.ammo} />}
    {!simple && info.reload > 0 && <progress className="regiment-reload" aria-label="Reload progress" value={Math.max(0, info.spec.cooldown - info.reload)} max={info.spec.cooldown} />}</span>
    {!simple && <>{info.charge && <small className="regiment-card-detail" title={info.charge}>{info.charge}</small>}
    {(ruleset === version4 || v5Family(ruleset)) && <small className="regiment-card-detail">{(unit as UnitV4).pendingFormation ? `Changing to ${(unit as UnitV4).pendingFormation}` :
      `${(unit as UnitV4).formation} formation`}</small>}
    {v5Family(ruleset) && (unit as UnitV5).chargeApproach && <small className="regiment-card-detail">Preparing {(unit as UnitV5).chargeApproach} charge</small>}
    {v5Family(ruleset) && (unit as UnitV5).stance && <small className="regiment-card-detail">{(unit as UnitV5).stance} order</small>}
    {v5Family(ruleset) && (unit as UnitV5).entrenched && <small className="regiment-card-detail">Earthworks ready</small>}</>}
    {info.withdrawing && <small className="regiment-card-detail">Withdrawing</small>}
    <span className="regiment-card-sr">{info.activity}</span>
  </button>;
}

const commandPaths = {
  move: "M3 8h10m-4-4 4 4-4 4",
  attack: "M8 1v4m0 6v4M1 8h4m6 0h4M12 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z",
  charge: "M9 1 3 9h5l-1 6 6-8H8z",
  withdraw: "M13 4H7a4 4 0 0 0 0 8h5m-3-3 3 3-3 3",
  stop: "M4 4h8v8H4z",
  rally: "M4 15V2l8 1-2 3 2 3-8-1",
};
export function CommandIcon({ command }: { command: keyof typeof commandPaths }) {
  return <svg className="command-icon" viewBox="0 0 16 16" aria-hidden="true"><path d={commandPaths[command]} /></svg>;
}
