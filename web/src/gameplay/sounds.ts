const lengths = { cannon: 1.62, volley: 0.76, hoof: 0.56, charge: 0.94, march: 0.51, route: 0.82, victory: 1.24, defeat: 1.24 } as const;
export type Sound = keyof typeof lengths;

export function makeSound(context: AudioContext, cue: Sound, variant: number) {
  const rate = context.sampleRate;
  const buffer = context.createBuffer(1, Math.ceil(rate * lengths[cue]), rate);
  const data = buffer.getChannelData(0);
  let seed = 619 + variant * 997, rumble = 0, body = 0;
  const pulse = (dt: number, decay: number) => dt < 0 ? 0 : Math.min(1, dt * 800) * Math.exp(-dt * decay);
  for (let i = 0; i < data.length; i++) {
    const t = i / rate;
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const noise = seed / 2147483648 - 1;
    rumble += (noise - rumble) * 0.045;
    body += (noise - body) * 0.19;
    if (cue === "cannon") {
      data[i] = 0.34 * (noise - body) * pulse(t, 54) + 0.50 * rumble * pulse(t, 2.9)
        + 0.46 * Math.sin(2 * Math.PI * ((37 + variant * 2) * t + 4.8 * (1 - Math.exp(-8 * t)))) * pulse(t, 7)
        + 0.32 * body * pulse(t - 0.13 - variant * 0.018, 12) + .24 * rumble * pulse(t - .32, 5);
    } else if (cue === "volley") {
      for (let shot = 0; shot < 7; shot++) {
        const dt = t - shot * (0.023 + variant * 0.002) - (shot % 3) * 0.017;
        data[i] += (noise * .19 + body * .14) * pulse(dt, 67) + rumble * .34 * pulse(dt, 19);
      }
    } else if (cue === "hoof" || cue === "charge" || cue === "march") {
      const beats = cue === "march" ? [0, .19, .37] : [0, .065, .16, .235, .35, .43];
      for (const beat of beats) {
        const dt = t - beat - variant * 0.004;
        const weight = cue === "march" ? .39 : .87;
        data[i] += weight * ((.21 * Math.sin(dt * (435 + variant * 29)) + .45 * rumble) * pulse(dt, 25)
          + .11 * body * pulse(dt, 61));
      }
      if (cue === "charge") data[i] += .42 * rumble * pulse(t - .34, 7) + .2 * body * pulse(t - .51, 16);
    } else if (cue === "route") {
      const horn = 2 * Math.PI * (183 * t + 19 * (1 - Math.exp(-4 * t)));
      data[i] = (.12 * Math.sin(horn) + .08 * Math.sin(horn * 1.5) + body * .16) * pulse(t, 5);
    } else {
      const notes = cue === "victory" ? [146.83, 220, 293.66, 349.23] : [220, 174.61, 146.83, 110];
      for (const [index, note] of notes.entries()) {
        const dt = t - index * 0.14;
        data[i] += (Math.sin(dt * 2 * Math.PI * note) + .28 * Math.sin(dt * 4 * Math.PI * note)) * .13 * pulse(dt, 3);
      }
      data[i] += .24 * rumble * pulse(t, 7);
    }
    data[i] *= Math.min(1, (data.length - i) / (rate * 0.025));
  }
  return buffer;
}

export const hasSound = (cue: string): cue is Sound => Object.hasOwn(lengths, cue);
