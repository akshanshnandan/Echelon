# Experimental Command candidate action v2

The Command v4 simulator and observation v1 encoding are unchanged. Action v1 remains the default for every old checkpoint and public inference path. Action v2 is opt-in for local research and has its own checkpoint output head and metadata version. A v2 checkpoint is rejected if evaluated with a v1 environment.

V2 has 340 fixed candidate slots: one no-op; 15 formation slots with HOLD, DEFEND center, RETREAT, STOP, MOVE to the northern lane, MOVE to the southern lane, and ATTACK each of 15 enemy slots; plus four group selectors (all, infantry, cavalry, artillery) with six non-attack commands each. Unavailable formation, enemy, and group slots are masked. A legal no-op remains available before terminal state. The two lane targets are fixed at army-relative 65% map width and 25% or 75% height, mirrored for Red. Command v4 still determines movement, morale, combat, and outcomes.

The model learns which candidate to issue at each decision. Target coordinates, group membership, and legal masks are deterministic helpers. A group candidate issues one simulator command to several formations; therefore a decision-budget comparison with v1 does **not** have an equal per-formation order budget. Comparisons must report both decisions and formations affected by commands. The larger 340-logit head can also make exploration harder. A 128-decision smoke run verified parameter changes, checkpoint reload, masked inference, and eight development battles, but establishes no performance improvement.

The controlled plan `command_action_v2_experiments_v1.json` matches the three mixed-opponent v1 runs on network seeds, scenario seed 73, 25,024 decisions, architecture, and development scenarios. Local commands:

```powershell
.venv\Scripts\python.exe -m echelon.command_research.orchestrate --plan docs/command_action_v2_experiments_v1.json --output-root runs/command_action_v2_v1 --through 25024 --max-total-minutes 45 --max-stage-minutes 12 --max-memory-mb 4096 --max-disk-mb 80 --eval-seeds 20 --torch-threads 1
```

The plan uses only the development pool for checkpoint comparison. The reserved final-test pool stays sealed. No v2 model is public or claimed to support 8v8/15v15 merely because the action head has 15 formation slots.
