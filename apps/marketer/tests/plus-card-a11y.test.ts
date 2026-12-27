import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { schemes, themeNames } from "../src/design/palettes.ts";

// WCAG relative luminance contrast (the same measure as tests/design.test.ts).
const lum = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
const source = (file: string) => readFileSync(new URL(`../src/live/${file}`, import.meta.url), "utf8");

test("the occasion's title on the membership card reads at 4.5:1 or more on both ends of the hero band in every theme", () => {
  const weak: string[] = [];
  for (const name of themeNames) {
    const p = schemes[name].palette;
    for (const bg of [p.heroFrom, p.heroTo]) if (contrast(p.heroAccent, bg) < 4.5) weak.push(`${name} ${p.heroAccent} on ${bg}: ${contrast(p.heroAccent, bg).toFixed(2)}`);
  }
  assert.deepEqual(weak, []);
  // Cerulean's grey goldSoft gave 4.29:1 on its lighter end; the hero accent leaves it untouched for its panels.
  assert.equal(schemes.cerulean.palette.goldSoft, "#D7D7D7");
  assert.ok(contrast(schemes.cerulean.palette.heroAccent, schemes.cerulean.palette.heroTo) >= 4.9, "about 5:1, room above the 4.5 floor");
});

test("the card colours its title and chip icons with the hero accent", () => {
  const header = source("plus/PlusHeader.tsx");
  assert.match(header, /const accent = c\.heroAccent;/);
  assert.doesNotMatch(header, /c\.goldSoft/);
});

test("the server selects the membership scene and a tap can only replay its art", () => {
  const header = source("plus/PlusHeader.tsx");
  assert.match(header, /const \{ ambience, seen, ready, markSeen \} = useAmbience\(owner, watching, revised\)/);
  assert.match(header, /<MembershipArt\b[^>]*\bambience=\{ambience\}[^>]*\breplay=\{replay\}/);
  assert.doesNotMatch(header, /MembershipTour|scenePicker|onTouchStart|onTouchEnd|الجو التالي|الجو السابق|جولة تلقائية/);
  assert.doesNotMatch(source("plus/unified/MembershipArt.tsx"), /\bpreview\b/);
});

test("the membership card, greeting and shared card use the selected appearance", () => {
  const header = source("plus/PlusHeader.tsx");
  const sheet = source("plus/ambience/AmbienceSheet.tsx");
  assert.match(header, /colors=\{\[c\.heroFrom, c\.heroTo\]\}/);
  assert.doesNotMatch(sheet, /schemes\.nature\.palette|palette\.goldSoft/);
  assert.match(sheet, /palette\.heroAccent/);
  assert.match(sheet, /const cardKey = .\$\{theme\}/, "the prepared image must change with the theme");
});

test("the card's replay touch area is never a focus stop and never passes a disabled state to the badge and chips", () => {
  const header = source("plus/PlusHeader.tsx");
  const root = header.match(/<Pressable accessible=\{false\}[^>]*testID="plus-card">/)?.[0] ?? "";
  assert.ok(root, "one stable Pressable root for the card");
  assert.match(root, /focusable=\{false\}/);
  assert.match(root, /tabIndex=\{-1\}/);
  assert.doesNotMatch(root, /disabled=/);
  assert.match(root, /onPress=\{replayable \? replayOnce : undefined\}/);
  // The greeting window is a sibling of the card, not inside its replay Pressable (touches in it bubble through React).
  const card = header.slice(header.indexOf('testID="plus-card">'), header.lastIndexOf("</Pressable>"));
  assert.doesNotMatch(card, /<AmbienceSheet/);
  assert.match(header.slice(header.lastIndexOf("</Pressable>")), /<AmbienceSheet/);
});

test("the shared sheet hides its scrim from accessibility and is named by its title", () => {
  const controls = source("storefront/controls.tsx");
  assert.doesNotMatch(controls, /accessibilityLabel="إغلاق النافذة"/);
  assert.match(controls, /aria-label=\{title\}/);
  assert.match(controls, /onAccessibilityEscape=\{requestClose\}/);
});
