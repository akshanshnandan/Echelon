// Ground meshes and baked canvas textures for the 3D battlefield. Original procedural painting
// (no downloaded textures); palette follows the 2D tactical map (gameplay/map.ts) warmed for 3D.
//
// The field and the landscape ring share one grass colour, one detail shader in field
// coordinates (groundMaterial.ts) and one normal rule, so the boundary has no colour, texture
// scale or lighting step: the field continues into a pasture margin and crops start further out.
import * as THREE from "three";
import type { Point } from "../../gameplay/field";
import type { Quality } from "../types";
import type { Relief } from "./heightfield";
import { groundMaterial, trackColour } from "./groundMaterial";
import { fieldDistance, meadowColour, meadowContour, rutOffset, trackOutline, trackSamples } from "./meadow";
import { mulberry } from "./noise";
import { bandAlpha, meadowZoneColour, parcelColour, planFieldDressing } from "./fieldDressing";
import { puddleOutline, type FieldCell, type Puddle } from "./placement";
import { ground, type RoadTrack, type TerrainPlan } from "./plan";

/** Baked field texture density in pixels per field unit (fine detail comes from the shader). */
const fieldDensity: Record<Quality, number> = { low: 6, medium: 9, high: 12 };
const ringDensity: Record<Quality, number> = { low: 1.4, medium: 2.2, high: 3 };
const fieldCell: Record<Quality, number> = { low: 1.6, medium: 1.1, high: .85 };
const ringCell: Record<Quality, number> = { low: 7, medium: 4.5, high: 3.2 };
const maxCanvas = 4096;

function canvas(width: number, height: number) {
  if (typeof document === "undefined") return undefined;
  const element = document.createElement("canvas");
  element.width = width; element.height = height;
  let context: CanvasRenderingContext2D | null = null;
  try { context = element.getContext("2d"); } catch { context = null; }
  return context ? { element, context } : undefined;
}

/** Pixels per unit for a canvas covering `w` x `h` units, capped at the canvas size limit. */
const densityFor = (preferred: number, w: number, h: number) => Math.min(preferred, maxCanvas / w, maxCanvas / h);

function texture(element: HTMLCanvasElement, colour = true) {
  const t = new THREE.CanvasTexture(element);
  t.flipY = false;
  t.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 8;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

const trace = (context: CanvasRenderingContext2D, points: readonly Point[]) =>
  points.forEach((p, i) => i ? context.lineTo(p.x, p.y) : context.moveTo(p.x, p.y));

/**
 * Gradient along a road's long axis whose alpha follows the track fade, so the track thins out
 * where the patch narrows at its tips instead of ending in a point. `rgb` is "r,g,b".
 */
function fadeGradient(context: CanvasRenderingContext2D, track: RoadTrack, rgb: string, alpha: number) {
  const samples = trackSamples(track);
  const { vertical } = track.band;
  const first = samples[0].centre, last = samples[samples.length - 1].centre;
  const a = vertical ? first.y : first.x, b = vertical ? last.y : last.x;
  const gradient = vertical ? context.createLinearGradient(0, a, 0, b) : context.createLinearGradient(a, 0, b, 0);
  const span = b - a || 1;
  for (const { centre, fade } of samples) {
    const t = Math.max(0, Math.min(1, ((vertical ? centre.y : centre.x) - a) / span));
    gradient.addColorStop(t, `rgba(${rgb},${(fade * alpha).toFixed(3)})`);
  }
  return gradient;
}

const clipEllipse = (context: CanvasRenderingContext2D, patch: { x: number; y: number; rx: number; ry: number }) => {
  context.beginPath();
  context.ellipse(patch.x, patch.y, patch.rx, patch.ry, 0, 0, Math.PI * 2);
  context.clip();
};

/** Rut centre lines either side of the track centre (only where the track is wide enough). */
function ruts(track: RoadTrack): Point[][] {
  const { vertical } = track.band;
  const samples = trackSamples(track);
  return [-1, 1].map(side => samples.map(({ centre, half }) => {
    const offset = side * Math.min(rutOffset, half * .55);
    return vertical ? { x: centre.x + offset, y: centre.y } : { x: centre.x, y: centre.y + offset };
  }));
}

/** Paint the in-field ground: grass variation, worn earth, faint strips, roads, marsh mud, woods floor. */
export function paintField(plan: TerrainPlan, puddles: readonly Puddle[], quality: Quality) {
  const { width, height } = plan;
  const density = densityFor(fieldDensity[quality], width, height);
  const c = canvas(Math.round(width * density), Math.round(height * density));
  if (!c) return undefined;
  const { context, element } = c;
  context.scale(density, density);
  const random = mulberry(plan.seed ^ 0xf1e1d);
  context.fillStyle = meadowColour;
  context.fillRect(0, 0, width, height);
  const edgeDistance = (x: number, y: number) => Math.min(x, y, width - x, height - y);
  const wash = (x: number, y: number, radius: number, colour: string, squash = 1) => {
    context.save();
    context.translate(x, y);
    context.scale(1, squash);
    const g = context.createRadialGradient(0, 0, 0, 0, 0, radius);
    g.addColorStop(0, colour);
    g.addColorStop(1, "rgba(0,0,0,0)");
    context.fillStyle = g;
    context.fillRect(-radius, -radius, radius * 2, radius * 2);
    context.restore();
  };
  /** A wash that never reaches the boundary, so the field edge is the plain shared grass colour. */
  const innerWash = (x: number, y: number, radius: number, colour: string, squash = 1) => {
    const room = edgeDistance(x, y) - 1;
    const r = Math.min(radius, room);
    if (r > 1.2) wash(x, y, r, colour, squash);
  };
  // Broad tone (lush, dry, dark) is mostly the shader's job; a few soft washes break it up.
  const tones = ["rgba(150,152,78,.18)", "rgba(56,74,40,.1)", "rgba(170,160,95,.16)", "rgba(92,114,54,.16)"];
  for (let i = 0; i < 50; i++) innerWash(random() * width, random() * height, 5 + random() * 15, tones[i % tones.length], .6 + random() * .8);
  // Faint old field strips in a few blocks, fading out at the strip ends.
  for (let block = 0; block < 5; block++) {
    const bw = 14 + random() * 26, bh = 10 + random() * 20;
    const bx = 6 + random() * Math.max(1, width - bw - 12), by = 6 + random() * Math.max(1, height - bh - 12);
    const vertical = random() < .5;
    const along = vertical ? bh : bw;
    for (let s = 0; s < (vertical ? bw : bh); s += 1.6 + random() * .6) {
      const light = random() < .5;
      const rgb = light ? "190,172,108" : "40,55,30";
      const alpha = light ? .07 : .06;
      const start = (random() - .5) * along * .2, length = along * (.8 + random() * .2);
      const x0 = vertical ? bx + s : bx + start, y0 = vertical ? by + start : by + s;
      const x1 = vertical ? x0 : x0 + length, y1 = vertical ? y0 + length : y0;
      const g = context.createLinearGradient(x0, y0, x1, y1);
      g.addColorStop(0, `rgba(${rgb},0)`); g.addColorStop(.25, `rgba(${rgb},${alpha})`);
      g.addColorStop(.75, `rgba(${rgb},${alpha})`); g.addColorStop(1, `rgba(${rgb},0)`);
      context.fillStyle = g;
      if (vertical) context.fillRect(x0, y0, .8, length); else context.fillRect(x0, y0, length, .8);
    }
  }
  // Field-interior dressing (M-A3, fieldDressing.ts): broad dry/lush drifts, mown or grazed
  // swathes of alternating bands and bare soil patches, so the open interior is not one flat green.
  const dressing = planFieldDressing(plan, mulberry(plan.seed ^ 0x5eed5));
  for (const m of dressing.meadows) innerWash(m.x, m.y, m.r, meadowZoneColour[m.tone], m.squash);
  for (const d of dressing.drifts) innerWash(d.x, d.y, d.r, d.dry ? "rgba(178,166,92,.17)" : "rgba(50,70,34,.15)", d.squash);
  for (const s of dressing.swathes) {
    const across = s.vertical ? s.w : s.h, along = s.vertical ? s.h : s.w;
    const count = Math.max(2, Math.floor(across / s.band));
    for (let k = 0; k < count; k++) {
      const rgb = k % 2 === 0 ? "200,192,122" : "44,62,32", alpha = bandAlpha(k, count);
      const x0 = s.vertical ? s.x + k * s.band : s.x, y0 = s.vertical ? s.y : s.y + k * s.band;
      const x1 = s.vertical ? x0 : x0 + along, y1 = s.vertical ? y0 + along : y0;
      const g = context.createLinearGradient(x0, y0, x1, y1);
      g.addColorStop(0, `rgba(${rgb},0)`); g.addColorStop(.15, `rgba(${rgb},${alpha.toFixed(3)})`);
      g.addColorStop(.85, `rgba(${rgb},${alpha.toFixed(3)})`); g.addColorStop(1, `rgba(${rgb},0)`);
      context.fillStyle = g;
      if (s.vertical) context.fillRect(x0, y0, s.band, along); else context.fillRect(x0, y0, along, s.band);
    }
  }
  // Cultivated parcels (cosmetic, see fieldDressing.ts): a soft-edged fill, row striping along the
  // parcel and a darker grassy headland, so the interior reads as farmed ground at angled range.
  const parcelRandom = mulberry(plan.seed ^ 0xc0a5e);
  for (const p of dressing.parcels) {
    const colours = parcelColour[p.crop];
    context.save();
    context.translate(p.x, p.y); context.rotate(p.angle);
    const hw = p.w / 2, hh = p.h / 2;
    context.save();
    context.filter = `blur(${(density * .35).toFixed(1)}px)`;
    context.fillStyle = colours.fill;
    context.fillRect(-hw, -hh, p.w, p.h);
    context.restore();
    context.beginPath(); context.rect(-hw, -hh, p.w, p.h); context.clip();
    context.fillStyle = colours.row;
    const across = p.vertical ? p.w : p.h;
    for (let s = p.row * .5; s < across; s += p.row) {
      if (p.vertical) context.fillRect(-hw + s, -hh, p.row * .38, p.h); else context.fillRect(-hw, -hh + s, p.w, p.row * .38);
    }
    // Uneven growth and wet hollows, so a parcel is not a flat printed block.
    for (let i = 0; i < p.w * p.h / 60; i++) {
      context.fillStyle = parcelRandom() < .5 ? "rgba(255,240,180,.07)" : "rgba(30,34,18,.08)";
      context.beginPath();
      context.ellipse((parcelRandom() - .5) * p.w, (parcelRandom() - .5) * p.h, 1 + parcelRandom() * 4, .8 + parcelRandom() * 2.5, 0, 0, Math.PI * 2);
      context.fill();
    }
    // A faint, soft headland: strong enough to show the parcel edge, too soft to read as an outline.
    context.filter = `blur(${(density * .25).toFixed(1)}px)`;
    context.strokeStyle = "rgba(64,80,40,.13)";
    context.lineWidth = .5;
    context.strokeRect(-hw + .25, -hh + .25, p.w - .5, p.h - .5);
    context.filter = "none";
    context.restore();
  }
  for (const p of dressing.soil) {
    // Warm worn earth with a softer trodden core, so patches read as soil rather than smudges.
    for (const b of p.blobs) innerWash(b.x, b.y, b.r, "rgba(146,118,76,.28)", .75);
    innerWash(p.x, p.y, p.r * .4, "rgba(112,88,56,.22)", .8);
  }
  // Worn, trampled earth in the deployment areas and patchy bare spots.
  for (const fx of [.12, .88]) for (let i = 0; i < 9; i++)
    innerWash(width * fx + (random() - .5) * width * .1, height * (.15 + random() * .7), 2.5 + random() * 5, "rgba(150,128,82,.24)", .6);
  for (let i = 0; i < 16; i++) innerWash(random() * width, random() * height, 1.5 + random() * 3, "rgba(140,118,76,.14)", .7);
  // Wildflower meadows: loose drifts of tiny white and yellow specks on open ground, which give
  // the field a fine texture from the wide view (the 3D flower clusters only show up close).
  const specks = ["rgba(236,230,205,.55)", "rgba(226,196,80,.5)", "rgba(236,230,205,.4)"];
  for (let drift = 0; drift < Math.round(width * height / 900); drift++) {
    const cx = random() * width, cy = random() * height, r = 3 + random() * 7;
    for (let i = 0; i < r * r * 5; i++) {
      const a = random() * Math.PI * 2, d = Math.sqrt(random()) * r;
      const x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d * .7;
      if (edgeDistance(x, y) < 1 || ground(plan, { x, y }) !== "open" || random() < d / r * .6) continue;
      context.fillStyle = specks[i % specks.length];
      context.fillRect(x, y, .11, .11);
    }
  }

  for (const patch of [...plan.patches].reverse()) {
    context.save();
    clipEllipse(context, patch);
    if (patch.kind === "woods") {
      // Leaf litter and loam under the canopy, fading at the edge: a shaded brown-green a little
      // darker than the meadow (about hedge lightness), never a black hole under the trees.
      context.save(); context.translate(patch.x, patch.y); context.scale(patch.rx, patch.ry);
      const g = context.createRadialGradient(0, 0, .1, 0, 0, 1);
      g.addColorStop(0, plan.orchard ? "rgba(104,112,56,.7)" : "rgba(112,100,60,.85)");
      g.addColorStop(.8, plan.orchard ? "rgba(104,112,56,.5)" : "rgba(106,104,60,.7)");
      g.addColorStop(1, "rgba(106,104,60,0)");
      context.fillStyle = g; context.fillRect(-1, -1, 2, 2); context.restore();
      for (const style of ["rgba(140,108,62,.3)", "rgba(70,74,40,.25)"]) {
        context.fillStyle = style;
        for (let i = 0; i < patch.rx * patch.ry; i++)
          context.fillRect(patch.x + (random() * 2 - 1) * patch.rx, patch.y + (random() * 2 - 1) * patch.ry, .15 + random() * .3, .12);
      }
    } else if (patch.kind === "marsh") {
      context.save(); context.translate(patch.x, patch.y); context.scale(patch.rx, patch.ry);
      const g = context.createRadialGradient(0, 0, .1, 0, 0, 1);
      g.addColorStop(0, "rgba(70,78,52,.95)");
      g.addColorStop(.75, "rgba(84,92,58,.75)");
      g.addColorStop(1, "rgba(84,92,58,0)");
      context.fillStyle = g; context.fillRect(-1, -1, 2, 2); context.restore();
      for (let i = 0; i < patch.rx * patch.ry * .25; i++) {
        const x = patch.x + (random() * 2 - 1) * patch.rx, y = patch.y + (random() * 2 - 1) * patch.ry;
        wash(x, y, .5 + random() * 1.6, random() < .6 ? "rgba(60,56,38,.45)" : "rgba(120,130,80,.35)", .6);
      }
    }
    context.restore();
  }
  // Mud rims and dark beds under marsh pools and the river channel.
  for (const puddle of puddles) {
    const outline = puddleOutline(puddle);
    context.beginPath();
    trace(context, outline);
    context.closePath();
    context.fillStyle = "rgba(48,44,30,.8)";
    context.strokeStyle = "rgba(92,80,52,.6)";
    context.lineWidth = .35;
    context.fill(); context.stroke();
  }
  if (plan.river) {
    const left: Point[] = [], right: Point[] = [];
    const { patch } = plan.river;
    for (let y = patch.y - patch.ry; y <= patch.y + patch.ry; y += .7) {
      const { centre, half } = plan.river.strip(y);
      if (half <= 0) continue;
      left.push({ x: centre - half * 1.3, y }); right.push({ x: centre + half * 1.3, y });
    }
    context.save();
    clipEllipse(context, patch);
    context.beginPath();
    trace(context, [...left, ...right.reverse()]);
    context.closePath();
    context.fillStyle = "rgba(78,68,44,.85)";
    context.fill();
    context.restore();
  }
  // Roads: the authoritative patch (area of effect) gets a faint trampled, dry-grass tone; the
  // cart track itself is narrow packed earth with darker verges. The ground shader sharpens the
  // track edge and ruts from the road mask (paintMask), so here it only needs the right colours.
  for (const track of plan.roads) {
    const { patch, band } = track;
    context.save();
    clipEllipse(context, patch);
    context.beginPath(); trace(context, band.left); trace(context, [...band.right].reverse()); context.closePath();
    context.fillStyle = "rgba(150,140,92,.16)";
    context.fill();
    // Worn, trampled grass along the verges: wider than the track, soft-edged, fading at the tips.
    const outline = trackOutline(track);
    context.save();
    context.filter = `blur(${(density * .9).toFixed(1)}px)`;
    context.beginPath(); trace(context, outline); context.closePath();
    context.lineJoin = "round";
    context.strokeStyle = fadeGradient(context, track, "156,140,88", .34);
    context.lineWidth = 3.2;
    context.stroke();
    context.restore();
    context.beginPath(); trace(context, outline); context.closePath();
    context.lineJoin = "round";
    context.strokeStyle = fadeGradient(context, track, "62,66,36", .3);
    context.lineWidth = .45;
    context.stroke();
    context.fillStyle = fadeGradient(context, track, "157,138,106", .9);
    context.fill();
    context.restore();
  }
  return texture(element);
}

/**
 * Road mask for the field ground shader, in the same UV space as the field texture.
 * R: cart track; G: wheel ruts. Painted soft so bilinear filtering gives a smooth edge that the
 * shader then sharpens per pixel. Undefined when the map has no roads (no mask, no extra cost).
 */
export function paintMask(plan: TerrainPlan, quality: Quality) {
  if (!plan.roads.length) return undefined;
  const { width, height } = plan;
  const density = densityFor(fieldDensity[quality], width, height);
  const c = canvas(Math.round(width * density), Math.round(height * density));
  if (!c) return undefined;
  const { context, element } = c;
  context.fillStyle = "#000";
  context.fillRect(0, 0, element.width, element.height);
  context.scale(density, density);
  context.filter = `blur(${Math.max(.6, density * .07).toFixed(2)}px)`;
  context.globalCompositeOperation = "lighter";
  for (const track of plan.roads) {
    context.save();
    clipEllipse(context, track.patch);
    context.beginPath(); trace(context, trackOutline(track)); context.closePath();
    context.fillStyle = fadeGradient(context, track, "255,0,0", 1);
    context.fill();
    context.lineCap = "round";
    context.lineWidth = .2;
    context.strokeStyle = fadeGradient(context, track, "0,255,0", 1);
    for (const line of ruts(track)) {
      context.beginPath(); trace(context, line.slice(2, -2)); context.stroke();
    }
    context.restore();
  }
  return texture(element, false);
}

const cropColours = ["#7d8a45", "#9a9a52", "#c2a65e", "#8a6c48", "#6f7d3e", "#b49a62"];
/**
 * Paint the landscape ring: a pasture margin continuing the field's grass beyond the boundary
 * (irregular width, see meadow.ts), then a patchwork of pasture, wheat, stubble and ploughland.
 */
export function paintRing(plan: TerrainPlan, cells: readonly FieldCell[], quality: Quality) {
  const { width, height, ext } = plan;
  const total = { w: width + ext * 2, h: height + ext * 2 };
  const density = densityFor(ringDensity[quality], total.w, total.h);
  const c = canvas(Math.round(total.w * density), Math.round(total.h * density));
  if (!c) return undefined;
  const { context, element } = c;
  context.scale(density, density);
  context.translate(ext, ext);
  const random = mulberry(plan.seed ^ 0x12a9);
  context.fillStyle = meadowColour;
  context.fillRect(-ext, -ext, total.w, total.h);
  for (const cell of cells) {
    const inset = .6;
    const x = cell.x0 + inset, y = cell.y0 + inset, w = cell.x1 - cell.x0 - inset * 2, h = cell.y1 - cell.y0 - inset * 2;
    context.fillStyle = cropColours[cell.crop];
    context.fillRect(x, y, w, h);
    context.save();
    context.beginPath(); context.rect(x, y, w, h); context.clip();
    if (cell.crop === 2 || cell.crop === 3 || cell.crop === 5) {
      context.fillStyle = cell.crop === 3 ? "rgba(60,44,30,.28)" : "rgba(240,220,150,.16)";
      for (let s = 0; s < (cell.furrow ? w : h); s += .9) {
        if (cell.furrow) context.fillRect(x + s, y, .35, h); else context.fillRect(x, y + s, w, .35);
      }
    }
    for (let i = 0; i < w * h / 40; i++) {
      context.fillStyle = random() < .5 ? "rgba(255,240,180,.06)" : "rgba(20,30,15,.08)";
      context.beginPath();
      context.ellipse(x + random() * w, y + random() * h, 1 + random() * 4, 1 + random() * 3, 0, 0, Math.PI * 2);
      context.fill();
    }
    context.restore();
  }
  // Pasture margin: the field's grass continues out to an irregular contour with a soft edge,
  // ragged by a few grass tongues reaching into the crops.
  if (cells.length) {
    const contour = meadowContour(plan);
    context.save();
    context.filter = `blur(${(density * 1.2).toFixed(1)}px)`;
    context.fillStyle = meadowColour;
    context.beginPath(); trace(context, contour); context.closePath(); context.fill();
    for (let i = 0; i < contour.length; i += 3) {
      const p = contour[i];
      context.beginPath();
      context.ellipse(p.x + (random() - .5) * 4, p.y + (random() - .5) * 4, 1.5 + random() * 3.5, 1 + random() * 2.5, random() * Math.PI, 0, Math.PI * 2);
      context.fill();
    }
    context.restore();
  }
  // Soft tone washes in the pasture, kept off the boundary so the seam stays the plain grass.
  for (let i = 0; i < 40; i++) {
    const side = Math.floor(random() * 4), t = random();
    const out = 4 + random() * 12;
    const x = side === 0 ? t * width : side === 1 ? width + out : side === 2 ? t * width : -out;
    const y = side === 0 ? -out : side === 1 ? t * height : side === 2 ? height + out : t * height;
    const radius = Math.min(3 + random() * 7, fieldDistance(plan, x, y) - 1);
    if (radius < 1.2) continue;
    const g = context.createRadialGradient(x, y, 0, x, y, radius);
    g.addColorStop(0, i % 2 ? "rgba(150,152,78,.16)" : "rgba(56,74,40,.1)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    context.fillStyle = g;
    context.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }
  // Cart tracks leading away from the battlefield edges, the same width as the in-field track.
  context.lineJoin = "round";
  context.lineCap = "round";
  for (const road of plan.roads) {
    const { patch, band } = road;
    if (band.vertical ? patch.ry < height * .4 : patch.rx < width * .4) continue;
    const ends = [band.centre[0], band.centre[band.centre.length - 1]];
    for (const end of ends) {
      const points: Point[] = [];
      let x = band.vertical ? end.x : end.x < width / 2 ? 0 : width, y = band.vertical ? (end.y < height / 2 ? 0 : height) : end.y;
      points.push({ x, y });
      const dir = band.vertical ? (end.y < height / 2 ? -1 : 1) : (end.x < width / 2 ? -1 : 1);
      let drift = 0;
      for (let s = 0; s < ext; s += 3) {
        drift = drift * .8 + (random() - .5) * .9;
        if (band.vertical) { y += dir * 3; x += s < 6 ? 0 : drift; } else { x += dir * 3; y += s < 6 ? 0 : drift; }
        points.push({ x, y });
      }
      const path = () => { context.beginPath(); trace(context, points); };
      path(); context.strokeStyle = "rgba(62,66,36,.3)"; context.lineWidth = 2.1; context.stroke();
      path(); context.strokeStyle = trackColour; context.lineWidth = 1.56; context.stroke();
      context.strokeStyle = "rgba(92,76,52,.45)"; context.lineWidth = .2;
      for (const side of [-1, 1]) {
        context.beginPath();
        trace(context, points.map(p => band.vertical ? { x: p.x + side * rutOffset, y: p.y } : { x: p.x, y: p.y + side * rutOffset }));
        context.stroke();
      }
    }
  }
  return texture(element);
}

/** Finite-difference ground normal from the authoritative height function (seam vertices). */
function seamNormal(relief: Relief, x: number, y: number, out: Float32Array, o: number) {
  const e = .5;
  const dx = (relief.ground(x + e, y) - relief.ground(x - e, y)) / (2 * e);
  const dy = (relief.ground(x, y + e) - relief.ground(x, y - e)) / (2 * e);
  const l = Math.hypot(dx, 1, dy);
  out[o] = -dx / l; out[o + 1] = 1 / l; out[o + 2] = -dy / l;
}

/**
 * Normals for a (possibly non-uniform) grid of heights: central differences on the grid, and the
 * same height function on the field boundary for both meshes, so lighting matches at the seam.
 * (computeVertexNormals would bend edge normals with the skirt and the cut-out.)
 */
function gridNormals(xs: readonly number[], ys: readonly number[], heights: Float32Array, relief: Relief,
  onSeam: (x: number, y: number) => boolean) {
  const row = xs.length;
  const normals = new Float32Array(xs.length * ys.length * 3);
  for (let j = 0; j < ys.length; j++) for (let i = 0; i < row; i++) {
    const k = j * row + i, x = xs[i], y = ys[j];
    if (onSeam(x, y)) { seamNormal(relief, x, y, normals, k * 3); continue; }
    const i0 = Math.max(0, i - 1), i1 = Math.min(row - 1, i + 1), j0 = Math.max(0, j - 1), j1 = Math.min(ys.length - 1, j + 1);
    const dx = (heights[j * row + i1] - heights[j * row + i0]) / (xs[i1] - xs[i0]);
    const dy = (heights[j1 * row + i] - heights[j0 * row + i]) / (ys[j1] - ys[j0]);
    const l = Math.hypot(dx, 1, dy);
    normals[k * 3] = -dx / l; normals[k * 3 + 1] = 1 / l; normals[k * 3 + 2] = -dy / l;
  }
  return normals;
}

/** Vertex positions along one field axis (shared with the ring's inner edge so the seam matches). */
const fieldAxis = (size: number, quality: Quality) => {
  const n = Math.ceil(size / fieldCell[quality]);
  return Array.from({ length: n + 1 }, (_, i) => i === n ? size : size * i / n);
};

/** Field heightfield mesh with a short skirt hiding seams against the ring. */
export function fieldMesh(plan: TerrainPlan, relief: Relief, map: THREE.Texture | undefined, quality: Quality, mask?: THREE.Texture) {
  const { width: W, height: H } = plan;
  const xs = fieldAxis(W, quality), ys = fieldAxis(H, quality);
  const nx = xs.length - 1, ny = ys.length - 1;
  const count = (nx + 1) * (ny + 1);
  const total = count + (nx + ny) * 2;
  const positions = new Float32Array(total * 3), uvs = new Float32Array(total * 2);
  const heights = new Float32Array(count);
  const outlineCount = (nx + ny) * 2;
  const indices = new Uint32Array(nx * ny * 6 + outlineCount * 12);
  let n = 0;
  const tri = (a: number, b: number, c: number) => { indices[n++] = a; indices[n++] = b; indices[n++] = c; };
  let v = 0;
  const vertex = (x: number, y: number, h: number) => {
    positions[v * 3] = x; positions[v * 3 + 1] = h; positions[v * 3 + 2] = y;
    uvs[v * 2] = x / W; uvs[v * 2 + 1] = y / H;
    return v++;
  };
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    const h = relief.ground(xs[i], ys[j]);
    heights[j * (nx + 1) + i] = h;
    vertex(xs[i], ys[j], h);
  }
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const a = j * (nx + 1) + i, b = a + nx + 1, c = a + 1, d = b + 1;
    tri(a, b, c); tri(c, b, d);
  }
  const normals = new Float32Array(total * 3);
  normals.set(gridNormals(xs, ys, heights, relief, (x, y) => x === 0 || y === 0 || x === W || y === H));
  // Skirt: duplicate the outline a little lower (normals copied from the top vertex).
  const outline: number[] = [];
  for (let i = 0; i < nx; i++) outline.push(i);
  for (let j = 0; j < ny; j++) outline.push(j * (nx + 1) + nx);
  for (let i = nx; i > 0; i--) outline.push(ny * (nx + 1) + i);
  for (let j = ny; j > 0; j--) outline.push(j * (nx + 1));
  const skirt = outline.map(index => {
    const s = vertex(positions[index * 3], positions[index * 3 + 2], positions[index * 3 + 1] - .8);
    normals.copyWithin(s * 3, index * 3, index * 3 + 3);
    return s;
  });
  for (let k = 0; k < outline.length; k++) {
    const a = outline[k], b = outline[(k + 1) % outline.length], c = skirt[k], d = skirt[(k + 1) % outline.length];
    tri(a, c, b); tri(b, c, d); tri(a, b, c); tri(b, d, c);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions.subarray(0, v * 3), 3));
  geometry.setAttribute("normal", new THREE.BufferAttribute(normals.subarray(0, v * 3), 3));
  geometry.setAttribute("uv", new THREE.BufferAttribute(uvs.subarray(0, v * 2), 2));
  geometry.setIndex(new THREE.BufferAttribute(indices.subarray(0, n), 1));
  geometry.computeBoundingSphere();
  const mesh = new THREE.Mesh(geometry, groundMaterial(map, mask));
  mesh.receiveShadow = true;
  mesh.name = "ground-field";
  return mesh;
}

/** The landscape ring around the field (a grid with the field rectangle cut out). */
export function ringMesh(plan: TerrainPlan, relief: Relief, map: THREE.Texture | undefined, quality: Quality) {
  const { width: W, height: H, ext } = plan;
  const cell = ringCell[quality];
  const axis = (size: number) => {
    const list: number[] = [];
    const outer = Math.ceil(ext / cell);
    // Inner vertices on a subset of the field's own vertices, so the shared edge lines up.
    const field = fieldAxis(size, quality);
    const stride = Math.max(1, Math.round(cell * 1.5 / fieldCell[quality]));
    for (let i = 0; i < outer; i++) list.push(-ext + ext * i / outer);
    for (let i = 0; i < field.length - 1; i += stride) list.push(field[i]);
    for (let i = 0; i <= outer; i++) list.push(size + ext * i / outer);
    return list;
  };
  const xs = axis(W), ys = axis(H);
  const row = xs.length;
  const positions = new Float32Array(xs.length * ys.length * 3), uvs = new Float32Array(xs.length * ys.length * 2);
  const heights = new Float32Array(xs.length * ys.length);
  ys.forEach((y, j) => xs.forEach((x, i) => {
    const k = j * row + i, h = relief.ground(x, y);
    heights[k] = h;
    positions[k * 3] = x; positions[k * 3 + 1] = h; positions[k * 3 + 2] = y;
    uvs[k * 2] = (x + ext) / (W + ext * 2); uvs[k * 2 + 1] = (y + ext) / (H + ext * 2);
  }));
  const indices: number[] = [];
  for (let j = 0; j < ys.length - 1; j++) for (let i = 0; i < xs.length - 1; i++) {
    const inside = xs[i] >= 0 && xs[i + 1] <= W && ys[j] >= 0 && ys[j + 1] <= H;
    if (inside) continue;
    const a = j * row + i, b = a + row, c = a + 1, d = b + 1;
    indices.push(a, b, c, c, b, d);
  }
  const onSeam = (x: number, y: number) => ((x === 0 || x === W) && y >= 0 && y <= H) || ((y === 0 || y === H) && x >= 0 && x <= W);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new THREE.BufferAttribute(gridNormals(xs, ys, heights, relief, onSeam), 3));
  geometry.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  const mesh = new THREE.Mesh(geometry, groundMaterial(map));
  mesh.receiveShadow = true;
  mesh.name = "ground-ring";
  return mesh;
}
