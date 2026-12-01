# Scripted Arena replay verification cost: bounded local sample

On 2026-12-01, `scripts/probe_arena_replay_cost.py` completed and verified six real scripted Arena battles: balanced Blue against aggressive Red, seeds 17 and 32, at 4v4, 8v8, and 15v15. Three independent sessions ran concurrently on the local Windows host. The first `LiveArena.recording()` call replayed every recorded command and checkpoint through the authoritative Command v4 engine; a second call exercised the cache. [Raw measurements](command_arena_replay_cost_v1.json) include each battle's tick, command, checkpoint, and payload count.

| Size | Completed ticks | Compact JSON bytes | First verification time |
| --- | ---: | ---: | ---: |
| 4v4 | 383-645 | 66,099-96,736 | 0.162-0.221 s |
| 8v8 | 442-655 | 135,740-185,476 | 0.146-0.235 s |
| 15v15 | 570-587 | 301,349-310,878 | 0.331-0.337 s |

All six verifications succeeded. The second, cached call took under 0.005 ms in each case. Concurrent completion of the six sessions took 1.13 seconds on this host. Times are exploratory wall-clock observations, not stable CPU benchmarks: Python threads share execution resources, the host had no production CPU limit, and the output does not include HTTP serialization or network transfer. Two seeds do not locate the maximum possible 1,800-tick replay, and these scripted matches do not exercise ONNX inference. The public 0.15-CPU Render instance remains unvalidated for live learned agents.

Reproduce with the pinned local environment:

```powershell
.venv\Scripts\python.exe -m scripts.probe_arena_replay_cost --seeds 17 32 --concurrency 3 --output runs/arena-replay-cost-repeat.json
```

Public learned inference stays disabled. A larger, externally driven staging probe on a suitable CPU tier is still needed to measure HTTP latency, proxy behavior, and contention with active sessions.
