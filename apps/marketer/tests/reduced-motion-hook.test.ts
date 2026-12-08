import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

// Reduced motion is read live with useReducedMotionSetting() from design/motion.ts. Reanimated's useReducedMotion()
// is read once at start-up and can miss the web setting, so no screen may import it (native/Apple plan, section 13).
const SRC = fileURLToPath(new URL("../src/", import.meta.url));

// motion.ts wraps the hook; the preview tools are not part of the marketer's app.
const ALLOWED = (file: string) => file === "design/motion.ts" || file.startsWith("live/preview/");

// Files whose packages of the Apple pass have not merged yet (each swaps the hook in the files it owns). This list may
// only shrink: once a package lands, its files stop importing the hook and the second test asks for their removal.
const PENDING: Record<string, string> = {
  "live/AccessGate.tsx": "P1",
  "live/AuthAction.tsx": "P1",
  "live/AuthPages.tsx": "P1",
  "live/AuthScreen.tsx": "P1",
  "live/GoogleSignup.tsx": "P1",
  "live/Shell.tsx": "P1",
  "live/parts.tsx": "P1",
  "live/storefront/OfflineBanner.tsx": "P1",
  "live/storefront/Gallery.tsx": "P3",
  "live/storefront/ShippingParts.tsx": "P3",
  "live/storefront/WelcomeCarousel.tsx": "P3",
  "live/screens/GoogleAccount.tsx": "P6",
  "live/rank/RankBadge.tsx": "P7",
  "live/storefront/ClubGarden.tsx": "P7",
};

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return walk(path);
    return /\.tsx?$/.test(name) ? [path] : [];
  });

const IMPORT = /import\s*(?:type\s+)?(?:[\w*\s,]*\{)?[^;]*?\buseReducedMotion\b(?!Setting)[^;]*?from\s*["']react-native-reanimated["']/s;

const importers = () =>
  walk(SRC)
    .map((path) => relative(SRC, path).split("\\").join("/"))
    .filter((file) => IMPORT.test(readFileSync(join(SRC, file), "utf8")))
    .sort();

test("the import pattern catches Reanimated's hook and leaves the live setting alone", () => {
  assert.ok(IMPORT.test('import Animated, { FadeIn, useReducedMotion } from "react-native-reanimated";'));
  assert.ok(IMPORT.test('import {\n  cancelAnimation,\n  useReducedMotion,\n} from "react-native-reanimated";'));
  assert.ok(IMPORT.test('import { useReducedMotion } from "react-native-reanimated";'));
  assert.ok(!IMPORT.test('import { useReducedMotionSetting } from "../design/motion";'));
  assert.ok(!IMPORT.test('import { FadeIn } from "react-native-reanimated";\nimport { useReducedMotion } from "./mine";'));
});

test("no marketer file imports Reanimated's useReducedMotion outside motion.ts and the preview tools", () => {
  const offenders = importers().filter((file) => !ALLOWED(file) && !(file in PENDING));
  assert.deepEqual(offenders, [], "read reduced motion live with useReducedMotionSetting() from design/motion.ts");
});

test("the list of files waiting on their package only shrinks", () => {
  const found = new Set(importers());
  const done = Object.keys(PENDING).filter((file) => !found.has(file));
  assert.deepEqual(done, [], "these files no longer import the hook: remove them from PENDING");
});
