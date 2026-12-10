# Echelon trailer SFX — sources and licenses

All files retrieved **2026-12-09** by the `sfx-sourcing` helper for `sound-design` (Operation Imperial, trailers). Only recorded (non-synthesised) sounds under **CC0 / Public Domain (incl. PD Mark, US-federal works) / CC BY / CC BY-SA**, downloadable without login, payment or API keys. NC/ND, "personal use only", "Sampling Plus", GPL and unclear licenses were rejected (see end).

## Layout

- Root: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\` (not in git; large media).
- `<category>\<name>.wav` — conversion to **48 kHz, 24-bit PCM WAV** (channel count preserved; no other processing).
- `<category>\originals\<name>.<ext>` — untouched original download (sha1 in `manifest.json`).
- `manifest.json` — machine-readable version of this document; `selection.json` — analysis-picked clean segments (onsets/peaks/stationary windows; nobody listened); `_analysis.json` — per-file peak/RMS/original rate.
- `_archives\` — cached zip packs from which some files were extracted (zip member noted per file).

> Files whose **original sample rate is ≤ 24 kHz** (≤ 22.05 kHz requested; 24 kHz included as it is also band-limited to 12 kHz) are flagged `LOW-RATE` below. Lowpass them and layer designed highs.

## Counts

| Category | Files |
|---|---|
| musket | 5 |
| cannon | 11 |
| explosions | 15 |
| battle_ambience | 3 |
| crowd | 7 |
| horses | 10 |
| marching | 5 |
| drums | 5 |
| metal_sword | 8 |
| flags_cloth | 4 |
| wind | 6 |
| campfire | 8 |
| night | 10 |
| thunder | 7 |
| **total** | **104** |

Licenses: CC0 1.0 Universal (Public Domain Dedication): 31, Creative Commons Attribution 3.0 (CC BY 3.0): 30, Public Domain Mark 1.0: 13, Public domain (work of the U.S. federal government, NPS): 7, Public domain (as marked on Wikimedia Commons file page): 7, Public Domain (as stated on SoundBible page): 5, Creative Commons Attribution 4.0 (CC BY 4.0): 5, CC BY 3.0: 3, CC BY-SA 3.0: 2, Creative Commons Attribution-ShareAlike 3.0 (CC BY-SA 3.0): 1

## Files

### musket

#### `commons_usarmy_3_volley_salute_rifles.wav` — LOW-RATE (22050 Hz original)
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\musket\commons_usarmy_3_volley_salute_rifles.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\musket\originals\commons_usarmy_3_volley_salute_rifles.ogg` (vorbis, 22050 Hz, mono, fltp, 63 kb/s)
- Source page: https://commons.wikimedia.org/wiki/File:3_Volley_Salute_-_US_Army_Funeral.ogg
- Direct file: https://upload.wikimedia.org/wikipedia/commons/e/ed/3_Volley_Salute_-_US_Army_Funeral.ogg
- Author: United States Army  |  Source: Wikimedia Commons
- License: [Public domain (as marked on Wikimedia Commons file page)](https://commons.wikimedia.org/wiki/File:3_Volley_Salute_-_US_Army_Funeral.ogg)
- Retrieved: 2026-12-09  |  Duration: 30.64 s, peak 0.0 dBFS, RMS -23.3 dBFS
- Description: US Army rifle party firing a three-volley salute (modern rifles, but real outdoor volley timing).
- Attribution: Not required.

#### `nps_musket_volley_commands_minuteman.wav`
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\musket\nps_musket_volley_commands_minuteman.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\musket\originals\nps_musket_volley_commands_minuteman.mp3` (mp3 (mp3float), 44100 Hz, mono, fltp, 128 kb/s)
- Source page: https://www.nps.gov/subjects/sound/sounds-musket.htm
- Direct file: https://www.nps.gov/nps-audiovideo/legacy/mp3/nri/avElement/nri-MusketFireMIMA.mp3
- Author: National Park Service (NPS)  |  Source: NPS Sound Gallery
- License: [Public domain (work of the U.S. federal government, NPS)](https://www.nps.gov/aboutus/disclaimer.htm)
- Retrieved: 2026-12-09  |  Duration: 5.78 s, peak -0.2 dBFS, RMS -19.8 dBFS
- Description: Musket demonstration, Minute Man NHP (MA): officer calls 'make ready, pre-sent, fire!' then muskets fire (volley).
- Attribution: Not required. Courtesy credit: 'NPS / Natural Sounds and Night Skies Division'.

#### `oga_kurt_black_powder_shots.wav`
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\musket\oga_kurt_black_powder_shots.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\musket\originals\oga_kurt_black_powder_shots.wav` (pcm_s16le ([1][0][0][0] / 0x0001), 96000 Hz, stereo, s16, 3072 kb/s)
- Source page: https://opengameart.org/content/gunshots
- Direct file: https://opengameart.org/sites/default/files/Black%20Powder.wav
- Author: kurt  |  Source: OpenGameArt.org
- License: [CC0 1.0 Universal (Public Domain Dedication)](https://creativecommons.org/publicdomain/zero/1.0/)
- Retrieved: 2026-12-09  |  Duration: 4.02 s, peak 0.0 dBFS, RMS -26.7 dBFS
- Description: Black-powder firearm shots (multiple shots, some echo), outdoor recording.
- Attribution: Not required.

#### `oga_rubberduck_short_bang_shot_01.wav`
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\musket\oga_rubberduck_short_bang_shot_01.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\musket\originals\oga_rubberduck_short_bang_shot_01.ogg` (vorbis, 48000 Hz, stereo, fltp, 499 kb/s)
- Source page: https://opengameart.org/content/25-cc0-bang-firework-sfx
- Direct file: https://opengameart.org/sites/default/files/25-CC0-bang-sfx.zip → member `shot_01.ogg`
- Author: rubberduck  |  Source: OpenGameArt.org
- License: [CC0 1.0 Universal (Public Domain Dedication)](https://creativecommons.org/publicdomain/zero/1.0/)
- Retrieved: 2026-12-09  |  Duration: 0.46 s, peak -2.0 dBFS, RMS -25.9 dBFS
- Description: Short recorded firework bang, usable as gunshot layer.
- Attribution: Not required.

#### `sb913_musket_fire_civil_war_reenactment.wav`
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\musket\sb913_musket_fire_civil_war_reenactment.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\musket\originals\sb913_musket_fire_civil_war_reenactment.wav` (pcm_s16le ([1][0][0][0] / 0x0001), 44100 Hz, mono, s16, 705 kb/s)
- Source page: https://soundbible.com/913-Musket-Fire.html
- Direct file: https://soundbible.com/grab.php?id=913&type=wav
- Author: nps (National Park Service recording, uploaded to SoundBible.com)  |  Source: SoundBible.com
- License: [Public Domain (as stated on SoundBible page)](https://soundbible.com/913-Musket-Fire.html)
- Retrieved: 2026-12-09  |  Duration: 5.72 s, peak -0.1 dBFS, RMS -19.7 dBFS
- Description: Musket fire at a civil war reenactment (black-powder muskets, outdoor).
- Attribution: Not required.

### cannon

#### `aporee_gianicolo_noon_cannon_rome.wav`
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\cannon\aporee_gianicolo_noon_cannon_rome.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\cannon\originals\aporee_gianicolo_noon_cannon_rome.ogg` (vorbis, 48000 Hz, stereo, fltp, 96 kb/s)
- Source page: https://archive.org/details/aporee_24933_28927
- Direct file: https://archive.org/download/aporee_24933_28927/cannin.ogg
- Author: maciej janasik  |  Source: archive.org (Radio Aporee ::: maps)
- License: [Public Domain Mark 1.0](https://creativecommons.org/publicdomain/mark/1.0/)
- Retrieved: 2026-12-09  |  Duration: 240.03 s, peak 0.0 dBFS, RMS -32.3 dBFS
- Description: Real ceremonial cannon shot (daily noon gun), single very loud report at ~2:44 then echo across Rome and bells; city ambience before (240 s)
- Attribution: "Rome, Janiculum - cannon fire at Gianicolo hill" by maciej janasik (Radio Aporee / archive.org) - Public Domain Mark (credit appreciated, not required)

#### `aporee_kootwijk_distant_artillery_forest.wav`
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\cannon\aporee_kootwijk_distant_artillery_forest.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\cannon\originals\aporee_kootwijk_distant_artillery_forest.flac` (flac, 44100 Hz, stereo, s32 (24 bit))
- Source page: https://archive.org/details/aporee_66300_76660
- Direct file: https://archive.org/download/aporee_66300_76660/GunfireatKootwijkBarneveld040620021430521560775766968.flac
- Author: stuartfisher60  |  Source: archive.org (Radio Aporee ::: maps)
- License: [Public Domain Mark 1.0](https://creativecommons.org/publicdomain/mark/1.0/)
- Retrieved: 2026-12-09  |  Duration: 136.34 s, peak -3.1 dBFS, RMS -31.9 dBFS
- Description: Distant (modern) artillery fire from an army range heard from a forest, chaffinches singing (136 s)
- Attribution: "Gunfire at Kootwijk" by stuartfisher60 (Radio Aporee / archive.org) - Public Domain Mark (credit appreciated, not required)

#### `aporee_nyhavn_salute_cannons_distant.wav`
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\cannon\aporee_nyhavn_salute_cannons_distant.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\cannon\originals\aporee_nyhavn_salute_cannons_distant.ogg` (vorbis, 44100 Hz, stereo, fltp, 96 kb/s)
- Source page: https://archive.org/details/aporee_41239_47055
- Direct file: https://archive.org/download/aporee_41239_47055/Aporee170416001Cannonsandslidingbridge.ogg
- Author: Benjamin Trimoreau  |  Source: archive.org (Radio Aporee ::: maps)
- License: [Public Domain Mark 1.0](https://creativecommons.org/publicdomain/mark/1.0/)
- Retrieved: 2026-12-09  |  Duration: 269.14 s, peak -0.1 dBFS, RMS -29.8 dBFS
- Description: Real salute cannons firing at slow regular rate in the background (distant), Copenhagen; foreground footsteps, bicycles, tourist voices, boat at end (269 s)
- Attribution: "Nyhavn - Cannon shooting and sliding bridge" by Benjamin Trimoreau (Radio Aporee / archive.org) - Public Domain Mark (credit appreciated, not required)

#### `nps_cannon_fire_fort_mchenry.wav` — LOW-RATE (16000 Hz original)
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\cannon\nps_cannon_fire_fort_mchenry.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\cannon\originals\nps_cannon_fire_fort_mchenry.mp3` (mp3 (mp3float), 16000 Hz, mono, fltp, 32 kb/s)
- Source page: https://www.nps.gov/subjects/sound/sounds-cannon.htm
- Direct file: https://www.nps.gov/nps-audiovideo/legacy/mp3/nri/avElement/nri-cannon.mp3
- Author: National Park Service (NPS) Natural Sounds and Night Skies Division  |  Source: NPS Sound Gallery
- License: [Public domain (work of the U.S. federal government, NPS)](https://www.nps.gov/aboutus/disclaimer.htm)
- Retrieved: 2026-12-09  |  Duration: 2.73 s, peak 0.0 dBFS, RMS -18.4 dBFS
- Description: Cannon fire demonstration (historic muzzle-loading gun), loud boom with outdoor tail.
- Attribution: Not required. Courtesy credit: 'NPS / Natural Sounds and Night Skies Division'.

#### `oga_rubberduck_cannon_like_bang_01.wav`
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\cannon\oga_rubberduck_cannon_like_bang_01.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\cannon\originals\oga_rubberduck_cannon_like_bang_01.ogg` (vorbis, 48000 Hz, stereo, fltp, 499 kb/s)
- Source page: https://opengameart.org/content/25-cc0-bang-firework-sfx
- Direct file: https://opengameart.org/sites/default/files/25-CC0-bang-sfx.zip → member `cannon_01.ogg`
- Author: rubberduck  |  Source: OpenGameArt.org
- License: [CC0 1.0 Universal (Public Domain Dedication)](https://creativecommons.org/publicdomain/zero/1.0/)
- Retrieved: 2026-12-09  |  Duration: 1.24 s, peak 0.0 dBFS, RMS -23.1 dBFS
- Description: Recorded firework 'cannon'-type bang (cannon-like boom).
- Attribution: Not required.

#### `oga_rubberduck_cannon_like_bang_02.wav`
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\cannon\oga_rubberduck_cannon_like_bang_02.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\cannon\originals\oga_rubberduck_cannon_like_bang_02.ogg` (vorbis, 48000 Hz, stereo, fltp, 499 kb/s)
- Source page: https://opengameart.org/content/25-cc0-bang-firework-sfx
- Direct file: https://opengameart.org/sites/default/files/25-CC0-bang-sfx.zip → member `cannon_02.ogg`
- Author: rubberduck  |  Source: OpenGameArt.org
- License: [CC0 1.0 Universal (Public Domain Dedication)](https://creativecommons.org/publicdomain/zero/1.0/)
- Retrieved: 2026-12-09  |  Duration: 1.8 s, peak -0.0 dBFS, RMS -22.7 dBFS
- Description: Recorded firework 'cannon'-type bang (cannon-like boom).
- Attribution: Not required.

#### `oga_rubberduck_cannon_like_bang_04.wav`
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\cannon\oga_rubberduck_cannon_like_bang_04.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\cannon\originals\oga_rubberduck_cannon_like_bang_04.ogg` (vorbis, 48000 Hz, stereo, fltp, 499 kb/s)
- Source page: https://opengameart.org/content/25-cc0-bang-firework-sfx
- Direct file: https://opengameart.org/sites/default/files/25-CC0-bang-sfx.zip → member `cannon_04.ogg`
- Author: rubberduck  |  Source: OpenGameArt.org
- License: [CC0 1.0 Universal (Public Domain Dedication)](https://creativecommons.org/publicdomain/zero/1.0/)
- Retrieved: 2026-12-09  |  Duration: 0.92 s, peak -0.0 dBFS, RMS -24.0 dBFS
- Description: Recorded firework 'cannon'-type bang (cannon-like boom).
- Attribution: Not required.

#### `oga_thimras_cannon_fire_0.wav`
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\cannon\oga_thimras_cannon_fire_0.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\cannon\originals\oga_thimras_cannon_fire_0.ogg` (vorbis, 48000 Hz, stereo, fltp, 499 kb/s)
- Source page: https://opengameart.org/content/cannon-fire
- Direct file: https://opengameart.org/sites/default/files/cannon_fire_0.ogg
- Author: Thimras  |  Source: OpenGameArt.org
- License: [CC0 1.0 Universal (Public Domain Dedication)](https://creativecommons.org/publicdomain/zero/1.0/)
- Retrieved: 2026-12-09  |  Duration: 3.58 s, peak 0.0 dBFS, RMS -21.6 dBFS
- Description: A cannon (ship or otherwise) firing.
- Attribution: Not required.

#### `oga_thimras_cannon_fire_1.wav`
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\cannon\oga_thimras_cannon_fire_1.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\cannon\originals\oga_thimras_cannon_fire_1.ogg` (vorbis, 48000 Hz, stereo, fltp, 499 kb/s)
- Source page: https://opengameart.org/content/battle-at-sea
- Direct file: https://opengameart.org/sites/default/files/cannon_fire_1.ogg
- Author: Thimras  |  Source: OpenGameArt.org
- License: [CC0 1.0 Universal (Public Domain Dedication)](https://creativecommons.org/publicdomain/zero/1.0/)
- Retrieved: 2026-12-09  |  Duration: 3.58 s, peak 0.0 dBFS, RMS -21.6 dBFS
- Description: Naval cannon firing (battle at sea set).
- Attribution: Not required.

#### `oga_thimras_cannon_miss_splash_1.wav`
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\cannon\oga_thimras_cannon_miss_splash_1.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\cannon\originals\oga_thimras_cannon_miss_splash_1.ogg` (vorbis, 48000 Hz, stereo, fltp, 499 kb/s)
- Source page: https://opengameart.org/content/battle-at-sea
- Direct file: https://opengameart.org/sites/default/files/cannon_miss_1.ogg
- Author: Thimras  |  Source: OpenGameArt.org
- License: [CC0 1.0 Universal (Public Domain Dedication)](https://creativecommons.org/publicdomain/zero/1.0/)
- Retrieved: 2026-12-09  |  Duration: 1.65 s, peak -0.5 dBFS, RMS -20.2 dBFS
- Description: Cannon fire with ball missing and splashing into the sea.
- Attribution: Not required.

#### `sb909_cannon_blast.wav` — LOW-RATE (16000 Hz original)
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\cannon\sb909_cannon_blast.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\cannon\originals\sb909_cannon_blast.wav` (pcm_s16le ([1][0][0][0] / 0x0001), 16000 Hz, mono, s16, 256 kb/s)
- Source page: https://soundbible.com/909-Cannon.html
- Direct file: https://soundbible.com/grab.php?id=909&type=wav
- Author: nps.gov (National Park Service recording, uploaded to SoundBible.com)  |  Source: SoundBible.com
- License: [Public Domain (as stated on SoundBible page)](https://soundbible.com/909-Cannon.html)
- Retrieved: 2026-12-09  |  Duration: 2.59 s, peak 0.0 dBFS, RMS -18.1 dBFS
- Description: Single cannon blast (historic cannon).
- Attribution: Not required.

### explosions

#### `commons_ezwa_fireworks_distance_1_distant_booms.wav`
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\explosions\commons_ezwa_fireworks_distance_1_distant_booms.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\explosions\originals\commons_ezwa_fireworks_distance_1_distant_booms.ogg` (vorbis, 44100 Hz, mono, fltp, 140 kb/s)
- Source page: https://commons.wikimedia.org/wiki/File:Fireworks_in_distance_1.ogg
- Direct file: https://upload.wikimedia.org/wikipedia/commons/5/5c/Fireworks_in_distance_1.ogg
- Author: ezwa  |  Source: Wikimedia Commons
- License: [Public domain (as marked on Wikimedia Commons file page)](https://commons.wikimedia.org/wiki/File:Fireworks_in_distance_1.ogg)
- Retrieved: 2026-12-09  |  Duration: 66.69 s, peak -9.4 dBFS, RMS -42.4 dBFS
- Description: Fireworks heard from a distance (distant booms/crackle, 1:07) - stand-in for distant artillery rumble.
- Attribution: Not required.

#### `commons_ezwa_fireworks_distance_3_distant_booms.wav`
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\explosions\commons_ezwa_fireworks_distance_3_distant_booms.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\explosions\originals\commons_ezwa_fireworks_distance_3_distant_booms.ogg` (vorbis, 44100 Hz, mono, fltp, 140 kb/s)
- Source page: https://commons.wikimedia.org/wiki/File:Fireworks_in_distance_3.ogg
- Direct file: https://upload.wikimedia.org/wikipedia/commons/2/24/Fireworks_in_distance_3.ogg
- Author: ezwa  |  Source: Wikimedia Commons
- License: [Public domain (as marked on Wikimedia Commons file page)](https://commons.wikimedia.org/wiki/File:Fireworks_in_distance_3.ogg)
- Retrieved: 2026-12-09  |  Duration: 46.13 s, peak -7.6 dBFS, RMS -41.2 dBFS
- Description: Fireworks heard from a distance (distant booms, some hiss, 0:46).
- Attribution: Not required.

#### `commons_fg2_explosion_ls100155_single.wav`
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\explosions\commons_fg2_explosion_ls100155_single.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\explosions\originals\commons_fg2_explosion_ls100155_single.ogg` (vorbis, 44100 Hz, stereo, fltp, 160 kb/s)
- Source page: https://commons.wikimedia.org/wiki/File:Explosion-LS100155.ogg
- Direct file: https://upload.wikimedia.org/wikipedia/commons/b/b9/Explosion-LS100155.ogg
- Author: Fg2  |  Source: Wikimedia Commons
- License: [Public domain (as marked on Wikimedia Commons file page)](https://commons.wikimedia.org/wiki/File:Explosion-LS100155.ogg)
- Retrieved: 2026-12-09  |  Duration: 1.57 s, peak 0.0 dBFS, RMS -19.1 dBFS
- Description: Single explosion.
- Attribution: Not required.

#### `commons_fg2_explosions_ls100152.wav`
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\explosions\commons_fg2_explosions_ls100152.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\explosions\originals\commons_fg2_explosions_ls100152.ogg` (vorbis, 44100 Hz, stereo, fltp, 160 kb/s)
- Source page: https://commons.wikimedia.org/wiki/File:Explosions-LS100152.ogg
- Direct file: https://upload.wikimedia.org/wikipedia/commons/e/e9/Explosions-LS100152.ogg
- Author: Fg2  |  Source: Wikimedia Commons
- License: [Public domain (as marked on Wikimedia Commons file page)](https://commons.wikimedia.org/wiki/File:Explosions-LS100152.ogg)
- Retrieved: 2026-12-09  |  Duration: 7.05 s, peak 0.0 dBFS, RMS -19.7 dBFS
- Description: Several explosions.
- Attribution: Not required.

#### `commons_fg2_explosions_ls100155.wav`
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\explosions\commons_fg2_explosions_ls100155.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\explosions\originals\commons_fg2_explosions_ls100155.ogg` (vorbis, 44100 Hz, stereo, fltp, 160 kb/s)
- Source page: https://commons.wikimedia.org/wiki/File:Explosions-LS100155.ogg
- Direct file: https://upload.wikimedia.org/wikipedia/commons/3/31/Explosions-LS100155.ogg
- Author: Fg2  |  Source: Wikimedia Commons
- License: [Public domain (as marked on Wikimedia Commons file page)](https://commons.wikimedia.org/wiki/File:Explosions-LS100155.ogg)
- Retrieved: 2026-12-09  |  Duration: 10.0 s, peak 0.0 dBFS, RMS -18.0 dBFS
- Description: Several explosions.
- Attribution: Not required.

#### `oga_pauliuw_explosion_far.wav`
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\explosions\oga_pauliuw_explosion_far.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\explosions\originals\oga_pauliuw_explosion_far.mp3` (mp3 (mp3float), 48000 Hz, stereo, fltp, 320 kb/s)
- Source page: https://opengameart.org/content/explosion-somewhere-far
- Direct file: https://opengameart.org/sites/default/files/explosion_somewhere_far.mp3
- Author: pauliuw  |  Source: OpenGameArt.org
- License: [CC0 1.0 Universal (Public Domain Dedication)](https://creativecommons.org/publicdomain/zero/1.0/)
- Retrieved: 2026-12-09  |  Duration: 2.96 s, peak -9.8 dBFS, RMS -24.4 dBFS
- Description: Distant explosion.
- Attribution: Not required.

#### `oga_rubberduck_bang_01.wav`
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\explosions\oga_rubberduck_bang_01.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\explosions\originals\oga_rubberduck_bang_01.ogg` (vorbis, 48000 Hz, stereo, fltp, 499 kb/s)
- Source page: https://opengameart.org/content/25-cc0-bang-firework-sfx
- Direct file: https://opengameart.org/sites/default/files/25-CC0-bang-sfx.zip → member `bang_01.ogg`
- Author: rubberduck  |  Source: OpenGameArt.org
- License: [CC0 1.0 Universal (Public Domain Dedication)](https://creativecommons.org/publicdomain/zero/1.0/)
- Retrieved: 2026-12-09  |  Duration: 1.03 s, peak 0.0 dBFS, RMS -21.7 dBFS
- Description: Recorded firework bang/explosion.
- Attribution: Not required.

#### `oga_rubberduck_bang_04.wav`
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\explosions\oga_rubberduck_bang_04.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\explosions\originals\oga_rubberduck_bang_04.ogg` (vorbis, 48000 Hz, stereo, fltp, 499 kb/s)
- Source page: https://opengameart.org/content/25-cc0-bang-firework-sfx
- Direct file: https://opengameart.org/sites/default/files/25-CC0-bang-sfx.zip → member `bang_04.ogg`
- Author: rubberduck  |  Source: OpenGameArt.org
- License: [CC0 1.0 Universal (Public Domain Dedication)](https://creativecommons.org/publicdomain/zero/1.0/)
- Retrieved: 2026-12-09  |  Duration: 1.09 s, peak -1.6 dBFS, RMS -28.1 dBFS
- Description: Recorded firework bang/explosion.
- Attribution: Not required.

#### `oga_thimras_cannon_hit_1.wav`
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\explosions\oga_thimras_cannon_hit_1.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\explosions\originals\oga_thimras_cannon_hit_1.ogg` (vorbis, 48000 Hz, stereo, fltp, 499 kb/s)
- Source page: https://opengameart.org/content/battle-at-sea
- Direct file: https://opengameart.org/sites/default/files/cannon_hit_1.ogg
- Author: Thimras  |  Source: OpenGameArt.org
- License: [CC0 1.0 Universal (Public Domain Dedication)](https://creativecommons.org/publicdomain/zero/1.0/)
- Retrieved: 2026-12-09  |  Duration: 4.94 s, peak 0.0 dBFS, RMS -15.5 dBFS
- Description: Cannonball hit bursting ship deck, explosion.
- Attribution: Not required.

#### `oga_thimras_cannon_hit_wall_0.wav`
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\explosions\oga_thimras_cannon_hit_wall_0.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\explosions\originals\oga_thimras_cannon_hit_wall_0.ogg` (vorbis, 48000 Hz, stereo, fltp, 499 kb/s)
- Source page: https://opengameart.org/content/cannon-hit-wall
- Direct file: https://opengameart.org/sites/default/files/cannon_hit_wall_0.ogg
- Author: Thimras  |  Source: OpenGameArt.org
- License: [CC0 1.0 Universal (Public Domain Dedication)](https://creativecommons.org/publicdomain/zero/1.0/)
- Retrieved: 2026-12-09  |  Duration: 3.01 s, peak -0.9 dBFS, RMS -21.1 dBFS
- Description: Cannonball smashes into castle/fort wall, slides off, splash.
- Attribution: Not required.

#### `oga_thimras_cannon_hit_wall_no_splash.wav`
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\explosions\oga_thimras_cannon_hit_wall_no_splash.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\explosions\originals\oga_thimras_cannon_hit_wall_no_splash.ogg` (vorbis, 48000 Hz, stereo, fltp, 499 kb/s)
- Source page: https://opengameart.org/content/battle-at-sea
- Direct file: https://opengameart.org/sites/default/files/cannon_hit_wall_no_splash.ogg
- Author: Thimras  |  Source: OpenGameArt.org
- License: [CC0 1.0 Universal (Public Domain Dedication)](https://creativecommons.org/publicdomain/zero/1.0/)
- Retrieved: 2026-12-09  |  Duration: 1.64 s, peak -0.9 dBFS, RMS -21.3 dBFS
- Description: Cannonball smashing into stone/mortar wall, crumbling, no splash.
- Attribution: Not required.

#### `oga_thimras_ship_destroyed_powder_explosion.wav`
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\explosions\oga_thimras_ship_destroyed_powder_explosion.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\explosions\originals\oga_thimras_ship_destroyed_powder_explosion.ogg` (vorbis, 48000 Hz, stereo, fltp, 499 kb/s)
- Source page: https://opengameart.org/content/battle-at-sea
- Direct file: https://opengameart.org/sites/default/files/ship_destroyed_1.ogg
- Author: Thimras  |  Source: OpenGameArt.org
- License: [CC0 1.0 Universal (Public Domain Dedication)](https://creativecommons.org/publicdomain/zero/1.0/)
- Retrieved: 2026-12-09  |  Duration: 18.54 s, peak 0.0 dBFS, RMS -16.0 dBFS
- Description: Ship destruction with exploding powder reserves.
- Attribution: Not required.

#### `sb1234_bomb_bass_heavy.wav` — ATTRIBUTION REQUIRED
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\explosions\sb1234_bomb_bass_heavy.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\explosions\originals\sb1234_bomb_bass_heavy.wav` (pcm_s16le ([1][0][0][0] / 0x0001), 44100 Hz, stereo, s16, 1411 kb/s)
- Source page: https://soundbible.com/1234-Bomb.html
- Direct file: https://soundbible.com/grab.php?id=1234&type=wav
- Author: Mike Koenig  |  Source: SoundBible.com
- License: [Creative Commons Attribution 3.0 (CC BY 3.0)](https://creativecommons.org/licenses/by/3.0/)
- Retrieved: 2026-12-09  |  Duration: 1.65 s, peak 0.0 dBFS, RMS -8.6 dBFS
- Description: Simple loud bass heavy bomb explosion sound effect. Awesome for war, or a battle sequence.
- Attribution: "Bomb" by Mike Koenig (SoundBible.com), CC BY 3.0

#### `sb537_mortar_blast_2x.wav` — ATTRIBUTION REQUIRED
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\explosions\sb537_mortar_blast_2x.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\explosions\originals\sb537_mortar_blast_2x.wav` (pcm_s16le ([1][0][0][0] / 0x0001), 48000 Hz, stereo, s16, 1536 kb/s)
- Source page: https://soundbible.com/537-Mortar-Blast.html
- Direct file: https://soundbible.com/grab.php?id=537&type=wav
- Author: Mike Koenig  |  Source: SoundBible.com
- License: [Creative Commons Attribution 3.0 (CC BY 3.0)](https://creativecommons.org/licenses/by/3.0/)
- Retrieved: 2026-12-09  |  Duration: 4.47 s, peak -3.0 dBFS, RMS -20.9 dBFS
- Description: Sound of mortar blast hitting 2x in stereo. One on left and the other on the right further away. Great for battle or war scenes.
- Attribution: "Mortar Blast" by Mike Koenig (SoundBible.com), CC BY 3.0

#### `sb538_blast.wav` — ATTRIBUTION REQUIRED
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\explosions\sb538_blast.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\explosions\originals\sb538_blast.wav` (pcm_s16le ([1][0][0][0] / 0x0001), 48000 Hz, stereo, s16, 1536 kb/s)
- Source page: https://soundbible.com/538-Blast.html
- Direct file: https://soundbible.com/grab.php?id=538&type=wav
- Author: Mike Koenig  |  Source: SoundBible.com
- License: [Creative Commons Attribution 3.0 (CC BY 3.0)](https://creativecommons.org/licenses/by/3.0/)
- Retrieved: 2026-12-09  |  Duration: 2.17 s, peak -3.1 dBFS, RMS -19.7 dBFS
- Description: A great explosion or blast sound for a movie or game sound effect. One large blast of great sound quality.
- Attribution: "Blast" by Mike Koenig (SoundBible.com), CC BY 3.0

### battle_ambience

#### `aporee_napoleonic_battle_reenactment_lidzbark_part1.wav`
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\battle_ambience\aporee_napoleonic_battle_reenactment_lidzbark_part1.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\battle_ambience\originals\aporee_napoleonic_battle_reenactment_lidzbark_part1.mp3` (mp3 (mp3float), 48000 Hz, stereo, fltp, 239 kb/s, start 0.023021)
- Source page: https://archive.org/details/aporee_23469_27286
- Direct file: https://archive.org/download/aporee_23469_27286/LidzbarkWarminskiBitwa20140607a.mp3
- Author: Michał Biedziuk  |  Source: archive.org (Radio Aporee ::: maps)
- License: [Public Domain Mark 1.0](https://creativecommons.org/publicdomain/mark/1.0/)
- Retrieved: 2026-12-09  |  Duration: 662.45 s, peak -1.5 dBFS, RMS -35.0 dBFS
- Description: Napoleonic battle re-enactment (1807 East Prussia campaign) at Lidzbark Warmiński castle: black-powder musket volleys, cannon, drums, commands; spectators/PA likely present (662 s)
- Attribution: "Lidzbark Warmiński, Bishops Castle, Battle - Napoleon's battle (part 1)" by Michał Biedziuk (Radio Aporee / archive.org) - Public Domain Mark (credit appreciated, not required)

#### `aporee_napoleonic_battle_reenactment_lidzbark_part2.wav`
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\battle_ambience\aporee_napoleonic_battle_reenactment_lidzbark_part2.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\battle_ambience\originals\aporee_napoleonic_battle_reenactment_lidzbark_part2.mp3` (mp3 (mp3float), 48000 Hz, stereo, fltp, 239 kb/s, start 0.023021)
- Source page: https://archive.org/details/aporee_23470_27287
- Direct file: https://archive.org/download/aporee_23470_27287/LidzbarkWarminskiBitwa20140607b.mp3
- Author: Michał Biedziuk  |  Source: archive.org (Radio Aporee ::: maps)
- License: [Public Domain Mark 1.0](https://creativecommons.org/publicdomain/mark/1.0/)
- Retrieved: 2026-12-09  |  Duration: 427.69 s, peak -2.9 dBFS, RMS -35.2 dBFS
- Description: Napoleonic battle re-enactment, part 2: musket volleys, cannon, drums, commands; spectators/PA likely present (428 s)
- Attribution: "Lidzbark Warmiński, Bishops Castle, Battle - Napoleon's battle (part 2)" by Michał Biedziuk (Radio Aporee / archive.org) - Public Domain Mark (credit appreciated, not required)

#### `nps_battle_reenactment_yelling_gunfire.wav`
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\battle_ambience\nps_battle_reenactment_yelling_gunfire.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\battle_ambience\originals\nps_battle_reenactment_yelling_gunfire.mp3` (mp3 (mp3float), 44100 Hz, mono, fltp, 128 kb/s)
- Source page: https://www.nps.gov/subjects/sound/sounds-battle.htm
- Direct file: https://www.nps.gov/nps-audiovideo/legacy/mp3/nri/avElement/nri-battlesounds.mp3
- Author: National Park Service (NPS) Natural Sounds and Night Skies Division  |  Source: NPS Sound Gallery
- License: [Public domain (work of the U.S. federal government, NPS)](https://www.nps.gov/aboutus/disclaimer.htm)
- Retrieved: 2026-12-09  |  Duration: 5.34 s, peak -0.1 dBFS, RMS -13.4 dBFS
- Description: Battle re-enactment (page photo: Battle of Cedar Creek reenactment): men yelling, musketry, cannon/explosions.
- Attribution: Not required. Courtesy credit: 'NPS / Natural Sounds and Night Skies Division'.

### crowd

#### `aporee_soldiers_running_cries_taipei.wav`
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\crowd\aporee_soldiers_running_cries_taipei.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\crowd\originals\aporee_soldiers_running_cries_taipei.ogg` (vorbis, 48000 Hz, stereo, fltp, 96 kb/s)
- Source page: https://archive.org/details/aporee_17011_19808
- Direct file: https://archive.org/download/aporee_17011_19808/SoundMap2012070311.ogg
- Author: Wu,Tsan-Cheng  |  Source: archive.org (Radio Aporee ::: maps)
- License: [Public Domain Mark 1.0](https://creativecommons.org/publicdomain/mark/1.0/)
- Retrieved: 2026-12-09  |  Duration: 98.06 s, peak -0.1 dBFS, RMS -20.9 dBFS
- Description: Modern soldiers running in formation with rhythmic shouted cadence/cries, binaural (98 s); Mandarin voices
- Attribution: "wugu, New Taipei City - Soldiers running cries" by Wu,Tsan-Cheng (Radio Aporee / archive.org) - Public Domain Mark (credit appreciated, not required)

#### `gq_crowd_ambience_cheering.wav` — ATTRIBUTION REQUIRED
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\crowd\gq_crowd_ambience_cheering.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\crowd\originals\gq_crowd_ambience_cheering.mp3` (mp3 (mp3float), 48000 Hz, stereo, fltp, 320 kb/s, start 0.023021)
- Source page: https://opengameart.org/content/free-crowd-cheering-sounds
- Direct file: https://opengameart.org/sites/default/files/gregor_quendel_-_free_crowd_cheering_sounds_-_mp3.zip → member `Gregor Quendel - Free Crowd Cheering Sounds - MP3/Gregor Quendel - Crowd Cheering Sounds - 09 - Ambience and cheering.mp3`
- Author: Gregor Quendel  |  Source: OpenGameArt.org
- License: [Creative Commons Attribution 4.0 (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/)
- Retrieved: 2026-12-09  |  Duration: 38.0 s, peak -2.9 dBFS, RMS -22.0 dBFS
- Description: Large crowd ambience with cheering swells.
- Attribution: "Free Crowd Cheering Sounds" by Gregor Quendel (OpenGameArt.org), CC BY 4.0

#### `gq_crowd_strong_cheering.wav` — ATTRIBUTION REQUIRED
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\crowd\gq_crowd_strong_cheering.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\crowd\originals\gq_crowd_strong_cheering.mp3` (mp3 (mp3float), 48000 Hz, stereo, fltp, 320 kb/s, start 0.023021)
- Source page: https://opengameart.org/content/free-crowd-cheering-sounds
- Direct file: https://opengameart.org/sites/default/files/gregor_quendel_-_free_crowd_cheering_sounds_-_mp3.zip → member `Gregor Quendel - Free Crowd Cheering Sounds - MP3/Gregor Quendel - Crowd Cheering Sounds - 03 - Strong cheering - I.mp3`
- Author: Gregor Quendel  |  Source: OpenGameArt.org
- License: [Creative Commons Attribution 4.0 (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/)
- Retrieved: 2026-12-09  |  Duration: 25.0 s, peak -2.9 dBFS, RMS -17.5 dBFS
- Description: Large crowd strong cheering.
- Attribution: "Free Crowd Cheering Sounds" by Gregor Quendel (OpenGameArt.org), CC BY 4.0

#### `gq_crowd_strong_rhythmic_cheering.wav` — ATTRIBUTION REQUIRED
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\crowd\gq_crowd_strong_rhythmic_cheering.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\crowd\originals\gq_crowd_strong_rhythmic_cheering.mp3` (mp3 (mp3float), 48000 Hz, stereo, fltp, 320 kb/s, start 0.023021)
- Source page: https://opengameart.org/content/free-crowd-cheering-sounds
- Direct file: https://opengameart.org/sites/default/files/gregor_quendel_-_free_crowd_cheering_sounds_-_mp3.zip → member `Gregor Quendel - Free Crowd Cheering Sounds - MP3/Gregor Quendel - Crowd Cheering Sounds - 01 - Strong cheering and strong rhythmic cheering.mp3`
- Author: Gregor Quendel  |  Source: OpenGameArt.org
- License: [Creative Commons Attribution 4.0 (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/)
- Retrieved: 2026-12-09  |  Duration: 40.0 s, peak -2.9 dBFS, RMS -18.6 dBFS
- Description: Large crowd: strong cheering with strong rhythmic chant-like cheering (usable as army 'hurrah' layer).
- Attribution: "Free Crowd Cheering Sounds" by Gregor Quendel (OpenGameArt.org), CC BY 4.0

#### `oga_starninjas_crowd_shouting.wav`
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\crowd\oga_starninjas_crowd_shouting.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\crowd\originals\oga_starninjas_crowd_shouting.ogg` (vorbis, 44100 Hz, stereo, fltp, 112 kb/s)
- Source page: https://opengameart.org/content/crowd-shoutingspeaking-ambience
- Direct file: https://opengameart.org/sites/default/files/crowd_shouting_0.ogg
- Author: StarNinjas  |  Source: OpenGameArt.org
- License: [CC0 1.0 Universal (Public Domain Dedication)](https://creativecommons.org/publicdomain/zero/1.0/)
- Retrieved: 2026-12-09  |  Duration: 27.38 s, peak -6.6 dBFS, RMS -17.3 dBFS
- Description: Voices shouting/speaking layered to sound like a protesting crowd or army.
- Attribution: Not required.

#### `sb1700_crowd_cheer_5s.wav` — ATTRIBUTION REQUIRED
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\crowd\sb1700_crowd_cheer_5s.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\crowd\originals\sb1700_crowd_cheer_5s.wav` (pcm_s16le ([1][0][0][0] / 0x0001), 44100 Hz, stereo, s16, 1411 kb/s)
- Source page: https://soundbible.com/1700-5-Sec-Crowd-Cheer.html
- Direct file: https://soundbible.com/grab.php?id=1700&type=wav
- Author: Mike Koenig  |  Source: SoundBible.com
- License: [Creative Commons Attribution 3.0 (CC BY 3.0)](https://creativecommons.org/licenses/by/3.0/)
- Retrieved: 2026-12-09  |  Duration: 5.37 s, peak -0.0 dBFS, RMS -17.0 dBFS
- Description: Crowd cheering loud n clear for 5 seconds or a little more.
- Attribution: "5 Sec Crowd Cheer" by Mike Koenig (SoundBible.com), CC BY 3.0

#### `sb654_crowd_boo_heckles_large.wav` — ATTRIBUTION REQUIRED
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\crowd\sb654_crowd_boo_heckles_large.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\crowd\originals\sb654_crowd_boo_heckles_large.wav` (pcm_s16le ([1][0][0][0] / 0x0001), 48000 Hz, stereo, s16, 1536 kb/s)
- Source page: https://soundbible.com/654-Crowd-Boo-And-Heckles.html
- Direct file: https://soundbible.com/grab.php?id=654&type=wav
- Author: Mike Koenig  |  Source: SoundBible.com
- License: [Creative Commons Attribution 3.0 (CC BY 3.0)](https://creativecommons.org/licenses/by/3.0/)
- Retrieved: 2026-12-09  |  Duration: 9.19 s, peak 0.0 dBFS, RMS -14.3 dBFS
- Description: Thousands of people screaming with some people booing, and heckling the players.
- Attribution: "Crowd Boo And Heckles" by Mike Koenig (SoundBible.com), CC BY 3.0

### horses

#### `aporee_hooves_cobbles_sevilla.wav`
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\horses\aporee_hooves_cobbles_sevilla.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\horses\originals\aporee_hooves_cobbles_sevilla.mp3` (mp3 (mp3float), 44100 Hz, stereo, fltp, 320 kb/s, start 0.025057)
- Source page: https://archive.org/details/aporee_69071_80144
- Direct file: https://archive.org/download/aporee_69071_80144/08SevillaCatedral210720251624.mp3
- Author: Tiago CarvE  |  Source: archive.org (Radio Aporee ::: maps)
- License: [Public Domain Mark 1.0](https://creativecommons.org/publicdomain/mark/1.0/)
- Retrieved: 2026-12-09  |  Duration: 285.14 s, peak -1.4 dBFS, RMS -36.6 dBFS
- Description: Horse hooves on cobblestones (carriages) by Sevilla cathedral; modern tourist voices present (285 s)
- Attribution: "Sevilla Catedral - horse carriages on cobblestones" by Tiago CarvE (Radio Aporee / archive.org) - Public Domain Mark (credit appreciated, not required)

#### `aporee_hooves_metalled_road_malton.wav` — ATTRIBUTION REQUIRED
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\horses\aporee_hooves_metalled_road_malton.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\horses\originals\aporee_hooves_metalled_road_malton.mp3` (mp3 (mp3float), 48000 Hz, stereo, fltp, 320 kb/s, start 0.023021)
- Source page: https://archive.org/details/aporee_58646_67294
- Direct file: https://archive.org/download/aporee_58646_67294/MIXPRE273.mp3
- Author: david m  |  Source: archive.org (Radio Aporee ::: maps)
- License: [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)
- Retrieved: 2026-12-09  |  Duration: 133.43 s, peak -7.0 dBFS, RMS -41.0 dBFS
- Description: Pair of horses walking on a hard road, parabolic mic (dpa 4060 into MixPre3), bird calls (133 s)
- Attribution: "Malton - hooves on a metalled road" by david m (Radio Aporee / archive.org, https://archive.org/details/aporee_58646_67294), CC BY 3.0

#### `aporee_horse_walking_helperthorpe.wav` — ATTRIBUTION REQUIRED
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\horses\aporee_horse_walking_helperthorpe.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\horses\originals\aporee_horse_walking_helperthorpe.mp3` (mp3 (mp3float), 48000 Hz, stereo, fltp, 320 kb/s, start 0.023021)
- Source page: https://archive.org/details/aporee_58578_67208
- Direct file: https://archive.org/download/aporee_58578_67208/MIXPRE036.mp3
- Author: david m  |  Source: archive.org (Radio Aporee ::: maps)
- License: [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)
- Retrieved: 2026-12-09  |  Duration: 173.66 s, peak -4.4 dBFS, RMS -38.9 dBFS
- Description: Horse walking past, recorded with parabolic mic, birdsong background (174 s)
- Attribution: "Helperthorpe - horse walking" by david m (Radio Aporee / archive.org, https://archive.org/details/aporee_58578_67208), CC BY 3.0

#### `aporee_military_horses_london.wav`
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\horses\aporee_military_horses_london.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\horses\originals\aporee_military_horses_london.ogg` (vorbis, 48000 Hz, stereo, fltp, 96 kb/s)
- Source page: https://archive.org/details/aporee_36887_42270
- Direct file: https://archive.org/download/aporee_36887_42270/Horses.ogg
- Author: Toby Cottrell  |  Source: archive.org (Radio Aporee ::: maps)
- License: [Public Domain Mark 1.0](https://creativecommons.org/publicdomain/mark/1.0/)
- Retrieved: 2026-12-09  |  Duration: 74.83 s, peak -5.4 dBFS, RMS -36.2 dBFS
- Description: Column of military (mounted + led) horses walking along a London street; traffic behind (75 s)
- Attribution: "Greycoat Place - Military Horses" by Toby Cottrell (Radio Aporee / archive.org) - Public Domain Mark (credit appreciated, not required)

#### `commons_six_horses_galloping_by.wav` — LOW-RATE (24000 Hz original)
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\horses\commons_six_horses_galloping_by.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\horses\originals\commons_six_horses_galloping_by.ogg` (vorbis, 24000 Hz, stereo, fltp, 66 kb/s)
- Source page: https://commons.wikimedia.org/wiki/File:Six_Horses_Galloping_By.ogg
- Direct file: https://upload.wikimedia.org/wikipedia/commons/9/96/Six_Horses_Galloping_By.ogg
- Author: Freesound Community (via Pixabay)  |  Source: Wikimedia Commons
- License: [CC0 1.0 Universal (Public Domain Dedication)](https://creativecommons.org/publicdomain/zero/1.0/)
- Retrieved: 2026-12-09  |  Duration: 25.15 s, peak 0.0 dBFS, RMS -27.4 dBFS
- Description: Six horses galloping toward the listener and past (cavalry pass-by).
- Attribution: Not required.

#### `oga_alanmcki_horse_gallop_01.wav` — ATTRIBUTION REQUIRED
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\horses\oga_alanmcki_horse_gallop_01.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\horses\originals\oga_alanmcki_horse_gallop_01.ogg` (vorbis, 44100 Hz, mono, fltp, 96 kb/s)
- Source page: https://opengameart.org/content/horse-gallop-loop
- Direct file: https://opengameart.org/sites/default/files/gallop.zip → member `gallop_01.ogg`
- Author: Alan McKinney (alanmcki), edited/looped by AntumDeluge  |  Source: OpenGameArt.org
- License: [Creative Commons Attribution 3.0 (CC BY 3.0)](https://creativecommons.org/licenses/by/3.0/)
- Retrieved: 2026-12-09  |  Duration: 6.03 s, peak -1.3 dBFS, RMS -24.6 dBFS
- Description: Real horse galloping recording, looped & normalized (-6 dB). Freesound source https://freesound.org/s/403026/
- Attribution: "Horse Gallop Loop" (gallop_01) recorded by Alan McKinney (alanmcki), edited by AntumDeluge (OpenGameArt.org), CC BY 3.0

#### `oga_alanmcki_horse_gallop_02.wav` — ATTRIBUTION REQUIRED
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\horses\oga_alanmcki_horse_gallop_02.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\horses\originals\oga_alanmcki_horse_gallop_02.ogg` (vorbis, 44100 Hz, mono, fltp, 96 kb/s)
- Source page: https://opengameart.org/content/horse-gallop-loop
- Direct file: https://opengameart.org/sites/default/files/gallop.zip → member `gallop_02.ogg`
- Author: Alan McKinney (alanmcki), edited/looped by AntumDeluge  |  Source: OpenGameArt.org
- License: [Creative Commons Attribution 3.0 (CC BY 3.0)](https://creativecommons.org/licenses/by/3.0/)
- Retrieved: 2026-12-09  |  Duration: 6.19 s, peak -1.9 dBFS, RMS -24.6 dBFS
- Description: Real horse galloping recording, looped & normalized (-6 dB). Freesound source https://freesound.org/s/403025/
- Attribution: "Horse Gallop Loop" (gallop_02) recorded by Alan McKinney (alanmcki), edited by AntumDeluge (OpenGameArt.org), CC BY 3.0

#### `oga_ezduzziteh_horse_trot_foley.wav`
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\horses\oga_ezduzziteh_horse_trot_foley.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\horses\originals\oga_ezduzziteh_horse_trot_foley.ogg` (vorbis, 48000 Hz, stereo, fltp, 160 kb/s)
- Source page: https://opengameart.org/content/horse-trotting
- Direct file: https://opengameart.org/sites/default/files/Trot.ogg
- Author: EZduzziteh  |  Source: OpenGameArt.org
- License: [CC0 1.0 Universal (Public Domain Dedication)](https://creativecommons.org/publicdomain/zero/1.0/)
- Retrieved: 2026-12-09  |  Duration: 12.45 s, peak -6.8 dBFS, RMS -25.0 dBFS
- Description: Horse trot FOLEY (made with jacket on water bottle + hands) - not a real horse; use only as layer.
- Attribution: Not required.

#### `sb1296_horse_neigh.wav` — ATTRIBUTION REQUIRED
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\horses\sb1296_horse_neigh.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\horses\originals\sb1296_horse_neigh.wav` (pcm_s16le ([1][0][0][0] / 0x0001), 48000 Hz, stereo, s16, 1536 kb/s)
- Source page: https://soundbible.com/1296-Horse-Neigh.html
- Direct file: https://soundbible.com/grab.php?id=1296&type=wav
- Author: Mike Koenig  |  Source: SoundBible.com
- License: [Creative Commons Attribution 3.0 (CC BY 3.0)](https://creativecommons.org/licenses/by/3.0/)
- Retrieved: 2026-12-09  |  Duration: 1.4 s, peak -0.0 dBFS, RMS -13.2 dBFS
- Description: Horse neighing western sound effect. Great for any of your equestrian sound effect requests.
- Attribution: "Horse Neigh" by Mike Koenig (SoundBible.com), CC BY 3.0

#### `sb1302_galloping_horse.wav` — ATTRIBUTION REQUIRED
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\horses\sb1302_galloping_horse.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\horses\originals\sb1302_galloping_horse.wav` (pcm_s16le ([1][0][0][0] / 0x0001), 44100 Hz, stereo, s16, 1411 kb/s)
- Source page: https://soundbible.com/1302-Galloping-Horse.html
- Direct file: https://soundbible.com/grab.php?id=1302&type=wav
- Author: Mike Koenig  |  Source: SoundBible.com
- License: [Creative Commons Attribution 3.0 (CC BY 3.0)](https://creativecommons.org/licenses/by/3.0/)
- Retrieved: 2026-12-09  |  Duration: 5.0 s, peak -3.0 dBFS, RMS -18.4 dBFS
- Description: Single horse galloping (hooves on ground).
- Attribution: "Galloping Horse" by Mike Koenig (SoundBible.com), CC BY 3.0

### marching

#### `aporee_military_salute_guard_karachi.wav`
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\marching\aporee_military_salute_guard_karachi.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\marching\originals\aporee_military_salute_guard_karachi.flac` (flac, 44100 Hz, stereo, s16)
- Source page: https://archive.org/details/aporee_33726_38796
- Direct file: https://archive.org/download/aporee_33726_38796/MiltarysalutatMuhammadAliJinnahtomb.flac
- Author: Chris Weaver  |  Source: archive.org (Radio Aporee ::: maps)
- License: [Public Domain Mark 1.0](https://creativecommons.org/publicdomain/mark/1.0/)
- Retrieved: 2026-12-09  |  Duration: 174.64 s, peak -0.5 dBFS, RMS -25.0 dBFS
- Description: Daily military guard ceremony: drill stamping/boots, shouted commands, crowd (175 s)
- Attribution: "Jacob Lines, Karachi - Military salute at the tomb of Muhammad Ali Jinnah" by Chris Weaver (Radio Aporee / archive.org) - Public Domain Mark (credit appreciated, not required)

#### `oga_vehicle_leather_boots_step_01.wav`
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\marching\oga_vehicle_leather_boots_step_01.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\marching\originals\oga_vehicle_leather_boots_step_01.wav` (pcm_s16le ([1][0][0][0] / 0x0001), 44100 Hz, stereo, s16, 1411 kb/s)
- Source page: https://opengameart.org/content/fantasy-weapons-and-apparel-sfx-library
- Direct file: https://opengameart.org/sites/default/files/weapons-apparel.zip → member `sfx/boots-leather-step-01.wav`
- Author: Vehicle (Jan Schupke)  |  Source: OpenGameArt.org
- License: [CC0 1.0 Universal (Public Domain Dedication)](https://creativecommons.org/publicdomain/zero/1.0/)
- Retrieved: 2026-12-09  |  Duration: 0.68 s, peak 0.0 dBFS, RMS -23.2 dBFS
- Description: Leather boots steps (single soldier layer).
- Attribution: Not required.

#### `oga_vehicle_leather_boots_step_03.wav`
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\marching\oga_vehicle_leather_boots_step_03.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\marching\originals\oga_vehicle_leather_boots_step_03.wav` (pcm_s16le ([1][0][0][0] / 0x0001), 44100 Hz, stereo, s16, 1411 kb/s)
- Source page: https://opengameart.org/content/fantasy-weapons-and-apparel-sfx-library
- Direct file: https://opengameart.org/sites/default/files/weapons-apparel.zip → member `sfx/boots-leather-step-03.wav`
- Author: Vehicle (Jan Schupke)  |  Source: OpenGameArt.org
- License: [CC0 1.0 Universal (Public Domain Dedication)](https://creativecommons.org/publicdomain/zero/1.0/)
- Retrieved: 2026-12-09  |  Duration: 0.58 s, peak 0.0 dBFS, RMS -22.6 dBFS
- Description: Leather boots steps (single soldier layer).
- Attribution: Not required.

#### `sb1329_soldiers_marching_formation.wav` — ATTRIBUTION REQUIRED
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\marching\sb1329_soldiers_marching_formation.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\marching\originals\sb1329_soldiers_marching_formation.wav` (pcm_s16le ([1][0][0][0] / 0x0001), 44100 Hz, stereo, s16, 1411 kb/s)
- Source page: https://soundbible.com/1329-Soldiers-Marching.html
- Direct file: https://soundbible.com/grab.php?id=1329&type=wav
- Author: Mike Koenig  |  Source: SoundBible.com
- License: [Creative Commons Attribution 3.0 (CC BY 3.0)](https://creativecommons.org/licenses/by/3.0/)
- Retrieved: 2026-12-09  |  Duration: 11.01 s, peak -2.9 dBFS, RMS -21.0 dBFS
- Description: Soldiers marching in formation (boots, cadence of steps).
- Attribution: "Soldiers Marching" by Mike Koenig (SoundBible.com), CC BY 3.0

#### `sb2057_footsteps_on_cement.wav`
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\marching\sb2057_footsteps_on_cement.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\marching\originals\sb2057_footsteps_on_cement.wav` (pcm_s16le ([1][0][0][0] / 0x0001), 48000 Hz, stereo, s16, 1536 kb/s)
- Source page: https://soundbible.com/2057-Footsteps-On-Cement.html
- Direct file: https://soundbible.com/grab.php?id=2057&type=wav
- Author: Tim Fryer  |  Source: SoundBible.com
- License: [Public Domain (as stated on SoundBible page)](https://soundbible.com/2057-Footsteps-On-Cement.html)
- Retrieved: 2026-12-09  |  Duration: 25.12 s, peak -0.1 dBFS, RMS -38.2 dBFS
- Description: Footsteps on cement with ambient oncoming cars nearby.
- Attribution: Not required.

### drums

#### `aporee_hawick_drum_and_fife.wav` — ATTRIBUTION REQUIRED, SHARE-ALIKE
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\drums\aporee_hawick_drum_and_fife.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\drums\originals\aporee_hawick_drum_and_fife.flac` (flac, 44100 Hz, stereo, s16)
- Source page: https://archive.org/details/aporee_18229_21177
- Direct file: https://archive.org/download/aporee_18229_21177/Hawick107062013.flac
- Author: Felicity Ford  |  Source: archive.org (Radio Aporee ::: maps)
- License: [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/)
- Retrieved: 2026-12-09  |  Duration: 212.0 s, peak -0.1 dBFS, RMS -28.2 dBFS
- Description: Drum & fife band passing in the street at dawn (field recording, fife melody = traditional music) (212 s)
- Attribution: "Hawick Common Riding - Drum & Fife Recording" by Felicity Ford (Radio Aporee / archive.org, https://archive.org/details/aporee_18229_21177), CC BY-SA 3.0

#### `commons_clngre_snare_drum_unmuffled.wav` — ATTRIBUTION REQUIRED, SHARE-ALIKE
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\drums\commons_clngre_snare_drum_unmuffled.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\drums\originals\commons_clngre_snare_drum_unmuffled.ogg` (vorbis, 44100 Hz, stereo, fltp, 128 kb/s)
- Source page: https://commons.wikimedia.org/wiki/File:Snare_drum_unmuffled.ogg
- Direct file: https://upload.wikimedia.org/wikipedia/commons/b/b2/Snare_drum_unmuffled.ogg
- Author: Clngre  |  Source: Wikimedia Commons
- License: [Creative Commons Attribution-ShareAlike 3.0 (CC BY-SA 3.0)](https://creativecommons.org/licenses/by-sa/3.0/)
- Retrieved: 2026-12-09  |  Duration: 4.82 s, peak -3.7 dBFS, RMS -23.1 dBFS
- Description: Unmuffled snare drum sample.
- Attribution: "Snare drum unmuffled" by Clngre (Wikimedia Commons), CC BY-SA 3.0

#### `commons_usaf_band_johnny_marching_home_percussion.wav`
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\drums\commons_usaf_band_johnny_marching_home_percussion.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\drums\originals\commons_usaf_band_johnny_marching_home_percussion.opus` (opus, 48000 Hz, stereo, fltp, start 0.007500)
- Source page: https://commons.wikimedia.org/wiki/File:When_Johnny_Comes_Marching_Home_-_Percussion_-_United_States_Air_Force_Band.opus
- Direct file: https://upload.wikimedia.org/wikipedia/commons/d/d2/When_Johnny_Comes_Marching_Home_-_Percussion_-_United_States_Air_Force_Band.opus
- Author: United States Air Force Band (with Marine, Army, Coast Guard band percussionists)  |  Source: Wikimedia Commons
- License: [Public domain (as marked on Wikimedia Commons file page)](https://commons.wikimedia.org/wiki/File:When_Johnny_Comes_Marching_Home_-_Percussion_-_United_States_Air_Force_Band.opus)
- Retrieved: 2026-12-09  |  Duration: 205.09 s, peak 0.0 dBFS, RMS -21.4 dBFS
- Description: Military percussion ensemble rendition of 'When Johnny Comes Marching Home' (1863 tune) - drums only.
- Attribution: Not required. Courtesy: 'U.S. Air Force Band'.

#### `sb1512_civil_war_drummer_slow_march.wav` — ATTRIBUTION REQUIRED
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\drums\sb1512_civil_war_drummer_slow_march.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\drums\originals\sb1512_civil_war_drummer_slow_march.wav` (pcm_s16le ([1][0][0][0] / 0x0001), 44100 Hz, stereo, s16, 1411 kb/s)
- Source page: https://soundbible.com/1512-Civil-War-Drummer.html
- Direct file: https://soundbible.com/grab.php?id=1512&type=wav
- Author: DrumM8  |  Source: SoundBible.com
- License: [Creative Commons Attribution 3.0 (CC BY 3.0)](https://creativecommons.org/licenses/by/3.0/)
- Retrieved: 2026-12-09  |  Duration: 16.9 s, peak -2.8 dBFS, RMS -18.9 dBFS
- Description: Military snare drum, soldiers' slow march cadence.
- Attribution: "Civil War Drummer" by DrumM8 (SoundBible.com), CC BY 3.0

#### `sb716_drum_roll.wav` — LOW-RATE (11025 Hz original), ATTRIBUTION REQUIRED
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\drums\sb716_drum_roll.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\drums\originals\sb716_drum_roll.wav` (pcm_s16le ([1][0][0][0] / 0x0001), 11025 Hz, mono, s16, 176 kb/s)
- Source page: https://soundbible.com/716-Drum-Roll.html
- Direct file: https://soundbible.com/grab.php?id=716&type=wav
- Author: Mike Koenig  |  Source: SoundBible.com
- License: [Creative Commons Attribution 3.0 (CC BY 3.0)](https://creativecommons.org/licenses/by/3.0/)
- Retrieved: 2026-12-09  |  Duration: 1.73 s, peak -0.0 dBFS, RMS -20.3 dBFS
- Description: Drum Roll sound effect from a drummer. Drum roll please!
- Attribution: "Drum Roll" by Mike Koenig (SoundBible.com), CC BY 3.0

### metal_sword

#### `commons_gravitysound_sword_clash.wav` — ATTRIBUTION REQUIRED
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\metal_sword\commons_gravitysound_sword_clash.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\metal_sword\originals\commons_gravitysound_sword_clash.mp3` (mp3 (mp3float), 44100 Hz, stereo, fltp, 112 kb/s)
- Source page: https://commons.wikimedia.org/wiki/File:Sword_Clash_(Gravity_Sound).mp3
- Direct file: https://upload.wikimedia.org/wikipedia/commons/9/9b/Sword_Clash_%28Gravity_Sound%29.mp3
- Author: Gravity Sound  |  Source: Wikimedia Commons
- License: [Creative Commons Attribution 4.0 (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/)
- Retrieved: 2026-12-09  |  Duration: 1.07 s, peak -6.6 dBFS, RMS -30.9 dBFS
- Description: Sword clash.
- Attribution: "Sword Clash" by Gravity Sound (Wikimedia Commons), CC BY 4.0

#### `oga_vehicle_belt_buckle_gear_rattle_03.wav`
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\metal_sword\oga_vehicle_belt_buckle_gear_rattle_03.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\metal_sword\originals\oga_vehicle_belt_buckle_gear_rattle_03.wav` (pcm_s16le ([1][0][0][0] / 0x0001), 44100 Hz, stereo, s16, 1411 kb/s)
- Source page: https://opengameart.org/content/fantasy-weapons-and-apparel-sfx-library
- Direct file: https://opengameart.org/sites/default/files/weapons-apparel.zip → member `sfx/belt-buckle-03.wav`
- Author: Vehicle (Jan Schupke)  |  Source: OpenGameArt.org
- License: [CC0 1.0 Universal (Public Domain Dedication)](https://creativecommons.org/publicdomain/zero/1.0/)
- Retrieved: 2026-12-09  |  Duration: 0.84 s, peak -0.0 dBFS, RMS -26.8 dBFS
- Description: Belt buckle / kit rattle (soldier gear foley).
- Attribution: Not required.

#### `oga_vehicle_sword_knife_clash_01.wav`
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\metal_sword\oga_vehicle_sword_knife_clash_01.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\metal_sword\originals\oga_vehicle_sword_knife_clash_01.wav` (pcm_s16le ([1][0][0][0] / 0x0001), 44100 Hz, stereo, s16, 1411 kb/s)
- Source page: https://opengameart.org/content/fantasy-weapons-and-apparel-sfx-library
- Direct file: https://opengameart.org/sites/default/files/weapons-apparel.zip → member `sfx/sword-knife-clash-01.wav`
- Author: Vehicle (Jan Schupke)  |  Source: OpenGameArt.org
- License: [CC0 1.0 Universal (Public Domain Dedication)](https://creativecommons.org/publicdomain/zero/1.0/)
- Retrieved: 2026-12-09  |  Duration: 1.34 s, peak -0.0 dBFS, RMS -30.3 dBFS
- Description: Organic unprocessed sword/knife metal clash.
- Attribution: Not required.

#### `oga_vehicle_sword_knife_clash_05.wav`
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\metal_sword\oga_vehicle_sword_knife_clash_05.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\metal_sword\originals\oga_vehicle_sword_knife_clash_05.wav` (pcm_s16le ([1][0][0][0] / 0x0001), 44100 Hz, stereo, s16, 1411 kb/s)
- Source page: https://opengameart.org/content/fantasy-weapons-and-apparel-sfx-library
- Direct file: https://opengameart.org/sites/default/files/weapons-apparel.zip → member `sfx/sword-knife-clash-05.wav`
- Author: Vehicle (Jan Schupke)  |  Source: OpenGameArt.org
- License: [CC0 1.0 Universal (Public Domain Dedication)](https://creativecommons.org/publicdomain/zero/1.0/)
- Retrieved: 2026-12-09  |  Duration: 3.12 s, peak -1.0 dBFS, RMS -31.8 dBFS
- Description: Organic unprocessed sword/knife metal clash.
- Attribution: Not required.

#### `oga_vehicle_sword_knife_clash_27.wav`
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\metal_sword\oga_vehicle_sword_knife_clash_27.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\metal_sword\originals\oga_vehicle_sword_knife_clash_27.wav` (pcm_s16le ([1][0][0][0] / 0x0001), 44100 Hz, stereo, s16, 1411 kb/s)
- Source page: https://opengameart.org/content/fantasy-weapons-and-apparel-sfx-library
- Direct file: https://opengameart.org/sites/default/files/weapons-apparel.zip → member `sfx/sword-knife-clash-27.wav`
- Author: Vehicle (Jan Schupke)  |  Source: OpenGameArt.org
- License: [CC0 1.0 Universal (Public Domain Dedication)](https://creativecommons.org/publicdomain/zero/1.0/)
- Retrieved: 2026-12-09  |  Duration: 1.76 s, peak 0.0 dBFS, RMS -18.7 dBFS
- Description: Organic unprocessed sword/knife metal clash.
- Attribution: Not required.

#### `sb1980_swords_collide.wav` — ATTRIBUTION REQUIRED
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\metal_sword\sb1980_swords_collide.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\metal_sword\originals\sb1980_swords_collide.wav` (pcm_s16le ([1][0][0][0] / 0x0001), 44100 Hz, stereo, s16, 1411 kb/s)
- Source page: https://soundbible.com/1980-Swords-Collide.html
- Direct file: https://soundbible.com/grab.php?id=1980&type=wav
- Author: Sound Explorer  |  Source: SoundBible.com
- License: [Creative Commons Attribution 3.0 (CC BY 3.0)](https://creativecommons.org/licenses/by/3.0/)
- Retrieved: 2026-12-09  |  Duration: 0.54 s, peak -0.0 dBFS, RMS -20.1 dBFS
- Description: Metal on metal with enhanced speed and pitch to agree with speakers
- Attribution: "Swords Collide" by Sound Explorer (SoundBible.com), CC BY 3.0

#### `sb751_sword_strike_clash.wav` — ATTRIBUTION REQUIRED
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\metal_sword\sb751_sword_strike_clash.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\metal_sword\originals\sb751_sword_strike_clash.mp3` (mp3 (mp3float), 44100 Hz, stereo, fltp, 52 kb/s, start 0.025057)
- Source page: https://soundbible.com/751-Sword-Strike-And-Clash.html
- Direct file: https://soundbible.com/grab.php?id=751&type=mp3
- Author: Mike Koenig  |  Source: SoundBible.com
- License: [Creative Commons Attribution 3.0 (CC BY 3.0)](https://creativecommons.org/licenses/by/3.0/)
- Retrieved: 2026-12-09  |  Duration: 2.0 s, peak -5.8 dBFS, RMS -35.3 dBFS
- Description: Great metal sword strike sound effect for a war or battle scene. Like a ninja or something.
- Attribution: "Sword Strike And Clash" by Mike Koenig (SoundBible.com), CC BY 3.0

#### `sb857_swords_clashing.wav` — ATTRIBUTION REQUIRED
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\metal_sword\sb857_swords_clashing.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\metal_sword\originals\sb857_swords_clashing.wav` (pcm_s16le ([1][0][0][0] / 0x0001), 44100 Hz, stereo, s16, 1411 kb/s)
- Source page: https://soundbible.com/857-Swords-Clashing.html
- Direct file: https://soundbible.com/grab.php?id=857&type=wav
- Author: Mike Koenig  |  Source: SoundBible.com
- License: [Creative Commons Attribution 3.0 (CC BY 3.0)](https://creativecommons.org/licenses/by/3.0/)
- Retrieved: 2026-12-09  |  Duration: 2.4 s, peak 0.0 dBFS, RMS -23.4 dBFS
- Description: Medieval swords clashing with each other. Great roman or gladiator war or fighting sounds.
- Attribution: "Swords Clashing" by Mike Koenig (SoundBible.com), CC BY 3.0

### flags_cloth

#### `aporee_flag_in_wind_katwijk.wav` — ATTRIBUTION REQUIRED
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\flags_cloth\aporee_flag_in_wind_katwijk.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\flags_cloth\originals\aporee_flag_in_wind_katwijk.ogg` (vorbis, 44100 Hz, stereo, fltp, 96 kb/s)
- Source page: https://archive.org/details/aporee_43461_49501
- Direct file: https://archive.org/download/aporee_43461_49501/Katwijkdrapeau290316h20.ogg
- Author: Vincent Duseigne  |  Source: archive.org (Radio Aporee ::: maps)
- License: [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)
- Retrieved: 2026-12-09  |  Duration: 240.07 s, peak -0.5 dBFS, RMS -37.4 dBFS
- Description: Single flag flapping in coastal wind, Katwijk NL (240 s); sea/wind bed underneath
- Attribution: "Katwijk - drapeau (flag in the wind)" by Vincent Duseigne (Radio Aporee / archive.org, https://archive.org/details/aporee_43461_49501), CC BY 3.0

#### `aporee_flags_on_wind_lisbon.wav`
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\flags_cloth\aporee_flags_on_wind_lisbon.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\flags_cloth\originals\aporee_flags_on_wind_lisbon.flac` (flac, 48000 Hz, stereo, s32 (24 bit))
- Source page: https://archive.org/details/aporee_39293_44907
- Direct file: https://archive.org/download/aporee_39293_44907/FLAGSONWIND.flac
- Author: Carlos Santos  |  Source: archive.org (Radio Aporee ::: maps)
- License: [Public Domain Mark 1.0](https://creativecommons.org/publicdomain/mark/1.0/)
- Retrieved: 2026-12-09  |  Duration: 331.97 s, peak -6.3 dBFS, RMS -40.4 dBFS
- Description: Several flags flapping in strong wind, Lisbon; AT BP4025 XY into MixPre6 (332 s field recording)
- Attribution: "Flags on wind (Lisbon)" by Carlos Santos (Radio Aporee / archive.org) - Public Domain Mark (credit appreciated, not required)

#### `aporee_flags_ulverston_silk.wav` — ATTRIBUTION REQUIRED, SHARE-ALIKE
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\flags_cloth\aporee_flags_ulverston_silk.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\flags_cloth\originals\aporee_flags_ulverston_silk.ogg` (vorbis, 48000 Hz, stereo, fltp, 96 kb/s)
- Source page: https://archive.org/details/aporee_10033_11977
- Direct file: https://archive.org/download/aporee_10033_11977/FlagsUlverstonTheGillWi.ogg
- Author: Dan Fox / Sound Intervention  |  Source: archive.org (Radio Aporee ::: maps)
- License: [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/)
- Retrieved: 2026-12-09  |  Duration: 116.06 s, peak 0.0 dBFS, RMS -22.8 dBFS
- Description: Twenty silk flags flapping in wind, Ulverston UK (116 s)
- Attribution: "Flags, Ulverston, The Gill" by Dan Fox / Sound Intervention (Radio Aporee / archive.org, https://archive.org/details/aporee_10033_11977), CC BY-SA 3.0

#### `oga_vinrax_cloth_swings.wav` — ATTRIBUTION REQUIRED
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\flags_cloth\oga_vinrax_cloth_swings.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\flags_cloth\originals\oga_vinrax_cloth_swings.flac` (flac, 44100 Hz, stereo, s32 (24 bit))
- Source page: https://opengameart.org/content/cloth-swing-sounds
- Direct file: https://opengameart.org/sites/default/files/cloth_sounds.flac
- Author: Vinrax  |  Source: OpenGameArt.org
- License: [Creative Commons Attribution 3.0 (CC BY 3.0)](https://creativecommons.org/licenses/by/3.0/)
- Retrieved: 2026-12-09  |  Duration: 9.87 s, peak -0.0 dBFS, RMS -23.1 dBFS
- Description: Cloth swing/whoosh sounds recorded with Samson Meteor mic (layer for flag/cloak movement).
- Attribution: "Cloth swing sounds" by Vinrax (OpenGameArt.org), CC BY 3.0

### wind

#### `commons_tvabutzku_howling_wind_building.wav` — LOW-RATE (16000 Hz original)
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\wind\commons_tvabutzku_howling_wind_building.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\wind\originals\commons_tvabutzku_howling_wind_building.ogg` (vorbis, 16000 Hz, mono, fltp, 99 kb/s)
- Source page: https://commons.wikimedia.org/wiki/File:Howling_wind.ogg
- Direct file: https://upload.wikimedia.org/wikipedia/commons/2/2d/Howling_wind.ogg
- Author: Tvabutzku1234  |  Source: Wikimedia Commons
- License: [CC0 1.0 Universal (Public Domain Dedication)](https://creativecommons.org/publicdomain/zero/1.0/)
- Retrieved: 2026-12-09  |  Duration: 128.31 s, peak 0.0 dBFS, RMS -14.2 dBFS
- Description: Wind howling around/in a building.
- Attribution: Not required.

#### `oga_thimras_open_field_wind.wav`
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\wind\oga_thimras_open_field_wind.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\wind\originals\oga_thimras_open_field_wind.wav` (pcm_s24le ([1][0][0][0] / 0x0001), 48000 Hz, stereo, s32 (24 bit), 230)
- Source page: https://opengameart.org/content/park-ambiences
- Direct file: https://opengameart.org/sites/default/files/park_ambience_wind.wav
- Author: Thimras  |  Source: OpenGameArt.org
- License: [CC0 1.0 Universal (Public Domain Dedication)](https://creativecommons.org/publicdomain/zero/1.0/)
- Retrieved: 2026-12-09  |  Duration: 256.8 s, peak -11.8 dBFS, RMS -39.3 dBFS
- Description: Open field in a public park with intense wind (Adelaide), field recording.
- Attribution: Not required.

#### `oga_tsorthan_storm_arwen_wind.wav`
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\wind\oga_tsorthan_storm_arwen_wind.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\wind\originals\oga_tsorthan_storm_arwen_wind.flac` (flac, 48000 Hz, stereo, s32 (24 bit))
- Source page: https://opengameart.org/content/storm-arwen-2022
- Direct file: https://opengameart.org/sites/default/files/storm_arwen_2022.flac
- Author: Tsorthan Grove  |  Source: OpenGameArt.org
- License: [CC0 1.0 Universal (Public Domain Dedication)](https://creativecommons.org/publicdomain/zero/1.0/)
- Retrieved: 2026-12-09  |  Duration: 171.0 s, peak -14.2 dBFS, RMS -36.4 dBFS
- Description: Storm Arwen (UK) record-wind field recordings edited into a looping storm scene.
- Attribution: Not required.

#### `sb1247_wind_steady_medium.wav`
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\wind\sb1247_wind_steady_medium.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\wind\originals\sb1247_wind_steady_medium.wav` (pcm_s16le ([1][0][0][0] / 0x0001), 44100 Hz, stereo, s16, 1411 kb/s)
- Source page: https://soundbible.com/1247-Wind.html
- Direct file: https://soundbible.com/grab.php?id=1247&type=wav
- Author: Stilgar  |  Source: SoundBible.com
- License: [Public Domain (as stated on SoundBible page)](https://soundbible.com/1247-Wind.html)
- Retrieved: 2026-12-09  |  Duration: 7.99 s, peak -3.0 dBFS, RMS -19.6 dBFS
- Description: Steady medium-strong wind.
- Attribution: Not required.

#### `sb2125_wind_blowing_intense_storm.wav` — ATTRIBUTION REQUIRED
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\wind\sb2125_wind_blowing_intense_storm.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\wind\originals\sb2125_wind_blowing_intense_storm.wav` (pcm_s16le ([1][0][0][0] / 0x0001), 44100 Hz, stereo, s16, 1411 kb/s)
- Source page: https://soundbible.com/2125-Wind-Blowing.html
- Direct file: https://soundbible.com/grab.php?id=2125&type=wav
- Author: Mike Koenig  |  Source: SoundBible.com
- License: [Creative Commons Attribution 3.0 (CC BY 3.0)](https://creativecommons.org/licenses/by/3.0/)
- Retrieved: 2026-12-09  |  Duration: 141.77 s, peak -0.3 dBFS, RMS -17.2 dBFS
- Description: Intense gusty wind as a storm moves out (field recording, long).
- Attribution: "Wind Blowing" by Mike Koenig (SoundBible.com), CC BY 3.0

#### `sb634_wind_blowing_howling.wav` — ATTRIBUTION REQUIRED
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\wind\sb634_wind_blowing_howling.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\wind\originals\sb634_wind_blowing_howling.wav` (pcm_s16le ([1][0][0][0] / 0x0001), 44100 Hz, stereo, s16, 1411 kb/s)
- Source page: https://soundbible.com/634-Wind-Blowing.html
- Direct file: https://soundbible.com/grab.php?id=634&type=wav
- Author: Mike Koenig  |  Source: SoundBible.com
- License: [Creative Commons Attribution 3.0 (CC BY 3.0)](https://creativecommons.org/licenses/by/3.0/)
- Retrieved: 2026-12-09  |  Duration: 12.71 s, peak -21.7 dBFS, RMS -41.2 dBFS
- Description: Wind blowing or howling slightly. A great nature sound requested by manoj sharma.
- Attribution: "Wind Blowing" by Mike Koenig (SoundBible.com), CC BY 3.0

### campfire

#### `aporee_campfire_marley_lagoon.wav`
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\campfire\aporee_campfire_marley_lagoon.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\campfire\originals\aporee_campfire_marley_lagoon.ogg` (vorbis, 44100 Hz, stereo, fltp, 96 kb/s)
- Source page: https://archive.org/details/aporee_40321_46050
- Direct file: https://archive.org/download/aporee_40321_46050/marleylagoonfire.ogg
- Author: Jeremy Hegge  |  Source: archive.org (Radio Aporee ::: maps)
- License: [Public Domain Mark 1.0](https://creativecommons.org/publicdomain/mark/1.0/)
- Retrieved: 2026-12-09  |  Duration: 380.11 s, peak 0.0 dBFS, RMS -35.1 dBFS
- Description: Small fire crackling under tea trees, Royal National Park NSW (380 s)
- Attribution: "campfire by marley lagoon" by Jeremy Hegge (Radio Aporee / archive.org) - Public Domain Mark (credit appreciated, not required)

#### `aporee_silent_campfire_night_crickets.wav`
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\campfire\aporee_silent_campfire_night_crickets.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\campfire\originals\aporee_silent_campfire_night_crickets.ogg` (vorbis, 48000 Hz, stereo, fltp, 96 kb/s)
- Source page: https://archive.org/details/aporee_44529_50624
- Direct file: https://archive.org/download/aporee_44529_50624/180819222436svinningetaborak.ogg
- Author: byewokko  |  Source: archive.org (Radio Aporee ::: maps)
- License: [Public Domain Mark 1.0](https://creativecommons.org/publicdomain/mark/1.0/)
- Retrieved: 2026-12-09  |  Duration: 100.44 s, peak -3.6 dBFS, RMS -55.7 dBFS
- Description: Small campfire in a forest at night with crickets, Zoom H2n handheld, near Stockholm (100 s)
- Attribution: "Silent campfire at night" by byewokko (Radio Aporee / archive.org) - Public Domain Mark (credit appreciated, not required)

#### `commons_glaneur_campfire_ambience.wav` — ATTRIBUTION REQUIRED
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\campfire\commons_glaneur_campfire_ambience.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\campfire\originals\commons_glaneur_campfire_ambience.ogg` (vorbis, 48000 Hz, mono, fltp, 86 kb/s)
- Source page: https://commons.wikimedia.org/wiki/File:Campfire_sound_ambience.ogg
- Direct file: https://upload.wikimedia.org/wikipedia/commons/b/b1/Campfire_sound_ambience.ogg
- Author: Glaneur de sons  |  Source: Wikimedia Commons
- License: [Creative Commons Attribution 3.0 (CC BY 3.0)](https://creativecommons.org/licenses/by/3.0/)
- Retrieved: 2026-12-09  |  Duration: 60.21 s, peak -2.9 dBFS, RMS -46.8 dBFS
- Description: Small campfire crackling ambience (outdoor).
- Attribution: "Campfire sound ambience" by Glaneur de sons (Wikimedia Commons), CC BY 3.0

#### `oga_antumdeluge_fire_crackling.wav`
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\campfire\oga_antumdeluge_fire_crackling.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\campfire\originals\oga_antumdeluge_fire_crackling.wav` (pcm_s16le ([1][0][0][0] / 0x0001), 44100 Hz, mono, s16, 705 kb/s)
- Source page: https://opengameart.org/content/fire-crackling
- Direct file: https://opengameart.org/sites/default/files/fire-1.wav
- Author: AntumDeluge  |  Source: OpenGameArt.org
- License: [CC0 1.0 Universal (Public Domain Dedication)](https://creativecommons.org/publicdomain/zero/1.0/)
- Retrieved: 2026-12-09  |  Duration: 2.87 s, peak -8.0 dBFS, RMS -31.3 dBFS
- Description: A popping and crackling fireplace (recorded).
- Attribution: Not required.

#### `oga_pagdev_fireplace_loop.wav`
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\campfire\oga_pagdev_fireplace_loop.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\campfire\originals\oga_pagdev_fireplace_loop.wav` (pcm_s32le ([1][0][0][0] / 0x0001), 44100 Hz, stereo, s32, 2822 kb/s)
- Source page: https://opengameart.org/content/fireplace-sound-loop
- Direct file: https://opengameart.org/sites/default/files/fire.wav
- Author: PagDev  |  Source: OpenGameArt.org
- License: [CC0 1.0 Universal (Public Domain Dedication)](https://creativecommons.org/publicdomain/zero/1.0/)
- Retrieved: 2026-12-09  |  Duration: 29.26 s, peak -15.2 dBFS, RMS -42.2 dBFS
- Description: Wood burning in a fireplace, loop.
- Attribution: Not required.

#### `sb1159_fire_crackling.wav` — ATTRIBUTION REQUIRED
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\campfire\sb1159_fire_crackling.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\campfire\originals\sb1159_fire_crackling.wav` (pcm_s16le ([1][0][0][0] / 0x0001), 44100 Hz, stereo, s16, 1411 kb/s)
- Source page: https://soundbible.com/1159-Fire.html
- Direct file: https://soundbible.com/grab.php?id=1159&type=wav
- Author: Mike Koenig  |  Source: SoundBible.com
- License: [Creative Commons Attribution 3.0 (CC BY 3.0)](https://creativecommons.org/licenses/by/3.0/)
- Retrieved: 2026-12-09  |  Duration: 15.0 s, peak -0.2 dBFS, RMS -30.9 dBFS
- Description: Perfect fire sound effect. Sounds of fire burning in a pit, fire barrel, house on fire, campfire, grilling food. No matter what the need this sound is great. Download in wav or mo3 format now.
- Attribution: "Fire" by Mike Koenig (SoundBible.com), CC BY 3.0

#### `sb1902_fire_burning_crackling.wav` — ATTRIBUTION REQUIRED
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\campfire\sb1902_fire_burning_crackling.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\campfire\originals\sb1902_fire_burning_crackling.wav` (pcm_s16le ([1][0][0][0] / 0x0001), 48000 Hz, mono, s16, 768 kb/s)
- Source page: https://soundbible.com/1902-Fire-Burning.html
- Direct file: https://soundbible.com/grab.php?id=1902&type=wav
- Author: JaBa  |  Source: SoundBible.com
- License: [Creative Commons Attribution 3.0 (CC BY 3.0)](https://creativecommons.org/licenses/by/3.0/)
- Retrieved: 2026-12-09  |  Duration: 16.16 s, peak 0.0 dBFS, RMS -20.7 dBFS
- Description: Fire burning and crackling and burning some more for a total of about 16 seconds. Great sound effect for a fire.
- Attribution: "Fire Burning" by JaBa (SoundBible.com), CC BY 3.0

#### `sb2178_crackling_fireplace.wav` — ATTRIBUTION REQUIRED
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\campfire\sb2178_crackling_fireplace.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\campfire\originals\sb2178_crackling_fireplace.wav` (pcm_s16le ([1][0][0][0] / 0x0001), 44100 Hz, stereo, s16, 1411 kb/s)
- Source page: https://soundbible.com/2178-Crackling-Fireplace.html
- Direct file: https://soundbible.com/grab.php?id=2178&type=wav
- Author: Daniel Simion  |  Source: SoundBible.com
- License: [Creative Commons Attribution 3.0 (CC BY 3.0)](https://creativecommons.org/licenses/by/3.0/)
- Retrieved: 2026-12-09  |  Duration: 64.83 s, peak 0.0 dBFS, RMS -33.2 dBFS
- Description: Crackling fireplace popping and snapping as wood is burned. Could also be used as a campfire sound. 10MB l minute long.
- Attribution: "Crackling Fireplace" by Daniel Simion (SoundBible.com), CC BY 3.0

### night

#### `aporee_tawny_owl_darkening_wood.wav`
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\night\aporee_tawny_owl_darkening_wood.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\night\originals\aporee_tawny_owl_darkening_wood.ogg` (vorbis, 44100 Hz, stereo, fltp, 96 kb/s)
- Source page: https://archive.org/details/aporee_40802_46577
- Direct file: https://archive.org/download/aporee_40802_46577/tawneyowlsmosquitoscrows2103edit.ogg
- Author: Peter Cusack  |  Source: archive.org (Radio Aporee ::: maps)
- License: [Public Domain Mark 1.0](https://creativecommons.org/publicdomain/mark/1.0/)
- Retrieved: 2026-12-09  |  Duration: 230.4 s, peak -9.8 dBFS, RMS -39.1 dBFS
- Description: Tawny owl calls in a dusk wood with crows and mosquitoes; aircraft overhead at times (230 s)
- Attribution: "Tawny owl in the darkening wood" by Peter Cusack (Radio Aporee / archive.org) - Public Domain Mark (credit appreciated, not required)

#### `commons_glaneur_dordogne_pond_dusk_frogs_crickets.wav` — ATTRIBUTION REQUIRED
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\night\commons_glaneur_dordogne_pond_dusk_frogs_crickets.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\night\originals\commons_glaneur_dordogne_pond_dusk_frogs_crickets.ogg` (vorbis, 96000 Hz, stereo, fltp, 4294967 kb/s)
- Source page: https://commons.wikimedia.org/wiki/File:Nature_sounds_ambience_in_a_Dordogne_pond.ogg
- Direct file: https://upload.wikimedia.org/wikipedia/commons/f/fe/Nature_sounds_ambience_in_a_Dordogne_pond.ogg
- Author: Glaneur de sons  |  Source: Wikimedia Commons
- License: [Creative Commons Attribution 3.0 (CC BY 3.0)](https://creativecommons.org/licenses/by/3.0/)
- Retrieved: 2026-12-09  |  Duration: 57.05 s, peak -11.5 dBFS, RMS -32.4 dBFS
- Description: Pond in Dordogne (France) at dusk, frogs and crickets.
- Attribution: "Nature sounds ambience in a Dordogne pond" by Glaneur de sons (Wikimedia Commons), CC BY 3.0

#### `nps_common_poorwill_night_bird.wav`
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\night\nps_common_poorwill_night_bird.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\night\originals\nps_common_poorwill_night_bird.mp3` (mp3 (mp3float), 44100 Hz, mono, fltp, 128 kb/s)
- Source page: https://www.nps.gov/subjects/sound/sounds-common-poorwill.htm
- Direct file: https://www.nps.gov/nps-audiovideo/legacy/mp3/nri/avElement/nri-CommonPoorwillGRBA.mp3
- Author: National Park Service (NPS)  |  Source: NPS Sound Gallery
- License: [Public domain (work of the U.S. federal government, NPS)](https://www.nps.gov/aboutus/disclaimer.htm)
- Retrieved: 2026-12-09  |  Duration: 6.56 s, peak -0.0 dBFS, RMS -16.0 dBFS
- Description: Common poorwill repeated night call, Great Basin NP (NV). Usable as distant night-bird bed.
- Attribution: Not required. Courtesy credit: 'NPS / Natural Sounds and Night Skies Division'.

#### `nps_crickets_mojave.wav`
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\night\nps_crickets_mojave.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\night\originals\nps_crickets_mojave.mp3` (mp3 (mp3float), 44100 Hz, stereo, fltp, 160 kb/s)
- Source page: https://www.nps.gov/subjects/sound/sounds-crickets.htm
- Direct file: https://www.nps.gov/nps-audiovideo/legacy/mp3/nri/avElement/nri-Cricket.mp3
- Author: National Park Service (NPS)  |  Source: NPS Sound Gallery
- License: [Public domain (work of the U.S. federal government, NPS)](https://www.nps.gov/aboutus/disclaimer.htm)
- Retrieved: 2026-12-09  |  Duration: 29.18 s, peak -32.5 dBFS, RMS -54.8 dBFS
- Description: Crickets chirping with faint gentle wind, Mojave National Preserve (CA).
- Attribution: Not required. Courtesy credit: 'NPS / Natural Sounds and Night Skies Division'.

#### `nps_spotted_owl_yosemite.wav`
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\night\nps_spotted_owl_yosemite.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\night\originals\nps_spotted_owl_yosemite.mp3` (mp3 (mp3float), 44100 Hz, mono, fltp, 128 kb/s)
- Source page: https://www.nps.gov/subjects/sound/sounds-spotted-owl.htm
- Direct file: https://www.nps.gov/nps-audiovideo/legacy/mp3/nri/avElement/nri-SpottedOwlYOSE.mp3
- Author: National Park Service (NPS)  |  Source: NPS Sound Gallery
- License: [Public domain (work of the U.S. federal government, NPS)](https://www.nps.gov/aboutus/disclaimer.htm)
- Retrieved: 2026-12-09  |  Duration: 5.31 s, peak -0.0 dBFS, RMS -17.8 dBFS
- Description: Spotted owl hooting call, Yosemite NP (CA).
- Attribution: Not required. Courtesy credit: 'NPS / Natural Sounds and Night Skies Division'.

#### `oga_dklon_crickets_zoom_h4n.wav` — ATTRIBUTION REQUIRED
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\night\oga_dklon_crickets_zoom_h4n.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\night\originals\oga_dklon_crickets_zoom_h4n.mp3` (mp3 (mp3float), 44100 Hz, stereo, fltp, 192 kb/s, start 0.025057)
- Source page: https://opengameart.org/content/crickets
- Direct file: https://opengameart.org/sites/default/files/crickets_0.mp3
- Author: dklon  |  Source: OpenGameArt.org
- License: [Creative Commons Attribution 3.0 (CC BY 3.0)](https://creativecommons.org/licenses/by/3.0/)
- Retrieved: 2026-12-09  |  Duration: 18.5 s, peak -32.6 dBFS, RMS -52.4 dBFS
- Description: Wild crickets recorded with a Zoom H4N, clean take with just insects.
- Attribution: "Crickets" by dklon (OpenGameArt.org), CC BY 3.0

#### `oga_wolfgang_crickets_loop.wav`
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\night\oga_wolfgang_crickets_loop.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\night\originals\oga_wolfgang_crickets_loop.mp3` (mp3 (mp3float), 44100 Hz, stereo, fltp, 128 kb/s, start 0.025057)
- Source page: https://opengameart.org/content/crickets-ambient-noise-loopable
- Direct file: https://opengameart.org/sites/default/files/crickets_1.mp3
- Author: Wolfgang_  |  Source: OpenGameArt.org
- License: [CC0 1.0 Universal (Public Domain Dedication)](https://creativecommons.org/publicdomain/zero/1.0/)
- Retrieved: 2026-12-09  |  Duration: 11.45 s, peak -18.4 dBFS, RMS -36.5 dBFS
- Description: Ambient night crickets, 11 s loopable.
- Attribution: Not required.

#### `sb1342_barred_owl_call.wav` — ATTRIBUTION REQUIRED
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\night\sb1342_barred_owl_call.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\night\originals\sb1342_barred_owl_call.wav` (pcm_s16le ([1][0][0][0] / 0x0001), 44100 Hz, stereo, s16, 1411 kb/s)
- Source page: https://soundbible.com/1342-Barred-Owl-Call.html
- Direct file: https://soundbible.com/grab.php?id=1342&type=wav
- Author: snottyboy  |  Source: SoundBible.com
- License: [Creative Commons Attribution 3.0 (CC BY 3.0)](https://creativecommons.org/licenses/by/3.0/)
- Retrieved: 2026-12-09  |  Duration: 8.41 s, peak -3.3 dBFS, RMS -20.0 dBFS
- Description: Great outdoor owl call. This barred owl call is a decent field recording of the barred or hoot owl. Names include eight hooter, rain owl, wood owl, and striped owl, but is probably known best as the hoot owl.
- Attribution: "Barred Owl Call" by snottyboy (SoundBible.com), CC BY 3.0

#### `sb2083_crickets_chirping_night.wav`
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\night\sb2083_crickets_chirping_night.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\night\originals\sb2083_crickets_chirping_night.wav` (pcm_s16le ([1][0][0][0] / 0x0001), 44100 Hz, stereo, s16, 1411 kb/s)
- Source page: https://soundbible.com/2083-Crickets-Chirping-At-Night.html
- Direct file: https://soundbible.com/grab.php?id=2083&type=wav
- Author: Lisa Redfern  |  Source: SoundBible.com
- License: [Public Domain (as stated on SoundBible page)](https://soundbible.com/2083-Crickets-Chirping-At-Night.html)
- Retrieved: 2026-12-09  |  Duration: 49.29 s, peak -3.2 dBFS, RMS -20.0 dBFS
- Description: Relaxing sound of crickets chirping in the night. Thanks to Lisa Redfern for the sounds.
- Attribution: Not required.

#### `sb365_crickets_at_night.wav` — ATTRIBUTION REQUIRED
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\night\sb365_crickets_at_night.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\night\originals\sb365_crickets_at_night.wav` (pcm_s16le ([1][0][0][0] / 0x0001), 32000 Hz, stereo, s16, 1024 kb/s)
- Source page: https://soundbible.com/365-Crickets-At-Night.html
- Direct file: https://soundbible.com/grab.php?id=365&type=wav
- Author: Mike Koenig  |  Source: SoundBible.com
- License: [Creative Commons Attribution 3.0 (CC BY 3.0)](https://creativecommons.org/licenses/by/3.0/)
- Retrieved: 2026-12-09  |  Duration: 15.61 s, peak -24.8 dBFS, RMS -42.5 dBFS
- Description: A nice little recording of crickets at night recorded in my backyard with my handy dandy Zoom H4
- Attribution: "Crickets At Night" by Mike Koenig (SoundBible.com), CC BY 3.0

### thunder

#### `nps_thunder_rolling_rain.wav`
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\thunder\nps_thunder_rolling_rain.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\thunder\originals\nps_thunder_rolling_rain.mp3` (mp3 (mp3float), 44100 Hz, mono, fltp, 128 kb/s)
- Source page: https://www.nps.gov/subjects/sound/sounds-thunder.htm
- Direct file: https://www.nps.gov/nps-audiovideo/legacy/mp3/nri/avElement/nri-Thunder.mp3
- Author: National Park Service (NPS) Natural Sounds and Night Skies Division  |  Source: NPS Sound Gallery
- License: [Public domain (work of the U.S. federal government, NPS)](https://www.nps.gov/aboutus/disclaimer.htm)
- Retrieved: 2026-12-09  |  Duration: 46.04 s, peak -0.0 dBFS, RMS -22.5 dBFS
- Description: Rain with loud rolling thunder trailing off.
- Attribution: Not required. Courtesy credit: 'NPS / Natural Sounds and Night Skies Division'.

#### `oga_gregorquendel_thunder_ambience.wav` — ATTRIBUTION REQUIRED
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\thunder\oga_gregorquendel_thunder_ambience.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\thunder\originals\oga_gregorquendel_thunder_ambience.mp3` (mp3 (mp3float), 48000 Hz, stereo, fltp, 320 kb/s, start 0.023021)
- Source page: https://opengameart.org/content/thunder-lightning-ambience-field-recording
- Direct file: https://opengameart.org/sites/default/files/gregor_quendel_-_free_thunder_ambience_-_mp3_0.mp3
- Author: Gregor Quendel  |  Source: OpenGameArt.org
- License: [Creative Commons Attribution 4.0 (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/)
- Retrieved: 2026-12-09  |  Duration: 679.4 s, peak -0.1 dBFS, RMS -32.3 dBFS
- Description: Spring thunder/lightning ambience field recording.
- Attribution: "Thunder / Lightning Ambience - Field Recording" by Gregor Quendel (OpenGameArt.org), CC BY 4.0

#### `oga_inspectorj_thunder_very_close_rain.wav` — ATTRIBUTION REQUIRED
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\thunder\oga_inspectorj_thunder_very_close_rain.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\thunder\originals\oga_inspectorj_thunder_very_close_rain.wav` (pcm_s16le ([1][0][0][0] / 0x0001), 44100 Hz, stereo, s16, 1411 kb/s)
- Source page: https://opengameart.org/content/thunder-very-close-rain-01
- Direct file: https://opengameart.org/sites/default/files/Thunder%2C%20Very%20Close%2C%20Rain%2C%2001.wav
- Author: InspectorJ  |  Source: OpenGameArt.org
- License: [Creative Commons Attribution 3.0 (CC BY 3.0)](https://creativecommons.org/licenses/by/3.0/)
- Retrieved: 2026-12-09  |  Duration: 12.79 s, peak -1.3 dBFS, RMS -21.7 dBFS
- Description: Single close thunder strike with rain; Zoom H1, England 2016.
- Attribution: "Thunder, Very Close, Rain, 01" by InspectorJ (www.jshaw.co.uk), CC BY 3.0

#### `oga_wuxiascrub_rain_long_thunder.wav`
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\thunder\oga_wuxiascrub_rain_long_thunder.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\thunder\originals\oga_wuxiascrub_rain_long_thunder.ogg` (vorbis, 44100 Hz, stereo, fltp, 256 kb/s)
- Source page: https://opengameart.org/content/rain-long-thunder
- Direct file: https://opengameart.org/sites/default/files/rain-thunder.ogg
- Author: WuxiaScrub  |  Source: OpenGameArt.org
- License: [CC0 1.0 Universal (Public Domain Dedication)](https://creativecommons.org/publicdomain/zero/1.0/)
- Retrieved: 2026-12-09  |  Duration: 44.37 s, peak -2.5 dBFS, RMS -22.8 dBFS
- Description: Natural rain with loud long thunder at ~20 s.
- Attribution: Not required.

#### `sb1835_more_thunder_2.wav` — ATTRIBUTION REQUIRED
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\thunder\sb1835_more_thunder_2.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\thunder\originals\sb1835_more_thunder_2.mp3` (mp3 (mp3float), 44100 Hz, stereo, fltp, 139 kb/s, start 0.025057)
- Source page: https://soundbible.com/1835-More-Thunder-2.html
- Direct file: https://soundbible.com/grab.php?id=1835&type=mp3
- Author: Mike Koenig  |  Source: SoundBible.com
- License: [Creative Commons Attribution 3.0 (CC BY 3.0)](https://creativecommons.org/licenses/by/3.0/)
- Retrieved: 2026-12-09  |  Duration: 23.24 s, peak 0.0 dBFS, RMS -23.5 dBFS
- Description: Another field recording of thunder and lightning sounds from a recent spring or early summer rain storm.
- Attribution: "More Thunder 2" by Mike Koenig (SoundBible.com), CC BY 3.0

#### `sb2015_thunder_strike_1.wav` — ATTRIBUTION REQUIRED
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\thunder\sb2015_thunder_strike_1.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\thunder\originals\sb2015_thunder_strike_1.wav` (pcm_s24le ([1][0][0][0] / 0x0001), 44100 Hz, stereo, s32 (24 bit), 211)
- Source page: https://soundbible.com/2015-Thunder-Strike-1.html
- Direct file: https://soundbible.com/grab.php?id=2015&type=wav
- Author: Mike Koenig  |  Source: SoundBible.com
- License: [Creative Commons Attribution 3.0 (CC BY 3.0)](https://creativecommons.org/licenses/by/3.0/)
- Retrieved: 2026-12-09  |  Duration: 21.36 s, peak 0.0 dBFS, RMS -19.6 dBFS
- Description: 1 of 3 thunder or lightning strikes that were recorded very clean and crisp during a very strong summer storm.
- Attribution: "Thunder Strike 1" by Mike Koenig (SoundBible.com), CC BY 3.0

#### `sb907_distant_thunder.wav` — ATTRIBUTION REQUIRED
- WAV: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\thunder\sb907_distant_thunder.wav`
- Original: `C:\Users\aksha\Desktop\Echelon-media\audio\sfx\raw\thunder\originals\sb907_distant_thunder.wav` (pcm_s16le ([1][0][0][0] / 0x0001), 44100 Hz, stereo, s16, 1411 kb/s)
- Source page: https://soundbible.com/907-Distant-Thunder.html
- Direct file: https://soundbible.com/grab.php?id=907&type=wav
- Author: Mike Koenig  |  Source: SoundBible.com
- License: [Creative Commons Attribution 3.0 (CC BY 3.0)](https://creativecommons.org/licenses/by/3.0/)
- Retrieved: 2026-12-09  |  Duration: 17.76 s, peak -0.0 dBFS, RMS -24.1 dBFS
- Description: Distant thunder / lightning bolt in the distance (summer storm recording).
- Attribution: "Distant Thunder" by Mike Koenig (SoundBible.com), CC BY 3.0

## Caveats for the mix

- NPS Fort McHenry cannon and SoundBible 909 cannon blast are 16 kHz, lo-fi: use as body layers only.
- `oga_ezduzziteh_horse_trot_foley` is a foley (coconut-style) trot, not a real horse.
- Crowd files are modern crowds (sports cheer/boo, game-dev shouting, Gregor Quendel stadium-style cheering). Pitch/EQ and layer them; avoid intelligible modern words.
- Commons `3 Volley Salute` is a modern US Army rifle salute (blank fire). Usable as distant volley, not close-up flintlock detail.
- Distant fireworks (Commons ezwa, Radio Aporee) stand in for distant cannon/booms. Check for crowd voices.
- Radio Aporee field recordings contain real-world backgrounds: Sevilla hooves (tourist voices), Military Horses London (traffic), tawny owl (aircraft overhead, crows), Katwijk flag (sea wind). Use `selection.json` windows and verify spectrally.
- Hawick Drum & Fife includes a fife melody (traditional tune). Use the drum passages or duck under the score.
- Real cannon field recordings (Radio Aporee, PD Mark): Gianicolo noon gun Rome (single loud shot at ~2:44 + city echo/bells), Nyhavn Copenhagen salute (distant, regular shots under tourist foreground), Kootwijk (distant modern artillery + chaffinches). These are the best *distant cannon* material.
- Thimras (OGA) cannon/hit set is CC0 game SFX made from recordings; clean and full-band, which makes it the best close-cannon option.
- **Best period material:** `aporee_napoleonic_battle_reenactment_lidzbark_part1/2` (PD Mark, 662 s + 428 s) is a real Napoleonic re-enactment (1807 campaign) with black-powder volleys/cannon/drums. Expect spectators/PA announcements. `selection.json` lists the detected reports (`kind: volley`) and the most stationary bed window.
- `aporee_soldiers_running_cries_taipei` (modern soldiers' running cadence, Mandarin) and `aporee_military_salute_guard_karachi` (guard drill stamping + commands) are modern. Use them as texture or pitch/filter so words are not intelligible.
- No real cavalry charge with shouts was found under acceptable licenses. Build it by layering (gallop + crowd/army shouts + distant booms).

## Rejected / not used sources

- **freesound.org**: downloads require login (and many files are CC BY-NC). Not used.
- **BigSoundBank** (CC0, Joseph SARDIN): downloads gated by an anti-bot form/countdown, so they were not automated. *Manual browser option for sound-design*: https://bigsoundbank.com/ ids 1023 "Explosion far away #1", 1806–1808 explosions (CC0).
- **SoundBible** items under "Personal Use Only", "Sampling Plus 1.0", or CC BY-NC: rejected per brief. Several cannon/musket/battle items fall here.
- **OGA "gunshot-sounds" (Tabasco, sounds.zip)**: page says CC0 but the bundled creativecommons.txt says CC BY 3.0 (Vincent Sevedge). License conflict, so skipped.
- **OGA footsteps_0.zip**: per-folder freesound licenses, mixed/unclear. Skipped.
- **archive.org "SSE Library" / "Red Library" uploads**: claim CC0 but appear to be re-uploaded commercial libraries. Provenance unclear, so skipped.
- **Wikimedia Commons Dragout War Sounds** (CC0): modern automatic gunfire, wrong era. **US Army Band** marches/fife tracks: music, not SFX.
- **.7z packs on OGA** (e.g. Thimras metal steps, qubodup naval set): not extractable with the stdlib toolchain. Skipped.
- Anything GPL-only, synthesised (sfxr/chiptune) or sci-fi: out of scope (recorded only).
- Commons `Thunder crack 2B.wav` (Jud McCranie, CC BY-SA 4.0): 404 at download time, not included.
- SoundBible ids 751 / 1835: WAV rendition returned an empty (1-byte) file. Retried via the MP3 rendition (see manifest if present).

## Combined attribution block (CC BY / CC BY-SA files)

Paste into trailer credits / description when any of these files (or derivatives) are used. CC BY-SA files: derivatives of those *sound files* must stay under BY-SA. The trailer as a collective work only needs the credit.

```text
"Campfire sound ambience" by Glaneur de sons (Wikimedia Commons), CC BY 3.0
"Fire" by Mike Koenig (SoundBible.com), CC BY 3.0
"Fire Burning" by JaBa (SoundBible.com), CC BY 3.0
"Crackling Fireplace" by Daniel Simion (SoundBible.com), CC BY 3.0
"Free Crowd Cheering Sounds" by Gregor Quendel (OpenGameArt.org), CC BY 4.0
"5 Sec Crowd Cheer" by Mike Koenig (SoundBible.com), CC BY 3.0
"Crowd Boo And Heckles" by Mike Koenig (SoundBible.com), CC BY 3.0
"Hawick Common Riding - Drum & Fife Recording" by Felicity Ford (Radio Aporee / archive.org, https://archive.org/details/aporee_18229_21177), CC BY-SA 3.0
"Snare drum unmuffled" by Clngre (Wikimedia Commons), CC BY-SA 3.0
"Civil War Drummer" by DrumM8 (SoundBible.com), CC BY 3.0
"Drum Roll" by Mike Koenig (SoundBible.com), CC BY 3.0
"Bomb" by Mike Koenig (SoundBible.com), CC BY 3.0
"Mortar Blast" by Mike Koenig (SoundBible.com), CC BY 3.0
"Blast" by Mike Koenig (SoundBible.com), CC BY 3.0
"Katwijk - drapeau (flag in the wind)" by Vincent Duseigne (Radio Aporee / archive.org, https://archive.org/details/aporee_43461_49501), CC BY 3.0
"Flags, Ulverston, The Gill" by Dan Fox / Sound Intervention (Radio Aporee / archive.org, https://archive.org/details/aporee_10033_11977), CC BY-SA 3.0
"Cloth swing sounds" by Vinrax (OpenGameArt.org), CC BY 3.0
"Malton - hooves on a metalled road" by david m (Radio Aporee / archive.org, https://archive.org/details/aporee_58646_67294), CC BY 3.0
"Helperthorpe - horse walking" by david m (Radio Aporee / archive.org, https://archive.org/details/aporee_58578_67208), CC BY 3.0
"Horse Gallop Loop" (gallop_01) recorded by Alan McKinney (alanmcki), edited by AntumDeluge (OpenGameArt.org), CC BY 3.0
"Horse Gallop Loop" (gallop_02) recorded by Alan McKinney (alanmcki), edited by AntumDeluge (OpenGameArt.org), CC BY 3.0
"Horse Neigh" by Mike Koenig (SoundBible.com), CC BY 3.0
"Galloping Horse" by Mike Koenig (SoundBible.com), CC BY 3.0
"Soldiers Marching" by Mike Koenig (SoundBible.com), CC BY 3.0
"Sword Clash" by Gravity Sound (Wikimedia Commons), CC BY 4.0
"Swords Collide" by Sound Explorer (SoundBible.com), CC BY 3.0
"Sword Strike And Clash" by Mike Koenig (SoundBible.com), CC BY 3.0
"Swords Clashing" by Mike Koenig (SoundBible.com), CC BY 3.0
"Nature sounds ambience in a Dordogne pond" by Glaneur de sons (Wikimedia Commons), CC BY 3.0
"Crickets" by dklon (OpenGameArt.org), CC BY 3.0
"Barred Owl Call" by snottyboy (SoundBible.com), CC BY 3.0
"Crickets At Night" by Mike Koenig (SoundBible.com), CC BY 3.0
"Thunder / Lightning Ambience - Field Recording" by Gregor Quendel (OpenGameArt.org), CC BY 4.0
"Thunder, Very Close, Rain, 01" by InspectorJ (www.jshaw.co.uk), CC BY 3.0
"More Thunder 2" by Mike Koenig (SoundBible.com), CC BY 3.0
"Thunder Strike 1" by Mike Koenig (SoundBible.com), CC BY 3.0
"Distant Thunder" by Mike Koenig (SoundBible.com), CC BY 3.0
"Wind Blowing" by Mike Koenig (SoundBible.com), CC BY 3.0
```

Public-domain / CC0 sources (credit appreciated, not required): U.S. National Park Service Sound Gallery, SoundBible public-domain uploads, OpenGameArt CC0 authors (Thimras, AntumDeluge, PagDev, kurt, StarNinjas, rubberduck, Vehicle/Jan Schupke, etc.), Wikimedia Commons PD/CC0 uploaders, Radio Aporee PD-Mark contributors.
