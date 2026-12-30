import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { palettes } from "../src/ui/palettes.ts";

const lum = (hex: string) => {
  const c = hex.replace("#", "").match(/../g)!.map((x) => parseInt(x, 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const ratio = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
};

const themes = Object.entries(palettes);
const atLeast = (id: string, label: string, fg: string, bg: string, min: number) =>
  assert.ok(ratio(fg, bg) >= min, `${id}: ${label} ${ratio(fg, bg).toFixed(2)} < ${min}`);

// Where words stand: the page and every window (bg), a surface on it (card), a chosen row or a quiet button (soft), a
// piece raised on a tinted ground (paper) and the bottom bar (bar).
test("every word is readable on every surface it may stand on, in every theme (WCAG AA)", () => {
  for (const [id, p] of themes) {
    for (const ground of ["bg", "paper", "card", "soft", "bar"] as const)
      for (const ink of ["text", "muted", "primary"] as const) atLeast(id, `${ink} on ${ground}`, p[ink], p[ground], 4.5);
    for (const ground of ["bg", "paper", "card", "soft"] as const)
      for (const ink of ["green", "red", "warning", "info"] as const) atLeast(id, `${ink} on ${ground}`, p[ink], p[ground], 4.5);
    for (const [ink, fill] of [["green", "successFill"], ["red", "dangerFill"], ["warning", "warningFill"], ["info", "infoFill"]] as const)
      for (const word of [ink, "text", "muted"] as const) atLeast(id, `${word} on ${fill}`, p[word], p[fill], 4.5);
  }
});

test("a filled button, the leaf and gold carry their words in every theme", () => {
  for (const [id, p] of themes) {
    for (const fill of ["action", "dangerAction", "navy", "leaf"] as const) atLeast(id, `white on ${fill}`, "#FFFFFF", p[fill], 4.5);
    atLeast(id, "header text on navy", p.headerText, p.navy, 4.5);
    atLeast(id, "ink on gold", p.onAccent, p.accent, 4.5);
    atLeast(id, "gold on the leaf", p.gold, p.leaf, 4.5);
    atLeast(id, "ink of the leaf's main button", p.onIvory, p.ivory, 4.5);
    atLeast(id, "ink of a lit count", p.onLit, p.lit, 4.5);
  }
});

test("only what he writes in has an edge, and it is seen on every ground", () => {
  for (const [id, p] of themes) {
    for (const ground of ["bg", "paper", "card", "soft"] as const) atLeast(id, `edge of a field on ${ground}`, p.field, p[ground], 3);
    assert.equal(p.border, "transparent", `${id}: a surface has no outline`);
  }
});

test("a surface is told from the page by its ground, and a chosen row from its surface", () => {
  for (const [id, p] of themes) {
    atLeast(id, "a surface on the page", p.card, p.bg, 1.08);
    atLeast(id, "a chosen row on its surface", p.soft, p.card, 1.07);
    atLeast(id, "a pressed row on a chosen one", p.pressed, p.soft, 1.1);
    atLeast(id, "a thread inside a surface", p.hair, p.card, 1.1);
    atLeast(id, "an empty track on a surface", p.rule, p.card, 1.35);
  }
});

const screens = () => {
  const root = path.join(import.meta.dirname, "../src");
  return fs.readdirSync(root, { recursive: true, encoding: "utf8" }).filter((x) => x.endsWith(".tsx"))
    .map((name) => ({ name, text: fs.readFileSync(path.join(root, name), "utf8") }));
};
const lineOf = (text: string, at: number) => text.slice(0, at).split("\n").length;

// «ليل عميق» draws its words in pale greens and reds: white on such a ground cannot be read, so a ground that carries
// white takes the deeper `action` or `dangerAction`. The rest are thin marks without a word.
test("a ground in the colour of a word is only ever a thin mark", () => {
  const marks = ["Basket.tsx", "FieldKit.tsx", "Finance.tsx", "OrderLayout.tsx", "OrderLens.tsx", "ShippingSection.tsx", "Supply.tsx"];
  const found = screens().filter((x) => !marks.includes(path.basename(x.name))).flatMap(({ name, text }) =>
    [...text.matchAll(/backgroundColor: ?[^,}\]\n]*?colors\.(green|red|primary)\b/g)].map((m) => `${name}:${lineOf(text, m.index)}`));
  assert.deepEqual(found, []);
});

// The other way round: at night the ground of a button is as deep as the page, and a word written in it is lost.
test("no word and no icon is written in the colour of a button's ground", () => {
  const grounds = ["Button", "Fill"];
  const found = screens().flatMap(({ name, text }) => [...text.matchAll(/\bcolor ?(?::|=\{) ?[^,}\n]*?colors\.(action|dangerAction)\b/g)]
    .filter((m) => !grounds.includes(text.slice(0, m.index).match(/<(\w+)[^<]*$/)?.[1] ?? "")).map((m) => `${name}:${lineOf(text, m.index)}`));
  assert.deepEqual(found, []);
});
