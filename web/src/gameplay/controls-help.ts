// Keyboard and mouse reference for the battle screens (Workstream B, M-B2 controls polish).
// Pure data: every entry mirrors a binding that exists in Battle.tsx (single player) or
// OnlineBattle.tsx (multiplayer). controls-help.test.ts pins the list per context so a binding
// that is removed or added must be reflected here. Presentation lives in ControlsHelp.tsx.

export type ControlsContext = {
  /** Multiplayer battle (no pause, no tactical hotkeys, no keyboard camera). */
  online?: boolean;
  /** Charge and withdrawal hotkeys exist (field-command v3 and later, not in replays). */
  tactical?: boolean;
  /** Bayonet hotkey exists (v4/v5 experimental rules). */
  bayonet?: boolean;
  /** The 3D battlefield is showing (rotate, tilt, orbit, follow). */
  threeD?: boolean;
  /** Single-player replay: clicks inspect, no orders, no stored divisions (M-B3, #357 note 2). */
  replay?: boolean;
};

export type ControlEntry = { keys: string; action: string };
export type ControlSection = { title: string; entries: ControlEntry[] };

export function controlsHelp({ online = false, tactical = false, bayonet = false, threeD = false, replay = false }: ControlsContext = {})
    : ControlSection[] {
  if (replay && !online) return replayHelp(threeD);
  const selection: ControlEntry[] = [
    { keys: "Left-click", action: "Select a regiment" },
    { keys: "Shift + left-click", action: "Add or remove a regiment from the selection" },
    { keys: "Left-drag", action: "Box-select your regiments (hold Shift to add)" },
    { keys: "1–9", action: online ? "Select a stored group" : "Select a division" },
    { keys: "Ctrl or Shift + 1–9", action: online ? "Store the selection as a group" : "Store the selection as a division" },
    { keys: "Escape", action: "Cancel the armed order, then clear the selection" },
  ];
  const orders: ControlEntry[] = [
    { keys: "Right-click ground", action: online ? "Move there" : "Move there (during deployment: place inside the blue zone)" },
    { keys: "Right-click enemy", action: "Attack that formation" },
    { keys: "Right-drag", action: "Move and face along the drag" },
    { keys: "Shift + right-click", action: "Queue after current orders (up to 12)" },
  ];
  if (!online) {
    orders.push({ keys: "Alt + hover", action: "Preview where each regiment would stand" });
    orders.push({ keys: "O", action: "Arm the Order button (then click a destination or enemy)" });
  }
  if (!online && tactical) {
    orders.push({ keys: "C", action: "Charge with the selected cavalry" });
    orders.push({ keys: "R", action: "Withdraw to a chosen point" });
    if (bayonet) orders.push({ keys: "B", action: "Bayonet charge with line or elite infantry" });
  }
  const camera: ControlEntry[] = [
    { keys: "Mouse wheel", action: "Zoom" },
    { keys: "Middle-drag", action: "Pan the view" },
  ];
  if (!online) {
    camera.push({ keys: "W A S D", action: "Pan the view" });
    if (threeD) {
      camera.push({ keys: "Q / E", action: "Rotate the view" });
      camera.push({ keys: "Z / X", action: "Tilt the view" });
      camera.push({ keys: "Shift, Ctrl or Alt + middle-drag", action: "Orbit the view" });
      camera.push({ keys: "F", action: "Follow the first selected regiment" });
    }
    camera.push({ keys: "Space", action: "Pause or resume the battle" });
  }
  return [{ title: "Selection", entries: selection }, { title: "Orders", entries: orders }, { title: "Camera and time", entries: camera }];
}

/** Replays mirror Battle.tsx with `replay` set: no right-click, no O, no 1–9 divisions, no tactical keys. */
function replayHelp(threeD: boolean): ControlSection[] {
  const selection: ControlEntry[] = [
    { keys: "Left-click", action: "Inspect a regiment of either army" },
    { keys: "Left-drag", action: "Box-select your regiments" },
    { keys: "Escape", action: "Clear the selection" },
  ];
  const camera: ControlEntry[] = [
    { keys: "Mouse wheel", action: "Zoom" },
    { keys: "Middle-drag", action: "Pan the view" },
    { keys: "W A S D", action: "Pan the view" },
  ];
  if (threeD) {
    camera.push({ keys: "Q / E", action: "Rotate the view" });
    camera.push({ keys: "Z / X", action: "Tilt the view" });
    camera.push({ keys: "Shift, Ctrl or Alt + middle-drag", action: "Orbit the view" });
    camera.push({ keys: "F", action: "Follow the first selected regiment" });
  }
  camera.push({ keys: "Space", action: "Pause or resume the replay" });
  return [{ title: "Selection", entries: selection }, { title: "Camera and time", entries: camera }];
}

/**
 * The feedback a player sees when an order is not carried out, for the help panel: where to look
 * when a regiment "isn't doing" what was asked.
 */
export const feedbackHelp = [
  "A refused order says why under the command bar (for example \"2 are not cavalry\" or \"There is no room for those formations there\").",
  "If only some selected regiments can obey, those act and the message explains the rest.",
  "Disabled order buttons explain themselves when hovered.",
];
