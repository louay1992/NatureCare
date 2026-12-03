// The drawing of the account and preference icons (owner's brief §8), on the family's 24-unit grid with its stroke,
// corners and tint; gold appears only where it marks a state (see glyphs.ts for the family rules). Each icon is split
// only into the parts that move on their own. Path lengths were measured once in Chromium (getTotalLength), because
// react-native-svg 15 ignores pathLength on native; a drawn line uses dash() from glyphs.ts. Pure data (no React
// Native), tested with node.
//
// Direction: nothing here is mirrored for Arabic. The text lines of the receipt are right-aligned and drawn from the
// right edge leftwards (Arabic reading order), and the logout keeps the classic composition (door on the left, the arrow
// leaving it), so switching styles never flips a meaning.

/** One wallet with its clasp hinged on the right edge (the clasp folds toward the hinge when it opens). */
export const wallet = {
  body: "M3.6 8.6c0-1.1.9-2 2-2h12.8c1.1 0 2 .9 2 2v9.4c0 1.1-.9 2-2 2H5.6c-1.1 0-2-.9-2-2Z",
  /** The note behind the wallet, peeking out of its top edge. */
  note: "M6.4 6.6 15.5 4c.9-.3 1.8.3 2 1.2l.4 1.4",
  clasp: "M21 10.6h-4.5a2.1 2.1 0 0 0 0 4.2H21c.4 0 .6-.3.6-.6v-3c0-.3-.2-.6-.6-.6Z",
  snap: { cx: 16.6, cy: 12.7, r: 0.95 },
  /** The clasp's hinge: its right edge. */
  hinge: "90% 52.9%",
} as const;

/** A receipt with a zigzag foot and three right-aligned lines; a check or a cross takes the last line's place. */
export const receipt = {
  outline: "M6.4 3.6h11.2c.7 0 1.2.5 1.2 1.2v15.6l-2.2-1.3-2.2 1.3-2.4-1.3-2.4 1.3-2.2-1.3-2.2 1.3V4.8c0-.7.5-1.2 1.2-1.2Z",
  /** Drawn from the right edge leftwards (Arabic reading order). */
  lines: ["M15.6 8H8.4", "M15.6 11.4H9.8", "M15.6 14.8H12.2"],
  lineLengths: [7.2, 5.8, 3.4],
  /** Paid (executed): a check takes the place of the last line. */
  check: "M9.4 15.2l1.9 1.9 3.8-4",
  checkLength: 8.2,
  /** Refused: a short cross in the same place. */
  cross: "M10.4 13.2l3.4 3.4M13.8 13.2l-3.4 3.4",
  crossLength: 9.62,
  /** The foot, the pivot of its small lift. */
  foot: "50% 85%",
} as const;

/** A user outline; the lock badge (bottom-left) appears only while a protection of this phone is really on. */
export const profile = {
  head: "M12 4.4a3.6 3.6 0 1 1 0 7.2a3.6 3.6 0 1 1 0-7.2",
  headLength: 22.62,
  /** The shoulders, drawn from the centre outwards as two halves. */
  shoulders: ["M12 13.6c3.6 0 6.5 2.4 7.1 6", "M12 13.6c-3.6 0-6.5 2.4-7.1 6"],
  shoulderLength: 10.15,
  shouldersFill: "M4.9 19.6c.6-3.6 3.5-6 7.1-6s6.5 2.4 7.1 6Z",
  /** Readable at 20 dp: a solid body 8 × 5.8 units (6.7 × 4.8 dp) with a keyhole, and a shackle 4 units wide. */
  lock: {
    body: "M3.5 15.4h5.4c.72 0 1.3.58 1.3 1.3v3.2c0 .72-.58 1.3-1.3 1.3H3.5c-.72 0-1.3-.58-1.3-1.3v-3.2c0-.72.58-1.3 1.3-1.3Z",
    shackle: "M4.2 15.4v-1.9a2 2 0 0 1 4 0v1.9",
    keyhole: "M6.2 17.3a.8.8 0 1 1 0 1.6a.8.8 0 1 1 0-1.6ZM6.2 18.6v1.1",
    /** What the badge clears around itself: the body and the shackle, shut or lifted (never the head). */
    halo: "M3.5 15.4h5.4c.72 0 1.3.58 1.3 1.3v3.2c0 .72-.58 1.3-1.3 1.3H3.5c-.72 0-1.3-.58-1.3-1.3v-3.2c0-.72.58-1.3 1.3-1.3ZM4.2 15.4v-3.3a2 2 0 0 1 4 0v3.3",
    /** The badge's own centre, its pivot. */
    origin: "25.8% 76.3%",
  },
  /** The head nods about the neck. */
  neck: "50% 50%",
} as const;

/** Two people (the classic composition: the front one on the left, the other behind on the right). */
export const people = {
  frontHead: "M9.4 4.6a3.2 3.2 0 1 1 0 6.4a3.2 3.2 0 1 1 0-6.4",
  frontShoulders: "M3.4 19.6c.5-3.4 3-5.6 6-5.6s5.5 2.2 6 5.6",
  frontFill: "M3.4 19.6c.5-3.4 3-5.6 6-5.6s5.5 2.2 6 5.6Z",
  backHead: "M15.4 4.8a3.1 3.1 0 0 1 0 6.1",
  backShoulders: "M17.6 14.4c1.8.8 3 2.7 3.3 5.2",
  /** A customer added: a short plus beside the second person. */
  plus: "M20.2 1.9v3.4M18.5 3.6h3.4",
  plusLength: 6.8,
  /** The front person steps forward about the feet. */
  feet: "39.2% 81.7%",
} as const;

/** A palette with four dots; the gold one marks the applied colours and travels when they change. */
export const palette = {
  outline: "M12 3.4c4.8 0 8.6 3.3 8.6 7.5 0 2.5-2 4.3-4.5 4.3h-1.6c-1.3 0-2 1.4-1.3 2.4l.2.3c.8 1.2 0 2.7-1.4 2.7-4.7 0-8.6-3.9-8.6-8.6S7.3 3.4 12 3.4Z",
  /** Along the arc, left to right; reading order (Arabic) runs from the last to the first. */
  dots: [[7.3, 12.4], [8.3, 8.3], [12, 6.6], [15.8, 8.4]] as readonly (readonly [number, number])[],
  dotRadius: 1.15,
  travellerRadius: 1.6,
} as const;

/** Three tracks with knobs at different places; the knob of the group that just changed turns gold for a moment. */
export const sliders = {
  tracks: ["M3.6 6.6h16.8", "M3.6 12h16.8", "M3.6 17.4h16.8"],
  knobs: [[15, 6.6], [8.6, 12], [13.4, 17.4]] as readonly (readonly [number, number])[],
  knobRadius: 2.1,
  /** How far each knob travels on entrance (units, different on purpose); each stays on its track. */
  entrance: [-3.4, 4.2, -2.6],
  /** A real option of its group changed: the knob slides this far and settles back. */
  adjust: [-3, 3.4, -2.8],
} as const;

/** Four cards; the top-right one (where Arabic reading starts) turns gold only when it is the first chosen slot. */
export const grid = {
  cells: [[13.2, 3.8], [3.8, 3.8], [3.8, 13.2], [13.2, 13.2]] as readonly (readonly [number, number])[],
  size: 7,
  corner: 1.9,
} as const;

/** Two arrows chasing each other (identical after half a turn), with the check or the warning in their centre. */
export const refresh = {
  arrows: "M5 10.4A7.2 7.2 0 0 1 17.4 7.2l1.6 1.6M19 4.4v4.4h-4.4M19 13.6A7.2 7.2 0 0 1 6.6 16.8L5 15.2M5 19.6v-4.4h4.4",
  check: "M8.9 12.2l2.1 2.1 4.1-4.3",
  checkLength: 8.91,
  warning: { bar: "M12 9.4v2.9", dot: { cx: 12, cy: 14.7, r: 0.8 } },
} as const;

/** A door with its knob and the arrow leaving it. The door closes (a drawn line) only after a confirmed sign-out. */
export const logout = {
  door: "M10 4H6.4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2H10",
  knob: { cx: 7.4, cy: 15.4, r: 0.85 },
  arrow: "M10.6 12h8.8M16 8.6l3.4 3.4-3.4 3.4",
  closing: "M10 4v16",
  closingLength: 16,
} as const;

/** «NatureCare Plus»: a gift whose lid lifts (no gold: the row has no state to mark). */
export const gift = {
  body: "M5 11.4h14v7.6c0 1-.8 1.8-1.8 1.8H6.8c-1 0-1.8-.8-1.8-1.8Z",
  lid: "M4.8 7.4h14.4c.6 0 1 .4 1 1v2c0 .6-.4 1-1 1H4.8c-.6 0-1-.4-1-1v-2c0-.6.4-1 1-1Z",
  ribbon: "M12 11.4v9.4",
  bow: "M12 7.4c-1.4-3.2-5.4-3.7-5.4-1.2 0 1.4 2.4 1.2 5.4 1.2Zm0 0c1.4-3.2 5.4-3.7 5.4-1.2 0 1.4-2.4 1.2-5.4 1.2Z",
} as const;

/** «ربح الطلبات الجارية»: a rising line that is drawn once, ending in its arrow. */
export const trend = {
  line: "M3.6 16.8l5-5 3.6 3.6 6.6-6.6",
  lineLength: 21.5,
  head: "M14.4 8.4h4.4v4.4",
  headLength: 8.8,
} as const;

/** The rows' chevron (forward in Arabic: to the left). */
export const chevron = "M14.4 6.4 8.8 12l5.6 5.6";

/** The switch knob's marks. */
export const switchMarks = {
  check: "M5.6 12.6l4 4 8.8-9.2",
  checkLength: 18.39,
  minus: "M7 12h10",
} as const;

/** The home-cards mark inside «تخصيص بطاقات الرئيسية»: one slot per card, in two rows of three. */
export const cardSlots = {
  slots: [[17, 5.6], [9.8, 5.6], [2.6, 5.6], [17, 13], [9.8, 13], [2.6, 13]] as readonly (readonly [number, number])[],
  width: 4.4,
  height: 5.4,
  corner: 1.3,
  stroke: 1.6,
} as const;
