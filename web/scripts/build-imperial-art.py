"""Build Echelon's Imperial artwork from public-domain sources.

Provenance: every painting used here is a public-domain work (artist died more
than 100 years ago; faithful reproductions on Wikimedia Commons, PD-Art).  The
source list with titles, artists, dates and Commons URLs is documented in
``web/public/imperial/PROVENANCE.md``.  Textures are generated procedurally by
``web/scripts/generate-imperial-textures.py`` (original work, CC0).

The originals are large and are NOT committed; this script crops, mirrors,
colour-grades and web-optimises them into ``web/public/imperial``.  Run:

    python web/scripts/build-imperial-art.py [source_dir]

``source_dir`` defaults to ``%USERPROFILE%/Desktop/Echelon-design-references/imperial-assets``
and must contain ``paintings/originals``.
"""

from __future__ import annotations

import os
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter, ImageOps

Image.MAX_IMAGE_PIXELS = None

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "public" / "imperial"
DEFAULT_SOURCE = Path(os.environ.get("USERPROFILE", "~")).expanduser() / "Desktop" / "Echelon-design-references" / "imperial-assets"


def to_float(image: Image.Image) -> np.ndarray:
    return np.asarray(image.convert("RGB"), dtype=np.float32) / 255.0


def to_image(array: np.ndarray) -> Image.Image:
    return Image.fromarray((np.clip(array, 0.0, 1.0) * 255.0 + 0.5).astype(np.uint8), "RGB")


def smoothstep(edge0: float, edge1: float, x: np.ndarray) -> np.ndarray:
    t = np.clip((x - edge0) / (edge1 - edge0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def golden_hour(rgb: np.ndarray, sun_x: float = 0.82, sun_y: float = 0.42, sky_strength: float = 0.9) -> np.ndarray:
    """Re-light a daylight painting as late golden hour.

    Bright, low-saturation upper areas (sky and smoke) are tinted with a
    sunset gradient; the whole image is split-toned warm (umber shadows, amber
    highlights) and given a gentle S-curve and vignette.
    """

    height, width, _ = rgb.shape
    ys, xs = np.mgrid[0:height, 0:width].astype(np.float32)
    v = ys / height
    u = xs / width
    lum = rgb @ np.array([0.299, 0.587, 0.114], dtype=np.float32)
    sat = rgb.max(axis=2) - rgb.min(axis=2)

    # Sunset sky colour field: dark storm-brown at the zenith, amber, then a
    # hot gold glow around the sun near the horizon.
    zenith = np.array([0.15, 0.11, 0.10], dtype=np.float32)
    amber = np.array([0.74, 0.47, 0.27], dtype=np.float32)
    glow = np.array([1.00, 0.82, 0.55], dtype=np.float32)
    height_mix = smoothstep(0.0, 0.62, v)[..., None]
    sky_colour = zenith * (1 - height_mix) + amber * height_mix
    distance = np.sqrt(((u - sun_x) * 1.6) ** 2 + ((v - sun_y) * 2.4) ** 2)
    glow_mix = np.exp(-(distance**2) / 0.10)[..., None]
    sky_colour = sky_colour * (1 - glow_mix) + glow * glow_mix

    sky_mask = smoothstep(0.42, 0.78, lum) * (1.0 - smoothstep(0.10, 0.32, sat)) * (1.0 - smoothstep(0.40, 0.70, v))
    sky_mask = np.asarray(Image.fromarray((sky_mask * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.5)), dtype=np.float32) / 255.0
    sky_mask = (sky_mask * sky_strength)[..., None]
    # Keep cloud modelling: exaggerate local luminance (cloud and smoke
    # structure), multiply the gradient by it, then lift.
    lum_image = Image.fromarray((lum * 255).astype(np.uint8))
    broad = np.asarray(lum_image.filter(ImageFilter.GaussianBlur(max(width, height) / 60)), dtype=np.float32) / 255.0
    detail = np.clip(lum + (lum - broad) * 2.2, 0, 1)
    relit_sky = sky_colour * (0.35 + 0.95 * detail[..., None])
    out = rgb * (1 - sky_mask) + relit_sky * sky_mask

    # Warm split tone.
    shadows = np.array([0.09, 0.055, 0.04], dtype=np.float32)
    highlights = np.array([1.0, 0.88, 0.71], dtype=np.float32)
    out = shadows + (highlights - shadows) * out
    # Raking light from the sun side: warm the right, deepen the left.
    side = smoothstep(0.0, 1.0, u)[..., None]
    out *= 0.78 + 0.30 * side
    # S-curve.
    out = np.clip(out, 0, 1)
    out = out * out * (3 - 2 * out) * 0.55 + out * 0.45
    # Vignette, heavier at the bottom where the foreground turns to shadow.
    vignette = 1.0 - 0.55 * smoothstep(0.55, 1.15, np.sqrt(((u - 0.62) * 1.1) ** 2 + ((v - 0.42) * 1.4) ** 2))
    vignette *= 1.0 - 0.35 * smoothstep(0.78, 1.0, v)
    return out * vignette[..., None]


def save_webp(image: Image.Image, path: Path, quality: int = 76) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    image.save(path, "WEBP", quality=quality, method=6)
    print(f"{path.relative_to(ROOT)}  {image.width}x{image.height}  {path.stat().st_size // 1024} KB")


def crop_fraction(image: Image.Image, box: tuple[float, float, float, float]) -> Image.Image:
    x0, y0, x1, y1 = box
    return image.crop((round(x0 * image.width), round(y0 * image.height), round(x1 * image.width), round(y1 * image.height)))


def portrait_box(image: Image.Image, cx: float, cy: float, width_fraction: float, aspect: float = 4 / 3) -> tuple[int, int, int, int]:
    w = width_fraction * image.width
    h = min(w * aspect, image.height)
    w = h / aspect
    x0 = min(max(cx * image.width - w / 2, 0), image.width - w)
    y0 = min(max(cy * image.height - h / 2, 0), image.height - h)
    return round(x0), round(y0), round(x0 + w), round(y0 + h)


def build_hero(source: Path) -> None:
    # Horace Vernet, "Napoleon at the Battle of Wagram" (1836): the general
    # raising his spyglass.  Mirrored so he looks across the field to the
    # right, cropped to 16:9 from hat to hooves, re-lit as golden hour.
    original = Image.open(source / "paintings" / "originals" / "07-napoleon-wagram-vernet.jpg")
    mirrored = ImageOps.mirror(original)
    wide = crop_fraction(mirrored, (0.0, 0.150, 1.0, 0.913))
    wide = wide.resize((2400, round(2400 * wide.height / wide.width)), Image.LANCZOS)
    graded = to_image(golden_hour(to_float(wide), sun_x=0.86, sun_y=0.40))
    graded = graded.resize((2400, 1350), Image.LANCZOS)
    save_webp(graded.resize((1920, 1080), Image.LANCZOS), OUT / "hero-wagram-1920.webp", 74)
    save_webp(graded.resize((1280, 720), Image.LANCZOS), OUT / "hero-wagram-1280.webp", 74)
    # Portrait crop centred on the general for phones.
    general = graded.crop((1080, 0, 1080 + 900, 1350))
    save_webp(general.resize((720, 1080), Image.LANCZOS), OUT / "hero-wagram-portrait.webp", 74)


def build_campaign(source: Path) -> None:
    # Peter von Hess, "Battle of Borodino" (1843): golden sky over the field.
    original = Image.open(source / "paintings" / "originals" / "01-borodino-hess.jpg")
    wide = crop_fraction(original, (0.0, 0.10, 1.0, 0.94))
    wide = wide.resize((1920, round(1920 * wide.height / wide.width)), Image.LANCZOS)
    graded = to_image(golden_hour(to_float(wide), sun_x=0.7, sun_y=0.45, sky_strength=0.35))
    top = (graded.height - 1080) // 2
    save_webp(graded.crop((0, top, 1920, top + 1080)), OUT / "campaign-borodino-1920.webp", 72)


PORTRAITS = {
    # file stem: (source file, centre x, centre y, width fraction)
    "portrait-chasseur": ("09-chasseur-officer-gericault.jpg", 0.47, 0.30, 0.50),
    "portrait-cuirassier": ("10-wounded-cuirassier-gericault.jpg", 0.52, 0.30, 0.52),
    "portrait-grenadier": ("11-guard-grenadier-detaille.jpg", 0.52, 0.36, 0.56),
    "portrait-officer": ("12-riboisiere-gros.jpg", 0.50, 0.36, 0.78),
    # portrait-horseman (Maneuver) is a copy of web/public/regiments/light.webp; the former
    # light-ground hussar print did not match the dark oil ground of the others.
}


def build_portraits(source: Path) -> None:
    for stem, (name, cx, cy, wf) in PORTRAITS.items():
        image = Image.open(source / "paintings" / "originals" / name).convert("RGB")
        crop = image.crop(portrait_box(image, cx, cy, wf)).resize((360, 480), Image.LANCZOS)
        graded = to_image(golden_hour(to_float(crop), sun_x=0.9, sun_y=0.2, sky_strength=0.25))
        save_webp(graded, OUT / "portraits" / f"{stem}.webp", 78)


def copy_textures(source: Path) -> None:
    for name in ("parchment", "parchment-light", "crimson-leather", "dark-wood", "aged-brass"):
        image = Image.open(source / f"{name}.webp").convert("RGB")
        save_webp(image, OUT / "textures" / f"{name}.webp", 82)


def main() -> None:
    source = Path(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT_SOURCE
    if not (source / "paintings" / "originals").is_dir():
        raise SystemExit(f"missing paintings/originals under {source}")
    build_hero(source)
    build_campaign(source)
    build_portraits(source)
    copy_textures(source)


if __name__ == "__main__":
    main()
