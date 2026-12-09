# Echelon trailer audio — assets, licences and provenance

All trailer music is an **original composition** rendered by the code in this
directory from recorded orchestral samples. No commercial soundtrack, no music
library cue, no AI music generator, no choir.

Rendered audio (stems, masters, downloaded SFX) lives **outside git** under
`C:\Users\aksha\Desktop\Echelon-media\audio\` and is reproducible from these scripts
plus the downloads listed below.

## 1. Orchestral samples — VSCO-2 Community Edition

| Field | Value |
|---|---|
| Library | Versilian Studios Chamber Orchestra 2 — Community Edition (VSCO-2 CE) |
| Author | Versilian Studios (Sam Gossner) |
| Source | https://github.com/sgossner/VSCO-2-CE |
| Licence | **CC0-1.0** (public-domain dedication) — https://creativecommons.org/publicdomain/zero/1.0/ |
| Retrieved | 2026-12-09 via `Echelon-media\assets\fetch_vsco.py` (Git LFS media URLs) |
| Local path | `Echelon-media\assets\vsco2ce\` (836 WAV, 44.1 kHz stereo, ~1.1 GB) |

Subset used: Violin/Viola/Cello sections (sustain-vibrato, tremolo, spiccato),
solo contrabass (sustain, spiccato; layered into a section), F horn (sus/stac),
tenor trombone (sus/stac), trumpet (sus/stac), tuba (sus), bassoon, clarinet,
flute, oboe, timpani hits + rolls, marching snare, bass drum, crash/suspended
cymbal, gong (from "VSCO 1 Percussion" inside the same CC0 repository).

CC0 requires no attribution; we credit Versilian Studios anyway.

## 2. Recorded sound effects

See [SFX_SOURCES.md](SFX_SOURCES.md) (compiled by the sfx-sourcing agent; one
row per file: source page, direct URL, author, exact licence, retrieval date,
duration). Only public-domain, CC0 and CC-BY / CC-BY-SA files were accepted;
NC/ND/unclear licences were rejected. CC-BY files require the attribution lines
listed there in the video description / credits.

Which recorded files actually went into a mix: `mix.py` writes
`<name>_sfx_credits.json` next to each final mix (file, author, licence, URL,
attribution, from `raw/manifest.json`). Use that list — not the whole library —
for the credits of a published trailer.

Curation (`sfx.py`): generators draw recorded layers only from curated pools
(`POOLS` + `DEFAULT_MATCH`) using the analysed segments in `raw/selection.json`
(onset/RMS analysis; nobody listened). Excluded by default: the NPS musket
volley with spoken commands, modern-rifle salutes, modern crowd/cheering, and
hour-long field recordings except their selected windows (read partially).

ShareAlike policy: the library contains three CC BY-SA 3.0 files
(`aporee_flags_ulverston_silk`, `aporee_hawick_drum_and_fife`,
`commons_clngre_snare_drum_unmuffled`). ShareAlike could require the whole
trailer to be released under BY-SA, so `sfx.py` never picks BY-SA or NC files
automatically (`restricted_license()`, `ALLOW_RESTRICTED = False`). It filters
them out of `pool()` and `recorded()` and also removes them from `DEFAULT_MATCH`.
`test_audio.py` checks that no real pool contains one. Trailer credits therefore
list only PD / CC0 / CC-BY files.

## 3. Designed (synthesised / processed) layers — original, generated in `sfx.py`

These are produced procedurally from filtered noise and convolution, and are
used to reinforce recordings or fill gaps (e.g. the PD cannon recordings are
16 kHz lo-fi, so a designed sub/crack layer restores the full band):

| Layer | Construction |
|---|---|
| `musket_shot` | priming-pan hiss (bandpassed noise) → high-passed noise crack (2.5 ms decay) + bandpassed muzzle blast + low-passed thump; distance = low-pass + attenuation |
| `volley` | 20–60 `musket_shot`s scattered over ~0.45 s with per-gun pan/distance, outdoor IR tail; recorded musket layered on top when present |
| `cannon` | crack + chest blast + 90 Hz low-passed noise sub boom + rolling rumble, outdoor IR; recorded cannon (high-passed) layered for realism |
| `impact` | low thud + hit transient + 60 dirt-debris granules |
| `sub_boom` | low-passed noise boom under picture hits |
| `whoosh` | white noise through a log-frequency band mask swept in the STFT domain (click-free), swell envelope |
| `hooves` | per-horse 3-beat gallop clops (band-passed + low-passed noise), summed to a rumble; recorded gallop layered when present |
| `wind` | low-passed + whistle-band noise with slow gust modulation; recorded wind layered when present |
| `flags` | band-passed noise gated at an irregular 6–14 Hz flutter + cloth snaps; recorded flag field recording layered when present |
| `campfire` | low roar + Poisson crackles/pops; recorded fire layered when present |
| `outdoor_ir`, `hall_ir` | synthetic impulse responses (decorrelated noise, frequency-dependent decay, early reflections) — no third-party IRs |

## 4. Tools

numpy, scipy, soundfile, pyloudnorm (BS.1770 loudness), imageio-ffmpeg
(ffmpeg `ebur128` cross-check), matplotlib (spectrogram inspection). All
open-source; no paid services, no API keys.

## 5. Verification policy

The authoring agent cannot listen. Every deliverable is verified by analysis
only: integrated loudness (pyloudnorm + ffmpeg ebur128), true peak (4×
oversampled), short-term loudness curve, silence-gap scan and spectrogram
inspection. Reported numbers are measurements, not listening impressions.

Mono compatibility (`mono_check.py`): L/R correlation overall and per band,
side-to-mid ratio, and mono fold-down loudness. Phone speakers are often mono,
so delivery mixes use the mono-safe master (`mix.py --mono-safe`, or a
`"stereo"` key in the events file). It high-passes the side channel at 150 Hz
and lowers it 2.5 dB, leaving the mid (the mono fold-down) unchanged.
`--remaster SUFFIX` re-masters from the saved stems with identical timing.
