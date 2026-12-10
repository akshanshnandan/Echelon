import { useEffect, useState } from "react";
import { previewDraft } from "./api";
import type { Army, Config, Kind } from "./types";
import { UnitArtwork } from "./CommandBattlefield";
import { challengeFromSetup, challengeLink } from "./challenge";
import { HistoricalPanel, ImperialButton, NoticeMessage, PageHeading, ParchmentButton } from "./imperial/components";

export const trainedCommandLabels:Record<string,string> = {
  ppo_b_seed1:"PPO-B · 8K (historical, 4v4)",
  ppo_fixed_seed1_50k:"PPO fixed · 50K (experimental, 4v4)",
  ppo_mixed_seed1_50k:"PPO mixed · 50K (experimental, 4v4)",
};
export const isTrainedCommand=(code:string)=>Object.hasOwn(trainedCommandLabels,code);

export type SetupState = {
  ruleset: "Classic" | "Expanded" | "Command";
  map: "open_field" | "ridge_forest";
  human_army: Army;
  opponent: string;
  first_army: Army;
  deployment: "fixed" | "random";
  seed: number;
  roster: Kind[] | null;
  size: "skirmish" | "field" | "grand";
};

export const initialSetup: SetupState = {
  ruleset: "Command",
  map: "open_field",
  human_army: "Blue",
  opponent: "balanced",
  first_army: "Blue",
  deployment: "fixed",
  seed: 42,
  roster: null,
  size: "skirmish",
};

type Props = {
  config: Config;
  initial?: SetupState;
  onStart: (setup: SetupState) => void;
  busy?: boolean;
  error?: string;
};

export function Setup({
  config,
  initial = initialSetup,
  onStart,
  busy,
  error,
}: Props) {
  const [setup, setSetup] = useState<SetupState>(initial);
  const [roster, setRoster] = useState<Kind[]>(
    initial.roster ?? ["infantry", "infantry", "cavalry", "artillery"],
  );
  const [warning, setWarning] = useState("");
  const [shareStatus, setShareStatus] = useState("");
  const [preview, setPreview] = useState<Kind[]>([]);
  const costs = config.draft.units;
  const commandRules = config.command_sizes[setup.size];
  const draftRules = setup.ruleset === "Command" ? commandRules : config.draft;
  const gold = roster.reduce((sum, kind) => sum + costs[kind].gold, 0);
  const people = roster.reduce((sum, kind) => sum + costs[kind].manpower, 0);
  let shareLink: string | null = null;
  if (setup.ruleset === "Command") {
    try {shareLink = challengeLink(challengeFromSetup(setup, roster), window.location.origin, window.location.pathname);}
    catch { /* An incomplete draft has no share link. */ }
  }

  useEffect(() => {
    if (setup.ruleset !== "Expanded") return;
    let cancelled = false;
    previewDraft(roster, setup.opponent, setup.human_army, setup.seed)
      .then((data) => {
        if (!cancelled) setPreview(data.ai_roster);
      })
      .catch(() => {
        if (!cancelled) setPreview([]);
      });
    return () => {
      cancelled = true;
    };
  }, [roster, setup.ruleset, setup.opponent, setup.human_army, setup.seed]);

  function mode(value: "Classic" | "Expanded" | "Command") {
    if (value === "Expanded" && setup.ruleset !== "Expanded") setRoster(["infantry", "cavalry", "artillery"]);
    if (value === "Command" && setup.ruleset !== "Command") setRoster(config.command_sizes[setup.size].preset);
    setSetup({
      ...setup,
      ruleset: value,
      opponent: value === "Classic" ? "heuristic" : "balanced",
      deployment: value === "Classic" ? "fixed" : "random",
    });
    setWarning("");
  }
  function buy(kind: Kind) {
    if (roster.length >= draftRules.maximum) {
      setWarning("Formation limit reached");
      return;
    }
    if (gold + costs[kind].gold > draftRules.gold) {
      setWarning("Not enough gold");
      return;
    }
    if (people + costs[kind].manpower > draftRules.manpower) {
      setWarning("Manpower capacity exceeded");
      return;
    }
    setRoster([...roster, kind]);
    setWarning("");
  }
  function remove(index: number) {
    setRoster(roster.filter((_, i) => i !== index));
    setWarning("");
  }

  return (
    <div className="setup-layout page-enter">
      <PageHeading title="Choose a battle mode" eyebrow="Original simulator" className="setup-heading">
        <p>
          Set the conditions. Build your force. Every order from here is
          yours.
        </p>
      </PageHeading>
      <div className="setup-columns">
        <HistoricalPanel className="setup-main" title="Rules of engagement">
          <p className="setup-launch"><ParchmentButton size="compact" href="./field-command.html">Play Field Command</ParchmentButton> <a href="./field-command.html?quick=1">Quick Battle</a></p>
          <p>Field Command runs in your browser against a scripted opponent. Original Command v4 uses the server, including its supported trained opponents.</p>
          <div className="segmented" role="group" aria-label="Ruleset">
            {(["Classic", "Expanded", "Command"] as const).map((value) => (
              <button
                key={value}
                className={setup.ruleset === value ? "active" : ""}
                onClick={() => mode(value)}
              >
                {value}
                <small>
                  {value === "Classic"
                    ? "Original three formations"
                    : value === "Expanded" ? "Draft your own army" : "Real-time battlefield"}
                </small>
              </button>
            ))}
          </div>
          <div className="field-grid">
            {setup.ruleset === "Command" && <label>
              Battlefield
              <select className="imp-input" aria-label="Battlefield map" value={setup.map} onChange={(e) => setSetup({ ...setup, map: e.target.value as SetupState["map"] })}>
                <option value="open_field">Open Field</option>
                <option value="ridge_forest">Ridge and Forest</option>
              </select>
            </label>}
            {setup.ruleset === "Command" && <label>Battle size<select className="imp-input" aria-label="Battle size" value={setup.size} onChange={(e) => {const size=e.target.value as SetupState["size"];setSetup({...setup,size,opponent:isTrainedCommand(setup.opponent) && size !== "skirmish" ? "balanced" : setup.opponent});setRoster(config.command_sizes[size].preset);setWarning("");}}><option value="skirmish">Skirmish · 4 per side</option><option value="field">Field battle · 8 per side</option><option value="grand">Grand battle · 15 per side</option></select></label>}
            <label>
              Your army
              <select className="imp-input"
                aria-label="Your army"
                value={setup.human_army}
                onChange={(e) =>
                  setSetup({ ...setup, human_army: e.target.value as Army })
                }
              >
                <option>Blue</option>
                <option>Red</option>
              </select>
            </label>
            {setup.ruleset !== "Command" && <label>
              First move
              <select className="imp-input"
                aria-label="First move"
                value={setup.first_army}
                onChange={(e) =>
                  setSetup({ ...setup, first_army: e.target.value as Army })
                }
              >
                <option>Blue</option>
                <option>Red</option>
              </select>
            </label>}
            <label>
              Opponent
              <select className="imp-input"
                aria-label="Opponent"
                value={setup.opponent}
                onChange={(e) =>
                  setSetup({ ...setup, opponent: e.target.value, size:isTrainedCommand(e.target.value) ? "skirmish" : setup.size })
                }
              >
                {(setup.ruleset === "Classic"
                  ? config.classic_opponents
                  : setup.ruleset === "Command" ? (config.command_opponents ?? ["balanced", "aggressive", "defensive"]).filter((name)=>!isTrainedCommand(name) || setup.size === "skirmish") : config.expanded_opponents
                ).map((name) => (
                  <option key={name} value={name}>
                    {trainedCommandLabels[name] ?? (name === "ppo"
                      ? "Trained PPO"
                      : `${name[0].toUpperCase()}${name.slice(1)}${setup.ruleset === "Expanded" ? " doctrine" : " general"}`)}
                  </option>
                ))}
              </select>
            </label>
            {setup.ruleset !== "Command" && <label>
              Deployment
              <select className="imp-input"
                aria-label="Deployment"
                value={setup.deployment}
                disabled={setup.ruleset === "Expanded"}
                onChange={(e) =>
                  setSetup({
                    ...setup,
                    deployment: e.target.value as "fixed" | "random",
                  })
                }
              >
                <option value="fixed">Fixed</option>
                <option value="random">Seeded random</option>
              </select>
            </label>}
            <label>
              Battle seed
              <input className="imp-input"
                aria-label="Battle seed"
                type="number"
                min="0"
                max="2147483647"
                value={setup.seed}
                onChange={(e) =>
                  setSetup({
                    ...setup,
                    seed: Math.max(0, Number(e.target.value)),
                  })
                }
              />
            </label>
          </div>
        </HistoricalPanel>
        {/* Plain heading, not a labelled region: "Assemble your army" must not shadow the "Your army" field label. */}
        <HistoricalPanel className="roster-panel">
          <div className="imp-panel__head"><h2 className="imp-panel__title">{setup.ruleset === "Expanded" ? "Assemble your army" : setup.ruleset === "Command" ? "Command formation" : "Classic formation"}</h2></div>
          {setup.ruleset === "Expanded" || setup.ruleset === "Command" ? (
            <>
              <div className="resource-row">
                <div>
                  <strong>{(draftRules.gold - gold).toLocaleString()}</strong>
                  <span>GOLD LEFT</span>
                </div>
                <div>
                  <strong>{draftRules.manpower - people}</strong>
                  <span>MANPOWER LEFT</span>
                </div>
                <div>
                  <strong>{draftRules.maximum - roster.length}</strong>
                  <span>SLOTS LEFT</span>
                </div>
              </div>
              <div className="unit-market">
                {(Object.keys(costs) as Kind[]).map((kind) => (
                  <div className="market-card" key={kind}>
                    <div className={`market-icon ${kind}`}><UnitArtwork kind={kind} army="Blue" /></div>
                    <div>
                      <strong>{kind[0].toUpperCase() + kind.slice(1)}</strong>
                      <small>
                        {costs[kind].gold.toLocaleString()} gold ·{" "}
                        {costs[kind].manpower} manpower
                      </small>
                      <small>
                        HP {costs[kind].health} · Move {costs[kind].movement} ·
                        Range {costs[kind].attack_range}
                      </small>
                    </div>
                    <button
                      aria-label={`Recruit ${kind}`}
                      onClick={() => buy(kind)}
                    >
                      +
                    </button>
                  </div>
                ))}
              </div>
              <div className="roster-list">
                <span className="mini-heading">
                  YOUR FORMATIONS · {roster.length}/{draftRules.maximum}
                </span>
                {roster.map((kind, index) => (
                  <div key={`${kind}-${index}`} className="roster-slot">
                    <span className="roster-unit"><UnitArtwork kind={kind} army="Blue" />{String(index + 1).padStart(2, "0")} &nbsp; {kind.toUpperCase()}</span>
                    <button
                      aria-label={`Remove ${kind} ${index + 1}`}
                      onClick={() => remove(index)}
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
              {setup.ruleset === "Command" && <ParchmentButton size="compact" className="setup-preset" onClick={() => {setRoster(commandRules.preset);setWarning("");}}>Use balanced preset</ParchmentButton>}
              <div className="ai-preview">
                <span className="mini-heading">
                  ENEMY INTELLIGENCE · {setup.opponent.toUpperCase()}
                </span>
                <p>
                  {setup.ruleset === "Command" ? "Enemy drafts independently within the same budget." : preview.length
                    ? preview
                        .map((k) => k[0].toUpperCase() + k.slice(1))
                        .join(" / ")
                    : "Preparing draft…"}
                </p>
                <small>{isTrainedCommand(setup.opponent) ? "Trained neural policy. It chooses one masked high-level command every three simulation seconds; the battle engine executes it. Development-tested on 4v4 only. Live play requires the server operator to enable trusted inference." : `${({balanced:"A flexible mix of all three arms.",cavalry:"Fast riders seek exposed lines and batteries.",artillery:"Long-range fire controls the approach.",infantry:"A strong line favors steady defense."} as Record<string,string>)[setup.opponent] ?? "Programmed drafting doctrine."} Programmed strategy, not a trained neural network.`}</small>
              </div>
            </>
          ) : (
            <div className="classic-roster">
              <p>Two equal armies. Three formations each.</p>
              <div>
                INFANTRY <span>·</span> CAVALRY <span>·</span> ARTILLERY
              </div>
              <small>
                Classic keeps the original research rules and checkpoint encoding intact.
              </small>
            </div>
          )}
          {(warning || error) && (
            <p className="form-error" role="alert">
              <NoticeMessage text={warning || error || ""} />
            </p>
          )}
          {(setup.ruleset === "Expanded" || setup.ruleset === "Command") && <div className="deploy-label">DEPLOY ARMY / CONFIRM ROSTER</div>}
          <ImperialButton
            className="start-button"
            disabled={busy || (isTrainedCommand(setup.opponent) && (setup.size !== "skirmish" || roster.length !== 4 || !config.command_opponents?.includes(setup.opponent))) || ((setup.ruleset === "Expanded" || setup.ruleset === "Command") && roster.length < (setup.ruleset === "Command" ? 2 : 1))}
            onClick={() =>
              onStart({
                ...setup,
                roster: setup.ruleset === "Expanded" || setup.ruleset === "Command" ? roster : null,
              })
            }
          >
            {busy ? "Preparing battlefield…" : "Begin battle"}
          </ImperialButton>
          {shareLink && <div className="challenge-share">
            <ParchmentButton size="compact" onClick={() => {if (!navigator.clipboard) {setShareStatus("Copy unavailable; open the link instead");return;} void navigator.clipboard.writeText(shareLink).then(() => setShareStatus("Challenge link copied")).catch(() => setShareStatus("Copy unavailable; open the link instead"));}}>Copy challenge link</ParchmentButton>
            <a href={shareLink}>Open challenge link</a>
            {shareStatus && <span role="status">{shareStatus}</span>}
          </div>}
        </HistoricalPanel>
      </div>
    </div>
  );
}
