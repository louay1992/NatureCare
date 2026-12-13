import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { shareLine } from "../src/live/supervisor/shareLine.ts";

// NC355-14: a row's «حصتي» tells the original estimate from what the ledger credited. ChatGPT's case: open → cancelled →
// restored, then delivered → fully returned, where both rows showed 10 throughout while the ledger went 0 → 0 → 10 → 0.
test("open shows the estimate as expected, delivered what was credited, cancelled or fully returned nothing owed", () => {
  const steps = [
    { status: "new", my_share: 10, credited: 0 },
    { status: "cancelled", my_share: 10, credited: 0 },
    { status: "assigned", my_share: 10, credited: 0 },
    { status: "delivered", my_share: 10, credited: 10 },
    { status: "returned", my_share: 0, credited: 0 },
  ].map(shareLine);
  assert.deepEqual(steps.map((s) => [s.label, s.amount]), [
    ["حصتي المتوقعة", 10], ["حصتي", null], ["حصتي المتوقعة", 10], ["حصتي", 10], ["حصتي", null],
  ]);
  assert.match(steps[1].note ?? "", /أُلغي/);
  assert.match(steps[4].note ?? "", /أُرجع/);
});

test("a partly returned delivery shows what stays credited, and a fully returned one that is still delivered shows none", () => {
  assert.deepEqual(shareLine({ status: "delivered", my_share: 5, credited: 5 }), { label: "حصتي", amount: 5 });
  const none = shareLine({ status: "delivered", my_share: 0, credited: 0 });
  assert.equal(none.amount, null);
  assert.match(none.note ?? "", /أُرجع/);
});

test("a cancelled order that the ledger still credits shows the credit, and an older server without it keeps the estimate", () => {
  assert.deepEqual(shareLine({ status: "cancelled", my_share: 10, credited: 4 }), { label: "حصتي", amount: 4 });
  assert.deepEqual(shareLine({ status: "delivered", my_share: 10 }), { label: "حصتي", amount: 10 });
});

test("both order lists render the row through shareLine", () => {
  for (const file of ["MemberScreen.tsx", "tabs.tsx"]) {
    const source = readFileSync(new URL(`../src/live/supervisor/${file}`, import.meta.url), "utf8");
    assert.match(source, /<ShareRow /, file);
    assert.doesNotMatch(source, /label="حصتي" value=\{hidden \? "••••" : money\((o|item)\.my_share\)\}/, file);
  }
});
