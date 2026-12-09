// Decorative scenery for the homepage: a crimson drape at the left edge and the foreground
// command table (map, wax seal, brass spyglass). Hand-authored SVG, original to Echelon.
// Purely decorative: aria-hidden, never interactive, never claims to be gameplay.
import { useId } from "react";

export function CrimsonDrape({ className }: { className?: string }) {
  // Procedurally rendered velvet (web/scripts/build-scenery.py): folds, damask, gold fringe, tie-back and tassels.
  return <img className={className} src="/imperial/scenery/drape.webp" alt="" aria-hidden="true" decoding="async" />;
}

export function CommandTable({ className }: { className?: string }) {
  const id = useId().replace(/:/g, "");
  return <svg className={className} viewBox="0 0 1000 260" preserveAspectRatio="xMinYMax meet" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id={`${id}w`} x1="0" x2="0" y1="0" y2="1">
        <stop offset="0" stopColor="#4a2c1a" /><stop offset=".45" stopColor="#2c190f" /><stop offset="1" stopColor="#120a06" />
      </linearGradient>
      <pattern id={`${id}grain`} width="420" height="40" patternUnits="userSpaceOnUse">
        <path d="M0 6c90-4 170 5 260 1s120-3 160 0M0 18c120 4 200-5 300 0s90 3 120-1M0 31c70-3 150 4 230 0s130 2 190-2"
          fill="none" stroke="#000" strokeOpacity=".28" strokeWidth="1.1" />
        <path d="M0 12c90-3 180 4 270 0s110-2 150 1" fill="none" stroke="#a06a3c" strokeOpacity=".14" strokeWidth="1" />
      </pattern>
      <pattern id={`${id}wood`} width="512" height="512" patternUnits="userSpaceOnUse" patternTransform="scale(1 .5) skewY(3)">
        <image href="/imperial/textures/dark-wood.webp" width="512" height="512" />
      </pattern>
      <pattern id={`${id}paper`} width="512" height="512" patternUnits="userSpaceOnUse">
        <image href="/imperial/textures/parchment.webp" width="512" height="512" />
      </pattern>
      <radialGradient id={`${id}burn`} cx="50%" cy="45%" r="65%">
        <stop offset=".55" stopColor="#5a3a1a" stopOpacity="0" /><stop offset="1" stopColor="#5a3a1a" stopOpacity=".6" />
      </radialGradient>
      <linearGradient id={`${id}brass`} x1="0" x2="0" y1="0" y2="1">
        <stop offset="0" stopColor="#f4dc9c" /><stop offset=".35" stopColor="#c69a50" /><stop offset=".7" stopColor="#7a5622" /><stop offset="1" stopColor="#b48a45" />
      </linearGradient>
      <linearGradient id={`${id}leather`} x1="0" x2="0" y1="0" y2="1">
        <stop offset="0" stopColor="#6b3a22" /><stop offset=".5" stopColor="#3a1d10" /><stop offset="1" stopColor="#24120a" />
      </linearGradient>
      {/* The table dissolves into the painting on the right instead of ending in a hard edge. */}
      <linearGradient id={`${id}fadeg`} x1="0" x2="1" y1="0" y2="0">
        <stop offset=".62" stopColor="#fff" /><stop offset="1" stopColor="#000" />
      </linearGradient>
      <mask id={`${id}fade`} maskUnits="userSpaceOnUse" x="0" y="0" width="1000" height="260">
        <rect width="1000" height="260" fill={`url(#${id}fadeg)`} />
      </mask>
    </defs>
    {/* Table top seen in perspective, with its front edge. */}
    <g mask={`url(#${id}fade)`}>
      <path d="M0 120L1000 178V236H0z" fill={`url(#${id}wood)`} />
      <path d="M0 120L1000 178V236H0z" fill={`url(#${id}w)`} opacity=".72" />
      <path d="M0 120L1000 178V236H0z" fill={`url(#${id}grain)`} />
      {/* Polished highlight raking across the top, then the bevelled front edge and apron. */}
      <path d="M0 132L1000 188" stroke="#d9a76a" strokeOpacity=".18" strokeWidth="10" />
      <path d="M0 120L1000 178" stroke="#c79a5c" strokeOpacity=".55" strokeWidth="1.6" />
      <path d="M0 236H1000V244H0z" fill="#7a4f2c" />
      <path d="M0 236H1000" stroke="#e0b67a" strokeOpacity=".6" strokeWidth="1.4" />
      <path d="M0 244H1000V260H0z" fill={`url(#${id}wood)`} />
      <path d="M0 244H1000V260H0z" fill="#0b0603" opacity=".6" />
      <path d="M0 247H1000" stroke="#c8a05c" strokeOpacity=".5" strokeWidth="1.5" />
    </g>
    {/* Campaign map. */}
    <g transform="translate(250 96) rotate(3)">
      <path d="M0 22L520 0l28 128L16 168z" fill="#000" opacity=".45" transform="translate(6 10)" />
      <path d="M0 22L520 0l28 128L16 168z" fill={`url(#${id}paper)`} />
      <path d="M0 22L520 0l28 128L16 168z" fill={`url(#${id}burn)`} />
      <g fill="none" stroke="#5a3d22" strokeOpacity=".55" strokeLinecap="round">
        <path d="M30 120c60-30 120-40 190-30s150-20 230-50 80-10 90-12" strokeWidth="2.2" strokeDasharray="7 5" />
        <path d="M60 60c40 10 70 40 140 40" strokeWidth="1.6" strokeDasharray="5 4" />
        <ellipse cx="330" cy="74" rx="62" ry="24" strokeWidth="1" />
        <ellipse cx="330" cy="74" rx="40" ry="14" strokeWidth="1" />
        <ellipse cx="330" cy="74" rx="18" ry="6" strokeWidth="1" />
        <path d="M420 120c20-10 40-30 70-34" strokeWidth="3" stroke="#3f5a6a" strokeOpacity=".4" />
      </g>
      {/* Painted wooden regiment blocks standing on the map (top face, front face, shadow). */}
      {([[180, 96, "#8a2a20", "#4e130e"], [214, 86, "#8a2a20", "#4e130e"], [246, 100, "#8a2a20", "#4e130e"],
        [372, 46, "#344a7a", "#1b2745"], [406, 58, "#344a7a", "#1b2745"]] as const).map(([x, y, top, side]) =>
        <g key={`${x}-${y}`} transform={`translate(${x} ${y})`}>
          <ellipse cx="14" cy="14" rx="17" ry="4" fill="#000" opacity=".35" />
          <path d="M0 4h26v8H0z" fill={side} />
          <path d="M2 0h26l-2 4H0z" fill={top} />
          <path d="M2 0h26" stroke="#f0c890" strokeOpacity=".5" strokeWidth=".8" />
        </g>)}
      <path d="M262 84l18-6M266 92l18-6" stroke="#701d18" strokeWidth="2" opacity=".7" />
      {/* Brass map weight holding the far corner. */}
      <g transform="translate(520 10)">
        <ellipse cx="0" cy="14" rx="16" ry="5" fill="#000" opacity=".4" />
        <path d="M-12 0h24v12h-24z" fill={`url(#${id}brass)`} />
        <ellipse cx="0" cy="0" rx="12" ry="4" fill="#f0d48e" />
        <ellipse cx="0" cy="12" rx="12" ry="4" fill="#7a5622" />
      </g>
      {/* Compass rose. */}
      <g transform="translate(488 40)" fill="#5a3d22" opacity=".6">
        <path d="M0-18l4 14 14 4-14 4-4 14-4-14-14-4 14-4z" />
        <circle r="10" fill="none" stroke="#5a3d22" strokeWidth=".8" />
      </g>
      {/* Wax seal with ribbon. */}
      <g transform="translate(116 118)">
        <path d="M-4 10l-16 40 12-6 6 12 8-42zM6 10l12 38 4-12 12 4-16-36z" fill="#5c1712" />
        <circle r="24" fill="#6b1a15" />
        <circle r="24" fill="none" stroke="#3a0d0a" strokeWidth="3" />
        <circle r="15" fill="none" stroke="#3a0d0a" strokeWidth="1.6" opacity=".8" />
        <path d="M-9 6l9-6 9 6M-9 0l9-6 9 6" fill="none" stroke="#3a0d0a" strokeWidth="2.6" strokeLinejoin="round" />
        <ellipse cx="-8" cy="-10" rx="8" ry="4" fill="#c4584a" opacity=".35" transform="rotate(-30 -8 -10)" />
      </g>
    </g>
    {/* Brass spyglass lying across the table. */}
    <g transform="translate(18 118) rotate(-9)">
      <ellipse cx="200" cy="44" rx="210" ry="9" fill="#000" opacity=".45" />
      <rect x="0" y="6" width="150" height="30" rx="4" fill={`url(#${id}leather)`} />
      <rect x="150" y="9" width="70" height="24" fill={`url(#${id}brass)`} />
      <rect x="220" y="12" width="70" height="18" fill={`url(#${id}brass)`} />
      <rect x="290" y="14.5" width="60" height="13" fill={`url(#${id}brass)`} />
      <rect x="-14" y="2" width="20" height="38" rx="3" fill={`url(#${id}brass)`} />
      <rect x="146" y="6" width="8" height="30" fill={`url(#${id}brass)`} />
      <rect x="216" y="9" width="8" height="24" fill="#f0d48e" />
      <rect x="286" y="12" width="7" height="18" fill="#e8c77f" />
      <rect x="348" y="13" width="9" height="16" rx="2" fill={`url(#${id}brass)`} />
      <path d="M20 10h120M20 32h120" stroke="#000" strokeOpacity=".3" />
    </g>
  </svg>;
}
