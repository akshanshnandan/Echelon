// Pure URL <-> view mapping for the main site shell, so the browser Back and
// Forward buttons move between Echelon screens instead of leaving the site.

export type AppView = "home" | "play" | "replay" | "lab" | "campaign" | "settings";
export type LabTab = "arena" | "experiments" | "overview";

export interface Location {
  view: AppView;
  tab: LabTab;
}

function labTab(value: string | null): LabTab {
  return value === "experiments" || value === "overview" ? value : "arena";
}

/** Reads the screen a URL query string refers to. */
export function locationFromSearch(search: string): Location {
  const query = new URLSearchParams(search);
  const tab = labTab(query.get("tab"));
  const view = query.get("view");
  if (query.has("challenge") || view === "legacy") return { view: "play", tab };
  if (view === "lab") return { view: "lab", tab };
  if (view === "replays" || view === "replay") return { view: "replay", tab };
  if (view === "campaign" || view === "settings") return { view, tab };
  return { view: "home", tab };
}

/** Builds the query string for a screen ("" for the home page). */
export function searchFor(view: AppView, tab: LabTab): string {
  if (view === "play") return "?view=legacy";
  if (view === "replay") return "?view=replays";
  if (view === "lab") return `?view=lab&tab=${tab}`;
  if (view === "campaign" || view === "settings") return `?view=${view}`;
  return "";
}

/** True when the current URL already points at the given screen. */
export function sameLocation(search: string, view: AppView, tab: LabTab): boolean {
  const current = locationFromSearch(search);
  if (current.view !== view) return false;
  return view !== "lab" || current.tab === tab;
}
