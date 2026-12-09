# Custom Battle recruitment checkpoint (M4)

Custom Battle is one staged flow for every ruleset (production V3 and the V5 preview):

1. **Battlefield.** Illustrated map cards with terrain effects; army size, opponent and victory condition as segmented choices; budget, doctrine, opponent faction and map seed under Advanced options. V5 adds faction banners.
2. **Recruit.** Regiment cards grouped Infantry / Ranged / Cavalry / Artillery, each with portrait, class, cost seal, role, four statistics and a block reason when it cannot be recruited. The army ledger stays visible with crowns, allowances, numbered slots, Undo, Auto-complete, Clear and presets.
3. **Review & deploy.** Your army, the battlefield with victory and deployment notes, the enemy army and one Deploy Army button. Shared challenges open here.

Files in this directory, captured by `web/scripts/capture-phase40b-recruitment.mjs` at 1440 × 900 and 390 × 844 against the Vite dev server (V5 preview):

- `field-*.png`, `ledger-*.png`, `review-*.png`: the three stages, desktop and mobile.
- `selection-desktop.png`: the battle selection page.
- `before-m4/`: the same captures from before M4, used for the before/after video.

The map diagrams come from the authoritative terrain geometry; richer, irregular terrain illustration is M6 work.

This checkpoint changes UI flow and CSS only. It does not change battle rules, unit costs, replay contracts, training data, or model selection.
