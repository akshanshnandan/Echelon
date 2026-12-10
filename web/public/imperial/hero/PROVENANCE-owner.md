# Homepage hero, variant A ("owner"): provenance

| File | Size | Use |
| --- | --- | --- |
| `owner-1920.webp` | 1920x1080 | desktop homepage hero |
| `owner-1280.webp` | 1280x720 | smaller desktop and tablet screens |
| `owner-portrait.webp` | 720x1280 | phones (portrait) |

## Source

- **Origin:** owner-supplied concept art (Echelon design reference).
- **Source file:** `Echelon-design-references/originals/01-homepage.png`
  (1672x941 PNG). This is the homepage mockup the project owner approved. It is
  kept outside the repository and is not committed.
- **Not gameplay:** this is promotional concept art for the homepage
  background. It is not a screenshot or render of the battle engine, and it
  does not show real units, maps or game mechanics.

## Processing

`web/scripts/build-hero-owner.py <source>` regenerates every file here. The
output is deterministic because the random seed is fixed.

1. **UI removal: logo and menu column.** The eagle, laurels, ECHELON wordmark,
   ornament rule and six menu buttons sit in roughly x 106-608, y 56-738 of the
   source. That area is masked with rounded rectangles that also cover the glow
   and drop-shadow rims. The script then refills it from the surrounding
   painting (crimson drape, smoke and sky, flag backdrop) using push-pull
   pyramid diffusion. The fill is blurred, given low-frequency fractal "smoke"
   modulation and a slight shift towards warm umber, darkened to a mean
   luminance of about 35/255, and has bright values compressed. Film grain is
   added last. Above about y 430 the murk is replaced by real storm cloud: the
   clean cloud band at x 815-1215, y 60-205 of the same sky (right of the
   standard's pole tip, so no flags or soldiers) is scaled up 2x, laid behind
   the logo (mirror-tiled horizontally, never clamped, so no smeared columns),
   continued below by a horizontally mirrored copy, and shaded darker
   towards the drape and towards the menu, where it fades into smoke shadow by
   y 600. The mask edge is feathered irregularly: a wide falloff (~90 px blur
   from a core grown by ~30 px) into the sky above the standard, so the storm
   cloud dissolves into the painted sky without a vertical edge,
   about 28 px beside the soldiers,
   and kept short on the left and at the bottom so the drape tassels and the
   spyglass survive. A soft shadow halo darkens the paint just outside the
   edge, so there are no hard patch edges. The real HTML logo and menu sit on this dark, calm area.
2. **UI removal: header bar.** The top bar (Profile, Notifications, Settings,
   the small wordmark and corner ornaments) and its drop shadow cover y < 66.
   This area is rebuilt as sky by reflecting the rows just below it, blurring
   them, darkening them slightly towards the top edge, adding grain and
   blending the seam.
3. **Kept untouched:** the general, the standard and its bearer, the soldiers,
   the battlefield vista and castle, the left crimson drape with its tassels,
   and the command table with the spyglass, inkstand, map and wax seal.
4. **Resampling:** Lanczos upscale to 1920x1080 and a mild unsharp mask
   (radius 1.4, 55%, threshold 2). The 1280x720 file is a Lanczos downscale of
   the 1920 version.
5. **Colour match:** a per-channel gain keeps the mean colour of the untouched
   area equal to the original's.
6. **Portrait:** a full-height crop (about 529 px wide) centred on x ≈ 905, which
   frames the general, the standard and the start of the vista, upscaled to
   720x1280. The top of the image is darkened smoothly (×0.36 at the top edge,
   back to full brightness by about 62% of the height) so the logo and menu in
   the top 55% stay legible.
7. **Encoding:** WebP, method 6. The 1280 and portrait files use quality 82.
   The 1920 file steps its quality down to stay within 260 KB (it currently
   lands at q76, about 245 KB).
