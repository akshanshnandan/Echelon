# Command PPO fixed seed 1 · 50K

**Status:** trained, development-evaluated, and reserved-final-evaluated; trusted ONNX artifact distributed for local opt-in play. Public deployment remains disabled. Command v4, observation v1, action v1, 4v4 skirmishes only.

- Algorithm: MaskablePPO, MLP 64×64, 134,800 parameters, network seed 1.
- Training: 50,048 decisions against a fixed balanced scripted opponent. Explicit training scenarios vary map, army side, legal friendly/enemy roster, and deployment seed independently of the network seed.
- Development: 20 deployment seeds, two maps, two rosters, mirrored sides, 160 battles per opponent. Score: 60.9% vs balanced, 30.9% vs aggressive, 33.4% vs defensive. These are development scores, not final-test results.
- Reserved final test: 320 battles per scripted opponent on a precommitted 20-seed grid. Score: 50.3% vs balanced, 31.2% vs aggressive, 35.9% vs defensive. See [full nine-model report](command_final_test_report_v1.md); the aggregate group result retains all three training seeds.
- Checkpoint SHA-256: `fcff1b1e4f8fe1975ac47c88aaaec290ed48daa568a6a9b538854974cede4db4` (local ZIP, not distributed).
- ONNX SHA-256: `22bae030525344d8b051af4915f3e8dc2671b952df0772c70cac75589fd3b4ec` (`models/command-ppo-fixed-seed1-50k.onnx`, 305,482 bytes).
- Export validation: 24 complete parity battles, 785 masked decisions, zero SB3/ONNX action mismatches; mean measured ONNX policy inference 0.165 ms per decision on the local machine. See `command_ppo_fixed_seed1_50k_onnx_v1.json`.

The policy chooses one legal high-level Command candidate every 30 simulation ticks. Command v4 executes movement and combat. Its output cannot be used for field or grand battles. The observed performance varies strongly by opponent and training seed. Local inference requires the optional ONNX dependency and `ECHELON_ENABLE_COMMAND_ONNX=1`; the server validates the bundled artifact hash and never accepts an uploaded model file.

An [experimental 8v8 transfer study](command_size_transfer_v1.md) found 0.0% score against balanced over 40 unfamiliar field battles, versus 50.0% on matched 4v4 controls. This reinforces the 4v4-only support constraint; it does not explain the cause of the decline.

Reproduce the checkpoint with the `command_advanced_experiments_v1.json` plan and the commands in `command_advanced_50k_report_v1.md`. Export with `python -m echelon.command_research.export_onnx --checkpoint runs/command_advanced_v1/command-ppo-fixed-seed1-v2/milestone_50048.zip --output models/command-ppo-fixed-seed1-50k.onnx --report docs/command_ppo_fixed_seed1_50k_onnx_v1.json`.
