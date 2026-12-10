# Workstream D: Grand Campaign

Owner: grand-campaign (swarm worker). Branch: `feat/ws-d-campaign`, worktree `Echelon-ws-d-campaign`. Ports 5186/8786.

## Status

**M-D1, a headless deterministic campaign core, is implemented** and was accepted by verifier (#284).
It consists of TypeScript and unit tests only, and the battle engine is untouched.

**M-D2 is implemented:**

- the scripted AI budgets upkeep, and no nation goes unpaid in the soaks;
- the `simBridge` strength limit is documented;
- there is a hidden, dev-only parchment campaign map in `web/src/campaign-ui/`. It is reached only
  through `?campaign-dev=1` on a Vite dev server and has no navigation link.

Rules, contracts, save schema, design notes and visual direction are in
[`docs/CAMPAIGN_DESIGN.md`](../CAMPAIGN_DESIGN.md).

## Decisions

### Battle resolution

- **`simBridge` uses Arena V2 `playV2` for now.** `web/src/sim` does not exist; the engine is
  `web/src/gameplay/field*.ts`. Workstream B's `resolveBattle` has not landed yet, and
  PARALLEL_DEVELOPMENT says D never imports the Field classes directly. So `simBridge` goes through
  the existing headless deterministic runner. It runs FieldV5 through `OnlineMatch`, and the digest is
  re-verifiable with `reproduceV2`.
- **Battle seeds stay in the development pool.** They map into the dev pool [1000, 1999]. No reserved
  pool is used.
- **The bridge id is stored in saves.** Swapping in B's resolver means a new adapter id, not a silent
  change.
- **Swapping armies meet.** Hostile armies that swap provinces in the same movement round now meet:
  the later mover is intercepted. This is a campaign rule; it does not change the battle engine.

### Code layout and saves

- **`index.ts` leaves out `bridge-sim`.** That adapter is Node-only, so browser bundles must not import
  it.
- **The scripted AI is not filtered through the validator.** The soak test asserts that the validator
  accepts every scripted order, which makes it a cross-check of `validateOrders`.
- **The save digest is integrity only.** Authority comes from `replayCampaign`, which re-fights every
  battle.

### M-D2

- **The map is a dev-only entry, not an App view.**
  - `main.tsx` renders `CampaignDevPage` instead of `App` only when `import.meta.env.DEV` is true and
    the address has `campaign-dev=1`.
  - Production builds drop the branch, and `navigation.ts` and `App.tsx` are untouched.
- **The UI holds no rules.** Route legality, recruitment, diplomacy, the order verdicts, the ledger
  figures and turn resolution all come from core calls (CAMPAIGN_DESIGN §7).
  - A component test checks that ending a turn in the UI produces the same state digest as calling
    `playTurn` directly.
- **The imperial HUD kit is not on integration yet**, so the map uses only `--command-*` tokens with a
  `cmp-` prefix, and markup is kept simple for a one-for-one swap (#273/#276).
- **No simBridge fort or terrain modifier.** The Arena runner has no map for hills, forest, marsh or
  mountains and no fortification input, so there was no clean pre-battle deployment choice to add.
  The limit is documented instead.

## Tests

The tests are in `web/src/campaign/*.test.ts`. Run them with
`npx vitest run src/campaign --maxWorkers=1`.

| File | What it covers |
| --- | --- |
| `digest.test.ts` | SHA-256 vectors checked against node:crypto, canonical JSON, RNG reproducibility. |
| `orders.test.ts` | Illegal-order rejection: armies the nation does not own, unknown armies, adjacency, passage, movement, must-stop, duplicates, recruitment, malformed orders, diplomacy, eliminated nations. |
| `diplomacy.test.ts` | Transition table, peace acceptance and refusal, truce lifetime and expiry, alliances (shared enemy, stronger neighbour, clash), mutual proposals, breaking alliances, expulsion. |
| `economy.test.ts` | Ledger balance, income and upkeep formulas, exact recruitment cost, desertion when unpaid, no income while besieged, attrition versus foraging, province conservation. |
| `campaign.test.ts` | Scenario validity, determinism over 10 scripted turns, independence from order key order, input immutability, battle and retreat, surrender, interception, sieges with and without guns, lifting a siege, elimination. |
| `save.test.ts` | Byte-identical round trip, save → load → continue matching a continuous run, rejection of tampered saves and unknown versions, full replay, detection of a lying resolver. |
| `soak.test.ts` | 50-turn AI-vs-AI soak with five scripted AIs, per-turn invariants, zero rejections and zero unpaid upkeep, reproducible digest, save at turn 25 then continue, replay. Also 30-turn soaks on three more seeds, also with zero unpaid upkeep. |
| `ai.test.ts` | Upkeep budgeting: disbands the weakest armies first, never the last, until upkeep is covered. Recruits only from surplus with a reserve. Its orders pass the validator with no unpaid event. |
| `bridge-sim.test.ts` | Battle seeds stay in the dev pool, detachment sizing and trimming, a real engine battle reproduced twice, `verifySimBattle`. |
| `campaign-ui/campaignUi.test.tsx` | The dev gate is off by default and in production. Map geometry: closed outlines, shared border points, exactly the three barriers, distinct heraldry. Draft bookkeeping and wording. The page renders 25 provinces, banners only for the player's 2 armies, and the ledger projection. Plotting a march and ending the turn matches the core digest. The validator's insufficient-funds verdict is shown. The diplomacy dialog disables illegal options with reasons and queues war. |

Set `CAMPAIGN_LOG=1` to print the first 10 soak turns.

**Results at M-D1:**

- 48 campaign tests in 8 files pass (`--maxWorkers=1`), and `tsc --noEmit` exits 0.
- A 50-turn soak (seed 42, analytic bridge) takes about 0.5 s. Event counts across all 50 turns:

  | Event | Count |
  | --- | --- |
  | wars declared | 10 |
  | peaces signed | 9 |
  | alliances formed | 4 |
  | battles | 15 |
  | sieges | 21 |
  | captures | 20 |
  | turns in which a nation could not pay upkeep | 39 |
  | rejected orders | 0 |

- **AI economy (fixed in M-D2).** The trivial scripted AI often ran short of upkeep money after losing
  income to sieges and captures, and desertion then shrank its armies. M-D2 makes it budget upkeep:

  | Event, seed 42, 50 turns | M-D1 | M-D2 |
  | --- | --- | --- |
  | turns in which a nation could not pay upkeep | 39 | **0** |
  | wars declared | 10 | 12 |
  | peaces signed | 9 | 10 |
  | alliances formed | 4 | 4 |
  | battles | 15 | 5 |
  | sieges | 21 | 5 |
  | captures | 20 | 9 |
  | regiments recruited | n/a | 18 |
  | rejected orders | 0 | 0 |

  Unpaid upkeep is also 0 for seeds 1–7 over 50 turns (measured; seeds 1–3 are asserted at 30 turns).
  The budgeting AI is more cautious, so there are fewer battles. It is still a trivial soak AI, not the
  strategic AI.

**Results at M-D2:** 62 tests in 10 files pass (`src/campaign` and `src/campaign-ui`, `--maxWorkers=1`),
and `tsc --noEmit` exits 0.

**Visual evidence.** These are headed Chromium captures of the dev page at 1440×900 and at 390×844
(DPR 2). They show no horizontal page overflow and no console errors. The capture script is kept
outside the repository. Two fixes came out of it:
- Foreign army banners no longer swallow clicks meant for the province beneath.
- Phones now pan a 720px map instead of shrinking the labels to about 5px.

**Sample log (seed 42, turns 4–6):**

```
T4 Brenn Confederacy declares war on Duchy of Corvane
T5 Corvanese army 4 marches to Crossmere
T5 Brennish army 2 is intercepted by Corvanese army 4 at Crossmere
T5 Battle of Crossmere: Brenn Confederacy defeats Duchy of Corvane (attacker Duchy of Corvane 250→127, defender Brenn Confederacy 315→236; analytic-v1)
T5 Corvanese army 4 retreats to Vellan Gap
T6 Brenn Confederacy refuses peace with Duchy of Corvane
T6 Brennish army 2 marches to Vellan Gap
T6 Battle of Vellan Gap: Brenn Confederacy defeats Duchy of Corvane (attacker Brenn Confederacy 236→175, defender Duchy of Corvane 127→64; analytic-v1)
T6 Brenn Confederacy besieges Vellan Gap (2/3)
```

## Open questions

- **B's API.** When `resolveBattle` lands, should under-strength regiments enter the engine scaled
  down? The current `simBridge` fights them at full strength and scales the losses afterwards.
- **M-D2 artwork.** The owner's campaign-map reference image is not on disk, so the map follows
  `DESIGN.md`, the README palette and the 08 strip (tokens only).
