# Command PPO-B seed 1, 8K decisions: ONNX policy card

**Status:** experimental, trained and development-evaluated; **not available for public live play**. This is a single checkpoint of the MaskablePPO algorithm, not a separate algorithm. The [305 KB ONNX policy](../models/command-ppo-b-seed1-8k.onnx) and [export/parity metadata](command_onnx_export_v1.json) are versioned in the repository. The original PyTorch training checkpoint remains local and excluded from Git.

The policy was trained as Blue on Open Field 4v4 against a seeded mixture of balanced, aggressive, and defensive scripted generals for 8,192 decisions with sparse terminal reward. It uses a 64×64 MLP with 134,800 parameters in the full actor-critic checkpoint. The ONNX artifact exports **only the actor logits**, with float32 input `[batch, 849]` and float32 output `[batch, 271]`, for Command v4 observation/action version 1. The caller must apply the current legal-action mask, then take `argmax` of legal logits; action 0 is the always-valid no-op. The artifact is not a complete controller by itself.

This training run scored 38.8% against balanced on the 160-battle development pool. On the newer held-out deployment pool it scored 37.9% across 240 battles with three opponent personalities. Scores varied strongly by opponent; see the [generalization report](command_generalization_report.md). These are small studies with no reserved final-test result, no 8v8 or 15v15 support, and no claim of general strategic superiority.

**Parity:** ONNX Runtime and the original MaskablePPO checkpoint chose identical masked actions for **935 decisions across 24 complete deterministic trajectories**: seeds 100–102, both maps, both rosters, and both sides. There were zero invalid actions. The export metadata records source and ONNX SHA-256 hashes, versions, shape contract, and 0.054 ms mean ONNX `session.run` time per decision on this local Windows CPU. This timing excludes observation building and mask computation. A standalone process measured 51.94 MB RSS after importing ONNX Runtime and 58.14 MB after loading the model, an incremental 6.20 MB; this is not a production service memory measurement.

The file is a trusted, fixed local artifact. The service does not accept arbitrary model uploads, arbitrary pickle files, or ONNX paths from users. An opt-in local Command v4 adapter can run this model against a human in standard 4v4 skirmishes. It checks the committed SHA-256 before loading, shares one CPU session across games, and records accepted commands from both armies in a model-free verifiable v5 replay. The public deployment remains disabled until its concurrent resource use has been measured. Archived trained-policy replays remain available in the browser.

To run locally, install `requirements-onnx-runtime.txt`, set `ECHELON_ENABLE_COMMAND_ONNX=1`, then launch `python -m uvicorn echelon.web_api:app --host 127.0.0.1 --port 8000`. The setup screen labels PPO-B as experimental. The model makes one masked decision every 30 ticks (three simulated seconds), choosing one high-level formation command at a time. The runtime does not load Gymnasium or PyTorch. A live session returns a v5 recording that remains verifiable with only the web dependencies after the model is removed. The service caps active trained-model games at eight by default (`ECHELON_MAX_COMMAND_ONNX_SESSIONS`), in addition to existing request-rate and session limits. This limited local integration has no new public tournament endpoint or user-supplied model loading.

## Reproduce export

Install `requirements-inference.txt`, reproduce the source checkpoint using the [PPO report](command_ppo_report.md), and verify its hash against [export metadata](command_onnx_export_v1.json). Then run:

```powershell
.\.venv\Scripts\python.exe -m echelon.command_research.export_onnx --checkpoint runs/command_ppo_b8k_seed1/train_final.zip --output runs/command-ppo-b-seed1-8k.onnx --report runs/command_onnx_export_v1.json
```

The optional `requirements-onnx-runtime.txt` contains only the web dependencies, NumPy, and ONNX Runtime. `requirements-web.txt` remains the currently deployed heuristic-only stack.

## Local capacity probe

On the local Windows CPU, a fresh process that imported `CommandGame` and `psutil` used 21.93 MB RSS. After loading one shared ONNX session and constructing eight 4v4 games it used 61.79 MB; after advancing each game 800 deterministic ticks (6,400 ticks total, 216 policy decisions) it used 64.39 MB. The direct sequential loop took 0.238 seconds. This measures neither HTTP serialization nor simultaneous clients, so it does not justify enabling the model on public hosting. The default-off feature flag and eight-active-game cap remain in place. The probe used `psutil` from the local development environment; it is not a web dependency.
