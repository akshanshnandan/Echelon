# Imperial art: provenance and licences

Every image in `web/public/imperial/` is either a **public-domain painting** (the artist died more than
100 years ago; faithful 2D reproductions are PD-Art on Wikimedia Commons) or **original work made for
Echelon**. Nothing here is taken from a commercial game. The paintings are shown as **concept art and
atmosphere**: they are not gameplay footage and the UI says so where they appear (homepage "About",
Campaign page credit).

The large originals are not committed. `web/scripts/build-imperial-art.py` crops, mirrors, colour-grades
("golden hour") and web-optimises them (WebP) into this folder; run it with the originals in
`<source>/paintings/originals/` (see the script docstring).

## Homepage hero (default): owner-supplied concept art

`hero/owner-1920.webp`, `hero/owner-1280.webp` and `hero/owner-portrait.webp` are the default homepage
painting (`web/src/imperial/heroArt.ts`, `DEFAULT_HERO = "owner"`). They come from the homepage concept art
the project owner supplied and approved. Every piece of UI baked into that image (logo, menu, header bar)
was removed, and the page draws real HTML components on top. See
[`hero/PROVENANCE-owner.md`](hero/PROVENANCE-owner.md) for the full processing log
(`web/scripts/build-hero-owner.py`). The About dialog labels it as concept art, not gameplay. The Vernet
painting below is the alternate (`/?hero=wagram`).

## Paintings (public domain)

| Output | Source painting | Artist (died) | Date | Treatment | Commons |
|---|---|---|---|---|---|
| `hero-wagram-1920.webp`, `hero-wagram-1280.webp`, `hero-wagram-portrait.webp` | *Napoleon at the Battle of Wagram* | Horace Vernet (1863) | 1836 | Mirrored, cropped 16:9 and portrait, re-lit golden hour | [File:Napoleon_Wagram.jpg](https://commons.wikimedia.org/wiki/File:Napoleon_Wagram.jpg) |
| `campaign-borodino-1920.webp` | *Battle of Borodino on 26 August (7 September) 1812* (original colours) | Peter von Hess (1871) | 1843 | Cropped 16:9 inside the source's dark margins (no letterbox bars), light golden grade | [Commons file](https://commons.wikimedia.org/wiki/File:Battle_of_Borodino_on_26_August_(7_September)_1812_(by_Peter_von_Hess,_original_colors_version).jpg) |
| `portraits/portrait-chasseur.webp` | *An Officer of the Imperial Horse Guards Charging* | Théodore Géricault (1824) | 1812 | Head-and-shoulders crop 3:4 | [Commons file](https://commons.wikimedia.org/wiki/File:An_Officer_of_the_Imperial_Horse_Guards_Charging.jpg) |
| `portraits/portrait-cuirassier.webp` | *Wounded Cuirassier Leaving the Field* | Théodore Géricault (1824) | 1814 | Crop 3:4 | [Commons file](https://commons.wikimedia.org/wiki/File:Cuirassier_bless%C3%A9_quittant_le_feu_-_Th%C3%A9odore_G%C3%A9ricault_-_Mus%C3%A9e_du_Louvre_Peintures_INV_4886.jpg) |
| `portraits/portrait-grenadier.webp` | *Guard Grenadier at Eylau* | Édouard Detaille (1912) | 1893 | Crop 3:4 | [Commons file](https://commons.wikimedia.org/wiki/File:Guard_Grenadier_at_Eylau.jpg) |
| `portraits/portrait-officer.webp` | *Portrait of Count Honoré de La Riboisière* | Antoine-Jean Gros (1835) | 1815 | Crop 3:4 | [Commons file](https://commons.wikimedia.org/wiki/File:Gros_-_Portrait_du_comte_Honor%C3%A9_de_La_Riboisi%C3%A8re_(1788-1868).jpg) |

Licence for all of the above: public domain (PD-Art / PD-old-100 or PD-old-auto-expired as tagged on
Commons). Attribution is given as a courtesy.

## Original work (Echelon, released with the project)

| Asset | Where | How it was made |
|---|---|---|
| `textures/parchment.webp`, `parchment-light.webp`, `crimson-leather.webp`, `dark-wood.webp`, `aged-brass.webp` | Material surfaces (`--texture-*` tokens) | Procedural noise, `web/scripts/generate-imperial-textures.py`; dedicated to the public domain (CC0) |
| Echelon crest, ornament rule | `web/src/imperial/Crest.tsx` | Hand-authored SVG: original heraldry (laurel, chevron "echelon" bands, crossed sabres); not a real nation's arms |
| Engraved icon set (sabres, book, regiments, laurel, scroll, cog, telescope, manual, horn, map, flag, seal, home, chevron, close) | `web/src/imperial/Icons.tsx` | Hand-authored SVG on a single 24-unit grid and stroke weight |
| Command table (used by the `wagram` hero) | `web/src/imperial/Scenery.tsx` | Hand-authored SVG decorative layer |
| Velvet drape `scenery/drape.webp` | `web/scripts/build-scenery.py` | Original, procedurally rendered by the script (numpy/Pillow): fold heightfield, velvet sheen, damask, galloon, bullion fringe, tie-back cord and tassels. No source imagery. |
| Lit command table `scenery/owner-table.webp` | `web/scripts/build-scenery.py` | Matte cut-out of the bottom-left props (inkwell, spyglass, map, wax seal) from the owner-supplied concept painting `hero/owner-1920.webp` (same licence and provenance as that painting); identical pixels, drawn above the legibility veil |
| Brass corner pieces, paper edge, fibres | `web/src/command-ui.css` (`--corner-*`, `--paper-edge`, `--paper-fibres`) | Inline SVG data URIs |
| `portraits/portrait-horseman.webp` (Maneuver general) | Research overview dossier | Byte-identical copy of the regiment portrait `web/public/regiments/light.webp`: an original image-generated fictional subject made for Echelon (see `docs/field-command/ASSETS.md`). It replaced a light-ground hand-coloured print so every dossier portrait shares the dark oil ground. |

## Fonts (SIL Open Font License 1.1)

| Family | File | Licence |
|---|---|---|
| Cinzel (display) | `web/public/fonts/cinzel-variable-latin.woff2` | `web/public/fonts/OFL-Cinzel.txt` |
| EB Garamond (text, roman + italic) | `web/public/fonts/eb-garamond-variable-latin.woff2`, `eb-garamond-variable-italic-latin.woff2` | `web/public/fonts/OFL-EBGaramond.txt` |
