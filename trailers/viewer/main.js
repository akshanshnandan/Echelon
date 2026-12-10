// Trailer viewer entry: loads a film module, exposes deterministic frame rendering to the offline renderer.
// The viewer reads recorded snapshots / scripted concept data only; it never runs combat.
const q = new URLSearchParams(location.search);
const film = q.get("film") ?? "one", W = Number(q.get("w") ?? 1920), H = Number(q.get("h") ?? 1080);
const gl = document.getElementById("gl"), out = document.getElementById("out");
gl.width = W; gl.height = H; gl.style.width = W + "px"; gl.style.height = H + "px"; out.width = W; out.height = H;
const ctx = out.getContext("2d");
const log = (...a) => console.log("[film]", ...a);
window.filmLog = log;
async function data(name) { const r = await fetch(`/media/data/${name}`); if (!r.ok) throw new Error(`missing data ${name}`); return r.json(); }
try {
  await Promise.all([document.fonts.load('600 64px "Cinzel"'), document.fonts.load('800 64px "Cinzel"'), document.fonts.load('400 64px "Cinzel"'),
    document.fonts.load('600 24px "Source Sans 3"'), document.fonts.load('400 24px "Source Sans 3"')]);
  const mod = await import(`../films/${film}.js`);
  const f = await mod.createFilm({ canvas: gl, width: W, height: H, data, log });
  const glc = f.renderer.getContext(); const dbg = glc.getExtension("WEBGL_debug_renderer_info");
  window.gpuInfo = dbg ? glc.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : glc.getParameter(glc.RENDERER);
  window.filmDuration = f.duration;
  window.filmTimeline = () => f.timeline?.() ?? null;
  let frame = 0;
  window.renderFrame = async (t, png) => {
    f.render(t, frame++);
    ctx.clearRect(0, 0, W, H); ctx.drawImage(gl, 0, 0);
    f.overlay?.(ctx, t, W, H);
    const url = png ? out.toDataURL("image/png") : out.toDataURL("image/jpeg", .95);
    return url.slice(url.indexOf(",") + 1);
  };
  window.filmReady = true; log("ready", film, f.duration);
} catch (e) { window.filmError = String(e && e.stack || e); console.error(e); }
