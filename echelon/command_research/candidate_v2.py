"""Experimental Command candidate action v2; observation v1 and simulator stay unchanged.

One choice issues one high-level command. Group choices may affect several formations,
which must be disclosed separately from equal per-formation command budgets.
"""
from __future__ import annotations

import numpy as np

from .encoding import MAX_UNITS, units


ACTION_VERSION = 2
UNIT_CHOICES = 6 + MAX_UNITS
GROUPS = ("all", "infantry", "cavalry", "artillery")
GROUP_CHOICES = 6
ACTION_COUNT = 1 + MAX_UNITS * UNIT_CHOICES + len(GROUPS) * GROUP_CHOICES
KINDS = ("HOLD", "DEFEND", "RETREAT", "STOP", "MOVE", "MOVE")


def _selection(battle, army, group):
    selected = [unit for unit in units(battle, army) if unit.effective]
    return selected if group == "all" else [unit for unit in selected if unit.kind == group]


def legal_mask(battle, army):
    mask = np.zeros(ACTION_COUNT, dtype=bool)
    if battle is None or battle.finished:
        return mask
    mask[0] = True
    own = units(battle, army)
    enemies = units(battle, "Red" if army == "Blue" else "Blue")
    for index, unit in enumerate(own[:MAX_UNITS]):
        if not unit.effective:
            continue
        base = 1 + index * UNIT_CHOICES
        mask[base:base + GROUP_CHOICES] = True
        for enemy_index, enemy in enumerate(enemies[:MAX_UNITS]):
            mask[base + GROUP_CHOICES + enemy_index] = enemy.effective
    groups_base = 1 + MAX_UNITS * UNIT_CHOICES
    for index, group in enumerate(GROUPS):
        if _selection(battle, army, group):
            mask[groups_base + index * GROUP_CHOICES:groups_base + (index + 1) * GROUP_CHOICES] = True
    return mask


def _command(battle, army, selected, choice):
    kind = KINDS[choice]
    target = None
    if choice == 1:
        target = (battle.width / 2, battle.height / 2)
    elif choice in (4, 5):
        # Advance toward one of two fixed lanes in army-relative coordinates.
        x = battle.width * (0.65 if army == "Blue" else 0.35)
        target = (x, battle.height * (0.25 if choice == 4 else 0.75))
    battle.command(army, [unit.id for unit in selected], kind, target)


def apply_action(battle, army, action):
    """Apply a legal v2 candidate without advancing a simulation tick."""
    if (not isinstance(action, (int, np.integer)) or not 0 <= action < ACTION_COUNT or
            not legal_mask(battle, army)[action]):
        raise ValueError("Illegal Command candidate v2 action")
    if action == 0:
        return
    action = int(action) - 1
    unit_region = MAX_UNITS * UNIT_CHOICES
    if action < unit_region:
        index, choice = divmod(action, UNIT_CHOICES)
        selected = [units(battle, army)[index]]
        if choice >= GROUP_CHOICES:
            enemy = units(battle, "Red" if army == "Blue" else "Blue")[choice - GROUP_CHOICES]
            battle.command(army, [selected[0].id], "ATTACK", enemy.id)
            return
    else:
        index, choice = divmod(action - unit_region, GROUP_CHOICES)
        selected = _selection(battle, army, GROUPS[index])
    _command(battle, army, selected, choice)
