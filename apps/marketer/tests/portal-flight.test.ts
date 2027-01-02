// The way into NatureCare Plus and back out (owner, 4 December 2026: «حركة الانتقال وفتح واغلاق واجهة NatureCare plus
// تحتاج تحسين وتطوير»). The flight's geometry is pure (src/live/plus/portal/flight.ts); the component's wiring is checked
// on its source, since the defect it guards against (a style that never updates) only shows on a running app.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { FLIGHT, flowerAt, landingBump, markEstimate, orbit, swayAt } from "../src/live/plus/portal/flight.ts";

type Rect = { x: number; y: number; width: number; height: number };

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const source = (path: string) => readFileSync(join(root, path), "utf8");
const near = (a: number, b: number, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} ≈ ${b}`);
const same = (a: Rect, b: Rect) => { near(a.x, b.x); near(a.y, b.y); near(a.width, b.width); near(a.height, b.height); };

const from = { x: 16, y: 680, width: 56, height: 56 };
const to = { x: 286, y: 12, width: 40, height: 40 };
const home = { x: 16, y: 690, width: 56, height: 56 };

test("the flower leaves from the mark and lands exactly on the header's flower", () => {
  assert.deepEqual(flowerAt({ back: 0, k: 0, r: 0, from, to, src: from, home }), from);
  same(flowerAt({ back: 0, k: 1, r: 0, from, to, src: from, home }), to);
});

test("on the way it rises on an arc above the straight line", () => {
  const mid = flowerAt({ back: 0, k: 0.5, r: 0, from, to, src: from, home });
  near(mid.x, (from.x + to.x) / 2);
  near(mid.y, (from.y + to.y) / 2 - FLIGHT.arc);
});

test("Back on the way in returns it from where it was to the mark's kept place", () => {
  const src = { x: 120, y: 300, width: 50, height: 50 };
  assert.deepEqual(flowerAt({ back: 1, k: 0.4, r: 0, from, to, src, home }), src);
  same(flowerAt({ back: 1, k: 0.4, r: 1, from, to, src, home }), home);
});

test("it sways along the arc and is upright at both ends, so its light matches the mark and the header at the hand-off", () => {
  near(swayAt(0, 1), 0);
  near(swayAt(1, 1), 0);
  near(swayAt(0.5, 1), FLIGHT.sway);
  near(swayAt(0.5, -1), -FLIGHT.sway);
  assert.ok(FLIGHT.sway > 0 && FLIGHT.sway <= 20, "a sway, never a spin");
});

test("it settles as it lands: a small swell that is gone by the landing frame", () => {
  near(landingBump(0), 0);
  near(landingBump(1), 0);
  near(landingBump(0.5), FLIGHT.settle);
  assert.ok(FLIGHT.settle > 0 && FLIGHT.settle <= 0.08, "a settle, never a bounce");
  assert.ok(FLIGHT.settleMs >= 120 && FLIGHT.settleMs <= 240);
});

test("the flower's style reads its shared values itself, so it follows them every frame", () => {
  // Reanimated subscribes a style only to the shared values in its own closure: a helper that reads them hides them, and
  // the style is computed once (the flower stood still at the mark while «PLUS» flew alone).
  const flight = source("src/live/plus/portal/PortalFlight.tsx");
  assert.doesNotMatch(flight, /logoNow\(\)/);
  const style = flight.slice(flight.indexOf("const logo = useAnimatedStyle"), flight.indexOf("const dressed"));
  for (const read of ["back.get()", "t.get()", "ret.get()", "to.get()", "from.get()", "land.get()"]) assert.ok(style.includes(read), `reads ${read}`);
  assert.match(style, /rotate/);
});

test("closing into the portal, Plus has no fade of its own: the surface covers it and nothing shows over the page", () => {
  const shell = source("src/live/Shell.tsx");
  assert.match(shell, /exiting=\{sharedWeb \|\| plusClosing(?: \|\| top\.k === "ads")? \? undefined : (?:FadeOut|layerExiting\()/);
});

test("the surface covers the header too, so the flower never lands on the old title and never shows twice", () => {
  const shell = source("src/live/Shell.tsx");
  assert.equal((shell.match(/const veil = \{ x: columnLeft, y: 0, width: portalArea\.width, height: portalArea\.y \+ portalArea\.height \}/g) ?? []).length, 2,
    "the way in and the way out both cover from the top of the app (across the column, design/webColumn, on a wide browser window)");
  assert.match(shell, /<PlusMark compact=\{viewportWidth < 380\} veiled=\{plusFlying\}/, "the header's mark is hidden for the whole flight, both ways");
});

test("Plus rises in as the surface melts, not under it", () => {
  const programme = source("src/live/screens/Programme.tsx");
  assert.match(programme, /const portalArrival = \(step: number\) => \(\{ from: \{ y: 10 \}, ms: 200, delay: VEIL\.rise \+ step \* PORTAL_MOTION\.stagger \}/);
});

test("before the header has reported its place, the flight aims at the header's real word, not a smaller guess", () => {
  // The header lays out «PLUS» (its own capitals' size) left of the flower with an 8 dp gap, both centred in the 64 dp
  // bar after the 16 dp padding and the 48 dp Back button. A guess of the wrong size swapped the word at the hand-off.
  const word = { width: 52, height: 19 };
  const wide = markEstimate(390, word);
  assert.deepEqual(wide.logo, { x: 390 - 16 - 48 - 8 - 40, y: 12, width: 40, height: 40 });
  assert.deepEqual(wide.word, { x: wide.logo.x - 8 - 52, y: 32 - 19 / 2, width: 52, height: 19 });
  const narrow = markEstimate(360, word);
  assert.equal(narrow.logo.width, 36, "the compact header below 380 dp");
  const shell = source("src/live/Shell.tsx");
  assert.match(shell, /markEstimate\(inner, \{ width: plusWordWidth\(cap\), height: plusWordHeight\(cap\) \}\)/);
  // A wide web window: the header sits in the centred reading column, so the guess is made in it and moved across
  // (the first flight once aimed at the window's edge, then swerved when the header reported its place).
  assert.match(shell, /const inner = columnWidth\(width, Platform\.OS\);/);
  assert.match(shell, /const left = columnSpan\(width, Platform\.OS\)\.left;/);
});

test("closing, the flower is home before the surface has shrunk away, so nothing creeps after it", () => {
  const flight = source("src/live/plus/portal/PortalFlight.tsx");
  assert.match(flight, /const fly = open \? total : total - FLIGHT\.homeEarly;/);
  assert.ok(FLIGHT.homeEarly >= 40 && FLIGHT.homeEarly <= 100);
});

test("«PLUS» goes round the flower's rim to its side, never through its leaves", () => {
  // From its arc above the floating flower to its place left of the header's flower (and back): it turns about the
  // flower, the short way (up and left), as far out as it ever is at either end, so the leaves never hide a letter.
  const logoFrom = { x: 16, y: 680, width: 56, height: 56 };
  const wordFrom = { x: 20, y: 638, width: 48, height: 15 };
  const logoTo = { x: 286, y: 12, width: 40, height: 40 };
  const wordTo = { x: 218, y: 22, width: 60, height: 20 };
  const centre = (r: Rect) => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 });
  const at = (k: number, logo: Rect) => orbit({ fromWord: wordFrom, fromLogo: logoFrom, toWord: wordTo, toLogo: logoTo, logo, k });
  const a = at(0, logoFrom), b = at(1, logoTo);
  near(a.x, centre(wordFrom).x); near(a.y, centre(wordFrom).y);
  near(b.x, centre(wordTo).x); near(b.y, centre(wordTo).y);
  const r0 = Math.hypot(centre(wordFrom).x - centre(logoFrom).x, centre(wordFrom).y - centre(logoFrom).y);
  const r1 = Math.hypot(centre(wordTo).x - centre(logoTo).x, centre(wordTo).y - centre(logoTo).y);
  const logo = { x: 150, y: 300, width: 48, height: 48 };
  for (const k of [0.25, 0.5, 0.75]) {
    const p = at(k, logo);
    const d = Math.hypot(p.x - centre(logo).x, p.y - centre(logo).y);
    assert.ok(d >= Math.min(r0, r1) - 1e-6, `at ${k} it keeps clear of the flower (${d.toFixed(1)} dp)`);
  }
  const mid = at(0.5, logo);
  assert.ok(mid.x < centre(logo).x && mid.y < centre(logo).y, "halfway it is up and to the left of the flower");
  const flight = source("src/live/plus/portal/PortalFlight.tsx");
  assert.match(flight, /orbit\(\{ fromWord: /, "the flying word follows it");
});
