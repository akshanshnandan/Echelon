# Verified Arena recordings under mixed local HTTP load

The [versioned probe output](command_http_proxy_replay_v1.json) adds one first-time Arena recording download per completed learned-versus-learned session to the bounded [trusted-proxy HTTP study](command_http_proxy_trusted_v1.md). `LiveArena.recording()` verifies a v5 recording from authoritative commands and states before returning it, then caches the result. This tests the actual server-side verification path while Classic, Expanded, scripted Command, and learned Command sessions remain active.

One ONNX-enabled container was limited to one CPU and 512 MiB. Twelve synthetic clients each had an explicitly trusted forwarded address through a localhost-only Docker port. Each session attempted 30 polls/actions at one-second intervals; the two learned Arena sessions completed their battles and downloaded a recording during the run.

| Measurement | Result |
| --- | ---: |
| Wall time / HTTP requests | 39.3 seconds / 496 |
| HTTP and transport errors | 0 |
| First-time v5 Arena recordings | 2 of 2, HTTP 200 |
| Largest recording response | 73,220 bytes |
| Recording request p95 | 91.2 ms across two requests |
| Sampled process memory | 59.4–67.5 MiB |
| Peak sampled CPU | 36.07% of one CPU |

Two replay responses and one short local run do not establish worst-case verification cost for 8v8 or 15v15, sustained public concurrency, or the production proxy trust boundary. The 4v4 trusted learned models remain local opt-in. Public inference stays disabled and no hosting settings changed.

Reproduce with the local container and trust setup in the [proxy study](command_http_proxy_trusted_v1.md), substituting port `10225`, container name `echelon-replay-probe`, and this bounded command:

```powershell
.venv\Scripts\python.exe scripts/load_test_web.py --base-url http://127.0.0.1:10225 --container echelon-replay-probe --modes classic expanded command trained_fixed trained_mixed arena_learned --sessions-per-mode 2 --polls 30 --poll-interval 1.0 --concurrency 8 --simulated-proxy-clients --fetch-arena-replays --output runs/http-proxy-replay-v1.json
```
