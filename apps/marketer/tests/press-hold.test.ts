import assert from "node:assert/strict";
import { test } from "node:test";
import { createPressTracker } from "../src/live/pressHold.ts";

type Listener = (event: { pointerId?: number }) => void;
function fakeWindow() {
  const listeners = new Map<string, Set<Listener>>();
  return {
    addEventListener: (type: string, listener: Listener) => { if (!listeners.has(type)) listeners.set(type, new Set()); listeners.get(type)!.add(listener); },
    removeEventListener: (type: string, listener: Listener) => { listeners.get(type)?.delete(listener); },
    fire: (type: string, pointerId = 1) => { for (const listener of listeners.get(type) ?? []) listener({ pointerId }); },
    count: () => [...listeners.values()].reduce((n, set) => n + set.size, 0),
  };
}
function laterQueue() {
  const queue: (() => void)[] = [];
  return { schedule: (task: () => void) => { queue.push(task); }, flush: () => { while (queue.length) queue.shift()!(); } };
}

test("a press holds from the pointer going down until its click has been delivered", () => {
  const target = fakeWindow();
  const later = laterQueue();
  const tracker = createPressTracker(target, later.schedule);
  let woken = 0;
  tracker.onRelease(() => { woken++; });
  assert.equal(tracker.held(), false);
  target.fire("pointerdown");
  assert.equal(tracker.held(), true);
  // The pointer is up, but the click it makes comes after: the page must not move until then.
  target.fire("pointerup");
  assert.equal(tracker.held(), true);
  assert.equal(woken, 0);
  later.flush();
  assert.equal(tracker.held(), false);
  assert.equal(woken, 1);
});

test("two fingers: the hold lasts until both are up; a cancelled or lost press ends it too", () => {
  const target = fakeWindow();
  const later = laterQueue();
  const tracker = createPressTracker(target, later.schedule);
  target.fire("pointerdown", 1);
  target.fire("pointerdown", 2);
  target.fire("pointerup", 1);
  later.flush();
  assert.equal(tracker.held(), true, "one finger is still down");
  target.fire("pointercancel", 2);
  later.flush();
  assert.equal(tracker.held(), false);
  // The page lost focus mid-press (another app, a dialog): no pointerup will come, so nothing stays held.
  target.fire("pointerdown", 3);
  target.fire("blur");
  later.flush();
  assert.equal(tracker.held(), false);
});

test("a release wakes each waiting screen once, and a screen that stopped waiting is not woken", () => {
  const target = fakeWindow();
  const later = laterQueue();
  const tracker = createPressTracker(target, later.schedule);
  let a = 0, b = 0;
  tracker.onRelease(() => { a++; });
  const stop = tracker.onRelease(() => { b++; });
  stop();
  target.fire("pointerdown");
  target.fire("pointerup");
  later.flush();
  assert.deepEqual([a, b], [1, 0]);
  // A new press before the scheduled release keeps the hold (a quick double tap).
  target.fire("pointerdown");
  target.fire("pointerup");
  target.fire("pointerdown");
  later.flush();
  assert.equal(tracker.held(), true);
  assert.equal(a, 1);
});

test("without a window (the phone) nothing is ever held", () => {
  const tracker = createPressTracker(undefined, () => {});
  assert.equal(tracker.held(), false);
  assert.equal(typeof tracker.onRelease(() => {}), "function");
});

test("the focus leaving a control as she presses another one is not the page losing it: the hold goes on", () => {
  const page = new EventTarget();
  const tasks: (() => void)[] = [];
  const tracker = createPressTracker(page as unknown as Parameters<typeof createPressTracker>[0], (task) => { tasks.push(task); });
  const run = () => { while (tasks.length) tasks.shift()!(); };
  const send = (type: string, from?: object) => {
    const event = new Event(type);
    if (from) Object.defineProperty(event, "target", { value: from });
    page.dispatchEvent(event);
  };
  send("pointerdown");
  send("blur", { title: "فهرس البطاقات" });
  run();
  assert.equal(tracker.held(), true, "a sheet's title gives the focus to the pressed row");
  send("blur");
  run();
  assert.equal(tracker.held(), false, "the page itself lost the focus: no pointerup will come");
});
