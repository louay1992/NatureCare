import { test } from "node:test";
import assert from "node:assert/strict";
import { uploadCardEvents } from "../src/live/cardEvents.ts";

const queue = Array.from({ length: 100 }, (_, i) => ({ id: String(i), card: "banner", kind: "open" as const }));
test("one request for all 100 queued events and a bounded acknowledgement", async () => {
  let legacy = 0;
  assert.equal(await uploadCardEvents("me", queue, async name => {
    if (name === "marketer_card_events_batch") return { data: null, error: { code: "PGRST202" } };
    assert.equal(name, "marketer_card_event");
    legacy++;
    return { data: null, error: null };
  }), 100);
  assert.equal(legacy, 100);
  let calls = 0;
  const sent = await uploadCardEvents("me", queue, async (name, args) => {
    calls++;
    assert.equal(name, "marketer_card_events_batch");
    assert.deepEqual(args, { p_owner: "me", p_events: queue });
    return { data: 100, error: null };
  });
  assert.equal(sent, 100);
  assert.equal(calls, 1);
  for (const [data, expected] of [[0, 0], [4, 4], [101, 0], [-1, 0], [1.5, 0], [null, 0]] as const) {
    assert.equal(await uploadCardEvents("me", queue, async () => ({ data, error: null })), expected);
  }
  assert.equal(await uploadCardEvents("me", [], async () => assert.fail()), 0);
});

test("only an absent RPC uses the legacy endpoint, preserving IDs and stopping at the first unsent event", async () => {
  const seen: string[] = [];
  const sent = await uploadCardEvents("me", queue, async (name, args) => {
    if (name === "marketer_card_events_batch") return { data: null, error: { code: "PGRST202" } };
    seen.push(String(args.p_id));
    return { data: null, error: seen.length === 4 ? { code: "offline" } : null };
  });
  assert.deepEqual(seen, ["0", "1", "2", "3"]);
  assert.equal(sent, 3);
  assert.equal(await uploadCardEvents("me", queue, async name => {
    assert.equal(name, "marketer_card_events_batch");
    return { data: null, error: { code: "42501" } };
  }), 0);
});
