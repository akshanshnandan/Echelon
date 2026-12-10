/**
 * Lazily imported half of the live policy runtime. PolicySession imports this module dynamically once a
 * network has loaded, so the observation encoder, candidate menu and commander stay out of the Play page's
 * initial JavaScript. Scripted battles never fetch it.
 */
import type { Setup, Side } from "../gameplay/field";
import { PolicyCommander } from "./commander";
import type { PolicyNetwork } from "./network";
import { candidateContext } from "./observation";

export function createPolicyCommander(network: PolicyNetwork, setup: Setup, side: Side) {
  return new PolicyCommander(network, candidateContext(setup, side));
}
