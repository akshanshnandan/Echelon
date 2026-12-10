# LICENSE recommendation (for the owner)

Status: **recommendation only. No LICENSE file has been added.** Choosing a licence is the copyright holder's decision, and this note is not legal advice.

## Why this matters now

- `main` has **no LICENSE file**. Without one, the code is "all rights reserved" by default. People can read it on GitHub, but they have no permission to reuse, modify or redistribute it.
- The site's About dialog (`LaunchHome.tsx`) says **"Echelon is open source."** That claim is inaccurate until a licence is added. Either add a licence or change that line. The marketing package and the playtest kit already avoid the phrase on purpose. They say "the code is public on GitHub".
- The trailers, the X calendar and any outside contributor will all need a clear answer.

## Who holds the copyright

`git shortlog -sne origin/main` shows a single author (two spellings of the same name and email). There are no outside contributors, so the owner can choose any licence without asking anyone. Commits made with AI coding assistants carry `Assisted-by` trailers. They don't add other human rights-holders, but it's worth mentioning in the README for transparency.

## Recommendation

| Part of the repo | Recommended licence | Why |
|---|---|---|
| **Code** (`echelon/`, `scripts/`, `web/src/`, `trailers/` source, tests) | **Apache-2.0**, or MIT if you prefer brevity | Both are permissive and compatible with every dependency in use. Apache-2.0 adds an explicit patent grant and a NOTICE mechanism, which suits a research platform others may build on. MIT is shorter and equally common for games. |
| **Docs and research write-ups** (`docs/`, `README.md`) | **CC BY 4.0** | Lets others quote results and figures with credit |
| **Trained models and checkpoints** (`models/*.onnx`, `docs/phase38c/checkpoints/*.zip`) | Same as the code (Apache-2.0), stated explicitly in the README | They are produced by the repo's own training code from the deterministic simulator, with no third-party training data |
| **Research data** (`web/public/research/*.json`, replays) | CC BY 4.0 (or CC0 if you want maximum reuse) | Data and results |

**Alternative, if you want to keep the game itself proprietary later:** license the code and research under Apache-2.0 now, and reserve the name "Echelon", logos and future art in a short `TRADEMARKS.md`/README note. A permissive code licence does not grant trademark rights. Copyleft (GPL/AGPL) is also possible, but it discourages reuse in research code, and AGPL would bind any hosted fork of the multiplayer server. Choose it only if that is the goal.

## Third-party material keeps its own licence

A LICENSE file covers only what the owner wrote. These keep their own terms and must stay credited:

| Material | Licence | Where credited |
|---|---|---|
| Cormorant Garamond, Source Sans 3 (`web/public/fonts/`) | SIL OFL 1.1 | `web/public/fonts/OFL-*.txt` (already present) |
| Trailer music samples: VSCO-2 Community Edition | CC0 | `trailers/CREDITS.md` |
| Trailer SFX ("Horse Gallop Loop" and five others) | CC BY 3.0, plus PD/CC0 recordings | `trailers/CREDITS.md`. Rendered trailers are not in git |
| npm and Python dependencies | Their own licences (all permissive in current use: MIT/BSD/Apache, e.g. React, Three.js, FastAPI, Stable-Baselines3, Gymnasium) | Their package metadata. No action needed for source distribution |

**Check before licensing** the art in git whose origin isn't documented here: `web/public/regiments/*.webp`, `web/public/launch/*` (including the older `echelon-trailer.mp4` and its audio), `web/public/cursors/`, `web/public/textures/`, the favicon, and the design-reference images under `docs/`. If any was AI-generated, made by someone else or taken from a stock site, list its source and terms in a `web/public/CREDITS.md` (or exclude it from the CC licence) before declaring the whole repo licensed.

## Suggested steps (owner)

1. Pick the code licence (Apache-2.0 recommended) and add the standard text as `LICENSE` at the repo root. GitHub's "Add file → Create new file → LICENSE" offers templates.
2. Add a "License" section to `README.md`: code and models under Apache-2.0, docs and research data under CC BY 4.0, third-party assets under their own licences (link `trailers/CREDITS.md` and the font OFL files).
3. Resolve the art-provenance check above.
4. Only then keep or restore "open source" in the About dialog and in public posts.
5. Optional: add `"license": "Apache-2.0"` to `web/package.json`, and add SPDX headers to new files.
