# Grand Campaign design (Workstream D)

Status: **M-D1 complete: a headless, deterministic campaign core.** It has no UI, no server and no
persistence service yet. The code is in `web/src/campaign/` and is separate from the battle engine
(`web/src/gameplay/`), the viewer, training and recording.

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
| `ai.ts` | A trivial scripted AI used by soak tests. It is not the strategic AI. |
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
  in proportion: `remaining = floor(strength × alive / initial)`.
- **Terrain and generals.** Terrain picks the map only (plains → crossroads, otherwise orchard).
  Fortress and terrain bonuses apply only in the analytic resolver and in sieges. Generals are fixed:
  the attacker is aggressive and the defender defensive.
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

## 7. Visual direction for M-D2 (parchment map)

The owner's campaign-map reference image is not in the repository. M-D2 will follow `DESIGN.md` and
the design-system strip of the 01b composite sheet in `docs/design-references`:

- **Look:** a parchment map surface, brass frames and controls, crimson for war and selection, and dark
  wood panels.
- **Provinces:** drawn from the scenario's `x`/`y` lattice coordinates. Ownership is shown by heraldic
  colour, fortresses and cities by icons.
- **Read-only renderer.** The UI reads campaign state and recordings; it never resolves turns or
  battles itself.
