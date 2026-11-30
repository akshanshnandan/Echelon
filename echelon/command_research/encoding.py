"""Command v4 observation/action v1 contract without Gymnasium or PyTorch."""
from __future__ import annotations

from math import pi, sin, cos

import numpy as np

from echelon.command_engine_v4 import MAPS, STATS, distance

OBSERVATION_VERSION = 1
ACTION_VERSION = 1
MAX_UNITS = 15
ENTITY_FEATURES = 28
GLOBAL_FEATURES = 9
ACTION_BLOCK = 3 + MAX_UNITS
ACTION_COUNT = 1 + MAX_UNITS * ACTION_BLOCK
ORDERS = ("HOLD", "MOVE", "ATTACK", "DEFEND", "RETREAT", "STOP")
KINDS = ("infantry", "cavalry", "artillery")


def units(battle, army):
    return [unit for unit in battle.units.values() if unit.army == army]


def observe(battle, army):
    own = units(battle, army)
    other = units(battle, "Red" if army == "Blue" else "Blue")
    flip = army == "Red"
    values = []
    for side in (own, other):
        for slot, unit in enumerate(side[:MAX_UNITS]):
            x = 1 - unit.x / battle.width if flip else unit.x / battle.width
            heading = pi - unit.heading if flip else unit.heading
            destination = unit.destination
            friends = units(battle, unit.army)
            enemies = other if side is own else own
            values.extend([
                1.0, slot / (MAX_UNITS - 1),
                *(float(unit.kind == kind) for kind in KINDS),
                *(float(battle.terrain(unit.x, unit.y) == terrain) for terrain in ("open", "ridge", "forest")),
                x, unit.y / battle.height,
                (sin(heading) + 1) / 2, (cos(heading) + 1) / 2,
                unit.health / STATS[unit.kind][0], unit.morale / 100,
                float(unit.routing), float(unit.rallies > 0),
                *(float(unit.order == order) for order in ORDERS),
                (1 - destination[0] / battle.width if flip else destination[0] / battle.width) if destination else 0,
                destination[1] / battle.height if destination else 0,
                unit.ammo / 12 if unit.kind == "artillery" else 0,
                min(1, unit.setup / 1.5) if unit.kind == "artillery" else 0,
                min(1, sum(v.effective and v.id != unit.id and distance((v.x, v.y), (unit.x, unit.y)) <= 180 for v in friends) / MAX_UNITS),
                min(1, sum(v.effective and distance((v.x, v.y), (unit.x, unit.y)) <= 180 for v in enemies) / MAX_UNITS),
            ])
        values.extend([0.0] * (MAX_UNITS - len(side)) * ENTITY_FEATURES)
    center = (battle.width / 2, battle.height / 2)
    own_center = any(u.effective and distance((u.x, u.y), center) <= 105 for u in own)
    enemy_center = any(u.effective and distance((u.x, u.y), center) <= 105 for u in other)
    values.extend([float(battle.map_name == name) for name in MAPS])
    values.extend([battle.hold[army] / 35,
                   battle.hold["Red" if army == "Blue" else "Blue"] / 35,
                   battle.tick / 1800, float(flip),
                   float(own_center and not enemy_center),
                   float(enemy_center and not own_center),
                   float(own_center and enemy_center)])
    return np.clip(np.asarray(values, dtype=np.float32), 0, 1)


def legal_mask(battle, army):
    mask = np.zeros(ACTION_COUNT, dtype=bool)
    if battle is None or battle.finished:
        return mask
    mask[0] = True
    own = units(battle, army)
    enemies = units(battle, "Red" if army == "Blue" else "Blue")
    for index, unit in enumerate(own):
        if not unit.effective:
            continue
        base = 1 + index * ACTION_BLOCK
        mask[base:base + 3] = True
        for enemy_index, enemy in enumerate(enemies):
            mask[base + 3 + enemy_index] = enemy.effective
    return mask


def apply_action(battle, army, action):
    """Apply one verified candidate command without advancing the clock."""
    if not isinstance(action, (int, np.integer)) or not 0 <= action < ACTION_COUNT or not legal_mask(battle, army)[action]:
        raise ValueError("Illegal Command candidate action")
    if not action:
        return
    index, choice = divmod(int(action) - 1, ACTION_BLOCK)
    unit = units(battle, army)[index]
    if choice == 0:
        kind, target = "HOLD", None
    elif choice == 1:
        kind, target = "DEFEND", (battle.width / 2, battle.height / 2)
    elif choice == 2:
        kind, target = "RETREAT", None
    else:
        kind, target = "ATTACK", units(battle, "Red" if army == "Blue" else "Blue")[choice - 3].id
    battle.command(army, [unit.id], kind, target)
