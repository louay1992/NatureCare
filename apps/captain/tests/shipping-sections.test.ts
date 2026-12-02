// The «طلبات الشحن» sections, the due groups, and the WhatsApp links (pure helpers).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  defaultPickupReminderTemplate, dueBadge, dueMapOf, groupShippingOrders, orderMatchesSection, renderTemplate, sectionOfStage, shippingSections,
  whatsappNoticeLink, type ShippingDueMap,
} from "../src/domain/shipping.ts";
import { validateShippingReceipt } from "../src/domain/shipping-stock.ts";
import type { Order, ShippingStage } from "../src/domain/types.ts";

let n = 0;
const order = (stage: ShippingStage | null, extra: Partial<Order> = {}): Order => ({
  id: "o" + ++n, order_no: n, captain_id: "c", status: "in_delivery", customer_name: "سارة", customer_phone: "0944 123 456", items_total: 1, delivery_fee: 1, total: 2,
  created_at: "2026-11-20T10:00:00Z", fulfillment_type: "shipping", shipping_stage: stage, order_items: [], ...extra,
} as Order);

test("section order and every stage in exactly one section", () => {
  assert.deepEqual(shippingSections.map((x) => x.title), [
    "بانتظار التأكيد مع الزبون", "جاهزة للتسليم للشركة", "حان موعد استردادها", "جاهزة للاستلام", "عند الشركة / في الطريق", "وصلت",
    "تعذّر تسليمها", "مُسلَّمة", "تم إرجاعها · الزبون لم يستلم", "حُوّلت لطلب آخر"]);
  const stages: ShippingStage[] = ["awaiting_confirmation", "awaiting_handoff", "handed_to_carrier", "in_transit", "arrived", "delivery_failed", "delivered_by_carrier", "return_started", "return_received", "reassigned"];
  for (const st of stages) assert.ok(shippingSections.some((x) => x.key === sectionOfStage(st)), st);
  assert.equal(sectionOfStage("return_started"), "return_due");
});

test("grouping by stage: oldest waiting first, failed first, finished newest first, non-shipping ignored", () => {
  const a = order("awaiting_confirmation", { created_at: "2026-11-25T00:00:00Z" });
  const b = order("awaiting_confirmation", { created_at: "2026-11-21T00:00:00Z" });
  const f = order("delivery_failed"), t = order("in_transit", { status_at: "2026-11-22T00:00:00Z" }), h = order("handed_to_carrier", { status_at: "2026-11-21T00:00:00Z" });
  const d1 = order("delivered_by_carrier", { status_at: "2026-11-22T00:00:00Z" }), d2 = order("delivered_by_carrier", { status_at: "2026-11-24T00:00:00Z" });
  const plain = order(null, { fulfillment_type: "delivery" });
  const g = groupShippingOrders([a, b, f, t, h, d1, d2, plain]);
  const by = (k: string) => g.sections.find((x) => x.key === k)!.orders.map((o) => o.id);
  assert.deepEqual(by("confirm"), [b.id, a.id]);
  assert.deepEqual(by("at_company"), [h.id, t.id]);
  assert.deepEqual(by("delivered"), [d2.id, d1.id]);
  assert.equal(g.counts.failed, 1);
  assert.equal(g.total, 7);
  assert.equal(orderMatchesSection(plain, "confirm"), false);
});

test("due orders leave their stage group, most overdue first; return_started is always due for return", () => {
  const p1 = order("in_transit"), p2 = order("arrived"), r1 = order("handed_to_carrier"), rs = order("return_started"), calm = order("in_transit"), done = order("delivered_by_carrier");
  const due: ShippingDueMap = dueMapOf([
    { order_id: p1.id, state: "pickup", days: 8, pickup_days: 7, return_days: 14 },
    { order_id: p2.id, state: "pickup", days: 10, pickup_days: 7, return_days: 14 },
    { order_id: r1.id, state: "return", days: 20, pickup_days: 7, return_days: 14 },
    { order_id: done.id, state: "pickup", days: 99, pickup_days: 7, return_days: 14 },
  ]);
  const g = groupShippingOrders([p1, p2, r1, rs, calm, done], due);
  const by = (k: string) => g.sections.find((x) => x.key === k)!.orders.map((o) => o.id);
  assert.deepEqual(by("pickup_due"), [p2.id, p1.id]);
  assert.deepEqual(by("return_due"), [r1.id, rs.id]);
  assert.deepEqual(by("at_company"), [calm.id]);
  assert.deepEqual(by("arrived"), []);
  assert.deepEqual(by("delivered"), [done.id]);
  assert.equal(g.total, 6);
  assert.equal(dueBadge({ state: "pickup" })?.tone, "warning");
  assert.equal(dueBadge(null, "return_started")?.tone, "danger");
});

test("WhatsApp links: notice and pickup reminder", () => {
  const o = order("in_transit", { waybill_no: "ZJ-9" });
  const url = whatsappNoticeLink(o, "https://x.example/n.png", { company: "زاجل", trackingTemplate: "https://t.example/{waybill}" })!;
  assert.ok(url.startsWith("https://wa.me/963944123456?text="));
  const text = decodeURIComponent(url.split("?text=")[1]);
  for (const part of ["سارة", "زاجل", "ZJ-9", "https://t.example/ZJ-9", "https://x.example/n.png"]) assert.ok(text.includes(part), part);
  assert.equal(whatsappNoticeLink({ ...o, customer_phone: "" }), null);
  const r = decodeURIComponent(whatsappNoticeLink(o, null, { purpose: "pickup_reminder", company: "زاجل", days: 8 })!.split("?text=")[1]);
  assert.ok(r.includes("سارة") && r.includes("زاجل") && r.includes("ZJ-9") && r.includes("8") && !r.includes("{"));
  const custom = decodeURIComponent(whatsappNoticeLink(o, null, { purpose: "pickup_reminder", template: "{name}: {days}", days: 3 })!.split("?text=")[1]);
  assert.equal(custom, "سارة: 3");
});

test("renderTemplate fills known placeholders only", () => {
  assert.equal(renderTemplate("{name}-{company}-{waybill}-{days}-{x}", { name: "a", company: "b", waybill: "c", days: 5 }), "a-b-c-5-{x}");
  assert.equal(renderTemplate("{name}{days}", {}), "");
  assert.ok(defaultPickupReminderTemplate.includes("{name}") && defaultPickupReminderTemplate.includes("{days}"));
});

test("receipt validation accepts JPEG/PNG up to 10MB", () => {
  assert.equal(validateShippingReceipt({ name: " a.jpg ", mimeType: "image/jpeg", size: 10 }).name, "a.jpg");
  assert.throws(() => validateShippingReceipt({ name: "a.pdf", mimeType: "application/pdf", size: 10 }));
  assert.throws(() => validateShippingReceipt({ name: "a.png", mimeType: "image/png", size: 11 * 1024 * 1024 }));
});
