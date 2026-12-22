// An entrance that starts and is then lost, as on the phone that kept a message invisible: a scene is played whole, with no
// native frame at all, and with every frame after the first 120 ms lost, and must read the same at the end. For the tests
// of the three apps: each gives its own scenes.
import assert from "node:assert/strict";
import { mock, test, type TestContext } from "node:test";
import { phone, type Shown } from "./screenRig.ts";

export type Phone = ReturnType<typeof phone>;
export type Kit = Record<string, never>;
export type Make = Phone["React"]["createElement"];
/** `starts`: puts the piece on screen up to the moment its entrance begins; `reads`: what must be readable once it is over;
 *  `beside`: what else is on that screen and stays readable whatever happens (the pressed card behind a menu, a few
 *  hundredths larger). */
export type Scene = { name: string; beside?: string[]; starts: (p: Phone, h: Make, kit: Kit) => void; reads: string[] };
export const nothing = () => {};
export const el = (kit: Kit, name: string) => kit[name] as never;
export const text = (p: Phone, words: string) => p.React.createElement(p.native.Text as never, { key: words } as never, words);
export const wait = (p: Phone, ms: number) => p.pass(ms, (step) => mock.timers.tick(step));
export const clock = (t: TestContext) => { mock.timers.enable({ apis: ["setTimeout", "Date"] }); t.after(() => mock.timers.reset()); };
/** How well `text` is seen: the faintest of its places (a crossfade may hold the old and the new words together). */
export const seenAt = (all: Shown[], text: string) => { const hits = all.filter((one) => one.text.includes(text)); return hits.length ? Math.max(...hits.map((one) => one.opacity)) : null; };

const screen = (p: Phone) => p.seen().map((one) => ({ ...one, opacity: Math.round(one.opacity * 1000) / 1000 }));

type Stands = Record<string, unknown>;
/** `stands`: what stands in for a module of the apps, by its path from the root. */
export function endsReadable(scenes: Scene[], stands: Stands = {}) {
  for (const { name, starts, reads, beside = [] } of scenes) {
    test(`${name}: its animation is lost, and it ends as if it had played whole`, (t) => {
      clock(t);
      // `drawn`: how long the native side draws before the rest is lost.
      const run = (drawn: number) => {
        const p = phone({ stands });
        starts(p, p.React.createElement, p.kit() as Kit);
        const first = screen(p);
        p.pass(drawn, (ms) => mock.timers.tick(ms));
        p.pass(2400 - drawn, (ms) => mock.timers.tick(ms), true);
        const last = screen(p).filter((one) => !beside.includes(one.text));
        p.leave();
        return { first, last };
      };
      const whole = run(2400);
      assert.notDeepEqual(whole.first, whole.last, "the scene really begins with an entrance");
      assert.deepEqual(reads.map((words) => [words, seenAt(whole.last, words)]), reads.map((words) => [words, 1]));
      assert.deepEqual(run(0).last, whole.last, "no frame drawn");
      assert.deepEqual(run(120).last, whole.last, "the frames after the first 120 ms lost");
    });
  }
}

export type Leaving = { name: string; reads: string; starts: Scene["starts"]; leave: (p: Phone) => void };
/** Sent away while it is still arriving: it goes, and its own landing never brings it back. */
export function staysAway(leaving: Leaving[], stands: Stands = {}) {
  for (const { name, reads, starts, leave } of leaving) {
    test(`${name} while it is still arriving goes, and does not come back`, (t) => {
      clock(t);
      const p = phone({ stands });
      t.after(() => p.leave());
      starts(p, p.React.createElement, p.kit() as Kit);
      wait(p, 40);
      // What it looks like: how visible it is, and how far from its place.
      const look = () => { const one = p.seen().find((shown) => shown.text.includes(reads)); return one && { opacity: one.opacity, away: Math.abs(Number(/"translateY":(-?[\d.]+)/.exec(one.place)?.[1] ?? 0)) }; };
      const before = look();
      assert.ok(before, "on screen");
      leave(p);
      let last = before;
      for (let ms = 0; ms <= 1600; ms += 40) {
        // The moment itself first: a jump back to whole is over in the next frame or two.
        if (ms) wait(p, 40);
        const at = look();
        if (!at) return;
        assert.ok(at.opacity <= last.opacity + 0.001 && at.away >= last.away - 0.001, `${ms} ms after: ${JSON.stringify(last)} then ${JSON.stringify(at)}`);
        last = at;
      }
      assert.fail("it is still there");
    });
  }
}
