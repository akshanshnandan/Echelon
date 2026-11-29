# AI Laboratory interface rules

The current Lab redesign favors the battlefield and underlying measurements. It removes the old oversized research heading, decorative section number, and repeated marketing cards from this view. The rest of the site still needs a separate product-wide design pass.

- **Typography:** use the existing Cormorant Garamond face for short headings and DM Sans for controls, data, and explanations. The Lab title scales from 36 to 52 px; section headings use 32 px. Labels use sentence case except established game vocabulary.
- **Color:** dark field green (`#1d2e31`/`#223538`) supports long inspection; pale text (`#e9eee9`) and gold (`#d9bc83`) identify current controls and verified data links. Heatmap strength varies by opacity while numeric scores remain visible, so meaning does not depend on color alone.
- **Spacing:** 12–26 px gaps keep controls close to the chart, matrix, or recording they change. The Arena gives most horizontal space to the battlefield and stacks on narrow screens.
- **Interaction:** view tabs are actual buttons; filters are labeled native selects. Archived recording playback keeps pause, speed, and timeline controls. Research artifacts load from versioned static JSON and show an error when unavailable. Public live inference is clearly unavailable.
- **Evidence:** every score, interval, loss series, registry hash, and battle comes from a committed versioned artifact. Uploaded recordings are labeled separately from bundled verified ones. Development scenarios are clearly labeled; no universal rank is inferred.
- **Accessibility:** semantic headings, tables, row headers, button labels, chart `role=img` with a text description, visible selected states, responsive overflow for dense matrices, and reduced-motion support inherited from the site. A future pass should test keyboard and screen-reader navigation across the full application.
