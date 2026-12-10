// Battle HUD keyboard and popover behaviour, kept apart from Battle.tsx so it can be tested directly.
// Presentation only: these helpers decide which order mode a key arms and which order menu is open;
// they never issue orders or touch the simulation.

/** Order modes a single key can arm. The command plates advertise the same keys as aria-keyshortcuts. */
export type HotkeyOrder = "move" | "charge" | "bayonet" | "withdraw";

/** Key (lower case) → order it arms. Command plates with `keys="X"` must arm `orderKeys[x]` when clicked. */
export const orderKeys: Readonly<Record<string, HotkeyOrder>> = { o: "move", c: "charge", r: "withdraw", b: "bayonet" };

export interface HotkeyContext {
  /** Replays inspect; they never order. */
  replay: boolean;
  /** Ruleset has charge and withdrawal orders (v3+). */
  tactical: boolean;
  /** Ruleset has bayonet charges (experimental preview rules). */
  experimental: boolean;
  /** Number of selected regiments. */
  selected: number;
}

/** The order mode a keydown arms, or undefined when the key is not an order hotkey here. */
export function hotkeyOrder(event: { key: string; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean },
  context: HotkeyContext): HotkeyOrder | undefined {
  if (event.ctrlKey || event.metaKey || event.altKey || event.key.length !== 1) return undefined;
  const order = orderKeys[event.key.toLowerCase()];
  if (!order) return undefined;
  if (order === "move") return !context.replay && context.selected > 0 ? order : undefined;
  if (!context.tactical) return undefined;
  if (order === "bayonet" && !context.experimental) return undefined;
  return order;
}

/** The kit's order menus (Tactics, Formation, More orders) are `<details class="imp-hud-command-menu">`. */
export const commandMenuSelector = "details.imp-hud-command-menu";

/** Closes every open order menu under `root` except `keep` (and menus containing it). Returns how many closed. */
export function closeCommandMenus(root: ParentNode, keep?: Element): number {
  let closed = 0;
  for (const menu of root.querySelectorAll<HTMLDetailsElement>(`${commandMenuSelector}[open]`)) {
    if (keep && (menu === keep || menu.contains(keep))) continue;
    menu.open = false;
    closed++;
  }
  return closed;
}

/**
 * Keeps at most one order menu open: opening one closes the others. `toggle` does not bubble, so the
 * listener runs in the capture phase. Returns the disposer.
 */
export function exclusiveCommandMenus(root: Document | HTMLElement): () => void {
  const toggled = (event: Event) => {
    const menu = event.target;
    if (menu instanceof HTMLDetailsElement && menu.open && menu.matches(commandMenuSelector)) closeCommandMenus(root, menu);
  };
  root.addEventListener("toggle", toggled, true);
  return () => root.removeEventListener("toggle", toggled, true);
}
