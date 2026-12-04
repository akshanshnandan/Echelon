# Arena methodology and integration

## Controlled comparisons

The five new policies see the same v3 observation fields for their own seat and the same action menu generator. Both seats choose before either applies an order. At 5 simulation ticks per second they have one decision every 15 ticks, selecting a legal movement, target, withdrawal, stop or pass index for at most one formation. Planning policies re-rank at most 12 candidates at three abstract travel horizons. The policy time measurement covers choice computation, excluding creation of observations and legal menus. Timing data is excluded from the match digest; chosen orders and deterministic score components are included.

| General | Decision process |
| --- | --- |
| Tactical utility | Balance objective presence, nearby threats, enemy morale, formation type and redundant orders. |
| Objective strategy | Weight control of the central objective more heavily and reduce the weight of individual attacks. |
| Formation coordination | Give greater weight to friendly support and penalize over-concentrated move destinations. |
| Bounded lookahead | Give the largest weight to discounted travel-distance and exposure estimates from the top 12 immediate choices. |
| Hybrid planning | Combine immediate tactical scores and a smaller estimate of future objective influence. |

The lookahead approximates travel and exposure from public state. It does not step counterfactual battles. These are hand-coded reference policies. The native commander is evaluated only in its separate reference group, with original burst order behavior. In that group the constrained policy keeps its original budget. Formation coordination and hybrid planning are useful behavior references when deciding what later learned policies should be compared against.

The benchmark uses four development seeds across both maps, all three supported sizes and mirrored roster/deployment pairs. Ratings start at 1500 and use a 24-point update from each pair of matches, independently by protocol. Scores weight wins at one point and draws at half. Side counts and min–max seed scores expose observed variation. Four seeds are insufficient for precise generalization or independent per-match confidence intervals. Reserved scenarios remain sealed. Pair legs swap seats, rosters and corresponding deployment perturbations but terrain and individual v3 mechanics may still produce side effects.

## Future tactical snapshot adapters

Existing renderers use v3 read-only data through `resolveMap`, `sample` and `makeActors`. Future integration should register a new adapter for the new ruleset and keep a version pin on exports, recordings, tournaments, observations and actions. Normalize the new state into timestamped formation positions, facing, current and previous authoritative layout with transition progress, active stance and ability, personnel, objective or other victory state, stable faction presentation key and event IDs. The viewer can then interpolate visual state without stepping an engine. Only recorded event IDs and timestamps should trigger muzzle smoke, recoil or ability animations.

Add tagged procedural features with explicit geometry, terrain modifier, visual material and height only when published by the engine. Distinguish decoration from authored collision and defensive positions. For asymmetric scenarios and alternate victory conditions, capture mirrored geometry and seat-specific eligibility in the evaluation protocol. Do not combine ratings across different rules, roster restrictions or budgets. Larger rosters require separate mask and actor budget versions. Facing and directional modifiers must come from engine observations. Faction eligibility and bayonet or cavalry legal actions should be validated by the corresponding ruleset rather than recreated in Arena.

## Local Python bridge

`web/field-arena/worker.mjs` runs a persistent Node worker on stdin/stdout. A JSONL `reset` request supplies up to eight development environments. Each `step` accepts both seat indexes per environment, validates the entire batch before applying it, then advances one 15-tick window or to termination. A completed environment takes a null action pair. Replies contain a pinned observation schema, current legal menu and 526-entry mask. Index semantics are contextual. A fixed-size policy output must use the current mask and observe the menu features when choosing.

This is a local transport prototype rather than a gym adapter. The smoke policy checks deterministic resets, invalid-action rejection and identical rollouts. The versioned JSON layout favors traceability. For throughput studies, compare the same rollout with in-process Node, larger worker batches and fixed numeric tensors over a binary pipe. A future fixed observation encoding should define entity padding, presence masks, normalization and compatible action-index semantics before model training. Run scripted smoke and configuration-hash checks before evaluating trained artifacts. Keep local policy execution in Python and pass only masked choices to Node. This branch preserves Command v4 checkpoints and does not provide public code or model uploads.
