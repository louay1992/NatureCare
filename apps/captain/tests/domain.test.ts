import { test } from "node:test";
import assert from "node:assert/strict";
import {
  cashDue,
  statusLook,
  cashPaid,
  orderShareText,
  walletFee,
  walletPaid,
  whatsapp,
  loginId,
  amount,
  filterOrders,
  validatePriceRequest,
  readableOffline,
  leaseClock,
  leaseAge,
  mapLink,
  orderActionAllowed,
  statusNoteRequired,
  fulfillmentNote,
} from "../src/domain/model.ts";
import {
  pickingRows,
  markPrepared,
  pickingCount,
  reconcilePrepared,
} from "../src/domain/picking.ts";
import { normalizePreferences, defaults } from "../src/domain/preferences.ts";
import { checkReleaseFeeds, releaseFromManifest } from "../src/domain/updates.ts";
import { ledgerIcon, ledgerKinds } from "../src/domain/operations34.ts";
import type { Order, Snapshot } from "../src/domain/types.ts";
const order = (patch: Partial<Order> = {}): Order => ({
  id: "order1",
  order_no: 12,
  captain_id: "captain1",
  status: "in_delivery",
  customer_name: "سارة",
  customer_phone: "0991234567",
  customer_address: "دمشق",
  total: 65000,
  items_total: 60000,
  delivery_fee: 5000,
  created_at: "2026-11-28T10:00:00Z",
  order_items: [
    {
      id: "line1",
      product_id: "p1",
      qty: 2,
      unit_price: 30000,
      list_price: 30000,
      products: { name: "منتج أول" },
    },
  ],
  ...patch,
});
test("fulfillment notes hide ad tracking codes and preserve delivery instructions", () => {
  const marker = "ADS-12345678-4321-4321-4321-123456789ABC";
  const note = "يرجى الاتصال قبل الوصول";
  const tagged = order({ order_source: "marketer_app", note: `${note}\n${marker}` });
  assert.equal(fulfillmentNote(tagged), note);
  assert.equal(fulfillmentNote({ ...tagged, note: marker.toLowerCase() }), "");
  assert.equal(fulfillmentNote({ ...tagged, note: "ADS-رقم المرجع" }), "ADS-رقم المرجع");
  assert.equal(fulfillmentNote({ ...tagged, order_source: "captain_sale" }), tagged.note);
  assert.ok(!decodeURIComponent(whatsapp(tagged, "محمد", "NatureCare", "ل.س", "963")).includes(marker));
});
test("existing phone login accepts Syrian formats and Arabic/Persian digits", () => {
  for (const s of [
    "٠٩٩١٢٣٤٥٦٧",
    "۰۹۹۱۲۳۴۵۶۷",
    "+963 991 234 567",
    "00963991234567",
    "991234567",
  ])
    assert.equal(loginId(s), "0991234567@captain.local");
  assert.equal(loginId(" TEST@EXAMPLE.COM "), "test@example.com");
});
test("amount validation and price requests preserve the delivery fee floor", () => {
  assert.equal(amount("١٢,٥٠٠"), 12500);
  for (const s of ["", "abc", "-1", "Infinity"]) assert.equal(amount(s), null);
  assert.throws(() => validatePriceRequest(order(), "4999", "سبب"));
  assert.throws(() => validatePriceRequest(order(), "65000", "سبب"));
  assert.throws(() => validatePriceRequest(order(), "70000", ""));
  assert.deepEqual(validatePriceRequest(order(), "٧٠٠٠٠", " تصحيح "), {
    p_order: "order1",
    p_new_total: 70000,
    p_reason: "تصحيح",
  });
});
test("search crosses status chips while empty search respects the selected status", () => {
  const a = order(),
    b = order({ id: "b", status: "delivered", order_no: 20 });
  assert.deepEqual(
    filterOrders([a, b], "in_delivery", "").map((o) => o.id),
    ["order1"],
  );
  assert.equal(filterOrders([a, b], "in_delivery", "٢٠")[0]?.id, "b");
});
test("marketer orders require stock allocation before delivery and can be restored by their captain (3.1.0)", () => {
  const marketer = order({
    order_source: "marketer_app",
    fulfillment_warehouse_id: null,
  });
  assert.equal(orderActionAllowed(marketer, "assigned"), true, "owner decision: restored from cancellation");
  assert.equal(orderActionAllowed(marketer, "delivered"), false);
  assert.equal(orderActionAllowed(marketer, "in_delivery"), true);
  assert.equal(
    orderActionAllowed(
      { ...marketer, fulfillment_warehouse_id: "warehouse1" },
      "delivered",
    ),
    true,
  );
  assert.equal(orderActionAllowed(order(), "assigned"), true);
  assert.equal(orderActionAllowed(order(), "delivered"), true);
});
test("picking aggregates ALL in-delivery orders and tracks quantities by item identity", () => {
  const a = order(),
    b = order({
      id: "b",
      order_items: [{ ...a.order_items[0], id: "line2", qty: 3 }],
    }),
    ignored = order({
      status: "assigned",
      order_items: [{ ...a.order_items[0], id: "ignored", qty: 99 }],
    });
  let rows = pickingRows([a, b, ignored], {});
  assert.equal(rows[0].quantity, 5);
  assert.equal(pickingCount(rows, "kinds"), 1);
  assert.equal(pickingCount(rows, "units"), 5);
  const packed = markPrepared(rows[0], {}, true);
  rows = pickingRows([a, b], packed);
  assert.equal(pickingCount(rows, "units"), 0);
  const increased = order({ order_items: [{ ...a.order_items[0], qty: 4 }] });
  assert.equal(pickingCount(pickingRows([increased, b], packed), "units"), 2);
  const fresh = order({
    id: "fresh",
    order_items: [{ ...a.order_items[0], id: "fresh-line" }],
  });
  assert.equal(pickingCount(pickingRows([fresh], packed), "units"), 2);
  const changedProduct = order({
    order_items: [{ ...a.order_items[0], product_id: "p2" }],
  });
  assert.equal(pickingCount(pickingRows([changedProduct], packed), "units"), 2);
  assert.equal(pickingRows([order({ status: "delivered" })], packed).length, 0);
  assert.deepEqual(markPrepared(rows[0], packed, false), {});
});
test("offline lease fails closed on account switch, expiration, tampered clock, inactive captain", () => {
  const now = Date.parse("2026-11-28T10:00:00Z");
  const s = {
    owner: "u1",
    captain: { active: true },
    savedAt: now,
    tokenUntil: now + 3600000,
    subscription: {
      schema: 1,
      allowed: true,
      configured: true,
      checked_at: new Date(now).toISOString(),
      expires_at: new Date(now + 7200000).toISOString(),
    },
  } as Snapshot;
  assert.equal(readableOffline(s, "u1", now + 1000), true);
  assert.equal(readableOffline(s, "u2", now + 1000), false);
  assert.equal(readableOffline(s, "u1", now - 1), false);
  assert.equal(readableOffline(s, "u1", now + 3600000), false);
  assert.equal(readableOffline(s, "u1", now + 1000, 3600000), false);
  assert.equal(
    readableOffline(
      { ...s, captain: { ...s.captain, active: false } },
      "u1",
      now,
    ),
    false,
  );
  assert.equal(
    readableOffline(
      { ...s, subscription: { ...s.subscription, allowed: false } },
      "u1",
      now,
    ),
    false,
  );
  assert.equal(
    readableOffline(
      {
        ...s,
        subscription: {
          ...s.subscription,
          expires_at: new Date(now + 500).toISOString(),
        },
      },
      "u1",
      now + 501,
    ),
    false,
  );
  assert.equal(
    readableOffline(
      {
        ...s,
        tokenUntil: now + 86400000,
        subscription: { ...s.subscription, configured: false },
      },
      "u1",
      now + 4 * 3600000,
    ),
    false,
  );
});
test("preferences reject invalid types and preserve old compact defaults", () => {
  assert.deepEqual(
    normalizePreferences({ motion: "bad", haptics: "true" }),
    defaults,
  );
  assert.equal(
    normalizePreferences({ basketCount: "units", haptics: false }).basketCount,
    "units",
  );
  assert.equal(normalizePreferences({ haptics: false }).haptics, false);
  assert.deepEqual(normalizePreferences(null), defaults);
});
test("the volume-key scan trigger is a saved switch", () => {
  assert.equal(normalizePreferences({ scanVolumeKey: false }).scanVolumeKey, false);
  assert.equal(normalizePreferences({ scanVolumeKey: "no" }).scanVolumeKey, true);
});
test("delivery confirmation can be a swipe, a hold or a tap", () => {
  assert.equal(normalizePreferences({ deliveryHold: "swipe" }).deliveryHold, "swipe");
  assert.equal(normalizePreferences({ deliveryHold: "tap" }).deliveryHold, "tap");
  assert.equal(normalizePreferences({ deliveryHold: "fling" }).deliveryHold, defaults.deliveryHold);
});
test("external map links only allow web URLs", () => {
  assert.equal(mapLink(order({ map_url: "javascript:alert(1)" })), null);
  assert.equal(mapLink(order({ map_url: "file:///secret" })), null);
  assert.match(mapLink(order()) || "", /^https:\/\/www.google.com\/maps/);
});
test("APK feed enforces package, version, compatible device, immutable path, digest and trusted host", () => {
  const hash = "a".repeat(64),
    origin = "https://applications.nature-care.net",
    r = {
      packageName: "net.naturecare.delivery.captain",
      versionName: "2.0.1",
      versionCode: 20001,
      minSdk: 24,
      size: 50000,
      sha256: hash,
      notes: "إصلاح",
      url: `${origin}/downloads/releases/2.0.1/${hash}/delivery-captain.apk`,
    },
    manifest = (p = {}) => ({
      schema: 1,
      sourceCommit: "b".repeat(40),
      apps: { captain: { ...r, ...p } },
    });
  assert.deepEqual(releaseFromManifest(manifest(), 20000, 35, [origin]), r);
  for (const patch of [
    { packageName: "other" },
    { versionCode: 20000 },
    { minSdk: 36 },
    { sha256: "bad" },
    { size: 0 },
    { size: 101 * 1024 * 1024 },
    { url: r.url + "?redirect=evil" },
    { url: r.url.replace(origin, "https://evil.test") },
    { url: origin + "/downloads/latest.apk" },
  ])
    assert.equal(
      releaseFromManifest(manifest(patch), 20000, 35, [origin]),
      null,
    );
});

test("startup finds an update without waiting for a blocked feed, and distinguishes offline from current", async () => {
  const origin = "https://naturecare-operations.netlify.app";
  const feeds = [`${origin}/downloads/latest.json`, "https://raw.githubusercontent.com/release"];
  const hash = "a".repeat(64);
  const candidate = {
    packageName: "net.naturecare.delivery.captain",
    versionName: "2.1.1",
    versionCode: 20101,
    minSdk: 24,
    size: 50000,
    sha256: hash,
    notes: "تنبيه التحديث",
    url: `${origin}/downloads/releases/2.1.1/${hash}/delivery-captain.apk`,
  };
  const manifest = { schema: 1, sourceCommit: "b".repeat(40), apps: { captain: candidate } };
  let aborted = false;
  const alternate: typeof fetch = (url, request) => {
    if (url === feeds[0]) return Promise.resolve(Response.json(manifest));
    return new Promise((_, reject) => {
      request?.signal?.addEventListener("abort", () => {
        aborted = true;
        reject(new Error("aborted"));
      });
    });
  };
  assert.deepEqual(await checkReleaseFeeds(feeds, 20001, 35, [origin], alternate), candidate);
  assert.equal(aborted, true);
  const current: typeof fetch = async (url) =>
    url === feeds[0] ? new Response(null, { status: 404 }) : Response.json(manifest);
  assert.equal(await checkReleaseFeeds(feeds, 20101, 35, [origin], current), null);
  assert.equal(await checkReleaseFeeds(feeds, 20001, 23, [origin], current), null);
  await assert.rejects(
    checkReleaseFeeds(feeds, 20001, 35, [origin], async () => new Response(null, { status: 404 })),
    /تعذّر البحث عن تحديث/,
  );
});

test("leaving delivery invalidates preparation before a later return", () => {
  const active = order();
  const packed = markPrepared(pickingRows([active], {})[0], {}, true);
  const cleared = reconcilePrepared([order({ status: "delivered" })], packed);
  assert.deepEqual(cleared, {});
  assert.equal(pickingCount(pickingRows([active], cleared), "units"), 2);
});

test("reopening a cached session retains elapsed time when the device clock moves back", () => {
  const savedAt = Date.parse("2026-11-28T10:00:00Z");
  const clock = leaseClock(savedAt, savedAt + 10 * 60000, 100);
  const s = {
    owner: "u1",
    captain: { active: true },
    savedAt,
    tokenUntil: savedAt + 3600000,
    subscription: {
      schema: 1,
      allowed: true,
      configured: false,
      checked_at: new Date(savedAt).toISOString(),
    },
  } as Snapshot;
  assert.equal(
    readableOffline(s, "u1", savedAt + 1000, leaseAge(clock, 100 + 50 * 60000)),
    false,
  );
});

test("personal purchases preserve sale value and always communicate zero cash collection", () => {
 const personal=order({order_source:"personal_wallet"});
 assert.equal(cashDue(personal),0);assert.equal(cashDue(order()),65000);
 assert.match(decodeURIComponent(whatsapp(personal,"سامي","NatureCare","ل.س","963")),/مدفوع من الرصيد/);
 assert.equal(orderActionAllowed({...personal,fulfillment_warehouse_id:null},"delivered"),false);
 assert.equal(orderActionAllowed({...personal,status:"cancelled"},"assigned"),false);
});

test("3.5.5: a wallet-paid order shares and confirms zero cash; wallet fees are never counted as cash payments", () => {
  const personal = order({ order_source: "personal_wallet" });
  assert.equal(walletPaid(personal), true);
  assert.equal(walletPaid(order()), false);
  const shared = orderShareText(personal, "ل.س");
  assert.match(shared, /المطلوب: 0\sل\.س/u);
  assert.match(shared, /مدفوع من الرصيد شاملاً التوصيل؛ لا تحصيل نقدي/);
  assert.doesNotMatch(shared, /65,000/);
  assert.match(orderShareText(order(), "ل.س"), /المطلوب: 65,000\sل\.س$/u);
  const payments = [
    { id: "p1", amount: 50000, created_at: "2026-12-01T10:00:00Z", kind: "payment" as const },
    { id: "p2", amount: 7, created_at: "2026-12-01T11:00:00Z", kind: "wallet_fee" as const, wallet_order_id: "o1" },
    { id: "p3", amount: 300, created_at: "2026-12-01T12:00:00Z" },
  ];
  assert.deepEqual(payments.map(walletFee), [false, true, false]);
  assert.equal(cashPaid({ paid_total: 50300, wallet_fees_total: 7 }, payments), 50300, "split server: paid_total is cash only");
  assert.equal(cashPaid({ paid_total: 50307 }, payments), 50300, "older server: fees are taken out of paid_total");
});

test("3.5.5: the ledger offers wallet order fees as a filter with a delivery icon, not the reversal fallback", () => {
  assert.ok(ledgerKinds.some(([k, label]) => k === "wallet_delivery_fee" && label.includes("الرصيد")));
  assert.equal(ledgerIcon("wallet_delivery_fee"), "truck");
  assert.equal(ledgerIcon("payment_reversal"), "undo");
  assert.equal(ledgerIcon("admin_payment"), "wallet");
});

test("cancelling an order and «other» need a written note; the other statuses do not", () => {
  assert.deepEqual(
    (["assigned", "in_delivery", "no_answer", "closed", "other", "cancelled", "delivered"] as const).filter(statusNoteRequired),
    ["other", "cancelled"],
  );
});

test("an attempt at a closed address reads «العنوان مغلق», and closed is the customer's phone", () => {
  assert.deepEqual(statusLook({ status: "no_answer", attempt_result: "address_closed" }), { label: "العنوان مغلق", tone: "warning", icon: "door" });
  assert.equal(statusLook({ status: "no_answer", attempt_result: "no_answer" }).label, "لم يتم الرد");
  assert.equal(statusLook({ status: "closed", attempt_result: "phone_off" }).label, "الهاتف مغلق");
  assert.equal(statusLook({ status: "closed" }).label, "الهاتف مغلق", "an order closed before attempts had results");
  assert.equal(statusLook({ status: "in_delivery" }).label, "قيد التوصيل");
});
