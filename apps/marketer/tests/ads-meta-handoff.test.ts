import assert from "node:assert/strict";
import { test } from "node:test";
import { createMetaHandoff } from "../src/live/ads/metaHandoff.ts";

test("the protected Meta transfer is captured and claimed only by its owner, once", () => {
  const handoff = createMetaHandoff<object>(60000);
  const draft = { title: "مسودة التجربة", step: 1 };
  let captures = 0;
  let cancellations = 0;
  const unbind = handoff.bind("first", () => {
    captures++;
    return captures === 1 ? { value: draft, discard: () => { cancellations++; } } : undefined;
  });
  handoff.suspend("second");
  assert.equal(captures, 0);
  handoff.suspend("first");
  handoff.suspend("first");
  unbind();
  assert.equal(handoff.peek("second"), undefined);
  assert.equal(handoff.take("second", draft), false);
  assert.equal(handoff.take("first", {}), false);
  assert.equal(handoff.peek("first"), draft);
  assert.equal(handoff.take("first", draft), true);
  assert.equal(handoff.take("first", draft), false);
  assert.equal(cancellations, 0);
});

test("an unclaimed protected Meta transfer expires and discards the discovery", async () => {
  const handoff = createMetaHandoff<object>(1);
  const draft = { title: "مسودة", step: 2 };
  let cancellations = 0;
  const discarded = new Promise<void>((complete) => {
    handoff.bind("first", () => ({ value: draft, discard: () => { cancellations++; complete(); } }));
    handoff.suspend("first");
  });
  assert.equal(handoff.peek("first", Date.now() + 1000), undefined);
  await discarded;
  assert.equal(handoff.peek("first"), undefined);
  assert.equal(handoff.take("first", draft), false);
  handoff.clear("first");
  assert.equal(cancellations, 1);
});

test("signing out discards the parked task belonging to that account", () => {
  const handoff = createMetaHandoff<string>(60000);
  let cancelled = false;
  handoff.bind("first", () => ({ value: "draft", discard: () => { cancelled = true; } }));
  handoff.suspend("first");
  handoff.clear("second");
  assert.equal(cancelled, false);
  handoff.clear("first");
  assert.equal(handoff.peek("first"), undefined);
  assert.equal(cancelled, true);
});
