# Local HTTP capacity probe (2026-11-30)

This is a short, repeatable Docker Desktop probe, not a production hosting guarantee. Both images use one Uvicorn worker. The optional inference image was built with `--build-arg ECHELON_WITH_ONNX=1`; the default image excludes `onnxruntime`. Live trained play remains disabled unless the operator explicitly sets `ECHELON_ENABLE_COMMAND_ONNX=1`. No Render setting was changed.

## Method

The containers were limited to one CPU and 512 MiB (the default image was also checked with a 256 MiB cap). `scripts/load_test_web.py` bounds modes, session count, poll count, interval, and concurrency. It starts real HTTP sessions, submits legal Classic/Expanded orders, runs Command battles, and polls state. It records per-mode status codes and latency, simulated turns/ticks, and sampled Docker CPU/memory. The scripts and raw JSON enable exact local repetition; host scheduling and Docker Desktop overhead can change measurements.

| Probe | Sessions | Work | Requests / errors | p95 request latency | Sampled memory |
| --- | ---: | --- | ---: | --- | --- |
| Mixed, with orders (`command_http_load_mixed_turns_v1.json`) | 2 per mode, 8 total | 40 Classic turns, 40 Expanded turns, 208 scripted Command ticks, 206 trained ticks | 252 / 0 | Classic 81.3 ms; Expanded 80.2 ms; scripted 49.7 ms; trained 59.4 ms | 60.5–61.7 MiB of 512 MiB |
| Trained only (`command_http_load_trained8_v1.json`) | 8 | 1,589 ticks | 496 / 0 | 57.1 ms, maximum 230.5 ms | 60.4–61.9 MiB of 512 MiB |

The first mixed probe (`command_http_load_local_v1.json`) polled Classic/Expanded without issuing orders; it remains archived as a read-heavy diagnostic, not a complete mixed-mode load measurement. A second probe (`command_http_load_trained_v1.json`) reused that container and encountered the existing 12-create/minute rate limit: four of eight creates returned HTTP 429. A fresh container accepted eight trained sessions, then rejected a ninth with HTTP 503 at the trained-session cap. Those are expected protections, not inference crashes.

The mixed active probe lasted 4.45 seconds; the trained-only burst lasted 6.17 seconds. Resource sampling captured a few points, not the peak. The trained burst sampled 14.9–56.3% of one CPU. Neither probe models sustained traffic, multiple workers/instances, production proxy behavior, slow clients, large replays, or model loading from cold storage. No production capacity recommendation can be derived from these bursts alone. Keep the public inference flag off pending a longer sustained test on the intended hosting tier.

## Three trusted models (later local probe)

After adding the two 50K ONNX exports, the optional image advertised all three hash-checked models; the default image advertised none and still omitted ONNX Runtime. A fresh 512 MiB / one-CPU container ran two sessions each of Classic, Expanded, scripted Command, historical 8K PPO, fixed 50K PPO, and mixed 50K PPO. `command_http_load_three_models_v1.json` records 340 requests with zero errors, 40 Classic turns, 40 Expanded turns, and 865 Command ticks. Per-mode p95 latency ranged from 55.1 to 68.0 ms. Sampled memory was 62.2–65.0 MiB; sampled CPU was 8.4–80.3% of one CPU.

Another fresh container ran four sessions of each new 50K model. `command_http_load_eight_new_models_v1.json` records 496 requests, zero errors, and 1,542 ticks in 5.95 seconds. The fixed and mixed models had p95 request latency of 52.0 and 57.6 ms respectively. Sampled memory was 62.2–62.6 MiB of 512 MiB; CPU samples were 18.3–46.5% of one CPU. A ninth trained session returned the documented HTTP 503 capacity response. These short bursts show bounded local behavior, not sustained production capacity. The operator flag remains off in production configuration.

## Reproduce

```powershell
docker build -t echelon-web:local .
docker build --build-arg ECHELON_WITH_ONNX=1 -t echelon-onnx:local .
docker run -d --name echelon-load --memory 512m --cpus 1 -p 10004:10000 -e ECHELON_ENABLE_COMMAND_ONNX=1 echelon-onnx:local
.venv\Scripts\python.exe scripts/load_test_web.py --base-url http://127.0.0.1:10004 --container echelon-load --modes classic expanded command trained --sessions-per-mode 2 --polls 20 --poll-interval 0.1 --output runs/http-load-repeat.json
docker stop echelon-load
docker rm echelon-load
```

The probe only uses built-in legal orders for the turn-based modes; it does not try to maximize battle complexity. It never triggers training or tournaments through HTTP.

## Longer mixed workload

The later [104–126 second mixed-session probe](command_http_sustained_v1.md) exercised twelve sessions including two learned-versus-learned Arenas. It found six HTTP 429 responses from per-peer POST limits in each run, plus one transport error in the first, and observed Docker's port mapping collapsing separate host loopback addresses into one peer. This prevents a production capacity claim from these local samples; live inference remains operator-disabled.
