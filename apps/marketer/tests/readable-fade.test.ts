// A message about a result must be readable even when its motion is lost (supervisor journey on Android 15, 22 December
// 2026: the room of «انتقلت … إلى فريقها الجديد» was laid out and the message stayed invisible).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mock, test } from "node:test";
import { landFade } from "../src/design/readableFade.ts";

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

test("the kit's Banner owns its entrance: no layout animation can leave it hidden", () => {
  const kit = readFileSync(new URL("../src/design/kit.tsx", import.meta.url), "utf8");
  const banner = kit.slice(kit.indexOf("export function Banner"), kit.indexOf("export function Empty"));
  assert.doesNotMatch(banner, /entering[=:]/, "its opacity 0 would belong to Reanimated's native bookkeeping, which can lose the last frame");
  assert.match(banner, /landFade\([\s\S]*duration\.feedback \* 2\)/, "it lands soon even if the fade never reports");
  assert.match(banner, /const land = \(\) => \{ fade\.setValue\(1\); setSettled\(true\); \};/, "opacity 1 reaches the native driver and React's own style");
  assert.match(banner, /animate && \{ opacity: fade \}/, "the value stays attached at rest: a detach could overtake its last opacity");
  assert.match(banner, /new Native\.Value\(reduced \? 1 : 0\)/, "reduced motion: in place at once");
  assert.match(banner, /exiting=\{FadeOut\.duration\(120\)/, "it leaves as before");
});
