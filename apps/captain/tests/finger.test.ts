import assert from "node:assert/strict";
import { test } from "node:test";

// The page's own hearing of a finger, on a page made of nothing but what it asks for.
type Hear = (event: Record<string, unknown>) => void;
const heard: Record<string, Hear[]> = {}, sent: string[] = [];
class Part { isConnected = true; closest() { return null; } dispatchEvent(event: { type: string }) { sent.push(event.type); return true; } }
Object.assign(globalThis, {
  Element: Part, MouseEvent: class { type: string; constructor(type: string) { this.type = type; } },
  getComputedStyle: () => ({ userSelect: "none" }),
  document: { createElement: () => ({}), head: { appendChild() {} }, documentElement: { dataset: {} } },
  window: { addEventListener: (kind: string, hear: Hear) => { (heard[kind] ??= []).push(hear); } },
});
await import("../src/services/finger.web.ts");

const part = new Part(), wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
const tell = (kind: string, event: Record<string, unknown> = {}) => (heard[kind] ?? []).forEach((hear) => hear({ target: part, ...event }));
const down = (timeStamp: number) => tell("touchstart", { timeStamp, touches: [{ clientX: 5, clientY: 5 }] });
const up = async (timeStamp: number, late?: () => void) => { sent.length = 0; tell("touchend", { timeStamp, defaultPrevented: false }); late?.(); await wait(130); return sent.length; };

test("a long press is a press, once", async () => {
  down(0); assert.equal(await up(900), 1);
  down(0); assert.equal(await up(200), 0, "a tap has the browser's own click");
  down(0); assert.equal(await up(900, () => tell("click", { isTrusted: true, pointerType: "touch", detail: 1 })), 0, "the browser's click takes its place");
  down(0); assert.equal(await up(900), 1);
  let stopped = 0;
  tell("click", { isTrusted: true, pointerType: "touch", detail: 1, preventDefault() {}, stopImmediatePropagation() { stopped++; } });
  assert.equal(stopped, 1, "the browser's click that comes after it is let go");
});

test("a finger that stops a gliding page, or moves it, presses nothing", async () => {
  tell("scroll"); down(0); assert.equal(await up(900), 0, "the page was gliding when the finger came down");
  await wait(150);
  down(0); tell("scroll"); assert.equal(await up(900), 0, "the page moved under the finger");
  await wait(150);
  down(0); assert.equal(await up(900, () => tell("scroll")), 0, "the page moved before the press was made");
  await wait(150);
  down(0); assert.equal(await up(900), 1, "a page that rests is pressed again");
});
