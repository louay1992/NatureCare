// How wide an amount stands in Alexandria, so that a long one is smaller from the start and a column of them stands units under units. The
// face is cut with figures of one width; the numbers here are what its heaviest weight draws. Pure, measured by the captain's tests.

const FIGURE = 0.708, WORD = 0.62;
const MARKS: Record<string, number> = { ",": 0.26, ".": 0.26, ":": 0.26, " ": 0.27, "\u00a0": 0.27, "-": 0.38, "−": 0.52, "+": 0.52, "%": 1.01, "•": 0.5 };
export const POUNDS = "ل.س";
/** The currency beside a figure is written smaller and lighter than it: the figure is what he reads. */
/** A figure never stands alone on the next line: «بناء 7» and «9 دقائق» stay whole. */
export const tied = (text: string) => text.replace(/ (?=\d)/g, "\u00a0").replace(/(\d) (?=[\u0621-\u064a])/g, "$1\u00a0");
/** The air between a name and the line right under it: the dots of a last ي hang far below the other letters of this face. */
export const airUnder = (name: string | readonly string[], size: number) => /ي\s*$/.test(typeof name === "string" ? name : name.join("")) ? Math.round(size * 0.26) : 0;
export const QUIET = 0.74;
/** In the regular weight, at the size it is written with. */
const POUNDS_WIDE = 2.24 * QUIET;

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

/** The names in the head of a page, between its arrow and two tools: how large they are and the air beside each, so that they stand whole on a page
 *  this `wide`. They give of their air first, then of their size. */
export function besideTools(names: string[], wide: number, letters: number, air: number) {
  const room = wide - (wide <= 345 ? 178 : 186), words = names.reduce((n, name) => n + Math.max(4, name.length), 0) * 0.56 * letters;
  return words * 16 + names.length * air * 2 + 4 <= room + 8 ? { size: 16, air } : { size: Math.min(16, (room - names.length * 14) / words), air: 6 };
}

/** The letter size at which words stand in so many lines of `room`: `most` at best, never under `least`. A line of words is seldom filled to its end. */
export const sizeInLines = (text: string, room: number, lines: number, most: number, least: number, letters = 1) => Math.max(Math.min(least, most), Math.min(most, Math.floor((room * lines) / (widthOf(text) * 1.25 * letters))));

/** Whether an amount of this letter size would leave a name beside it hardly more than a word a line: it then stands under the name. */
export const crowds = (amount: string, size: number, room: number) => widthOf(amount) * size > room * 0.45;

/** The currency after a figure (or after the dots that hide one), and nothing else: «ل.س» in a sentence about the currency stays as it is. */
const AFTER = /[\d•][\u00a0 ]ل\.س/;
/** A text cut where the currency of an amount begins and ends: [words, currency, words, currency, …]. One piece when it holds no amount. */
export function amountParts(text: string): string[] {
  if (!text.includes(POUNDS)) return [text];
  const out: string[] = [];
  let rest = text;
  for (;;) {
    const at = rest.search(AFTER) + 1;
    if (at < 1) break;
    const end = at + 1 + POUNDS.length;
    out.push(rest.slice(0, at), rest.slice(at, end));
    rest = rest.slice(end);
  }
  if (rest || !out.length) out.push(rest);
  return out;
}
