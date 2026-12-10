"""Build the Imperial homepage scenery assets.

1. ``drape.webp`` -- a heavy crimson velvet curtain for the left edge of the
   homepage, rendered procedurally (original to Echelon, no source images):
   a fold height-field lit like velvet (diffuse + grazing sheen + fold
   occlusion), a woven damask motif warped by the folds, a festoon swag at the
   top, a gold galloon and bullion fringe along the leading edge, a twisted
   gold tie-back cord and three shaded tassels.  RGBA, drawn for a display box
   of 320x1080 CSS px at 1.5x.

2. ``owner-table.webp`` -- the lit command table (inkwell, spyglass, map and
   wax seal) cut out of the owner hero ``hero/owner-1920.webp`` with a
   hand-placed matte.  It is drawn above the curtain and the legibility veil at
   exactly the painting's scale and offset, so the props stay lit and sit in
   front of the curtain.  The pixels are the painting's own, so it cannot
   ghost against the backdrop.

Run:  python web/scripts/build-scenery.py
Output is deterministic (fixed RNG seed).
"""

from __future__ import annotations

from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "public" / "imperial" / "scenery"
HERO = ROOT / "public" / "imperial" / "hero" / "owner-1920.webp"

S = 1.5  # supersampling of the CSS display box
DW, DH = 320, 1080
W, H = int(DW * S), int(DH * S)
SEED = 1809


def smoothstep(e0: float, e1: float, x):
    t = np.clip((x - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def smooth_noise_1d(n: int, sigma: float, rng: np.random.Generator) -> np.ndarray:
    raw = rng.standard_normal(n + int(8 * sigma))
    k = np.exp(-0.5 * (np.arange(-int(4 * sigma), int(4 * sigma) + 1) / sigma) ** 2)
    out = np.convolve(raw, k / k.sum(), mode="valid")[:n]
    return out / max(float(out.std()), 1e-6)


GOLD_STOPS = np.array([0.0, 0.42, 0.72, 1.0], dtype=np.float32)
GOLD_COLS = np.array(
    [[0.13, 0.075, 0.025], [0.50, 0.34, 0.13], [0.79, 0.61, 0.29], [0.99, 0.89, 0.62]], dtype=np.float32
)


def gold(b: np.ndarray) -> np.ndarray:
    b = np.clip(b, 0.0, 1.0)
    return np.stack([np.interp(b, GOLD_STOPS, GOLD_COLS[:, c]) for c in range(3)], axis=-1)


def over(dst_rgb, dst_a, src_rgb, src_a):
    """Straight-alpha 'over' compositing in place."""
    out_a = src_a + dst_a * (1.0 - src_a)
    safe = np.maximum(out_a, 1e-6)[..., None]
    dst_rgb[...] = (src_rgb * src_a[..., None] + dst_rgb * (dst_a * (1.0 - src_a))[..., None]) / safe
    dst_a[...] = out_a


def build_drape() -> Image.Image:
    rng = np.random.default_rng(SEED)
    Y, X = np.mgrid[0:H, 0:W].astype(np.float32) / S  # display px
    yd = np.arange(H, dtype=np.float32) / S

    # --- silhouette: festoon swag on top, gathered at the tie-back, flaring to the floor
    tie_y = 650.0
    body = np.where(yd < tie_y, 194.0 - 34.0 * smoothstep(250, tie_y, yd), 156.0 + 34.0 * smoothstep(tie_y, DH, yd))
    swag = 194.0 + 100.0 * (1.0 - smoothstep(10.0, 290.0, yd)) ** 1.6
    R1 = np.maximum(body, swag) + 2.2 * smooth_noise_1d(H, 30 * S, rng)
    dR = np.gradient(R1, yd)
    slope = np.sqrt(1.0 + dR**2)
    R = R1[:, None]
    e = (X - R) / slope[:, None]  # signed perpendicular distance to the leading edge
    arc = np.cumsum(slope) / S  # arc length along the edge, display px

    # --- fold height-field
    u = np.clip(X / R, 0.0, 1.2)
    pinch = 1.0 + 0.7 * np.exp(-(((Y - tie_y) / 70.0) ** 2))
    h_main = np.zeros_like(X)
    norm = 0.0
    for n, a in ((1.9, 1.0), (3.5, 0.62), (6.1, 0.3), (10.4, 0.09)):
        phase = 1.6 * smooth_noise_1d(H, 90 * S, rng)[:, None]
        h_main += a * np.sin(2 * np.pi * n * u + phase + 0.003 * n * Y)
        norm += a
    h_main = h_main / norm * pinch
    # Swag: concentric festoon arcs hanging from a point above-left.
    rho = np.hypot(X - 30.0, Y + 150.0)
    theta = np.arctan2(Y + 150.0, X - 30.0)
    h_swag = (np.sin(2 * np.pi * rho / 52.0 + 3.0 * theta) + 0.5 * np.sin(2 * np.pi * rho / 27.0 + 1.3)
              + 0.25 * np.sin(2 * np.pi * rho / 15.0)) / 1.75
    w_swag = (1.0 - smoothstep(170.0, 300.0, Y)) * smoothstep(95.0, 205.0, X)
    h = (1.0 - w_swag) * h_main + w_swag * h_swag

    amp = 9.0
    hy, hx = np.gradient(h * amp, 1.0 / S)
    nrm = np.sqrt(hx**2 + hy**2 + 1.0)
    nx, ny, nz = -hx / nrm, -hy / nrm, 1.0 / nrm
    L = np.array([0.55, -0.45, 0.70], dtype=np.float32)
    L /= np.linalg.norm(L)
    ndl = nx * L[0] + ny * L[1] + nz * L[2]
    diff = np.clip(ndl, 0.0, 1.0)
    sheen = np.clip((1.0 - nz) * 5.0, 0.0, 1.0) ** 1.3 * (0.35 + 0.65 * np.clip(ndl * 1.6, 0.0, 1.0))
    ao = 0.55 + 0.45 * smoothstep(-1.2, 1.1, h)

    # Global light: sunset from the right, deep shade at the screen edge, top and floor.
    glow = (0.38 + 0.62 * smoothstep(0.0, 1.0, u)) * (0.62 + 0.38 * smoothstep(0, 320, Y)) * (1.0 - 0.4 * smoothstep(760, DH, Y))
    shade = np.clip(diff * ao * glow * 1.08, 0.0, 1.0)

    deep = np.array([0.055, 0.008, 0.008], dtype=np.float32)
    base = np.array([0.31, 0.046, 0.038], dtype=np.float32)
    lit = np.array([0.62, 0.135, 0.088], dtype=np.float32)
    sheen_c = np.array([0.88, 0.33, 0.21], dtype=np.float32)
    t1 = smoothstep(0.0, 0.55, shade)[..., None]
    t2 = smoothstep(0.55, 1.0, shade)[..., None]
    rgb = deep + (base - deep) * t1
    rgb = rgb + (lit - rgb) * t2
    rgb += (0.22 * sheen * glow)[..., None] * sheen_c

    # Damask: woven medallion lattice, warped by the folds, read only as a change in sheen.
    Xw, Yw = X + 5.0 * h, Y
    cw, ch = 44.0, 68.0
    a1 = (Xw / cw) % 1.0 - 0.5
    b1 = (Yw / ch) % 1.0 - 0.5
    ring = np.abs(np.hypot(a1 / 0.34, b1 / 0.40) - 1.0)
    th = np.arctan2(b1, a1)
    petal = np.hypot(a1, b1) < 0.15 * (1.0 + 0.55 * np.cos(4 * th))
    a2 = ((Xw + cw / 2) / cw) % 1.0 - 0.5
    b2 = ((Yw + ch / 2) / ch) % 1.0 - 0.5
    lozenge = (np.abs(a2) / 0.13 + np.abs(b2) / 0.2) < 1.0
    motif = np.maximum.reduce([smoothstep(0.16, 0.04, ring), petal.astype(np.float32) * 0.9, lozenge.astype(np.float32) * 0.7])
    rgb = rgb * (1.0 - 0.16 * motif)[..., None] + (0.09 * motif * diff * glow)[..., None] * np.array([0.9, 0.55, 0.22])

    # Warm rim where the leading edge catches the low sun.
    rim = np.exp(-np.clip(-e, 0.0, None) / 10.0) * (e < 0) * 0.22 * (0.5 + 0.5 * smoothstep(200, 700, Y))
    rgb += rim[..., None] * np.array([1.0, 0.5, 0.25])

    alpha = smoothstep(0.6, -0.6, e)
    rgb = np.clip(rgb, 0.0, 1.0)

    # --- galloon (braided gold band) on the edge
    braid_v = (e + 8.0) / 8.0  # 0..1 across the band
    in_braid = (e > -8.0) & (e < 0.4)
    chevron = np.abs(((arc[:, None] / 5.0 + np.abs(braid_v - 0.5) * 1.6) % 1.0) - 0.5) * 2.0
    b_braid = (0.35 + 0.55 * np.sin(np.pi * np.clip(braid_v, 0, 1)) * (0.55 + 0.45 * chevron)) * (0.55 + 0.45 * glow / 0.8)
    rgb = np.where(in_braid[..., None], gold(b_braid), rgb)
    alpha = np.where(in_braid, np.maximum(alpha, smoothstep(0.4, 0.0, e)), alpha)

    # --- bullion fringe: twisted cords hanging off the edge
    fringe_len = 23.0 + 3.0 * smooth_noise_1d(H, 3 * S, rng)[:, None]
    s_coord = (arc[:, None] - e * 0.75) / 4.2
    s = s_coord % 1.0
    strand = np.sin(np.pi * s) ** 0.7
    twist = 0.75 + 0.25 * np.sin(2 * np.pi * (e / 3.0 + s_coord * 0.5))
    in_fringe = (e >= 0.0) & (e < fringe_len)
    tip = 1.0 - smoothstep(fringe_len - 3.5, fringe_len, e)
    f_alpha = in_fringe * smoothstep(0.06, 0.2, s) * smoothstep(0.94, 0.8, s) * tip
    f_b = strand * twist * (0.5 + 0.5 * glow / 0.8) * (1.0 - 0.4 * smoothstep(0, 24, e))
    over(rgb, alpha, gold(f_b), f_alpha.astype(np.float32))

    # --- tie-back cord across the curtain
    r_tie = float(np.interp(tie_y, yd, R1))
    cord_c = tie_y + 16.0 * np.sin(np.pi * np.clip(X / (r_tie + 8.0), 0, 1)) - 6.0
    v = (Y - cord_c) / 6.5  # -1..1 across the cord
    in_cord = (np.abs(v) < 1.0) & (X < r_tie + 10.0)
    twist_c = 0.7 + 0.3 * np.sin(2 * np.pi * (X / 7.0 + v * 0.8))
    b_cord = np.sqrt(np.clip(1.0 - v**2, 0, 1)) * twist_c * (0.45 + 0.55 * smoothstep(0, r_tie, X)) + 0.12 * (v < -0.3)
    # Shadow of the cord on the velvet, and the cinched fabric darkening around it.
    shadow = np.exp(-(((Y - cord_c - 7.0) / 7.0) ** 2)) * (X < r_tie) * 0.55
    rgb *= (1.0 - shadow)[..., None]
    c_alpha = (in_cord * smoothstep(1.0, 0.85, np.abs(v))).astype(np.float32)
    over(rgb, alpha, gold(b_cord), c_alpha)

    # --- tassels
    def tassel(ax: float, ay: float, length: float, half_top: float, half_bot: float, cord: float):
        nonlocal rgb, alpha
        # suspension cord
        in_c = (np.abs(X - ax) < 1.4) & (Y > ay) & (Y < ay + cord)
        over(rgb, alpha, gold(np.full_like(X, 0.55) + 0.25 * np.sin(Y)), in_c.astype(np.float32))
        hy0 = ay + cord
        # turned head: a bulb then a collar
        head_r = half_top * 0.9
        d_head = np.hypot((X - ax) / head_r, (Y - (hy0 + head_r)) / (head_r * 1.2))
        tx = np.clip((X - ax) / head_r, -1, 1)
        b_head = (np.sqrt(np.clip(1 - d_head**2, 0, 1)) * 0.75 + 0.3 * np.clip(tx, 0, 1)) * (0.7 + 0.3 * np.cos(Y * 1.7))
        over(rgb, alpha, gold(b_head), smoothstep(1.0, 0.9, d_head).astype(np.float32))
        top = hy0 + head_r * 2.2
        collar = (np.abs(X - ax) < half_top * 1.05) & (Y > top - 3) & (Y < top + 3)
        b_col = np.sqrt(np.clip(1 - ((X - ax) / (half_top * 1.05)) ** 2, 0, 1)) * 0.9 + 0.1
        over(rgb, alpha, gold(b_col), collar.astype(np.float32))
        # skirt of bullion strands, slightly flared, ragged tips
        t = np.clip((Y - top) / length, 0.0, 1.0)
        half = half_top + (half_bot - half_top) * t
        q = (X - ax) / half
        rag = length + 4.0 * np.sin(X * 2.3) + 3.0 * np.sin(X * 0.9 + 1.0)
        in_s = (np.abs(q) < 1.0) & (Y > top) & (Y < top + rag)
        strands = 0.72 + 0.28 * np.sin(2 * np.pi * (X - ax) / 2.3)
        b_s = (np.sqrt(np.clip(1 - q**2, 0, 1)) * 0.78 + 0.28 * np.clip(q, 0, 1)) * strands * (1.0 - 0.3 * t)
        s_alpha = in_s * smoothstep(1.0, 0.86, np.abs(q)) * (1.0 - smoothstep(rag - 4.0, rag, Y - top))
        # soft cast shadow on the velvet, offset left and down
        sh = np.exp(-(((X - ax + 7) / (half_bot + 3)) ** 2) - (((Y - top - length * 0.5) / (length * 0.65)) ** 2)) * 0.45
        rgb *= (1.0 - sh * (alpha > 0.5))[..., None]
        over(rgb, alpha, gold(b_s), s_alpha.astype(np.float32))

    r_at = lambda y: float(np.interp(y, yd, R1))  # noqa: E731
    tassel(r_at(300) + 12.0, 300.0, 60.0, 8.5, 13.5, 16.0)
    tassel(r_at(470) + 12.0, 470.0, 66.0, 9.0, 14.5, 18.0)
    tassel(r_tie + 10.0, tie_y + 4.0, 112.0, 12.5, 20.0, 10.0)

    # film grain and a touch of softening so it sits in the painting
    grain = rng.standard_normal((H, W, 1)).astype(np.float32) * 0.014
    rgb = np.clip(rgb + grain, 0.0, 1.0)
    img = Image.fromarray(np.dstack([(rgb * 255 + 0.5).astype(np.uint8), (np.clip(alpha, 0, 1) * 255 + 0.5).astype(np.uint8)]), "RGBA")
    return img.filter(ImageFilter.GaussianBlur(0.45))


# Command-table matte, in the mockup's 1672x941 space (scaled to the 1920 hero).
REF_W = 1672
TABLE_POLYS = [
    [(0, 760), (130, 772), (460, 800), (1000, 862), (1010, 941), (0, 941)],  # table top and front
    [(78, 704), (108, 704), (117, 745), (124, 767), (160, 779), (179, 795), (179, 906), (9, 906), (13, 795), (40, 779), (67, 767), (71, 745)],  # inkwell
    [(150, 808), (300, 779), (452, 754), (467, 767), (467, 839), (300, 851), (150, 873)],  # spyglass
]
TABLE_BOX_1920 = (0, 800, 1160, 1080)


def build_table() -> Image.Image:
    hero = Image.open(HERO).convert("RGB")
    sx = hero.width / REF_W
    mask = Image.new("L", hero.size, 0)
    draw = ImageDraw.Draw(mask)
    for poly in TABLE_POLYS:
        draw.polygon([(x * sx, y * sx) for x, y in poly], fill=255)
    mask = mask.filter(ImageFilter.GaussianBlur(1.6))
    m = np.asarray(mask, dtype=np.float32) / 255.0
    xs = np.arange(hero.width, dtype=np.float32)[None, :]
    m *= 1.0 - smoothstep(760.0, 1150.0, xs)  # dissolve into the painting under the cape
    rgba = np.dstack([np.asarray(hero), (m * 255 + 0.5).astype(np.uint8)])
    return Image.fromarray(rgba, "RGBA").crop(TABLE_BOX_1920)


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    drape = build_drape()
    drape.save(OUT / "drape.webp", "WEBP", quality=84, method=6)
    table = build_table()
    table.save(OUT / "owner-table.webp", "WEBP", quality=88, method=6)
    for name in ("drape.webp", "owner-table.webp"):
        print(name, (OUT / name).stat().st_size, "bytes")


if __name__ == "__main__":
    main()
