import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { color, touch } from "../src/design/tokens.ts";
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

