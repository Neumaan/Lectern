/**
 * Pure SVG artwork builders for the approved school start-time sample deck.
 * All slide colors reference `--slide-*` CSS custom properties.
 */

export interface ArcPathOptions {
  readonly cx: number;
  readonly cy: number;
  readonly r: number;
  readonly startDeg: number;
  readonly endDeg: number;
}

/** Builds an SVG elliptical arc path string in degrees measured clockwise from 12 o'clock. */
export function arcPath(options: ArcPathOptions): string {
  const { cx, cy, r, startDeg, endDeg } = options;
  const point = (deg: number) => {
    const rad = (deg * Math.PI) / 180;
    return `${(cx + r * Math.sin(rad)).toFixed(1)} ${(cy - r * Math.cos(rad)).toFixed(1)}`;
  };
  const largeArc = endDeg - startDeg > 180 ? 1 : 0;
  return `M${point(startDeg)}A${r} ${r} 0 ${largeArc} 1 ${point(endDeg)}`;
}

/** Wraps SVG body markup in a decorative `<svg>` container. */
export function wrapSvg(body: string, viewBox = "0 0 1600 900", preserveAspectRatio = "xMidYMid slice"): string {
  return `<svg viewBox="${viewBox}" preserveAspectRatio="${preserveAspectRatio}" aria-hidden="true">${body}</svg>`;
}

const SLEEP_RING_BODY = [
  `<path d="${arcPath({ cx: 1180, cy: 645, r: 176, startDeg: 0, endDeg: 359.9 })}" fill="none" stroke="var(--slide-fg)" stroke-opacity=".25" stroke-width="54"/>`,
  `<path d="${arcPath({ cx: 1180, cy: 645, r: 176, startDeg: 330, endDeg: 600 })}" fill="none" stroke="var(--slide-fg)" stroke-width="54"/>`,
  `<path d="${arcPath({ cx: 1180, cy: 645, r: 176, startDeg: 240, endDeg: 300 })}" fill="none" stroke="var(--slide-accent)" stroke-width="54"/>`,
].join("");

const CLOCK_BODY =
  '<circle cx="1130" cy="560" r="290" fill="var(--slide-fg)"/><path d="M1130 560 1311 665M1130 560 978 797" stroke="var(--slide-hand, var(--slide-fg))" stroke-width="26" stroke-linecap="round"/><circle cx="1130" cy="560" r="24" fill="var(--slide-hand, var(--slide-fg))"/>';

const SUNRISE_BODY =
  '<circle cx="1000" cy="900" r="620" fill="var(--slide-accent)" opacity=".35"/><circle cx="1000" cy="900" r="450" fill="var(--slide-accent)"/><path d="M0 800h1600v100H0z" fill="var(--slide-fg)"/>';

const BUS_ROUTES_BODY =
  '<g fill="none" stroke-width="22" stroke-linecap="round"><path d="M100 760h420l200-200h360l160-160h260" stroke="var(--slide-fg)"/><path d="M100 640h300l240 180h500l120-120h240" stroke="var(--slide-accent)"/><path d="M820 820V480h400V260" stroke="var(--slide-fg)" opacity=".35"/></g><g fill="var(--slide-bg)" stroke="var(--slide-fg)" stroke-width="12"><circle cx="520" cy="760" r="24"/><circle cx="1080" cy="560" r="24"/><circle cx="1500" cy="400" r="24"/><circle cx="640" cy="820" r="24"/><circle cx="1260" cy="700" r="24"/></g>';

const CALENDAR_BODY = Array.from(
  { length: 12 },
  (_, i) =>
    `<rect x="${880 + (i % 4) * 160}" y="${490 + Math.floor(i / 4) * 126}" width="138" height="104" fill="${i < 10 ? "var(--slide-fg)" : "none"}" stroke="var(--slide-fg)" stroke-width="8"/>`,
).join("");

export const SLIDE_ART_BODIES: readonly string[] = [
  SLEEP_RING_BODY,
  CLOCK_BODY,
  SUNRISE_BODY,
  BUS_ROUTES_BODY,
  CALENDAR_BODY,
];

export const BOOKLET_CROPS: readonly string[] = [
  "960 430 440 440",
  "830 260 600 600",
  "550 300 900 600",
  "700 240 860 660",
  "860 400 660 460",
];
