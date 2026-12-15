import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { shareLine } from "../src/live/supervisor/shareLine.ts";

// NC355-14 / NC355-116: a row's «حصتي» follows the server's explicit share state. ChatGPT's cases: open → cancelled →
// restored, then delivered → fully returned; a delivered order whose share went to the deputy in full; a shipping order
// the carrier delivered but the company has not been paid for.
const row = (share_state: string, my_share: number, credited: number, deputy_credited = 0) =>
  shareLine({ status: "delivered", my_share, credited, deputy_credited, share_state });

test("open shows the estimate as expected, delivered what was credited, cancelled or fully returned nothing owed", () => {
  const steps = [row("open", 10, 0), row("cancelled", 10, 0), row("open", 10, 0), row("credited", 10, 10), row("returned", 0, 0)];
  assert.deepEqual(steps.map((s) => [s.label, s.amount]), [
    ["حصتي المتوقعة", 10], ["حصتي", null], ["حصتي المتوقعة", 10], ["حصتي", 10], ["حصتي", null],
  ]);
  assert.match(steps[1].note ?? "", /أُلغي/);
  assert.match(steps[4].note ?? "", /أُرجع/);
});

test("a share the deputy took in full is credited zero with that reason, never called a return", () => {
  const line = row("credited", 10, 0, 10);
  assert.equal(line.amount, 0);
  assert.match(line.note ?? "", /نائبة الفريق/);
  assert.doesNotMatch(line.note ?? "", /أُرجع/);
});

test("a shipping order awaiting the carrier money stays expected, with the reason, never called a return", () => {
  const line = row("awaiting_carrier", 8, 0);
  assert.deepEqual([line.label, line.amount], ["حصتي المتوقعة", 8]);
  assert.match(line.note ?? "", /شركة الشحن/);
});

test("a partial return shows what stays credited and says so; an older server keeps the estimate", () => {
  const partly = row("partly_returned", 4, 4);
  assert.deepEqual([partly.label, partly.amount], ["حصتي", 4]);
  assert.match(partly.note ?? "", /مرتجع/);
  assert.deepEqual(shareLine({ status: "delivered", my_share: 10 }), { label: "حصتي", amount: 10 });
});

// NC355-119: after the team changed supervisor, the shares stay with the supervisor on the order snapshot. The successor
// sees no amount of hers, the reason, and the order's own state; never the deputy explanation.
test("a row the earlier supervisor owns shows nothing of hers, says whose it is and keeps the order state", () => {
  const other = (share_state: string, deputy_credited = 0) =>
    shareLine({ status: "delivered", my_share: 0, credited: 0, deputy_credited, share_state, share_owner: "other" });
  for (const state of ["open", "awaiting_carrier", "credited"]) {
    const line = other(state, 4);
    assert.deepEqual([line.label, line.amount], ["حصتي", null], state);
    assert.match(line.note ?? "", /مشرفة الفريق وقت الطلب/, state);
    assert.doesNotMatch(line.note ?? "", /نائبة/, state);
  }
  assert.match(other("partly_returned").note ?? "", /مرتجع جزئي/);
  assert.match(other("returned").note ?? "", /أُرجع/);
  assert.match(other("cancelled").note ?? "", /أُلغي/);
});

test("both order lists render the row through shareLine", () => {
  for (const file of ["MemberScreen.tsx", "tabs.tsx"]) {
    const source = readFileSync(new URL(`../src/live/supervisor/${file}`, import.meta.url), "utf8");
    assert.match(source, /<ShareRow /, file);
    assert.doesNotMatch(source, /label="حصتي" value=\{hidden \? "••••" : money\((o|item)\.my_share\)\}/, file);
  }
});

test("a partial return that took back her whole share still reads as partial, not returned (NC355-125)", () => {
  const line = shareLine({ status: "delivered", my_share: 10, credited: 0, deputy_credited: 0, share_state: "partly_returned", share_owner: "me" });
  assert.deepEqual(line, { label: "حصتي", amount: 0, note: "بعد مرتجع جزئي" });
});
