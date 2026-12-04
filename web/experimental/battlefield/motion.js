export const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
// Cubic interpolation reaches recorded positions exactly. Zero-length steps stay still;
// neighbouring stationary steps provide natural acceleration and deceleration.
export function position(previous, from, to, following, t) {
  const delta = to - from;
  if (Math.abs(delta) < 1e-7) return { value: from, speed: 0 };
  const tangent = (a, b) => clamp((b - a) / 2, -Math.abs(delta) * 2, Math.abs(delta) * 2);
  const m0 = Math.abs(from - previous) < 1e-7 ? 0 : tangent(previous, to);
  const m1 = Math.abs(following - to) < 1e-7 ? 0 : tangent(from, following);
  const t2 = t * t, t3 = t2 * t;
  const value = (2*t3-3*t2+1)*from + (t3-2*t2+t)*m0 + (-2*t3+3*t2)*to + (t3-t2)*m1;
  const speed = (6*t2-6*t)*from + (3*t2-4*t+1)*m0 + (-6*t2+6*t)*to + (3*t2-2*t)*m1;
  return { value: clamp(value, Math.min(from, to), Math.max(from, to)), speed };
}

export function angleDelta(a, b) { return Math.atan2(Math.sin(b-a), Math.cos(b-a)); }
export function stableFacing(frames, index, unitIndex) {
  const center = frames[index].units[unitIndex].facing;
  let sin = 0, cos = 0;
  for (let offset = -2; offset <= 2; offset++) {
    const frame = frames[clamp(index + offset, 0, frames.length - 1)];
    const angle = frame.units[unitIndex].facing;
    const weight = 3 - Math.abs(offset);
    sin += Math.sin(angle) * weight; cos += Math.cos(angle) * weight;
  }
  return Math.hypot(sin, cos) < .01 ? center : Math.atan2(sin, cos);
}

export function phaseOffset(unit, soldier) {
  const hash = ((unit + 1) * 73856093 ^ (soldier + 1) * 19349663) >>> 0;
  return (hash % 1024) / 1024 * Math.PI * 2;
}

export function combatOffsets(units, minimum = 6) {
  const offsets = new Map(units.map(unit => [unit.id, { x: 0, y: 0 }]));
  for (let i = 0; i < units.length; i++) for (let j = i + 1; j < units.length; j++) {
    const a = units[i], b = units[j];
    if (!a.alive || !b.alive || a.side === b.side) continue;
    const dx = a.x - b.x, dy = a.y - b.y, distance = Math.hypot(dx, dy);
    if (distance >= minimum) continue;
    const direction = distance > .01 ? { x: dx / distance, y: dy / distance } :
      { x: a.side === "blue" ? -1 : 1, y: 0 };
    const shift = Math.min(2.2, (minimum - distance) * .42);
    const left = offsets.get(a.id), right = offsets.get(b.id);
    left.x += direction.x * shift; left.y += direction.y * shift;
    right.x -= direction.x * shift; right.y -= direction.y * shift;
  }
  for (const offset of offsets.values()) {
    const length = Math.hypot(offset.x, offset.y);
    if (length > 2.2) { offset.x *= 2.2 / length; offset.y *= 2.2 / length; }
  }
  return offsets;
}

export function pulse(age, length) {
  if (age < 0 || age >= length) return 0;
  const t = age / length;
  return Math.sin(Math.PI * t);
}
