// Ground meshes and baked canvas textures for the 3D battlefield. Original procedural painting
// (no downloaded textures); palette follows the 2D tactical map (gameplay/map.ts) warmed for 3D.
import * as THREE from "three";
import type { Point } from "../../gameplay/field";
import type { Quality } from "../types";
import type { Relief } from "./heightfield";
import { mulberry } from "./noise";
import { puddleOutline, type FieldCell, type Puddle } from "./placement";
import type { TerrainPlan } from "./plan";

const fieldDensity: Record<Quality, number> = { low: 5, medium: 7, high: 9 };
const fieldCell: Record<Quality, number> = { low: 1.6, medium: 1.1, high: .85 };
const ringCell: Record<Quality, number> = { low: 7, medium: 4.5, high: 3.2 };

function canvas(width: number, height: number) {
  if (typeof document === "undefined") return undefined;
  const element = document.createElement("canvas");
  element.width = width; element.height = height;
  let context: CanvasRenderingContext2D | null = null;
  try { context = element.getContext("2d"); } catch { context = null; }
  return context ? { element, context } : undefined;
}

/** Small seamless grain tile multiplied over the ground so it stays crisp close to the camera. */
function detail() {
  const c = canvas(128, 128);
  if (!c) return undefined;
  const { context, element } = c;
  const random = mulberry(77);
  context.fillStyle = "#808080";
  context.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 2600; i++) {
    const x = random() * 128, y = random() * 128, v = Math.floor(90 + random() * 80);
    context.fillStyle = `rgba(${v},${v},${v},.35)`;
    const w = .6 + random() * 2.2, h = .5 + random() * .8;
    for (const dx of [-128, 0, 128]) for (const dy of [-128, 0, 128]) context.fillRect(x + dx, y + dy, w, h);
  }
  const texture = new THREE.CanvasTexture(element);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.NoColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function groundMaterial(map: THREE.Texture | undefined, repeat: THREE.Vector2, fallback: string) {
  const material = new THREE.MeshStandardMaterial({ map: map ?? null, color: map ? "#ffffff" : fallback, roughness: .97, metalness: 0 });
  const grain = detail();
  if (map && grain) {
    material.onBeforeCompile = shader => {
      shader.uniforms.detailMap = { value: grain };
      shader.uniforms.detailRepeat = { value: repeat };
      shader.fragmentShader = "uniform sampler2D detailMap;\nuniform vec2 detailRepeat;\n" + shader.fragmentShader.replace("#include <map_fragment>",
        "#include <map_fragment>\n  diffuseColor.rgb *= .8 + .4 * texture2D(detailMap, vMapUv * detailRepeat).r;");
    };
    material.customProgramCacheKey = () => "echelon-ground-detail";
    material.userData.detail = grain;
  }
  return material;
}

function texture(element: HTMLCanvasElement) {
  const t = new THREE.CanvasTexture(element);
  t.flipY = false;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

/** Paint the in-field ground: grass variation, worn earth, faint strips, roads, marsh mud, woods floor. */
export function paintField(plan: TerrainPlan, puddles: readonly Puddle[], quality: Quality) {
  const { width, height } = plan;
  const density = fieldDensity[quality];
  const c = canvas(Math.round(width * density), Math.round(height * density));
  if (!c) return undefined;
  const { context, element } = c;
  context.scale(density, density);
  const random = mulberry(plan.seed ^ 0xf1e1d);
  context.fillStyle = "#6d7843";
  context.fillRect(0, 0, width, height);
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
  // Broad meadow variation: lush, dry and dark greens.
  const tones = ["rgba(140,150,70,.35)", "rgba(52,70,38,.24)", "rgba(170,160,95,.3)", "rgba(88,110,52,.35)"];
  for (let i = 0; i < 150; i++) wash(random() * width, random() * height, 5 + random() * 18, tones[i % tones.length], .6 + random() * .8);
  // Faint old field strips in a few blocks.
  for (let block = 0; block < 5; block++) {
    const bx = random() * width * .8, by = random() * height * .8, bw = 14 + random() * 26, bh = 10 + random() * 20;
    const vertical = random() < .5;
    context.save();
    context.beginPath(); context.rect(bx, by, bw, bh); context.clip();
    for (let s = 0; s < (vertical ? bw : bh); s += 1.6 + random() * .6) {
      context.fillStyle = random() < .5 ? "rgba(185,170,105,.09)" : "rgba(40,55,30,.08)";
      if (vertical) context.fillRect(bx + s, by, .8, bh); else context.fillRect(bx, by + s, bw, .8);
    }
    context.restore();
  }
  // Worn, trampled earth in the deployment areas and patchy bare spots.
  for (const fx of [.12, .88]) for (let i = 0; i < 9; i++)
    wash(width * fx + (random() - .5) * width * .1, height * (.15 + random() * .7), 2.5 + random() * 5, "rgba(150,128,82,.28)", .6);
  for (let i = 0; i < 16; i++) wash(random() * width, random() * height, 1.5 + random() * 3, "rgba(140,118,76,.16)", .7);
  // Grass strokes (one fill style per pass: style changes dominate canvas cost).
  for (const style of ["rgba(214,206,140,.12)", "rgba(30,44,22,.16)"]) {
    context.fillStyle = style;
    for (let i = 0; i < width * height * .4; i++) context.fillRect(random() * width, random() * height, .06 + random() * .35, .07);
  }
  // Worn margin along the boundary.
  context.strokeStyle = "rgba(120,100,62,.35)";
  context.lineWidth = .7;
  context.strokeRect(.35, .35, width - .7, height - .7);

  for (const patch of [...plan.patches].reverse()) {
    context.save();
    context.beginPath();
    context.ellipse(patch.x, patch.y, patch.rx, patch.ry, 0, 0, Math.PI * 2);
    context.clip();
    if (patch.kind === "woods") {
      // Leaf litter and shade under the canopy, fading at the edge.
      context.save(); context.translate(patch.x, patch.y); context.scale(patch.rx, patch.ry);
      const g = context.createRadialGradient(0, 0, .1, 0, 0, 1);
      g.addColorStop(0, plan.orchard ? "rgba(96,104,52,.75)" : "rgba(60,62,34,.92)");
      g.addColorStop(.8, plan.orchard ? "rgba(96,104,52,.5)" : "rgba(64,68,38,.75)");
      g.addColorStop(1, "rgba(64,68,38,0)");
      context.fillStyle = g; context.fillRect(-1, -1, 2, 2); context.restore();
      for (const style of ["rgba(120,90,50,.25)", "rgba(30,40,22,.3)"]) {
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
    } else {
      context.save(); context.translate(patch.x, patch.y); context.scale(patch.rx, patch.ry);
      const g = context.createRadialGradient(0, 0, .2, 0, 0, 1);
      g.addColorStop(0, "rgba(164,147,112,.25)"); g.addColorStop(1, "rgba(164,147,112,0)");
      context.fillStyle = g; context.fillRect(-1, -1, 2, 2); context.restore();
    }
    context.restore();
  }
  // Mud rims and dark beds under marsh pools and the river channel.
  for (const puddle of puddles) {
    const outline = puddleOutline(puddle);
    context.beginPath();
    outline.forEach((p, i) => i ? context.lineTo(p.x, p.y) : context.moveTo(p.x, p.y));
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
    context.beginPath();
    context.ellipse(patch.x, patch.y, patch.rx, patch.ry, 0, 0, Math.PI * 2);
    context.clip();
    context.beginPath();
    [...left, ...right.reverse()].forEach((p, i) => i ? context.lineTo(p.x, p.y) : context.moveTo(p.x, p.y));
    context.closePath();
    context.fillStyle = "rgba(78,68,44,.85)";
    context.fill();
    context.restore();
  }
  // Roads on top: packed earth band, verges, ruts (the same track as the 2D map).
  for (const { patch, band } of plan.roads) {
    const { left, right, centre, vertical } = band;
    const breadth = vertical ? patch.rx : patch.ry;
    const trace = (points: Point[]) => points.forEach((p, i) => i ? context.lineTo(p.x, p.y) : context.moveTo(p.x, p.y));
    context.save();
    context.beginPath();
    context.ellipse(patch.x, patch.y, patch.rx, patch.ry, 0, 0, Math.PI * 2);
    context.clip();
    context.beginPath(); trace(left); trace([...right].reverse()); context.closePath();
    // Soft verge: two wide translucent strokes (canvas shadowBlur is far too slow on big paths).
    context.lineJoin = "round";
    context.strokeStyle = "rgba(58,53,37,.16)";
    context.lineWidth = .5;
    context.stroke();
    context.lineWidth = .25;
    context.stroke();
    context.fillStyle = "#a99470";
    context.fill();
    for (let i = 0; i < 220; i++) {
      const point = centre[Math.floor(random() * centre.length)];
      const across = (random() * 2 - 1) * breadth * .36;
      context.fillStyle = i % 3 ? "rgba(214,192,146,.3)" : "rgba(100,86,60,.3)";
      const long = .3 + random() * .9;
      context.fillRect(point.x + (vertical ? across : 0), point.y + (vertical ? 0 : across), vertical ? .08 : long, vertical ? long : .08);
    }
    context.lineCap = "round";
    context.lineWidth = Math.max(.1, breadth * .06);
    context.strokeStyle = "rgba(110,92,64,.6)";
    for (const side of [-1, 1]) {
      context.beginPath();
      trace(centre.slice(4, -4).map(p => vertical ? { x: p.x + side * breadth * .17, y: p.y } : { x: p.x, y: p.y + side * breadth * .17 }));
      context.stroke();
    }
    context.restore();
  }
  return texture(element);
}

const cropColours = ["#7d8a45", "#9a9a52", "#c2a65e", "#8a6c48", "#6f7d3e", "#b49a62"];
/** Paint the landscape ring: patchwork of pasture, wheat, stubble and ploughland. */
export function paintRing(plan: TerrainPlan, cells: readonly FieldCell[], quality: Quality) {
  const { width, height, ext } = plan;
  const total = { w: width + ext * 2, h: height + ext * 2 };
  const density = quality === "high" ? 3 : quality === "medium" ? 2.2 : 1.4;
  const c = canvas(Math.round(total.w * density), Math.round(total.h * density));
  if (!c) return undefined;
  const { context, element } = c;
  context.scale(density, density);
  context.translate(ext, ext);
  const random = mulberry(plan.seed ^ 0x12a9);
  context.fillStyle = "#66703f";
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
  // Tracks leading away from the battlefield edges.
  context.strokeStyle = "rgba(160,140,100,.85)";
  context.lineWidth = 1.6;
  for (const road of plan.roads) {
    const { patch, band } = road;
    if (band.vertical ? patch.ry < height * .4 : patch.rx < width * .4) continue;
    const ends = [band.centre[0], band.centre[band.centre.length - 1]];
    for (const end of ends) {
      context.beginPath();
      let x = band.vertical ? end.x : end.x < width / 2 ? 0 : width, y = band.vertical ? (end.y < height / 2 ? 0 : height) : end.y;
      context.moveTo(x, y);
      const dir = band.vertical ? (end.y < height / 2 ? -1 : 1) : (end.x < width / 2 ? -1 : 1);
      for (let s = 0; s < ext; s += 6) {
        if (band.vertical) { y += dir * 6; x += (random() - .5) * 3; } else { x += dir * 6; y += (random() - .5) * 3; }
        context.lineTo(x, y);
      }
      context.stroke();
    }
  }
  return texture(element);
}

/** Field heightfield mesh with a short skirt hiding seams against the ring. */
export function fieldMesh(plan: TerrainPlan, relief: Relief, map: THREE.Texture | undefined, quality: Quality) {
  const { width: W, height: H } = plan;
  const nx = Math.ceil(W / fieldCell[quality]), ny = Math.ceil(H / fieldCell[quality]);
  const count = (nx + 1) * (ny + 1);
  const positions = new Float32Array((count + (nx + ny) * 4 + 4) * 3), uvs = new Float32Array((count + (nx + ny) * 4 + 4) * 2);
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
    const x = W * i / nx, y = H * j / ny;
    vertex(x, y, relief.ground(x, y));
  }
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const a = j * (nx + 1) + i, b = a + nx + 1, c = a + 1, d = b + 1;
    tri(a, b, c); tri(c, b, d);
  }
  // Skirt: duplicate the outline a little lower.
  const outline: number[] = [];
  for (let i = 0; i < nx; i++) outline.push(i);
  for (let j = 0; j < ny; j++) outline.push(j * (nx + 1) + nx);
  for (let i = nx; i > 0; i--) outline.push(ny * (nx + 1) + i);
  for (let j = ny; j > 0; j--) outline.push(j * (nx + 1));
  const skirt = outline.map(index => vertex(positions[index * 3], positions[index * 3 + 2], positions[index * 3 + 1] - .8));
  for (let k = 0; k < outline.length; k++) {
    const a = outline[k], b = outline[(k + 1) % outline.length], c = skirt[k], d = skirt[(k + 1) % outline.length];
    tri(a, c, b); tri(b, c, d); tri(a, b, c); tri(b, d, c);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions.subarray(0, v * 3), 3));
  geometry.setAttribute("uv", new THREE.BufferAttribute(uvs.subarray(0, v * 2), 2));
  geometry.setIndex(new THREE.BufferAttribute(indices.subarray(0, n), 1));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  const mesh = new THREE.Mesh(geometry, groundMaterial(map, new THREE.Vector2(W / 2.5, H / 2.5), "#66703f"));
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
    const outer = Math.ceil(ext / cell), inner = Math.ceil(size / (cell * 1.5));
    for (let i = 0; i < outer; i++) list.push(-ext + ext * i / outer);
    for (let i = 0; i < inner; i++) list.push(size * i / inner);
    for (let i = 0; i <= outer; i++) list.push(size + ext * i / outer);
    return list;
  };
  const xs = axis(W), ys = axis(H);
  const positions: number[] = [], uvs: number[] = [], indices: number[] = [];
  for (const y of ys) for (const x of xs) {
    positions.push(x, relief.ground(x, y), y);
    uvs.push((x + ext) / (W + ext * 2), (y + ext) / (H + ext * 2));
  }
  const row = xs.length;
  for (let j = 0; j < ys.length - 1; j++) for (let i = 0; i < xs.length - 1; i++) {
    const inside = xs[i] >= 0 && xs[i + 1] <= W && ys[j] >= 0 && ys[j + 1] <= H;
    if (inside) continue;
    const a = j * row + i, b = a + row, c = a + 1, d = b + 1;
    indices.push(a, b, c, c, b, d);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  const mesh = new THREE.Mesh(geometry, groundMaterial(map, new THREE.Vector2((W + ext * 2) / 3, (H + ext * 2) / 3), "#66703f"));
  mesh.receiveShadow = true;
  mesh.name = "ground-ring";
  return mesh;
}
