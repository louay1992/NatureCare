// The leaf of the logo as a shape: three round corners and a sharp one, at the bottom left (the captain app's design, approved 29 December
// 2026). What is touched or stands for one thing has it; a panel that only holds words is round on every side. Pure, measured by the
// captain's tests/leaf.test.ts.

/** [round, sharp] for each size of leaf. */
export const LEAF = {
  /** The mark beside a line, a dot that says something is new. */
  dot: [7, 2],
  /** A box he ticks. */
  check: [12, 4],
  /** A small picture. */
  tile: [15, 5],
  /** A choice in a row of choices. */
  chip: [18, 6],
  /** The ground of an icon, a tab, the number of an order. */
  key: [20, 6],
  /** A small button, the light under a touched line. */
  small: [20, 7],
  /** The track that holds the parts of a switch. */
  track: [24, 9],
  /** A button, a tile that opens something. */
  body: [26, 9],
  /** The one main button on the green leaf. */
  cta: [28, 10],
  /** A button that is held or drawn along. */
  hold: [30, 11],
  /** The number that a customer pays, on a leaf of its own. */
  foot: [36, 13],
} as const;
export type LeafSize = keyof typeof LEAF;

export function leaf(size: LeafSize) {
  const [round, sharp] = LEAF[size];
  return { borderRadius: round, borderBottomLeftRadius: sharp };
}

/** The corners of what only holds words: a panel, a note, a list. */
export const PANEL = 24, NOTE = 22, SHEET = 34, PAPER = 32, FIELD = 18;

/** Where the letters are large the pages lay themselves out for it: an amount goes under its name, four tiles become two by two. */
export const isBig = (letters: number) => letters >= 1.3;

/** The page's side margin. */
export const gutter = (width: number) => (width <= 345 ? 14 : 18);
