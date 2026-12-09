"""Deterministic, seamless procedural textures for the Echelon imperial UI.

Run:  python generate_imperial_textures.py
Writes 512x512 WebP tiles (+ 2x2 tiling previews in _preview/) next to this script.
All noise is built from periodic (wrap-around) sources, so every tile is seamless.
"""
from pathlib import Path
import numpy as np
from PIL import Image

SIZE = 512
OUT = Path(__file__).resolve().parent
PREV = OUT / "_preview"


def rng(seed):
    return np.random.default_rng(seed)


def periodic_noise(r, size, octaves=6, base=4, persistence=0.55):
    """Fractal value noise; each octave is periodic random lattice upsampled via FFT (wraps)."""
    acc = np.zeros((size, size))
    amp, total = 1.0, 0.0
    for o in range(octaves):
        n = base * (2 ** o)
        if n > size:
            break
        lat = r.standard_normal((n, n))
        acc += amp * fourier_upsample(lat, size)
        total += amp
        amp *= persistence
    acc /= total
    return normalize(acc)


def fourier_upsample(a, size):
    n = a.shape[0]
    F = np.fft.fftshift(np.fft.fft2(a))
    pad = np.zeros((size, size), dtype=complex)
    s = (size - n) // 2
    pad[s:s + n, s:s + n] = F
    return np.real(np.fft.ifft2(np.fft.ifftshift(pad)))


def spectral_noise(r, size, fx, fy, slope=1.0):
    """Anisotropic periodic noise: Gaussian-shaped spectrum scaled by frequencies fx, fy."""
    kx = np.fft.fftfreq(size)[None, :] * size
    ky = np.fft.fftfreq(size)[:, None] * size
    rad = np.sqrt((kx / fx) ** 2 + (ky / fy) ** 2)
    amp = np.exp(-rad ** 2 * slope)
    amp[0, 0] = 0
    phase = r.uniform(0, 2 * np.pi, (size, size))
    field = np.real(np.fft.ifft2(amp * np.exp(1j * phase) * r.rayleigh(1, (size, size))))
    return normalize(field)


def normalize(a):
    a = a - a.min()
    return a / (a.max() + 1e-9)


def hex_rgb(h):
    h = h.lstrip("#")
    return np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], dtype=float)


def colorize(base_hex, lum, tint=None):
    """lum ~ multiplicative brightness field centred on 1.0."""
    c = hex_rgb(base_hex)[None, None, :] * lum[..., None]
    if tint is not None:
        c = c + tint
    return np.clip(c, 0, 255).astype(np.uint8)


def save(name, arr, quality=82):
    img = Image.fromarray(arr, "RGB")
    path = OUT / f"{name}.webp"
    q = quality
    while True:
        img.save(path, "WEBP", quality=q, method=6)
        if path.stat().st_size < 120_000 or q <= 40:
            break
        q -= 6
    PREV.mkdir(exist_ok=True)
    tile = Image.new("RGB", (SIZE * 2, SIZE * 2))
    for dx in (0, SIZE):
        for dy in (0, SIZE):
            tile.paste(img, (dx, dy))
    tile.save(PREV / f"{name}_2x2.jpg", quality=85)
    print(f"{path.name}: {path.stat().st_size // 1024} KB (q={q})")


def fibres(r, size, count, length, strength):
    """Short random fibre strokes drawn with wrap-around indexing."""
    f = np.zeros((size, size))
    for _ in range(count):
        x, y = r.uniform(0, size, 2)
        ang = r.uniform(0, np.pi)
        L = r.uniform(length * 0.4, length)
        t = np.linspace(0, L, int(L * 2) + 2)
        curve = r.normal(0, 0.02)
        xs = (x + np.cos(ang + curve * t) * t).astype(int) % size
        ys = (y + np.sin(ang + curve * t) * t).astype(int) % size
        f[ys, xs] += r.choice([-1, 1]) * r.uniform(0.3, 1.0)
    return f * strength


def blur(a, sigma):
    size = a.shape[0]
    k = np.fft.fftfreq(size)
    g = np.exp(-2 * (np.pi * sigma) ** 2 * (k[None, :] ** 2 + k[:, None] ** 2))
    return np.real(np.fft.ifft2(np.fft.fft2(a) * g))


def parchment(name, base, seed):
    r = rng(seed)
    mottle = periodic_noise(r, SIZE, octaves=6, base=3, persistence=0.6)
    fine = periodic_noise(r, SIZE, octaves=4, base=64, persistence=0.6)
    fib = blur(fibres(r, SIZE, 2600, 28, 1.0), 0.6)
    # foxing: sparse soft brown spots
    fox = np.zeros((SIZE, SIZE))
    for _ in range(28):
        x, y = r.integers(0, SIZE, 2)
        fox[y, x] = r.uniform(0.5, 1.0)
    fox = normalize(blur(fox, r.uniform(3, 5)))
    lum = 0.93 + 0.12 * (mottle - 0.5) + 0.05 * (fine - 0.5) + 0.05 * fib - 0.06 * fox ** 1.5
    tint = np.stack([0 * fox, -6 * fox, -14 * fox], -1) + np.stack([4 * (mottle - .5), 0 * mottle, -6 * (mottle - .5)], -1)
    save(name, colorize(base, lum, tint))


def leather(seed):
    r = rng(seed)
    # cellular-ish grain: sum of thresholded fine noises gives pebble look
    grain = periodic_noise(r, SIZE, octaves=3, base=96, persistence=0.5)
    grain2 = periodic_noise(r, SIZE, octaves=2, base=48, persistence=0.5)
    pebble = normalize(np.abs(grain - 0.5) + 0.6 * np.abs(grain2 - 0.5))
    creases = 1 - normalize(np.abs(periodic_noise(r, SIZE, octaves=4, base=6) - 0.5)) ** 0.25
    pores = (r.random((SIZE, SIZE)) > 0.985).astype(float)
    pores = blur(pores, 0.7)
    sheen = periodic_noise(r, SIZE, octaves=4, base=2, persistence=0.5)
    lum = 0.88 + 0.16 * (pebble - 0.5) * -1 + 0.18 * (sheen - 0.5) - 0.08 * creases - 1.5 * pores
    save("crimson-leather", colorize("#701D18", lum))


def wood(seed):
    r = rng(seed)
    # long horizontal grain: anisotropic spectrum, high freq in y, low in x
    streak = spectral_noise(r, SIZE, fx=1.5, fy=60)
    streak2 = spectral_noise(r, SIZE, fx=4, fy=140)
    warp = periodic_noise(r, SIZE, octaves=3, base=2)
    # ring-like bands via warped sine (integer periods keep it seamless)
    yy = np.arange(SIZE)[:, None] / SIZE
    rings = 0.5 + 0.5 * np.sin(2 * np.pi * (14 * yy + 1.2 * (warp - 0.5)))
    lum = 0.95 + 0.5 * (streak - 0.5) + 0.28 * (streak2 - 0.5) + 0.18 * (rings - 0.5)
    polish = periodic_noise(r, SIZE, octaves=3, base=2)
    lum = lum * (0.95 + 0.12 * polish)
    tint = np.stack([6 * (streak - .5), 2 * (streak - .5), 0 * streak], -1)
    save("dark-wood", colorize("#21150F", lum, tint))


def brass(seed):
    r = rng(seed)
    brushed = spectral_noise(r, SIZE, fx=0.8, fy=180)  # fine horizontal brushing
    scratches = np.zeros((SIZE, SIZE))
    for _ in range(900):
        x, y = r.uniform(0, SIZE, 2)
        ang = r.normal(0, 0.06)
        L = r.uniform(20, 160)
        t = np.linspace(0, L, int(L) + 1)
        xs = (x + np.cos(ang) * t).astype(int) % SIZE
        ys = (y + np.sin(ang) * t).astype(int) % SIZE
        scratches[ys, xs] += r.uniform(-1, 1)
    scratches = blur(scratches, 0.5)
    tarnish = periodic_noise(r, SIZE, octaves=5, base=3, persistence=0.6)
    lum = 0.95 + 0.22 * (brushed - 0.5) + 0.25 * scratches + 0.16 * (tarnish - 0.5)
    tint = np.stack([0 * tarnish, -4 * (tarnish - .5), -12 * (tarnish - .5)], -1)
    save("aged-brass", colorize("#A68143", lum, tint))


if __name__ == "__main__":
    parchment("parchment", "#D8BC88", 101)
    parchment("parchment-light", "#EAD4AB", 202)
    leather(303)
    wood(404)
    brass(505)
