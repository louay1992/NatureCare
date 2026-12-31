import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { REACH, WEIGHTS, faceOf, lineOf, sizeWithin, widthOf } from "../src/ui/face.ts";
import { QUIET, amountParts, crowds, sizeInLines } from "../../../packages/naturecare-ui/src/leaf/figures.ts";
import { roomStyle, textRoom } from "../../../packages/naturecare-ui/src/textRoom.ts";
import { phone } from "../../../packages/naturecare-ui/testing/screenRig.ts";

/** What a font file says of itself: its line, and the box and the width of single letters. */
function read(path: string) {
  const file = fs.readFileSync(path);
  const at: Record<string, number> = {};
  for (let i = 0; i < file.readUInt16BE(4); i++) at[file.toString("latin1", 12 + i * 16, 16 + i * 16)] = file.readUInt32BE(20 + i * 16);
  const em = file.readUInt16BE(at.head + 18), long = file.readInt16BE(at.head + 50), metrics = file.readUInt16BE(at.hhea + 34);
  const table = Array.from({ length: file.readUInt16BE(at.cmap + 2) }, (_, i) => at.cmap + file.readUInt32BE(at.cmap + 8 + i * 8)).find((t) => file.readUInt16BE(t) === 4)!;
  const segments = file.readUInt16BE(table + 6) / 2;
  const glyph = (code: number) => {
    for (let s = 0; s < segments; s++) {
      const end = file.readUInt16BE(table + 14 + s * 2), start = file.readUInt16BE(table + 16 + (segments + s) * 2);
      if (code > end || code < start) continue;
      const delta = file.readInt16BE(table + 16 + (2 * segments + s) * 2), place = table + 16 + (3 * segments + s) * 2, range = file.readUInt16BE(place);
      return range ? file.readUInt16BE(place + range + (code - start) * 2) : (code + delta) & 0xffff;
    }
    return 0;
  };
  const box = (code: number) => {
    const g = glyph(code), offset = long ? file.readUInt32BE(at.loca + g * 4) : file.readUInt16BE(at.loca + g * 2) * 2;
    return { bottom: file.readInt16BE(at.glyf + offset + 4) / em, top: file.readInt16BE(at.glyf + offset + 8) / em };
  };
  const width = (code: number) => file.readUInt16BE(at.hmtx + Math.min(glyph(code), metrics - 1) * 4) / em;
  return { ascent: file.readInt16BE(at.hhea + 4) / em, descent: -file.readInt16BE(at.hhea + 6) / em, glyph, box, width };
}
const fonts = Object.fromEntries(Object.entries(WEIGHTS).map(([face, name]) => [face, read(new URL(`../assets/fonts/Alexandria-${name}.ttf`, import.meta.url).pathname)]));

test("a figure keeps its width while it changes, in every weight", () => {
  for (const [face, font] of Object.entries(fonts)) assert.equal(new Set([..."0123456789"].map((d) => font.width(d.charCodeAt(0)))).size, 1, face);
});

const AMOUNTS = ["0\u00a0ل.س", "87,500\u00a0ل.س", "188,000", "−1,207,500\u00a0ل.س", "+88,000", "-7,000.25", "9,875,321,500\u00a0ل.س", "12:39"];

test("the app knows how wide an amount is, in every weight", () => {
  for (const amount of AMOUNTS) {
    // The figures in the weight of their line, the currency beside them smaller and in Regular.
    const drawn = Object.values(fonts).map((font) => amountParts(amount).reduce((wide, part, i) =>
      wide + [...part].reduce((sum, letter) => sum + (i % 2 ? fonts["Arabic"] : font).width(letter.charCodeAt(0)), 0) * (i % 2 ? QUIET : 1), 0));
    const told = widthOf(amount);
    assert.ok(told >= Math.max(...drawn), `${amount}: ${told} is less than ${Math.max(...drawn)}`);
    assert.ok(told <= Math.max(...drawn) * 1.04, `${amount}: ${told} leaves more room than it needs`);
  }
});

test("an amount stands whole in its room, however much the letters are enlarged", () => {
  for (const amount of AMOUNTS) for (const room of [96, 135, 198, 260, 700]) for (const letters of [1, 1.15, 1.3, 1.5]) {
    const wide = widthOf(amount), size = sizeWithin(wide, room, 31, letters);
    assert.ok(size <= 31 && Number.isInteger(size));
    if (size > 11) assert.ok(size * letters * wide <= room, `${amount} in ${room} at ${letters}`);
    // Never smaller than it has to be.
    if (size < 31) assert.ok((size + 1) * letters * wide > room, `${amount} in ${room} at ${letters} could be larger`);
  }
  assert.equal(sizeWithin(widthOf("9,875,321,500"), 40, 31), 11);
});

test("the app knows how far the letters reach out of their line", () => {
  for (const [face, font] of Object.entries(fonts)) {
    assert.deepEqual([font.ascent, font.descent], [REACH.ascent, REACH.descent], face);
    // ي at the end of a word, as it is drawn joined and alone; and the letters with something above them.
    for (const letter of [0xfef1, 0xfef2, 0xfb7b, 0xfe9d, 0xfeca]) assert.ok(-font.box(letter).bottom <= REACH.down, `${face} ${letter.toString(16)} ${font.box(letter).bottom}`);
    for (const letter of [0xfe83, 0xfe81, 0xfb8e, 0xfedf]) assert.ok(font.box(letter).top <= REACH.up, `${face} ${letter.toString(16)} ${font.box(letter).top}`);
  }
});

test("a text gets the room its letters need, whatever its line", () => {
  for (const size of [11, 12.5, 14, 15, 17, 22, 42]) for (const ratio of [1, 1.2, 1.4, 1.65, 2]) {
    const line = size * ratio, room = textRoom(size, line, REACH);
    const lead = (line - size * (REACH.ascent + REACH.descent)) / 2;
    assert.ok(size * REACH.descent + lead + room.down >= size * REACH.down - 0.001, `${size}/${ratio} below`);
    assert.ok(size * REACH.ascent + lead + room.up >= size * REACH.up - 0.001, `${size}/${ratio} above`);
    assert.ok(room.up >= 0 && room.down >= 0 && Number.isInteger(room.up) && Number.isInteger(room.down));
  }
  assert.deepEqual(textRoom(15, 60, REACH), { up: 0, down: 0 });
});

test("a weight is drawn by its own face, and a line grows less than its letters", () => {
  assert.deepEqual(["400", "500", "600", "700", "bold", "800", "900", undefined].map(faceOf), ["Arabic", "Arabic", "ArabicSemi", "ArabicBold", "ArabicBold", "ArabicHeavy", "ArabicHeavy", "Arabic"]);
  assert.ok(lineOf(12) / 12 >= 1.5 && lineOf(15) / 15 >= 1.5);
  for (const [small, large] of [[12, 15], [15, 20], [20, 26], [26, 42]]) assert.ok(lineOf(large) / large <= lineOf(small) / small + 0.03 && lineOf(large) >= lineOf(small));
  assert.ok(lineOf(42) / 42 < 1.35);
});

test("the room moves nothing around the text", () => {
  const room = textRoom(15, 24, REACH);
  assert.ok(room.up && room.down);
  const outer = (own: Record<string, number> | undefined, given: ReturnType<typeof roomStyle>) => {
    const box = { paddingTop: 0, paddingBottom: 0, marginTop: 0, marginBottom: 0, ...own, ...given };
    return { height: box.paddingTop + box.paddingBottom + box.marginTop + box.marginBottom, words: box.marginTop + box.paddingTop };
  };
  assert.deepEqual(outer(undefined, roomStyle(undefined, 15, 24, REACH)), { height: 0, words: 0 });
  const own = { marginTop: 4, marginBottom: 6, paddingTop: 1, paddingBottom: 2 };
  assert.deepEqual(outer(own, roomStyle(own, 15, 24, REACH)), outer(own, undefined));
  // The shorthands of the same box, and a least height that counts the padding in.
  assert.deepEqual(roomStyle({ marginVertical: 5 }, 15, 24, REACH), { paddingTop: room.up, paddingBottom: room.down, marginTop: 5 - room.up, marginBottom: 5 - room.down });
  assert.equal(roomStyle({ minHeight: 40 }, 15, 24, REACH)!.minHeight, 40 + room.up + room.down);
  // What a text already keeps free around itself is part of the room.
  assert.equal(roomStyle({ paddingVertical: 20 }, 15, 24, REACH), undefined);
  // A box that is seen, or that has a height of its own, stays as it is.
  for (const seen of [{ backgroundColor: "#fff" }, { borderWidth: 1 }, { height: 20 }, { maxHeight: 40 }, { overflow: "hidden" }]) assert.equal(roomStyle(seen, 15, 24, REACH), undefined);
  // A margin that is no number (a share of the width) is not reckoned with.
  assert.equal(roomStyle({ margin: "4%" }, 15, 24, REACH), undefined);
});

// Android draws into the space under the last line only while the lines fill the box to the pixel, and rounding rarely leaves it so: «بطاقتي» stood
// there without its two dots. A text that is told to overflow is drawn whole, but not one that he can select.
test("an Android phone draws the two dots under a ي that ends a text", () => {
  const drawn = (platform: "android" | "ios") => {
    const rig = phone({ platform }), { React } = rig, h = React.createElement;
    const kit = rig.use<{ T: never; Text: never }>("packages/naturecare-ui/src/internal"), { L } = rig.use<{ L: never }>("packages/naturecare-ui/src/leaf/text");
    const { NatureCareUIProvider, defaultTheme } = rig.use<{ NatureCareUIProvider: never; defaultTheme: { font: object } }>("packages/naturecare-ui/src/theme");
    const own = rig.use<{ Text: never }>("apps/captain/src/ui/base");
    const texts: [string, never, object?][] = [["leaf", L], ["kit", kit.T], ["app", own.Text], ["cut", L, { style: { overflow: "hidden" } }], ["select", L, { selectable: true, size: 17 }], ["select-app", own.Text, { selectable: true, style: { fontSize: 17 } }], ["fit", L, { adjustsFontSizeToFit: true, numberOfLines: 1, size: 17 }], ["fit-app", own.Text, { adjustsFontSizeToFit: true, numberOfLines: 1, style: { fontSize: 17 } }], ["fit-lines", L, { adjustsFontSizeToFit: true, numberOfLines: 2 }]];
    rig.show(h(NatureCareUIProvider, { theme: { ...defaultTheme, font: { ...defaultTheme.font, reach: REACH } } } as never, ...texts.map(([testID, Text, props]) => h(Text, { key: testID, testID, ...props } as never, "بطاقتي" as never))));
    const styles = Object.fromEntries(texts.map(([testID]) => [testID, { ...rig.style(testID), fits: rig.props("Text").find((one) => one.testID === testID)?.adjustsFontSizeToFit } as Record<string, unknown>]));
    rig.leave();
    return styles;
  };
  const phoneDraws = drawn("android"), elsewhere = drawn("ios");
  for (const id of ["leaf", "kit", "app"]) {
    assert.equal(phoneDraws[id].overflow, "visible", id);
    assert.ok(Number(phoneDraws[id].paddingBottom) > 0, id + ": what draws the text as one picture while it fades keeps the dots too");
    assert.equal(elsewhere[id].overflow, undefined, id + ": a browser needs its own to end a line with an ellipsis");
  }
  assert.equal(phoneDraws.cut.overflow, "hidden", "a text that is cut on purpose stays so");
  // Android adds the tallest and deepest marks of the face above and below a text that asks for no height of its line: half a line more than in the design.
  for (const [id, one] of Object.entries(phoneDraws)) assert.equal(one.includeFontPadding, false, id);
  assert.equal(elsewhere.leaf.includeFontPadding, undefined);
  // A line that is high enough by itself, and gives back what it takes.
  for (const id of ["select", "select-app", "fit", "fit-app"]) {
    const was = lineOf(17), { lineHeight, marginTop, marginBottom, paddingTop, paddingBottom } = phoneDraws[id] as Record<string, number>;
    assert.ok((lineHeight - 17 * (REACH.ascent + REACH.descent)) / 2 + 17 * REACH.descent >= 17 * REACH.down, id);
    assert.ok(Math.abs(lineHeight + marginTop + paddingTop + paddingBottom + marginBottom - was) < 0.01, id);
  }
  // The phone shrinks a text while it draws it, and draws it that time cut at its lines. One line has the room for it; lines that follow one
  // another would come apart, so there the size is ours alone, as in a browser.
  assert.deepEqual(["fit", "fit-app", "fit-lines"].map((id) => [!!phoneDraws[id].fits, !!elsewhere[id].fits]), [[true, true], [true, true], [false, true]]);
  assert.equal(phoneDraws["fit-lines"].overflow, "visible");
});

test("no text of the shared kit is drawn past the one that knows the room", () => {
  const kit = new URL("../../../packages/naturecare-ui/src/", import.meta.url);
  // Figures alone, words without a line of their own, the web page that installs the marketer's app, the currency inside an
  // amount, and the shared text itself.
  const own = ["InstallGuide.tsx", "PumpCounter.tsx", "PriceEquation.tsx", "OtpField.tsx", "PlacePicker.tsx", "leaf/text.tsx", "internal.tsx"];
  for (const file of fs.readdirSync(kit, { recursive: true }) as string[]) {
    if (!file.endsWith(".tsx") || own.includes(file)) continue;
    const taken = /import \{([^}]*)\} from "react-native";/.exec(fs.readFileSync(new URL(file, kit), "utf8"))?.[1] ?? "";
    assert.ok(!/(^|[\s,])Text([\s,]|$)/.test(taken), file);
  }
});

test("an amount that would leave the name one word a line stands under it", () => {
  // The room beside the number of the order and its call: 230 points on a phone of 390, 180 on one of 320.
  assert.equal(crowds("9,875,321,500", 17, 230), true);
  assert.equal(crowds("1,243,120", 17, 180), true);
  assert.equal(crowds("1,243,120", 17, 230), false);
  assert.equal(crowds("243,120", 17, 180), false, "an ordinary amount keeps its place at the end of the line");
});

test("a long name comes down to two lines before it breaks into five, and never under the size that is read at arm's length", () => {
  // Beside a number of four figures: 163 points of a phone of 390, 133 of one of 320.
  assert.equal(sizeInLines("سارة أحمد", 133, 2, 25, 19), 25);
  assert.equal(sizeInLines("عبد الرحمن الدرويش", 163, 2, 25, 19), 24);
  assert.equal(sizeInLines("عبد الرحمن محمد أحمد الدرويش", 133, 2, 25, 19), 19);
  assert.equal(sizeInLines("عبد الرحمن الدرويش", 163, 2, 25, 19, 1.15), 21, "his larger letters take of the same room");
});

test("the dots of a last ي have air under them where a line stands right below the name", () => {
  for (const [name, air] of [["أحمد التجريبي", 7], ["سارة أحمد", 0], [["", "ليلى", " الحلبي"], 7]] as const) {
    const p = phone(), { LeadWho } = p.kit() as unknown as { LeadWho: never }, { createElement: h } = p.React;
    p.show(h(LeadWho, { no: 48, name, lines: ["المزة", "الطابق الثاني"] }));
    const under = p.props("View").map((one) => (Object.assign({}, ...[one.style].flat(9).filter(Boolean)) as { marginTop?: number }).marginTop ?? 0);
    assert.equal(Math.max(...under), air, String(name));
  }
});
