import assert from "node:assert/strict";
import test from "node:test";
import { noticeArrival } from "../src/live/storefront/noticeArrival.ts";

test("the bell rings once for a new unread event, without ringing on hydration, refresh or read changes", () => {
  const initial = [{ id: "read", read_at: "2026-11-30" }, { id: "unread", read_at: null }];
  let state = noticeArrival(undefined, initial);
  assert.equal(state.fresh, false);
  state = noticeArrival(state.seen, initial.map((notice) => ({ ...notice })));
  assert.equal(state.fresh, false);
  state = noticeArrival(state.seen, initial.map((notice) => ({ ...notice, read_at: null })));
  assert.equal(state.fresh, false, "marking a known event unread does not replay its arrival");
  state = noticeArrival(state.seen, [...initial, { id: "new", read_at: null }]);
  assert.equal(state.fresh, true);
  state = noticeArrival(state.seen, [...initial, { id: "new", read_at: null }]);
  assert.equal(state.fresh, false);
  state = noticeArrival(state.seen, []);
  state = noticeArrival(state.seen, initial);
  assert.equal(state.fresh, false, "a temporary empty result retains the observed identities");
});
