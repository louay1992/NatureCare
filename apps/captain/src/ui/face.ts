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

/** How wide an amount stands in it (the currency quieter than the figures), and the size at which it is whole in its room. */
export { widthOf, sizeWithin } from "../../../../packages/naturecare-ui/src/leaf/figures.ts";
