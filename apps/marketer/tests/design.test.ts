import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { color, continuous, rounded, shadow, tabular, touch } from "../src/design/tokens.ts";
import { accentInk, readThemeName, schemes, themeNames } from "../src/design/palettes.ts";

// WCAG relative luminance contrast, the measure the Android accessibility guide uses.
const lum = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

test("every text colour pair used by the kit reaches 4.5:1 (small text, Android accessibility guide)", () => {
  const pairs: [string, string, string][] = [
    ["ink on ivory", color.ink, color.ivory], ["soft on ivory", color.inkSoft, color.ivory], ["faint on ivory", color.inkFaint, color.ivory],
    ["faint on surface", color.inkFaint, color.surface], ["brand on surface", color.brand, color.surface], ["brand on brandSoft", color.brand, color.brandSoft],
    ["onBrand on brand", color.onBrand, color.brand], ["goldInk on goldSoft", color.goldInk, color.goldSoft], ["goldInk on surface", color.goldInk, color.surface],
    ["success on successSoft", color.success, color.successSoft], ["success on surface", color.success, color.surface], ["warning on warningSoft", color.warning, color.warningSoft],
    ["danger on dangerSoft", color.danger, color.dangerSoft], ["danger on surface", color.danger, color.surface], ["info on infoSoft", color.info, color.infoSoft],
  ];
  const weak = pairs.filter(([, a, b]) => contrast(a, b) < 4.5).map(([n, a, b]) => `${n} ${contrast(a, b).toFixed(2)}`);
  assert.deepEqual(weak, []);
});

test("interactive elements of the kit are at least 48dp tall", () => {
  assert.ok(touch >= 48);
  const kit = readFileSync(new URL("../src/design/kit.tsx", import.meta.url), "utf8");
  const heights = [...kit.matchAll(/minHeight: (?:small \? (\d+) : touch|(\d+))/g)].map((m) => Number(m[1] || m[2]));
  assert.ok(heights.every((h) => h >= 48 || h === 84), "minHeights in kit.tsx: " + heights.join(","));
});

test("each theme keeps the main text, surfaces, and accent controls at 4.5:1 or higher", () => {
  for (const name of themeNames) {
    const p = schemes[name].palette;
    assert.ok(contrast(p.inkSoft, p.ivory) >= 4.5, name + " text on screen");
    assert.ok(contrast(p.brand, p.brandSoft) >= 4.5, name + " tinted control");
    // The notification centre's alerts line (on warningSoft, or surfaceAlt when muted in the app): its action sits on
    // its own surface pill, so its brand words read whatever the line's tint (cerulean's surfaceAlt gives brand 4.29).
    assert.ok(contrast(p.brand, p.surface) >= 4.5, name + " alerts action on its pill");
    assert.ok(contrast(p.warning, p.warningSoft) >= 4.5 && contrast(p.inkSoft, p.surfaceAlt) >= 4.5, name + " alerts line");
    assert.ok(contrast(p.onBrand, p.brand) >= 4.5, name + " primary action");
    assert.ok(contrast(p.surface, p.danger) >= 4.5, name + " unread notification badge");
    assert.ok(contrast(accentInk(name), p.gold) >= 4.5, name + " accent control");
  }
  assert.equal(readThemeName("unavailable"), "nature");
});

test("each theme draws text fields with a boundary of 3:1 or higher on cards and on the page", () => {
  for (const name of themeNames) {
    const p = schemes[name].palette;
    assert.ok(contrast(p.fieldLine, p.surface) >= 3, name + " field on a card " + contrast(p.fieldLine, p.surface).toFixed(2));
    assert.ok(contrast(p.fieldLine, p.ivory) >= 3, name + " field on the page " + contrast(p.fieldLine, p.ivory).toFixed(2));
  }
  const kit = readFileSync(new URL("../src/design/kit.tsx", import.meta.url), "utf8");
  assert.match(kit, /: color\.fieldLine,/, "text fields use the field boundary colour");
});

test("switch boundaries and both thumb states stay visible in all seven themes", () => {
  for (const name of themeNames) {
    const p = schemes[name].palette;
    assert.ok(contrast(p.onBrand, p.brand) >= 3, name + " enabled thumb");
    assert.ok(contrast(p.ink, p.lineStrong) >= 3, name + " disabled-value thumb");
    assert.ok(contrast(p.fieldLine, p.surface) >= 3, name + " inactive track boundary");
  }
});

test("hero surfaces keep light text at 4.5:1 in every theme; light themes are unchanged by the hero tokens", () => {
  for (const name of themeNames) {
    const p = schemes[name].palette;
    for (const bg of [p.heroFrom, p.heroTo]) assert.ok(contrast(p.onHero, bg) >= 4.5, name + " text on hero " + contrast(p.onHero, bg).toFixed(2));
    assert.ok(contrast(p.heroMuted, p.heroFrom) >= 4.5, name + " bottom bar labels");
    if (name !== "night") {
      assert.deepEqual([p.heroFrom, p.heroTo, p.heroMuted, p.onHero], [p.brandDeep, p.brand, p.brandSoft, p.onBrand], name + " looks as before");
    }
  }
  const night = schemes.night.palette;
  assert.ok(contrast(night.ink, night.surface) >= 7, "night body text");
  assert.ok(contrast(night.brand, night.surface) >= 4.5, "night prices and links");
});


// ---- The design system's Apple pass (package P0, December 2026) ----------------------------------------------------
const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

test("shadows are boxShadow only: the same depth on Android, iOS and the web, no legacy props or elevation", () => {
  assert.deepEqual(Object.keys(shadow).sort(), ["card", "knob", "none", "raised", "weight"]);
  for (const [name, value] of Object.entries(shadow)) assert.deepEqual(Object.keys(value), ["boxShadow"], name);
  // The same colour and depth as the legacy tokens they replace (#1a2c21 at 7% and 14%).
  assert.equal(shadow.card.boxShadow, "0 3px 10px rgba(26,44,33,0.07)");
  assert.equal(shadow.raised.boxShadow, "0 8px 18px rgba(26,44,33,0.14)");
  assert.equal(shadow.none.boxShadow, "none");
  const kitFiles = ["Toast", "CardGallery", "ChangesBar", "Celebration", "Money", "Preferences", "Brand"]
    .map((name) => [name, read(`../../../packages/naturecare-ui/src/${name}.tsx`)] as const);
  for (const [name, source] of kitFiles) {
    assert.doesNotMatch(source, /shadowOpacity|shadowColor|shadowRadius|shadowOffset/, name + " uses the kit's boxShadow");
    assert.match(source, /kitShadow\./, name + " reads the shared kit shadow");
  }
  const flex = read("../src/design/FlexSwitch.tsx");
  assert.doesNotMatch(flex, /shadowOpacity|elevation/, "the switch knob uses boxShadow");
  assert.match(flex, /shadow\.knob/);
});

test("one tabular style, continuous corners and a rounded() helper for every screen", () => {
  assert.deepEqual(tabular, { fontVariant: ["tabular-nums"] });
  assert.deepEqual(continuous, { borderCurve: "continuous" });
  assert.deepEqual(rounded(14), { borderRadius: 14, borderCurve: "continuous" });
});

test("the kit's Banner, Row, Txt, Receipt, Skeleton and Empty follow the Apple pass", () => {
  const kit = read("../src/design/kit.tsx");
  const banner = kit.slice(kit.indexOf("export function Banner"), kit.indexOf("export function Empty"));
  assert.match(banner, /<Txt\b/, "the banner's message is a Txt: the app's text size and the 1.6 cap apply");
  assert.doesNotMatch(banner, /<Text\b/, "no bare Text left in the banner");
  assert.match(banner, /selectable = tone === "danger" \|\| tone === "warning"/, "problem details can be copied");
  // A danger banner is an alert unless the same problem is already announced under its field (main's challenge editor:
  // one alert, the field's, review-challenges.cjs).
  assert.match(banner, /announce = tone === "danger"/);
  assert.match(banner, /accessibilityRole=\{announce \? "alert"/);
  assert.match(banner, /borderCurve: "continuous"/);
  const row = kit.slice(kit.indexOf("export function Row"), kit.indexOf("export function Skeleton"));
  assert.match(row, /selectable\?: boolean/);
  assert.match(row, /numeric\?: boolean/);
  assert.equal(row.match(/selectable=\{selectable\}/g)?.length, 2, "the value is selectable in both the stacked and the inline row");
  assert.equal(row.match(/numeric=\{numeric\}/g)?.length, 2, "and tabular in both");
  const txt = kit.slice(kit.indexOf("export function Txt"), kit.indexOf("// ---- Button"));
  assert.match(txt, /numeric && tabular/, "Txt numeric draws tabular digits");
  const skeleton = kit.slice(kit.indexOf("export function Skeleton"));
  assert.match(skeleton, /<SkeletonBlock\b/);
  assert.match(skeleton, /useCorners\(\)/);
  const empty = kit.slice(kit.indexOf("export function Empty"), kit.indexOf("export function Row"));
  assert.match(empty, /<StatePanel\b/);
  assert.match(empty, /icon\?: React\.ReactNode/);
  const card = kit.slice(kit.indexOf("export function Card"), kit.indexOf("export function Chip"));
  assert.match(card, /borderCurve: "continuous"/);
  const field = kit.slice(kit.indexOf("export function Field"), kit.indexOf("// ---- Surfaces"));
  assert.match(field, /borderCurve: "continuous"/);
  const receipt = read("../src/design/Receipt.tsx");
  assert.match(receipt, /<Txt kind="title" tone="brand" selectable numeric/);
  assert.match(receipt, /<Row key=\{row\.label\} selectable numeric \{\.\.\.row\} \/>/);
  assert.match(receipt, /borderCurve: "continuous"/);
  assert.match(read("../src/design/RollingAmount.tsx"), /<Txt[^>]*\bnumeric\b/, "a rolling amount keeps its width");
});

test("haptics: none on the web, and a native tick only where a press commits something", () => {
  const feedback = read("../src/design/Feedback.tsx");
  assert.match(feedback, /export const webHaptics: "none" \| "outcomes" = "none"/);
  assert.match(feedback, /Platform\.OS === "web"/);
  const kit = read("../src/design/kit.tsx");
  const button = kit.slice(kit.indexOf("export function Button"), kit.indexOf("// ---- Field"));
  assert.match(button, /haptic\?: boolean/);
  assert.match(button, /haptic = send \|\| accent \|\| variant === "danger"/);
  assert.match(button, /if \(haptic\) feedback\(\)/);
});

test("the toast stack reads the status bar itself and every design component follows reduced motion live", () => {
  assert.match(read("../src/design/KitBridge.tsx"), /useSafeAreaInsets\(\)/);
  for (const name of ["RollingAmount", "ValuePulse", "StateReveal", "CartMark", "BrandMark", "BrandLoading"]) {
    const source = read(`../src/design/${name}.tsx`);
    assert.doesNotMatch(source, /\buseReducedMotion\b/, name + " does not read Reanimated's start-up value");
    assert.match(source, /useReducedMotionSetting\(\)/, name);
  }
});

test("switches are mirrored for Arabic: «on» sits on the left, like the phone's own settings (owner item O-1)", () => {
  const flex = read("../src/design/FlexSwitch.tsx");
  assert.match(flex, /export const MIRROR_SWITCHES = true/);
  // The track keeps its own left-to-right coordinates, so the knob's travel is mirrored explicitly: on at x 3, off at x 27.
  assert.match(flex, /const travel = MIRROR_SWITCHES \? 1 - position\.get\(\) : position\.get\(\)/);
  assert.match(flex, /translateX: 3 \+ 24 \* travel/);
});
