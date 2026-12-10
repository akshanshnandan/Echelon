// Pure helpers for the 2D-vs-3D side-by-side capture (capture-2d3d.mjs / compose-2d3d.mjs).
// No browser, no file system: unit-tested in trailers/tests/sbs.test.mjs.

export const TICK_SECONDS = 0.2;

// Index of the first frame where the two passes disagree on replay tick or clock, or -1.
// Passes of different length count as a mismatch at the shorter length.
export function firstMismatch(a, b) {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) if (a[i].tick !== b[i].tick || a[i].clock !== b[i].clock) return i;
  return a.length === b.length ? -1 : n;
}

// Pick the capture window from a contact scan [{ tick, contacts }]: start shortly before the first
// sample within 90% of peak contact, clamped so the whole window fits in the replay.
export function pickWindow(contacts, end, seconds, lead = 15) {
  if (!contacts.length) throw new Error("empty contact scan");
  const best = Math.max(...contacts.map(c => c.contacts));
  const peak = contacts.find(c => c.contacts >= Math.max(1, best * 0.9)) ?? contacts[Math.floor(contacts.length / 2)];
  const span = Math.round(seconds / TICK_SECONDS);
  const t0 = Math.max(0, Math.min(end - span, peak.tick - lead));
  return { best, peak, span, t0 };
}

// Slow orbit around the fight: pitch lowers and yaw swings a little over the shot.
export function orbitPose(i, frames, centre, spread) {
  const s = i / Math.max(1, frames - 1);
  return { target: { x: centre.x, y: centre.y }, distance: Math.max(26, spread * 1.35), pitch: 0.42 - 0.06 * s, yaw: -0.55 + 0.32 * s };
}

// Compose refuses to run unless the capture proved both passes show the same ticks.
export function assertComposable(manifest) {
  if (!manifest?.sameTicks) throw new Error("manifest does not confirm matching ticks; refusing to compose");
  const a = manifest.passes?.["3d"], b = manifest.passes?.["2d"];
  if (!Array.isArray(a) || !Array.isArray(b) || !a.length) throw new Error("manifest has no frame log");
  const k = firstMismatch(a, b);
  if (k >= 0) throw new Error(`frame log mismatch at ${k}`);
  return a;
}
