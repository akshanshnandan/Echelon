import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { duration, eventTime, moment } from "./cinematic-timeline.mjs";

const root = resolve(import.meta.dirname, "../..");
const match = JSON.parse(await readFile(resolve(root, "docs/experimental-battlefield/captures/arena-cinematic-source.json"), "utf8"));
const output = resolve(root, "runs/field-arena/phase35c-render/arena-cinematic.wav");
const rate = 48000, count = duration * rate;
const left = new Float32Array(count), right = new Float32Array(count);
const tau = Math.PI * 2;
const clamp = (value, lo, hi) => Math.max(lo, Math.min(hi, value));
let seed = 51697;
const noise = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2147483648 - 1; };

function add(time, value, pan = 0) {
  const index = Math.round(time * rate);
  if (index < 0 || index >= count) return;
  left[index] += value * Math.sqrt((1 - pan) / 2);
  right[index] += value * Math.sqrt((1 + pan) / 2);
}
function shape(t, length, attack = .02, release = .35) {
  return clamp(t / attack, 0, 1) * clamp((length - t) / release, 0, 1);
}
function voice(frequency, t, wobble = .002) {
  const phase = tau * frequency * t + wobble * Math.sin(tau * 5.1 * t);
  return Math.sin(phase) + .28 * Math.sin(2 * phase + .15) + .1 * Math.sin(3 * phase);
}

// Entirely original additive score: string-like ensemble, low brass swells and rounded timpani.
const chords = [
  [146.83, 174.61, 220, 293.66],
  [116.54, 146.83, 174.61, 233.08],
  [130.81, 164.81, 196, 261.63],
  [146.83, 174.61, 220, 293.66],
  [116.54, 146.83, 174.61, 233.08],
  [146.83, 174.61, 220, 293.66],
];
for (let index = 0; index < count; index++) {
  const t = index / rate;
  const chordAt = Math.min(chords.length - 1, Math.floor(t / 3.8));
  const local = t - chordAt * 3.8;
  const cross = Math.min(1, local / .6);
  const current = chords[chordAt], previous = chords[Math.max(0, chordAt - 1)];
  let strings = 0;
  for (let note = 0; note < 4; note++) {
    strings += voice(current[note], t + note * .003) * cross;
    if (cross < 1) strings += voice(previous[note], t + note * .003) * (1 - cross);
  }
  const swell = .62 + .38 * Math.sin(tau * (t / 7.6 - .17)) ** 2;
  const bassNote = frequency => .65 * Math.sin(tau * frequency * .5 * t) + .18 * Math.sin(tau * frequency * t);
  const bass = bassNote(current[0]) * cross + bassNote(previous[0]) * (1 - cross);
  const hornNote = frequency => Math.sin(tau * frequency * t) + .42 * Math.sin(tau * frequency * 2 * t);
  const hornSwell = [3.2, 6.8, 12.7, 18.4].reduce((sum, at) => {
    const localTime = t - at;
    return sum + (localTime >= 0 && localTime < 2.8 ? shape(localTime, 2.8, .65, .75) : 0);
  }, 0);
  const horn = (hornNote(current[1]) * cross + hornNote(previous[1]) * (1 - cross)) * hornSwell;
  const beat = t % .68;
  const pulse = Math.sin(tau * (52 - 20 * beat) * beat) * shape(beat, .34, .025, .18) * .044;
  const intro = clamp(t / .65, 0, 1), outro = clamp((duration - t) / 1.25, 0, 1);
  const music = (strings * .037 * swell + bass * .066 + horn * .052 + pulse) * intro * outro;
  left[index] += music * .98;
  right[index] += music * 1.02;
}
for (const cue of [0, 3, 7, 13, 19]) for (let i = 0; i < rate * 1.1; i++) {
  const t = i / rate, pitch = 65 - 25 * Math.min(1, t / .5);
  const tone = Math.sin(tau * pitch * t) * Math.exp(-t * 4.2) * shape(t, 1.1, .035, .5) * .18;
  add(cue + t, tone);
}

// Low, filtered wind and distant tread. Only the opening moving formations receive footsteps.
let wind = 0;
for (let index = 0; index < count; index++) {
  const t = index / rate;
  wind += (noise() - wind) * .003;
  const march = t < 7 ? .012 * (Math.sin(tau * t / .58) ** 8) : 0;
  const ambience = wind * .027 + march * Math.sin(tau * 76 * t);
  left[index] += ambience * .92; right[index] += ambience * 1.08;
}

const used = { cannon: [], volley: [], charge_hit: [] };
const spacing = { cannon: .7, volley: .35, charge_hit: .55 };
for (const event of match.events) {
  if (!(event.type in used)) continue;
  const at = eventTime(event.tick);
  if (at === null || at > 19.5) continue;
  const previous = used[event.type].at(-1);
  if (previous !== undefined && at - previous < spacing[event.type]) continue;
  used[event.type].push(at);
  const camera = moment(at);
  const pan = clamp(((event.point?.x ?? camera.x) - camera.x) / 42, -.65, .65);
  if (event.type === "cannon") {
    let low = 0;
    for (let i = 0; i < rate * 1.15; i++) {
      const t = i / rate;
      low += (noise() - low) * .012;
      const thump = Math.sin(tau * (58 - 26 * t) * t) * Math.exp(-t * 3.6);
      const rumble = low * Math.exp(-t * 2.7);
      add(at + t, (thump * .18 + rumble * .15) * shape(t, 1.15, .013, .5), pan);
    }
  } else if (event.type === "volley") {
    let hiss = 0;
    for (let i = 0; i < rate * .62; i++) {
      const t = i / rate;
      hiss += (noise() - hiss) * .045;
      const burst = hiss * Math.exp(-t * 8) + Math.sin(tau * 105 * t) * Math.exp(-t * 11) * .22;
      add(at + t, burst * shape(t, .62, .006, .22) * .115, pan);
    }
  } else {
    for (let i = 0; i < rate * .52; i++) {
      const t = i / rate;
      const sweep = Math.sin(tau * (155 - 90 * t) * t) * Math.exp(-t * 7);
      add(at + t, sweep * shape(t, .52, .008, .22) * .075, pan);
    }
  }
}

let peak = 0, squared = 0, largestJump = 0;
for (let i = 0; i < count; i++) {
  const fade = Math.min(1, i / (rate * .05), (count - 1 - i) / (rate * .15));
  left[i] *= fade; right[i] *= fade;
  peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]));
}
const gain = Math.min(2, .78 / peak);
const wav = Buffer.alloc(44 + count * 4);
wav.write("RIFF", 0); wav.writeUInt32LE(wav.length - 8, 4); wav.write("WAVEfmt ", 8);
wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(2, 22);
wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate * 4, 28); wav.writeUInt16LE(4, 32); wav.writeUInt16LE(16, 34);
wav.write("data", 36); wav.writeUInt32LE(count * 4, 40);
for (let i = 0; i < count; i++) {
  const a = left[i] * gain, b = right[i] * gain;
  squared += (a * a + b * b) / 2;
  if (i) largestJump = Math.max(largestJump, Math.abs(a - left[i - 1] * gain), Math.abs(b - right[i - 1] * gain));
  wav.writeInt16LE(Math.round(clamp(a, -1, 1) * 32767), 44 + i * 4);
  wav.writeInt16LE(Math.round(clamp(b, -1, 1) * 32767), 46 + i * 4);
}
await writeFile(output, wav);
process.stdout.write(JSON.stringify({ output, duration, rate, originalSynthesis: true, eventCues: used,
  peak: peak * gain, rms: Math.sqrt(squared / count), largestAdjacentJump: largestJump }) + "\n");
