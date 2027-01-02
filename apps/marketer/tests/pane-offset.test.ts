import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createPaneOffset } from "../src/live/web/paneOffset.ts";

// A tab's pane hides with display:none on the web, and the browser forgets a hidden scroller's offset: Back from an order
// or a product came back to 253 px instead of 1400 (QA on WebKit, 8 December 2026). The pane keeps the last offset and
// puts it back once it is laid out again.

const frames = () => {
  const queue: (() => void)[] = [];
  return { schedule: (run: () => void) => { queue.push(run); }, flush: () => { while (queue.length) queue.shift()!(); } };
};

test("hidden and shown again, the list returns to where she left it, without animating", () => {
  const clock = frames();
  const pane = createPaneOffset(clock.schedule);
  const to: number[] = [];
  pane.laidOut(700, (y) => to.push(y));
  pane.scrolled(600); pane.scrolled(1400);
  pane.laidOut(0, (y) => to.push(y)); // display:none
  pane.scrolled(0); // what a hidden scroller may report
  pane.laidOut(700, (y) => to.push(y));
  pane.scrolled(253); // the browser's own guess before the frame
  clock.flush();
  assert.deepEqual(to, [1400]);
  assert.equal(pane.offset, 1400);
});

test("nothing to put back: the top of the list, the first layout, a resize while shown", () => {
  const clock = frames();
  const pane = createPaneOffset(clock.schedule);
  const to: number[] = [];
  pane.laidOut(700, (y) => to.push(y));
  pane.laidOut(640, (y) => to.push(y)); // the keyboard, a rotation
  pane.laidOut(0, (y) => to.push(y));
  pane.laidOut(700, (y) => to.push(y)); // shown again at the top
  clock.flush();
  assert.deepEqual(to, []);
});

test("Orders and the catalogue keep their offset on the web only", () => {
  for (const file of ["../src/live/screens/Orders.tsx", "../src/live/screens/Catalog.tsx"]) {
    const source = readFileSync(new URL(file, import.meta.url), "utf8");
    assert.match(source, /createPaneOffset/, file);
    assert.match(source, /Platform\.OS === "web"/, file);
  }
});

test("WebKit coalesces the zero height: the browser's first 432 never replaces 800", () => {
  const clock = frames();
  const pane = createPaneOffset(clock.schedule);
  const to: number[] = [];
  const put = (y: number) => to.push(y);
  pane.laidOut(648, put);
  pane.scrolled(800);
  pane.visibility(false, put);
  pane.scrolled(0);
  pane.visibility(true, put);
  pane.scrolled(432);
  clock.flush();
  assert.deepEqual(to, []);
  pane.laidOut(558, put);
  pane.laidOut(648, put);
  pane.scrolled(432);
  clock.flush();
  assert.deepEqual(to, [800]);
  pane.scrolled(884);
  pane.laidOut(640, put);
  clock.flush();
  assert.equal(pane.offset, 884);
  assert.deepEqual(to, [800]);
});

test("the first positive layout can precede the visible commit, or be read from a parked list", () => {
  const clock = frames();
  const pane = createPaneOffset(clock.schedule);
  const to: number[] = [];
  const put = (y: number) => to.push(y);
  pane.scrolled(600);
  pane.visibility(false, put);
  pane.laidOut(0, put);
  pane.laidOut(620, put);
  pane.scrolled(350);
  clock.flush();
  assert.deepEqual(to, []);
  pane.visibility(true, put);
  pane.visibility(true, put);
  clock.flush();
  assert.deepEqual(to, [600]);
  pane.scrolled(920);
  pane.visibility(false, put);
  pane.visibility(true, put, () => 620);
  clock.flush();
  assert.deepEqual(to, [600, 920]);
});

test("an old frame cannot restore into a hidden list or a second visit, and zero stays put", () => {
  const clock = frames();
  const pane = createPaneOffset(clock.schedule);
  const to: number[] = [];
  const put = (y: number) => to.push(y);
  pane.visibility(false, put);
  pane.visibility(true, put, () => 620);
  clock.flush();
  assert.deepEqual(to, []);
  pane.scrolled(800);
  pane.visibility(false, put);
  pane.visibility(true, () => assert.fail("obsolete frame"), () => 620);
  pane.visibility(false, put);
  pane.scrolled(97);
  pane.visibility(true, put, () => 0);
  clock.flush();
  assert.deepEqual(to, []);
  pane.laidOut(648, put);
  clock.flush();
  assert.deepEqual(to, [800]);
  pane.scrolled(0);
  pane.visibility(false, put);
  pane.visibility(true, put, () => 640);
  clock.flush();
  assert.deepEqual(to, [800]);
  assert.equal(pane.offset, 0);
});

test("quick add leaves the catalogue laid out: accept a delayed scroll and never jump on dismissal", () => {
  const clock = frames();
  const pane = createPaneOffset(clock.schedule);
  const to: number[] = [];
  const put = (y: number) => to.push(y);
  pane.laidOut(640, put);
  pane.scrolled(282);
  pane.visibility(false, put, () => 640);
  pane.scrolled(423);
  pane.visibility(true, put, () => 640);
  clock.flush();
  assert.deepEqual(to, []);
  assert.equal(pane.offset, 423);
  // A later order/detail really hides the pane. Restore the final event.
  pane.visibility(false, put, () => 0);
  pane.scrolled(0);
  pane.visibility(true, put, () => 640);
  clock.flush();
  assert.deepEqual(to, [423]);
});
