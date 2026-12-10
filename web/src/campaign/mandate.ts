// Shape checks for offline-governor mandates and reports (M-D4). Kept apart from governor.ts so that
// save.ts can validate saves without importing the governor (which itself builds on save.ts).
import { canonicalJson } from "./digest";
import { governorVersion, type CampaignState, type Mandate, type Posture, type TurnRecord } from "./types";

export const postures: readonly Posture[] = ["hold", "defend", "opportunistic"];
/** Longest mandate, in turns. A player must renew authority rather than grant it indefinitely. */
export const maxMandateTurns = 20;

const isObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const sameKeys = (value: Record<string, unknown>, keys: string[]) =>
  Object.keys(value).sort().join(",") === [...keys].sort().join(",");
const turnNumber = (value: unknown) => Number.isSafeInteger(value) && (value as number) >= 1;

/** Mandates still in force at `state.turn` or later: not expired, and the nation not eliminated. */
export const currentMandates = (state: CampaignState, mandates: readonly Mandate[] | undefined) =>
  (mandates ?? []).filter(m => m.until >= state.turn && !state.nations.find(n => n.id === m.nation)?.eliminated);

/** Why a value is not a well-formed mandate for one of `nations`, or null. Timing against the current turn is checked by the caller. */
export function mandateProblem(value: unknown, nations: readonly string[]): string | null {
  if (!isObject(value) || !sameKeys(value, ["nation", "posture", "from", "until", "limits"])) return "malformed";
  if (typeof value.nation !== "string" || !nations.includes(value.nation)) return "unknown-nation";
  if (!postures.includes(value.posture as Posture)) return "unknown-posture";
  if (!turnNumber(value.from) || !turnNumber(value.until) || (value.until as number) < (value.from as number)) return "bad-window";
  if ((value.until as number) - (value.from as number) >= maxMandateTurns) return "too-long";
  const limits = value.limits;
  if (!isObject(limits) || !sameKeys(limits, ["proposePeace", "proposeAlliance", "maxSpend", "disband", "keepCapitalGarrison"])) return "malformed-limits";
  for (const key of ["proposePeace", "proposeAlliance", "disband", "keepCapitalGarrison"]) if (typeof limits[key] !== "boolean") return "malformed-limits";
  if (!Number.isSafeInteger(limits.maxSpend) || (limits.maxSpend as number) < 0) return "bad-spend-limit";
  return null;
}

/** Why a turn record's `governed` field is inconsistent, or null. */
export function governedProblem(record: TurnRecord, nations: readonly string[]): string | null {
  if (!("governed" in record)) return null;
  const reports = record.governed as unknown;
  if (!Array.isArray(reports) || !reports.length) return "governed must be a non-empty list";
  let previous = "";
  for (const report of reports) {
    if (!isObject(report) || !sameKeys(report, ["governor", "nation", "mandate", "orders", "filtered", "rationale"])) return "malformed governor report";
    if (report.governor !== governorVersion) return `unknown governor ${String(report.governor)}`;
    if (typeof report.nation !== "string" || report.nation <= previous) return "governor reports not sorted by nation";
    previous = report.nation;
    const mandate = report.mandate as Mandate;
    if (mandateProblem(mandate, nations) || mandate.nation !== report.nation) return "malformed mandate in governor report";
    if (record.turn < mandate.from || record.turn > mandate.until) return "governor acted outside its mandate";
    if (!Array.isArray(report.orders) || !Array.isArray(report.filtered) || !Array.isArray(report.rationale)) return "malformed governor report";
    if (!report.rationale.every(line => typeof line === "string")) return "malformed governor rationale";
    if (!report.filtered.every(f => isObject(f) && sameKeys(f, ["order", "reason"]) && typeof f.reason === "string")) return "malformed filtered order";
    if (canonicalJson(report.orders) !== canonicalJson(record.orders[report.nation] ?? null)) return "governor orders disagree with the recorded orders";
  }
  return null;
}
