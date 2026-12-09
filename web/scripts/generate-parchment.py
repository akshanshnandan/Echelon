"""Generate Echelon's original, deterministic paper material (no source artwork)."""

from pathlib import Path
from random import Random

from PIL import Image, ImageDraw, ImageFilter

OUT = Path(__file__).resolve().parents[1] / "public" / "textures" / "parchment.png"
rng = Random(40)
image = Image.new("RGB", (512, 256))
pixels = image.load()
for y in range(image.height):
    for x in range(image.width):
        fiber = rng.randrange(-8, 9)
        shade = int(4 * ((x / 511) - .5) ** 2 + 5 * ((y / 255) - .5) ** 2)
        pixels[x, y] = (216 + fiber - shade, 192 + fiber - shade, 149 + fiber - shade)
marks = Image.new("RGBA", image.size)
draw = ImageDraw.Draw(marks)
for _ in range(35):
    x, y = rng.randrange(512), rng.randrange(256)
    radius = rng.randrange(5, 35)
    draw.ellipse((x-radius, y-radius//2, x+radius, y+radius//2), fill=(86, 53, 25, rng.randrange(2, 9)))
marks = marks.filter(ImageFilter.GaussianBlur(10))
image = Image.alpha_composite(image.convert("RGBA"), marks).convert("RGB")
OUT.parent.mkdir(parents=True, exist_ok=True)
image.save(OUT, optimize=True)
