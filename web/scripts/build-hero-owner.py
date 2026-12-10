"""Build the Imperial homepage hero, variant A ("owner").

Source: the owner-approved homepage mockup (Echelon design reference,
``01-homepage.png``, ~1672x941).  The mockup has UI baked into the painting:
the top header bar, the ECHELON logo with eagle, laurels and ornament rule, and
the six menu buttons.  This script removes all of it and keeps only the painted
scene, so the real HTML logo/menu can sit on top:

1. The logo + menu column is masked (generous rectangles, dilated) and refilled
   with a push-pull (pyramid diffusion) continuation of the surrounding paint
   -- drape, smoke, sky and flag backdrop -- blurred, given low-frequency
   "smoke" modulation, darkened to a calm mean luminance of ~35/255 and given
   film grain.  The mask is feathered so there are no hard patch edges.
   Behind the logo the murk is replaced by real storm cloud from the same sky
   (SKY_PATCH, right of the standard's pole tip), scaled 2x, mirrored below
   and shaded darker towards the drape and the menu.  Clouds only.
2. The header bar (and its drop shadow) is rebuilt as sky by reflecting the
   rows just below it upward, blurring, and darkening gently towards the top.
3. The result is upscaled with Lanczos plus a mild unsharp mask, colour-matched
   to the original over the untouched area and saved as WebP:
   owner-1920.webp, owner-1280.webp and owner-portrait.webp (720x1280, centred
   on the general and the vista, top 55% darkened for the logo and menu).

Run:

    python web/scripts/build-hero-owner.py <path/to/01-homepage.png>

The source defaults to
``%USERPROFILE%/Desktop/Echelon-design-references/originals/01-homepage.png``.
Output is deterministic (fixed RNG seed).
"""

from __future__ import annotations

import io
import os
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
OUT = Path(os.environ.get("HERO_OUT", ROOT / "public" / "imperial" / "hero"))
DEFAULT_SOURCE = (
    Path(os.environ.get("USERPROFILE", "~")).expanduser()
    / "Desktop"
    / "Echelon-design-references"
    / "originals"
    / "01-homepage.png"
)

# Reference geometry of the mockup; all coordinates below are in this space and
# are rescaled if the source has a different size.
REF_W, REF_H = 1672, 941
HEADER_BOTTOM = 66  # header bar (y 7-52) plus its drop shadow
UI_RECTS = [
    (132, 56, 608, 288),  # eagle, laurels, ECHELON wordmark, ornament rule
    (106, 284, 522, 738),  # six menu buttons with their drop shadows
]
PORTRAIT_CENTER_X = 905  # general (x ~700-1030) plus the start of the vista
# Clean storm-cloud band right of the standard's pole tip (x ~795), above the
# horizon glow; scaled up and laid behind the logo as nearer, larger clouds.
SKY_PATCH = (815, 60, 1215, 205)
SKY_SCALE = 2.0
SKY_ORIGIN = (-40, 50)  # where the scaled patch's top-left lands
SKY_BOTTOM = (430, 600)  # cloud/smoke -> shadow transition rows
SKY_FEATHER = 90  # blur radius of the fill's feather into the sky (ref px)
TARGET_FILL_LUMA = 35.0 / 255.0
SEED = 1805
LUMA = np.array([0.299, 0.587, 0.114], dtype=np.float32)


def to_float(image: Image.Image) -> np.ndarray:
    return np.asarray(image.convert("RGB"), dtype=np.float32) / 255.0


def to_image(array: np.ndarray) -> Image.Image:
    return Image.fromarray((np.clip(array, 0.0, 1.0) * 255.0 + 0.5).astype(np.uint8), "RGB")


def _box_1d(array: np.ndarray, r: int, axis: int) -> np.ndarray:
    if r < 1:
        return array
    pad = [(0, 0)] * array.ndim
    pad[axis] = (r + 1, r)
    padded = np.pad(array, pad, mode="reflect" if array.shape[axis] > r + 1 else "edge")
    csum = np.cumsum(padded, axis=axis, dtype=np.float64)
    n = array.shape[axis]
    hi = np.take(csum, np.arange(2 * r + 1, 2 * r + 1 + n), axis=axis)
    lo = np.take(csum, np.arange(0, n), axis=axis)
    return ((hi - lo) / (2 * r + 1)).astype(np.float32)


def gray_blur(array: np.ndarray, radius: float) -> np.ndarray:
    """Gaussian blur (sigma = radius) approximated by three box passes."""

    array = array.astype(np.float32)
    r = int(round((np.sqrt(4.0 * radius * radius + 1.0) - 1.0) / 2.0))  # 3 boxes ~ sigma
    for _ in range(3):
        array = _box_1d(_box_1d(array, r, 0), r, 1)
    return array


def rgb_blur(array: np.ndarray, radius: float) -> np.ndarray:
    return np.stack([gray_blur(array[..., c], radius) for c in range(3)], axis=2)


def resize_f(array: np.ndarray, size: tuple[int, int], method=Image.BILINEAR) -> np.ndarray:
    if array.ndim == 2:
        return np.asarray(Image.fromarray(array, "F").resize(size, method), dtype=np.float32)
    return np.stack([resize_f(array[..., c], size, method) for c in range(array.shape[2])], axis=2)


def smoothstep(edge0: float, edge1: float, x: np.ndarray) -> np.ndarray:
    t = np.clip((x - edge0) / (edge1 - edge0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def push_pull_fill(rgb: np.ndarray, valid: np.ndarray) -> np.ndarray:
    """Fill invalid pixels by pyramid diffusion of the valid surroundings."""

    levels = []
    color = rgb * valid[..., None]
    weight = valid.copy()
    while min(weight.shape) > 4:
        levels.append((color, weight))
        h, w = weight.shape
        size = (max(1, w // 2), max(1, h // 2))
        color = resize_f(color, size, Image.BOX)
        weight = resize_f(weight, size, Image.BOX)
    total = max(float(weight.sum()), 1e-6)
    filled = np.broadcast_to((color.sum(axis=(0, 1)) / total), color.shape).copy()
    for color, weight in reversed(levels):
        h, w = weight.shape
        up = resize_f(filled, (w, h), Image.BILINEAR)
        known = color / np.maximum(weight, 1e-6)[..., None]
        trust = np.clip(weight * 1.5, 0.0, 1.0)[..., None]
        filled = trust * known + (1.0 - trust) * up
    return filled


def fractal_noise(
    shape: tuple[int, int], rng: np.random.Generator, cells=(6, 12, 24, 48, 96), stretch: float = 1.0
) -> np.ndarray:
    """Smooth multi-octave noise, unit std; stretch > 1 elongates it vertically."""

    h, w = shape
    total = np.zeros(shape, dtype=np.float32)
    amplitude, norm = 1.0, 0.0
    for count in cells:
        grid = rng.standard_normal((max(2, int(count * h / w / stretch)), count)).astype(np.float32)
        total += amplitude * resize_f(grid, (w, h), Image.BICUBIC)
        norm += amplitude
        amplitude *= 0.55
    total /= norm
    return total / max(float(total.std()), 1e-6)


def rect_mask(shape: tuple[int, int], rects, sx: float, sy: float) -> np.ndarray:
    mask = np.zeros(shape, dtype=np.float32)
    for x0, y0, x1, y1 in rects:
        mask[int(y0 * sy) : int(y1 * sy), int(x0 * sx) : int(x1 * sx)] = 1.0
    return mask


def remove_ui(rgb: np.ndarray, rng: np.random.Generator) -> tuple[np.ndarray, np.ndarray]:
    h, w, _ = rgb.shape
    sx, sy = w / REF_W, h / REF_H
    header = int(round(HEADER_BOTTOM * sy))

    # --- 1. logo + menu column -------------------------------------------
    core = rect_mask((h, w), UI_RECTS, sx, sy)
    # Round the rectangle corners so the fill silhouette is organic.
    core = (gray_blur(core, 14 * sx) > 0.35).astype(np.float32)
    exclude = np.maximum(core, 0.0)
    exclude[: header + 4] = 1.0
    exclude = (gray_blur(exclude, 4 * sx) > 0.02).astype(np.float32)  # skip glow/shadow rims
    fill = push_pull_fill(rgb, 1.0 - exclude)
    # Heavy blur everywhere, so the feather fades from detail into murk
    # instead of showing the boundary between diffused and real pixels.
    fill = rgb_blur(fill, 26 * sx)

    # Painterly low-frequency variation: vertical drape folds on the left,
    # rounder smoke billows towards the sky.
    ys, xs = np.mgrid[0:h, 0:w].astype(np.float32)
    u = xs / (sx * REF_W)
    smoke = fractal_noise((h, w), rng)
    folds = fractal_noise((h, w), rng, cells=(10, 20, 40, 80), stretch=5.0)
    drape_w = 1.0 - smoothstep(0.12, 0.30, u)
    noise = drape_w * folds + (1.0 - drape_w) * smoke
    fill_l = fill @ LUMA
    fill = fill * np.clip(1.0 + 0.32 * noise, 0.4, 1.8)[..., None]
    # Shift toward shadowed paint: crimson-brown near the drape, smoky umber
    # elsewhere.
    crimson = np.array([0.46, 0.15, 0.13], dtype=np.float32)
    umber = np.array([0.30, 0.25, 0.23], dtype=np.float32)
    tint = drape_w[..., None] * crimson + (1.0 - drape_w[..., None]) * umber
    tint = tint / (tint @ LUMA)[..., None]
    tint_mix = (0.15 + 0.25 * drape_w)[..., None]
    fill = (1.0 - tint_mix) * fill + tint_mix * (fill_l[..., None] * tint)

    # Feather: wide and irregular to the right and top (soldiers, flag, sky),
    # short on the left (drape tassels) and bottom (spyglass) to keep them.
    limiter = smoothstep(80 * sx, 106 * sx, xs) * (1.0 - smoothstep(742 * sy, 772 * sy, ys))
    edge_noise = fractal_noise((h, w), rng, cells=(12, 24, 48))
    # Very wide into the sky above the standard, tighter beside the soldiers.
    sky_w = (1.0 - smoothstep(250 * sy, 360 * sy, ys))
    # The sky feather is wide (SKY_FEATHER) so the storm cloud behind the logo
    # dissolves into the painted sky instead of ending in a vertical edge.
    # The feather starts from a slightly grown core so alpha is still ~1 at the
    # real core edge (no step from the hard core into the feather).
    sky_core = (gray_blur(core, 40 * sx) > 0.08).astype(np.float32)
    spread = sky_w * gray_blur(sky_core, SKY_FEATHER * sx) * 1.9 + (1.0 - sky_w) * gray_blur(core, 28 * sx) * 2.0
    soft = np.clip(spread + 0.12 * edge_noise, 0.0, 1.0)
    alpha = np.maximum(core, smoothstep(0.0, 1.0, soft) * limiter)
    # Darken the fill so the core averages TARGET_FILL_LUMA.
    inside = core > 0.5
    mean_l = float((fill @ LUMA)[inside].mean())
    fill = fill * (TARGET_FILL_LUMA / max(mean_l, 1e-6))
    # Compress any bright leftovers (e.g. sky leaking in) into calm shadow.
    fl = fill @ LUMA
    knee = 0.2
    over = np.maximum(fl - knee, 0.0)
    fill = fill * (np.where(fl > knee, (knee + over * 0.25) / np.maximum(fl, 1e-6), 1.0))[..., None]
    # Storm sky behind the logo: real painted clouds from the same sky, scaled
    # up (nearer clouds read larger) and shaded darker towards the drape so the
    # gold logo keeps its contrast.  Clouds only -- no soldiers or flags.
    px0, py0, px1, py1 = SKY_PATCH
    patch = rgb[int(py0 * sy) : int(py1 * sy), int(px0 * sx) : int(px1 * sx)]
    tw = int(round((px1 - px0) * SKY_SCALE * sx))
    th = int(round((py1 - py0) * SKY_SCALE * sy))
    tex = rgb_blur(resize_f(patch, (tw, th), Image.BICUBIC), 1.1 * sx)
    ty = np.clip(np.arange(h) - int(SKY_ORIGIN[1] * sy), 0, th - 1)
    # Mirror-tile horizontally (never clamp: a clamped last column smears into
    # streaks where the wide feather reaches past the patch).
    period = np.mod(np.arange(w) - int(SKY_ORIGIN[0] * sx), 2 * tw)
    tx = np.where(period < tw, period, 2 * tw - 1 - period)
    sky_fill = tex[np.ix_(ty, tx)]
    # Below the patch, a horizontally mirrored copy continues the cloud bank
    # down behind the menu (no wrap seam), where it is shaded into smoke.
    overlap = int(36 * sy)
    low0 = int(SKY_ORIGIN[1] * sy) + th - overlap
    ty2 = np.clip(np.arange(h) - low0, 0, th - 1)
    tx2 = tw - 1 - tx
    wv = smoothstep(float(low0), float(low0 + overlap), ys)[..., None]
    sky_fill = (1.0 - wv) * sky_fill + wv * tex[np.ix_(ty2, tx2)]
    shade = 0.58 + 0.42 * smoothstep(0.06, 0.40, u)
    shade = shade * (0.80 + 0.20 * smoothstep(header, 190 * sy, ys))
    shade = shade * (1.0 - 0.50 * smoothstep(300 * sy, 520 * sy, ys))
    sky_fill = sky_fill * shade[..., None]
    sky_mix = (1.0 - smoothstep(SKY_BOTTOM[0] * sy, SKY_BOTTOM[1] * sy, ys)) * smoothstep(0.06, 0.13, u)
    fill = sky_mix[..., None] * sky_fill + (1.0 - sky_mix[..., None]) * fill
    # Film grain to match the painting.
    grain = rng.standard_normal((h, w)).astype(np.float32) * 0.014
    fill = fill + grain[..., None] + rng.standard_normal((h, w, 3)).astype(np.float32) * 0.004
    # A soft shadow halo just outside the fill, so the column reads as shade.
    halo = np.clip(gray_blur(core, 70 * sx) * 1.6, 0, 1) * limiter
    halo = np.maximum(halo, sky_w * np.clip(gray_blur(core, 130 * sx) * 1.8, 0, 1) * limiter)
    shaded = rgb * (1.0 - (0.34 - 0.16 * sky_w) * halo)[..., None]
    out = alpha[..., None] * fill + (1.0 - alpha[..., None]) * shaded

    # --- 2. header bar -> sky ---------------------------------------------
    rows = np.arange(h)
    src_rows = np.where(rows < header, 2 * header - 1 - rows, rows)
    span = header + int(24 * sy)
    sky = out[src_rows[:span]].copy()
    sky = rgb_blur(sky, 3.5 * sx)
    ys = np.arange(span, dtype=np.float32)[:, None]
    # Upper sky darkens slightly towards the top edge, like the painting's zenith.
    sky = sky * (0.78 + 0.22 * smoothstep(0.0, header, ys))[..., None]
    sky = sky + rng.standard_normal(sky.shape[:2]).astype(np.float32)[..., None] * 0.012
    blend = 1.0 - smoothstep(header - 2, span, ys)
    out[:span] = blend[..., None] * sky + (1.0 - blend[..., None]) * out[:span]

    core_luma = float((np.clip(out, 0, 1) @ LUMA)[inside].mean() * 255.0)
    print(f"logo/menu fill: mean luminance {core_luma:.1f}/255")
    touched = np.maximum(alpha, halo)
    touched[:span] = 1.0
    return np.clip(out, 0.0, 1.0), touched


def upscale(rgb: np.ndarray, size: tuple[int, int]) -> Image.Image:
    image = to_image(rgb).resize(size, Image.LANCZOS)
    return image.filter(ImageFilter.UnsharpMask(radius=1.4, percent=55, threshold=2))


def match_colour(image: Image.Image, original: np.ndarray, untouched: np.ndarray) -> Image.Image:
    """Per-channel gain so untouched areas keep the original's mean colour."""

    h, w = untouched.shape
    small = to_float(image.resize((w, h), Image.LANCZOS))
    keep = untouched > 0.5
    gain = original[keep].mean(axis=0) / np.maximum(small[keep].mean(axis=0), 1e-6)
    arr = to_float(image) * gain[None, None, :]
    return to_image(arr)


def save_webp(image: Image.Image, path: Path, quality: int = 82, max_bytes: int | None = None) -> int:
    path.parent.mkdir(parents=True, exist_ok=True)
    while True:
        buffer = io.BytesIO()
        image.save(buffer, "WEBP", quality=quality, method=6)
        data = buffer.getvalue()
        if max_bytes is None or len(data) <= max_bytes or quality <= 60:
            break
        quality -= 2
    path.write_bytes(data)
    print(f"{path.name}  {image.size[0]}x{image.size[1]}  q{quality}  {len(data) // 1024} KB")
    return len(data)


def main() -> None:
    source = Path(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT_SOURCE
    original = to_float(Image.open(source))
    rng = np.random.default_rng(SEED)
    clean, touched = remove_ui(original, rng)
    untouched = 1.0 - np.clip(touched * 4.0, 0.0, 1.0)

    wide = match_colour(upscale(clean, (1920, 1080)), original, untouched)
    save_webp(wide, OUT / "owner-1920.webp", max_bytes=260 * 1024)
    save_webp(wide.resize((1280, 720), Image.LANCZOS), OUT / "owner-1280.webp")

    # Portrait: crop the full height around the general and the vista.
    h, w, _ = clean.shape
    crop_w = int(round(h * 720 / 1280))
    cx = int(PORTRAIT_CENTER_X * w / REF_W)
    x0 = int(np.clip(cx - crop_w // 2, 0, w - crop_w))
    tall = clean[:, x0 : x0 + crop_w]
    v = np.linspace(0.0, 1.0, tall.shape[0], dtype=np.float32)[:, None]
    # Top 55% sits behind logo and menu: darken smoothly, fully restored by ~62%.
    shade = 0.36 + 0.64 * smoothstep(0.0, 0.62, v) ** 1.4
    tall = tall * shade[..., None]
    portrait = match_colour(
        upscale(tall, (720, 1280)), original[:, x0 : x0 + crop_w] * shade[..., None], untouched[:, x0 : x0 + crop_w]
    )
    save_webp(portrait, OUT / "owner-portrait.webp")


if __name__ == "__main__":
    main()
