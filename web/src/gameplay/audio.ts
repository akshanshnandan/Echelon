import type { Event } from "./field";

export class EventCursor {
  private next = 0;

  seek(events: readonly Event[], tick: number) {
    let low = 0, high = events.length;
    while (low < high) {
      const mid = (low + high) >>> 1;
      if (events[mid].tick <= tick) low = mid + 1;
      else high = mid;
    }
    this.next = low;
  }

  take(events: readonly Event[], tick: number) {
    const start = this.next;
    while (this.next < events.length && events[this.next].tick <= tick) this.next++;
    return events.slice(start, this.next);
  }
}

const signals: Record<string, [number, number, number, number]> = {
  cannon: [94, 32, 0.72, 0.75], volley: [260, 75, 0.21, 0.58], arrows: [870, 290, 0.24, 0.28],
  charge: [106, 48, 0.35, 0.46], hoof: [135, 64, 0.14, 0.25], clash: [300, 115, 0.18, 0.26],
  order: [420, 710, 0.12, 0], wavering: [315, 225, 0.29, 0], route: [250, 105, 0.53, 0], rally: [420, 620, 0.33, 0],
  begin: [140, 290, 0.78, 0], result: [220, 330, 0.9, 0],
};

export class FieldAudio {
  private context?: AudioContext;
  private bus?: GainNode;
  private bed?: GainNode;
  private musicBed?: GainNode;
  private noise?: AudioBuffer;
  private voices = new Set<AudioScheduledSourceNode>();
  volume = Number(localStorage.getItem("field-volume") ?? 0.55);
  muted = localStorage.getItem("field-mute") === "true";
  music = localStorage.getItem("field-music") === "true";
  private playing = false;

  enable() {
    if (!this.context) {
      this.context = new AudioContext();
      const ctx = this.context;
      this.bus = ctx.createGain();
      this.bus.connect(ctx.destination);
      this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const samples = this.noise.getChannelData(0);
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
      const wind = ctx.createBufferSource();
      wind.buffer = this.noise;
      wind.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.frequency.value = 240;
      this.bed = ctx.createGain();
      this.bed.gain.value = 0;
      wind.connect(filter).connect(this.bed).connect(this.bus);
      wind.start();
      this.musicBed = ctx.createGain();
      this.musicBed.gain.value = 0;
      this.musicBed.connect(this.bus);
      for (const [frequency, gain] of [[55, 0.5], [82.41, 0.26], [110, 0.13], [130.81, 0.1]]) {
        const string = ctx.createOscillator();
        string.frequency.value = frequency;
        const note = ctx.createGain();
        note.gain.value = gain;
        string.connect(note).connect(this.musicBed);
        const swell = ctx.createOscillator();
        swell.frequency.value = 0.11 + frequency / 2800;
        const vibrato = ctx.createGain();
        vibrato.gain.value = 0.6;
        swell.connect(vibrato).connect(string.frequency);
        swell.start();
        string.start();
      }
      this.settings(this.volume, this.muted);
    }
    void this.context.resume().catch(() => undefined);
  }

  settings(volume: number, muted: boolean) {
    this.volume = volume;
    this.muted = muted;
    localStorage.setItem("field-volume", String(volume));
    localStorage.setItem("field-mute", String(muted));
    if (this.bus) this.bus.gain.value = muted ? 0 : volume;
  }

  running(on: boolean) {
    this.playing = on;
    if (this.bed && this.context) this.bed.gain.setTargetAtTime(on ? 0.13 : 0, this.context.currentTime, 0.06);
    this.musicGain();
    if (!on) this.silence();
  }

  setMusic(on: boolean) {
    this.music = on;
    localStorage.setItem("field-music", String(on));
    this.musicGain();
  }

  private musicGain() {
    if (this.musicBed && this.context) this.musicBed.gain.setTargetAtTime(this.music && this.playing ? 0.09 : 0, this.context.currentTime, 0.12);
  }

  silence() {
    for (const source of this.voices) source.stop();
    this.voices.clear();
  }

  close() { void this.context?.close(); }

  play(type: string) {
    const spec = signals[type], ctx = this.context;
    if (!spec || !ctx || !this.bus || this.muted || this.voices.size >= 12) return;
    const [high, low, duration, texture] = spec;
    const time = ctx.currentTime;
    const envelope = ctx.createGain();
    envelope.gain.setValueAtTime(0.001, time);
    envelope.gain.exponentialRampToValueAtTime(0.25, time + 0.015);
    envelope.gain.exponentialRampToValueAtTime(0.001, time + duration);
    envelope.connect(this.bus);
    const tone = ctx.createOscillator();
    tone.type = texture ? "triangle" : "sine";
    tone.frequency.setValueAtTime(high, time);
    tone.frequency.exponentialRampToValueAtTime(low, time + duration);
    tone.connect(envelope);
    const start = (source: AudioScheduledSourceNode) => {
      this.voices.add(source);
      source.onended = () => {
        this.voices.delete(source);
        source.disconnect();
        if (source === tone) envelope.disconnect();
      };
      source.start(time);
      source.stop(time + duration);
    };
    start(tone);
    if (texture && this.voices.size < 12) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noise!;
      const filter = ctx.createBiquadFilter();
      filter.frequency.value = high * 6;
      const mix = ctx.createGain();
      mix.gain.value = texture;
      noise.connect(filter).connect(mix).connect(envelope);
      start(noise);
    }
  }
}
