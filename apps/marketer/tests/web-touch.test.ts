import assert from "node:assert/strict";
import { test } from "node:test";
import fs from "node:fs";
import path from "node:path";
import { PULL_MAX, PULL_SLOP, PULL_TRIGGER, ownsVerticalDrag, pullDistance, pullProgress, startsPull } from "../../../packages/naturecare-ui/src/pull.ts";

const here = path.dirname(new URL(import.meta.url).pathname);
const src = path.join(here, "../src");
const kit = path.join(here, "../../../packages/naturecare-ui/src");
const read = (file: string) => fs.readFileSync(file, "utf8");
function files(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? files(path.join(dir, entry.name)) : /\.tsx?$/.test(entry.name) ? [path.join(dir, entry.name)] : []);
}

test("the web pull follows the finger with growing resistance and never past its maximum", () => {
  assert.equal(pullDistance(0), 0);
  assert.equal(pullDistance(-40), 0);
  assert.ok(pullDistance(20) > 15, "free at first");
  assert.ok(pullDistance(400) < PULL_MAX && pullDistance(4000) < PULL_MAX);
  for (let finger = 10; finger < 600; finger += 10) assert.ok(pullDistance(finger + 10) > pullDistance(finger));
  // About 1.7 finger lengths of the trigger refresh: a deliberate pull, not a scroll that overshoots.
  const needed = Array.from({ length: 400 }, (_, i) => i).find((finger) => pullDistance(finger) >= PULL_TRIGGER)!;
  assert.ok(needed > 120 && needed < 160, String(needed));
  assert.equal(pullProgress(PULL_TRIGGER), 1);
  assert.equal(pullProgress(PULL_TRIGGER / 2), 0.5);
  assert.equal(pullProgress(PULL_MAX), 1);
});

test("only a downward, mostly vertical move starts a pull; up or sideways leaves the list alone", () => {
  assert.equal(startsPull(0, PULL_SLOP - 1), "wait");
  assert.equal(startsPull(2, PULL_SLOP + 4), "pull");
  assert.equal(startsPull(0, -6), "never");
  assert.equal(startsPull(30, 12), "never");
  assert.equal(startsPull(14, 14), "wait");
});

test("every list that pulls to refresh on the phones takes the kit's RefreshControl, which also pulls on the web", () => {
  const users = files(src).filter((file) => /refreshControl=/.test(read(file)));
  assert.ok(users.length >= 7, users.join("\n"));
  for (const file of users) {
    const text = read(file);
    assert.doesNotMatch(text, /import \{[^}]*\bRefreshControl\b[^}]*\} from "react-native"/, path.relative(src, file));
    assert.match(text, /import \{[^}]*\bRefreshControl\b[^}]*\} from "@naturecare\/ui"/, path.relative(src, file));
  }
});

test("no text field is drawn under 16 px on the web (Safari on iPhone zooms the page into it and leaves it zoomed)", () => {
  const problems: string[] = [];
  for (const file of [...files(src), ...files(kit)].filter((f) => /<TextInput\b/.test(read(f)))) {
    const text = read(file);
    // A style named for an input, or a TextInput's inline style, with a literal size under 16.
    for (const match of text.matchAll(/(\w*[Ii]nput\w*)\s*:\s*\{[^}]*fontSize:\s*(\d+)/g))
      if (Number(match[2]) < 16) problems.push(`${path.basename(file)} ${match[1]}: ${match[2]}`);
    for (const match of text.matchAll(/<TextInput\b[^>]*fontSize:\s*Math\.round\((\d+)\s*\*/g))
      if (Number(match[1]) < 16) problems.push(`${path.basename(file)} inline: ${match[1]}`);
  }
  assert.deepEqual(problems, []);
});

test("keyboard-avoiding frames use the kit's KeyboardRoom, which also makes room for the keyboard in the browser", () => {
  const users = [...files(src), ...files(kit)].filter((file) => /<KeyboardAvoidingView\b/.test(read(file)));
  assert.deepEqual(users.map((file) => path.basename(file)), ["KeyboardRoom.tsx"]);
});

test("a pull never starts on a surface that owns its vertical drag (the wallet's gold cord, a slide to confirm)", () => {
  for (const owned of ["none", "pan-x", "pinch-zoom", "pan-x pinch-zoom", "pan-left"]) assert.equal(ownsVerticalDrag(owned), true, owned);
  for (const free of ["auto", "", "manipulation", "pan-y", "pan-x pan-y", "pan-down", "pan-y pinch-zoom"]) assert.equal(ownsVerticalDrag(free), false, free);
  const control = read(path.join(kit, "RefreshControl.web.tsx"));
  assert.match(control, /ownsVerticalDrag\(getComputedStyle\(node\)\.touchAction\)/, "the list checks every element under the finger");
});

test("the composer's short-screen fold is web behaviour: the phones' composer keeps its strip as before", () => {
  const frame = read(path.join(src, "live/screens/wallet/ComposerFrame.tsx"));
  assert.match(frame, /const tight = Platform\.OS === "web" && compact/);
});

test("every list a phone pulls to refresh also refreshes on a computer (a refresh button where the pointer is fine)", () => {
  const pulled = files(src).filter((file) => /<RefreshControl\b/.test(read(file)));
  assert.ok(pulled.length >= 7, pulled.join(", "));
  for (const file of pulled) assert.match(read(file), /<WebRefresh(Button|Bar)\b/, path.relative(src, file));
  const button = read(path.join(src, "live/storefront/WebRefresh.tsx"));
  assert.match(button, /Platform\.OS === "web" && !coarsePointer\(\)/, "only a computer's browser shows it");
});

test("the bottom bar steps aside for the web's keyboard with motion, and comes back after it", () => {
  const bar = read(path.join(src, "live/storefront/BottomNav.tsx"));
  assert.match(bar, /useStepAside\(keyboard\.open\)/);
  assert.match(bar, /withTiming\(1, \{ duration: reduced \? 0 : ASIDE_MS/);
  assert.match(bar, /BACK_AFTER_MS/);
});
