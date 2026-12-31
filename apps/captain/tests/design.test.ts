import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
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
  const marks: string[] = [];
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

// Every screen, window and inner page stands in the design approved on 29 December 2026 (owner, 30 December 2026: none may be left in the
// old one). What the old one was made of does not come back: painted heads, ruled cards, colours of a screen's own, and the pieces that drew it.
test("nothing of the design before this one is left", () => {
  const own = screens().filter((x) => x.name.startsWith("ui" + path.sep)), at = ({ name, text }: { name: string; text: string }, index: number) => `${name}:${lineOf(text, index)}`;
  const every = (pattern: RegExp, reviewed: string[] = [], but: (hit: string) => boolean = () => false) =>
    own.filter((x) => !reviewed.includes(path.basename(x.name))).flatMap((x) => [...x.text.matchAll(pattern)].filter((m) => !but(m[0])).map((m) => at(x, m.index)));
  assert.deepEqual(every(/\b(?:OldPage|BackBar|Hero|Accordion|SegmentTabs|RtlStrip|StatusBadge|FlexSwitch|TabLabel|RollingNumber|LongPressMenu|LineTab|FamilyArt|OrderCard|OrderLens|StateButton)\b/g), [], "a piece of the old design");
  assert.deepEqual(every(/<LinearGradient[^>]*>/g, [], (hit) => /\bbg\b/.test(hit)), [], "a gradient only melts a list into its page");
  // The frame of a camera, a field he writes in, and the thin rings that part a mark from what it lies on.
  const edged = ["BarcodeScanner.tsx", "Hub.tsx", "QuickCount.tsx", "ShippingCamera.tsx", "ShippingCameraView.tsx", "ShippingJourney.tsx", "ShippingSettings.tsx", "TransferPage.tsx"];
  assert.deepEqual(every(/\bborder(?:Top|Bottom|Left|Right)?Width\b|\bhairlineWidth\b/g, edged), [], "a surface stands by its ground, not by a line");
  // The paper of the leaf in «كشف», the marks of the incentives and the camera are the same in every theme.
  assert.deepEqual(every(/#[0-9A-Fa-f]{6}\b/g, ["Home.tsx", "IncentivePages.tsx", "ShippingCameraView.tsx"], (hit) => /^#f{6}$/i.test(hit)), [], "a colour comes from the captain's theme");
});

test("every page of the app draws its head with the kit", () => {
  const app = screens().find((x) => x.name.endsWith("CaptainApp.tsx"))!.text, chain = app.slice(app.indexOf('if (screen === "home")'), app.indexOf("const framed = "));
  const pages = [...new Set([...chain.matchAll(/page = \(?\s*<(\w+)/g)].map((m) => m[1]))];
  assert.ok(pages.length >= 25, "and the chain is really read: " + pages.length);
  const fileOf = (name: string) => [...app.matchAll(/import \{([^}]*)\} from "\.\/([\w/]+)"/g)].find((m) => m[1].split(",").some((one) => one.trim().split(" as ").at(-1) === name))?.[2];
  const headless = pages.filter((name) => { const file = fileOf(name); return !file || !/<(?:PaperPage|LeafPage|LeafScreen)\b/.test(fs.readFileSync(path.join(import.meta.dirname, "../src/ui", file + ".tsx"), "utf8")); });
  assert.deepEqual(headless, []);
});

// React Native lays a page out by an older rule than the browser does: a piece that may grow, in a parent without a height of its own, took the
// whole height that was left. On the phone the sign-in page lost its fields that way, and no browser could show it.
test("the whole app is laid out on the phone by the rules of the browser it is tried in", () => {
  const root = screens().find((x) => x.name.endsWith("_layout.tsx"))!.text;
  assert.match(root, /<GestureHandlerRootView[^>]*>\s*<SameLayout>[\s\S]*<\/SameLayout>\s*<\/GestureHandlerRootView>/);
});

test("only the page in front says how the phone draws its clock and its keys", () => {
  const found = screens().filter((x) => /expo-status-bar|\bStatusBar\b/.test(x.text)).map((x) => x.name);
  assert.deepEqual(found, [], "usePhoneBars says it to the phone, in every window of the app");
});

test("no part of the kit asks for a hook only at times", () => {
  // The lint of an app ends at its own folder, and the kit is drawn in all three: a hook behind a condition breaks the page on its next drawing.
  const load = createRequire(import.meta.url), { Linter } = load("eslint"), root = new URL("../../../packages/naturecare-ui/src/", import.meta.url).pathname;
  const linter = new Linter({ configType: "flat" }), config = [{
    files: ["**/*.ts", "**/*.tsx"], plugins: { "react-hooks": load("eslint-plugin-react-hooks") }, rules: { "react-hooks/rules-of-hooks": "error" },
    languageOptions: { parser: load("@typescript-eslint/parser"), parserOptions: { ecmaFeatures: { jsx: true } } }, linterOptions: { reportUnusedDisableDirectives: "off" },
  }];
  const files = (fs.readdirSync(root, { recursive: true }) as string[]).filter((file) => /\.tsx?$/.test(file));
  assert.ok(files.length > 100);
  const found = files.flatMap((file) => (linter.verify(fs.readFileSync(path.join(root, file), "utf8"), config, { filename: file }) as { fatal?: boolean; ruleId: string | null; line: number; message: string }[])
    .filter((m) => m.fatal || m.ruleId === "react-hooks/rules-of-hooks").map((m) => `${file}:${m.line} ${m.message}`));
  assert.deepEqual(found, []);
});
