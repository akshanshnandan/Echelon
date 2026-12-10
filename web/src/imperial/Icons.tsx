// Engraved icon set for the Imperial design system. One drawing language: 24-unit grid,
// 1.6-unit ink strokes with round joins, solid silhouettes only where the object is a solid
// (book boards, busts, cog). Icons inherit `currentColor`; the CSS adds the engraved highlight.
// Hand-authored for Echelon (no third-party icon font or copied artwork).
import type { ReactElement, SVGProps } from "react";

export type IconName =
  | "sabres" | "book" | "regiments" | "laurel" | "scroll" | "cog" | "telescope" | "manual"
  | "horn" | "horn-off" | "close" | "chevron" | "map" | "flag" | "seal" | "home" | "clapper"
  | "shield" | "scales";

const stroke = { fill: "none", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round", strokeLinejoin: "round" } as const;

const LEAF = "M0-2.9C1.25-1.6 1.25 1.1 0 2.4-1.25 1.1-1.25-1.6 0-2.9z";

function leaves(side: 1 | -1) {
  // An open laurel branch rising from the knot at the bottom: pointed leaves set alternately
  // outside and inside the stem, smaller towards the tip. Side 1 is left, -1 the mirror.
  return [24, 50, 76, 102, 128].map((degrees, index) => {
    const angle = degrees * Math.PI / 180;
    const sx = 12 - 8.6 * Math.sin(angle), sy = 11.4 + 8.6 * Math.cos(angle);
    const tangent = (Math.atan2(-Math.sin(angle), -Math.cos(angle)) * 180) / Math.PI + 90; // along the stem, upwards
    const out = index % 2 === 0 ? 1 : -1, offset = 1.35 * out;
    // Offset along the outward normal (away from the wreath centre).
    const lx = sx - offset * Math.sin(angle), ly = sy + offset * Math.cos(angle);
    const x = side === 1 ? lx : 24 - lx;
    const rotation = side * (tangent - out * 28);
    const scale = 1 - index * .07;
    return <path key={`${side}${index}`} d={LEAF} fill="currentColor"
      transform={`translate(${x.toFixed(2)} ${ly.toFixed(2)}) rotate(${rotation.toFixed(1)}) scale(${scale.toFixed(2)})`} />;
  });
}

function cog() {
  const teeth = 8, outer = 9.6, inner = 7.2, points: string[] = [];
  for (let i = 0; i < teeth * 4; i++) {
    const angle = (i / (teeth * 4)) * Math.PI * 2 - Math.PI / 2;
    const radius = i % 4 === 0 || i % 4 === 1 ? outer : inner;
    points.push(`${(12 + Math.cos(angle) * radius).toFixed(2)},${(12 + Math.sin(angle) * radius).toFixed(2)}`);
  }
  return <>
    <polygon points={points.join(" ")} fill="currentColor" />
    <circle cx="12" cy="12" r="3.1" fill="var(--icon-cutout, #d8bc88)" />
  </>;
}

const sabre = <g {...stroke}>
  <path d="M6.2 17.8C10.4 13.6 14.6 9.2 20.6 3.4c-1.2 2.6-4.6 7.6-12.8 15.9" fill="currentColor" strokeWidth="1.1" />
  <path d="M4.6 15.4l4 4" />
  <path d="M6.4 17.6l-2.6 2.6" strokeWidth="2.2" />
  <circle cx="3.3" cy="20.7" r=".9" fill="currentColor" stroke="none" />
</g>;

const drawings: Record<IconName, ReactElement> = {
  sabres: <>{sabre}<g transform="translate(24 0) scale(-1 1)">{sabre}</g></>,
  book: <>
    <path d="M2.6 6.2c3.3-1.3 6.4-1 9.4 1.2 3-2.2 6.1-2.5 9.4-1.2v12.6c-3.3-1.2-6.4-.9-9.4 1.2-3-2.1-6.1-2.4-9.4-1.2z" fill="currentColor" />
    <path d="M12 7.6v12M4.6 8.6c2-.5 3.9-.2 5.6.9M4.6 11.4c2-.5 3.9-.2 5.6.9M13.8 9.5c1.7-1.1 3.6-1.4 5.6-.9M13.8 12.3c1.7-1.1 3.6-1.4 5.6-.9"
      stroke="var(--icon-cutout, #d8bc88)" strokeWidth="1" fill="none" strokeLinecap="round" />
  </>,
  regiments: <>
    <circle cx="5.6" cy="8.6" r="2.3" fill="currentColor" />
    <circle cx="18.4" cy="8.6" r="2.3" fill="currentColor" />
    <path d="M1.4 18.4c0-3 1.8-5 4.3-5 1.2 0 2.2.4 3 1.2-1 1.1-1.6 2.4-1.8 3.8zM22.6 18.4c0-3-1.8-5-4.3-5-1.2 0-2.2.4-3 1.2 1 1.1 1.6 2.4 1.8 3.8z" fill="currentColor" />
    <circle cx="12" cy="7.4" r="3" fill="currentColor" />
    <path d="M6.6 19.6c0-3.9 2.3-6.4 5.4-6.4s5.4 2.5 5.4 6.4z" fill="currentColor" />
  </>,
  laurel: <>
    {/* Victor's cup inside an open laurel wreath tied at the foot. */}
    <path d="M10.6 20.2C6.4 18.6 3.2 15 3.4 8.6M13.4 20.2c4.2-1.6 7.4-5.2 7.2-11.6" {...stroke} strokeWidth="1.05" />
    {leaves(1)}{leaves(-1)}
    <path d="M10.2 19.4l1.8 1.1 1.8-1.1.5 2.3-2.3-.8-2.3.8z" fill="currentColor" />
    {/* Tall victor's goblet (no handles, which read as ears at menu size) and its foot. */}
    <path d="M8.3 4.8h7.4l-.6 3.9c-.4 2.4-1.6 3.6-3.1 3.8-1.5-.2-2.7-1.4-3.1-3.8z" fill="currentColor" />
    <path d="M8.6 6.3h6.8" stroke="var(--icon-cutout, #d8bc88)" strokeWidth=".7" />
    <path d="M11.35 12.4h1.3v2.3h-1.3z" fill="currentColor" />
    <path d="M9.3 14.6h5.4l.7 1.9H8.6z" fill="currentColor" />
  </>,
  clapper: <>
    {/* Film clapperboard: the replay archive. */}
    <path d="M3 9.6h18v9.8a1.4 1.4 0 0 1-1.4 1.4H4.4A1.4 1.4 0 0 1 3 19.4z" fill="currentColor" />
    <path d="M2.6 8.2L19.9 3.6l.8 3-17.3 4.6z" fill="currentColor" />
    <path d="M6.4 6.9l2.4 2.2M10.6 5.8l2.4 2.2M14.8 4.7l2.4 2.2" stroke="var(--icon-cutout, #d8bc88)" strokeWidth="1.3" strokeLinecap="round" />
    <path d="M10.2 12.4l4.8 2.8-4.8 2.8z" fill="var(--icon-cutout, #d8bc88)" />
  </>,
  scroll: <>
    <path d="M6.4 4.4h11.2a2.2 2.2 0 0 1 0 4.4H17v8.8a2.2 2.2 0 0 1-2.2 2.2H4.6a2.2 2.2 0 0 1 0-4.4h1.8z" fill="currentColor" />
    <path d="M17.6 8.8H8.6M4.6 15.4a2.2 2.2 0 0 1 2.2 2.2" stroke="var(--icon-cutout, #d8bc88)" strokeWidth="1" fill="none" />
    <path d="M10.3 10.6l4 2.4-4 2.4z" fill="var(--icon-cutout, #d8bc88)" />
  </>,
  cog: cog(),
  telescope: <>
    <path d="M2.8 12.6l12.6-5.3 1.7 4-12.6 5.3z" fill="currentColor" />
    <path d="M15.8 6.4l3.8-1.6 2 4.8-3.8 1.6z" fill="currentColor" />
    <path d="M10.6 14.6l-3.2 6.2M10.6 14.6l3.2 6.2M10.6 14.6v6.2" {...stroke} />
  </>,
  manual: <>
    <path d="M6.2 3h12.2v15.4H6.6a1.9 1.9 0 0 0 0 3.6h11.8" {...stroke} />
    <path d="M6.2 3h12.2v15.4H6.2A2.2 2.2 0 0 0 4 20.2V5.2A2.2 2.2 0 0 1 6.2 3z" fill="currentColor" />
    <path d="M9 7.4h6.4M9 10.2h4.4" stroke="var(--icon-cutout, #d8bc88)" strokeWidth="1.1" strokeLinecap="round" />
  </>,
  horn: <>
    <path d="M3 9.6h3.4L13.2 5v14l-6.8-4.6H3z" fill="currentColor" />
    <path d="M16.2 9a4.2 4.2 0 0 1 0 6M18.6 6.6a7.6 7.6 0 0 1 0 10.8" {...stroke} />
  </>,
  "horn-off": <>
    <path d="M3 9.6h3.4L13.2 5v14l-6.8-4.6H3z" fill="currentColor" />
    <path d="M16.4 9.4l5 5.2M21.4 9.4l-5 5.2" {...stroke} />
  </>,
  close: <path d="M6 6l12 12M18 6L6 18" {...stroke} strokeWidth="2" />,
  chevron: <path d="M9 5.5l6.5 6.5L9 18.5" {...stroke} strokeWidth="2" />,
  map: <>
    <path d="M2.8 5.8l5.8-2 6.8 2 5.8-2v14.4l-5.8 2-6.8-2-5.8 2z" fill="currentColor" />
    <path d="M8.6 3.8v14.4M15.4 5.8v14.4" stroke="var(--icon-cutout, #d8bc88)" strokeWidth="1" />
  </>,
  flag: <>
    <path d="M5 21V3" {...stroke} strokeWidth="1.8" />
    <path d="M5.8 3.6c4.6-1.6 7.4 1.8 13.4.4v8.6c-6 1.4-8.8-2-13.4-.4z" fill="currentColor" />
  </>,
  seal: <>
    <circle cx="12" cy="11" r="7.4" fill="currentColor" />
    <path d="M8.4 17.4L7 22l3-1.4M15.6 17.4L17 22l-3-1.4" fill="currentColor" />
    <path d="M12 6.8l1.3 2.7 3 .4-2.2 2 .6 3-2.7-1.5-2.7 1.5.6-3-2.2-2 3-.4z" fill="var(--icon-cutout, #d8bc88)" />
  </>,
  home: <path d="M3.4 11.2L12 4l8.6 7.2M5.8 9.6V20h4.4v-5.4h3.6V20h4.4V9.6" {...stroke} />,
  shield: <>
    {/* Heater shield with a chevron: the defensive doctrine. */}
    <path d="M4.2 4.2C7 3.4 9.6 2.8 12 2.4c2.4.4 5 1 7.8 1.8v6.4c0 5.2-3.2 8.8-7.8 11-4.6-2.2-7.8-5.8-7.8-11z" fill="currentColor" />
    <path d="M7.2 13.6L12 9.2l4.8 4.4" stroke="var(--icon-cutout, #d8bc88)" strokeWidth="1.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
  </>,
  scales: <>
    {/* Balance scales: the balanced doctrine. */}
    <path d="M12 3.4v16.2M8 20.6h8M4.4 6.6h15.2" {...stroke} />
    <circle cx="12" cy="3.6" r="1.3" fill="currentColor" />
    <path d="M4.4 6.8L1.8 13M4.4 6.8L7 13M19.6 6.8L17 13M19.6 6.8L22.2 13" {...stroke} strokeWidth="1" />
    <path d="M1.4 13h6c0 1.9-1.3 3.1-3 3.1s-3-1.2-3-3.1zM16.6 13h6c0 1.9-1.3 3.1-3 3.1s-3-1.2-3-3.1z" fill="currentColor" />
  </>,
};

export function Icon({ name, title, ...props }: { name: IconName; title?: string } & SVGProps<SVGSVGElement>) {
  return <svg viewBox="0 0 24 24" width="24" height="24" className="imperial-icon" aria-hidden={title ? undefined : true}
    role={title ? "img" : undefined} focusable="false" {...props}>
    {title && <title>{title}</title>}
    {drawings[name]}
  </svg>;
}

export const iconNames = Object.keys(drawings) as IconName[];
