// Destinations shared by the global header and the homepage menu. Every href is relative to the
// page the player is on, so the same build works on production, staging, previews and localhost:
// the wordmark always returns to the current environment's home, never a hardcoded host.
export type ImperialDestination = "home" | "play" | "campaign" | "multiplayer" | "arena" | "replays" | "research" | "settings";

export interface ImperialLink {
  id: ImperialDestination;
  label: string;
  href: string;
}

/**
 * Unified preview builds play the V5 ruleset everywhere and host the Tournament Arena page. Local
 * experimental development servers (VITE_LOCAL_EXPERIMENTAL=1 on localhost) use the same routes;
 * this mirrors the rule the previous launch menu used, so no build changes destination.
 */
export function isUnifiedPreview() {
  if (import.meta.env.VITE_UNIFIED_PREVIEW === "1") return true;
  return import.meta.env.VITE_LOCAL_EXPERIMENTAL === "1" && typeof location !== "undefined" &&
    ["localhost", "127.0.0.1"].includes(location.hostname);
}

export function imperialHref(id: ImperialDestination, unified = isUnifiedPreview()): string {
  switch (id) {
    case "home": return "./";
    case "play": return unified ? "./field-command.html?v2preview=1" : "./field-command.html";
    case "campaign": return "./?view=campaign";
    case "multiplayer": return "./multiplayer.html";
    case "arena": return unified ? "./experimental/battlefield/?arena=v2" : "./?view=lab&tab=arena";
    case "replays": return "./?view=replays";
    case "research": return "./?view=lab&tab=overview";
    case "settings": return "./?view=settings";
  }
}

/** The centre navigation, in the order every interior page shows it. */
export const navigationOrder: { id: ImperialDestination; label: string }[] = [
  { id: "play", label: "Play" },
  { id: "campaign", label: "Campaign" },
  { id: "multiplayer", label: "Multiplayer" },
  { id: "arena", label: "AI Arena" },
  { id: "replays", label: "Replays" },
  { id: "research", label: "Research" },
  { id: "settings", label: "Settings" },
];

export function navigationLinks(unified = isUnifiedPreview()): ImperialLink[] {
  return navigationOrder.map(item => ({ ...item, href: imperialHref(item.id, unified) }));
}

/** Quick Battle starts immediately with a prepared army: no recruitment step. */
export function quickBattleHref(unified = isUnifiedPreview()) {
  return unified ? "./field-command.html?v2preview=1&quick=1" : "./field-command.html?quick=1";
}

export function customBattleHref(unified = isUnifiedPreview()) {
  return unified ? "./field-command.html?v2preview=1&army=custom" : "./field-command.html?army=custom";
}

/** Optional guided first battle (Field Command's existing tutorial). */
export function fieldTrainingHref(unified = isUnifiedPreview()) {
  return unified ? "./field-command.html?v2preview=1&training=1" : "./field-command.html?training=1";
}
