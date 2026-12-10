// The multiplayer battle room: a shared muster in the same visual language as
// single-player recruitment. Each player recruits with regiment cards and a
// ledger; the host chooses the battlefield. The server validates every army.
import { useState, type ReactNode } from "react";
import { artillery, budgetFor, draft, presets, sizes, type UnitKind } from "../gameplay/catalog";
import { rulesV2 } from "../gameplay/rules-v2";
import { maps, type MapId } from "../gameplay/terrain";
import { branches, Portrait } from "../gameplay/PlayerManual";
import { BattlefieldPreview, ClassIcon, UnitCard } from "../gameplay/RecruitmentParts";
import { completeArmy, recruitBlock, regimentGuide, terrainFeatures, unitClass, type Block, type RecruitClass } from "../gameplay/recruitment";
import { useInterfaceMode } from "../interfaceMode";
import { InterfaceModeToggle } from "../InterfaceModeSetting";
import { ImperialHeader } from "../imperial/ImperialHeader";
import type { RoomView } from "./protocol";
import { rulesetLabel } from "./orders";

const small = "parchment-button parchment-button-small";
const descriptions: Record<MapId, string> = {
  crossroads: "An open crossing with woods on every flank.",
  orchard: "Orchards and marsh break up the line of advance.",
};

export type SeatState = "Ready" | "Recruiting" | "Disconnected" | "Waiting for player";
export function seatState(seat?: { ready: boolean; connected: boolean }): SeatState {
  return !seat ? "Waiting for player" : !seat.connected ? "Disconnected" : seat.ready ? "Ready" : "Recruiting";
}

/** Why the host cannot start yet ("" when the match can begin). */
export function startBlock(room: RoomView): string {
  const { blue, red } = room.seats;
  if (!red) return "Waiting for your opponent to join with the invitation.";
  if (!red.connected) return "Your opponent is disconnected.";
  if (!blue?.ready && !red.ready) return "Both players must be ready.";
  if (!blue?.ready) return "Mark your army ready to fight.";
  if (!red.ready) return "Waiting for your opponent to be ready.";
  return "";
}

export function OnlineLobby({ room, act, invitation, notice, onCopy, onLeave, onCopySpectator, indicator }: {
  room: RoomView; act: (body: unknown) => Promise<string | null>; invitation: string; notice: string;
  onCopy: () => void; onLeave: () => void;
  /** [B, M-B3] Seamless servers only: spectator invitation and connection indicator. */
  onCopySpectator?: () => void; indicator?: ReactNode;
}) {
  const { settings, seats, side } = room;
  const own = seats[side]!;
  const host = side === "blue";
  const [interfaceMode] = useInterfaceMode();
  const commander = interfaceMode === "commander";
  const [army, setArmy] = useState<UnitKind[]>(own.army);
  const [category, setCategory] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const size = settings.size;
  const budget = budgetFor(size);
  const spend = army.reduce((total, kind) => total + rulesV2[kind].cost, 0);
  const guns = army.filter(artillery).length;
  const cap = Math.ceil(size / 4);
  const people = army.reduce((total, kind) => total + rulesV2[kind].people, 0);
  const dirty = army.join() !== own.army.join();
  const legal = army.length > 0 && spend <= budget && guns <= cap;
  const locked = own.ready || busy;
  const block = startBlock(room);

  async function run(...bodies: unknown[]) {
    setBusy(true); setError("");
    try {
      for (const body of bodies) {
        const problem = await act(body);
        if (problem) { setError(problem); return; }
      }
    } finally { setBusy(false); }
  }
  const ready = () => void run(...(dirty ? [{ type: "army", army }] : []), { type: "ready", ready: !own.ready });

  return <>
    <ImperialHeader active="multiplayer" leaveMessage={`You are in battle room ${room.code}. Leave this page?`}
      controls={<>
        <InterfaceModeToggle className="recruit-mode-toggle parchment-button parchment-button-small parchment-button-secondary" />
        <button type="button" className={`${small} parchment-button-secondary`} onClick={onLeave}>Leave room</button>
      </>} />
    <main className="recruitment muster online-lobby" data-side={side}>
    <header className="muster-header online-lobby-header">
      <div>
        <p className="command-eyebrow">Private multiplayer · Room {room.code}{rulesetLabel(room.ruleset) ? ` · ${rulesetLabel(room.ruleset)}` : ""}</p>
        <h1>Battle room</h1>
      </div>
      <div className="muster-header-actions online-invite">
        <span className={`online-side-chip ${side}`}>You command {host ? "Blue" : "Red"}</span>
        <button type="button" className={small} onClick={onCopy}>Copy invite</button>
        <a href={invitation}>Invitation link</a>
        {onCopySpectator && <button type="button" className={`${small} spectator-link`} onClick={onCopySpectator}
          title="Spectators watch with a delay and cannot see either side's orders">Copy spectator link</button>}
        {room.room && room.room.spectators > 0 && <span className="spectator-count">{room.room.spectators} watching</span>}
        {indicator}
      </div>
    </header>
    <section className="online-seats" aria-label="Player readiness">
      {(["blue", "red"] as const).map(color => {
        const state = seatState(seats[color]);
        return <article key={color} className={`online-seat ${color}`} data-state={state}>
          <b aria-hidden="true">{color === "blue" ? "I" : "II"}</b>
          <span><strong>{color === "blue" ? "Blue · Host" : "Red · Guest"}{color === side ? " (you)" : ""}</strong>
            <small>{state}{seats[color] ? ` · ${seats[color]!.army.length} regiments` : ""}</small></span>
        </article>;
      })}
    </section>
    <p className="online-lobby-status" role="status">{error || notice}</p>
    <section className="muster-panel muster-field online-field" aria-labelledby="online-field-title">
      <h2 id="online-field-title">Battlefield</h2>
      <p className="online-field-note">{host ? "You choose the field and army size. Changing the size redrafts both armies."
        : "The host chooses the field and army size."}</p>
      <div className="battlefield-choices" role="group" aria-label="Battlefield">
        {(Object.keys(maps) as MapId[]).filter(id => host || settings.map === id).map(id => <button key={id} type="button" className="battlefield-choice"
          aria-pressed={settings.map === id} disabled={!host || busy || settings.map === id}
          onClick={() => void run({ type: "settings", size, map: id })}>
          <BattlefieldPreview size={size} map={id} />
          <strong>{maps[id]}</strong><span>{descriptions[id]}</span>
          <span className="terrain-tags">{terrainFeatures(size, id).map(feature =>
            <span key={feature.kind} data-kind={feature.kind} title={feature.effect}><b>{feature.label}</b> {feature.effect}</span>)}</span>
        </button>)}
      </div>
      <fieldset className="muster-choice"><legend>Army size</legend><div className="muster-segments">
        {sizes.map(option => <button key={option} type="button" aria-pressed={size === option} disabled={!host || busy || size === option}
          onClick={() => void run({ type: "settings", size: option, map: settings.map })}>{option} <small>regiments</small></button>)}
      </div></fieldset>
    </section>
    <div className="muster-recruit">
      <section className="muster-panel recruit-catalog" aria-labelledby="online-catalog-title">
        <div className="recruit-catalog-heading"><h2 id="online-catalog-title">Available regiments</h2>
          <p>{own.ready ? "Your army is locked in. Cancel ready to make changes."
            : army.length >= size ? "Your army is full. Remove a regiment to make room." : "Click Recruit to add a regiment to the next open slot."}</p></div>
        <p className="mobile-army-summary">{budget - spend} crowns left · {army.length}/{size} regiments · <a href="#online-ledger">Your army</a></p>
        <div className="recruit-tabs historical-tabs" role="tablist" aria-label="Regiment categories">
          {branches.map((branch, index) => <button key={branch.name} type="button" role="tab" id={`online-tab-${index}`}
            aria-selected={index === category} aria-controls={`online-panel-${index}`} tabIndex={index === category ? 0 : -1}
            onClick={() => setCategory(index)}><ClassIcon name={branch.name as RecruitClass} />{branch.name}
            <small aria-hidden="true">{army.filter(kind => unitClass[kind] === branch.name).length}</small></button>)}
        </div>
        {branches.map((branch, index) => <div key={branch.name} className="muster-units" role="tabpanel"
          id={`online-panel-${index}`} aria-labelledby={`online-tab-${index}`} hidden={index !== category}>
          {branch.units.map(kind => {
            const spec = rulesV2[kind], guide = regimentGuide[kind];
            const reason: Block | null = locked ? { code: "locked", short: "Army locked", detail: "Cancel ready to change your army." }
              : recruitBlock({ cost: spec.cost, isArtillery: artillery(kind), filled: army.length, size, spend, budget, artilleryCount: guns, cap });
            return <UnitCard key={kind} kind={kind} unitClass={unitClass[kind]} replacing={false} commander={commander}
              block={reason} onRecruit={() => setArmy([...army, kind])}
              info={{ ...spec, role: guide.role, strength: guide.strength, weakness: guide.weakness }} />;
          })}
        </div>)}
      </section>
      <aside id="online-ledger" className="muster-ledger" aria-labelledby="online-ledger-title">
        <div className="muster-ledger-head"><h2 id="online-ledger-title">Your army</h2></div>
        <div className="muster-treasury">
          <p><b>{budget - spend}</b> crowns left <small>of {budget}</small></p>
          <span className="muster-treasury-bar" aria-hidden="true"><span style={{ width: `${Math.min(100, spend / budget * 100)}%` }} /></span>
          <ul className="recruit-limits" aria-label="Recruitment allowances">
            <li><b>{army.length}/{size}</b> regiments</li><li><b>{guns}/{cap}</b> artillery</li><li><b>{people}</b> men</li>
          </ul>
        </div>
        <ol className="muster-slots">{Array.from({ length: size }, (_, index) => {
          const kind = army[index];
          if (!kind) return <li key={index} className="muster-slot muster-slot-empty"><span>Open slot</span></li>;
          return <li key={index} className="muster-slot">
            <button type="button" disabled tabIndex={-1}><Portrait kind={kind} /><span>{index + 1}. {rulesV2[kind].name}</span>
              <small>{rulesV2[kind].cost} crowns</small></button>
            <button type="button" className="recruit-remove" disabled={locked} aria-label={`Remove formation ${index + 1}: ${rulesV2[kind].name}`}
              onClick={() => setArmy(army.filter((_, i) => i !== index))}>&times;</button>
          </li>;
        })}</ol>
        <div className="muster-ledger-tools">
          <button type="button" className={`${small} parchment-button-secondary`} disabled={locked || army.length >= size}
            title="Fill the open slots with a balanced mix you can afford" onClick={() => setArmy(completeArmy(army, size, budget, spend))}>Auto-complete</button>
          <button type="button" className={`${small} parchment-button-secondary`} disabled={locked || !army.length} onClick={() => setArmy([])}>Clear</button>
        </div>
        <div className="muster-presets" role="group" aria-label="Preset armies"><span>Presets</span>
          {Object.keys(presets).map(preset => <button key={preset} type="button" className={`${small} parchment-button-secondary`} disabled={locked}
            onClick={() => setArmy(draft(preset, size, budget))}>{preset}</button>)}
        </div>
        <div className="muster-stage-actions online-ready">
          {!legal && <small className="muster-block">{army.length === 0 ? "Recruit at least one regiment." : "Keep your army within the crown budget and artillery limit."}</small>}
          <button type="button" className={`parchment-button ${own.ready ? "parchment-button-secondary" : "parchment-button-primary"}`}
            disabled={busy || !legal} onClick={ready}>{own.ready ? "Cancel ready" : "Ready to fight"}</button>
          {host && <>
            <button type="button" className="parchment-button parchment-button-primary parchment-button-large" disabled={busy || dirty || !!block}
              onClick={() => void run({ type: "start" })}>Start match</button>
            {block && <small className="online-start-block">{block}</small>}
          </>}
          {!host && own.ready && <small className="online-start-block">The host starts the battle when both armies are ready.</small>}
        </div>
      </aside>
    </div>
  </main>
  </>;
}
