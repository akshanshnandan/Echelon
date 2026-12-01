// Original score. The score and its percussion are synthesized entirely here.
export function scoreSamples(rate: number, seconds = 32) {
  const output = new Float32Array(Math.round(rate * seconds));
  const chords = [[55, 65.41, 82.41], [43.65, 55, 65.41], [49, 58.27, 73.42], [41.2, 55, 61.74]];
  let seed = 8201, rumble = 0;
  for (let i = 0; i < output.length; i++) {
    const t = i / rate, section = t / seconds;
    const beat = t % .54, bar = t % 2.16;
    const chordTime = t % 4.32, chord = chords[Math.floor(t / 4.32) % chords.length];
    const reveal = seconds - t < 3.3;
    const harmony = reveal ? chords[0] : chord;
    const envelope = Math.min(1, chordTime * 12, (4.32 - chordTime) * 9);
    let strings = 0;
    for (let voice = 0; voice < harmony.length; voice++) {
      const phase = 2 * Math.PI * harmony[voice] * t + .11 * Math.sin(t * 5.6 + voice);
      strings += Math.sin(phase) * .44 + Math.sin(phase * 2.002) * .16 + Math.sin(phase * 3.005) * .07;
    }
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const grain = seed / 2147483648 - 1;
    rumble += (grain - rumble) * .17;
    const attack = (value: number) => Math.min(1, value * 500);
    const boom = Math.sin(2 * Math.PI * (42 * bar + 2.9 * (1 - Math.exp(-13 * bar)))) *
      attack(bar) * Math.exp(-bar * 9) * (reveal ? .30 : .22);
    const roll = (rumble * .24 + grain * .022) * attack(beat) * Math.exp(-beat * 34) * (.35 + section);
    const step = t % .27;
    const pulse = Math.sin(2 * Math.PI * harmony[Math.floor(t / .27) % 3] * (section > .58 ? 4 : 2) * step) *
      attack(step) * Math.exp(-step * 9) * (reveal ? .018 : .04 + section * .04);
    output[i] = (strings * envelope * (.072 + section * .04) + boom + roll + pulse) *
      Math.min(1, t * 40, (seconds - t) * 2.8);
  }
  return output;
}
