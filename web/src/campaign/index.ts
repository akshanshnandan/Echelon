// Public API of the headless campaign core. `bridge-sim.ts` (battle engine adapter, Node only) is
// deliberately not re-exported so browser code can import the core without pulling in node:crypto.
export * from "./types";
export { fiveCrowns, scenarioById, scenarios, validateScenario } from "./map";
export { createCampaign, resolveTurn, stateDigest, type TurnResult } from "./campaign";
export { analyticBridge, checkOutcome, type BattleEncounter, type BattleOutcome, type BattleSide, type TacticalBridge } from "./bridge";
export { acceptsAlliance, acceptsPeace, diplomacyProblem } from "./diplomacy";
export { validateOrders, pathProblem, recruitProblem } from "./orders";
export { loadCampaign, newSession, playTurn, replayCampaign, saveCampaign, type CampaignSave, type CampaignSession } from "./save";
export { scriptedOrders, scriptedOrderSet } from "./ai";
export {
  activeMandates, applyMandate, delegate, describeOrder, governedOrderSet, governorOrders, playGovernedTurn, revoke, threatenedProvinces, verifyGovernors,
} from "./governor";
export { mandateProblem, maxMandateTurns, postures } from "./mandate";
export { detachments, type Detachment } from "./detachments";
export {
  fieldHandoff, foughtBattle, foughtProblem, handoffBridge, handoffResolver, handoffVersion, maxFieldActions, maxFieldTicks,
  outcomeOfFought, pendingBattle, previewBattle, refight, sideOf, type FieldHandoff, type PendingBattle,
} from "./handoff";
export { canonicalJson, digestOf, sha256 } from "./digest";
export * as world from "./world";
