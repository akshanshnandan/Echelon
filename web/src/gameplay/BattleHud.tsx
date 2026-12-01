import { artillery, catalog as rulesV1 } from "./catalog";
import { distance, stepSeconds, type Frame, type Unit } from "./field";
import { rulesV2 } from "./rules-v2";
import { groundAt, patches, type MapId } from "./terrain";
import { type Size } from "./catalog";
import { Portrait } from "./PlayerManual";

// Display adapter for the published v3 inspectUnit contract. The v2 caller has no reader.
export type EngineInspectionReader = (unit: Unit, tick: number) => Readonly<{
  stamina: number | null;
  activity: string | null;
  chargeReady: boolean | null;
  chargeActive: boolean | null;
  minimumRange: number;
  maximumRange: number;
  reloadRemainingSeconds: number;
}>;

export function observedRange(unit: Unit, size: Size, map?: MapId, inspection?: ReturnType<EngineInspectionReader>) {
  const spec = (map ? rulesV2 : rulesV1)[unit.kind];
  const ground = map ? groundAt(patches(size, map), unit) : undefined;
  const minimum = inspection?.minimumRange ?? (unit.ammo && artillery(unit.kind) ? (unit.kind === "siege" ? 9 : 6) : 0);
  const maximum = inspection?.maximumRange ?? (unit.ammo || !spec.ammo ? spec.range : 2.8);
  return { minimum, maximum, blocked: !!minimum && ground === "woods" };
}

export function unitReading(unit: Unit, frame: Frame, size: Size, map?: MapId, reader?: EngineInspectionReader) {
  const spec = (map ? rulesV2 : rulesV1)[unit.kind];
  const recorded = reader?.(unit, frame.tick);
  const reload = recorded?.reloadRemainingSeconds ?? Math.max(0, unit.ready - frame.tick) * stepSeconds;
  const { minimum, maximum, blocked } = observedRange(unit, size, map, recorded);
  const settling = !!map && minimum > 0 && frame.tick - unit.lastMove < (unit.kind === "siege" ? 10 : 6);
  const order = unit.orders[0];
  const target = order?.target === undefined ? undefined : frame.units.find(other => other.id === order.target);
  const near = frame.units.some(enemy => enemy.side !== unit.side && enemy.alive && !enemy.routing
    && distance(unit, enemy) >= minimum && distance(unit, enemy) <= maximum);
  const activity = !unit.alive ? "Destroyed" : unit.routing ? "Routing" : frame.phase === "deploy" ? "Deploying"
    : blocked ? "Artillery blocked by woods" : settling ? "Setting up guns" : reload > 0 ? (spec.ammo ? "Reloading" : "Recovering")
    : frame.tick - unit.lastMove <= 1 ? "Moving" : near ? "Enemy in range" : target ? "Target out of reach" : "Holding";
  return { spec, reload, minimum, maximum, blocked, activity: recorded?.activity ?? activity, order, target, recorded };
}

export function mayRally(unit: Unit, frame: Frame) {
  return frame.phase === "battle" && unit.side === "blue" && unit.alive && unit.routing && !unit.rallied
    && !frame.units.some(enemy => enemy.side === "red" && enemy.alive && !enemy.routing && distance(enemy, unit) < 13);
}

export function RegimentInspection({ unit, frame, size, map, brief, reader }: {
  unit?: Unit; frame: Frame; size: Size; map?: MapId; brief?: boolean; reader?: EngineInspectionReader;
}) {
  if (!unit) return <div className="regiment-inspection"><strong>Regiment orders</strong><small>Select a formation to inspect it.</small></div>;
  const info = unitReading(unit, frame, size, map, reader);
  return <div className="regiment-inspection" data-army={unit.side}>
    <strong>{info.spec.name}</strong>
    <small>{unit.side === "red" ? "Enemy observation · " : ""}{info.spec.role}</small>
    <span>{unit.alive} fit · {Math.round(unit.morale)} morale · {info.spec.ammo ? `${unit.ammo} ammo` : "Melee"}</span>
    <span>{info.activity}{info.reload > 0 ? ` · ${info.reload.toFixed(1)}s` : ""}</span>
    {!brief && <>
      {info.recorded?.stamina != null && <span>{Math.round(info.recorded.stamina)} energy{info.recorded.chargeActive ? " ? Charging" : info.recorded.chargeReady ? " ? Charge ready" : ""}</span>}
      <span>{unit.killed} killed · {unit.wounded} wounded · {info.minimum ? `${info.minimum}–` : ""}{info.maximum} range</span>
      {unit.side === "blue" && <span>{unit.orders.length} orders{info.order
        ? info.target ? ` ? Engage ${rulesV1[info.target.kind].name}` : " ? Move" : ""}</span>}
    </>}
  </div>;
}

export function BattleRegiment({ unit, index, active, frame, size, map, onPick, onInspect, reader }: {
  unit: Unit; index: number; active: boolean; frame: Frame; size: Size; map?: MapId;
  onPick: (shift: boolean) => void; onInspect: (id?: number) => void; reader?: EngineInspectionReader;
}) {
  const info = unitReading(unit, frame, size, map, reader);
  return <button className="battle-regiment" disabled={!unit.alive} aria-pressed={active} data-routing={unit.routing || undefined}
    onFocus={() => onInspect(unit.id)} onBlur={() => onInspect()} onMouseEnter={() => onInspect(unit.id)}
    onMouseLeave={() => onInspect()} onClick={event => onPick(event.shiftKey)}
    title={`${info.spec.name} · ${info.spec.role} · ${unit.alive} fit · ${Math.round(unit.morale)} morale · ${unit.ammo} ammo · ${info.activity}`}>
    <Portrait kind={unit.kind} /><span>{index + 1}. {info.spec.name}</span><small>{unit.routing ? "Routing" : `${unit.alive} fit${info.spec.ammo ? ` · ${unit.ammo} ammo` : ""}`}</small>
    <progress className="regiment-fitness" aria-label="Fit personnel" value={unit.alive} max={info.spec.people} />
    <progress className="regiment-morale" aria-label="Morale" value={unit.morale} max={info.spec.morale} />
    {info.reload > 0 && <progress className="regiment-reload" aria-label="Reload progress" value={Math.max(0, info.spec.cooldown - info.reload)} max={info.spec.cooldown} />}
  </button>;
}

const commandPaths = {
  move: "M3 8h10m-4-4 4 4-4 4",
  attack: "M8 1v4m0 6v4M1 8h4m6 0h4M12 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z",
  stop: "M4 4h8v8H4z",
  rally: "M4 15V2l8 1-2 3 2 3-8-1",
};
export function CommandIcon({ command }: { command: keyof typeof commandPaths }) {
  return <svg className="command-icon" viewBox="0 0 16 16" aria-hidden="true"><path d={commandPaths[command]} /></svg>;
}
