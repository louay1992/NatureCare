import assert from "node:assert/strict";
import test from "node:test";
import { sendPhase } from "../src/live/sendPhase.ts";

const packet = { p_request: "r1" };

test("a first send in flight is a waiting state, never the «سبق إرساله» recovery", () => {
  assert.equal(sendPhase({ pending: packet, sending: true }), "sending");
});

test("a packet found on opening the app, or left after an unanswered send, is a recovery", () => {
  assert.equal(sendPhase({ pending: packet, sending: false }), "recovering");
});

test("nothing stored and nothing in flight is an ordinary review", () => {
  assert.equal(sendPhase({ pending: null, sending: false }), "idle");
});
