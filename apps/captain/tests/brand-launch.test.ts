// The captain's launch carries one logo (plan 033, docs/motion-map.ar.md §5): the splash's bike continues in place at the
// session check and breathes, the calm card assembles once without looping, the account cards assemble once a
// session, the waits say so, and the sign-in hero does not drift.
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

test("the splash's bike continues at the session check", () => {
  assert.match(read("app.config.js"), /backgroundColor: "#08341D",\n\s*image: "\.\/assets\/captain-192\.png",\n\s*imageWidth: 92,/);
  const app = read("src/ui/CaptainApp.tsx");
  assert.match(app, /<CaptainBoot\s*\/>/);
  const boot = read("src/ui/AnimatedLogo.tsx");
  assert.match(boot, /native \? <AnimatedLogo size=\{92\} mode="wait" intro=\{false\} testID="animated-logo" \/>/);
  // The actual bike stays centred, then the group moves to make room for the skeleton.
  assert.match(boot, /const dx = \(insets.right - insets.left\) \/ 2/);
  assert.match(boot, /const dy = \(insets.bottom - insets.top\) \/ 2/);
  assert.match(boot, /translateX:dx.*translateY:position.interpolate.*outputRange:\[dy,shift\]/);
  assert.match(boot, /native && motion \? 0 : 1/);
  assert.match(boot, /landRun\(Animated.timing\(position/);
  assert.match(boot, /backgroundColor:colors.navy/);
  assert.match(boot, /delayed&&<SkeletonRegion testID="captain-boot-cards"/);
  assert.match(boot, /testID="session-checking" accessibilityLiveRegion="polite"/);
  assert.match(boot, /mode="wait" once=\{identity\}/);
  assert.doesNotMatch(app, /colors=\{\[colors\.navy, colors\.primary\]\}/);
  assert.doesNotMatch(app, /ring=\{colors\.accent\}/);
  assert.equal((app.match(/once="captain-card"/g) ?? []).length, 2);
});

test("only real waits loop, they assemble once a session then breathe, and the sign-in hero is still", () => {
  assert.match(read("src/ui/PeerMotion.tsx"), /<AnimatedLogo size=\{56\} mode="wait" once="captain-wait" active=\{foreground\} \/>/);
  assert.match(read("src/ui/StockHold.tsx"), /<AnimatedLogo size=\{44\} mode="wait" once="captain-wait" testID="hold-logo" \/>/);
  // No other captain wait without its once-per-session key.
  for (const file of ["src/ui/PeerMotion.tsx", "src/ui/StockHold.tsx"])
    assert.doesNotMatch(read(file), /<AnimatedLogo(?![^>]*once=)[^>]*mode="wait"/, file);
  assert.doesNotMatch(read("src/ui/Login.tsx"), /Animated\.loop\(/);
});
