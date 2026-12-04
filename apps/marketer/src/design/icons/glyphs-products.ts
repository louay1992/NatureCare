// The drawing of the «متحرّك وتفاعلي» family for the products screen, the bottom tab bar and the preview tools (owner's
// brief §9, §10). Same grid, stroke, corners and colour logic as glyphs.ts (phase 1): one stroke weight, round caps and
// joins, a soft tint of the icon's own ink inside the main body, and one small gold detail (the lens glint, the middle
// knob, the first card, the top layer, the heart's shine, the box's leaf, the badge, the door, the clip, the dot, the
// small sparkle). Every part that moves on its own is a separate path or shape, so it can move without the rest.
// Path lengths were measured once in Chromium (getTotalLength) and are written here: react-native-svg 15 ignores
// pathLength on native. Pure data (no React Native), checked by the tests.

/** The search lens (the field's icon). The glint turns round the lens centre during the sweep. */
export const lens = {
  ring: { cx: 10.6, cy: 10.6, r: 6.4 },
  glint: "M7.3 9.5a3.5 3.5 0 0 1 2.2-2.2",
  handle: "M15.5 15.5 20 20",
  /** The lens centre as a transform origin (the glint turns about it). */
  origin: "44.17% 44.17%",
} as const;

/** The filters: three tracks with a knob each. The knobs rest in two poses: free (no filter) and tuned (filters on). */
export const sliders = {
  rows: [6.2, 12, 17.8],
  from: 3.6,
  to: 20.4,
  /** Track length (from → to). */
  track: 16.8,
  knob: 2.2,
  /** Room kept clear on each side of a knob (its stroke, a gap, the track's round cap). */
  clear: 4.2,
  free: [15.2, 8.6, 12.8],
  tuned: [10, 15, 7.8],
  /** The middle knob is the gold one. */
  gold: 1,
} as const;
/** Visible length of a row's left and right track for a knob at x (the dash shows only this much). */
export function trackSpans(x: number) {
  "worklet";
  const left = Math.max(0.4, x - sliders.clear - sliders.from);
  const right = Math.max(0.4, sliders.to - x - sliders.clear);
  return { left, right };
}

/** Grid ↔ list: the same four rounded rectangles, in one ink. Grid: four cards. List: two rows, a thumbnail on the
 *  reading-start side (right in Arabic) and a line of text beside it. A line of text is a hairline rectangle (0.2 high), so
 *  with its outline it reads at the family's stroke (≈ 2.1), not as a slab twice as heavy as its neighbours. */
export type Box4 = { x: number; y: number; width: number; height: number; rx: number };
export const viewRects: { grid: Box4[]; list: Box4[] } = {
  grid: [
    { x: 13.4, y: 3.6, width: 7, height: 7, rx: 1.9 },
    { x: 3.6, y: 3.6, width: 7, height: 7, rx: 1.9 },
    { x: 13.4, y: 13.4, width: 7, height: 7, rx: 1.9 },
    { x: 3.6, y: 13.4, width: 7, height: 7, rx: 1.9 },
  ],
  list: [
    { x: 14.2, y: 4.4, width: 6.2, height: 6.2, rx: 1.7 },
    { x: 3.6, y: 7.4, width: 7.6, height: 0.2, rx: 0.1 },
    { x: 14.2, y: 13.4, width: 6.2, height: 6.2, rx: 1.7 },
    { x: 3.6, y: 16.4, width: 7.6, height: 0.2, rx: 0.1 },
  ],
};

/** The categories' layouts (grid, cards side by side, list), four parts each, right first (the reading start). The
 *  cards' captions are hairlines like the list's text lines. */
export const layoutRects: { grid: Box4[]; rail: Box4[]; list: Box4[] } = {
  grid: viewRects.grid,
  rail: [
    { x: 12.6, y: 4, width: 7.8, height: 11.4, rx: 1.9 },
    { x: 3.6, y: 4, width: 7.8, height: 11.4, rx: 1.9 },
    { x: 12.6, y: 18.6, width: 7.8, height: 0.2, rx: 0.1 },
    { x: 3.6, y: 18.6, width: 7.8, height: 0.2, rx: 0.1 },
  ],
  list: viewRects.list,
};

/** «الكل»: three layers. The top layer (gold) carries the others. */
export const layers = {
  top: "M12 3.6 20.2 7.7 12 11.8 3.8 7.7Z",
  middle: "M3.8 12 12 16.1 20.2 12",
  bottom: "M3.8 16.3 12 20.4 20.2 16.3",
} as const;

/** The favourite heart, drawn as two halves that both start at the bottom tip and meet at the notch. */
export const heart = {
  fill: "M12 19.2 5.2 12.6A4.2 4.2 0 1 1 11.1 6.8L12 7.7l.9-.9a4.2 4.2 0 1 1 5.9 5.8Z",
  left: "M12 19.2 5.2 12.6A4.2 4.2 0 1 1 11.1 6.8L12 7.7",
  right: "M12 19.2 18.8 12.6A4.2 4.2 0 1 0 12.9 6.8L12 7.7",
  half: 25.4,
  /** A short shine on the left lobe once it is a favourite. */
  shine: "M6.9 10.4a2.3 2.3 0 0 1 1.7-2",
  shineLength: 2.79,
} as const;

/** The product box (the placeholder of a product without a photo, and the quick add): a body and a separate lid. The
 *  lid is a rectangle so it lifts by its own `y` (one layer per icon in a long list). Same box as the cart's «صندوق». */
export const productBox = {
  lid: { x: 3.7, y: 6.4, width: 16.6, height: 3.8, rx: 0.9 },
  body: "M5 10.2h14v8.4a1.8 1.8 0 0 1-1.8 1.8H6.8A1.8 1.8 0 0 1 5 18.6v-8.4Z",
  slot: "M10 13.3h4",
  leaf: "M11.7 18.6c-.2-1.5.7-2.6 2.2-2.8.2 1.5-.7 2.6-2.2 2.8Z",
  /** How far the lid lifts when the placeholder appears (inside the box: the lid's top stays ≥ 2.8 units in). */
  lift: 2.6,
} as const;

/** Quick add: a smaller box and a badge: the box's tint with a plus (not in the cart), gold with a check (in the cart,
 *  after a real add). */
export const addBox = {
  lid: { x: 2.4, y: 4.4, width: 13.6, height: 3.4, rx: 0.9 },
  body: "M3.6 7.8h11.2v7.4a1.6 1.6 0 0 1-1.6 1.6H5.2a1.6 1.6 0 0 1-1.6-1.6V7.8Z",
  slot: "M7.6 10.6h3.2",
  // The badge and its mark read at the card's 18 px: a larger badge, a longer plus and check, a firmer stroke.
  badge: { cx: 17, cy: 16.8, r: 5.4 },
  plus: "M17 14.2v5.2M14.4 16.8h5.2",
  check: "M14.53 17.03l1.65 1.65 3.4-3.64",
  checkLength: 7.31,
  mark: 2,
  lift: 1.6,
} as const;

/** Clear (the search field's ×). */
export const clearMark = "M7.4 7.4 16.6 16.6M16.6 7.4 7.4 16.6";

/** A supporting arrow (forward in Arabic is to the left). It nudges toward where it leads. */
export const arrow = { shaft: "M19 12H5.6", head: "M11.2 5.8 5 12l6.2 6.2" } as const;

/** Bottom tab bar. */
export const house = {
  roofLeft: "M12 3.4 3.4 10.4",
  roofRight: "M12 3.4 20.6 10.4",
  roofHalf: 11.09,
  walls: "M5.6 9v9.6a1.9 1.9 0 0 0 1.9 1.9h9a1.9 1.9 0 0 0 1.9-1.9V9",
  door: "M10.1 20.5v-3.9a1.9 1.9 0 0 1 3.8 0v3.9Z",
} as const;

export const clipboard = {
  board: { x: 4.6, y: 4.6, width: 14.8, height: 16.4, rx: 2 },
  clip: { x: 8.6, y: 2.8, width: 6.8, height: 3.6, rx: 1.2 },
  /** Lines drawn from the reading start (right) to the left, each after its bullet. */
  lines: ["M13.9 10.4H8", "M13.9 13.8H8", "M13.9 17.2H9.8"],
  lineLengths: [5.9, 5.9, 4.1],
  bullets: [10.4, 13.8, 17.2],
  bulletX: 16.3,
} as const;

export const person = {
  /** The head as a path that starts at its top (it forms clockwise). */
  head: "M12 4.3a3.9 3.9 0 1 1 0 7.8a3.9 3.9 0 1 1 0-7.8",
  headLength: 24.51,
  headCircle: { cx: 12, cy: 8.2, r: 3.9 },
  /** The shoulders form from the centre outward, two halves. */
  shoulderLeft: "M12 13.4a7.4 7 0 0 0-7.4 7",
  shoulderRight: "M12 13.4a7.4 7 0 0 1 7.4 7",
  shoulderHalf: 11.31,
  body: "M4.6 20.4a7.4 7 0 0 1 14.8 0Z",
} as const;

/** The new-order button's plus (inside its gold circle). */
export const orderPlus = "M12 6.6v10.8M6.6 12h10.8";

/** «جلب آخر تعديل»: two arrows (the same after half a turn) round a gold dot that becomes the check of a real result. */
export const fetchArrows = {
  arcs: "M4.6 12a7.4 7.4 0 0 1 12.6-5.2L19.2 8.6M19.4 12a7.4 7.4 0 0 1-12.6 5.2L4.8 15.4",
  heads: "M19.4 4v4.8h-4.8M4.6 20v-4.8h4.8",
  /** One arc and its head (the first of each above): held in full ink while a fetch waits under reduced motion. */
  lead: "M4.6 12a7.4 7.4 0 0 1 12.6-5.2L19.2 8.6M19.4 4v4.8h-4.8",
  dot: { cx: 12, cy: 12, r: 1.7 },
  check: "M9 12.2l2 2 4-4.3",
  checkLength: 8.7,
} as const;

/** «معرض اللقب الحي»: a main sparkle and a small gold one that glow in turn. */
export const sparkles = {
  main: "M10.4 5.6Q11.2 12.6 18.2 13.4Q11.2 14.2 10.4 21.2Q9.6 14.2 2.6 13.4Q9.6 12.6 10.4 5.6Z",
  mainOrigin: "43.33% 55.83%",
  small: "M18.6 2.4Q18.9 5.1 21.6 5.4Q18.9 5.7 18.6 8.4Q18.3 5.7 15.6 5.4Q18.3 5.1 18.6 2.4Z",
  smallOrigin: "77.5% 22.5%",
} as const;

/** Where a measured length lives, for the test that keeps them true to their paths. */
export const measuredLengths = {
  [heart.left]: heart.half,
  [heart.right]: heart.half,
  [heart.shine]: heart.shineLength,
  [addBox.check]: addBox.checkLength,
  [house.roofLeft]: house.roofHalf,
  [house.roofRight]: house.roofHalf,
  [clipboard.lines[0]]: clipboard.lineLengths[0],
  [clipboard.lines[2]]: clipboard.lineLengths[2],
  [person.head]: person.headLength,
  [person.shoulderLeft]: person.shoulderHalf,
  [person.shoulderRight]: person.shoulderHalf,
  [fetchArrows.check]: fetchArrows.checkLength,
} as const;
