const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
  priorities,
  newBook,
  removeThread,
  validTitle,
  withinBudget,
  amount,
  related,
  objection,
  coaching,
  afterContact,
} = require("../apps/marketer/src/live/natureAi/followup.ts");
const { projectDesk, requestFor } = require("../supabase/functions/nature-ai/followup.ts");
const at = "2026-12-20T08:30:00Z";
const order = (id, status = "assigned") => ({ id, order_no: 201, status, created_at: at });
test("today is bounded, deduplicated and event-specific, decided or closed rows disappear", () => {
  const rows = [
    order("a", "no_answer"),
    order("b"),
    order("c", "delivered"),
    order("d", "cancelled"),
    order("e", "returned"),
    { ...order("f"), slot: { at } },
    { ...order("g"), payment: { status: "awaiting" } },
  ];
  const pricing = ["b", "c", "d", "e"].map((id) => ({ id, order_id: id, status: "pending", created_at: at }));
  const callbacks = ["a", "a", "c", "gone"].map((id) => ({ id, order_id: id, opened_at: at }));
  assert.deepEqual(
    priorities(rows, pricing, callbacks, {}).map((x) => x.id),
    ["b", "a", "f"],
  );
  pricing[0].status = "approved";
  assert.deepEqual(
    priorities(rows, pricing, callbacks, { "answer.a": 1001 }, 1000).map((x) => x.id),
    ["f", "g"],
  );
  assert.deepEqual(
    priorities(rows, pricing, callbacks, { "answer.a": 1001 }, 1002).map((x) => x.id),
    ["a", "f", "g"],
  );
  assert.equal(afterContact([{ ...order("a", "delivered"), delivered_at: at }]), 0);
  assert.equal(
    afterContact([{ ...order("a", "delivered"), delivered_at: at, contact_at: "2026-12-20T10:00:00Z" }]),
    0,
  );
});
test("budget is a ceiling on actual total including collection. Only approved available variants are offered", () => {
  assert.equal(amount("٣٦٠٠٠"), 36000);
  for (const s of ["-500", "400 500", "5.8", "100 ليرة", "Infinity", ""]) assert.equal(amount(s), 0);
  assert.equal(withinBudget(36000, 36000), true);
  assert.equal(withinBudget(36000.01, 36000), false);
  assert.equal(withinBudget(NaN, 100), false);
  const a = { id: "a", price: 100, alternatives: ["missing", "b", "b", "a", "out"], complements: ["c"] };
  const cards = [
    a,
    { id: "b", price: 99 },
    { id: "c", price: 4 },
    { id: "out", price: 1, available: false },
    { id: "d", price: 2 },
  ];
  const index = new Map(cards.map((x) => [x.id, x]));
  for (const [kind, id] of [
    ["alternatives", "b"],
    ["complements", "c"],
  ])
    assert.deepEqual(
      related(a, index, kind).map((x) => x.id),
      [id],
    );
});
test("separate threads and preferences. Writing coach has no incentives or customer history", () => {
  const book = {
    ...newBook(),
    tone: "short",
    memoryOf: "a",
    threads: [{ id: "a", draft: "d" }, { id: "b" }],
  };
  assert.equal(removeThread(book, "a", false).tone, "short");
  const next = removeThread(book, "a", true);
  assert.equal(next.tone, undefined);
  assert.deepEqual(next.threads, [{ id: "b" }]);
  assert.equal(book.threads.length, 2);
  assert.ok(validTitle("مقارنة غسول"));
  for (const title of ["09", "اسمي ٠٩", "<a>", "  "]) assert.ok(!validTitle(title));
  assert.equal(coaching("خصم مضمون").length, 2);
  for (const id of ["expensive", "later"]) {
    assert.ok(objection(id, "short").length < objection(id, "warm").length);
    assert.doesNotMatch(objection(id, "warm"), /خصم|آخر قطعة/);
  }
});
test("editor and desk projections fail closed on role, unapproved model, source revision, expiry and freeform fields", () => {
  const trial = {
    target: "provider.check",
    version: 2,
    policy: { timeout: 5, limit: 1, provider: "openai", model: "test-v2" },
  };
  for (const [owner, model] of [
    [false, "test-v2"],
    [true, null],
    [true, "other"],
  ])
    assert.equal(requestFor("trial", trial, owner, "warda", model), null);
  assert.ok(requestFor("trial", trial, true, "warda", "test-v2"));
  assert.equal(
    requestFor("trial", { ...trial, policy: { ...trial.policy, secret: "x" } }, true, "warda", "test-v2"),
    null,
  );
  const row = {
    topic: "orders.followup",
    source: "orders.contact.v1",
    version: 1,
    until: new Date(Date.now() + 10000).toISOString(),
  };
  const result = projectDesk(
    {
      ok: true,
      routes: {},
      actor: "internal",
      published: [{ ...row, source: "revoked" }, { ...row, until: at }, row],
    },
    false,
    true,
    null,
  );
  assert.equal(result.articles.length, 1);
  assert.ok(!JSON.stringify(result).includes("internal"));
  assert.deepEqual(projectDesk({ ok: true, routes: {}, published: [row] }, false, false, null).articles, []);
});
test("owner priorities and investigation escape record fields and disclose partial sources", async () => {
  const { morningView, caseView } = await import("../console-nature-ai.js");
  const brief = morningView(
    { items: ["stale", "waiting", "pricing"].map((id, i) => ({ id, count: i + 1 })) },
    { counts: { held_orders: 3, open_requests: 9 } },
    null,
  );
  assert.equal((brief.match(/<article>/g) || []).length, 3);
  assert.match(brief, /مصادر لم تكتمل/);
  const html = caseView(
    {
      number: "</textarea><img>",
      assigned: true,
      decision: { reason: "<img>" },
      holds: [{ product: "<img>" }],
    },
    null,
    () => {},
  );
  assert.ok(!html.includes("<img>"));
  assert.match(html, /مسوّدة للكابتن/);
  assert.doesNotMatch(
    caseView({ number: 9, assigned: true, status: "delivered" }, null, () => {}),
    /textarea/,
  );
});
