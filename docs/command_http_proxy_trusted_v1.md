# Local trusted-proxy inference probe

This is a bounded Docker Desktop experiment, not a production deployment result. The [raw measurement](command_http_proxy_trusted_v1.json) used the same six modes and two sessions per mode as the [earlier shared-peer study](command_http_sustained_v1.md): Classic, Expanded, scripted Command, fixed PPO Command, mixed PPO Command, and learned-versus-learned Arena. Each session attempted 60 polls or actions 1.5 seconds apart. One ONNX-enabled web worker was limited to one CPU and 512 MiB, with a local-only published port. No training or tournament workload ran.

Uvicorn's installed `ProxyHeadersMiddleware` already changes the ASGI client address only when the direct peer is listed in `FORWARDED_ALLOW_IPS`. The public guard keys per-client limits from that ASGI address. A new unit test confirms that forged `X-Forwarded-For` values from an **untrusted** peer still share one limit, while an explicitly trusted peer can separate clients and a repeated forwarded client remains limited. The probe sent twelve synthetic benchmark-network client addresses through Docker Desktop's `172.17.0.1` gateway, which was trusted only inside this local test container. Server logs showed the expected forwarded addresses. The probe refuses to send these headers to a non-local target.

| Measurement | Result |
| --- | ---: |
| Wall time | 111.9 seconds |
| Sessions / HTTP requests | 12 / 854 |
| HTTP and transport errors | 0 |
| Sampled process memory | 60.4–69.1 MiB |
| Peak sampled CPU | 55.84% of one CPU |
| Request p95, Classic / Expanded | 496 / 432 ms |
| Request p95, scripted / fixed PPO / mixed PPO / learned Arena | 346 / 285 / 279 / 210 ms |
| Largest request latency | 8.88 seconds |

The earlier shared-address run recorded six 429 responses in 572 requests; this trusted-peer run recorded none and completed more requested work. The runs were not simultaneous and local host scheduling varied, so the difference supports the address-throttling diagnosis without proving a production throughput gain. Periodic `docker stats` samples can miss short resource peaks, and the long latency outlier remains a usability concern. The trained Command and Arena paths did complete real inference under the measured local limit.

Do **not** configure a broad wildcard proxy trust or assume the Docker gateway is a safe production trust value. Production use requires an ingress that accepts traffic only from the known reverse proxy, replaces or sanitizes client forwarding headers, and supplies the exact trusted proxy addresses to Uvicorn. A later [short mixed-load replay probe](command_http_replay_v1.md) successfully downloaded two first-time verified Arena recordings. The actual public proxy chain, external concurrent clients, worst-case replay verification cost, and hosting tier remain unverified. Public neural inference therefore stays disabled; no Render plan or production setting changed.

Reproduce on a local Docker Desktop bridge where the inspected gateway is `172.17.0.1`:

```powershell
docker build --build-arg ECHELON_WITH_ONNX=1 -t echelon-onnx:local .
docker run -d --name echelon-proxy-probe --memory 512m --cpus 1 -e ECHELON_ENABLE_COMMAND_ONNX=1 -e FORWARDED_ALLOW_IPS=172.17.0.1 -p 127.0.0.1:10224:10000 echelon-onnx:local
.venv\Scripts\python.exe scripts/load_test_web.py --base-url http://127.0.0.1:10224 --container echelon-proxy-probe --modes classic expanded command trained_fixed trained_mixed arena_learned --sessions-per-mode 2 --polls 60 --poll-interval 1.5 --concurrency 8 --simulated-proxy-clients --output runs/http-proxy-trusted-v1.json
docker stop echelon-proxy-probe
docker rm echelon-proxy-probe
```
