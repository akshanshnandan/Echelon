/**
 * Early Access interest list (client side). Two switches must both be on before the form appears:
 * the build flag VITE_EARLY_ACCESS=1 and the server's `early_access.open`, which the server reports
 * only when durable storage and a privacy contact are configured. Default: off.
 */
export const EARLY_ACCESS_CONSENT_VERSION = "ea-v1-2026-12";
/** Shown next to the checkbox; must match echelon/early_access.py CONSENT_TEXT. */
export const EARLY_ACCESS_CONSENT_TEXT =
  "I want to hear about Echelon Early Access. Email me about it. I can remove my address at any time.";
export const REMOVAL_KEY = "echelon-early-access-removal";

export type EarlyAccessConfig = { open: boolean; consent_version: string; contact: string };

export function earlyAccessBuildEnabled(env: Record<string, unknown> = import.meta.env): boolean {
  return env.VITE_EARLY_ACCESS === "1";
}

/** True only when both switches are on and server and client agree on the consent text version. */
export function earlyAccessOpen(config: EarlyAccessConfig | undefined, env?: Record<string, unknown>): boolean {
  return earlyAccessBuildEnabled(env) && !!config?.open && config.consent_version === EARLY_ACCESS_CONSENT_VERSION;
}

export async function fetchEarlyAccessConfig(): Promise<EarlyAccessConfig | undefined> {
  const response = await fetch("/api/config", { cache: "no-store" });
  if (!response.ok) return undefined;
  const config = await response.json() as { early_access?: EarlyAccessConfig };
  return config.early_access;
}

async function post(path: string, body: unknown): Promise<Record<string, unknown>> {
  const response = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body), signal: AbortSignal.timeout(10000) });
  const result = await response.json().catch(() => ({})) as Record<string, unknown>;
  if (response.status === 429) throw Error("Too many attempts. Please try again later.");
  if (!response.ok) throw Error(typeof result.detail === "string" ? result.detail : "The list is unavailable right now.");
  return result;
}

export async function joinEarlyAccess(email: string, consent: boolean, website: string): Promise<void> {
  const result = await post("/api/early-access",
    { email, consent, consent_version: EARLY_ACCESS_CONSENT_VERSION, website });
  if (typeof result.removal_token === "string") localStorage.setItem(REMOVAL_KEY, result.removal_token);
}

export async function leaveEarlyAccess(): Promise<boolean> {
  const token = localStorage.getItem(REMOVAL_KEY);
  if (!token) return false;
  await post("/api/early-access/remove", { token });
  localStorage.removeItem(REMOVAL_KEY);
  return true;
}
