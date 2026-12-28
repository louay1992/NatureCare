// The marketer's launch carries one logo (plan 031, docs/motion-map.ar.md §4): nothing behind the splash, the loader
// continues the splash's bag (it breathes, no second assembly), compact loaders keep one motion, the products band's
// reveal plays once a session, and a settled empty conversation does not loop.
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

const read = (file: string) => readFileSync(new URL(`../src/${file}`, import.meta.url), "utf8");

test("one loader after the splash, continuing its bag", () => {
  assert.match(read("live/App.tsx"), /<PushSheetHost \/><\/UpdateProvider> : null\}/);
  const loading = read("design/BrandLoading.tsx");
  assert.match(loading, /<AnimatedLogo size=\{SPLASH_MARK\} mode="wait" intro=\{false\} active=\{active\}/);
  assert.match(loading, /<LiveBrandMark size=\{size\} \/>/);
});

test("the loader's bag is the splash's: the same size, centred on the window, the label out of its column", () => {
  const loading = read("design/BrandLoading.tsx");
  const mark = Number(loading.match(/const SPLASH_MARK = (\d+);/)?.[1]);
  assert.equal(mark, 156);
  const splash = readFileSync(new URL("../app.json", import.meta.url), "utf8");
  assert.match(splash, new RegExp(`"imageWidth": ${mark},`), "the native splash's bag");
  const boot = readFileSync(new URL("../../../scripts/build-marketer-web.cjs", import.meta.url), "utf8");
  assert.match(boot, new RegExp(`\\.nc-boot-mark\\{width:${mark}px;height:${mark}px;`), "the web boot's bag");
  assert.match(loading, /below: \{ position: "absolute", left: space\.xl, right: space\.xl, top: "50%", marginTop: SPLASH_MARK \/ 2 \+ space\.lg, alignItems: "center" \}/);
  assert.match(loading, /transform: \[\{ translateX: \(insets\.right - insets\.left\) \/ 2 \}, \{ translateY: \(insets\.bottom - insets\.top\) \/ 2 \}\]/);
});

test("the products band reveals its mark once a session", () => {
  const band = read("live/screens/ProductsHome.tsx");
  assert.match(band, /let bandRevealed = false;/);
  assert.match(band, /<LiveBrandMark fallback=\{require\(.*sprout\.webp.*?\)\} size=\{width\s*<\s*360\s*\?\s*19\s*:\s*23\} animated=\{reveal\} \/>/);
});

test("a settled empty conversation shows no loader", () => {
  assert.match(read("live/storefront/TeamChat.tsx"), /\{!problem && !page && <TeamBloom size=\{46\} \/>\}/);
});
