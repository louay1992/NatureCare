import assert from "node:assert/strict";
import { test } from "node:test";
import { guardScrollDismiss } from "../../../packages/naturecare-ui/src/keyboard.ts";

// react-native-web's ScrollView with keyboardDismissMode="on-drag" blurs the focused field on every scroll event, the
// app's own scroll that brings the field into view included. Only a scroll the finger (or a held mouse button) drives
// may put the keyboard away; explicit dismissals still blur.
test("a scroll nobody is dragging keeps the field focused; a dragged scroll and explicit dismissals blur it", () => {
  const blurred: string[] = [];
  const state = { blurTextInput: (node: string) => { blurred.push(node); } };
  const listeners: Record<string, () => void> = {};
  const doc = { addEventListener: (type: string, listener: () => void) => { listeners[type] = listener; } };
  const win = { event: undefined as { type: string } | undefined };
  let clock = 0;
  guardScrollDismiss(state, doc, win, () => clock);

  win.event = { type: "scroll" };
  state.blurTextInput("revealed");
  assert.deepEqual(blurred, [], "the reveal's own scroll does not blur the field");

  listeners.touchstart();
  state.blurTextInput("dragged");
  listeners.touchend();
  state.blurTextInput("momentum");
  listeners.mousedown();
  state.blurTextInput("scrollbar");
  listeners.mouseup();

  win.event = { type: "click" };
  state.blurTextInput("dismissed");
  win.event = undefined;
  state.blurTextInput("called");
  // The ScrollView also reports a scroll after it ends, from a timer, outside the scroll event: still nobody's drag.
  clock = 1000;
  listeners.scroll();
  clock = 1100;
  state.blurTextInput("scroll end");
  clock = 1400;
  state.blurTextInput("later");
  assert.deepEqual(blurred, ["dragged", "scrollbar", "dismissed", "called", "later"]);
});
