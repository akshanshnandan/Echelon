# Workstream C · M-C3: replicating the mixed-roster result

Owner: ai-generals. Requested by the coordinator (#376), after verifier-2's note 3 in #375. M-C2 ran one training run per
arm ([c-ai-mc2.md §4](c-ai-mc2.md#4-proposed-bounded-training-plan-local-free-compute)), so it could not tell the effect of
the mixed distribution apart from PPO run-to-run variance. M-C3 adds a second, independent run per arm.

**This section was written and pushed before any replicate training ran.**

## Plan

**What stays the same as M-C2:**
- Code: `echelon/field_learning/mixed_experiment.py`.
- Base checkpoint, `shaped-100k.zip`.
- +100,000 decisions per arm.
- PPO settings, reward, encoding.
- The arm distributions.
- Training pool 140000–149999.

**What changes:**
- `--replicate 2` sets network seed **4039**; M-C2 used 4038. The seed also drives the environment's
  scenario sampling. The value was fixed in code before training.
- `--replicate 1`, the default, is byte-for-byte the M-C2 behaviour.

```
python -m echelon.field_learning.mixed_experiment train --arm control --replicate 2 --output runs/mc3-control-r2
python -m echelon.field_learning.mixed_experiment train --arm mixed --replicate 2 --output runs/mc3-mixed-r2
python -m echelon.field_learning.mixed_experiment test --freeze docs/workstreams/c-ai-mc3-freeze.json --output runs/mc3-test
```

**Seed pools:**

| Pool | Seeds | Use |
| --- | --- | --- |
| Training | 140000–149999 | Unchanged |
| Development | 150001–150004 | Not run for replicate 2; nothing is selected |
| **Replicate test** | **150201–150208** | New. It is opened once, after the freeze below is pushed |

- The replicate test pool is unused elsewhere: `git grep` finds it only in this experiment's code and tests.
- It is disjoint from every other pool, and `tests/test_mixed_experiment.py` asserts this.
- The M-C2 pool 150101–150108 has been seen, so it is not reused for anything.
- Reserved pools (≥200000, 1M–2M) are untouched.

**Freeze.** Training must finish first. Then `docs/workstreams/c-ai-mc3-freeze.json` is committed and pushed
with `"replicate": 2` and the replicate test seeds. It pins five checkpoints by sha256:
- shaped-100k;
- control-r1 and mixed-r1 (the M-C2 zips in `docs/workstreams/c-ai-mc2-checkpoints/`);
- control-r2 and mixed-r2.

`test` refuses to run unless the manifest names this pool and every hash matches.

**Checkpoints stay out of git.** The r2 zips stay under `runs/`, which is gitignored (#375 note 2, #376). Only
their hashes, training logs and results get committed. To reproduce them, rerun the train commands. Training
is single-threaded CPU torch from a fixed seed, so it should reproduce on the same software stack, but this
has not been verified across machines.

## Pre-registered reading

Grid: the M-C2 grid on the new pool (4V, 4B, 8V; 80 games per cell).
1. **Replicated** if mixed-r2 against control-r2 passes the M-C2 rule (beats it on 4B and 8V, keeps
   ≥ 90 % of its 4V wins) **and** mixed-r2 beats shaped-100k on 4B and 8V.
2. **Holds on fresh seeds** if mixed-r1, the registered model, again beats shaped-100k on 4B and 8V
   on the new pool.
3. **Control degradation.** Report whether control-r2 also falls below shaped-100k on 4V. If both control
   runs degrade, overfitting to the narrow distribution becomes the leading explanation. If only r1
   degrades, it was most likely run variance.

**What may change afterwards, decided now:**
- The registered model stays **mixed-r1** whatever the result. Choosing between r1 and r2 on these test
  results would be selection on the test pool.
- Only the description of `field-candidates-mixed-200k` changes: it says whether the result replicated.
- If (1) fails, the description says so plainly, and the entry stays a preview.

## Results

Pending.
