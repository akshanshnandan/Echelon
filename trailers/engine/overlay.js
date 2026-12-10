// 2D typography layer for trailers (drawn over the rendered 3D frame). Cinzel (OFL) for titles, Source Sans 3 (OFL)
// for captions. Cards fade in with a slight blur, letter-spacing settle and rise; everything is a pure function of time.
import { clamp, smooth } from "./world.js";

export const fonts = { title: "Cinzel", body: "Source Sans 3" };

function lineWidth(ctx, text, spacing) { ctx.letterSpacing = spacing + "px"; return ctx.measureText(text).width; }

// card = { t0, t1, lines: [{ text, size, weight, color, font, spacing, gap }], x: .5, y: .5, align, fadeIn, fadeOut, band, rule, drift }
export function drawCard(ctx, W, H, t, card) {
  const fi = card.fadeIn ?? .45, fo = card.fadeOut ?? .4;
  if (t < card.t0 || t > card.t1) return;
  const a = smooth(card.t0, card.t0 + fi, t) * (1 - smooth(card.t1 - fo, card.t1, t));
  if (a <= .001) return;
  const settle = 1 - smooth(card.t0, card.t0 + fi * 2.2, t);
  const drift = (card.drift ?? 10) * settle;
  const blur = (1 - smooth(card.t0, card.t0 + fi, t)) * 8 + smooth(card.t1 - fo, card.t1, t) * 6;
  const sc = H / 1080;
  const total = card.lines.reduce((s, l) => s + l.size * sc * (l.lead ?? 1.18) + (l.gap ?? 0) * sc, 0);
  const cx = (card.x ?? .5) * W; let y = (card.y ?? .5) * H - total / 2 + drift * sc;
  ctx.save();
  if (card.band) { // soft dark band for legibility over bright footage
    const bh = total + 140 * sc, by = (card.y ?? .5) * H; const g = ctx.createLinearGradient(0, by - bh / 2, 0, by + bh / 2);
    g.addColorStop(0, "rgba(8,6,4,0)"); g.addColorStop(.5, `rgba(8,6,4,${.42 * a * card.band})`); g.addColorStop(1, "rgba(8,6,4,0)");
    ctx.fillStyle = g; ctx.fillRect(0, by - bh / 2, W, bh);
  }
  ctx.filter = blur > .2 ? `blur(${blur.toFixed(1)}px)` : "none";
  ctx.textBaseline = "alphabetic";
  for (const l of card.lines) {
    const size = l.size * sc; const sp = (l.spacing ?? .12) * size * (1 + settle * .35);
    ctx.font = `${l.weight ?? 600} ${size}px "${l.font ?? fonts.title}"`;
    const w = lineWidth(ctx, l.text, sp);
    const align = card.align ?? "center"; const x = align === "center" ? cx - w / 2 + sp / 2 : align === "left" ? cx : cx - w;
    y += size * (l.lead ?? 1.18) * .82;
    ctx.globalAlpha = a * (l.alpha ?? 1);
    ctx.shadowColor = "rgba(0,0,0,.65)"; ctx.shadowBlur = 18 * sc; ctx.shadowOffsetY = 2 * sc;
    ctx.fillStyle = l.color ?? "#f4ead2"; ctx.textAlign = "left"; ctx.fillText(l.text, x, y);
    if (l.glow) { ctx.shadowColor = l.glow; ctx.shadowBlur = 28 * sc; ctx.shadowOffsetY = 0; ctx.globalAlpha = a * .5; ctx.fillText(l.text, x, y); }
    y += size * (l.lead ?? 1.18) * .18 + (l.gap ?? 0) * sc;
  }
  if (card.rule) { // thin gold rules either side of the block
    ctx.filter = "none"; ctx.shadowBlur = 0; ctx.globalAlpha = a * .85; const rw = (card.rule === true ? 260 : card.rule) * sc * smooth(card.t0, card.t0 + fi * 2, t);
    const ry = (card.y ?? .5) * H + total / 2 + 26 * sc + drift * sc; const g = ctx.createLinearGradient(cx - rw, 0, cx + rw, 0);
    g.addColorStop(0, "rgba(214,178,98,0)"); g.addColorStop(.5, "rgba(214,178,98,.95)"); g.addColorStop(1, "rgba(214,178,98,0)");
    ctx.fillStyle = g; ctx.fillRect(cx - rw, ry, rw * 2, 2 * sc);
  }
  ctx.restore();
}

// small persistent caption (provenance / concept label)
export function drawTag(ctx, W, H, t, tag) {
  if (t < tag.t0 || t > tag.t1) return;
  const a = smooth(tag.t0, tag.t0 + .35, t) * (1 - smooth(tag.t1 - .35, tag.t1, t)); const sc = H / 1080;
  ctx.save(); ctx.globalAlpha = a * (tag.alpha ?? .9);
  ctx.font = `${tag.weight ?? 600} ${(tag.size ?? 22) * sc}px "${tag.font ?? fonts.body}"`; ctx.letterSpacing = ((tag.spacing ?? .14) * (tag.size ?? 22) * sc) + "px";
  ctx.shadowColor = "rgba(0,0,0,.8)"; ctx.shadowBlur = 8 * sc; ctx.fillStyle = tag.color ?? "#efe4c8";
  const pad = 44 * sc; const w = ctx.measureText(tag.text).width;
  const x = tag.align === "right" ? W - pad - w : pad, y = tag.top ? pad + (tag.size ?? 22) * sc : H - pad;
  if (tag.box) { ctx.shadowBlur = 0; ctx.fillStyle = "rgba(10,8,6,.5)"; ctx.fillRect(x - 14 * sc, y - (tag.size ?? 22) * sc - 9 * sc, w + 28 * sc, (tag.size ?? 22) * sc + 20 * sc);
    ctx.strokeStyle = "rgba(214,178,98,.8)"; ctx.lineWidth = 1.5 * sc; ctx.strokeRect(x - 14 * sc, y - (tag.size ?? 22) * sc - 9 * sc, w + 28 * sc, (tag.size ?? 22) * sc + 20 * sc); ctx.fillStyle = tag.color ?? "#efe4c8"; }
  ctx.fillText(tag.text, x, y); ctx.restore();
}

// full-frame fades / flashes
export function drawFade(ctx, W, H, alpha, color = "#000") { if (alpha <= 0) return; ctx.save(); ctx.globalAlpha = clamp(alpha, 0, 1); ctx.fillStyle = color; ctx.fillRect(0, 0, W, H); ctx.restore(); }
