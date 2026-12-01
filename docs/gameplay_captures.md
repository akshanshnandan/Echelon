# Original Echelon gameplay captures

All clips below are direct headless Chromium recordings of the running local site. The [research capture script](../web/scripts/capture-research.mjs) opens versioned AI recordings and Laboratory data; the [gameplay capture script](../web/scripts/capture-gameplay.mjs) creates a live grand Command session and opens archived verified battles. No footage was synthesized, and no commercial artwork or audio was used.

| Clip | Authentic source | What it shows |
| --- | --- | --- |
| [Grand Command battle](phase18_grand_command.webm) | Live Command v4 session, 15 formations per army, a legal Blue attack order, 4× simulation speed | Large-army gameplay and tactical HUD. The opponent is scripted, not trained. |
| [Trained PPO policy](phase18_ai_arena.webm) | Archived v5 `ppo_a0_vs_balanced.json` battle | A trained PPO-A seed 0 policy against balanced CommandGeneral; this policy loses the representative battle. |
| [Two AI generals](phase18_ai_duel.webm) | Archived v5 `balanced_vs_cem.json` battle | Balanced CommandGeneral versus the outcome-trained CEM candidate general. |
| [Routing and morale](phase18_routing_morale.webm) | The same archived balanced-versus-CEM battle, played around its first recorded route event | Formation routing and the associated recorded event; positions between checkpoints are interpolated for display. |
| [Research comparison](phase18_research_lab.webm) | Versioned tournament, PPO, architecture, and registry artifacts | Leaderboard, actual development curves, registry, and archived Arena. |

To reproduce locally, build the site and run FastAPI on port 8000, then from `web/` run `npm run capture:research` and `npm run capture:gameplay`. Set `ECHELON_BASE_URL` for a different local port. Playwright saves WebM files to `docs/`. There is no audio track. These clips should be described as development branch features until deployment and final validation are complete.

The [20-second silent trailer](phase18_original_trailer.webm) cuts four seconds from each of the five original clips in the order shown above. It was assembled with [make_trailer.py](../web/scripts/make_trailer.py) using a local `imageio-ffmpeg` binary, with no generated footage or audio. Install `requirements-video.txt`, then run `.\.venv\Scripts\python.exe web/scripts/make_trailer.py` from the repository root. The verified output is 960×600 VP9 at 20 frames per second.

## Frozen-research and live-trained captures

The [new capture script](../web/scripts/capture-advanced-ai.mjs) recorded [two trusted 50K PPO generals competing live](phase21_trained_live_arena.webm) through the local ONNX-enabled, server-authoritative Arena. It used Ridge and Forest, seed 23, 4v4, and verified the completed v5 recording before ending capture. The [Laboratory clip](phase21_final_laboratory.webm) opens actual frozen final-test scores, per-map checkpoint results, training experiments, and a registered model card. These are original headless Chromium recordings; learned inference is **local opt-in**, not deployed public gameplay.

The [14-second silent trailer](phase21_trained_research_trailer.webm) combines four seconds of the earlier authentic grand battle with four seconds of this live learned-agent match and six seconds of the new Laboratory capture. [Its assembly script](../web/scripts/make_advanced_trailer.py) checks source durations and the final 280-frame, 960×600 VP9 output. There is no audio, generated footage, or claim of public neural inference.

To recapture, start the local web service with the trusted ONNX runtime and `ECHELON_ENABLE_COMMAND_ONNX=1`, build `web/`, then from `web/` run `node scripts/capture-advanced-ai.mjs` (or `--only-arena` / `--only-laboratory` to resume one clip). Set `ECHELON_BASE_URL` for a non-default local port. Finally, from the repository root run `.\.venv\Scripts\python.exe web/scripts/make_advanced_trailer.py` after installing `requirements-video.txt`.
