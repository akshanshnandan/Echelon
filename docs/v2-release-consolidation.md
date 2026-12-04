# V2 consolidation review

This release branch starts from `origin/main` at `519cf2289e6703155b41eb016cd2361515d957b6` and merges the known integration tip `8376eb96ac7c6f010f051779bb0d35ae429d2efc`. The merge was automatic, with no conflicts. That tip already contains the complete `feat/v2-tactical-engine` and `feat/v2-field-arena` tips; merging them again would duplicate work. The website design, navigation, current public AI Arena, and legacy game modes were already on main.

All eleven pre-existing worktrees were checked. They were clean except the original `feat/advanced-ai-arena` checkout, which contains untracked vendored `.github/agents`, `.github/hooks`, and `.github/skills` files. These are not website changes and remain untouched. That older branch also has a replay-cost probe and a 2.4 MB evolution montage beyond main. Neither is required for this consolidation, so the branch was not merged wholesale. No uncommitted website or frontend changes were found.

## Included and isolated

- Field Command v4/v5 rules, formations, directional combat, bayonet and cavalry charge approaches, morale, tactical orders, earthworks, seeded terrain, factions, extra victory modes, group movement, and versioned replay routing.
- Read-only Field Arena match protocol, deterministic AI match runner, local Python bridge, experimental spectator renderer, natural soldier motion, combat effects, fallen soldiers, and verified promotional capture tooling.
- Existing V1 through V3 replay paths and the public v3 game remain available. The normal production build ignores `v2preview=1`; v5 requires a localhost build made with `build:local-preview` and an explicit preview query. The separate Arena viewer labels itself a local research preview. The public AI Arena remains the existing Command research experience.
- README preview instructions and a fix for the Arena preview's failed Vite hot reload WebSocket, which had produced console errors even though the page rendered.

## Validation on Windows, Python 3.14 and Node 24

- `npm ci` in `web`: zero reported vulnerabilities; `npm test`: 102 passed in 20 files.
- `npm run build` and `npm run build:local-preview`: passed. The production build produces `dist/`; the experimental build produces ignored `dist-local-preview/`.
- `npm run test:e2e` against FastAPI serving the production build: 26 passed, two optional ONNX tests skipped. Landing, navigation, game modes, mobile layouts, replays, consent, live scripted AI Arena, and the production preview gate passed.
- `npx playwright test -c playwright.field.config.ts`: 16 passed, including the distant column bayonet interaction and first-time desktop/mobile flows.
- `python -m pytest -q`: 191 passed, one skipped, seven subtests passed. The first run failed because this worktree was created before the incoming `.gitattributes` rule converted a SHA-pinned JSON fixture to LF. Normalizing the local copy produced a clean full rerun. The committed `.gitattributes` rule preserves LF on future checkouts.
- `python -m unittest discover -s tests -q`: 87 passed.
- `node --test web/field-arena/cinematic.test.mjs`: three passed. `python web/field-arena/smoke.py`: deterministic replay of 675 ticks across three environments at 8,344 ticks/s in this run.
- `python -m pip check`: no broken requirements. API health, home, Field Command, and `/api/config` returned 200 locally. Desktop and mobile screenshots were reviewed. A production browser audit found no console or local HTTP errors; the experimental Arena audit was clean after the WebSocket fix.
- The Docker CLI is installed, but the Docker Desktop Linux engine is not running here, so container builds and runtime checks could not be run locally. The Dockerfile, `.dockerignore`, `render.yaml`, backend Python package, and requirements files have no changes in this branch. `docs/` is excluded from the production image.
- The merged development history adds 36 previously committed screenshot and video artifacts totaling about 84.7 MiB. These are curated phase evidence rather than new captures from this audit, and they are excluded from the Docker image, but they increase Git repository size. No credentials, temporary capture directory, or generated build output is staged.

## Release gate and remaining work

Render's `echelon-browser` service tracks `main` with `autoDeploy: yes` and `autoDeployTrigger: commit`. Pushing a merge to main would start a production deployment. This branch must remain separate until the owner authorizes that deployment path. The current live deployment was not changed.

V5 and the standalone Field Arena remain experimental. The V5 report documents remaining balance and AI side variation, abstract rather than impassable rivers and passes, no attack-and-defend mode, limited earthworks, and no enabled 25v25 recruitment. The Arena renderer has documented 15v15 frame rate limits on software WebGL and incomplete headed/mobile GPU performance coverage. Multiplayer and new Arena training are outside this consolidation.

## Local preview

From the repository root:

```powershell
npm ci --prefix web
npm --prefix web run build:local-preview
npm --prefix web run preview:local
```

Open `http://127.0.0.1:4181/field-command.html?v2preview=1&army=custom` or use `quick=1` for a quick battle. For the separate AI versus AI spectator:

```powershell
npm ci --prefix web/experimental/battlefield
node web/experimental/battlefield/serve.mjs
```

Open `http://127.0.0.1:5184/experimental/battlefield/`. For the production-equivalent local site, follow the FastAPI commands in the root README and open `http://127.0.0.1:8000/`.
