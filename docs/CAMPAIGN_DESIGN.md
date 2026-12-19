# Grand Campaign design (Workstream D)

Status: **M-D1 complete: a headless, deterministic campaign core. M-D2 adds a hidden, dev-only parchment
map (section 7) and upkeep budgeting in the scripted AI.** There is no server and no persistence service
yet. The core is in `web/src/campaign/` and is separate from the battle engine (`web/src/gameplay/`), the
viewer, training and recording. The map UI is in `web/src/campaign-ui/` and holds no rules.

Everything named in the campaign (nations, provinces, cities) is fictional. The map makes no historical
claim.

## 1. Module map

| File | Role |
| --- | --- |
| `types.ts` | State, scenario, order, event and turn-record types. `campaignVersion = 1`, `campaignRules = "campaign-rules-v1"`. |
| `map.ts` | The `five-crowns-v1` scenario and `validateScenario`. |
| `world.ts` | Rule constants and read-only queries: movement, income, upkeep, supply, relations. |
| `orders.ts` | Order validation against the start-of-turn state. |
| `diplomacy.ts` | Transition table and deterministic acceptance functions. |
| `campaign.ts` | `createCampaign` and `resolveTurn`. The only place that mutates a state, and only a clone of it. |
| `bridge.ts` | The `TacticalBridge` contract, the outcome checker and the fast `analyticBridge`. |
| `bridge-sim.ts` | `simBridge`, which fights the battle in the real battle engine. Node/server only. |
| `save.ts` | Versioned saves, sessions and full replay verification. |
| `ai.ts` | A trivial scripted AI used by soak tests. It is not the strategic AI. It budgets upkeep (see below). |
| `rng.ts`, `digest.ts` | Seeded streams, canonical JSON and a dependency-free SHA-256 (same result in the browser and Node). |

`index.ts` exports everything except `bridge-sim.ts`. That adapter pulls in the arena runner and
`node:crypto`, so browser bundles must not import it.

## 2. Scenario: The Five Crowns

The map is a 5 × 5 province lattice. Grid neighbours are adjacent, except across three impassable
barriers: Highcairn–Kesharn, Duskwater–Gullcrest and Morrow–Thal Ardent. There are five nations:

| Nation | Capital |
| --- | --- |
| Brenn Confederacy | Brennholt |
| Duchy of Corvane | Corvane Keep |
| Kesh Marches | Kesharn |
| Thalorin League | Thal Ardent |
| Kingdom of Valdoria | Valdheim |

Map details:

- **Terrain:** plains, hills, forest, marsh and mountains.
- **Cities:** each has a size from 1 to 3.
- **Fortresses:** each has a level of 0, 1 or 2. Every capital is a level-2 fortress city.
- **Starting position:** each nation has 120 gold and two armies.
- **Balance:** Brenn sits in the centre, borders everyone, and starts strongest.

## 3. Rules (campaign-rules-v1)

All arithmetic is integer. Every random choice comes from `stream(seed, turn, tag)` (mulberry32 over an
FNV-1a hash), so a campaign is a pure function of its seed and its order history.

### Turn order

Orders from all nations are simultaneous. A turn resolves in this fixed order:

1. **Validation.** Each order is checked against the start-of-turn state. An illegal order is rejected
   with a reason and logged; the nation's other orders still execute. Rejection reasons include:
   - ownership and identity: `not-owner`, `unknown-army`, `unknown-nation`, `duplicate-army-order`
   - movement: `not-adjacent`, `no-passage`, `insufficient-movement`, `must-stop`
   - recruitment: `no-city`, `insufficient-funds`
   - diplomacy: `truce-active`, `allied`
   - shape: `malformed`, `too-many-orders`
2. **Truce expiry, then diplomacy.** Nations act in a seeded order. If an earlier order this turn made a
   later one obsolete, the later one is logged as `superseded`.
3. **Disbanding.**
4. **Movement.** Armies move in rounds of one step, in a seeded order. Stopping rules:
   - An army stops when it enters enemy land or meets hostile armies.
   - An army halts at the border of a nation it may not enter.
   - Two hostile armies crossing the same border in opposite directions in the same round meet. The
     later mover is intercepted and halts.
5. **Field battles,** province by province, through the `TacticalBridge`.
   - The defender is the province owner if present, otherwise a nation that did not move, otherwise the
     lowest id.
   - A draw counts as a defender win.
   - The loser retreats to the province it came from if possible, otherwise to the lowest-id friendly
     adjacent province without enemies. With no such province, the army surrenders.
6. **Sieges and occupation.**
   - A province without a fortress changes hands as soon as only enemies of its owner stand in it.
   - A fortress needs `3 × level` siege points. The besieger gains 1 point per turn, or 2 with
     artillery (`field`/`siege`).
   - If the besieger leaves or a friendly army arrives, the siege is lifted.
7. **Elimination.** A nation with no provinces falls. Its armies are removed and its relations reset to
   peace.
8. **Supply and attrition.** The supply network is a flood fill from the nation's unbesieged cities and
   fortresses, through land owned by the nation or its allies.
   - An army inside the network, or one province beyond it (foraging range), is in supply.
   - Otherwise each regiment loses `ceil(10%)` of its strength, or `ceil(15%)` in marsh or mountains.
9. **Economy.**
   - Income: each province yields `baseIncome + 5 × citySize`. A besieged province yields 0.
   - Recruitment: costs equal the battle catalog cost. The total must fit the start-of-turn treasury.
   - Upkeep per regiment is `ceil(cost / 25)`, plus 1 per fortress level owned.
   - If upkeep cannot be paid, the treasury drops to 0 and every regiment loses `ceil(10%)` (desertion).
   - Each nation's ledger `{start, income, recruitment, upkeepDue, upkeepPaid, end}` always balances.

### Movement

- **Points per turn:** set by the slowest regiment. Infantry 3, heavy cavalry 3, light cavalry 4,
  artillery 2.
- **Cost to enter a province:** plains 1, hills, forest and marsh 2, mountains 3.
- **First step:** always allowed, so slow armies can still enter mountains.
- **Limits:** a path is at most 6 provinces long, and an army holds at most 15 regiments.

### Passage

An army may enter its own land, allied land or the land of a nation it is at war with. Neutral and
truce land is closed.

### Diplomacy

Allowed transitions; every other order is rejected:

- peace → war, by declaring war
- war → truce, by an accepted peace; the truce lasts 5 turns
- truce → peace, when the truce expires
- peace → alliance, by an accepted alliance
- alliance → peace, by breaking the alliance

Acceptance is deterministic:

- **Peace** is accepted when the target is at most 25% stronger than the proposer, after 12 turns of
  war, or when the target has no army.
- **Alliance** is refused when either side is at war with an ally of the other. Otherwise it is accepted
  when the two share an enemy, or when both border a third nation stronger than either of them.
- **Mutual proposals** in the same turn are always accepted.
- **Expulsion:** after peace or a broken alliance, armies standing in the other side's land withdraw to
  the nearest province they own. An army with none disbands.

## 4. TacticalBridge

```ts
interface TacticalBridge { readonly id: string; resolve(encounter: BattleEncounter): BattleOutcome }
```

**The encounter** carries:

- the battle seed, derived from the campaign seed, turn, province and battle index
- the province's terrain and fortress level, and whether the defender holds the fort
- both sides' regiments (kind and current strength), with the ids of the armies they came from

**The outcome** carries the winner, the remaining strength of every regiment in encounter order, the
resolver id and a SHA-256 digest. `checkOutcome` rejects any outcome where a regiment gains strength,
the counts do not match, or the digest is missing. The campaign only accepts outcomes from a bridge
it runs itself; it never takes a client-reported result.

**Adapters:**

- **`analyticBridge` (`analytic-v1`).** A fast integer auto-resolve. It weighs `strength × damage ×
  morale` per side, gives the defender its terrain and fortress bonus, and applies ±10% seeded luck.
  Used by tests and AI soaks.
- **`simBridge` (`field-v5-arena-v2`).** Fights the battle in the shared, validated FieldV5 engine. It
  goes through the existing headless Arena V2 runner (`playV2`: `OnlineMatch` plus two programmed
  generals). The battle produces an `arena-v2-match-v1` recording whose digest `verifySimBattle`
  re-checks with `reproduceV2`. The campaign never imports the Field classes directly.

**Known limits of `simBridge`, to address when Workstream B ships `resolveBattle`:**

- **Seed pool.** Arena V2 accepts only development-pool seeds. The bridge maps every battle seed into
  [1000, 1999] and never touches reserved scenario pools.
- **Battle size.** It uses the smallest size (4, 8 or 15) whose budget fits both stacks. Otherwise each
  side fields, in stack order, the regiments that make a legal size-15 army (`legalArmyV3`). The rest
  wait in reserve and take no losses.
- **Strength.** Under-strength regiments fight at full engine strength. Their losses are scaled back
  in proportion: `remaining = floor(strength × alive / initial)`. This is the most important limit:
  - A regiment at 30% strength fights exactly as hard as a fresh one, so a worn-down stack wins
    battles in `simBridge` that it would lose in `analyticBridge`. The two bridges can therefore give
    different winners for the same encounter, which is why the bridge id is part of every save.
  - Scaling losses back keeps the campaign's invariant (strength never grows) but is not a simulation
    of a weak regiment: an engine regiment that lost half its men costs the campaign regiment half of
    what it had left.
  - The Arena V2 runner takes rosters by regiment kind only, with no per-regiment starting strength, and the battle engine is frozen
    (AGENTS.md), so this is not patched here. The fix belongs in Workstream B's `resolveBattle`, which
    should accept per-regiment strength; until then campaign balance is tuned on `analyticBridge`.
- **Terrain and generals.** Terrain picks the map only (plains → crossroads, otherwise orchard). That
  is the one clean pre-battle deployment choice the Arena runner offers; it has no map for hills,
  forest, marsh or mountains, and no input for a fortification, so fortress and terrain bonuses apply
  only in the analytic resolver and in sieges. Generals are fixed: the attacker is aggressive and the
  defender defensive. A defensive general for the fort holder would be a policy choice, but the
  defender already gets it, so nothing more is wired in M-D2.
- **Speed.** Battles take real CPU time, so soaks and most tests use `analyticBridge`.

**Swapping in B's resolver later.** Once `resolveBattle` lands, a new adapter with a new id replaces
`simBridge`. The adapter id is stored in every save, and a session refuses to continue with a
different bridge. Saves made with the old resolver therefore stay reproducible, but are not
interchangeable with the new one.

## 5. Saves (campaignVersion 1)

```jsonc
{
  "format": "echelon-campaign-save", "campaignVersion": 1, "rules": "campaign-rules-v1",
  "scenarioId": "five-crowns-v1", "seed": 42, "bridge": "analytic-v1",
  "state": { /* full CampaignState */ }, "stateDigest": "<sha256>",
  "history": [{ "turn": 1, "orders": { /* as submitted */ }, "events": [ /* log */ ], "digest": "<sha256>" }],
  "digest": "<sha256 of every other field>"
}
```

- **Byte-identical round trip.** Saves are written as canonical JSON (sorted keys, 2-space indent,
  trailing newline), so save → load → save reproduces the same bytes.
- **Load checks.** `loadCampaign` rejects:
  - an unknown format, version or rules
  - a digest mismatch
  - a state header that disagrees with the save header
  - a history whose length or last digest does not match the state
- **The digest is an integrity check, not a signature.** Authority comes from `replayCampaign`, which
  rebuilds the campaign from its seed and the recorded orders. It re-fights every battle with the named
  bridge and fails on the first turn whose digest diverges.

## 6. Design notes: not implemented in M-D1

### 6.1 Persistent multiplayer campaigns

- **Server-authoritative turns.** The server holds the only `CampaignSession`. Clients submit an
  `OrderSet` fragment for their own nation and never a state. The server validates it with the same
  `validateOrders`, so a client can only ever affect its own nation's orders.
- **Turn windows.** Each turn has a deadline, for example 24 hours, plus an early close once every
  human nation has submitted. Rules:
  - Orders may be revised until the window closes. The last accepted submission wins.
  - At close, the server resolves the turn once, appends a `TurnRecord` and publishes the events and new
    digest.
  - A nation that misses the window submits no orders, or its delegated commander acts (see 6.2).
- **Battles.** The server resolves battles itself through its configured bridge and never trusts a
  client battle outcome. Later, a player-fought tactical battle could be offered within the turn
  window. It would run as an `OnlineMatch` hosted by the server, and only the server's recording would
  count.
- **Storage.**
  - Render's free tier has an ephemeral disk, so persistent campaigns need a durable store, such as a
    managed database or object storage, before they ship.
  - The save format is the unit of storage. Seed plus history is enough to audit any campaign.
  - Old histories stay valid only under the rules and bridge ids they were recorded with. A rules
    change needs a new `campaignRules` value and a migration or archive policy.
- **Visibility.** M-D1 state is fully public. Fog of war would need per-nation views derived on the
  server, with the full state never sent to clients.

### 6.2 Delegated offline AI commanders

A player can hand their nation to an AI general while offline.

- **Explicit, bounded mandate.** The player picks a posture, such as defend, hold or opportunistic, and
  limits such as:
  - may not declare war or break alliances
  - may accept peace
  - may spend at most N gold per turn
  - may not disband armies
  - must keep the capital garrisoned
- **Same pipeline as a player.** The commander produces an ordinary `OrderSet` through the same
  validator, then a mandate filter drops anything outside its authority. It gains no information or
  powers a human would not have.
- **Logged authority.** Each delegated turn records:
  - the mandate version
  - the orders issued
  - any orders filtered out, with reasons
  - a short rationale
  
  The player sees this audit trail on return.
- **Revocable at any time.** Revocation takes effect from the next turn window. Orders already resolved
  stay resolved. A mandate also expires after a configurable number of turns.
- **Deterministic.** The commander's choices are a pure function of the public state, the mandate and a
  seeded stream, so replays reproduce them exactly.

## 7. Parchment campaign map (M-D2, dev-only prototype)

The owner's campaign-map reference image is not in the repository. The map follows `DESIGN.md`, the
palette in `docs/design-references/README.md` and, for tokens only, the 08 design-system strip:

- **Look:** a parchment map surface with a fibre filter and vignette, hand-inked province borders,
  brass frames, crimson for war, routes and selection, and dark wood plates.
- **Provinces:** drawn from the scenario's `x`/`y` lattice coordinates (`geometry.ts`). Interior
  lattice corners and edge midpoints get a deterministic wobble, so shared borders are identical for
  both neighbours. Impassable borders are drawn as heavy dotted ridges.
- **Symbols:** heraldic colour wash per owner, terrain marks, city houses (one per size step), a tower
  for a fort, a star fort for a fortress, a gold crown on capitals, a crimson dashed ring for a siege
  and shield-shaped army banners showing the regiment count.

**Access.** The page renders only on a Vite dev server (`import.meta.env.DEV`) and only with
`?campaign-dev=1` in the address, for example `http://127.0.0.1:5186/?campaign-dev=1`. It is off by
default, has no navigation link and is not mentioned in public copy. A production build drops the
branch in `main.tsx`.

**No rules in the UI.** `web/src/campaign-ui/` only keeps UI state (selection, route being plotted,
draft orders) and calls the core:

| UI piece | Core calls |
| --- | --- |
| Map and tokens | `world.ownerOf`, `world.armiesAt`, `world.besieged` |
| Route plotting | adjacency from the scenario; legality from `pathProblem` |
| Orders sheet | `recruitProblem`, and `validateOrders` for the verdict on every draft order |
| Ledger | `world.nationIncome`, `world.nationUpkeep`, `world.recruitCost`, the last turn's ledger |
| Diplomacy dialog | `world.relation`, `diplomacyProblem`, and the acceptance functions as a forecast |
| End turn | `scriptedOrderSet` for the other nations, then `playTurn` with `analyticBridge` |
| Save / Load | `saveCampaign` / `loadCampaign` |

The player's nation can be switched in the turn bar; the other nations are played by the scripted AI.
The page never imports `bridge-sim.ts`.

**Input and small screens.** Only the player's own army banners take clicks. Foreign banners let
clicks through to the province beneath, so an occupied enemy province can still be chosen as a march
target. Since M-D3 the standards stand right of the province centre, so the centre and the name label
stay clickable even when one of your own armies is there; Enter on a focused province also works.
Below 640px the map keeps a fixed 720px scale and pans
sideways inside its frame, with a one-line hint. Shrinking it to the viewport would make the province
labels about 5px tall.

**Imperial kit swap.** The imperial HUD kit is not on `integration/next` yet, so the map uses only the
shared `--command-*` tokens under a `cmp-` prefix. Once the kit lands, the panels map one for one:
`HistoricalPanel` (panels), `ParchmentLedger` (treasury table), `MilitaryDispatch` (orders sheet),
`ImperialDialog`, `WaxSeal` and `FactionStandard` (diplomacy), `ImperialButton` and `ParchmentButton`
(buttons), and `CommandBar`/`HudTimeControls`/`MinimapFrame` (turn bar and map frame).

### Scripted AI upkeep budgeting (M-D2)

Unpaid upkeep makes regiments desert, and in M-D1 the soak logged 39 such events in 50 turns. The
scripted AI now budgets:

- **Income at risk:** the income of unbesieged provinces holding, or next to, an enemy army. A siege or
  capture there would stop that income before upkeep is paid.
- **Disbanding:** before anything else, the AI disbands its weakest armies, never the last one, until
  `treasury + income − income at risk − upkeep ≥ 0`. Disbanded armies get no move order.
- **Recruiting from surplus only:** a regiment is raised only if, after its upkeep, income minus income
  at risk still exceeds upkeep by `max(2, ceil(income / 8))`, and at least `max(20, 2 × upkeep)` gold
  stays in the treasury.

This changes only the scripted AI's choices. The rules and the core are unchanged, so M-D1 digests for
any given order history are unchanged; soak digests differ because the AI now issues different orders.

## 8. Organic map art (M-D3, dev-only)

M-D3 replaces the lattice look with organic, hand-inked geography. It is presentation only: the core,
its adjacency graph, the rules, saves and digests are unchanged.

**Generated once, committed as data.** `web/src/campaign-ui/mapArt.ts` turns the scenario's lattice
into art, and the result for The Five Crowns is committed as `five-crowns-art.json` (about 120 KB).
The page imports the JSON; other scenarios are generated on first use. The generator uses only
arithmetic, `Math.floor`, `Math.hypot` and string hashes (no trigonometry, no `Math.random`), so it
gives the same numbers on every engine. A test fails if the committed file drifts from the generator.
Regenerate it from `web/` with:

```
CAMPAIGN_ART_WRITE=1 npx vitest run src/campaign-ui/mapArt.test.ts --maxWorkers=1 --testTimeout=600000
```

**Why not Voronoi.** The coordinator suggested Voronoi cells. Voronoi neighbours follow a Delaunay
triangulation, so a jittered square lattice gains a diagonal contact in nearly every square: about 16
borders here that the core does not have. The map would then show neighbours that cannot march to each
other, and changing the core's adjacency to match would be a rule change that breaks M-D1 digests and
saves. Instead the lattice topology is kept exactly and its borders are bent:

**Geography v2 (M-D3 rework, `mapArtVersion` 2).** Verifier #402 rejected the first pass because the
map still read as a board-game grid: straight rows and columns, "+" junctions and a rounded-square
coast. The rework keeps the 4-neighbour topology (so no rule, save or digest changes) and breaks the
grid in four ways:

- **Waves, not jitter.** Every corner follows a designed row and column wave (`dressing.waves`):
  `y` lifts or lowers each lattice column and `x` shifts each lattice row by up to 6 units, plus a
  0.35 phase-shifted copy and ±2 units of seeded jitter. Neighbouring columns share most of their
  wave, so the provinces between them keep their width while every row and column of borders swings.
  A test walks every run of three consecutive borders along one lattice line and requires the
  junctions to stray more than 2.5 units from the chord (worst case 2.7, most runs 4 to 13).
- **Features at every inner corner.** Where four provinces would meet in a "+", a lake, a peak cluster
  or a marsh sits instead (16 in all: 7 lakes, 5 peaks, 4 marshes). Its four borders join the rim up to
  30° away from the compass points, so diagonal provinces never touch (0 shared points, tested) and no
  point is shared by more than two provinces (tested). Provinces plus features tile the mainland
  exactly (area test).
- **Noisy borders.** Each shared border is a 5-octave midpoint-displacement line whose first bend is
  23% of its length; coast borders follow hand-placed capes and bays.
- **A real coast.** Hand-placed outer corners (a deep cut under Windrake, softer ones elsewhere, a cape
  off Stormwatch), the Greywold cape in the west, the Saltreach peninsula in the east, the Kesharn
  headland in the north, lobes along the south and six islands. The mainland covers 72% of its bounding
  box (tested below 78%). Both rivers end in a widening estuary that reaches open sea (tested).

**Fitting the marks.** Settlements and standards are drawn at 0.78 scale around their anchors and the
name sits just below them, in one or two lines (names wider than 11 units break at a space). Each
province's layout centre is searched over ±8 units for the spot where every mark keeps at least one
unit of margin from the outline (margins above that count as equal), preferring spots where a lone
standard leaves the middle of the province free by 0.5 units (so the middle stays clickable), then the
spot nearest the centroid. If a province still has less than one unit of margin, or no spot leaves
its middle free, only its own corners and borders are relaxed (corners ×0.88, borders ×0.8 per pass,
borders never below 40% of their bend, waves never below half) and the search runs again, for at most
12 passes. In The Five Crowns every province ends with at least 1 unit of margin and its middle
uncovered (tested).

**Label size.** Names are 2.9 map units and never shrink (the longest single word fits in 13.4
units). Sea names, the cartouche subtitle and the compass N are at least 2.9 units too. The frame is
cropped tightly (159 × 124 units), so a 1280 × 720 window draws all of them at about 14.4 px or more.
The regiment count on a standard is a small badge numeral (about 8 px). The standard's accessible name
also gives it.

**Topology test.** Every pair the core links shares a border of at least 5 points; the three
impassable pairs are the only other contacts and are drawn as ridges. Fewer than 10% of outline
segments are axis-aligned.

**Dressing.** A coastline ring chained from the coast edges, with three fading waterlines in the sea.
Rivers (Tallow, Seravel) follow lattice-corner chains along borders between linked provinces, widen
downstream and end in an estuary at sea. Impassable borders carry a hatched ridge of small peaks.
Terrain stipple: trees for forest, hatched peaks for mountains, hummocks for hills, reeds for marsh
and furrows for plains, kept clear of the label, the settlement and a lone standard. Sea names, a
cartouche with the scenario name and turn, and an eight-point compass rose sit at sea (tested).

**Layers.** Four stacked SVGs share one viewBox. Each one is promoted to its own compositor layer
(`will-change: transform`), so a change in one never repaints the others:

1. `cmp-map--base` (static, `aria-hidden`): sea, waterlines, land and the paper-fibre and wash
   filters. It is drawn once, so no interaction ever re-runs a filter.
2. `cmp-map--ground` (`aria-hidden`, memoised on ownership and sieges): province washes in the
   holder's colour, each with a clipped inner stroke that pools colour at the edge; terrain and border
   ink; realm borders between different holders; rivers, coast and ridges; settlements.
3. `cmp-map` (`role="group"`, "Campaign map"): the interactive layer. It holds:
   - the provinces' invisible hit areas (the buttons, with a hover tint);
   - the selected-province outline (crimson dashes) and the route provinces (ink dashes);
   - routes as smooth dashed ink with arrowheads, crimson for the route being plotted;
   - army standards.

   The hit areas do not depend on the selection, so a click re-renders only the highlights, the
   routes and the affected standards.
4. `cmp-map--top` (`aria-hidden`, `pointer-events: none`): name labels with a paper halo, above the
   routes so a route never strikes through a name. Also sea names, the cartouche, the compass, a
   vignette and a double frame.

**Standards.** A brass base, a pole and a swallowtail flag in the nation's colour with the regiment
count. Three pips on the base rate strength against paper strength (`world.fullStrength`): 3 at 75%
or more, 2 at 40% or more, else 1. Labels read "Army N, k regiments, strength S of F".

**Tooltip.** `MapTooltip.tsx` keeps its own state and is driven through an imperative handle, so
hovering places one element without re-rendering the map. It opens on mouse hover and on keyboard
focus and stands beside the province's on-screen bounds (`placeBeside`: right, else left, else below,
else above), so it never covers the province's own name, settlement or standards. It shows only core
facts: name, holder, terrain and move cost, income, city, defences, siege and the armies present.

**Verifier notes from M-D2, folded in.** A click on a non-adjacent province keeps the plotted route and
the selection and says why ("X is not adjacent to Y"), in a hint floating over the map so the map does
not jump. Standards no longer cover the province centre. Closing the diplomacy dialog returns focus to
the Diplomacy button. Labels sit above routes.

**Verifier notes from #402, folded in.** (1) Geography v2 above. (2) The tooltip anchors beside the
province. (3) Loading a save restores the chronicle (it is derived from the last turn record), and
notices float in a zero-height overlay that fades after six seconds, so Save and Load never push the
map down. (4) Names are 2.9 units and the cartouche subtitle 2.9 units in the tighter frame. (5)
Standards and settlements are placed by the layout search, not on the bounding-box centre.

**Performance.** Measured in Chromium on the dev server: see `docs/workstreams/d-campaign.md`.

## 9. Offline AI governors (M-D4, dev-only core)

M-D4 implements the headless core of §6.2: a player can hand their nation to a scripted governor while
they are offline. It lives in `web/src/campaign/governor.ts`. The rules (`campaign.ts`, `orders.ts`,
`diplomacy.ts`, `world.ts`), `campaign-rules-v1` and every state digest are unchanged. There is no UI
yet, and nothing outside dev tests calls it.

### Mandate

```ts
type Posture = "hold" | "defend" | "opportunistic";
type Mandate = {
  nation: NationId; posture: Posture;
  from: number; until: number;            // inclusive turn window, at most 20 turns
  limits: {
    proposePeace: boolean;                // may offer peace to enemies
    proposeAlliance: boolean;             // may offer alliances
    maxSpend: number;                     // gold spent on recruits per turn (0 = none)
    disband: boolean;                     // may disband armies to balance the budget
    keepCapitalGarrison: boolean;         // an army must stay in (or return to) the capital
  };
};
```

- **Hard rules, not limits.** A governor never declares war and never breaks an alliance, whatever the
  mandate says. Peace and alliance offers are only proposals: acceptance stays with the target's
  existing deterministic acceptance function.
- **Lifecycle.**
  - `delegate(session, mandate)` checks the mandate (live nation, `from >= state.turn`,
    `until - from < 20`, known posture, integer `maxSpend >= 0`) and replaces any mandate of that nation.
  - `revoke(session, nation)` removes it.
  - Both take effect from the next turn resolved. Resolved turns stay resolved.
  - After each turn, mandates that have expired (`until < turn`) or whose nation was eliminated are
    dropped. `playTurn` does this too, so a mandate also expires when turns are played without the
    governor, and `saveCampaign` never writes a stale mandate.
- **The human always wins.** `playGovernedTurn(session, submitted, bridge)` lets a governor act only for
  an active mandate whose nation has no key in `submitted`. A submitted empty list means "hold this
  turn", and the governor stays out of it. The mandate itself is kept for later turns.
  `scriptedOrderSet` fills in every nation's key, so a caller that mixes scripted AIs with governors
  must leave the governed nations out of the submitted orders.

### What a governor does

`governorOrders(state, mandate)` is a pure function of the public state and the mandate. It uses no RNG,
breaks every tie by id, and has three steps:

1. **Candidates by posture.** The candidates reuse the scripted AI's budget helpers (`budgetDisbands`,
   `affordsRecruit`) and its pathing.
   - *Every posture*:
     - Disband what the budget cannot carry.
     - Recruit from surplus only, capital first.
     - Rally the nearest army to the capital if it is ungarrisoned.
     - Offer an alliance to a nation at peace with us that is at war with one of our enemies.
   - *hold*: no other moves. Offer peace to every enemy.
   - *defend*: offer peace to every enemy. Other armies march to the nearest threatened province:
     - an owned province holding or bordering a hostile army, or
     - a province of our starting realm now held by an enemy.
     
     They move only at odds of at least 1:1 at the destination.
   - *opportunistic*: march on the nearest enemy province, as the scripted AI does, but only at odds of
     at least 3:2. Peace offers follow the scripted AI's rule (a long war, or a stronger enemy). The
     scripted AI's war-declaration idea is still produced as a candidate, so the audit shows that the
     mandate withheld it.
2. **Mandate filter.** `applyMandate(state, mandate, candidates)` is exported so each limit can be
   tested. It drops:
   - `declareWar` (`mandate:no-war`) and `breakAlliance` (`mandate:no-break-alliance`)
   - peace or alliance offers that are not permitted (`mandate:no-peace`, `mandate:no-alliance`)
   - disbands that are not permitted (`mandate:no-disband`)
   - recruits that would take the turn's spending over `maxSpend` (`mandate:spend-limit`)
   - any move or disband that would leave a garrisoned capital empty (`mandate:capital-garrison`)
3. **The player's validator.** What survives goes through `validateOrders`, exactly like a player's
   orders. Any rejection is logged as `validator:<reason>`. The governor only ever writes its own
   nation's key, so it cannot order another nation's armies.

### Audit trail and replay

Each governed turn appends a `GovernorReport` to the turn record:

```ts
type GovernorReport = {
  governor: "governor-v1"; nation: NationId; mandate: Mandate;
  orders: Order[];                                   // what was issued
  filtered: { order: Order; reason: string }[];      // what was withheld, and why
  rationale: string[];                               // short plain-language notes
};
// TurnRecord gains: governed?: GovernorReport[]  (sorted by nation, present only when non-empty)
```

- The governor's orders are also merged into `record.orders`, so `replayCampaign` reproduces governed
  turns without knowing about governors.
- `verifyGovernors(session, bridge)` replays the campaign. Before each governed turn it recomputes every
  report from the rebuilt state and recorded mandate, and fails on the first report, issued order or
  digest that differs. This proves the logged authority is exactly what the governor did.

### Saves

- **Additive and optional.** The session gains an optional `mandates` field and turn records gain an
  optional `governed` field. Both are written only when non-empty, and `campaignVersion` stays 1.
- **Byte-identical for existing saves.** A campaign without governors saves exactly as before. A golden
  test pins the SHA-256 of a seed-42, five-turn save made before M-D4.
- **Load checks.** `loadCampaign` rejects:
  - fields that are present but empty;
  - malformed or unsorted mandates;
  - stale mandates (expired, or the nation eliminated);
  - reports that are malformed or from an unknown governor version;
  - reports outside their mandate's window;
  - reports whose orders disagree with the recorded orders.
- **Old readers.** A pre-M-D4 reader ignores the extra fields and replays such a save to the same
  digests, because the orders are in `record.orders`.

### Out of scope for M-D4

- Turn windows, servers and notifications from §6.1.
- Mandate signatures (who delegated, and when). A server would record these outside the save.
- A dev UI. A later step may add a "Delegate" panel behind `?campaign-dev=1&governors=1`, flag off by
  default.


## 10. Battle bridge: auto-resolve or fight it (M-D5, dev-only core)

When hostile armies meet in a province, the campaign normally resolves the battle through the session's
TacticalBridge (§4). M-D5 adds a second path: a player may fight a battle themselves in Field Command,
and the result is mapped back to campaign strength. This milestone ships the headless core and tests
only. It changes neither campaign-rules-v1, the Field Command engine, nor any replay format.

### Auto-resolve

Auto-resolve is unchanged: the session's bridge (`analytic-v1`, or `field-v5-arena-v2` on Node)
resolves every battle that nobody chooses to fight. `previewBattle(encounter)` returns the analytic
outcome without changing anything, so a later UI can show the odds before the player decides.

### The handoff: from an encounter to a Field Command battle

`fieldHandoff(encounter, role)` builds the battle a player fights. `role` is `"attacker"` or
`"defender"`, meaning the side the player commands.

- **Ruleset.** Public Field Command, `field-command-v3`. Its setup passes `validSetupForVersion`.
- **Sides.** The player is always Blue and the Field Command AI (`commandV3`) is Red. When the player
  defends, the defender's regiments become Blue.
- **Size and regiments.** These come from `detachments`, the same rule `simBridge` uses (now moved to
  the browser-safe `detachments.ts`). It picks the smallest size (4, 8 or 15) whose budget fits both
  stacks. If none fits, each side fields what fits in a size-15 army and the rest stay in reserve
  with no losses.
- **Other settings.** Budget is `budgetFor(size)` and difficulty is `Officer`. Plains map to the
  crossroads map and every other terrain to the orchard.
- **Determinism.** Field Command battles have no seed: a battle is fully determined by its setup and
  the player's timed actions. The setup is derived from the encounter, never supplied by the client.

### Mapping the result back

`foughtBattle(encounter, nation, recording)` turns a finished Field Command recording into a compact,
checkable `FoughtBattle { encounter, nation, role, actions }`. The role is derived from the nation
(`sideOf(encounter, nation)`), never chosen by the caller. It rejects:

- a nation that is neither the attacker nor the defender of the encounter;
- a recording that is not `field-command-v3`;
- a setup that differs from `fieldHandoff(encounter, role).setup`;
- a recording that fails the existing `verify` re-simulation.

`outcomeOfFought(encounter, fought)` is the authority. It ignores any client-reported frames:

1. It re-runs the battle from the derived setup and the player's actions, with the same loop as
   `verify`. The battle must begin at tick 0 and end with a result within 1,275 ticks; each action must
   be accepted at its own tick.
2. It maps survivors back with `remaining = floor(strength × alive / initial)` per fielded regiment.
   Reserves keep their strength.
3. It decides the winner: Blue's win goes to the player's side and Red's to the other side. A draw
   counts as a defender win, as in every bridge.
4. Its digest is the SHA-256 of `{ handoff: "field-handoff-v1", encounter id, role, actions, final
   frame }`.
5. It passes the outcome through `checkOutcome`, so strength can never grow.

### Integrity: a battle is bound to the nation that commands it

Verifier-2 (#517) found that `role` alone was client-asserted: a player could submit a battle for
the *other* side of an encounter (for example, fight Valdoria's defence while Valdoria's own player
idles) and win it for free. The integrity fix closes this:

- **Nation binding.** Every `FoughtBattle` names the nation that fought it. `outcomeOfFought`
  rejects it unless `sideOf(encounter, nation) === role`, so a nation can only fight its own side.
  `loadCampaign` rejects a stored battle without a nation.
- **Governed nations cannot fight.** A nation under an offline governor (§9) this turn has handed
  over command, so `playGovernedTurn` refuses a fought battle for it, and `loadCampaign` refuses a
  save whose governed turn contains one.
- **The server's part.** The core cannot authenticate who is at the keyboard in hot-seat play. A
  server must accept a `FoughtBattle` only when `nation` equals the authenticated submitter (§6.1).

### Turn flow

`resolveTurn` stays pure and unchanged. The handoff works by wrapping the session's bridge.

- **`handoffBridge(fallback, fought)`.** Resolves an encounter whose id has a `FoughtBattle` with
  `outcomeOfFought`, and every other encounter with the fallback. Its id is the fallback's id, so a
  session never changes bridge. Its resolver label is `field-command-v3-handoff`, so the battle log
  shows which battles were fought by hand.
- **`pendingBattle(state, orders, bridge, fought, choose)`.** Re-runs the turn from scratch and stops at the
  first encounter that `choose(encounter)` assigns to the player and that has no `FoughtBattle` yet.
  It returns the encounter, the player's role and the handoff. Earlier battles resolve identically on
  every retry because the turn is deterministic.
- **The UI loop.** Ask `pendingBattle`, have the player fight the battle, add the `FoughtBattle` to
  the list, and repeat. When nothing is pending, call `playTurn(session, orders, bridge, fought)`.
  A battle fought by hand changes what happens later in the same turn, such as retreats and the
  battles that follow, which is why the loop asks again after every battle.
- **`playTurn` with fought battles.** The fourth argument is optional. `playTurn` rejects a fought
  battle that matches no encounter of the turn, or a duplicate, and records the battles it used in
  `TurnRecord.battles`.

### Saves and replay

- **Additive.** `TurnRecord.battles` is written only when a turn had fought battles, and
  `campaignVersion` stays 1. Saves without fought battles are byte-identical to earlier saves; the
  seed-42 golden test still pins `92f92db4…`.
- **Small.** A save stores only the player's actions per battle (a few kB). It never stores frames;
  frames are re-derived.
- **Load checks.** `loadCampaign` checks the shape: a non-empty list, unique encounter ids, a valid
  role, and at most 20,000 well-formed actions.
- **Replay is the authority.** `replayCampaign` and `verifyGovernors` pass each record's battles back
  into `playTurn`, which re-fights each one in the engine. A tampered action list changes the outcome
  digest, so replay diverges.
- **Old readers.** A pre-M-D5 reader cannot replay a turn with fought battles: it auto-resolves them
  and diverges. Such saves are dev-only until M-D5 is merged.

### Limits (M-D5)

- **Strength.** Under-strength regiments fight at full Field Command strength, as in `simBridge`
  (§4). Their losses are scaled back in proportion. A player could exploit this by fighting worn
  stacks by hand, so the battle prompt (§11) counts and warns about worn regiments on each side.
  Handicapping them inside Field Command would need an engine change and is not done.
- **Terrain and forts.** Fortress and terrain bonuses do not exist in Field Command. They apply only
  to auto-resolved battles and sieges.
- **Both sides human.** A battle between two human nations is out of scope. Its encounter is
  auto-resolved unless a server pairs the players (§6.1).
- **UI.** Added in M-D6 (§11), dev-only.

## 11. Battle prompt (M-D6, dev-only UI)

M-D6 puts the §10 loop on the dev campaign page (`?campaign-dev=1` on a Vite dev server or an
opt-in unified-preview build). The production build does not include the campaign prototype. The
unified-preview Campaign page links to it with an explicit Development prototype label. The
UI holds no rules: every step is a core call, and a component test checks that the page reaches the
same digest as `playTurn`.

- **Flow (`campaign-ui/battleFlow.ts`).** *End turn* starts a `TurnInProgress { orders, fought,
  auto }`. `nextBattle` asks `pendingBattle` for the next battle in which the player's nation is
  the attacker or defender. If there is none, `finishTurn` calls `playTurn` with the fought battles.
- **Prompt (`BattlePrompt.tsx`).** A parchment modal dialog (focus trapped, *Fight it* focused) shows
  the province, terrain and fortress, the battlefield map preview, both sides with their regiments,
  the analytic forecast, the Field Command limits, and a warning when a side has worn regiments
  (below full strength) that would fight at full strength (§10 limits). Two buttons:
  - **Auto-resolve** leaves the battle to the analytic bridge (the page's bridge) and moves on.
  - **Fight it** opens Field Command (`CampaignField.tsx`, lazy-loaded) on the handoff setup. When
    the battle ends, `foughtBattle(encounter, nation, recording)` verifies it. A rejected recording
    shows a notice and returns to the prompt. *Back to campaign* also returns to the prompt.
- **Report (`BattleReportCard`).** After a fought battle, a card shows victory or defeat and the
  strength of each side before and after, from `outcomeOfFought`. *Continue* asks for the next
  battle.
- **Saves.** Unchanged from §10: fought battles go into `TurnRecord.battles` through `playTurn`.
- **Not done.** No production route or navigation link, no human-vs-human battles, and no terrain or
  fort effects inside Field Command.
