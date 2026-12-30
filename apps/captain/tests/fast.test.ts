import assert from "node:assert/strict";
import test from "node:test";
import { fastLine, leftOf, pressure, timer } from "../src/domain/fast.ts";

const now = Date.parse("2026-12-30T12:00:00Z"), at = (minutes: number) => new Date(now + minutes * 60_000).toISOString();
const job = (over = {}) => ({ id: "o1", number: 1, phase: "moving", approval: "confirmed", reply: null, start: null, due: at(30), arrived: null, fee: 30000, base: 15000, ...over }) as never;

test("the time that is left counts from the server's clock, never below nothing", () => {
  assert.equal(leftOf(at(2), now, 0), 120);
  assert.equal(leftOf(at(2), now, 60_000), 60);
  assert.equal(leftOf(at(-1), now, 0), 0);
  assert.equal(timer(205), "3:25");
});

test("a fast order says until when, and when its time is over", () => {
  assert.match(fastLine(job(), now, 0), /سلّمه قبل/);
  assert.match(fastLine(job({ phase: "accepted", start: at(10) }), now, 0), /انطلق به قبل/);
  assert.match(fastLine(job({ due: at(-1) }), now, 0), /انتهت/);
});

test("the nearer the end, the stronger it presses", () => {
  const marks = { alert: 20, urgent: 8 };
  assert.deepEqual([30, 20, 8].map((minutes) => pressure(marks, minutes * 60)), ["good", "warn", "bad"]);
});
