# Deterministic terrain detail checkpoint

Headed Chromium captures at 1920×1080, 1280×720, and 390×844. Woods now contain varied crowns, shadows, and irregular inner contours. Roads and marshes have different surface detail. Every decorative mark stays clipped to the authoritative ellipse; a faint survey line shows its actual extent. The battle rules and terrain patches are unchanged.

The browser regression suite recorded 15v15 at 60 fps, p95 16.7 ms, compared with 59.5 fps and p95 16.7 ms at the preceding HUD checkpoint on the same machine. This is a narrow cadence check, not the requested 4v4/8v8/15v15/25v25 rendering benchmark. Soldier silhouettes, field aspect margins, and forest edge shape still need substantial work.
