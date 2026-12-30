import { test } from "node:test";
import assert from "node:assert/strict";
import {
  etaLabel, filterRows, holdSummary, holdsByOrder, initialPicks, lineReason, requestItems, suggestedPicks, supplyFileName, supplyParts, supplyHtml, supplyText,
  type HoldLine, type SupplyRequestRecord, type SupplyRow,
} from "../src/domain/supply.ts";

const line = (over: Partial<HoldLine> = {}): HoldLine => ({
  product_id: "p1", name: "زيت", needed: 3, short: 2, state: "low", eta: "2026-12-05T10:00:00Z", eta_basis: "lead", incoming: 0,
  since: "2026-12-02T10:00:00Z", transfer: null, ...over,
});
const row = (over: Partial<SupplyRow>): SupplyRow => ({
  product_id: "p", name: "منتج", on_hand: 0, reserved: 0, available: 0, pending_qty: 0, pending_orders: 0, held_orders: 0, short: 0,
  state: "out", urgent: false, incoming: 0, transfer: null, eta: null, suggested: 4, ...over,
});

test("expected availability reads in Damascus days and never promises the past", () => {
  const now = Date.parse("2026-12-02T09:00:00Z");
  assert.equal(etaLabel("2026-12-02T08:00:00Z", now), "متوقع الآن");
  assert.equal(etaLabel("2026-12-02T18:00:00Z", now), "متوقع اليوم");
  assert.equal(etaLabel("2026-12-03T10:00:00Z", now), "متوقع غداً");
  assert.equal(etaLabel("2026-12-04T10:00:00Z", now), "متوقع خلال يومين");
  assert.equal(etaLabel("2026-12-07T10:00:00Z", now), "متوقع خلال 5 أيام");
  assert.equal(etaLabel("2026-12-30T10:00:00Z", now), "متوقع 30/12");
  assert.equal(etaLabel(null, now), "غير محدد");
  // 22:30 UTC is already the next day in Damascus.
  assert.equal(etaLabel("2026-12-02T22:30:00Z", now), "متوقع غداً");
});

test("the card summary names the first lines and counts the rest; reasons distinguish out from not enough", () => {
  const hold = { lines: [line(), line({ product_id: "p2", name: "ورد", short: 1, state: "out" }), line({ product_id: "p3", name: "نعناع" })] };
  assert.equal(holdSummary(hold), "ينقص زيت ×2، ورد ×1 و1 غيرها");
  assert.equal(lineReason(line({ state: "out", short: 4 })), "نفد من مستودعك، يلزم 4");
  assert.match(lineReason(line()), /ينقص 2 من 3/);
  const map = holdsByOrder([{ order_id: "o1", order_no: 1, status: "assigned", since: "", eta: "", lines: [line()] }]);
  assert.equal(map.get("o1")?.order_no, 1);
  assert.equal(holdsByOrder(undefined).size, 0);
});

test("supply filters, the default picks and the request payload", () => {
  const rows = [row({ product_id: "a", urgent: true, state: "low", suggested: 6 }), row({ product_id: "b", state: "out" }), row({ product_id: "c", state: "low", suggested: 2 })];
  assert.deepEqual(filterRows(rows, "urgent").map((r) => r.product_id), ["a"]);
  assert.deepEqual(filterRows(rows, "out").map((r) => r.product_id), ["b"]);
  assert.deepEqual(filterRows(rows, "low").map((r) => r.product_id), ["a", "c"]);
  assert.equal(filterRows(rows, "all").length, 3);
  assert.deepEqual(initialPicks(rows), { a: 6, b: 4 }, "urgent and out rows are picked; a merely low one is not");
  assert.deepEqual(requestItems({ a: 6, b: 0, c: 1.5, d: 2 }), [{ product_id: "a", qty: 6 }, { product_id: "d", qty: 2 }]);
});

test("the PDF page is RTL, escapes text and puts urgent rows first and marked", () => {
  const r: SupplyRequestRecord = {
    id: "x", request_no: 17, status: "open", created_at: "2026-12-02T10:00:00Z", note: "قبل <الخميس>", captain_name: "سامي", warehouse_name: "المزة", urgent: 1,
    items: [
      { product_id: "b", name: "ب عادي", qty: 4, available: 2, pending_qty: 0, pending_orders: 0, held_orders: 0, short: 0, incoming: 0, urgent: false },
      { product_id: "a", name: "أ عاجل & مهم", qty: 9, available: 1, pending_qty: 7, pending_orders: 3, held_orders: 2, short: 6, incoming: 5, urgent: true },
    ],
  };
  const html = supplyHtml(r, { low: 3 });
  assert.ok(html.includes('dir="rtl"') && html.includes("طلب توريد #17") && html.includes("counter(page)"));
  assert.ok(html.indexOf("أ عاجل &amp; مهم") < html.indexOf("ب عادي"), "urgent first");
  assert.equal((html.match(/<tr class="urgent">/g) || []).length, 1);
  assert.ok(html.includes("1 منتج عاجل") && html.includes("قبل &lt;الخميس&gt;"));
  const text = supplyText(r);
  assert.ok(text.startsWith("NatureCare · طلب توريد #17"));
  assert.ok(text.indexOf("عاجل · أ عاجل") < text.indexOf("- ب عادي"));
  assert.match(text, /3 طلب ينتظر، ينقص 6/);
  assert.equal(supplyFileName(r), "NatureCare-supply-17-2026-12-02.pdf");
});

test("what is on its way does not need asking for again, and an order that waits comes first", () => {
  const rows = [row({ product_id: "low", state: "low", available: 2, suggested: 2 }), row({ product_id: "way", incoming: 12, suggested: 4 }), row({ product_id: "part", incoming: 3, suggested: 4 }), row({ product_id: "late", urgent: true, suggested: 6 })];
  const { needs, coming } = supplyParts(rows);
  assert.deepEqual(needs.map((r) => r.product_id), ["late", "low", "part"]);
  assert.deepEqual(coming.map((r) => r.product_id), ["way"]);
  assert.deepEqual(suggestedPicks(needs), { late: 6, low: 2, part: 1 }, "part of it is on its way: only the rest is asked for");
});
