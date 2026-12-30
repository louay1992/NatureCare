// The captain's launch (the design approved 29 December 2026): the logo's flower opens once on white paper, the wait for his day lights its
// leaves on the green one, the calm waits assemble once a session, and the sign-in does not drift.
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

test("the wrapper assembles by default and passes intro and once through", () => {
  const logo = read("src/ui/AnimatedLogo.tsx");
  assert.match(logo, /mode = "intro"/);
  assert.doesNotMatch(logo, /ring\?: string/);
  assert.match(logo, /intro=\{intro\} once=\{once\}/);
});

test("the opening flower is played once, hides nothing from his finger, and ends at once when something of his own comes", () => {
  const opening = read("src/ui/Opening.tsx");
  assert.match(opening, /useState<"bloom" \| "land" \| "gone">\(\(\) => \(played \? "gone" : "bloom"\)\)/);
  assert.match(opening, /const shown = stage !== "gone" && motion;/);
  assert.match(opening, /pointerEvents="none"/);
  assert.match(opening, /if \(hurry\) \{ land\(\); return; \}/);
  assert.match(opening, /landRun\(Animated\.spring/);
  assert.match(read("src/ui/CaptainApp.tsx"), /<Opening [^\n]*hurry=\{introTouched \|\| !!ringOffer\}/);
});

test("the wait for his day stands only while there is nothing to show, and says when the network is slow", () => {
  const app = read("src/ui/CaptainApp.tsx"), boot = read("src/ui/Stops.tsx");
  assert.match(app, /\(model\.loading && !data\) \|\| model\.stopped \|\| model\.gate \? \(\s*<Doorway/);
  assert.match(boot, /if \(!card\) return <Boot \/>;/);
  assert.match(boot, /testID="captain-boot" titleTestID="session-checking"/);
  assert.match(boot, /accessibilityLiveRegion="polite"/);
  assert.match(boot, /الشبكة بطيئة، وما زلنا نحاول\./);
  assert.doesNotMatch(app, /colors=\{\[colors\.navy, colors\.primary\]\}/);
});

test("only real waits loop, they assemble once a session then breathe, and the sign-in hero is still", () => {
  assert.match(read("src/ui/PeerMotion.tsx"), /<AnimatedLogo size=\{56\} mode="wait" once="captain-wait" active=\{foreground\} \/>/);
  assert.match(read("src/ui/StockHold.tsx"), /<AnimatedLogo size=\{44\} mode="wait" once="captain-wait" testID="hold-logo" \/>/);
  // No other captain wait without its once-per-session key.
  for (const file of ["src/ui/PeerMotion.tsx", "src/ui/StockHold.tsx"])
    assert.doesNotMatch(read(file), /<AnimatedLogo(?![^>]*once=)[^>]*mode="wait"/, file);
  assert.doesNotMatch(read("src/ui/Login.tsx"), /Animated\.loop\(/);
});
