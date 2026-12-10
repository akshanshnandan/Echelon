// Dev-only fixture for the Battle HUD kit (open /hud-kit.html on the dev server). Static sample data,
// no simulation: it exists so the HUD can be screenshotted and reviewed without starting a battle.
import { StrictMode, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import "../../command-ui.css";
import { BattleHudLayout, CommandBar, CommandButton, CommandMenu, HudBrand, HudObjective, HudRegimentCard, HudRoster,
  HudTimeControls, LeaveBattleDialog, MinimapFrame, UnitDetailsPanel } from ".";

const regiments = [
  { id: 0, name: "1. Line Infantry", kind: "infantry", alive: 112, total: 120, morale: .86, status: "Holding" },
  { id: 1, name: "2. Grenadiers", kind: "grenadier", alive: 96, total: 100, morale: .93, status: "Advancing" },
  { id: 2, name: "3. Light Infantry", kind: "light", alive: 61, total: 90, morale: .58, status: "Skirmishing" },
  { id: 3, name: "4. Hussars", kind: "cavalry", alive: 70, total: 80, morale: .77, status: "Ready" },
  { id: 4, name: "5. Foot Artillery", kind: "artillery", alive: 24, total: 30, morale: .81, status: "Reloading" },
];

function Demo() {
  const [selected, setSelected] = useState(0);
  const [running, setRunning] = useState(true);
  const [map, setMap] = useState(true);
  const [speed, setSpeed] = useState(1);
  const dialog = useRef<HTMLDialogElement>(null);
  const unit = regiments[selected];
  return <BattleHudLayout
    top={<>
      <div><HudBrand onHome={() => dialog.current?.showModal()} /></div>
      <HudObjective title="Crossroads" status={running ? "Battle" : "Paused"} clock="2:35" label="Objective" value="Contested"
        sides={[{ side: "blue", label: "You", text: "31/85s", value: 62, max: 170 }, { side: "red", label: "Opponent", text: "18/85s", value: 36, max: 170 }]} />
      <HudTimeControls phase="battle" running={running} onBegin={() => setRunning(true)} onToggle={() => setRunning(!running)}
        speed={speed} speeds={[0.5, 1, 2, 4]} onSpeed={setSpeed} onHelp={() => undefined} />
    </>}
    stage={<div style={{ position: "absolute", inset: 0, background: "radial-gradient(ellipse at 50% 40%, #5d6b3c, #2f3a22 70%, #1b2014)" }}>
      <div style={{ position: "absolute", right: 16, bottom: 16, width: 240 }}>
        <MinimapFrame open={map} onToggle={() => setMap(!map)}>
          <svg viewBox="0 0 200 130" width="100%"><rect width="200" height="130" fill="#b9a37a" /><circle cx="100" cy="65" r="16" fill="none" stroke="#5a3d22" />
            <path d="M0 65h200M100 0v130" stroke="#8a6a3c" strokeWidth="4" opacity=".6" /></svg>
        </MinimapFrame>
      </div>
      <LeaveBattleDialog dialogRef={dialog} destination="home" exitLabel="Change army" onStay={() => dialog.current?.close()} onLeaveArmy={() => undefined} />
    </div>}
    bottom={<>
      <UnitDetailsPanel title={unit.name.replace(/^\d+\. /, "")} subtitle={unit.status}
        stats={[{ label: "Fit", value: unit.alive }, { label: "Morale", value: Math.round(unit.morale * 100), tone: unit.morale < .6 ? "warn" : "good" },
          { label: "Range", value: "12" }, { label: "Orders", value: 1 }]} />
      <div style={{ display: "grid", gap: ".45rem", minWidth: 0 }}>
        <CommandBar>
          <CommandButton icon="move" label="Move" ariaLabel="Order" pressed onClick={() => undefined} />
          <CommandButton icon="attack" label="Attack" onClick={() => undefined} />
          <CommandButton icon="hold" label="Hold" onClick={() => undefined} />
          <CommandButton icon="charge" label="Charge" onClick={() => undefined} />
          <CommandButton icon="retreat" label="Withdraw" onClick={() => undefined} />
          <CommandMenu icon="queue" label="More orders">
            <CommandButton icon="queue" label="Queue" onClick={() => undefined} />
            <CommandButton icon="stop" label="Stop" onClick={() => undefined} />
            <CommandButton icon="rally" label="Rally" disabled onClick={() => undefined} />
          </CommandMenu>
        </CommandBar>
        <HudRoster label="Formation orders">
          {regiments.map(entry => <HudRegimentCard key={entry.id} {...entry} selected={entry.id === selected}
            onPick={() => setSelected(entry.id)} onInspect={() => undefined} />)}
        </HudRoster>
      </div>
    </>} />;
}

createRoot(document.getElementById("root")!).render(<StrictMode><Demo /></StrictMode>);
