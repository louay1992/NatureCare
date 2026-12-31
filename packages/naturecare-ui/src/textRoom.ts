/** How far a typeface goes from its baseline, in parts of its size: the line it asks for, and its tallest and deepest letters. */
export type Reach = { ascent: number; descent: number; up: number; down: number };

/**
 * The room a text needs above and below its own lines. Android cuts a text at its box, and some letters go past it: the two dots under a ي
 * that ends a word in Alexandria stand more than twice as deep as its line goes. The text takes this room as padding and gives it back as a
 * negative margin, so nothing around it moves.
 */
export function textRoom(size: number, line: number, reach: Reach) {
  // A line is set around the middle of what the face asks for.
  const lead = (line - size * (reach.ascent + reach.descent)) / 2;
  const past = (letters: number, own: number) => Math.max(0, Math.ceil(size * (letters - own) - lead));
  return { up: past(reach.up, reach.ascent), down: past(reach.down, reach.descent) };
}

type Box = { padding?: unknown; paddingTop?: unknown; paddingBottom?: unknown; paddingVertical?: unknown; margin?: unknown; marginTop?: unknown;
  marginBottom?: unknown; marginVertical?: unknown; height?: unknown; minHeight?: unknown; maxHeight?: unknown; backgroundColor?: unknown;
  borderWidth?: unknown; overflow?: unknown };
type Room = { paddingTop: number; paddingBottom: number; marginTop: number; marginBottom: number; minHeight?: number };

/** The style that gives a text its room, or nothing where the text draws its own ground or keeps a height of its own: that box is what is seen. */
export function roomStyle(style: Box | null | undefined, size: number, line: number, reach: Reach): Room | undefined {
  if (style && (style.backgroundColor || style.borderWidth || style.height !== undefined || style.maxHeight !== undefined || style.overflow === "hidden")) return undefined;
  const number = (...values: unknown[]) => { const set = values.find((v) => v !== undefined); return typeof set === "number" ? set : set === undefined ? 0 : NaN; };
  const top = number(style?.paddingTop, style?.paddingVertical, style?.padding), bottom = number(style?.paddingBottom, style?.paddingVertical, style?.padding);
  const above = number(style?.marginTop, style?.marginVertical, style?.margin), below = number(style?.marginBottom, style?.marginVertical, style?.margin);
  if ([top, bottom, above, below].some(Number.isNaN)) return undefined;
  const room = textRoom(size, line, reach);
  // What the text already keeps free around itself serves as well.
  const up = Math.max(0, room.up - top), down = Math.max(0, room.down - bottom);
  if (!up && !down) return undefined;
  return { paddingTop: top + up, paddingBottom: bottom + down, marginTop: above - up, marginBottom: below - down,
    // A least height counts the padding in.
    ...(typeof style?.minHeight === "number" ? { minHeight: style.minHeight + up + down } : null) };
}

/**
 * The same room as it is really drawn. Android draws into the padding under the last line only while the lines fill the box to the pixel, and
 * rounding rarely leaves it so: the dots were gone all the same. A text that overflows is drawn whole; one that he can select never is, so its
 * line is high enough by itself and gives back what it takes. A browser keeps its own overflow, which ends a line with an ellipsis. `size` and
 * `line` are those on the glass; the phone enlarges the line that is asked for by `grown` once more.
 */
export function drawnStyle(style: Box | null | undefined, size: number, line: number, reach: Reach, android: boolean, selectable = false, grown = 1): object | undefined {
  const room = roomStyle(style, size, line, reach);
  if (!android || style?.overflow !== undefined) return room;
  if (!selectable || !room) return { overflow: "visible", ...room };
  const more = Math.max(0, size * (2 * (reach.down - reach.descent) + reach.ascent + reach.descent) - line);
  return { ...room, lineHeight: (line + more) / grown, marginTop: room.marginTop - more / 2, marginBottom: room.marginBottom - more / 2 };
}
