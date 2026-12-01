const lengths = { cannon: 1.05, volley: 0.44, hoof: 0.55, charge: 0.72, victory: 0.96, defeat: 0.96 } as const;
export type Sound = keyof typeof lengths;

export function makeSound(context: AudioContext, cue: Sound, variant: number) {
  const rate = context.sampleRate;
  const buffer = context.createBuffer(1, Math.ceil(rate * lengths[cue]), rate);
  const data = buffer.getChannelData(0);
  let seed = 619 + variant * 997, rumble = 0;
  const pulse = (dt: number, decay: number) => dt < 0 ? 0 : Math.min(1, dt * 800) * Math.exp(-dt * decay);
  for (let i = 0; i < data.length; i++) {
    const t = i / rate;
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const noise = seed / 2147483648 - 1;
    rumble += (noise - rumble) * 0.045;
    if (cue === "cannon") {
      data[i] = 0.28 * noise * pulse(t, 34) + 0.41 * rumble * pulse(t, 4)
        + 0.3 * Math.sin(2 * Math.PI * (49 * t + 4 * (1 - Math.exp(-8 * t)))) * pulse(t, 9)
        + 0.18 * rumble * pulse(t - 0.16 - variant * 0.018, 6);
    } else if (cue === "volley") {
      for (let shot = 0; shot < 5; shot++) {
        const dt = t - shot * (0.026 + variant * 0.003) - (shot % 2) * 0.014;
        data[i] += (noise * 0.22 + rumble * 0.45) * pulse(dt, 39);
      }
    } else if (cue === "hoof" || cue === "charge") {
      for (const beat of [0, 0.075, 0.19, 0.25, 0.4]) {
        const dt = t - beat - variant * 0.004;
        data[i] += (0.16 * Math.sin(dt * 510) + 0.3 * rumble + 0.045 * noise) * pulse(dt, 28);
      }
      if (cue === "charge") data[i] += 0.3 * rumble * pulse(t - 0.42, 12);
    } else {
      const notes = cue === "victory" ? [196, 247, 294, 392] : [294, 233, 196, 147];
      for (const [index, note] of notes.entries()) {
        const dt = t - index * 0.14;
        data[i] += (Math.sin(dt * 2 * Math.PI * note) + 0.19 * Math.sin(dt * 4 * Math.PI * note)) * 0.1 * pulse(dt, 4);
      }
    }
    data[i] *= Math.min(1, (data.length - i) / (rate * 0.025));
  }
  return buffer;
}

export const hasSound = (cue: string): cue is Sound => Object.hasOwn(lengths, cue);
