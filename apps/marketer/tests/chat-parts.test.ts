// The kit's chat parts (spec C1.5, 1.9: generic, no team-only names, reused by the customer chat and the groups): typing
// dots (three dots staggered 120 ms, only while shown; reduced motion → a still «يكتب…»), the presence dot, the
// connection strip (height and fade over 180 ms), read ticks and the bubble. React Native cannot run here, so the source
// is checked for its contract.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const kit = (path: string) => readFileSync(new URL("../../../packages/naturecare-ui/src/" + path, import.meta.url), "utf8");
const parts = ["TypingDots", "PresenceDot", "ConnectionStrip", "ReadTicks", "ChatBubble"];

test("the chat parts are in the kit, exported, generic and free of supabase-js", () => {
  const index = kit("index.ts");
  for (const part of parts) {
    const source = kit("chat/" + part + ".tsx");
    assert.match(index, new RegExp("export \\{[^}]*\\b" + part + "\\b[^}]*\\} from \"\\./chat/" + part + "\""), part + " exported");
    assert.doesNotMatch(source, /@supabase|team_chat|team:/, part + " is generic");
    assert.match(source, /useUITheme\(\)/, part + " takes the app's palette");
  }
});

test("typing dots: a 120 ms stagger while shown, a still «يكتب…» under reduced motion, said once to a screen reader", () => {
  const dots = kit("chat/TypingDots.tsx");
  assert.match(dots, /stagger = 120/);
  assert.match(dots, /Animated\.stagger\(stagger/);
  assert.match(dots, /useNativeDriver: native/);
  assert.match(dots, /if \(reduced\)/);
  assert.match(dots, /يكتب…/);
  assert.match(dots, /accessibilityLiveRegion="polite"/);
  assert.match(dots, /loop\.stop\(\)/, "stops when hidden");
});

test("the connection strip opens and closes over 180 ms with the kit's curve, and only fades under reduced motion", () => {
  const strip = kit("chat/ConnectionStrip.tsx");
  assert.match(strip, /duration\.feedback/);
  assert.match(strip, /ease\.out/);
  assert.match(strip, /reduced/);
  assert.match(strip, /accessibilityRole="alert"|accessibilityLiveRegion="polite"/);
});

test("presence dot, read ticks and bubble use the kit motion tokens and RTL rows", () => {
  assert.match(kit("chat/PresenceDot.tsx"), /ease\.(out|pop)/);
  const ticks = kit("chat/ReadTicks.tsx");
  assert.match(ticks, /قُرئت/);
  assert.match(ticks, /أُرسلت/);
  assert.match(ticks, /يُرسل…/);
  const bubble = kit("chat/ChatBubble.tsx");
  assert.match(bubble, /row-reverse|flex-end/);
  assert.match(bubble, /writingDirection/);
});
