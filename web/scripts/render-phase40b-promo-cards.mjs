// Render transparent 1920x1080 title cards for the Phase 40B learning promo (v2).
// Usage: node web/scripts/render-phase40b-promo-cards.mjs <output-directory>
// Historical (not used by the live site). The ledger figures below count evaluation battles; as distinct
// games they are 100k 62/64, 500k 53/64 and pilot 0/56. See docs/workstreams/c-ai-claims.md (D1, D2).
import { resolve } from "node:path";
import { renderCards } from "./promo-cards-lib.mjs";

const output = resolve(process.argv[2] ?? "promo-cards");

export const cards = {
  "01-hook": `<div class="band top"><div class="eyebrow">Echelon · AI generals</div><h1>My first RTS AI lost<br><em>64 of 64</em> battles</h1></div>`,
  "02-change": `<div class="band top"><div class="eyebrow">The fix</div><h1>So I changed how it<br>chooses its orders</h1></div>`,
  "03-replay": `<div class="tag"><b>Recorded replay · not live</b><span>Blue: trained AI · Red: Balanced</span></div>`,
  "04-results": `<div class="dim"></div><div class="ledger"><div class="eyebrow">Held-out battles vs 4 programmed generals</div>
    <div class="row"><span>100k checkpoint</span><strong>70 / 72</strong></div>
    <div class="row muted"><span>500k continuation</span><strong>61 / 72</strong></div>
    <div class="row muted"><span>First pilot</span><strong>0 / 64</strong></div></div>`,
  "05-closing": `<div class="dim"></div><div class="closing"><h2>Not just more training</h2><p>The action menu, observations and reward changed too.<br>Small held-out grid · one trained seed.</p></div>
    <div class="brand">ECHELON<small>playechelon.org</small></div>`,
};

await renderCards(cards, output);
console.log(output);
