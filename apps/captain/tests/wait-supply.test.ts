import { test } from "node:test";
import assert from "node:assert/strict";
import {
  clearedOrders, firstName, moreText, routeShort, pickupCount, pickupEmpty, pickupList, pickupText, routeText, validWaitGroups, waitByOrder, waitSummary,
} from "../src/domain/wait-supply.ts";

const raw = [
  {
    route: "direct", warehouse_name: "مستودع المزة", source_name: "الرئيسي", province_name: "دمشق", oldest: "2026-12-09T08:00:00Z",
    items: [
      { product_id: "p1", name: "الشامبو", barcode: "111", route: "direct_main", waiting: 3, covered: 0, qty: 3,
        orders: [{ order_id: "o1", order_no: 120, qty: 1, since: "2026-12-09T08:00:00Z", marketer: "رنا" }, { order_id: "o2", order_no: 118, qty: 2 }] },
      { product_id: "p2", name: "زيت الأرغان", barcode: null, route: "direct_peer", waiting: 1, covered: 0, qty: 1,
        source_captain: { id: "c2", name: "سامر", phone: "0944000000" }, orders: [{ order_id: "o1", order_no: 120, qty: 1 }] },
      { product_id: "p3", name: "صابون", route: "direct_peer", waiting: 2, qty: 2, source_captain: null, orders: [{ order_id: "o3", order_no: 121, qty: 2 }] },
      { product_id: "", name: "مكسور", orders: [] },
    ],
  },
  {
    route: "shipping", items: [
      { product_id: "p1", name: "الشامبو", route: "shipping", waiting: 4, covered: 1, qty: 3, orders: [{ order_id: "o4", order_no: 99, qty: 4 }] },
    ],
  },
  null,
];

test("an older or broken answer means no wait data; bad rows are dropped field by field", () => {
  assert.equal(validWaitGroups(undefined), undefined);
  assert.equal(validWaitGroups({ items: [] }), undefined);
  const g = validWaitGroups(raw)!;
  assert.equal(g.length, 2);
  assert.equal(g[0].items.length, 3);
  assert.equal(g[0].items[2].source_captain, null);
  assert.equal(g[1].route, "shipping");
});

test("each order lists its products with the route, in owner's wording", () => {
  const byOrder = waitByOrder(validWaitGroups(raw));
  const o1 = byOrder.get("o1")!;
  assert.deepEqual(o1.map(routeText), ["استلم الشامبو من المستودع الرئيسي", "خذ زيت الأرغان من الكابتن سامر"]);
  assert.equal(o1[0].qty, 1);
  assert.equal(routeText(byOrder.get("o3")![0]), "خذ صابون من كابتن آخر");
  assert.equal(routeText(byOrder.get("o4")![0]), "الشامبو يصلك بمناقلة شحن");
  assert.equal(waitSummary(o1), "استلم الشامبو من المستودع الرئيسي ومنتج آخر");
  assert.equal(waitSummary(o1, 2), "استلم الشامبو من المستودع الرئيسي، خذ زيت الأرغان من الكابتن سامر");
  assert.equal(waitSummary([]), "");
  assert.equal(waitByOrder(undefined).size, 0);
});

test("the card's compact line puts the source first", () => {
  const byOrder = waitByOrder(validWaitGroups(raw));
  assert.deepEqual(byOrder.get("o1")!.map(routeShort), ["من الرئيسي: الشامبو ×1", "من الكابتن سامر: زيت الأرغان ×1"]);
  assert.equal(routeShort(byOrder.get("o4")![0]), "بمناقلة شحن: الشامبو ×4");
  assert.equal(routeShort(byOrder.get("o3")![0]), "من كابتن آخر: صابون ×2");
  assert.equal(firstName("  سامر الحلبي "), "سامر");
  assert.deepEqual([0, 1, 2, 5].map(moreText), ["", "ومنتج آخر", "ومنتجان آخران", "و5 منتجات أخرى"]);
});

test("an order that stopped waiting while still open is ready; a closed or reassigned one is not", () => {
  const now = new Map([["o2", 1]]);
  assert.deepEqual(clearedOrders(new Set(["o1", "o2", "o9"]), now, new Set(["o1", "o2"])), ["o1"]);
});

test("the pickup list groups the main warehouse, each captain and the shipped part, with linked orders", () => {
  const l = pickupList(validWaitGroups(raw));
  assert.deepEqual(l.main.map((p) => [p.name, p.qty, p.orders]), [["الشامبو", 3, [118, 120]], ["صابون", 2, [121]]]);
  assert.equal(l.peers.length, 1);
  assert.equal(l.peers[0].captain.name, "سامر");
  assert.deepEqual(l.peers[0].items.map((p) => [p.name, p.qty]), [["زيت الأرغان", 1]]);
  // Shipped: what is still not covered by a transfer on its way.
  assert.deepEqual(l.shipping.map((p) => [p.name, p.qty]), [["الشامبو", 3]]);
  assert.equal(l.orders, 4);
  assert.equal(pickupCount(l), 3);
  assert.equal(pickupEmpty(l), false);
  assert.equal(pickupEmpty(pickupList(undefined)), true);
});

test("the WhatsApp text names every source, quantity and order, in Damascus date", () => {
  const text = pickupText(pickupList(validWaitGroups(raw)), "أحمد", Date.parse("2026-12-09T22:30:00Z"));
  assert.equal(text, [
    "NatureCare · قائمة الاستلام", "أحمد · 10/12/2026",
    "", "من المستودع الرئيسي:", "- الشامبو: 3 قطع (طلب #118، #120)", "- صابون: قطعتان (طلب #121)",
    "", "من الكابتن سامر (0944000000):", "- زيت الأرغان: قطعة واحدة (طلب #120)",
    "", "يصلني بمناقلة شحن:", "- الشامبو: 3 قطع (طلب #99)",
  ].join("\n"));
});
