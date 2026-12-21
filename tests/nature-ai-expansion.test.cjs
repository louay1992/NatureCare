const { test } = require("node:test");
const assert = require("node:assert/strict");
const { expansion, reviews } = require("../supabase/functions/nature-ai/expansion.ts");
const {
  restore,
  project,
  delta,
  damascus,
  eligible,
  classify,
  themeFor,
} = require("../apps/marketer/src/live/natureAi/expansion.ts");
const id = () => crypto.randomUUID();
const key = id(),
  sku = id(),
  area = id();
const saved = { key, version: 2, step: 3, reason: "stock", lines: [{ id: sku, qty: 2 }], area, province: id() };

test("only selected references are synchronized, even when imported from a richer local draft", () => {
  const local = {
    ...saved,
    title: "private",
    phone: "private",
    until: 1,
    lines: [{ id: sku, qty: 2, price: 44, term: "private" }],
  };
  assert.deepEqual(project(local), saved);
  assert.deepEqual(expansion("sync", saved, false, "warda"), saved);
  for (const x of [
    local,
    { ...saved, lines: [] },
    { ...saved, lines: [...saved.lines, ...saved.lines] },
    { ...saved, area: null },
    { ...saved, version: -1 },
    { ...saved, step: 8 },
    { ...saved, reason: "personal" },
    { ...saved, lines: [{ id: sku, qty: -1 }] },
  ]) {
    assert.equal(expansion("sync", x, false, "warda"), null);
  }
  assert.equal(expansion("sync", saved, false, "zahra"), null);
  assert.equal(restore(saved, new Map()), null);
  const restored = restore(saved, new Map([[sku, { name: "منتج" }]]));
  assert.equal(restored.lines[0].qty, 2);
  assert.doesNotMatch(JSON.stringify(restored), /private|price|customer|contact/);
});
test("owner sections, personal and team projections have disjoint wire capabilities", () => {
  for (const tool of reviews) {
    assert.equal(expansion(tool, {}, false, "warda", true), null);
    assert.equal(expansion(tool, { accountId: id() }, true), null);
    assert.deepEqual(expansion(tool, {}, true), {});
  }
  assert.equal(expansion("performance", { period: 31 }, false, "warda"), null);
  assert.equal(expansion("team", { period: 7 }, false, "warda", false), null);
  assert.equal(expansion("team", { period: 7, teamId: id() }, false, "warda", true), null);
  assert.deepEqual(expansion("team", { period: 7 }, false, "warda", true), { period: 7 });
  assert.equal(expansion("attribute", { key, arm: "assistant", operation: null }, false, "warda"), null);
});
test("no free tier campaign, uploaded image, content injection, price or debit amount", () => {
  const queue = { key, job: "poster", style: 3, product: sku, notify: false };
  assert.deepEqual(expansion("queue", queue, false, "zahra"), queue);
  for (const value of [
    { ...queue, job: "campaign" },
    { ...queue, url: "private" },
    { ...queue, notify: 1 },
    { ...queue, style: 4 },
  ]) {
    assert.equal(expansion("queue", value, false, "zahra"), null);
  }
  assert.equal(expansion("activate", { key, auto: false, price: 1 }, false, "zahra"), null);
  assert.equal(expansion("activate", { key, auto: "false" }, false, "zahra"), null);
  assert.equal(expansion("activate", { key }, false, "zahra"), null);
  assert.equal(expansion("refund", { receipt: id(), amount: 1 }, false, "warda"), null);
  assert.equal(themeFor("بدي وردي"), 1);
  assert.equal(themeFor("رابط صورة خاصة"), null);
});
test("different baskets compare final totals including delivery. Free gifts cannot erase a positive delta", () => {
  const p = { name: "مرطب", product_id: sku };
  const a = { q: { items: [p], total: 300, delivery_fee: 50 }, margin: 40 };
  const b = {
    q: { items: [p, { name: "هدية", offer: { role: "free" } }], total: 380, delivery_fee: 0 },
    margin: 55,
  };
  assert.deepEqual(delta(a, b), { extra: 80, delivery: -50, shared: ["مرطب"], gifts: ["هدية"], profit: 15 });
  assert.equal(delta(b, a).extra, -80);
  assert.equal(classify({ max_profit: 50 }, 45), "");
  assert.ok(classify({ max_profit: 50 }, 55));
  assert.ok(classify({ max_profit: 50 }, undefined));
});
test("Damascus contact windows are closed by default on complaints, recent repeat, returns or withdrawal", () => {
  const row = { consent: { day: "2026-12-21" } },
    noon = "2026-12-21T09:00:00Z";
  assert.equal(damascus("2026-12-20T21:30:00Z").day, "2026-12-21");
  assert.equal(eligible(row, "2026-12-21T06:59:59Z").repeat, false);
  assert.equal(eligible(row, "2026-12-21T07:00:00Z").repeat, true);
  assert.equal(eligible(row, "2026-12-21T16:00:00Z").repeat, false);
  assert.equal(eligible({ ...row, consent: null }, noon).repeat, false);
  assert.equal(eligible({ ...row, consent: { asked: noon } }, noon).ask, false);
  assert.equal(eligible(row, "2026-12-22T08:00:00Z").repeat, false);
  for (const c of [
    { ...row, returned: true },
    { ...row, repeated: true },
    { consent: { ...row.consent, complaint: noon } },
  ])
    assert.deepEqual(eligible(c, noon), { blocked: true, ask: false, repeat: false });
});
test("owner financial explanations keep currencies separate, preserve missing cost and escape source labels", async () => {
  const { settlement, reviewRows } = await import("../console-nature-ai.js");
  assert.equal(settlement(106, 40, 5), 71);
  assert.equal(settlement(0.3, 0.2, 0), 0.1);
  assert.equal(settlement(106, null, 5), null);
  const html = reviewRows("margin", {
    rows: [
      { product: "<img>", refs: [], missing: 1, cost: null, loss: 0, support: 0, revenue: 100, shares: 0 },
    ],
  });
  assert.match(html, /بيانات ناقصة/);
  assert.doesNotMatch(html, /<img>|مساهمة المنتج/);
  const shift = reviewRows("shift", { rows: [{ captain: "</textarea><svg>", refs: [123] }] });
  assert.doesNotMatch(shift, /<svg>/);
  assert.match(reviewRows("impact", { rows: [] }), /عينتان كافيتان/);
});
