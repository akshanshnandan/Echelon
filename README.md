# Echelon

Draft a Napoleonic-era army and lead it in real time through artillery smoke, cavalry charges, and hard-fought battles for the center.

**[Play Echelon in your browser](https://playechelon.org/)** · [Watch the launch trailer](https://playechelon.org/launch/echelon-trailer.mp4)

![Blue and red formations contest the Crossroads objective, with the command deck and minimap visible](docs/player-review/1920x1080-battle.jpg)

## Field Command v3

- **Recruit and deploy.** Build an army of up to 4, 8, or 15 formations per side. Mix infantry, archers, cavalry, and artillery within your crown budget and artillery limit.
- **Command in real time.** Select groups, queue orders, charge with cavalry, and withdraw under pressure. Terrain, morale, stamina, and ammunition shape the fight.
- **Learn and review.** Start with Quick Battle or Field Training, play with mouse or touch, then read the after-action report, export a verified replay, or share the challenge.

![Army recruitment screen showing illustrated regiment cards, roster slots, and the deployment button](docs/player-review/1440x900-recruitment.jpg)

[Desktop and mobile screenshot gallery](docs/player-review/README.md) · [Future roadmap](docs/ROADMAP.md)

## Can AI learn to command an army?

Echelon began as a deterministic 8×8 Python battle simulator. It grew into a browser strategy game and a research project asking whether generals that learn by playing can compete with programmed opponents on unfamiliar battle setups.

**Field Command v3** is the playable game. **Command v4** is the separate simulator used for training, evaluation, and the AI Arena. The Research Lab publishes results and verified recordings. Live play with learned generals requires local opt-in.

### What 8,640 battles showed

The final Command v4 evaluation chose nine saved generals before opening a reserved set of 4v4 battles. They faced balanced, aggressive, and defensive programmed opponents across two maps, varied rosters, and both sides. Scores count a win as one point and a draw as half a point.

| How the AI trained | Balanced | Aggressive | Defensive |
| --- | ---: | ---: | ---: |
| Practiced against one opponent (fixed PPO) | 31.1% | 46.6% | 22.1% |
| Practiced against a mix (mixed PPO) | 29.6% | 63.2% | 22.0% |
| Evolved decision weights (CEM) | 17.9% | 39.2% | 14.5% |

The mixed-practice group averaged 63.2% against aggressive play, but all three groups struggled against balanced and defensive opponents. With only three independent training runs per group, the estimates are uncertain. (Two of the three CEM runs, seeds 0 and 2, played all 960 of their battles identically, so the CEM row effectively reflects two distinct policies; see the [claims audit](docs/workstreams/c-ai-claims.md).) The systems also had different training or order budgets. The results apply to Command v4 at 4v4. How learned generals would perform in larger battles or in Field Command remains open.

[Final report and methods](docs/command_final_test_report_v1.md) · [Summary JSON](docs/command_final_summary_v1.json) · [All battle results](docs/command_final_battles_v1.json)

## Run locally

Use Python 3.14 and Node.js 24. From the repository root, run the following in PowerShell.

```powershell
py -3.14 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-web.txt
npm --prefix web ci
npm --prefix web run build
.\.venv\Scripts\python.exe -m uvicorn echelon.web_api:app --host 127.0.0.1 --port 8000
```

Open [localhost:8000](http://127.0.0.1:8000/) and choose **Play against AI** or **Build an army**. The web install uses [requirements-web.txt](requirements-web.txt) and needs no trained models.

## Experimental V2 previews

The [unified V2 review guide](docs/phase39a-unified-review.md) runs local V2 single-player and private multiplayer from one optimized localhost origin, with the competitive Arena viewer alongside it. These previews are isolated from the public release.

Field Command v5 adds tactical formations, seeded terrain, factions, and additional victory modes. It is under development; the public build continues to use Field Command v3. To run the optimized local preview after installing the web dependencies above:

```powershell
npm --prefix web run build:local-preview
npm --prefix web run preview:local
```

Open `http://127.0.0.1:4181/field-command.html?v2preview=1&army=custom` for recruitment or `http://127.0.0.1:4181/field-command.html?v2preview=1&quick=1` for a quick battle. The preview requires a local hostname and the explicit query parameter. [V5 rules and replay contract](docs/field-v5-experimental-contract.md).

The separate experimental Field Arena displays verified AI match recordings. From the repository root:

```powershell
npm ci --prefix web/experimental/battlefield
node web/experimental/battlefield/serve.mjs
```

Open `http://127.0.0.1:5184/experimental/battlefield/`. This viewer is a local development preview; the **AI Arena** link on the public website remains the existing Command research experience. [Arena preview and limitations](docs/experimental-battlefield/README.md).

## Stack and documentation

- **Game:** React, TypeScript, and Vite serve the interface. Field Command runs a deterministic simulation in the browser and renders with Canvas and Web Audio. Replay playback reads versioned recordings. [Field Command engine and interface](docs/field_command_v3_contract.md)
- **Server:** Python and FastAPI serve the frontend and API from one origin. [Docker build](Dockerfile) · [Launch and hosting notes](docs/launch/README.md)
- **Research:** Python, Gymnasium, and Stable-Baselines3 support training and evaluation separately from the browser game. [Research platform report](docs/research_platform_report.md) · [Training instructions](docs/command_advanced_training.md)
- **Development:** [Archived README and phase history](docs/DEVELOPMENT_HISTORY.md) · [Roadmap](docs/ROADMAP.md)
