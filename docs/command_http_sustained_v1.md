# Sustained local HTTP probe: shared peer limits

This is a bounded Docker Desktop measurement, not a production concurrency certification. The one-worker ONNX image was constrained to one CPU and 512 MiB. Public live inference remains operator-disabled. The [probe](../scripts/load_test_web.py) ran two sessions each of Classic, Expanded, scripted Command, fixed-50K PPO Command, mixed-50K PPO Command, and fixed-versus-mixed PPO Arena. Each session attempted 60 polls or actions 1.5 seconds apart. The service used actual HTTP endpoints; no training, tournament, or replay verification request was sent.

A later [local trusted-proxy probe](command_http_proxy_trusted_v1.md) used Uvicorn's exact-peer forwarding trust and twelve synthetic client addresses. It completed 854 HTTP requests with zero errors under the same container CPU and memory limits. That does not establish production proxy trust or public hosting capacity.

| Run | Wall time | Requests | Errors | Completed turn/tick work | Sampled memory | Peak sampled CPU |
| --- | ---: | ---: | --- | --- | ---: | ---: |
| [Shared localhost peer](command_http_load_sustained_v1.json) | 104.4 s | 552 | 6 HTTP 429, 1 transport error | 74 Classic/Expanded turns; 4,583 Command/Arena ticks | 64.0–69.6 MiB | 38.1% |
| [Distinct client sockets](command_http_load_sustained_distinct_v1.json) | 125.8 s | 572 | 6 HTTP 429 | 74 Classic/Expanded turns; 4,583 Command/Arena ticks | 60.1–68.3 MiB | 30.8% |

In the second run, all 248 requests to the two trained Command session types succeeded. Overall request p95 latency ranged from 278 to 535 ms by mode; individual outliers reached 23.2 s under Docker Desktop. The resource samples are periodic `docker stats` readings, not guaranteed peaks. The first run's transport error was recorded as status 0 by the original probe but lacks endpoint detail; the script now records future error paths and details. Neither run establishes a stable production throughput limit.

The API guards create calls at 12 per minute and other POST calls at 120 per minute **per observed peer address**. Docker logs for the second run show all client connections arriving as `172.17.0.1`, including those bound to different `127.0.0.x` source sockets on the host. Its six 429s were four Classic/Expanded order POSTs and two Arena advance POSTs. The distinct-socket option therefore does not simulate independent clients through Docker port mapping. A production reverse proxy may similarly aggregate callers; verify its peer forwarding and trust boundary before recommending live inference capacity. Do not trust arbitrary user-controlled forwarding headers. The current public flag remains off.

These results show that the trained actors ran within the measured local memory budget, while request limits and occasional host scheduling delays still constrain a mixed public workload. Next steps are a trusted-proxy-aware address strategy, a longer external probe with distinct real clients, replay verification under load, and an operator decision based on the actual hosting tier. No Render plan or production setting changed.

## Reproduce

```powershell
docker build --build-arg ECHELON_WITH_ONNX=1 -t echelon-onnx:local .
docker run -d --name echelon-sustained --memory 512m --cpus 1 -e ECHELON_ENABLE_COMMAND_ONNX=1 -p 10024:10000 echelon-onnx:local
.venv\Scripts\python.exe scripts/load_test_web.py --base-url http://127.0.0.1:10024 --container echelon-sustained --modes classic expanded command trained_fixed trained_mixed arena_learned --sessions-per-mode 2 --polls 60 --poll-interval 1.5 --concurrency 8 --output runs/http-sustained-repeat.json
docker stop echelon-sustained
docker rm echelon-sustained
```

`--spread-loopback-addresses` binds separate local socket addresses for a direct local server; it did not change the peer seen behind Docker Desktop's port mapping. The versioned measurements and current script output schema differ only by subsequently added error detail fields.
