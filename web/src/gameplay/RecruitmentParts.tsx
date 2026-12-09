// Presentation pieces for the army composer. They render recruitment state
// that Game.tsx owns; none of them run or alter the simulation.
import { useEffect, useRef, type ReactNode } from "react";
import type { Size, UnitKind } from "./catalog";
import { centerOf, dimensions } from "./field";
import type { GeneratedBattlefield } from "./battlefield-generator";
import { terrainImage } from "./map";
import type { MapId } from "./terrain";
import type { BattleMode } from "./rules-v5";
import { Portrait } from "./PlayerManual";
import type { Block, RecruitClass } from "./recruitment";

/** Read-only battlefield picture painted with the battle's own terrain renderer. */
export function BattlefieldPreview({ size, map, generated, mode = "classic", deployment = true }: {
  size: Size; map?: MapId; generated?: GeneratedBattlefield; mode?: BattleMode; deployment?: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    const { width, height } = dimensions(size), center = centerOf(size);
    const scale = 640 / width;
    canvas.width = 640;
    canvas.height = Math.round(height * scale);
    context.drawImage(terrainImage(size, map, generated), 0, 0, canvas.width, canvas.height);
    context.save();
    context.scale(scale, scale);
    if (deployment) {
      // Deployment is limited to the outer quarter on each side.
      for (const [x, color] of [[0, "#5d8fbf"], [width * .75, "#b96a57"]] as const) {
        context.fillStyle = color + "2e";
        context.fillRect(x, 0, width * .25, height);
        context.strokeStyle = color + "aa";
        context.lineWidth = .45;
        context.setLineDash([1.6, 1.2]);
        context.strokeRect(x + .3, .3, width * .25 - .6, height - .6);
      }
      context.setLineDash([]);
    }
    const points = mode === "multiple" ? [-.22, 0, .22].map(offset => center.y + height * offset)
      : mode === "elimination" ? [] : [center.y];
    for (const y of points) {
      context.beginPath();
      context.arc(center.x, y, mode === "multiple" ? 8 : 10, 0, Math.PI * 2);
      context.fillStyle = "#ead39a44";
      context.fill();
      context.lineWidth = .9;
      context.strokeStyle = "#fff2c8";
      context.stroke();
    }
    context.restore();
  }, [size, map, generated, mode, deployment]);
  return <canvas ref={ref} className="battlefield-preview" aria-hidden="true" />;
}

const classPaths: Record<RecruitClass, ReactNode> = {
  Infantry: <><path d="M7 21 17 3" /><path d="M15.5 5.5 19 2" /><path d="M5 17l4 2" /></>,
  Ranged: <><path d="M6 3c7 3 7 15 0 18" /><path d="M6 3v18" /><path d="M4 12h14l-3-2m3 2-3 2" /></>,
  Cavalry: <path d="M7 20V12a5 5 0 0 1 10 0v8M5 20h4M15 20h4" />,
  Artillery: <><circle cx="8" cy="16" r="4" /><path d="M8 16 20 8M17 6l3 2-1.5 2" /></>,
};
export function ClassIcon({ name }: { name: RecruitClass }) {
  return <svg className="class-icon" viewBox="0 0 24 24" aria-hidden="true">{classPaths[name]}</svg>;
}

export type UnitCardInfo = {
  name: string; role: string; strength: string; weakness: string; cost: number;
  people: number; morale: number; range: number; ammo: number; speed: number;
  cooldown?: number; health?: number; faction?: string;
};
export function UnitCard({ kind, info, unitClass, replacing, block, commander, onRecruit }: {
  kind: UnitKind; info: UnitCardInfo; unitClass: RecruitClass; replacing: boolean; block: Block | null;
  commander: boolean; onRecruit: () => void;
}) {
  const reason = block ? `unit-block-${kind}-${info.name.replace(/\W+/g, "-").toLowerCase()}` : undefined;
  return <article className="muster-unit" data-blocked={block?.code} data-special={info.faction ? "" : undefined}>
    <figure>
      <Portrait kind={kind} />
      <figcaption><ClassIcon name={unitClass} />{unitClass}{info.faction && ` · ${info.faction}`}</figcaption>
      <span className="muster-cost" aria-label={`${info.cost} crowns`}>{info.cost}</span>
    </figure>
    <div className="muster-unit-body">
      <h3>{info.name}</h3>
      <p className="muster-unit-role">{info.role}</p>
      <dl className="muster-unit-stats">
        <div><dt>Men</dt><dd>{info.people}</dd></div>
        <div><dt>Morale</dt><dd>{info.morale}</dd></div>
        <div><dt>Range</dt><dd>{info.ammo ? info.range : "Melee"}</dd></div>
        <div><dt>Pace</dt><dd>{info.speed}</dd></div>
      </dl>
      <button type="button" className="parchment-button parchment-button-small muster-recruit-button"
        aria-disabled={block ? "true" : undefined} aria-describedby={reason}
        aria-label={`${replacing ? "Replace with" : "Recruit"} ${info.name}, ${info.cost} crowns`} onClick={onRecruit}>
        {replacing ? "Replace" : "Recruit"}
      </button>
      {block && <p className="muster-block" id={reason}>{block.short}</p>}
      <details open={commander || undefined}><summary>Details</summary>
        <p><b>Strength.</b> {info.strength}</p>
        <p><b>Weakness.</b> {info.weakness}</p>
        {info.cooldown !== undefined && <p className="muster-unit-extra">{info.cooldown}s reload · {info.ammo ? `${info.ammo} rounds` : "Melee"}
          {info.health !== undefined && ` · ${info.health} toughness`}</p>}
      </details>
    </div>
  </article>;
}
