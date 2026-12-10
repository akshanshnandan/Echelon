/**
 * Play-flow seam for learned opponents. Game.tsx calls these few functions; presentation (picker
 * styling, copy placement) belongs to the imperial UI layer. Battles against a learned general use the
 * `field-v5` rules only, and fall back to the scripted coordinated general whenever the policy cannot run.
 */
import { draft } from "../gameplay/catalog";
import { automaticSpecial } from "../gameplay/factions";
import type { Setup } from "../gameplay/field";
import { readRecording, type Recording } from "../gameplay/recording";
import { version5 } from "../gameplay/rules-v5";
import { Session } from "../gameplay/session";
import type { PolicyNetwork } from "./network";
import { readPolicyRecording, type PolicyRecording } from "./recording";
import { findPolicy, policies, type PolicyEntry } from "./registry";
import { PolicySession, type PolicyStatus } from "./session";

export type Loader = (entry: PolicyEntry) => Promise<PolicyNetwork>;

/** Default loader: lazily imports the browser runtime so ORT is never in the main chunk. */
export const browserLoader: Loader = entry => import("./browser").then(module => module.loadBrowserPolicy(entry));

/** Policies offered as opponents, in registry order. */
export const opponentPolicies: readonly PolicyEntry[] = policies;

/** `?opponent=<policy id>` preselects a learned opponent (preview builds only). */
export function policyFromQuery(search: string): string | null {
  const id = new URLSearchParams(search).get("opponent");
  return id && findPolicy(id) ? id : null;
}

/** Why a policy cannot command this battle, or null when it can. */
export function unavailableReason(entry: PolicyEntry, config: Setup, ruleset: Recording["version"], tutorial = false) {
  if (tutorial) return "The tutorial always uses the scripted general.";
  if (ruleset !== version5) return "Learned generals play the current Field Command rules only.";
  if (!entry.supportedSizes.includes(config.size))
    return `This general supports ${entry.supportedSizes.join(", ")} regiments per side.`;
  return null;
}

/**
 * The setup a battle actually uses. A learned general that can command this battle fields the preset army it
 * was trained with (`entry.army`) at the same budget, instead of Play's default Bulwark draft, which it was
 * never trained on and loses with. Unchanged for scripted battles. Game.tsx shows this army on the review.
 */
export function opponentSetup(config: Setup, ruleset: Recording["version"], policyId: string | null, tutorial = false): Setup {
  const entry = policyId ? findPolicy(policyId) : undefined;
  if (!entry || unavailableReason(entry, config, ruleset, tutorial)) return config;
  const red = draft(entry.army, config.size, config.budget);
  return { ...config, red, redSpecial: automaticSpecial(red, config.redFaction ?? "neutral", config.budget) };
}

/** A Session for Battle.tsx: a PolicySession when the chosen policy can play this battle, else the scripted Session. */
export function createBattleSession(config: Setup, ruleset: Recording["version"], policyId: string | null,
  options: { tutorial?: boolean; loader?: Loader } = {}): Session {
  const entry = policyId ? findPolicy(policyId) : undefined;
  if (!entry || unavailableReason(entry, config, ruleset, options.tutorial)) return new Session(config, ruleset);
  const loader = options.loader ?? browserLoader;
  return new PolicySession(opponentSetup(config, ruleset, policyId, options.tutorial), entry, () => loader(entry));
}

export type OpponentInfo = { id: string; label: string; description: string; status: PolicyStatus;
  fallbackFromTick: number | null; fallbackReason: string | null };

/** What the UI may show about a learned opponent; null for scripted battles. */
export function opponentInfo(session: Session | undefined): OpponentInfo | null {
  if (!(session instanceof PolicySession)) return null;
  return { id: session.entry.id, label: session.entry.label, description: session.entry.description, status: session.status,
    fallbackFromTick: session.battle.fallbackFromTick, fallbackReason: session.battle.fallbackReason };
}

/** The verifiable replay to download: `field-v5-policy-v1` for learned opponents, the classic recording otherwise. */
export function replayFor(session: Session): Recording | PolicyRecording {
  return session instanceof PolicySession ? session.policyRecording : session.recording;
}

/** Reads either replay format. Learned-general replays become a view-only Recording for the Battle player. */
export function readAnyRecording(text: string): { recording: Recording; policy: PolicyRecording["policy"] | null } {
  try {
    return { recording: readRecording(text), policy: null };
  } catch (classic) {
    let replay: PolicyRecording;
    try { replay = readPolicyRecording(text); } catch { throw classic; }
    return { policy: replay.policy, recording: { version: version5, setup: replay.setup, frames: replay.frames,
      events: replay.events, actions: replay.commands.filter(command => command.side === "blue")
        .map(({ tick, action }) => ({ tick, action })) } };
  }
}
