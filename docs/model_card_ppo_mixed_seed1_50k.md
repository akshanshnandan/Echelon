# Command PPO mixed seed 1 · 50K

**Status:** trained, development-evaluated, and reserved-final-evaluated; trusted ONNX artifact distributed for local opt-in play. Public deployment remains disabled. Command v4, observation v1, action v1, 4v4 skirmishes only.

- Algorithm: MaskablePPO, MLP 64×64, 134,800 parameters, network seed 1.
- Training: 50,048 decisions against a seeded mixture of balanced, aggressive, and defensive scripted opponents. Explicit training scenarios vary map, army side, legal friendly/enemy roster, and deployment seed independently of the network seed.
- Development: 20 deployment seeds, two maps, two rosters, mirrored sides, 160 battles per opponent. Score: 26.3% vs balanced, 82.5% vs aggressive, 8.8% vs defensive. These are development scores, not final-test results.
- Reserved final test: 320 battles per scripted opponent on a precommitted 20-seed grid. Score: 42.5% vs balanced, 76.2% vs aggressive, 34.2% vs defensive. See [full nine-model report](command_final_test_report_v1.md); the aggregate group result retains all three training seeds.
- Checkpoint SHA-256: `67f6dfe933a630b4b70e7a8f11a8bd708218c3d755506c17fcd2d269c61cd0f1` (local ZIP, not distributed).
- ONNX SHA-256: `24d8a9afb92a5ed85e0db66f5a278d7975a7baa0a0208b8fd0db4bb0a8b6f176` (`models/command-ppo-mixed-seed1-50k.onnx`, 305,482 bytes).
- Export validation: 24 complete parity battles, 645 masked decisions, zero SB3/ONNX action mismatches; mean measured ONNX policy inference 0.198 ms per decision on the local machine. See `command_ppo_mixed_seed1_50k_onnx_v1.json`.

The policy chooses one legal high-level Command candidate every 30 simulation ticks. Its high development score against the aggressive general does not transfer to the defensive general. It has no demonstrated support for 8v8 or 15v15. Local inference requires the optional ONNX dependency and `ECHELON_ENABLE_COMMAND_ONNX=1`; the server validates the bundled artifact hash and never accepts an uploaded model file.

Reproduce the checkpoint with the `command_advanced_experiments_v1.json` plan and the commands in `command_advanced_50k_report_v1.md`. Export with `python -m echelon.command_research.export_onnx --checkpoint runs/command_advanced_v1/command-ppo-mixed-seed1-v2/milestone_50048.zip --output models/command-ppo-mixed-seed1-50k.onnx --report docs/command_ppo_mixed_seed1_50k_onnx_v1.json`.

An experimental [8v8 transfer study](command_size_transfer_v1.md) found 2.5% score against balanced over 40 unfamiliar field battles, versus 32.5% on matched 4v4 controls. This reinforces the 4v4-only support constraint; it does not explain the cause of the decline.
