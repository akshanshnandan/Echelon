import { chromium } from "@playwright/test";
import { spawn } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const folder = resolve("node_modules/.cache/cinematic");
const origin = "http://127.0.0.1:4200";
const vite = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "--host", "127.0.0.1", "--port", "4200", "--strictPort"],
  { stdio: "ignore", windowsHide: true });
let browser;
try {
  for (let i = 0; i < 40; i++) {
    if (vite.exitCode !== null) throw new Error("The local renderer stopped");
    if (await fetch(origin).then(response => response.ok).catch(() => false)) break;
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  await page.goto(origin + "/field-command.html");
  const scenes = await page.evaluate(async text => {
    const { readRecording, sample } = await import("/src/gameplay/recording.ts");
    const { paint } = await import("/src/gameplay/map.ts");
    const { centerOf, clamp, dimensions } = await import("/src/gameplay/field.ts");
    const { cinematicTarget, FallenField, effectLimit, effectWindow } = await import("/src/gameplay/effects.ts");
    const { hasSound, makeSound } = await import("/src/gameplay/sounds.ts");
    const recording = readRecording(text);
    const { events, frames, setup } = recording;
    if (recording.version !== "field-command-v3" || setup.size !== 15) throw new Error("Expected a verified v3 grand battle");
    const cannon = events.find(event => event.type === "cannon" && event.tick > (events.find(first => first.type === "volley")?.tick ?? 0));
    const charge = events.find(event => event.type === "charge");
    const contact = cannon?.tick;
    const route = events.find(event => event.type === "route")?.tick;
    if (contact === undefined || !cannon.point || !charge?.point || route === undefined) throw new Error("The recording needs engagement and routing events");
    const scenes = [
      { name: "march", start: Math.max(5, contact - 43), seconds: 3.5, zoom: 1.25, pace: 1.8 },
      { name: "contact", start: Math.max(0, contact - 1), seconds: 5.2, zoom: 2.2, pace: 1.55, focus: cannon.point },
      { name: "charge", start: Math.max(0, charge.tick - 6), seconds: 4.0, zoom: 3.35, pace: 1.26, focus: charge.point, focusUnit: charge.unit },
      { name: "breaking", start: Math.max(contact, route - 7), seconds: 6.7, zoom: 2.4, pace: 1.65 },
      { name: "climax", start: route + 38, seconds: 5.4, zoom: 2.62, pace: 1.9 },
    ];
    const canvas = document.createElement("canvas");
    canvas.style.cssText = "display:block;width:100vw;height:100vh";
    document.body.style.margin = "0";
    document.body.replaceChildren(canvas);
    const center = centerOf(setup.size), width = dimensions(setup.size).width;
    const fallen = new FallenField();
    let camera, destination;
    window.cinematicDraw = (scene, i) => {
      const tick = Math.min(frames.length - 1, scene.start + i / 30 * scene.pace * 5);
      const frame = sample(frames, tick);
      const recent = events.filter(event => event.tick <= tick && event.tick >= tick - effectWindow).slice(-effectLimit);
      if (i % 20 === 0) {
        destination = { ...cinematicTarget(setup.size, frame, recent), zoom: scene.zoom };
        const focus = frame.units[scene.focusUnit] ?? (i < 60 ? scene.focus : undefined);
        if (focus) {
          destination.x = center.x - focus.x;
          destination.y = center.y - focus.y;
        }
        if (scene.name === "march") {
          const team = frame.units.filter(unit => unit.side === "blue" && unit.alive);
          destination.x = clamp(center.x - 16 - team.reduce((sum, unit) => sum + unit.x, 0) / team.length, -24, 24);
        }
      }
      if (i === 0) camera = { ...destination };
      for (const key of ["x", "y", "zoom"]) camera[key] += (destination[key] - camera[key]) * .045;
      paint(canvas, setup.size, camera, frame, tick, recent, { selected: [], clean: true, fallen: fallen.update(events, frames, tick) },
        setup.map ?? "crossroads");
      return canvas.toDataURL("image/jpeg", .94).split(",")[1];
    };
    window.cinematicAudio = async scene => {
      const rate = 48000;
      const context = new OfflineAudioContext(2, Math.round(rate * scene.seconds), rate);
      const master = context.createDynamicsCompressor();
      master.threshold.value = -7;
      master.ratio.value = 6;
      master.connect(context.destination);
      const tones = new Map();
      function cue(type, when, variation, x, gain) {
        const key = type + ":" + variation % 4;
        if (!tones.has(key)) tones.set(key, makeSound(context, type, variation % 4));
        const sound = context.createBufferSource();
        sound.buffer = tones.get(key);
        const panner = context.createStereoPanner(), level = context.createGain();
        panner.pan.value = clamp((x / width - .5) * 2.5, -.85, .85);
        level.gain.value = gain;
        sound.connect(panner).connect(level).connect(master);
        sound.start(when);
      }
      for (const event of events) {
        const when = (event.tick - scene.start) / (scene.pace * 5);
        if (when < 0 || when >= scene.seconds || !hasSound(event.type) || !event.point) continue;
        cue(event.type, when, event.id, event.point.x, event.type === "cannon" ? .92 : .63);
      }
      if (scene.name === "march") for (let t = 0; t < scene.seconds; t += .48) {
        const frame = frames[Math.floor(scene.start + t * scene.pace * 5)];
        const moving = frame.units.find(unit => unit.side === "blue" && frame.tick - unit.lastMove < 2);
        if (moving) cue("march", t, Math.floor(t * 10), moving.x, .72);
      }
      const rendered = await context.startRendering();
      const bytes = new Uint8Array(44 + rendered.length * 4), wav = new DataView(bytes.buffer);
      const literal = (offset, value) => [...value].forEach((character, i) => wav.setUint8(offset + i, character.charCodeAt(0)));
      literal(0, "RIFF"); wav.setUint32(4, bytes.length - 8, true); literal(8, "WAVEfmt ");
      wav.setUint32(16, 16, true); wav.setUint16(20, 1, true); wav.setUint16(22, 2, true);
      wav.setUint32(24, rate, true); wav.setUint32(28, rate * 4, true); wav.setUint16(32, 4, true);
      wav.setUint16(34, 16, true); literal(36, "data"); wav.setUint32(40, bytes.length - 44, true);
      const channels = [rendered.getChannelData(0), rendered.getChannelData(1)];
      for (let i = 0; i < rendered.length; i++) {
        wav.setInt16(44 + i * 4, clamp(channels[0][i], -1, 1) * 32767, true);
        wav.setInt16(46 + i * 4, clamp(channels[1][i], -1, 1) * 32767, true);
      }
      let base = "";
      for (let i = 0; i < bytes.length; i += 4096) base += String.fromCharCode(...bytes.subarray(i, i + 4096));
      return btoa(base);
    };
    return scenes;
  }, await readFile(resolve(folder, "recording.json"), "utf8"));
  for (const scene of scenes.filter(scene => !process.env.CINEMATIC_SCENE || scene.name === process.env.CINEMATIC_SCENE)) {
    const count = Math.round(scene.seconds * 30);
    for (let start = 0; start < count; start += 8) {
      const pictures = await page.evaluate(({ scene, start, count }) => Array.from({ length: Math.min(8, count - start) },
        (_, offset) => window.cinematicDraw(scene, start + offset)), { scene, start, count });
      await Promise.all(pictures.map((picture, offset) => writeFile(resolve(folder,
        `${scene.name}-${String(start + offset).padStart(4, "0")}.jpg`), Buffer.from(picture, "base64"))));
    }
    const audio = await page.evaluate(scene => window.cinematicAudio(scene), scene);
    await writeFile(resolve(folder, `${scene.name}.wav`), Buffer.from(audio, "base64"));
    console.log(scene.name, count, "rendered frames");
  }
} finally {
  await browser?.close();
  vite.kill();
}
