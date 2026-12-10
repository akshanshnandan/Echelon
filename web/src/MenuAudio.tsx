import { useEffect, useState } from "react";

const key = "echelon-menu-audio";
type Cue = "hover" | "click" | "open" | "back" | "confirm" | "deploy";
type Preferences = { enabled: boolean; volume: number };

/** Interface sounds start off at 30% volume; Settings "Restore defaults" returns here. */
export const defaultMenuAudio: Readonly<Preferences> = { enabled: false, volume: .3 };

function read(): Preferences {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? "null");
    if (typeof value?.enabled === "boolean" && Number.isFinite(value.volume)) {
      return { enabled: value.enabled, volume: Math.min(1, Math.max(0, value.volume)) };
    }
  } catch { /* Browsers can restrict storage. */ }
  return { ...defaultMenuAudio };
}

let preferences = read();
let context: AudioContext | undefined;
let last = 0;

export function playMenu(cue: Cue, gesture = true) {
  if (!preferences.enabled || preferences.volume === 0 || !window.AudioContext) return;
  if ((!context || context.state !== "running") && !gesture) return;
  context ??= new AudioContext();
  if (context.state === "suspended") void context.resume().catch(() => {});
  const now = context.currentTime;
  if (cue === "hover" && now - last < .14) return;
  last = now;
  const duration = { hover: .075, click: .1, open: .19, back: .24, confirm: .26, deploy: .43 }[cue];
  const rate = context.sampleRate;
  const buffer = context.createBuffer(1, Math.ceil(duration * rate), rate);
  const samples = buffer.getChannelData(0);
  const paper = cue === "open" || cue === "back";
  const drum = cue === "deploy" || cue === "confirm";
  let previous = 0;
  for (let i = 0; i < samples.length; i++) {
    const t = i / rate;
    const white = Math.random() * 2 - 1;
    const grit = white - previous;
    previous = white;
    const attack = Math.min(1, t * 850);
    const decay = Math.exp(-t * (paper ? 12 : drum ? 17 : 42));
    const metal = Math.sin(t * 2 * Math.PI * 533) * .62 + Math.sin(t * 2 * Math.PI * 887) * .29;
    const skin = Math.sin(t * 2 * Math.PI * (71 + 24 * Math.exp(-t * 34)));
    samples[i] = attack * decay * (paper ? grit * .16 : drum ? skin * .5 + grit * .08 : metal * .23 + grit * .16);
  }
  const source = context.createBufferSource();
  const gain = context.createGain();
  gain.gain.value = preferences.volume * (cue === "hover" ? .24 : .62);
  source.buffer = buffer;
  source.connect(gain).connect(context.destination);
  source.start();
}

export type MenuAudioPreferences = Preferences;

function update(next: Preferences) {
  preferences = next;
  window.dispatchEvent(new Event("echelon-menu-audio-change"));
  try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* Settings stay active in this tab. */ }
}

/** Shared interface-sound preferences (header sound toggle, Settings page, legacy menu control). */
export function useMenuAudioPreferences(): [Preferences, (next: Preferences) => void] {
  const [settings, setSettings] = useState(preferences);
  useEffect(() => {
    const refresh = () => setSettings(preferences);
    window.addEventListener("echelon-menu-audio-change", refresh);
    return () => window.removeEventListener("echelon-menu-audio-change", refresh);
  }, []);
  return [settings, update];
}

/** Plays the short interface cues on clicks and hovers anywhere in the document. */
export function useMenuAudioCues(listen = true) {
  useEffect(() => {
    if (!listen) return;
    const target = (event: Event) => event.target instanceof Element
      ? event.target.closest<HTMLElement>("a[href], button:not(:disabled), summary, select")
      : null;
    const click = (event: Event) => {
      const control = target(event);
      if (!control || control.closest(".hq-audio, [data-audio-toggle]")) return;
      const cue = control.dataset.hqCue as Cue | undefined;
      playMenu(cue ?? (control.tagName === "SUMMARY" ? "open" : "click"));
    };
    const hover = (event: PointerEvent) => {
      const control = target(event);
      if (event.pointerType !== "mouse" || !control || (event.relatedTarget instanceof Node && control.contains(event.relatedTarget))) return;
      playMenu("hover", false);
    };
    document.addEventListener("click", click, true);
    document.addEventListener("pointerover", hover);
    return () => {
      document.removeEventListener("click", click, true);
      document.removeEventListener("pointerover", hover);
    };
  }, [listen]);
}

export function MenuAudio({ listen = true }: { listen?: boolean } = {}) {
  const [settings] = useMenuAudioPreferences();
  useMenuAudioCues(listen);
  return <details className="hq-audio">
    <summary>Menu audio</summary>
    <div className="hq-audio-controls">
      <label><input type="checkbox" checked={settings.enabled} onChange={event => {
        update({ ...settings, enabled: event.target.checked });
        if (event.target.checked) playMenu("confirm");
      }} /> Interface sounds</label>
      <label>Menu volume <input type="range" min={0} max={1} step={.05} value={settings.volume}
        onChange={event => update({ ...settings, volume: Number(event.target.value) })} /></label>
    </div>
  </details>;
}
