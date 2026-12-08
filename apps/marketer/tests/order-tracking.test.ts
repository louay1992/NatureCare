import { test } from "node:test";
import assert from "node:assert/strict";
import { readOrderTracking, visibleTracking, trackingPresentation, trackingLifetime, trackingRoute } from "../src/live/storefront/orderTracking.ts";
import { trackingDestination } from "../src/live/storefront/notificationDestination.ts";
import { readStorefrontOptions } from "../src/live/storefront/preferences.ts";
import { decodeHomeLayout } from "../src/live/storefront/personalHome.ts";
const now = Date.now();
const row = { id: "00112233-4455-4677-8899-aabbccddeeff", order_no: 42, status: "in_delivery" as const,
  revision: 4, updated_at: new Date(now).toISOString(), started: true, profit: 2500, profit_recorded: false };
test("tracking rejects corrupt snapshots and duplicate older revisions", () => {
  const rows = readOrderTracking([row, { ...row, revision: 2 }, { ...row, id: "bad" }, { ...row, status: "arrived" }, { ...row, revision: -1 }, { ...row, profit: Infinity }]);
  assert.deepEqual(rows, [row]);
});
test("only actual delivery journeys show; recent terminal results expire and active orders remain", () => {
  assert.equal(visibleTracking([{ ...row, started: false }], now).length, 0);
  assert.equal(visibleTracking([{ ...row, status: "delivered", updated_at: new Date(now - trackingLifetime).toISOString() }],now).length,0);
  assert.equal(visibleTracking([{ ...row, updated_at: new Date(now - trackingLifetime*2).toISOString() }],now).length,1);
  assert.equal(trackingPresentation({ ...row, status: "no_answer" }).success,false);
  assert.equal(trackingPresentation({ ...row, status: "returned" }).success,false);
  assert.equal(trackingPresentation({ ...row, status: "delivered", profit_recorded: true }).detail,"ربحك المُسجّل لهذا الطلب");
});
test("the delivery card belongs to announcement preferences and preserves an explicit hidden setting", () => {
  // Before the server answers: every panel but the monthly goal, the delivery card first.
  assert.equal(decodeHomeLayout(null).cards[0],"tracking");
  assert.ok(!decodeHomeLayout(null).cards.includes("goal"));
  assert.deepEqual(decodeHomeLayout({cards:[]}).cards,[]);
  assert.deepEqual(decodeHomeLayout({cards:["balance","tracking","tracking","unknown"]}).cards,["balance","tracking"]);
  assert.equal(readStorefrontOptions().trackingProfit,false);
  assert.equal(readStorefrontOptions({liveTracking:false}).liveTracking,false);
});
test("native tracking links keep binding validation and accept only an internal marketer destination", () => {
  assert.deepEqual(trackingDestination(`naturecare-marketer://tracking?binding=b1&order=${row.id}`),{binding:"b1",destination:{kind:"order",id:row.id}});
  assert.equal(trackingDestination(`https://evil.test/tracking?binding=b1&order=${row.id}`),null);
  assert.equal(trackingDestination(`naturecare-marketer://tracking?order=${row.id}`),null);
  assert.equal(trackingDestination("naturecare-marketer://tracking?binding=b1&destination=/captain?order=bad"),null);
});

test("every delivery state has its own active route stop without false completion", () => {
  for (const status of ["new","assigned","in_delivery","no_answer","closed","other","delivered","cancelled","returned"] as const) {
    const route=trackingRoute(status);
    assert.equal(route.stops[route.current].kind,status);
    assert.equal(route.stops.filter(s=>s.active).length,1);
    if (["no_answer","closed","other"].includes(status)) assert.equal(route.stops.find(s=>s.kind==="delivered")?.complete,false);
    if(status==="cancelled") assert.equal(route.stops.some(s=>s.kind==="delivered"),false);
    assert.notEqual(route.stops.at(-1)?.label,"تم");
  }
});
test("other notes are bounded and only text is accepted, with a truthful missing-note fallback", () => {
  const [note]=readOrderTracking([{...row,status:"other",status_note:"  "+"أ".repeat(900)+"  "}]);
  assert.equal(note.status_note?.length,600);
  assert.equal(trackingPresentation(note).detail,"أ".repeat(600));
  const [missing]=readOrderTracking([{...row,status:"other",status_note:{secret:"bad"}}]);
  assert.equal(missing.status_note,undefined);
  assert.match(trackingPresentation(missing).detail,/ملاحظة/);
  assert.equal(readStorefrontOptions().trackingNotes,false);
});

test("a shipping order shows from its creation and follows its own stages, never the delivery steps", () => {
  const ship = { ...row, status: "assigned" as const, started: false, shipping_stage: "awaiting_confirmation" as const };
  assert.deepEqual(readOrderTracking([ship])[0].shipping_stage, "awaiting_confirmation");
  assert.equal(readOrderTracking([{ ...ship, shipping_stage: "teleported" }])[0].shipping_stage, undefined, "an unknown stage is dropped");
  assert.equal(visibleTracking([ship], now).length, 1, "the marketer sees it before any delivery starts");
  const route = trackingRoute(ship.status, ship.shipping_stage);
  assert.deepEqual(route.stops.map((s) => s.label), ["تأكيد الزبون", "مع شركة الشحن", "في الطريق", "وصلت للفرع", "تم التسليم"]);
  assert.equal(route.current, 0);
  assert.equal(trackingPresentation(ship).title, "بانتظار تأكيد الزبون");
  const at = (stage: string) => trackingRoute("in_delivery", stage as never);
  assert.equal(at("arrived").stops[at("arrived").current].label, "وصلت للفرع");
  assert.ok(at("delivery_failed").stops.some((s) => s.label === "تعذّر التسليم" && s.active), "a failed attempt is a real stop");
  assert.equal(at("delivery_failed").stops.find((s) => s.label === "تم التسليم")?.complete, false);
  const back = trackingRoute("cancelled", "return_received");
  assert.deepEqual(back.stops.map((s) => s.label), ["تأكيد الزبون", "مع شركة الشحن", "تم الإرجاع"]);
  assert.equal(trackingPresentation({ ...row, status: "cancelled", shipping_stage: "return_received" }).title, "تم إرجاعه · الزبون لم يستلم");
  for (const stage of ["awaiting_confirmation","awaiting_handoff","handed_to_carrier","in_transit","arrived","delivery_failed","delivered_by_carrier","return_started","return_received","reassigned"] as const) {
    const r = trackingRoute(stage === "delivered_by_carrier" ? "delivered" : "in_delivery", stage);
    assert.equal(r.stops.filter((s) => s.active).length, 1, stage + " has one active stop");
    assert.ok(!r.stops.some((s) => ["مع الكابتن", "قيد التوصيل"].includes(s.label)), stage + " uses no delivery step");
  }
  const delivered = trackingPresentation({ ...row, status: "delivered", shipping_stage: "delivered_by_carrier", profit_recorded: false });
  assert.equal(delivered.success, true);
  assert.equal(delivered.detail, "يُقيَّد ربحك عند وصول مال شركة الشحن");
});
