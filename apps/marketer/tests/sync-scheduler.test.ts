// The sync scheduler (packages/naturecare-ui/src/syncScheduler.ts) that replaced the 30 s staggered poll of the marketer
// workspace (performance plan, PR 2): 60 s with ±20% jitter drawn on every cycle, exponential backoff on failure that
// resets on success, paused while the app is hidden, one tick in flight at a time, and the `online` event syncs after a
// random 0–5 s. The pure step function is tested directly; the runtime wrapper is driven by a fake clock.
import assert from "node:assert/strict";
import test from "node:test";
import { createSyncScheduler, initialSchedule, scheduleStep, syncDelay, type ScheduleOptions } from "../../../packages/naturecare-ui/src/syncScheduler.ts";

const workspace: ScheduleOptions = { base: 60_000, max: 600_000, jitter: 0.2, onlineDelay: 5_000 };

/** A fake clock: timers fire in order when the time is advanced; the random source is scripted. */
function clock(randoms: number[] = []) {
  let now = 0, id = 0;
  const timers = new Map<number, { at: number; run: () => void }>();
  let draws = 0;
  return {
    get now() { return now; },
    timers: {
      setTimeout: (run: () => void, ms: number) => { const key = ++id; timers.set(key, { at: now + ms, run }); return key; },
      clearTimeout: (key: unknown) => { timers.delete(key as number); },
    },
    random: () => { const value = randoms.length ? randoms[draws % randoms.length] : 0.5; draws++; return value; },
    pending: () => [...timers.values()].map((t) => t.at - now).sort((a, b) => a - b),
    async advance(ms: number) {
      const end = now + ms;
      for (;;) {
        const due = [...timers.entries()].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
        if (!due) break;
        timers.delete(due[0]);
        now = due[1].at;
        due[1].run();
        // Let a task's promise settle before the next timer, as the event loop would.
        for (let i = 0; i < 5; i++) await Promise.resolve();
      }
      now = end;
      for (let i = 0; i < 5; i++) await Promise.resolve();
    },
  };
}

test("every cycle draws its own jitter inside ±20% of the base", () => {
  const delays = new Set<number>();
  for (let i = 0; i <= 1000; i++) {
    const delay = syncDelay(0, workspace, () => i / 1000);
    assert.ok(delay >= 48_000 && delay <= 72_000, `delay ${delay} outside 48–72 s`);
    delays.add(delay);
  }
  assert.equal(Math.min(...delays), 48_000);
  assert.equal(Math.max(...delays), 72_000);
  assert.ok(delays.size > 900, "the jitter is drawn per cycle, not fixed once");
  // The runtime draws again before every cycle: two consecutive cycles with different draws differ.
  const c = clock([0, 1]);
  const runs: number[] = [];
  const scheduler = createSyncScheduler({ ...workspace, run: () => { runs.push(c.now); }, timers: c.timers, random: c.random });
  scheduler.start();
  return c.advance(200_000).then(() => {
    assert.deepEqual(runs.slice(0, 2), [48_000, 48_000 + 72_000]);
    scheduler.stop();
  });
});

test("failures back off 60, 120, 240, 480 then 600 s, and a success resets the cycle", async () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 9].map((f) => syncDelay(f, workspace, () => 0.5)), [60_000, 120_000, 240_000, 480_000, 600_000, 600_000, 600_000]);
  // The jitter stays around the capped delay.
  assert.equal(syncDelay(7, workspace, () => 0), 480_000);
  assert.equal(syncDelay(7, workspace, () => 1), 720_000);
  const c = clock([0.5]);
  const runs: number[] = [];
  let fail = true;
  const scheduler = createSyncScheduler({ ...workspace, timers: c.timers, random: c.random,
    run: () => { runs.push(c.now); return fail ? Promise.reject(Error("offline")) : Promise.resolve(); } });
  scheduler.start();
  await c.advance(60_000 + 120_000 + 240_000 + 480_000 + 600_000);
  assert.deepEqual(runs.map((at, i) => at - (runs[i - 1] ?? 0)), [60_000, 120_000, 240_000, 480_000, 600_000]);
  assert.equal(scheduler.state().failures, 5);
  fail = false;
  await c.advance(600_000);
  assert.equal(scheduler.state().failures, 0, "a success resets the backoff");
  assert.deepEqual(c.pending(), [60_000], "the next cycle is back at the base interval");
  // A task that answers false counts as a failure without throwing.
  const d = clock([0.5]);
  const answered = createSyncScheduler({ ...workspace, timers: d.timers, random: d.random, run: () => false });
  answered.start();
  await d.advance(60_000);
  assert.equal(answered.state().failures, 1);
  assert.deepEqual(d.pending(), [120_000]);
  scheduler.stop(); answered.stop();
});

test("nothing runs while the app is hidden; showing it arms a fresh cycle instead of firing at once", async () => {
  const c = clock([0.5]);
  const runs: number[] = [];
  const scheduler = createSyncScheduler({ ...workspace, timers: c.timers, random: c.random, run: () => { runs.push(c.now); } });
  scheduler.start();
  await c.advance(30_000);
  scheduler.hide();
  assert.deepEqual(c.pending(), [], "hidden: no timer is left");
  await c.advance(10 * 60_000);
  assert.deepEqual(runs, []);
  scheduler.online();
  await c.advance(10_000);
  assert.deepEqual(runs, [], "an online event while hidden does nothing");
  scheduler.show();
  assert.deepEqual(c.pending(), [60_000]);
  await c.advance(60_000);
  assert.equal(runs.length, 1);
  // Started while hidden: armed only once shown.
  const d = clock([0.5]);
  const hiddenRuns: number[] = [];
  const later = createSyncScheduler({ ...workspace, hidden: true, timers: d.timers, random: d.random, run: () => { hiddenRuns.push(d.now); } });
  later.start();
  await d.advance(5 * 60_000);
  assert.deepEqual(hiddenRuns, []);
  later.show();
  await d.advance(60_000);
  assert.deepEqual(hiddenRuns, [5 * 60_000 + 60_000]);
  scheduler.stop(); later.stop();
});

test("a single tick is in flight at a time", async () => {
  const c = clock([0]);
  let release: () => void = () => {};
  let started = 0;
  const scheduler = createSyncScheduler({ ...workspace, timers: c.timers, random: c.random,
    run: () => { started++; return new Promise<void>((done) => { release = done; }); } });
  scheduler.start();
  await c.advance(48_000);
  assert.equal(started, 1);
  assert.deepEqual(c.pending(), [], "no next cycle is armed while the tick is in flight");
  scheduler.now();
  await c.advance(30 * 60_000);
  assert.equal(started, 1, "a manual sync does not start a second flight");
  release();
  await c.advance(0);
  assert.deepEqual(c.pending(), [48_000], "the next cycle is armed when the flight lands");
  // Hidden during the flight: nothing is armed when it lands; the cycle resumes when shown.
  await c.advance(48_000);
  assert.equal(started, 2);
  scheduler.hide();
  release();
  await c.advance(0);
  assert.deepEqual(c.pending(), []);
  scheduler.show();
  assert.deepEqual(c.pending(), [48_000]);
  scheduler.stop();
});

test("the online event syncs once, within 0–5 s", async () => {
  for (const draw of [0, 0.37, 0.999]) {
    const c = clock([draw]);
    const runs: number[] = [];
    const scheduler = createSyncScheduler({ ...workspace, timers: c.timers, random: c.random, run: () => { runs.push(c.now); } });
    scheduler.start();
    await c.advance(1_000);
    scheduler.online();
    scheduler.online();
    await c.advance(5_000);
    assert.equal(runs.length, 1, "two online events in a row still sync once");
    assert.ok(runs[0] - 1_000 >= 0 && runs[0] - 1_000 <= 5_000);
    assert.equal(runs[0] - 1_000, Math.floor(draw * 5_000));
    scheduler.stop();
  }
});

// Review of the event sync (19 December 2026): the connection coming back during a flight (a cycle still trying the
// lost network) was dropped, and the failing flight then armed the backed-off cycle: up to 30 minutes ±20% with the
// connection already back. An `online` during a flight is now kept and syncs 0–5 s after the flight lands, and a sync
// woken by the connection that fails is tried once more, shortly, before the cycle backs off. No periodic retries.
const events: ScheduleOptions = { base: 15 * 60_000, max: 30 * 60_000, jitter: 0.2, onlineDelay: 5_000 };

test("the connection coming back during a flight is kept: it syncs 0–5 s after the flight lands, not a cycle later", async () => {
  const random = () => 0.5;
  let s = initialSchedule(false);
  const step = (event: Parameters<typeof scheduleStep>[1]) => { const next = scheduleStep(s, event, events, random); s = next.state; return next.action; };
  step({ type: "start" });
  assert.deepEqual(step({ type: "timer" }), { run: true });
  assert.deepEqual(step({ type: "online" }), {}, "no second flight");
  assert.deepEqual(step({ type: "online" }), {}, "a second event changes nothing");
  assert.deepEqual(step({ type: "done", ok: false }), { arm: 2_500 }, "the kept event syncs soon (it was 30 minutes)");
  assert.deepEqual(step({ type: "timer" }), { run: true });
  assert.deepEqual(step({ type: "done", ok: true }), { arm: 15 * 60_000 }, "then the cycle");
  // A flight that succeeds with an event kept still reads again soon: the event came after the flight left.
  s = initialSchedule(false);
  step({ type: "start" }); step({ type: "timer" }); step({ type: "online" });
  assert.deepEqual(step({ type: "done", ok: true }), { arm: 2_500 });
  // Hidden meanwhile: nothing is kept (the return to the app has its own sync).
  s = initialSchedule(false);
  step({ type: "start" }); step({ type: "timer" }); step({ type: "online" }); step({ type: "hide" });
  assert.deepEqual(step({ type: "done", ok: false }), {});
  assert.deepEqual(step({ type: "show" }), { arm: 30 * 60_000 }, "shown: the backed-off cycle, the kept event is gone");
  // The runtime: the flight that was trying the lost network lands, and the sync follows within 0–5 s.
  const c = clock([0]);
  let release: (ok: boolean) => void = () => {};
  const runs: number[] = [];
  const scheduler = createSyncScheduler({ ...events, timers: c.timers, random: c.random,
    run: () => { runs.push(c.now); return runs.length === 1 ? new Promise<boolean>((done) => { release = done; }) : true; } });
  scheduler.start();
  await c.advance(12 * 60_000);
  assert.equal(runs.length, 1);
  scheduler.online();
  await c.advance(20_000);
  release(false);
  await c.advance(0);
  await c.advance(5_000);
  assert.deepEqual(runs, [12 * 60_000, 12 * 60_000 + 20_000]);
  scheduler.stop();
});

test("a sync woken by the connection that fails is tried once more after about 15 s, then the cycle backs off", async () => {
  const random = () => 0.5;
  let s = initialSchedule(false);
  const step = (event: Parameters<typeof scheduleStep>[1]) => { const next = scheduleStep(s, event, events, random); s = next.state; return next.action; };
  step({ type: "start" });
  assert.deepEqual(step({ type: "online" }), { arm: 2_500 });
  step({ type: "timer" });
  assert.deepEqual(step({ type: "done", ok: false }), { arm: 15_000 }, "one short retry");
  step({ type: "timer" });
  assert.deepEqual(step({ type: "done", ok: false }), { arm: 30 * 60_000 }, "no second retry: the backed-off cycle");
  // A retry that succeeds returns to the cycle.
  s = initialSchedule(false);
  step({ type: "start" }); step({ type: "online" }); step({ type: "timer" }); step({ type: "done", ok: false }); step({ type: "timer" });
  assert.deepEqual(step({ type: "done", ok: true }), { arm: 15 * 60_000 });
  // The short retry is drawn with the jitter too, and can be set.
  assert.equal(scheduleStep({ ...initialSchedule(false), phase: "running", burst: "online" }, { type: "done", ok: false }, { ...events, onlineRetry: 20_000 }, () => 0).action.arm, 16_000);
  // A cycle (not the connection) that fails backs off at once, as before.
  s = initialSchedule(false);
  step({ type: "start" }); step({ type: "timer" });
  assert.deepEqual(step({ type: "done", ok: false }), { arm: 30 * 60_000 });
  // The runtime: lost network still down at the first try, back 10 s later.
  const c = clock([0.5]);
  const runs: number[] = [];
  const scheduler = createSyncScheduler({ ...events, timers: c.timers, random: c.random, run: () => { runs.push(c.now); return runs.length > 1; } });
  scheduler.start();
  await c.advance(60_000);
  scheduler.online();
  await c.advance(60_000);
  assert.deepEqual(runs, [62_500, 77_500]);
  assert.deepEqual(c.pending(), [15 * 60_000 - (120_000 - 77_500)]);
  scheduler.stop();
});

test("stop ends the cycle for good, even with a flight in the air", async () => {
  const c = clock([0.5]);
  let release: () => void = () => {};
  let started = 0;
  const scheduler = createSyncScheduler({ ...workspace, timers: c.timers, random: c.random,
    run: () => { started++; return new Promise<void>((done) => { release = done; }); } });
  scheduler.start();
  await c.advance(60_000);
  scheduler.stop();
  release();
  await c.advance(60 * 60_000);
  assert.equal(started, 1);
  assert.deepEqual(c.pending(), []);
  scheduler.show(); scheduler.online(); scheduler.now(); scheduler.start();
  await c.advance(60 * 60_000);
  assert.equal(started, 1, "a stopped scheduler never starts again");
});

test("the pure step machine: each event's next state and action", () => {
  const random = () => 0.5;
  let s = initialSchedule(false);
  let step = scheduleStep(s, { type: "start" }, workspace, random);
  assert.deepEqual(step.action, { arm: 60_000 });
  assert.equal(step.state.phase, "armed");
  s = step.state;
  step = scheduleStep(s, { type: "timer" }, workspace, random);
  assert.deepEqual(step.action, { run: true });
  assert.equal(step.state.phase, "running");
  s = step.state;
  assert.deepEqual(scheduleStep(s, { type: "timer" }, workspace, random).action, {}, "a timer during a flight does nothing");
  step = scheduleStep(s, { type: "done", ok: false }, workspace, random);
  assert.deepEqual(step.action, { arm: 120_000 });
  assert.equal(step.state.failures, 1);
  step = scheduleStep(step.state, { type: "hide" }, workspace, random);
  assert.deepEqual(step.action, { disarm: true });
  assert.equal(step.state.phase, "idle");
  step = scheduleStep(step.state, { type: "show" }, workspace, random);
  assert.deepEqual(step.action, { arm: 120_000 }, "showing again keeps the backoff");
  step = scheduleStep(step.state, { type: "online" }, workspace, random);
  assert.deepEqual(step.action, { arm: 2_500 });
  step = scheduleStep(step.state, { type: "stop" }, workspace, random);
  assert.deepEqual(step.action, { disarm: true });
  assert.equal(step.state.phase, "stopped");
  assert.deepEqual(scheduleStep(step.state, { type: "start" }, workspace, random).action, {});
});
