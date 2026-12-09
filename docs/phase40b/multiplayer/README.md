# M7 · Multiplayer war council

Screenshots of the redesigned multiplayer flow. The pre-M7 screens are in [`before-m7/`](before-m7/). Commander Mode battle shots are in [`commander/`](commander/).

To regenerate, run this from `web/` against a running unified preview server (default `http://127.0.0.1:8791`; set `ECHELON_BASE_URL` to change it, and `ECHELON_INTERFACE_MODE=commander` for the Commander set):

```
node scripts/capture-phase40b-multiplayer.mjs ../docs/phase40b/multiplayer
```

| Screen | Before | After |
| --- | --- | --- |
| Landing (1920) | ![](before-m7/landing-1920.png) | ![](landing-1920.png) |
| Lobby (1920) | ![](before-m7/lobby-1920.png) | ![](lobby-1920.png) |
| Lobby (390 × 844) | ![](before-m7/lobby-mobile.png) | ![](lobby-mobile.png) |
| Battle (1920) | ![](before-m7/battle-1920.png) | ![](battle-1920.png) |
| Battle (1280 × 720) | ![](before-m7/battle-1280.png) | ![](battle-1280.png) |
| Battle (390 × 844) | ![](before-m7/battle-mobile.png) | ![](battle-mobile.png) |

## What changed

- **One battle screen for single-player and multiplayer.** `OnlineBattle.tsx` uses the single-player battle layout and its components: the top bar, the command table, regiment cards, the order deck, the minimap and the notices. It also reads Simple or Commander Mode. Before M7, multiplayer had its own HUD. Orders still pass through the authoritative server, which checks and applies them; `orders.ts` only turns a click into a command.
- **Smaller lobby.** `OnlineLobby.tsx` shows both seats with a ready state (`seatState`), small landscape field cards next to the army size, and one line explaining why Start match is unavailable (`startBlock`). A guest sees only the field the host chose. The muster uses the single-player recruitment styles.
- **Clear result.** The outcome uses the same reason wording as single-player (`resultReason`): Army broken, Strategic points secured, or Time limit.
- **Mode toggle.** The Simple/Commander toggle in the muster is now a parchment button. Before, it was an unstyled grey browser button.
- **CSS.** `multiplayer/online.css` was rewritten to cover only the landing page, the seats and the field cards. It no longer imports `gameplay/field.css`, which holds global button rules.
- **No rule or protocol changes.** The server, the validators (`legalArmyV3`, with a budget of `size × 115`), the FieldV5 engine and the replays are unchanged.

## Tests

- `multiplayer/orders.test.ts` covers turning a click into a command.
- `multiplayer/lobby.test.ts` covers the seat state, the reason Start is blocked, and the result wording.
- The e2e test `unified-preview.spec.ts` › "multiplayer reuses the single-player battle layout and accepts orders" runs a 1440 × 900 host and a 390 × 844 touch guest. It checks that:
  - Start stays disabled until both players are ready;
  - the guest sees only one field;
  - phones get no horizontal scroll;
  - the battlefield covers more than 55% of the screen;
  - an order the server accepts produces no rejection notice;
  - Bayonet is hidden in Simple Mode and appears after switching to Commander Mode.

## Known limitations

- On phones the order bar scrolls sideways, the same as in single-player.
- The client still polls the server: every 200 ms in battle and every 600 ms elsewhere. M9 reviews this.
