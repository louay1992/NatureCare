import type { Reach } from "../../../../packages/naturecare-ui/src/textRoom";

/** The captain's face is Alexandria (SIL OFL 1.1), cut to four weights whose figures all have one width. */
export const WEIGHTS = { Arabic: "Regular", ArabicSemi: "SemiBold", ArabicBold: "Bold", ArabicHeavy: "ExtraBold" } as const;
export type Face = keyof typeof WEIGHTS;

/** Its line, and its letters: the word «الله» in the heaviest weight stands highest, and a ي at the end of a word goes deepest. */
export const REACH: Reach = { ascent: 0.968, descent: 0.251, up: 1.3, down: 0.6 };

/** Each weight is a family of its own, so that no phone draws a heavier letter by itself. */
export function faceOf(weight?: string | number): Face {
  const n = weight === "bold" ? 700 : Number(weight) || 400;
  return n >= 800 ? "ArabicHeavy" : n >= 700 ? "ArabicBold" : n >= 600 ? "ArabicSemi" : "Arabic";
}

/** The line of a text that asks for none: open where it is read, closer the larger it is. */
export function lineOf(size: number) {
  return size * (size <= 16 ? 1.6 : size <= 20 ? 1.5 : size <= 26 ? 1.4 : 1.28);
}

/** What an amount is written with, in letter sizes, as the heaviest weight draws it. */
const FIGURE = 0.7, WORD = 0.62;
const MARKS: Record<string, number> = { ",": 0.26, ".": 0.26, ":": 0.26, " ": 0.27, "\u00a0": 0.27, "-": 0.38, "−": 0.52, "+": 0.52, "%": 1.01 };
const POUNDS = "ل.س", POUNDS_WIDE = 2.66;

/** How wide an amount is at letter size 1. Exact for figures and the currency; for a word beside them it is what its joined letters take on average. */
export function widthOf(text: string) {
  const parts = text.split(POUNDS);
  let wide = (parts.length - 1) * POUNDS_WIDE;
  for (const letter of parts.join("")) wide += letter >= "0" && letter <= "9" ? FIGURE : letter >= "\u064b" && letter <= "\u0652" ? 0 : MARKS[letter] ?? WORD;
  return wide;
}

/** The letter size, `most` at best, at which something `wide` stands whole in `room`. `letters`: how much he and his phone enlarge them. */
export function sizeWithin(wide: number, room: number, most: number, letters = 1) {
  return Math.max(11, Math.min(most, Math.floor(room / (wide * letters))));
}
