import { test } from "node:test";
import assert from "node:assert/strict";
import { disputeSummary, peerActualAmount, peerAmount, peerDraftKey, peerMoneyPreview, peerPayload, peerPeriod, peerRepeatDraft, peerStockRequestPayload, restorePeerDraft, type PeerContext, type PeerDetails, type PeerDraft, type StockRequestContext } from "../src/domain/peer-transfers.ts";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const context: PeerContext = {
  enabled: true, currency: "ل.س", custody: 1000000, reserved: 250000, available: 750000,
  cash: { balance: 1000000, held: 250000, available: 750000 }, max_amount: null,
  me: { id: id(20), name: "مرسل", warehouse_id: id(10), warehouse_name: "الأول", province_id: id(1) },
  captains: [{ id: id(21), name: "المستلم", warehouse_name: "الثاني" }],
  products: [{ id: id(30), name: "منتج عربي طويل", on_hand: 50, reserved: 30, available: 20 }],
  reminder_hours: null, escalation_hours: null,
};
const draft: PeerDraft = { id: id(100), request: id(200), kind: "cash", receiverId: id(21), amount: "500000.25", quantities: {}, note: "مراجعة" };

test("peer amounts preserve Arabic/Persian decimals and reject ambiguous or inexact input", () => {
  assert.equal(peerAmount("٥٠٠٠٠٠٫٢٥"), "500000.25");
  assert.equal(peerAmount("۰۰۰۱۲.۵"), "12.50");
  assert.equal(peerAmount("9999999999.99"), "9999999999.99");
  for (const text of ["0", "-5", "1e3", "1,000", "1.234", "NaN", "Infinity", "10000000000", ".2", "1.2.3", ""]) assert.throws(() => peerAmount(text));
  assert.equal(peerMoneyPreview("1e3"), 0);
  assert.equal(peerActualAmount("٠٫٠٠"), "0.00", "a discrepancy may report no cash received");
});

test("cash review uses available custody after holds and validates server-scoped recipients", () => {
  assert.deepEqual(peerPayload(draft, context), { kind: "cash", receiver_id: id(21), amount: "500000.25", currency: "ل.س", note: "مراجعة" });
  assert.throws(() => peerPayload({ ...draft, amount: "750000.01" }, context), /يتجاوز المتاح/);
  assert.throws(() => peerPayload(draft, { ...context, max_amount: 500000 }), /حد التحويل/);
  assert.throws(() => peerPayload(draft, { ...context, enabled: false }), /غير مفعلة/);
  assert.throws(() => peerPayload({ ...draft, receiverId: id(20) }, context), /اختر كابتناً/);
  assert.throws(() => peerPayload({ ...draft, receiverId: id(22) }, context), /اختر كابتناً/);
});

test("stock basket cannot spend an order or peer reservation and emits stable positive lines", () => {
  const stock: PeerDraft = { ...draft, kind: "stock", quantities: { [id(30)]: 10 } };
  assert.deepEqual(peerPayload(stock, context).items, [{ product_id: id(30), qty: 10 }]);
  assert.throws(() => peerPayload({ ...stock, quantities: { [id(30)]: 21 } }, context), /غير متاحة/);
  assert.throws(() => peerPayload({ ...stock, quantities: { [id(30)]: 0 } }, context), /منتج واحد/);
  assert.throws(() => peerPayload({ ...stock, quantities: { [id(30)]: 1.5 } }, context), /كميات صحيحة/);
  assert.throws(() => peerPayload({ ...stock, quantities: { [id(30)]: -1 } }, context), /كميات صحيحة/);
  assert.throws(() => peerPayload({ ...stock, quantities: { [id(31)]: 1 } }, context), /غير متاحة/);
});

test("daily limit feedback respects the remaining server allowance and delegates correction-day accounting", () => {
  const limited = { ...context, daily_limit: 600000, daily_used: 100000, daily_remaining: 500000 };
  assert.throws(() => peerPayload(draft, limited), /حد التحويل اليومي/);
  assert.equal(peerPayload({ ...draft, amount: "500000" }, limited).amount, "500000.00");
  assert.throws(() => peerPayload({ ...draft, amount: "0.01" }, { ...limited, daily_remaining: 0 }), /حد التحويل اليومي/);
  assert.equal(peerPayload(draft, { ...limited, daily_remaining: null }).amount, "500000.25");
  // An old-day correction must not locally add its old hold to today's remaining allowance.
  assert.equal(peerPayload(draft, { ...limited, daily_remaining: 0 }, { correcting: true }).amount, "500000.25");
});

test("saved unresolved requests keep exact identity and never restore to another auth owner", () => {
  const owner = id(501), key = peerDraftKey(owner);
  assert.ok(key.startsWith(`private:${owner}:`), "logout clearAccount owns the encrypted draft namespace");
  const pending = { id: draft.id, request: draft.request, action: "send", revision: 0, payload: peerPayload(draft, context) };
  const raw = JSON.stringify({ schema: 1, owner, draft, pending });
  const restored = restorePeerDraft(raw, owner)!;
  assert.deepEqual(restored.pending, pending);
  assert.equal(restorePeerDraft(raw, id(502)), null);
  assert.equal(restorePeerDraft(JSON.stringify({ schema: 1, owner, draft, pending: { ...pending, request: id(201) } }), owner), null);
  assert.equal(restorePeerDraft(JSON.stringify({ schema: 1, owner, draft, pending: { ...pending, action: "accept" } }), owner), null);
  assert.equal(restorePeerDraft(JSON.stringify({ schema: 1, owner, draft: { ...draft, quantities: { [id(30)]: -1 } } }), owner), null);
  assert.equal(restorePeerDraft("{bad", owner), null);
});

test("date filters retain the full Damascus day rather than moving through the device timezone", () => {
  assert.deepEqual(peerPeriod("week", "2026-12-01"), { from: "2026-11-25", to: "2026-12-01" });
  assert.deepEqual(peerPeriod("month", "2026-12-01"), { from: "2026-12-01", to: "2026-12-01" });
  assert.deepEqual(peerPeriod("all", "2026-12-01"), {});
});

test("a stock request uses catalog metadata without inventing access to the provider's available stock", () => {
  const requestContext: StockRequestContext = { enabled: true, me: { id: id(20), name: "طالب البضاعة" }, providers: context.captains,
    products: context.products.map(p => ({ id: p.id, name: p.name })), products_total: 1 };
  const stock = { ...draft, kind: "stock" as const, quantities: { [id(30)]: 200 } };
  assert.deepEqual(peerStockRequestPayload(stock, requestContext), { provider_id: id(21), items: [{ product_id: id(30), qty: 200 }], note: draft.note });
  assert.throws(() => peerStockRequestPayload({ ...stock, receiverId: id(20) }, requestContext), /اختر كابتناً/);
  assert.throws(() => peerStockRequestPayload(stock, { ...requestContext, enabled: false }), /غير مفعّل/);
  assert.throws(() => peerStockRequestPayload({ ...stock, quantities: { [id(30)]: -2 } }, requestContext), /كميات صحيحة/);
  assert.throws(() => peerStockRequestPayload({ ...stock, quantities: { [id(31)]: 2 } }, requestContext), /المنتجات المختارة/);
});

test("repeat creates only a new sender-side draft and retains a source for fresh available stock beyond page fifty", () => {
  const original = { id: id(100), kind: "stock", is_sender: true, receiver_id: id(21), items: [{ product_id: id(30), qty: 10 }], reference: "NC-ST-1" } as PeerDetails;
  const repeated = peerRepeatDraft(original, id(101), id(201));
  assert.equal(repeated.id, id(101)); assert.equal(repeated.request, id(201));
  assert.deepEqual(repeated.quantities, { [id(30)]: 10 });
  assert.equal(original.id, id(100));
  assert.throws(() => peerRepeatDraft(original, original.id, id(201)), /مراجع جديدة/);
  assert.throws(() => peerRepeatDraft({ ...original, is_sender: false }, id(101), id(201)), /للمرسل/);
  const raw = JSON.stringify({ schema: 1, owner: id(501), draft: repeated, repeat_source: original.id });
  assert.equal(restorePeerDraft(raw, id(501))?.repeat_source, original.id);
  assert.equal(restorePeerDraft(raw.replace(original.id, "not-a-uuid"), id(501)), null);
});

test("a dispute shows what the receiver actually received, for both captains", () => {
  const money = (n: number) => n.toLocaleString("en-US") + " ل.س";
  const items = [{ product_id: "p1", name: "كريم الورد" }, { product_id: "p2", name: "صابون الزيتون" }];
  assert.equal(disputeSummary({ action: "dispute", actor: "نور", date: "", revision: 2, payload: { actual_amount: "450000" } }, items, money), "المبلغ المستلم فعلياً: 450,000 ل.س");
  assert.equal(disputeSummary({ action: "dispute", actor: "نور", date: "", revision: 2, payload: { items: [{ product_id: "p1", qty: 3 }, { product_id: "p9", qty: 1 }] } }, items, money),
    "الكميات المستلمة فعلياً: كريم الورد × 3، منتج × 1");
  assert.equal(disputeSummary({ action: "dispute", actor: "نور", date: "", revision: 2, payload: {} }, items, money), "");
  assert.equal(disputeSummary({ action: "accept", actor: "نور", date: "", revision: 2, payload: { actual_amount: 1 } }, items, money), "");
});
