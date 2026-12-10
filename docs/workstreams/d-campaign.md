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

**M-D3 is implemented (still dev-only, flag off):** the map now reads like a campaign chart. It has
organic province outlines, a coast and sea, rivers, ridges, terrain stipple, a watercolour wash, a
compass and a cartouche. Armies are standards with strength pips. Provinces have hover and focus
tooltips and a selected-province outline, and routes are dashed curves with arrowheads.

**M-D4 is implemented (headless core, dev-only, no UI):** offline AI governors. A player can hand
their nation to a scripted governor under a bounded mandate (hold, defend or opportunistic, with
limits). The governor never declares war or breaks an alliance and logs an audit trail in each turn
record, and replay re-derives that trail. Rules and digests are unchanged, and saves without
governors are byte-identical to before.

**M-D5 is implemented (headless core, dev-only, no UI):** the battle bridge. A battle can be
auto-resolved by the session's bridge as before, or handed to the player to fight in public Field
Command (`field-command-v3`). The verified result maps back to campaign strength. Setups are derived
from the encounter, and outcomes come from re-running the player's actions in the engine. Rules,
engine and replay formats are unchanged, and saves without fought battles are byte-identical.
Since verifier-2's #517 review, a fought battle is bound to the nation that commands it, and a
governed nation cannot fight (design §10, Integrity).

**M-D6 is implemented (dev-only UI):** ending a turn on the dev campaign page pauses at each of the
player's battles on a parchment prompt with *Auto-resolve* or *Fight it*. Fighting opens Field
Command, and a report card shows the verified result before the turn plays (design §11).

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

### M-D3

- **The lattice is bent, not replaced by Voronoi.** Voronoi cells add diagonal neighbours that the
  core does not have. Matching them would change adjacency, which is a rule change and breaks every
  prior digest. `mapArt.ts` instead warps the 5×5 lattice corners and replaces each shared edge with
  one seeded fractal polyline that both provinces use, so the topology is exactly the core's.
- **The art is generated once and committed.** `generateMapArt` is deterministic. The Five Crowns
  output is committed as `five-crowns-art.json`, and a test asserts it equals the generator's output.
  Regenerate with `CAMPAIGN_ART_WRITE=1 npx vitest run src/campaign-ui/mapArt.test.ts --maxWorkers=1`.
- **Layers keep interaction cheap.** The map is four stacked SVGs on their own compositor layers: base
  (sea, land, paper filters), ground (washes, terrain, borders, rivers, settlements), interactive (hit
  areas, highlights, routes, standards) and top (names, cartouche, compass, frame). Base, ground and
  top are memoised. The province hit areas do not depend on the selection, so a hover or click
  re-renders and repaints only the sparse interactive layer and the tooltip.
- **Verifier #342 notes are folded in.** (1) A non-adjacent click keeps the route and says which
  province is not adjacent. (2) Standards sit right of the province centre, and the layout test checks
  that tokens, labels and settlements stay inside their province. (3) Focus returns to the Diplomacy
  button after Esc or Close. (4) Labels are larger, and routes are trimmed and bowed away from labels.
- **M-D3 rework after verifier #402 (geography v2).** The first pass still read as a grid. The rework
  keeps the 4-neighbour adjacency (no rule or digest change) and replaces corner jitter with designed
  row and column waves, puts a lake, peak cluster or marsh on every inner corner (no "+" junctions, no
  diagonal contact), adds hand-placed coast cuts, capes, peninsulas and islands, and ends both rivers
  in estuaries. Marks are drawn at 0.78 scale and the layout search relaxes only cramped provinces.
  Names are 2.9 units in a tighter 159 × 124 frame (about 14.4 px at 1280 × 720). The tooltip stands
  beside the hovered province, Load restores the chronicle, and notices float without shifting the
  layout. Details in CAMPAIGN_DESIGN §8.

### M-D4

- **Governors live outside the rules.** `governor.ts` builds orders from the public state like a player
  and sends them through `validateOrders`. `campaign.ts`, `orders.ts`, `diplomacy.ts` and `world.ts`
  are untouched. `ai.ts` now exports `route`, `legalPrefix` and `recruitCycle` for reuse; its
  behaviour is unchanged.
- **Mandates sit on the session, not the state.** Delegating never changes a state digest. The
  governor's orders are merged into `record.orders`, so `replayCampaign` and older readers need no
  governor code to reproduce a governed campaign.
- **The save stays at campaignVersion 1.** `mandates` and `governed` are additive, optional, and
  written only when non-empty. A golden SHA-256 test pins a pre-M-D4 save (seed 42, five turns), so
  saves without governors are byte-identical to the old ones.
- **A human submission always wins.** Even an empty order list means "I hold": the governor acts only
  for nations with no key in the submitted orders.
- **Not done:** a UI, server turn windows, and mandate signatures (design §9, out of scope).

### M-D5

- **The player fights in public Field Command (v3), not FieldV5.** v3 is the ruleset players know,
  and its `Session`, `verify` and AI (`commandV3`) already exist. `simBridge` keeps FieldV5 for
  auto-resolve on Node. `detachments` moved to the browser-safe `detachments.ts`, and `bridge-sim`
  re-exports it with unchanged behaviour.
- **Only actions are stored, never frames or setup.** The setup is a pure function of the encounter,
  and Field Command has no seed, so `{ encounter, role, actions }` reproduces the battle. A save grows
  by a few kB per fought battle rather than megabytes.
- **Turn flow without touching `resolveTurn`.** `pendingBattle` re-runs the pure turn and stops at the
  first battle the player picked. `playTurn` takes an optional list of fought battles, wraps the
  session bridge so its id is unchanged, and rejects battles that match nothing.
  `playGovernedTurn`'s order merge is exported as `governedOrderSet`, so the probe sees the
  governors' orders.
- **Replay also compares the events of turns with fought battles.** The battle event carries the
  outcome digest, which covers the actions. A swapped battle that leaves the same casualties is still
  caught.
- **Not done:** a UI, human-vs-human battles, and terrain or fort effects inside Field Command
  (design §10).
- **Integrity fix after verifier-2 #517.** `role` was client-asserted, so a player could fight the
  other side's battle. `FoughtBattle` now carries `nation`; the role must equal
  `sideOf(encounter, nation)`, battles for nations governed that turn are refused in
  `playGovernedTurn` and `loadCampaign`, and a server must match `nation` to the authenticated
  submitter. Remnant regiments still fight at full strength in Field Command (an engine limit); the
  M-D6 prompt counts and warns about them instead of hiding it.

### M-D3 estuary fix (verifier #513)

- The rivers kept their width to the coast and then flared into translucent quads that crossed the
  coastline. Now the river finds the coast by bisection and flares smoothly over a short tail, the
  estuary is clipped to the land outline, and river fills are opaque (`mapArtVersion` 3). Helper text
  uses a darker ink (`--cmp-ink-soft`) and the tooltip uses the display serif.

### M-D6

- **The prompt loop is the §10 core loop.** `battleFlow.ts` only calls `pendingBattle`,
  `previewBattle`, `foughtBattle`, `outcomeOfFought` and `playTurn`. A test checks that both the
  auto-resolve and the fight paths reach the same digest as calling `playTurn` directly.
- **Field Command is reused, not copied.** `CampaignField.tsx` lazy-loads the existing `Battle`
  component, its audio and its stylesheets with the handoff setup and an exit back to the campaign.
  Only the prompt's map preview comes from the recruitment screen's `BattlefieldPreview`.
- **Worn regiments are shown, not handicapped** (verifier-2 #517.2): handicapping would change the
  engine.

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
| `governor.test.ts` | Mandate filter: war and breaking alliances always withheld, each limit (peace, alliance, spend, disband, capital garrison) on its own. Governor orders: deterministic, own armies only, no validator rejections; hold, defend (odds of at least 1:1), rallying to the capital, and the opportunistic war that is logged but withheld. Lifecycle: mandate validation, late start, human override with an empty list, expiry, revoke. Saves: golden pre-M-D4 bytes, round trip and replay with mandates and reports, re-signed malformed data rejected, `verifyGovernors` catches a doctored report or widened mandate. A 50-turn soak with three governors and two scripted AIs. |
| `bridge-sim.test.ts` | Battle seeds stay in the dev pool, detachment sizing and trimming, a real engine battle reproduced twice, `verifySimBattle`. |
| `handoff.test.ts` | M-D5 battle bridge, with battles played headlessly through Field Command's `Session`. Covered: preview equals auto-resolve, and the handoff setup is legal and deterministic, with the player as Blue on either side, a map for each terrain, and reserves left out. Survivor mapping for attacker and defender is checked against the final frame, and under-strength regiments never grow. Rejected: the wrong ruleset, setup, frames, encounter, late or illegal actions, and malformed stored battles. The turn flow covers pending and fought battles, the save round trip, replay and determinism. Rejected in the turn flow: unused, duplicate and wrong-turn battles, a tampered save, and a swapped battle with identical casualties (caught by the event digest). Governed turns are covered too. Integrity (#517): a nation can fight only its own side, a non-party nation and a missing nation are rejected, and a battle for a governed nation is refused in play and in a forged save. |
| `campaign-ui/mapArt.test.ts` | The art is deterministic and the committed JSON matches the generator. A border is drawn exactly between the pairs the core links, with a ridge on every other contact and no contact between diagonals. No "+" junction: 16 corner features each touched by four provinces, and no point shared by three. Provinces and features tile the mainland. Outlines are organic. No border runs straight across three provinces. The silhouette is irregular, with the western cape and eastern peninsula. Rivers run only along linked borders and end in an estuary at sea. Every mark keeps at least about 1 unit inside its province and a lone standard leaves the middle free. Cartouche, compass and sea names sit at sea inside a frame of at most 160 × 125. |
| `campaign-ui/battlePrompt.test.tsx` | M-D6 prompt. The summary (sides, fielded and reserve regiments, forecast, limits, worn counts) and the report come from the core. On the page, End turn opens a modal dialog with focus on *Fight it* and Tab trapped; Auto-resolve reaches the `playTurn` digest. Fight it opens Field Command (a headless stand-in that plays the real `Session`); *Back to campaign* returns to the prompt; the report card appears; Continue reaches the digest of `playTurn` with the fought battle, records it in the turn, and differs from the analytic result. |
| `campaign-ui/campaignUi.test.tsx` | The dev gate is off by default and in production. Map drawing helpers: distinct heraldry, strength pips, route paths, and tooltip placement beside (never over) the province. Tooltips on hover and focus. Load restores the chronicle and the notice floats above the layout. The selected outline and pips. A route arrow, and a far click that keeps the route. Focus returns to the Diplomacy button. Draft bookkeeping and wording. The page renders 25 provinces, banners only for the player's 2 armies, and the ledger projection. Plotting a march and ending the turn matches the core digest. The validator's insufficient-funds verdict is shown. The diplomacy dialog disables illegal options with reasons and queues war. |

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

**Results at M-D3.** Headed Chromium on the Vite dev server (React development build under
StrictMode), at 1440×900, 1280×800 and 390×844 (DPR 2). No horizontal page overflow and no console
errors at any size.

- **Tests:** 71 tests in 11 files pass in `src/campaign` and `src/campaign-ui`. The `campaign-ui`
  share is 20 (mapArt 6, campaignUi 14). The full web suite passes: 66 files, 423 passed, 1 skipped
  (`--maxWorkers=1`). `tsc --noEmit` exits 0.

- **Label size on screen:** 16.2px at 1440, 14.2px at 1280 and 15.1px on the phone (at 2.6 map units;
  long names shrink a little).
- **Interaction cost,** measured over 40 interactions:

  | Measure | Median | p90 | Max |
  | --- | --- | --- | --- |
  | Map render per click (React Profiler `actualDuration`, `?campaign-perf=1`) | 1.6 ms | 2.3 ms | 3.0 ms |
  | Whole page, click to committed DOM plus forced style and layout | 14.9 ms | 16.7 ms | 19.7 ms |

  - **Browser rendering per interaction** (trace, main thread): about 1.3–1.5 ms paint, and 4–5 ms in
    total for style, layout, pre-paint, paint, layerize and commit.
  - **Where the rest goes:** the remaining whole-page time is React's development runtime re-rendering
    the ledger and orders panels. A production build would be several times cheaper, but this page
    is dev-only by design, so these are the honest dev numbers.
  - **The 2 ms target:** the map's own render meets it at the median (1.6 ms) and is just over it at
    p90 (2.3 ms). The whole page does not meet it in development mode.
- **Fixes that came out of the captures:**
  - On phones the static layers had not followed the 720px pan width, so they drew smaller than the
    interactive layer. All layers now take the stack's box.
  - The vignette no longer uses `mix-blend-mode`, which forced extra compositing.
  - Province hit areas no longer re-render on selection. Before the split, the map render took 4.7 ms
    median per click.

**Results at the M-D3 rework (#402).** Headed Chromium on the Vite dev server at 1440×900, 1280×720,
1280×800 and 390×844 (DPR 2). The host was CPU-throttled (#441), so no timing numbers were taken.

- **Tests:** 77 tests in 11 files pass in `src/campaign` and `src/campaign-ui` (mapArt 10,
  campaignUi 16). The full web suite passes: 84 files, 512 passed, 1 skipped (`--maxWorkers=1`).
  `tsc --noEmit` exits 0.
- **Geometry (from the generator):** the worst straight run across three provinces is 2.7 units off
  its chord (others 3.5 to 13). The mainland fills 72% of its bounding box. No point is shared by
  three provinces. Every province keeps at least 1.0 unit of margin and leaves its middle uncovered.
- **Text on screen at 1280×720:** province names, the cartouche subtitle, the sea names and the compass
  N are all at least 14.4 px (17.3 px at 1440, 13.1 px on the phone). The exception is the regiment
  count on each standard, a badge numeral at 8.1 px. The standard's accessible name also gives the count.
- **Tooltip:** for Brennholt, Valdheim and Tallow Downs it overlaps the hovered province's box by 0 px
  and stays inside the viewport.
- **Load:** the chronicle is restored from the save (2 of 2 entries), and the "Loaded" notice moves the
  layout by 0 px.
- No horizontal overflow and no console errors at any size.

**Results at M-D4 (offline governors, headless).**

- **Tests:** 93 tests in 12 files pass in `src/campaign` and `src/campaign-ui`, including 16 in
  `governor.test.ts`. `tsc --noEmit` exits 0. Since verifier-2's #488 review, `playTurn` also drops
  expired mandates and mandates of eliminated nations, and `saveCampaign` never writes a stale one.
  A regression test covers this.
- **Soak (seed 42, analytic bridge, 50 turns):**
  - Corvane defends, Kesh is opportunistic and Thalor holds. Mandates run for 20 turns, are renewed,
    and allow at most 80 gold per turn. Brenn and Valdoria are scripted.
  - 150 governor reports.
  - 0 validator rejections and 0 emptied capitals.
  - Withheld orders: 47 spend-limit and 9 wars the opportunistic governor may not declare.
  - No unpaid upkeep.
  - `verifyGovernors` re-derives all 150 reports from the saved file.

Sample audit trail (`CAMPAIGN_LOG=1`, governor soak):

```
T5 corvane: Defend mandate for Duchy of Corvane, turn 5 (turns 1 to 20). | Offer peace to Brenn Confederacy: the mandate is to defend, not to wage war.
T5 kesh: Opportunistic mandate for Kesh Marches, turn 5 (turns 1 to 20). | Recruit pike at Kesharn from surplus (80 gold).
T6 thalor: Hold mandate for Thalorin League, turn 6 (turns 1 to 20). | Withheld: recruit archer at Thal Ardent (mandate:spend-limit).
T9 kesh: Opportunistic mandate for Kesh Marches, turn 9 (turns 1 to 20). | Army 6 marches on Seravel Ford: advance on enemy land.
T10 kesh: Opportunistic mandate for Kesh Marches, turn 10 (turns 1 to 20). | Army 6 marches on Crossmere: advance on enemy land.
```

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
