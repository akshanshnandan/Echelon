# Trailer Two — "THE WAR NEVER SLEEPS" (53.0 s) — shot list

**CONCEPT / FUTURE VISION.** Everything in this film is invented and scripted for illustration (`trailers/films/two.js`):
a fictional campaign map and nations, a fictional siege, a scripted field battle, a war council, a camp and a night
defence. Nothing is gameplay, replay data or a simulation result, and no feature shown is claimed to exist. The tag
"CONCEPT · FUTURE VISION — NOT GAMEPLAY" (32 px, boxed, top-right) is visible in every frame from 0.15 s to
52.85 s (black head/tail frames only outside it). Title cards are 76 px (end card 40–140 px); the order/dispatch panels use 36–52 px text. The end card says "A FUTURE VISION"; there are no dates, no "coming soon" and no account handles.

| Time (s) | Shot | Look | Text | Sound |
|---|---|---|---|---|
| 0.0–5.0 | Campaign relief map: tokens of five nations march along routes, rivers, borders, fortresses (macro lens, depth of field) | golden lamp-light | WHAT IF THE WAR / NEVER STOPPED? | opening hit, golden swell, wind |
| 5.0–8.6 | Siege battery fires on the fortress city (four guns, smoke, impacts on the bastion) | golden hour | NATIONS RISE. | cannon + stone impacts on each shot, flags, wind |
| 8.6–11.2 | Aerial orbit over the burning star fortress | golden hour | EMPIRES FALL. | distant fire, wind |
| 11.2–15.0 | War council: four allied commanders around the map table in the command tent | warm interior | COMMAND ALONGSIDE / YOUR FRIENDS. | council hits, ticking strings |
| 15.0–17.8 | Low tracking shot alongside the charging cuirassiers | golden hour | — | gallop, battle cue starts 15.0 |
| 17.8–20.0 | Angled three-quarter-rear view along the infantry line as it fires (camera ~2 m behind, 0.8 m high), into the sun (charge hits the enemy flank at 18.15) | backlit | — | volleys, charge impact accent |
| 20.0–22.2 | Field battery fires down the line, farthest gun first | golden hour | — | four cannon shots, impacts |
| 22.2–26.0 | Aerial reveal of the whole battle: two lines in smoke, the routed flank | golden hour | FIGHT FOR / EVERY PROVINCE. | battle ambience, accents |
| 26.0–30.0 | The general on the hill, time-lapse from golden hour through dusk into night | golden → dusk → night | WHEN YOU LOG OFF… | night cue: solo horn, wind |
| 30.0–32.3 | Moonlit camp: tents, campfires, sentries | night | — | campfire, crickets |
| 32.3–34.5 | An AI general receives delegated orders at the map table | lantern | panel "DELEGATED ORDERS — TO: AI GENERAL · II CORPS / HOLD THE FORTRESS OF LORACH UNTIL DAWN" | timpani heartbeat |
| 34.5–37.3 | Night defence: torch-lit attacking columns close on the fortress line under cannon flashes and wall musketry (known limitation: reads more as two lines facing off before a dark wall silhouette than as an assault on the walls) | night | YOUR AI GENERALS / HOLD THE LINE. | cannon, impacts, musketry, fortress cue |
| 37.3–40.0 | From the rampart: the line holds, the columns break and fall back | night | (cont.) | volleys, accents |
| 40.0–44.5 | Dawn over the fortress, flags now blue, crane up | dawn | panel "DISPATCH · DAWN" (three concept events) + "CONCEPT EVENTS · ILLUSTRATIVE" | dawn resolution, wind |
| 44.5–48.2 | Campaign map at dawn, armies move again, pull back to the whole theatre | dawn lamp-light | A WORLD THAT / NEVER STOPS. | rising strings |
| 48.2–53.0 | End card over the darkened map | — | ECHELON / THE WAR NEVER SLEEPS / A FUTURE VISION / playechelon.org / Follow the Development | tutti end hit, decay, fade 52.3–53.0 |

Sound sync: `trailers/audio/cues_t2.mjs` turns the film timeline (`render.mjs --film=two --timeline=…`) into the mix
events, each with a `src` naming the scripted on-screen event behind it, and a `sync` block that places the score
sections on the cuts.
