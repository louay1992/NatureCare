// A window gives its foot to the keyboard. React Native's own KeyboardAvoidingView reckons how much from the height it last had itself: told twice
// before its new height reached it, as a slow Android does, it took the keyboard off twice. For a moment the list of the window had no height at
// all, Android takes the focus from what has none, and the second figure of 35 was lost.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { phone, sources, root } from "../../../packages/naturecare-ui/testing/screenRig.ts";

type Props = { style?: unknown; children?: unknown; onLayout?: (event: unknown) => void; testID?: string };
const open = (platform: "android" | "ios" = "android") => {
  const p = phone({ platform }), { AboveKeyboard } = p.use<{ AboveKeyboard: (props: Props) => unknown }>("apps/captain/src/ui/AboveKeyboard");
  p.show(p.React.createElement(AboveKeyboard as never, { testID: "window", style: { flex: 1 } } as never));
  return p;
};

test("told twice before its height is, it ends where the keyboard begins all the same", () => {
  const p = open();
  p.layout(760);
  assert.equal(p.style("window").maxHeight, undefined);
  p.keyboard(480);
  assert.equal(p.style("window").maxHeight, 480);
  p.keyboard(480);
  assert.equal(p.style("window").maxHeight, 480, "the keyboard is taken off once");
  p.layout(480);
  p.keyboard(470);
  assert.equal(p.style("window").maxHeight, 470, "a taller keyboard takes its own height, not both");
  p.keyboard(null);
  assert.equal(p.style("window").maxHeight, undefined);
});

test("no window of his takes its height from React Native's own", () => {
  const taken = sources("apps/captain/src").filter((file) => /behavior=\{?[^>]*"height"/.test(readFileSync(`${root}/${file}`, "utf8")));
  assert.deepEqual(taken, []);
});
