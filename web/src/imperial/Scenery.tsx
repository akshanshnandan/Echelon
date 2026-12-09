// Decorative scenery for the homepage: a crimson drape at the left edge and the foreground
// command table (map, wax seal, brass spyglass). Hand-authored SVG, original to Echelon.
// Purely decorative: aria-hidden, never interactive, never claims to be gameplay.
import { useId } from "react";

export function CrimsonDrape({ className }: { className?: string }) {
  const id = useId().replace(/:/g, "");
  const folds = [0, .1, .19, .3, .41, .52, .63, .74, .86, 1];
  return <svg className={className} viewBox="0 0 160 1000" preserveAspectRatio="none" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id={`${id}f`} x1="0" x2="1" y1="0" y2="0">
        {folds.map((offset, index) => <stop key={offset} offset={offset} stopColor={index % 2 ? "#8a2219" : "#3b0e0b"} />)}
      </linearGradient>
      <linearGradient id={`${id}s`} x1="0" x2="0" y1="0" y2="1">
        <stop offset="0" stopColor="#000" stopOpacity=".55" />
        <stop offset=".18" stopColor="#000" stopOpacity="0" />
        <stop offset=".8" stopColor="#000" stopOpacity=".1" />
        <stop offset="1" stopColor="#000" stopOpacity=".65" />
      </linearGradient>
      <linearGradient id={`${id}g`} x1="0" x2="0" y1="0" y2="1">
        <stop offset="0" stopColor="#f0d48e" /><stop offset=".5" stopColor="#b48a45" /><stop offset="1" stopColor="#6e5023" />
      </linearGradient>
      <pattern id={`${id}d`} width="22" height="34" patternUnits="userSpaceOnUse">
        <path d="M11 4c4 6 4 10 0 13-4-3-4-7 0-13zM11 19c3 4 3 7 0 10-3-3-3-6 0-10z" fill="#c8a05c" opacity=".09" />
      </pattern>
    </defs>
    <path d="M0 0h132c-8 120 10 230 2 360-8 120-34 190-26 270 8 90 34 180 22 370H0z" fill={`url(#${id}f)`} />
    <path d="M0 0h132c-8 120 10 230 2 360-8 120-34 190-26 270 8 90 34 180 22 370H0z" fill={`url(#${id}d)`} />
    <path d="M0 0h132c-8 120 10 230 2 360-8 120-34 190-26 270 8 90 34 180 22 370H0z" fill={`url(#${id}s)`} />
    {/* Gold galloon along the leading edge, then the fringe. */}
    <path d="M132 0c-8 120 10 230 2 360-8 120-34 190-26 270 8 90 34 180 22 370" fill="none" stroke={`url(#${id}g)`} strokeWidth="5" />
    <path d="M136 0c-8 120 10 230 2 360-8 120-34 190-26 270 8 90 34 180 22 370" fill="none" stroke="#e7c77d" strokeWidth="7"
      strokeDasharray="1.4 2.6" opacity=".8" />
    {/* Tie-back cord and tassel. */}
    <path d="M0 600c40 18 80 22 112 8" fill="none" stroke={`url(#${id}g)`} strokeWidth="5" strokeLinecap="round" />
    <path d="M0 606c40 18 80 22 112 8" fill="none" stroke="#3b2a12" strokeWidth="1.2" strokeDasharray="3 4" opacity=".7" />
    <g transform="translate(110 612)">
      <circle r="9" fill={`url(#${id}g)`} stroke="#5a3f18" strokeWidth="1" />
      <path d="M-7 8h14l4 16H-11z" fill={`url(#${id}g)`} stroke="#5a3f18" strokeWidth=".8" />
      <path d="M-12 24h24l5 74h-34z" fill={`url(#${id}g)`} />
      <path d="M-10 26v70M-6 26v72M-2 26v72M2 26v72M6 26v72M10 26v70" stroke="#6b4b1f" strokeWidth="1" opacity=".7" />
      <path d="M-14 28h28" stroke="#f3dc9f" strokeWidth="2" />
    </g>
  </svg>;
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
      <path d="M0 120L1000 178V260H0z" fill={`url(#${id}w)`} />
      <path d="M0 120L1000 178V260H0z" fill={`url(#${id}grain)`} />
      <path d="M0 120L1000 178" stroke="#a37744" strokeOpacity=".45" strokeWidth="1.5" />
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
      <g opacity=".7">
        <rect x="180" y="96" width="22" height="7" fill="#701d18" transform="rotate(-8 191 99)" />
        <rect x="212" y="88" width="22" height="7" fill="#701d18" transform="rotate(-8 223 91)" />
        <rect x="372" y="48" width="22" height="7" fill="#26365f" transform="rotate(4 383 51)" />
        <rect x="404" y="58" width="22" height="7" fill="#26365f" transform="rotate(4 415 61)" />
        <path d="M262 84l18-6M266 92l18-6" stroke="#701d18" strokeWidth="2" />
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
