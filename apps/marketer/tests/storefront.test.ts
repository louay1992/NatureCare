import assert from "node:assert/strict";
import test from "node:test";
import type { Catalog, Order, Product } from "../src/live/model.ts";
import { catalogueResults, defaultFilters, priceBound } from "../src/live/storefront/catalogue.ts";
import { productMedia, sphereRatio, wrapFrame } from "../src/live/storefront/media.ts";
import { newerRelease } from "../src/live/updates/releases.ts";
import { readHomeCards } from "../src/live/storefront/homeCards.ts";
import { deliveredCustomers, deliveredPoints, deliveredProfit, latestOrderMoment, orderMoment, orderReturns, profitRate, recentOrders } from "../src/live/storefront/orderHistory.ts";
import { trackingFromOrders } from "../src/live/storefront/orderTracking.ts";
import { decodeHomeLayout, deliveredSales } from "../src/live/storefront/personalHome.ts";
import { pickupMoment, walletRecords, type WalletStatement } from "../src/live/storefront/walletRecords.ts";
import { customerPriceRange, profitChoices, purchasePreview } from "../src/live/storefront/pricing.ts";
import { readAppearance } from "../src/design/appearance.ts";
import { readStorefrontOptions } from "../src/live/storefront/preferences.ts";

const catalogue: Catalog = {
  categories: [],
  provinces: [],
  areas: [],
  products: [
    { id: "cream", name: "كِريم عناية", category_id: "face", description: "فيتامين أ", price: 45000, max_profit: 5000, max_order_qty: 2, media: [] },
    { id: "shampoo", name: "شامبو بالأعشاب", category_id: "hair", description: "عناية للشعر", price: 30000, max_profit: 15000, max_order_qty: null, media: [] },
    { id: "serum", name: "سيروم", category_id: "face", description: "فيتامين سي", price: 80000, max_profit: 5000, max_order_qty: 4, media: [] },
  ],
};
const favorites = new Set(["cream", "shampoo"]);

test("the customer preview counts quantity, treats zero as saved and rejects incomplete or out-of-range profit", () => {
  const product = catalogue.products[0];
  assert.deepEqual(purchasePreview(product, 2, "٠"), {
    line: { product_id: "cream", qty: 2, profit: 0 }, unit: 45000, total: 90000, problem: "",
  });
  assert.equal(purchasePreview(product, 1, "۲٬۵۰۰٫۲۵").total, 47500.25);
  assert.equal(purchasePreview(product, 2, "5000").total, 100000);
  for (const value of ["", "  ", "5e3", "0x10", "٤٫١٢٣", "0.", "-1", "٥٠٠٠٫٠١", "5,00"]) {
    const quote = purchasePreview(product, 1, value);
    assert.equal(quote.total, undefined, value);
    assert.ok(quote.problem, value);
  }
  assert.match(purchasePreview(product, 3, "2500").problem, /الكمية/);
  assert.equal(customerPriceRange(product), "\u202A45,000 – 50,000\u202C ل.س");
  assert.equal(customerPriceRange({ ...product, max_profit: 0 }), "45,000 ل.س");
  assert.deepEqual(profitChoices(5000, 0).map(({ amount }) => amount), [0, 2500, 5000, 0]);
  assert.equal(profitChoices(5000, 5001).find((choice) => choice.key === "saved")?.disabled, true);
  assert.equal(profitChoices(1.01)[1].amount, 0.51);
  assert.equal(profitChoices(0.29)[1].amount, 0.15);
});

test("new installs use customer prices while saved choices and current navigation survive upgrades", () => {
  const defaults = {
    liveTracking: true, trackingProfit: false, trackingNotes: false,
    priceDisplay: "customer", accountCard: { style: "wallet", balance: true, held: true, points: true, expected: false }, accountLayout: "profile", pausePromotions: false, pickup: { mode: "last" },
    homeTaskKinds: ["pricing", "followup", "pickup", "points"], homePickupShortcut: false, autofillFromBalance: false,
    haptics: true, navSwipe: true,
    orderDensity: "compact", categoryLayout: "grid", tabMode: "original", transition: "fade", cartIcon: "bag", rewardsLayout: "cards", investLayout: "cards", sound: "full", soundStyle: "zumurrud",
    homeMotion: { transition: "leaf", roll: "polished", drum: true },
  };
  assert.deepEqual(readStorefrontOptions(), defaults);
  assert.equal(readStorefrontOptions({ orderDensity: "detailed" }).orderDensity, "detailed");
  assert.equal(readStorefrontOptions({ priceDisplay: "piece" }).priceDisplay, "piece");
  assert.deepEqual(readStorefrontOptions({ priceDisplay: "customer", pausePromotions: true }),
    { ...defaults, priceDisplay: "customer", pausePromotions: true });
  assert.deepEqual(readStorefrontOptions({ accountLayout: "shortcuts", tabMode: "compact", pickup: { mode: "fixed", area: "known" } }),
    { ...defaults, accountLayout: "shortcuts", tabMode: "compact", pickup: { mode: "fixed", area: "known" } });
  assert.deepEqual(readStorefrontOptions({ haptics: false, navSwipe: false }), { ...defaults, haptics: false, navSwipe: false });
});

test("home task preferences preserve hidden selections and reject unknown task kinds", () => {
  assert.deepEqual(readStorefrontOptions({ homeTaskKinds: [] }).homeTaskKinds, []);
  assert.deepEqual(readStorefrontOptions({ homeTaskKinds: ["pickup", "pricing", "pickup"] }).homeTaskKinds, ["pickup", "pricing"]);
  assert.equal(readStorefrontOptions({ homePickupShortcut: true }).homePickupShortcut, true);
  assert.equal(readStorefrontOptions({ autofillFromBalance: true }).autofillFromBalance, true);
});

test("catalogue search folds Arabic spelling and combines price/category/favorites without changing admin order", () => {
  const search = (category: string, query: string, filters = defaultFilters, sort: "default" | "low" = "default") =>
    catalogueResults(catalogue, category, query, filters, sort, favorites).map(({ id }) => id);
  assert.deepEqual(search("", "الاعشاب عنايه"), ["shampoo"]);
  assert.deepEqual(search("face", "", { onlyFavorites: true, minimum: 45000, maximum: 45000 }), ["cream"]);
  assert.deepEqual(search("", "", defaultFilters, "low"), ["shampoo", "cream", "serum"]);
  assert.deepEqual(search("", ""), ["cream", "shampoo", "serum"]);
  assert.equal(priceBound("٥٠٠٠٠٫٢٥"), 50000.25);
  assert.equal(priceBound(""), undefined);
  assert.throws(() => priceBound("5e4"));
});

test("a spin uses the supplied sequence and the gallery rejects unusable media", () => {
  const frames = Array.from({ length: 8 }, (_, i) => `https://assets.example/${i}.jpg`);
  const product: Pick<Product, "media"> = {
    media: [
      { kind: "image", url: "https://assets.example/cover.jpg" },
      { kind: "spin360", url: "", frames },
      { kind: "spin360", url: "", frames: [frames[0]] },
      { kind: "panorama", url: "https://assets.example/sphere.jpg" },
      { kind: "video", url: "http://assets.example/film.mp4" },
    ],
  };
  assert.deepEqual(productMedia(product).map(({ kind }) => kind), ["image", "spin360", "panorama"]);
  assert.equal(wrapFrame(-1, frames.length), 7);
  assert.equal(wrapFrame(8, frames.length), 0);
  assert.equal(sphereRatio(4096, 2048), true);
  assert.equal(sphereRatio(4096, 1200), false);
});

test("published slide data keeps valid links and skips unsafe links or duplicate cards", () => {
  const card = { id: "00000000-0000-4000-8000-000000000001", name: "عناية",
    image_url: "https://assets.example/card.jpg", target_type: "section", target_value: "cart" };
  const other = "00000000-0000-4000-8000-000000000002";
  const readable = readHomeCards([card, card, { ...card, id: other, target_type: "web", target_value: "https://user@other.example" },
    { ...card, id: other, image_url: "http://assets.example/card.jpg" }]);
  assert.deepEqual(readable.map((entry) => entry.destination), [{ type: "section", value: "cart" }]);
});

test("status dates govern sorting and a customer's own delivery unlocks the full history", () => {
  const first: Order = { id: "a", order_no: 1, status: "delivered", customer_phone: "0933000001",
    customer_name: "عميلة", customer_address: "عنوان", items_total: 100, total: 110, delivery_fee: 10,
    created_at: "2026-11-01T08:00:00Z", delivered_at: "2026-11-06T08:00:00Z", status_at: "2026-11-06T08:00:00Z",
    assignment_reason: null, items: [{ name: "كريم", qty: 2, unit_price: 50, profit: 8, points_per_unit: 3 }],
  };
  const cancelled = { ...first, id: "b", order_no: 2, status: "cancelled", customer_phone: "+963933000001",
    created_at: "2026-11-03T08:00:00Z", delivered_at: null, status_at: "2026-11-04T08:00:00Z" };
  const pending = { ...first, id: "c", order_no: 3, status: "new", customer_phone: "0933000002", delivered_at: null };
  assert.equal(orderMoment(cancelled).date, cancelled.status_at);
  assert.deepEqual(recentOrders([cancelled, first]).map(({ id }) => id), ["a", "b"]);
  assert.equal(deliveredPoints(first), 6);
  assert.equal(deliveredPoints(cancelled), undefined);
  assert.equal(profitRate(first), 16);
  assert.deepEqual(deliveredCustomers([pending, cancelled, first]).map(({ phone, orders }) =>
    [phone, orders.map(({ id }) => id)]), [["0933000001", ["a", "b"]]]);
  const sales = deliveredSales([pending, cancelled, { ...first, delivered_at: "2026-11-06T21:15:00Z" }], new Date("2026-11-07T14:00:00Z"));
  assert.deepEqual(sales.days[6], { key: "2026-11-07", orders: 1, sales: 100 });
  assert.equal(sales.deliveredThisMonth, 1);
});

test("wallet filters use confirmed payment status without counting a hold twice", () => {
  const statement: WalletStatement = {
    balance: -7, held: 10, settings: { enabled: true, min: 1, note: "" },
    entries: [{ id: 1, kind: "withdrawal", amount: -10, at: "2026-11-01T12:00Z" },
      { id: 2, kind: "deposit", amount: 4, at: "2026-11-01T13:00Z" }],
    withdrawals: [{ id: "one", amount: 10, status: "pending", requested_at: "2026-11-01T12:00Z" }],
  };
  assert.deepEqual(walletRecords(statement, "withdrawals").map((entry) => [entry.amount, entry.state]), [[10, "قيد المراجعة"]]);
  assert.equal(walletRecords(statement, "deposits")[0].amount, 4);
  assert.deepEqual(decodeHomeLayout({ cards: ["goal", "unknown", "goal", "orders"], goal: 6 }), { cards: ["goal", "orders"], goal: 6, smart: true });
  assert.equal(decodeHomeLayout({ cards: ["points", "deals"], goal: null, smart: false }).smart, false);
  assert.deepEqual(decodeHomeLayout({ cards: ["points", "deals", "invest"] }).cards, ["points", "deals", "invest"]);
});

function release(version: string) {
  const filename = `NatureCare-Marketer-${version}.apk`;
  return {
    tag_name: `marketer-v${version}`,
    draft: false,
    prerelease: false,
    assets: [{
      name: filename,
      state: "uploaded",
      size: 93_000_000,
      browser_download_url: `https://github.com/louay1992/NatureCare/releases/download/marketer-v${version}/${filename}`,
      digest: "sha256:" + "f".repeat(64),
    }],
  };
}

test("APK updater chooses the newest complete public marketer release and never downgrades", () => {
  const wrong = release("1.5.0");
  wrong.assets[0].browser_download_url = "https://elsewhere.example/app.apk";
  const corrupt = release("1.6.0");
  corrupt.assets[0].digest = "md5:5";
  const releases = [wrong, corrupt, release("1.3.2"), release("1.2.0"), { ...release("1.4.0"), draft: true },
    { ...release("2.0.0"), prerelease: true }, { ...release("3.0.0"), tag_name: "captain-v3.0.0" }, release("1.100.1")];
  assert.deepEqual(newerRelease(releases, 10100), { version: "1.3.2", code: 10302, size: 93_000_000, sha256: "f".repeat(64) });
  assert.equal(newerRelease(releases, 10302), null);
  assert.throws(() => newerRelease({ message: "rate limited" }, 10100));
});

test("contact links: a call for any number, WhatsApp only for a Syrian mobile, with an order greeting", async () => {
  const { callLink, whatsappLink, orderMessage } = await import("../src/live/storefront/contact.ts");
  assert.equal(callLink("0933 111 222"), "tel:0933111222");
  assert.equal(whatsappLink("0933111222"), "https://wa.me/963933111222");
  assert.equal(whatsappLink("+963 933 111 222"), "https://wa.me/963933111222");
  assert.equal(whatsappLink("011 222 3333"), undefined, "a landline gets no WhatsApp link");
  assert.equal(callLink("12"), undefined);
  const link = whatsappLink("0933111222", orderMessage("ريم", 1205))!;
  assert.match(decodeURIComponent(link.split("?text=")[1]), /ريم.*1205/);
});


test("appearance upgrades retain an old theme and accept a single serialized preferences object", () => {
  // The icon style (3 December 2026) reads as classic for everything saved before it existed.
  assert.deepEqual(readAppearance("rose"), { theme: "rose", textSize: "normal", corners: "soft", icons: "classic" });
  const saved = { theme: "night", textSize: "larger", corners: "crisp" };
  assert.deepEqual(readAppearance(saved), { ...saved, icons: "classic" });
  assert.deepEqual(readAppearance(JSON.stringify(saved)), { ...saved, icons: "classic" });
  assert.deepEqual(readAppearance({ ...saved, icons: "animated" }), { ...saved, icons: "animated" });
  assert.deepEqual(readAppearance({ theme: "unknown", textSize: "x", corners: null }),
    { theme: "nature", textSize: "normal", corners: "soft", icons: "classic" });
});


test("compact order dates use the status time and label creation fallback truthfully", () => {
  const order = { status: "in_delivery", created_at: "2026-11-01T09:00:00Z", status_at: "2026-12-01T09:00:00Z" } as Order;
  assert.deepEqual(latestOrderMoment(order), { label: "آخر حالة", date: order.status_at });
  assert.deepEqual(latestOrderMoment({ ...order, status_at: null }), { label: "إنشاء الطلب", date: order.created_at });
  assert.deepEqual(latestOrderMoment({ ...order, status: "delivered", status_at: null, delivered_at: null }), { label: "إنشاء الطلب", date: order.created_at });
});
test("payout cards and period filters use the latest real event rather than request creation", () => {
  const payout = { id: "p", status: "paid", amount: 100, requested_at: "2026-11-01T08:00:00Z", stage_at: "2026-11-02T08:00:00Z", decided_at: "2026-11-03T08:00:00Z" };
  assert.equal(pickupMoment(payout), payout.decided_at);
  assert.equal(pickupMoment({ ...payout, events: [{ kind: "edited", at: "2026-11-04T08:00:00Z" }] }), "2026-11-04T08:00:00Z");
  assert.equal(pickupMoment({ ...payout, decided_at: "invalid", stage_at: undefined }), payout.requested_at);
});

test("a partial return keeps the order delivered and counts only the kept pieces", () => {
  const order: Order = { id: "r", order_no: 7, status: "delivered", customer_phone: "0933000001",
    customer_name: "عميلة", customer_address: "عنوان", items_total: 200, total: 210, delivery_fee: 10,
    created_at: "2026-11-01T08:00:00Z", delivered_at: "2026-11-06T08:00:00Z", status_at: "2026-11-06T08:00:00Z",
    assignment_reason: null, items: [
      { name: "كريم", qty: 3, returned_qty: 2, unit_price: 50, profit: 8, points_per_unit: 3 },
      { name: "زيت", qty: 1, returned_qty: 0, unit_price: 50, profit: 6, points_per_unit: 2 },
    ],
    refunded_total: 100,
    returns: [
      { id: "a", at: "2026-11-07T08:00:00Z", pieces: 1, items: [{ name: "كريم", qty: 1 }], profit: 8, points: 3 },
      { id: "b", at: "2026-11-08T08:00:00Z", pieces: 1, items: [{ name: "كريم", qty: 1 }], profit: 8, points: 3 },
    ],
  };
  assert.deepEqual(orderReturns(order), { pieces: 2, value: 100, profit: 16, points: 6, kept: 2, receipts: order.returns });
  assert.equal(deliveredProfit(order), 14, "30 recorded less the 16 reversed");
  assert.equal(deliveredPoints(order), 5, "the two kept pieces only");
  assert.equal(profitRate(order), 14, "kept profit over the kept goods");
  const sales = deliveredSales([order], new Date("2026-11-07T14:00:00Z"));
  assert.equal(sales.days.find((d) => d.key === "2026-11-06")?.sales, 100, "the refunded value leaves the day's sales");
  assert.equal(trackingFromOrders([order])[0].profit, 14);
  // An older server sends none of the return fields: nothing changes.
  const plain: Order = { ...order, refunded_total: undefined, returns: undefined, items: order.items.map(({ returned_qty, ...item }) => item) };
  assert.equal(orderReturns(plain), undefined);
  assert.equal(deliveredProfit(plain), 30);
  assert.equal(deliveredPoints(plain), 11);
});
