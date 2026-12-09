# Social copy for the trailers (drafts; NOT published)

Nothing here has been posted. The owner decides what goes out, and when.

## Trailer One: "The Battle of Intelligence"

**Video:** `Echelon-media\trailers\echelon-t1-battle-of-intelligence-v4.mp4`
**15 s cut:** `…-v4-cut15.mp4` (14.7 s: hook + 0/64, then 62/64 distinct games, qualifier, end card; `render/cut.ps1 -Segments "0-5.8,17.4-26.6"`)
**Promo still:** `Echelon-media\trailers\t1-social-v4\echelon-t1-still-1920x1080.png` / `-1200x675.png` (frame 435 = 14.5 s, blue cuirassiers, seed 81001)
**Package:** `Echelon-media\trailers\t1-social-v4\` (cut, stills, caption, ideas, credits)

> **v4 correction (2026-12-09).** v3 showed "70 WINS / 72 HELD-OUT MATCHES". On fixed Crossroads, seeds 81001 and 81003 produce identical games, so 70/72 double-counts. Deduplicated by replay digest, the result is **62 wins in 64 distinct games** (`docs/workstreams/c-ai-claims.md`, `scripts/audit_ai_claims.py`). v4 shows that figure. Do not post v3 or the `t1-social\` package. The pilot's "0 WINS / 64" is still true (0 of 56 distinct).

**X caption** (it must keep the qualification):

> My first RTS AI lost all 64 held-out battles.
>
> A different approach to decisions won 62 of 64 distinct held-out games, vs. four handcrafted AI generals (the action setup and evaluation also changed).
>
> Every battle shot is a real replay. Open source: playechelon.org

(265 characters; 273 as X counts the link, under the 280 limit.)

Do not say "trained longer", "beats humans", or "superhuman". Never use a bare "70/72"; if it appears at all, write "70 of 72 evaluation battles (62 of 64 distinct games)". If the post links the 500k continuation, write "61 of 72 (53 of 64 distinct)" with the same qualification.

**Alt text:** "Re-rendered real replays of a Napoleonic-era battle. A blue AI-controlled army first loses, then wins with cavalry charges and volleys. On-screen text: 0 wins / 64 matches; 62 wins / 64 distinct held-out games vs four handcrafted AI generals."

## Trailer Two: "The War Never Sleeps" (concept)

**Video:** `Echelon-media\trailers\echelon-t2-the-war-never-sleeps.mp4`
**15 s cut:** `…-cut15.mp4` (charge/volley, "WHEN YOU LOG OFF…", "YOUR AI GENERALS HOLD THE LINE.", end card; `-Segments "15.6-19.4,26.4-29.9,34.6-38.4,48.6-52.9"`)
**Promo still:** `Echelon-media\trailers\t2-social\echelon-t2-still-1920x1080.png` / `-1200x675.png` (frame 495 = 16.5 s, cuirassier charge; concept tag in frame)
**Package:** `Echelon-media\trailers\t2-social\`

**X caption:**

> CONCEPT / FUTURE VISION, not gameplay.
>
> What if the war never stopped? Nations rise, empires fall, and when you log off, your AI generals hold the line.
>
> This is the world Echelon is building toward. Follow the development: playechelon.org

Do not add release dates, "Coming Soon", or feature promises. Keep the concept label in the first line.

**Alt text:** "Concept trailer, labelled future vision. Napoleonic armies on a campaign map, a siege, a war council, a cavalry charge at golden hour, a moonlit fortress defence, and a dawn dispatch."

## Three follow-up content ideas

1. **"Watch the AI think" (real replay breakdown, 20–30 s).** Freeze the 81001 replay at three of the learned general's real orders, using the gold arcs from `commands`. Add a one-line caption for each: why that order, and what happened next. Every frame is a real replay with a provenance tag.
2. **"Same map, two generals" (split screen, 15 s).** On the left, the 0/64 pilot losing its line (seed 53001). On the right, the 100k candidate winning (seed 81001). Pin the qualification ("different action setup and evaluation") under the split. This works as a before/after hook.
3. **"How a replay becomes a film" (behind the scenes, 20 s).** Start on the top-down research view of a recording. Cut to the same tick re-rendered in 3D, then to the waveform of the CC0 orchestral score hitting the same charge event. Message: open source, deterministic, every effect driven by recorded events. Invite contributors.

## Required audio attributions (CC BY 3.0)

Publish these alongside each post: in the post body, the first reply, or a linked credits page. Only files actually used in each mix are listed.

**Trailer One (v3 and v4, same mix):**
- "Horse Gallop Loop" (gallop_01, gallop_02), recorded by Alan McKinney (alanmcki) and edited by AntumDeluge (OpenGameArt.org), CC BY 3.0. https://opengameart.org/content/horse-gallop-loop

**Trailer Two:**
- "Katwijk – drapeau (flag in the wind)" by Vincent Duseigne (Radio Aporee / archive.org), CC BY 3.0. https://archive.org/details/aporee_43461_49501
- "Horse Gallop Loop" (gallop_01, gallop_02), recorded by Alan McKinney (alanmcki) and edited by AntumDeluge (OpenGameArt.org), CC BY 3.0. https://opengameart.org/content/horse-gallop-loop
- "Galloping Horse" by Mike Koenig (SoundBible.com), CC BY 3.0. https://soundbible.com/1302-Galloping-Horse.html
- "Crickets At Night" by Mike Koenig (SoundBible.com), CC BY 3.0. https://soundbible.com/365-Crickets-At-Night.html
- "Wind Blowing" by Mike Koenig (SoundBible.com), CC BY 3.0. https://soundbible.com/634-Wind-Blowing.html
- "Crackling Fireplace" by Daniel Simion (SoundBible.com), CC BY 3.0. https://soundbible.com/2178-Crackling-Fireplace.html

**Courtesy credits** (not required): NPS Natural Sounds and Night Skies Division; Carlos Santos, "Flags on wind (Lisbon)"; Radio Aporee.

**Music:** original score by the Echelon project, performed with VSCO-2 Community Edition samples (Versilian Studios, CC0). Fonts: Cinzel and Source Sans 3 (SIL OFL 1.1).

Full machine-readable lists: `Echelon-media\audio\t1_locked\t1v3_sfx_credits.json` and `t2_locked\t2_sfx_credits.json`.

### Compact credit reply (fits in one post)

> Music: original score (VSCO-2 CE samples, CC0). SFX incl. CC BY 3.0: Alan McKinney/AntumDeluge "Horse Gallop Loop" (OpenGameArt); T2 also Vincent Duseigne (Radio Aporee), Mike Koenig & Daniel Simion (SoundBible). Public-domain NPS recordings.
