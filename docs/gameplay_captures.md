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
