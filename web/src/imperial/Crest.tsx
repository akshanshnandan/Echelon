// Original Echelon heraldry: a crimson heater shield charged with three gold chevrons stepped
// in echelon (the formation the game is named after), under a five-pointed star and inside a
// laurel wreath. Hand-authored SVG; no eagle or national arms are copied.
import { useId } from "react";

function wreathLeaves(id: string) {
  const leaves = [];
  for (const side of [1, -1] as const) {
    for (let index = 0; index < 9; index++) {
      const degrees = 250 - index * 15.5;
      const angle = degrees * Math.PI / 180;
      const left = 60 + 47 * Math.cos(angle), y = 62 - 47 * Math.sin(angle);
      const x = side === 1 ? left : 120 - left;
      const rotation = side * (180 - degrees) + side * 18;
      leaves.push(<ellipse key={`${side}-${index}`} cx={x.toFixed(2)} cy={y.toFixed(2)} rx="4.1" ry="9"
        transform={`rotate(${rotation.toFixed(1)} ${x.toFixed(2)} ${y.toFixed(2)})`} fill={`url(#${id}-gold)`}
        stroke="#4a3216" strokeWidth=".8" />);
    }
  }
  return leaves;
}

export function Crest({ size = 120, className, title }: { size?: number; className?: string; title?: string }) {
  const id = useId().replace(/:/g, "");
  return <svg className={className ?? "imperial-crest"} viewBox="0 0 120 120" width={size} height={size}
    role={title ? "img" : undefined} aria-hidden={title ? undefined : true} focusable="false">
    {title && <title>{title}</title>}
    <defs>
      <linearGradient id={`${id}-gold`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#f6e2a8" /><stop offset=".38" stopColor="#d1a95f" />
        <stop offset=".7" stopColor="#8f6629" /><stop offset="1" stopColor="#d7b26a" />
      </linearGradient>
      <linearGradient id={`${id}-crimson`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#922a22" /><stop offset=".6" stopColor="#6a1b16" /><stop offset="1" stopColor="#3e0f0c" />
      </linearGradient>
    </defs>
    {/* Wreath stems, then leaves. */}
    <path d="M52 108C26 98 12 76 15 48M68 108c26-10 40-32 37-60" fill="none" stroke={`url(#${id}-gold)`} strokeWidth="2.6" strokeLinecap="round" />
    {wreathLeaves(id)}
    {/* Ribbon tie. */}
    <path d="M44 104l16 6 16-6-4 9-12-3-12 3z" fill={`url(#${id}-crimson)`} stroke={`url(#${id}-gold)`} strokeWidth="1.4" strokeLinejoin="round" />
    {/* Shield. */}
    <path d="M36 32h48v30c0 19-11 32-24 38-13-6-24-19-24-38z" fill={`url(#${id}-crimson)`} stroke={`url(#${id}-gold)`} strokeWidth="3.4" strokeLinejoin="round" />
    <path d="M40.5 36h39v26c0 16-9 27-19.5 32.4C49.5 89 40.5 78 40.5 62z" fill="none" stroke="#e7c47a66" strokeWidth=".9" />
    {/* Three chevrons stepped in echelon. */}
    {[0, 1, 2].map(step => <path key={step} d={`M${44 + step * 3} ${58 + step * 11}l${16 - step * 3} -11 ${16 - step * 3} 11`}
      fill="none" stroke={`url(#${id}-gold)`} strokeWidth="5" strokeLinejoin="miter" strokeLinecap="butt" />)}
    {/* Star. */}
    <path d="M60 6l3.6 7.6 8.3 1-6.1 5.7 1.6 8.2L60 24.4l-7.4 4.1 1.6-8.2-6.1-5.7 8.3-1z" fill={`url(#${id}-gold)`} stroke="#4a3216" strokeWidth=".8" strokeLinejoin="round" />
  </svg>;
}

/** Thin engraved rule with a centred star, used under the wordmark and page headings. */
export function OrnamentRule({ className }: { className?: string }) {
  const id = useId().replace(/:/g, "");
  return <svg className={className ?? "imperial-ornament-rule"} viewBox="0 0 320 24" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id={`${id}-fade`} x1="0" x2="1">
        <stop offset="0" stopColor="#c8a05c" stopOpacity="0" /><stop offset=".25" stopColor="#c8a05c" />
        <stop offset=".75" stopColor="#c8a05c" /><stop offset="1" stopColor="#c8a05c" stopOpacity="0" />
      </linearGradient>
    </defs>
    <path d="M8 12h126M186 12h126" stroke={`url(#${id}-fade)`} strokeWidth="1.4" />
    <path d="M30 15.5h104M186 15.5h104" stroke={`url(#${id}-fade)`} strokeWidth=".6" />
    <path d="M136 12c6-6 12-6 16 0-4 6-10 6-16 0zM184 12c-6-6-12-6-16 0 4 6 10 6 16 0z" fill="#c8a05c" />
    <circle cx="160" cy="12" r="8.4" fill="none" stroke="#c8a05c" strokeWidth="1.2" />
    <path d="M160 5.6l1.9 4.1 4.4.5-3.3 3 .9 4.4-3.9-2.2-3.9 2.2.9-4.4-3.3-3 4.4-.5z" fill="#e3c27e" />
  </svg>;
}

/**
 * A gilded laurel spray that flanks the crest on the homepage, rising outward like a wing.
 * `side="left"` grows to the left of the crest; `"right"` is its mirror. Decorative only.
 */
export function LaurelSpray({ side, className }: { side: "left" | "right"; className?: string }) {
  // Stem: cubic Bezier from the crest (bottom right) out to the tip (top left).
  return <Laurel side={side} className={className} viewBox="0 0 150 100" stem={[[146, 90], [112, 88], [58, 72], [10, 18]]} />;
}

/**
 * An upright gilded laurel branch that brackets a page title, as on the AI Arena reference.
 * `side="left"` curves round the left of the title; `"right"` is its mirror. Decorative only.
 */
export function LaurelBranch({ side, className }: { side: "left" | "right"; className?: string }) {
  return <Laurel side={side} className={className} viewBox="0 0 64 128" count={8} stem={[[54, 122], [10, 108], [4, 46], [42, 8]]} />;
}

type Point = [number, number];

function Laurel({ side, className, viewBox, stem, count = 9 }: {
  side: "left" | "right"; className?: string; viewBox: string; stem: [Point, Point, Point, Point]; count?: number;
}) {
  const id = useId().replace(/:/g, "");
  const [p0, p1, p2, p3] = stem;
  const at = (t: number) => {
    const u = 1 - t;
    const x = u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0];
    const y = u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1];
    const dx = 3 * u * u * (p1[0] - p0[0]) + 6 * u * t * (p2[0] - p1[0]) + 3 * t * t * (p3[0] - p2[0]);
    const dy = 3 * u * u * (p1[1] - p0[1]) + 6 * u * t * (p2[1] - p1[1]) + 3 * t * t * (p3[1] - p2[1]);
    return { x, y, heading: (Math.atan2(dy, dx) * 180) / Math.PI };
  };
  const leaves = [];
  for (let index = 0; index < count; index++) {
    const t = .1 + index * (.84 / (count - 1));
    const { x, y, heading } = at(t);
    const size = 1.15 - index * .055;
    for (const flank of [1, -1] as const) {
      // Leaves point forward along the stem, splayed 38 degrees to either flank. Base shape points along +x.
      const rotation = heading + flank * 38;
      leaves.push(<g key={`${index}${flank}`} transform={`translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${rotation.toFixed(1)}) scale(${size.toFixed(3)})`}>
        <path d="M0 0C5-5.2 13-5.6 19 0 13 5.6 5 5.2 0 0z" fill={`url(#${id}-leaf)`} stroke="#3e2a12" strokeWidth=".7" />
        <path d="M1.5 0H16" stroke="#5a3d1a" strokeWidth=".6" opacity=".8" />
      </g>);
    }
  }
  const tip = at(1);
  return <svg className={className} viewBox={viewBox} aria-hidden="true" focusable="false"
    style={side === "right" ? { transform: "scaleX(-1)" } : undefined}>
    <defs>
      <linearGradient id={`${id}-leaf`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#f6e2a8" /><stop offset=".45" stopColor="#d1a95f" />
        <stop offset=".8" stopColor="#8f6629" /><stop offset="1" stopColor="#b88f4c" />
      </linearGradient>
    </defs>
    <path d={`M${p0} C${p1} ${p2} ${p3}`} fill="none" stroke="#b88f4c" strokeWidth="2.4" strokeLinecap="round" />
    {leaves}
    <path d="M0 0C5-5.2 13-5.6 19 0 13 5.6 5 5.2 0 0z" fill={`url(#${id}-leaf)`} stroke="#3e2a12" strokeWidth=".7"
      transform={`translate(${tip.x.toFixed(2)} ${tip.y.toFixed(2)}) rotate(${tip.heading.toFixed(1)}) scale(.75)`} />
  </svg>;
}
