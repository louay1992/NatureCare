// A message about a result must be readable even when its motion is lost (supervisor journey on Android 15, 22 December
// 2026: the room of «انتقلت … إلى فريقها الجديد» was laid out and the message stayed invisible).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mock, test } from "node:test";
import { landFade, landRun, LANDING_GRACE } from "../../../packages/naturecare-ui/src/readableFade.ts";

const fadeWithin = 360;
const setup = () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  const seen = { landed: 0, stopped: 0 };
  let ended = () => {};
  const leave = landFade((done) => { ended = done; return () => { seen.stopped++; }; }, () => { seen.landed++; }, fadeWithin);
  return { seen, leave, end: () => ended() };
};

test("a fade that never reports its end still lands on the readable message", (t) => {
  t.after(() => mock.timers.reset());
  const { seen } = setup();
  mock.timers.tick(fadeWithin - 1);
  assert.equal(seen.landed, 0, "the fade keeps its own time");
  mock.timers.tick(1);
  assert.equal(seen.landed, 1);
});

test("a fade that ends, whole or cut short, lands at once and only once", (t) => {
  t.after(() => mock.timers.reset());
  const { seen, end } = setup();
  end();
  assert.equal(seen.landed, 1);
  end();
  mock.timers.tick(fadeWithin * 2);
  assert.equal(seen.landed, 1);
});

test("a message that left stops its fade and lands nothing", (t) => {
  t.after(() => mock.timers.reset());
  const { seen, leave, end } = setup();
  leave();
  end();
  mock.timers.tick(fadeWithin * 2);
  assert.deepEqual(seen, { landed: 0, stopped: 1 });
});

test("an entrance written on its own value: whole when it ends, when it is cut short, and when it never reports", (t) => {
  mock.timers.enable({ apis: ["setTimeout"] });
  t.after(() => mock.timers.reset());
  const play = (ms: number) => {
    const seen = { landed: 0, stopped: 0, ended: () => {} };
    const leave = landRun({ start: (ended) => { seen.ended = ended ?? (() => {}); }, stop: () => { seen.stopped++; } }, () => { seen.landed++; }, ms);
    return { seen, leave };
  };
  const whole = play(200);
  whole.seen.ended();
  assert.equal(whole.seen.landed, 1);
  const silent = play(200);
  mock.timers.tick(200 + LANDING_GRACE - 1);
  assert.equal(silent.seen.landed, 0, "a slow animation keeps its own time");
  mock.timers.tick(1);
  assert.equal(silent.seen.landed, 1);
  const left = play(200);
  left.leave();
  left.seen.ended();
  mock.timers.tick(1000);
  assert.deepEqual([left.seen.landed, left.seen.stopped], [0, 1], "a panel that closed is not brought back");
});

test("the kit's Banner owns its entrance: no layout animation can leave it hidden", () => {
  const kit = readFileSync(new URL("../src/design/kit.tsx", import.meta.url), "utf8");
  const banner = kit.slice(kit.indexOf("export function Banner"), kit.indexOf("export function Empty"));
  assert.doesNotMatch(banner, /entering[=:]/, "its opacity 0 would belong to Reanimated's native bookkeeping, which can lose the last frame");
  assert.match(banner, /<Landing\s+play=\{animate\}/);
  assert.match(banner, /exiting=\{FadeOut\.duration\(120\)/, "it leaves as before");
  // The fade itself, as it was written in the Banner until 22 December 2026 (tests/landing.test.ts runs it).
  const landing = readFileSync(new URL("../../../packages/naturecare-ui/src/Landing.tsx", import.meta.url), "utf8");
  assert.match(landing, /ms = duration\.feedback/);
  assert.match(landing, /\}, land, entrance\.delay \+ entrance\.ms \+ LANDING_GRACE\);/, "it lands soon even if the fade never reports");
  assert.match(landing, /const land = \(\) => \{ t\.setValue\(1\); setLanded\(true\); \};/, "opacity 1 reaches the native driver and React's own style");
  assert.match(landing, /else if \(entrance\.plays\) \{/, "the value stays attached at rest: a detach could overtake its last opacity");
  assert.match(landing, /new Animated\.Value\(entrance\.plays \? 0 : 1\)/, "reduced motion: in place at once");
});
