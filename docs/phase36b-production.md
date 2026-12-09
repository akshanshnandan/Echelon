# Phase 36B production verification

The reviewed V2 consolidation was fast-forwarded from `origin/main` at `519cf2289e6703155b41eb016cd2361515d957b6` to `6dacde2438efb97198cab8c73834ef1424d3efba` with no conflicts. Render automatically deployed that commit. A separate Field Command CI workflow then exposed a test configuration error: two localhost-only V2 preview cases were pointed at the correctly gated production build. Commit `cb7dffcaaa17436aac922596a99ff0e6d56f29c0` separated the production and preview tests. It changed only the workflow and browser test, and was pushed to `main`.

Render deployment `dep-dc95f9u0tbcc73d6fbj0` reports `cb7dffc` **live**. The Browser edition workflow passed frontend, backend, research, inference, browser, and both Docker container build/runtime jobs. The Field Command workflow passed after the test split. Docker Desktop was unavailable locally, so the GitHub container jobs and the successful Render image build provide container verification.

An independent Chromium smoke run against `https://playechelon.org` passed API health, desktop landing and navigation, AI Arena and Research Lab routes, recorded replay, privacy and analytics controls, army customization, a playable V3 Quick Battle, the production V2 gate, legacy mode entry, and mobile landing and Field Command widths. It observed no page, browser-console, or same-origin HTTP errors. The live site continues to default to Field Command V3. V5 remains a localhost-only optimized preview and is not offered as a public game mode.

The release and CI correction are complete. No multiplayer code is on `main`; Phase 37A work remains on its feature branch until separately approved.
