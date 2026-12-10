# AI Arena copy: Learned General (preview)

Workstream C, M-C2. This is the copy for @imperial-ui to place on the AI Arena page (`/experimental/battlefield/?arena=v2`).
Every number below comes from `web/src/live-ai/policy-registry.json`, and each one can be checked with the
command and artifact listed. Keep the numbers and qualifiers together. If space is short, drop whole
sentences, not the qualifiers.

## Picker option (one line)

> Learned General (100k) · preview

## Short description (under the picker, about 2 lines)

> A small neural network trained with reinforcement learning to command 4 Vanguard regiments. It runs in
> your browser, and the server checks the replay. This is a preview research model with known weaknesses.

## Stats panel

| Label | Value | Qualifier to show with it |
| --- | --- | --- |
| Against the four handcrafted generals | **73 of 80** wins | Fresh test seeds, 10 terrains, both sides; all 80 games are distinct |
| Research held-out test | **70 of 72** wins | Only 64 of these games are distinct (62 wins), because two seeds replay identically on fixed Crossroads |
| Training | 100,000 decisions | 4 Vanguard v 4 Vanguard, Crossroads only |
| Invalid orders | 0 | Across 26,193 decisions in Workstream C evaluations |
| Thinking time | about 0.3 ms per decision (median) | Browser, single thread |

## Known weaknesses (always shown, not collapsible)

> - It has only ever commanded the Vanguard army. With the Bulwark army it lost all 60 test games.
> - It was trained with 4 regiments. With 8 regiments it won 5 of 24 games, and with 15 it won none.
>   For that reason the Arena offers it only in 4-regiment battles on Crossroads and Orchard.
> - It has never been tested against human players.

## Footnote

> Arena matches use the Arena's own practice seeds (1000–1999), which are not part of any reported result.
> Evaluation details: docs/workstreams/c-ai.md. Model registry: web/src/live-ai/policy-registry.json.

## Do not say

- "Beats humans", "superhuman", "unbeatable", "learned strategy", or anything that implies human play-testing.
- "Wins 97%". Always give counts (73 of 80, 70 of 72) and the distinct-game qualifier.
- "Trained on every map" or "every army". It was trained on Crossroads with Vanguard only.
- Never mix the Play grid (80/90 against the scripted general, seeds 90101–90108) with the Arena numbers. If
  the Play grid is quoted, say "against Play's scripted general".

## Sources

| Claim | Registry evaluation id | Artifact | Command (from `web/`) |
| --- | --- | --- | --- |
| 73/80, distinct 73/80 | `live-arena` | `docs/workstreams/c-ai-eval-live.json` | `node field-arena/eval-live-policy.mjs --grid live --out ../docs/workstreams/c-ai-eval-live.json` |
| 70/72, distinct 62/64 | `phase38c-held-out` | `docs/phase38c/held-out.jsonl` | See docs/workstreams/c-ai-claims.md D1 |
| Bulwark 0/60 | `live-scripted-4-bulwark` | `docs/workstreams/c-ai-eval-live.json` | same as live |
| Size 8 5/24, size 15 0/24 | `live-scripted-larger` | `docs/workstreams/c-ai-eval-live.json` | same as live |
| 0 invalid orders in 26,193 decisions | development, live and play grids | `c-ai-eval-{development,live,play}.json` | see docs/workstreams/c-ai.md §6 |
| p50 0.30 ms | n/a | `docs/workstreams/c-ai-browser-latency.json` | see docs/workstreams/c-ai.md §6 |
