import { useEffect, useState } from "react";

/**
 * Simple and Commander interface modes.
 *
 * The mode is a client-side presentation preference only. It never reaches the
 * simulation, the command validators, the replay format, or a multiplayer
 * server, so both modes play the same battle under the same rules. Simple Mode
 * groups advanced orders and detailed readings behind menus; Commander Mode
 * shows the full command deck. Every action stays reachable in both modes.
 */
export type InterfaceMode = "simple" | "commander";

export const interfaceModeKey = "echelon-interface-mode";
export const interfaceModeEvent = "echelon-interface-mode-change";
export const defaultInterfaceMode: InterfaceMode = "simple";

export const interfaceModeLabels: Record<InterfaceMode, { name: string; summary: string }> = {
  simple: { name: "Simple", summary: "Essential orders and readings. Advanced orders stay under More orders." },
  commander: { name: "Commander", summary: "Every order, formation control, and detailed regiment reading on the command deck." },
};

export function parseInterfaceMode(value: unknown): InterfaceMode {
  return value === "commander" || value === "simple" ? value : defaultInterfaceMode;
}

function storage(): Storage | undefined {
  try { return typeof localStorage === "undefined" ? undefined : localStorage; } catch { return undefined; }
}

export function readInterfaceMode(): InterfaceMode {
  try { return parseInterfaceMode(storage()?.getItem(interfaceModeKey)); } catch { return defaultInterfaceMode; }
}

export function writeInterfaceMode(mode: InterfaceMode) {
  const next = parseInterfaceMode(mode);
  try { storage()?.setItem(interfaceModeKey, next); } catch { /* Private browsing: keep the in-memory choice. */ }
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent<InterfaceMode>(interfaceModeEvent, { detail: next }));
  return next;
}

/** Calls `listener` when the mode changes in this tab or another tab. */
export function subscribeInterfaceMode(listener: (mode: InterfaceMode) => void) {
  if (typeof window === "undefined") return () => undefined;
  const local = (event: Event) => listener(parseInterfaceMode((event as CustomEvent<InterfaceMode>).detail));
  const remote = (event: StorageEvent) => { if (event.key === interfaceModeKey) listener(parseInterfaceMode(event.newValue)); };
  window.addEventListener(interfaceModeEvent, local);
  window.addEventListener("storage", remote);
  return () => { window.removeEventListener(interfaceModeEvent, local); window.removeEventListener("storage", remote); };
}

export function useInterfaceMode(): [InterfaceMode, (mode: InterfaceMode) => void] {
  const [mode, setMode] = useState<InterfaceMode>(readInterfaceMode);
  useEffect(() => subscribeInterfaceMode(setMode), []);
  return [mode, next => setMode(writeInterfaceMode(next))];
}
