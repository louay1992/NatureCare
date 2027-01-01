// «أعد الطلب» in a real browser (phase 4; acceptance A25), on the isolated local server (scripts/customer-store-local.cjs:
// the real migration chain, synthetic data). Muna's delivered order is from Rana's store, where the rose is dearer now and
// the oil is no longer sold: the comparison shows both before anything is created; confirming at today's prices gives a
// new order with a new number, and the old one stays as it was. «تعديل السلة» puts today's lines in her cart. Then the
// states: offline, a server fault (never the wifi-off icon), nothing left, paused intake, a paused store; and the same fix on «طلباتي»
// and the order screen. Screenshots at 320, 390, 768 and 1280 px go to $SHOTS (if set). A group of its own beside
// store.e2e.cjs and orders.e2e.cjs (customer-check.yml's journeys matrix).
//
//   (cd apps/customer && ./scripts/export-local.sh) && node --test apps/customer/e2e/reorder.e2e.cjs
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const path = require("node:path");
const fs = require("node:fs");
const { chromium } = require("playwright");
const { add, firstAddress } = require("./steps.cjs");

const ROOT = path.resolve(__dirname, "../../..");
const PORT = Number(process.env.PORT || 8787);
const BASE = `http://127.0.0.1:${PORT}`;
const SHOTS = process.env.SHOTS;
const ROSE = "00000000-0000-4000-8000-000000000001";
const OIL = "00000000-0000-4000-8000-000000000004";
let server, ready, browser, muna;

before(async () => {
  server = spawn(process.execPath, [path.join(ROOT, "scripts/customer-store-local.cjs"), "--port", String(PORT)], { stdio: ["ignore", "pipe", "inherit"] });
  ready = await new Promise((resolve, reject) => {
    let out = "";
    server.stdout.on("data", (d) => { out += d; const line = out.split("\n").find((l) => l.startsWith("{")); if (line) resolve(JSON.parse(line)); });
    server.on("exit", (code) => reject(new Error(`server exited ${code}`)));
  });
  browser = await chromium.launch(process.env.CI ? {} : { executablePath: process.env.BROWSER_BINARY || "/opt/pw-browsers/chromium" });
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
});
after(async () => { await browser?.close(); server?.kill(); });

async function phone(width = 390, height = 844, extra = {}) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, isMobile: width < 700, hasTouch: width < 700, locale: "ar-SY", ...extra });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  return { context, page, errors };
}
const id = (page, testId) => page.getByTestId(testId);
const cards = (page) => page.locator('[data-testid^="order-card-"]');
const arDigits = (n) => String(n).replace(/[0-9]/g, (d) => "٠١٢٣٤٥٦٧٨٩"[Number(d)]);
const shot = async (page, name) => { if (!SHOTS) return; await page.waitForTimeout(500); await page.screenshot({ path: path.join(SHOTS, `${name}.png`) }); };
/** The whole screen, however tall: the viewport grows to the scroller's height for one picture. */
async function fullShot(page, testId, name) {
  if (!SHOTS) return;
  await page.waitForTimeout(500);
  const size = page.viewportSize();
  const extra = await page.evaluate((t) => { const el = document.querySelector(`[data-testid="${t}"]`); return el.scrollHeight - el.clientHeight; }, testId);
  await page.setViewportSize({ width: size.width, height: size.height + Math.max(0, extra) });
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`) });
  await page.setViewportSize(size);
}

async function signIn(page, number) {
  await id(page, "sign-in-phone").fill(number);
  await id(page, "sign-in-send").click();
  const demo = (await id(page, "sign-in-demo").innerText()).match(/\d{6}/)[0];
  await page.keyboard.type(demo);
  await id(page, "sign-in").waitFor({ state: "detached", timeout: 15000 });
}

test("a delivered order → «أعد الطلب» → a dearer line and a missing one before anything is created → confirm at today's prices → a new order; the old one as it was", async () => {
  const { context, page, errors } = await phone();
  const { order, phone: number, order_no } = ready.reorder;
  await page.goto(`${BASE}/orders/${order}`);
  await id(page, "order-sign-in").click();
  await signIn(page, number);
  await id(page, "order-receipt").waitFor();
  const oldReceipt = await id(page, "order-receipt").innerText();
  assert.match(oldReceipt, /زيت الأرغان/);
  // A finished order offers the same order again, within thumb reach; her store stays a quieter way beside it.
  const box = await id(page, "order-reorder").boundingBox();
  assert.ok(box && box.y + box.height <= 844, "«أعد الطلب» is on screen");
  assert.equal(await id(page, "order-shop").getAttribute("aria-label"), "تسوّق من معرض رنا");
  await id(page, "order-reorder").click();
  await page.waitForURL(`${BASE}/orders/${order}/reorder`);
  await id(page, "reorder-lines").waitFor();

  assert.equal(await id(page, "reorder-headline").innerText(), "ارتفع سعر منتج واحد، ومنتج واحد غير متاح الآن. لن يُسجَّل طلب قبل أن تؤكد.");
  // The rose: then and now, and its move in words beside its icon.
  assert.match(await id(page, `reorder-line-${ROSE}`).innerText(), /كريم الورد[\s\S]*كان ٢ × ١١٥\sل\.س[\s\S]*اليوم ٢ × ١١٩\sل\.س[\s\S]*ارتفع السعر/);
  assert.equal(await id(page, `reorder-line-${ROSE}`).getAttribute("aria-label"), "كريم الورد المرطّب · أحمر، قطعتان، كان ٢٣٠\u00a0ل.س، اليوم ٢٣٨\u00a0ل.س، ارتفع السعر");
  // The oil is said, with its reason, apart: not added, not swapped.
  assert.match(await id(page, "reorder-missing").innerText(), /لن يدخل الطلب الجديد[\s\S]*لم تُضف ولم تُستبدل[\s\S]*زيت الأرغان النقي[\s\S]*لم يعد في المعرض/);
  assert.match(await id(page, "reorder-total-total").getAttribute("aria-label"), /الإجمالي: في طلبك السابق .* واليوم ٢٤٥\sل\.س/);
  // Lower only because the oil does not come: said so, and the prices of what comes are compared on their own.
  assert.equal(await id(page, "reorder-difference").innerText(), "الإجمالي أقل لأن منتجاً واحداً لن يدخل الطلب الجديد. أسعار ما يدخله أكثر بـ ٨\u00a0ل.س.");
  assert.match(await id(page, "reorder-area").innerText(), /إلى أين يصل[\s\S]*Mazza/);
  await shot(page, "390-reorder");
  await fullShot(page, "reorder", "390-reorder-full");

  // Nothing was ordered by looking: her list still has the one order.
  await page.goto(`${BASE}/orders`);
  await cards(page).first().waitFor();
  assert.equal(await cards(page).count(), 1);

  // Confirm at today's prices: the confirmation opens with these lines, this quote and her old recipient and address.
  await page.goto(`${BASE}/orders/${order}/reorder`);
  await id(page, "reorder-confirm").click();
  await page.waitForURL(`${BASE}/s/${ready.stores.rana}/checkout?reorder=${order}`);
  await id(page, "checkout-summary").waitFor();
  assert.match(await id(page, "checkout-summary").innerText(), /كريم الورد المرطّب · أحمر × 2[\s\S]*٢٣٨\sل\.س/);
  assert.doesNotMatch(await id(page, "checkout-summary").innerText(), /زيت/);
  assert.match(await id(page, "checkout-total").innerText(), /٢٤٥/);
  assert.equal(await id(page, "checkout-name").inputValue(), ready.reorder.name);
  assert.match(await id(page, "checkout-address").inputValue(), /أوتستراد المزة/);
  await shot(page, "390-reorder-checkout");
  await id(page, "checkout-confirm").click();
  await id(page, "checkout-done").waitFor();
  const done = await id(page, "checkout-done").innerText();
  const no = done.match(/رقم الطلب ([٠-٩]+)/)[1];
  assert.notEqual(no, arDigits(order_no), "a new order, with a new number");
  // The store's name reads after the verb, whatever it starts with (never «تتابع معرض …»).
  assert.equal(await id(page, "checkout-done-follows").innerText(), "يتابع طلبك معرض رنا، ويتصل بك مسؤول التوصيل قبل الوصول. الدفع عند الاستلام.");
  await shot(page, "390-reorder-done");
  // «العودة إلى المعرض» goes to the store, in place of the confirmation; Back from there lands on the comparison, which
  // says the order is in and leads to it, before any second one.
  await id(page, "checkout-done-back").click();
  await page.waitForURL(`${BASE}/s/${ready.stores.rana}`);
  await page.goBack();
  await page.waitForURL(`${BASE}/orders/${order}/reorder`);
  await id(page, "reorder-placed").waitFor();
  assert.match(await id(page, "reorder-placed").innerText(), new RegExp(`طلبك رقم ${no}`));
  assert.match(await id(page, "reorder-confirm").innerText(), /اطلبه مرة أخرى/);
  await shot(page, "390-reorder-placed");
  await id(page, "reorder-placed-open").click();
  await id(page, "order-hero").waitFor();
  assert.match(await id(page, "order-items").innerText(), /كريم الورد[\s\S]*٢ × ١١٩\sل\.س/);
  assert.doesNotMatch(await id(page, "order-items").innerText(), /زيت/);

  // The old order is as it was.
  await page.goto(`${BASE}/orders/${order}`);
  await id(page, "order-receipt").waitFor();
  assert.equal(await id(page, "order-receipt").innerText(), oldReceipt);
  // Her list (first from what the device kept, then read afresh) holds both orders.
  await page.goto(`${BASE}/orders`);
  await page.waitForFunction(() => document.querySelectorAll('[data-testid^="order-card-"]').length === 2, null, { timeout: 10000 });
  muna = await context.storageState();
  assert.deepEqual(errors, []);
  await context.close();
});

test("«تعديل السلة» puts today's lines in her cart; every width from 320 to a wide desktop", async () => {
  assert.ok(muna, "the first journey signed in");
  const { order } = ready.reorder;
  {
    const { context, page, errors } = await phone(390, 844, { storageState: muna });
    await page.goto(`${BASE}/orders/${order}/reorder`);
    await id(page, "reorder-cart").click();
    await page.waitForURL(`${BASE}/s/${ready.stores.rana}?cart`);
    await id(page, "cart-sheet").waitFor();
    const line = id(page, `cart-line-${ROSE}:${ROSE}`);
    await line.waitFor();
    assert.match(await line.innerText(), /كريم الورد/);
    assert.equal(await id(page, `cart-line-${OIL}:`).count(), 0, "the oil, no longer sold, is not put in");
    await shot(page, "390-reorder-cart");
    assert.deepEqual(errors, []);
    await context.close();
  }
  for (const [w, h] of [[320, 640], [390, 844], [768, 1024], [1280, 900]]) {
    const { context, page, errors } = await phone(w, h, { storageState: muna, reducedMotion: w >= 768 ? "reduce" : "no-preference" });
    await page.goto(`${BASE}/orders/${order}/reorder`);
    await id(page, "reorder-lines").waitFor();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflow <= 0, `${w}: no sideways scroll`);
    const confirm = await id(page, "reorder-confirm").boundingBox();
    assert.ok(confirm && confirm.y + confirm.height <= h, `${w}: the confirmation is on screen`);
    await shot(page, `${w}-reorder`);
    await fullShot(page, "reorder", `${w}-reorder-full`);
    assert.deepEqual(errors, []);
    await context.close();
  }
});

test("offline, a server fault, nothing left and a paused store: each says what it is, and the wifi-off icon means offline only", async () => {
  const { order } = ready.reorder;
  const { context, page } = await phone(390, 844, { storageState: muna });
  const preview = "**/rest/v1/rpc/customer_reorder_preview";
  const fault = (route) => route.fulfill({ status: 400, json: { code: "P0001", message: "boom", details: null, hint: null } });

  await page.route(preview, (route) => route.abort("internetdisconnected"));
  await page.goto(`${BASE}/orders/${order}/reorder`);
  await id(page, "reorder-failed").waitFor();
  assert.match(await id(page, "reorder-failed").innerText(), /لا اتصال بالإنترنت/);
  assert.equal(await id(page, "reorder-offline-icon").count(), 1);
  await shot(page, "390-reorder-offline");

  await page.unroute(preview);
  await page.route(preview, fault);
  await page.reload();
  await id(page, "reorder-failed").waitFor();
  assert.match(await id(page, "reorder-failed").innerText(), /تعذّر تسعير الطلب/);
  assert.equal(await id(page, "reorder-offline-icon").count(), 0, "a server fault never shows the wifi-off icon");
  assert.equal(await id(page, "reorder-problem-icon").count(), 1);
  // Retry, with the server back: the comparison.
  await page.unroute(preview);
  await id(page, "reorder-retry").click();
  await id(page, "reorder-lines").waitFor();
  await shot(page, "390-reorder-retried");

  const store = { name: "معرض رنا", code: ready.stores.rana, changed: false };
  const area = { then: null, now: null, changed: false };
  await page.route(preview, (route) => route.fulfill({ json: { status: "nothing", area, store, missing: [
    { product_id: ROSE, option_id: ROSE, name: "كريم الورد المرطّب · أحمر", qty: 2, then_unit_price: 115, then_line_total: 230, change: "missing", reason: "unavailable" },
    { product_id: OIL, name: "زيت الأرغان النقي", qty: 2, then_unit_price: 58, then_line_total: 116, change: "missing", reason: "short", available: 1 }] } }));
  await page.reload();
  await id(page, "reorder-nothing").waitFor();
  assert.match(await id(page, "reorder-nothing").innerText(), /لا شيء من هذا الطلب متاح الآن[\s\S]*غير متوفر في منطقتك الآن[\s\S]*المتوفر قطعة واحدة فقط/);
  await shot(page, "390-reorder-nothing");
  await id(page, "reorder-nothing-shop").click();
  await page.waitForURL(`${BASE}/s/${ready.stores.rana}`);

  await page.unroute(preview);
  await page.route(preview, (route) => route.fulfill({ json: { status: "intake_paused", store,
    area: { then: { id: "a1", name: "Mazza", province_id: "p1", province: "Damascus" }, now: { id: "a1", name: "Mazza", province_id: "p1", province: "Damascus" }, changed: false } } }));
  await page.goto(`${BASE}/orders/${order}/reorder`);
  await id(page, "reorder-intake-paused").waitFor();
  assert.match(await id(page, "reorder-intake-paused").innerText(), /الطلبات الجديدة متوقفة مؤقتاً[\s\S]*في Mazza[\s\S]*تتبّع طلباتك/);
  await shot(page, "390-reorder-intake-paused");

  await page.unroute(preview);
  await page.route(preview, (route) => route.fulfill({ json: { status: "paused", store } }));
  await page.goto(`${BASE}/orders/${order}/reorder`);
  await id(page, "reorder-paused").waitFor();
  assert.match(await id(page, "reorder-paused").innerText(), /معرض رنا متوقف مؤقتاً/);
  await shot(page, "390-reorder-paused");
  await page.unroute(preview);

  // «طلباتي» and the order screen, with nothing of them kept on the device: a server fault shows the problem glyph, and
  // only a lost connection shows the wifi-off icon.
  const forget = () => page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("naturecare.customer.orders.")).forEach((k) => localStorage.removeItem(k)));
  const list = "**/rest/v1/rpc/customer_my_orders", view = "**/rest/v1/rpc/customer_order_view";
  await forget();
  await page.route(list, fault);
  await page.goto(`${BASE}/orders`);
  await id(page, "orders-failed").waitFor();
  assert.equal(await id(page, "orders-failed-offline").count(), 0);
  assert.equal(await id(page, "orders-failed-problem").count(), 1);
  await shot(page, "390-orders-server-fault");
  await page.unroute(list);
  await page.route(list, (route) => route.abort("internetdisconnected"));
  await forget();
  await page.reload();
  await id(page, "orders-failed").waitFor();
  assert.equal(await id(page, "orders-failed-offline").count(), 1);
  assert.equal(await id(page, "orders-failed-problem").count(), 0);
  await page.unroute(list);
  await page.route(view, fault);
  await forget();
  await page.goto(`${BASE}/orders/${order}`);
  await id(page, "order-failed").waitFor();
  assert.equal(await id(page, "order-failed-offline").count(), 0);
  assert.equal(await id(page, "order-failed-problem").count(), 1);
  await shot(page, "390-order-server-fault");
  await page.unroute(view);
  await context.close();
});

/** What the database holds, and the administration's changes. */
const admin = async (change = {}) => (await fetch(`${BASE}/local/admin`, { method: "POST", body: JSON.stringify(change) })).json();
const latin = (text) => text.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[٬,]/g, "");
/** Her confirmation of the reorder, priced and ready. */
async function openConfirmation(page) {
  await page.goto(`${BASE}/orders/${ready.reorder.order}/reorder`);
  await id(page, "reorder-confirm").click();
  await id(page, "checkout-confirm").filter({ hasText: "·" }).waitFor();
}
/** The confirmation is sent; it reaches the server or not, and its answer never comes. */
async function loseSend(page, arrives) {
  await page.route("**/rpc/customer_submit_order", async (route) => { if (arrives) await route.fetch(); await route.abort("failed"); }, { times: 1 });
  await id(page, "checkout-confirm").click();
  await id(page, "checkout-sent").waitFor();
}
/** Her own cart's lines, as the store shows them. */
async function cartOf(page) {
  await page.goto(`${BASE}/s/${ready.stores.rana}?cart`);
  await id(page, "cart-sheet").waitFor();
  await page.waitForTimeout(900);
  return page.locator('[data-testid^="cart-line-"]').evaluateAll((all) => all.map((e) => e.dataset.testid).sort());
}

test("a reorder whose answer was lost: asked about first, found once when it arrived, reviewed again when it did not; her cart stays hers", async () => {
  const { context, page, errors } = await phone(390, 844, { storageState: muna });
  const mine = await cartOf(page);
  const { orders } = await admin();
  const sends = [];
  page.on("request", (q) => { if (q.url().endsWith("/rpc/customer_submit_order") && q.method() === "POST") sends.push(q.postDataJSON()); });

  // It never arrived: nothing is ordered by asking, and what goes on is this reorder at the price of now.
  await openConfirmation(page);
  await loseSend(page, false);
  await page.reload();
  await id(page, "checkout-sent").waitFor();
  assert.match(await id(page, "checkout-lost-lines").innerText(), /كريم الورد/);
  await admin({ product: ROSE, price: 120 });
  await id(page, "checkout-recover").click();
  await id(page, "checkout-lost-continue").waitFor();
  assert.deepEqual([await id(page, "checkout-lost-cart").count(), await id(page, "checkout-lost-restore").count()], [0, 0], "her cart is not part of it");
  assert.deepEqual([(await admin()).orders, sends.length], [orders, 1]);
  await shot(page, "390-reorder-never-arrived");
  await id(page, "checkout-lost-continue").click();
  await id(page, "checkout-confirm").filter({ hasText: "·" }).waitFor();
  assert.match(latin(await id(page, "checkout-summary").innerText()), /كريم الورد[\s\S]*282/, "two roses at the price of now");
  assert.match(await id(page, "checkout-address").inputValue(), /أوتستراد المزة/);

  // This one arrives, and she comes back to it from the store's own checkout, not the reorder's.
  await loseSend(page, true);
  assert.notEqual(sends[0].p_request, sends[1].p_request);
  assert.deepEqual(await cartOf(page), mine);
  await page.goto(`${BASE}/s/${ready.stores.rana}/checkout`);
  await id(page, "checkout-recover").click();
  await id(page, "checkout-done").waitFor();
  assert.equal(await id(page, "checkout-done-left").count(), 0);
  await page.waitForTimeout(900);
  assert.deepEqual([(await admin()).orders, sends.length], [orders + 1, 2], "one order for it");
  assert.deepEqual(await cartOf(page), mine.filter((l) => !l.includes(ROSE)), "what was ordered leaves her cart, the rest stays");
  // Its comparison knows of it before a second one.
  await page.goto(`${BASE}/orders/${ready.reorder.order}/reorder`);
  await id(page, "reorder-placed").waitFor();

  // Another that never arrived, asked about from her cart's checkout: its products join her cart if she wants them.
  await openConfirmation(page);
  await loseSend(page, false);
  await page.goto(`${BASE}/s/${ready.stores.rana}/checkout`);
  await id(page, "checkout-recover").click();
  await id(page, "checkout-lost-restore").filter({ hasText: "أضف محتوى الطلب السابق إلى السلة" }).click();
  // A recovered reorder can add its items, never silently carry its recipient
  // into a new cart. Confirm the intended address before the fresh quote.
  await firstAddress(page);
  await id(page, "checkout-confirm").filter({ hasText: "·" }).waitFor();
  assert.match(await id(page, "checkout-summary").innerText(), /كريم الورد/);
  assert.equal((await admin()).orders, orders + 1);
  assert.equal((await cartOf(page)).length, 1);
  assert.deepEqual(errors, []);
  await admin({ product: ROSE, price: 100 });
  await context.close();
});

test("a reorder that turns dearer, then loses its product, before she confirms: each is told, no order is made, and the comparison she returns to says what cannot come", async () => {
  const { context, page, errors } = await phone(320, 640, { storageState: muna });
  await openConfirmation(page);
  const { orders } = await admin();
  // Dearer since the comparison: told before and after, never slipped into the button.
  await admin({ product: ROSE, price: 120 });
  await page.waitForTimeout(1500);
  assert.match(latin(await id(page, "checkout-confirm").innerText()), /245/, "the price she chose stays until she confirms");
  await id(page, "checkout-confirm").click();
  await id(page, "checkout-changed").waitFor();
  assert.match(latin(await id(page, "checkout-changed").innerText()), /245[\s\S]*289/);
  assert.equal((await admin()).orders, orders);
  await id(page, "checkout-accept-change").click();
  await id(page, "checkout-changed").waitFor({ state: "detached" });
  await admin({ product: ROSE, price: 100, published: false });
  await id(page, "checkout-confirm").click();
  await id(page, "checkout-message-danger").filter({ hasText: "لم نسجّل الطلب" }).waitFor();
  assert.doesNotMatch(await id(page, "checkout-message-danger").innerText(), /سلت/, "it never came from her cart");
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, "no sideways scroll");
  await shot(page, "320-reorder-moved");
  await page.getByText("أعد تسعير الطلب").click();
  await page.waitForURL(`${BASE}/orders/${ready.reorder.order}/reorder`);
  await id(page, "reorder-nothing").waitFor();
  assert.match(await id(page, "reorder-nothing").innerText(), /كريم الورد[\s\S]*لم يعد في المعرض/);
  assert.equal((await admin()).orders, orders);
  await admin({ product: ROSE, published: true });
  assert.deepEqual(errors, []);
  await context.close();
});

/** What the device holds of an unanswered order. */
const kept = (page) => page.evaluate(() => Object.entries(localStorage).filter(([k]) => k.includes(".attempt.")).map(([k, v]) => k + v).join(""));
const comparison = async (page) => { await page.goto(`${BASE}/orders/${ready.reorder.order}/reorder`); await id(page, "reorder-confirm").waitFor(); };
const place = async (page) => { await id(page, "checkout-confirm").click(); await id(page, "checkout-done").waitFor(); };

test("back while the reorder is being sent: the comparison already on screen says it was placed; one answered in another tab is told before a second", async () => {
  const { context, page, errors } = await phone(390, 844, { storageState: muna });
  const { orders } = await admin();
  // Forget the order an earlier journey made of it: this one starts as if never reordered.
  await page.goto(`${BASE}/orders`);
  await page.evaluate(() => Object.keys(localStorage).filter((k) => k.includes("reorder-placed.")).forEach((k) => localStorage.removeItem(k)));
  await openConfirmation(page);
  const second = await context.newPage();
  await openConfirmation(second);
  await page.route("**/rpc/customer_submit_order", async (route) => { const response = await route.fetch(); await new Promise((r) => setTimeout(r, 2500)); await route.fulfill({ response }); }, { times: 1 });
  await page.bringToFront();
  await id(page, "checkout-confirm").click();
  await page.waitForTimeout(300);
  await id(page, "checkout-back").click();
  await id(page, "reorder-lines").waitFor();
  assert.equal(await id(page, "reorder-placed").count(), 0, "not answered yet");
  await id(page, "reorder-placed").waitFor();
  // Until she has seen it, her own cart may still hold what it took: it stays to be shown there, not asked about here again.
  assert.match(await kept(page), /"answered"/);
  assert.match(await id(page, "reorder-confirm").innerText(), /اطلبه مرة أخرى/);
  await shot(page, "390-reorder-placed-after-back");
  // The other tab, opened before any of it.
  await second.bringToFront();
  await id(second, "checkout-confirm").click();
  await id(second, "checkout-message-info").filter({ hasText: "لم نرسل طلباً ثانياً" }).waitFor();
  assert.equal((await admin()).orders, orders + 1);
  await shot(second, "390-reorder-placed-elsewhere");
  await second.getByText("أعد تسعير الطلب").click();
  await id(second, "reorder-placed").waitFor();
  // Told of it, she may still order it again.
  await page.bringToFront();
  await id(page, "reorder-confirm").click();
  await id(page, "checkout-confirm").filter({ hasText: "·" }).waitFor();
  await place(page);
  assert.equal((await admin()).orders, orders + 2);
  assert.deepEqual(errors, []);
  await context.close();
});

test("an unanswered reorder is asked about first in another tab, and after signing out and back in; nothing of her stays on the device meanwhile", async () => {
  const { context, page, errors } = await phone(390, 844, { storageState: muna });
  const { orders } = await admin();
  await openConfirmation(page);
  const second = await context.newPage();
  await openConfirmation(second);
  await page.bringToFront();
  await loseSend(page, true);
  await second.bringToFront();
  await id(second, "checkout-confirm").click();
  await id(second, "checkout-sent").waitFor();
  assert.equal((await admin()).orders, orders + 1, "asked about, not sent again");
  await second.close();

  await id(page, "checkout-sign-out").click();
  await id(page, "checkout-open-sign-in").waitFor();
  assert.match(await kept(page), /"key"/);
  assert.doesNotMatch(await kept(page), new RegExp(`${ready.reorder.phone}|كريم|المزة|recipient|address`));
  assert.equal(await page.evaluate(() => Object.entries(localStorage).some(([k, v]) => /customer\.orders\./.test(k) || (/customer\.cart\./.test(k) && !!JSON.parse(v).lines.length))), false);
  await id(page, "checkout-open-sign-in").click();
  await signIn(page, ready.reorder.phone);
  await id(page, "checkout-sent").waitFor();
  assert.equal(await id(page, "checkout-lost-lines").count(), 0);
  await shot(page, "390-reorder-lost-after-sign-in");
  await id(page, "checkout-recover").click();
  await id(page, "checkout-done").waitFor();
  assert.equal((await admin()).orders, orders + 1);
  assert.equal(await kept(page), "");
  await comparison(page);
  await id(page, "reorder-placed").waitFor();
  assert.deepEqual(errors, []);
  await context.close();
});

test("another person signing in on her confirmation sees nothing of it, and is not asked about her order", async () => {
  const { context, page, errors } = await phone(390, 844, { storageState: muna });
  const { orders } = await admin();
  await openConfirmation(page);
  await loseSend(page, false);
  await id(page, "checkout-sign-out").click();
  await id(page, "checkout-open-sign-in").click();
  await id(page, "sign-in-phone").fill("0944400077");
  await id(page, "sign-in-send").click();
  await page.keyboard.type((await id(page, "sign-in-demo").innerText()).match(/\d{6}/)[0]);
  await id(page, "sign-in-name").fill("سلمى أخرى");
  await id(page, "sign-in-name-done").click();
  await id(page, "sign-in").waitFor({ state: "detached" });
  await id(page, "checkout-reorder-gone").waitFor();
  assert.equal(await id(page, "checkout-sent").count(), 0);
  assert.doesNotMatch(await page.locator("body").innerText(), /كريم الورد|أوتستراد/);
  assert.equal(await id(page, "checkout-address").count(), 0);
  // Hers is still waiting for her, not lost with the other's sign-out.
  await id(page, "checkout-sign-out").click();
  await id(page, "checkout-open-sign-in").click();
  await signIn(page, ready.reorder.phone);
  await id(page, "checkout-sent").waitFor();
  await id(page, "checkout-recover").click();
  await id(page, "checkout-lost-continue").click();
  await id(page, "checkout-reorder-gone").waitFor();
  assert.equal((await admin()).orders, orders);
  assert.deepEqual(errors, []);
  await context.close();
});

test("a reorder that never arrived, then another area chosen: the new one goes to the area she chose", async () => {
  await admin({ serve: "Kafarsouseh" });
  const { context, page, errors } = await phone(390, 844, { storageState: muna });
  const { orders } = await admin();
  await openConfirmation(page);
  await loseSend(page, false);
  await id(page, "checkout-back").click();
  await id(page, "reorder-lines").waitFor();
  await id(page, "reorder-place").getByRole("button").last().click();
  await page.getByText("Kafarsouseh").last().click();
  await id(page, "reorder-area").filter({ hasText: "Kafarsouseh" }).waitFor();
  await id(page, "reorder-pricing").waitFor({ state: "detached" });
  await id(page, "reorder-confirm").click();
  await id(page, "checkout-recover").click();
  await id(page, "checkout-lost-continue").click();
  await id(page, "checkout-confirm").filter({ hasText: "·" }).waitFor();
  assert.match(await id(page, "checkout-place").innerText(), /Kafarsouseh/);
  await place(page);
  assert.equal((await admin()).orders, orders + 1);
  const view = page.waitForResponse("**/rpc/customer_order_view");
  await id(page, "checkout-done-follow").click();
  assert.equal((await (await view).json()).order.money.area_fee, 9, "Kafarsouseh's fee, not Mazza's 7");
  assert.deepEqual(errors, []);
  await context.close();
});

test("what she added to her cart after a lost reorder went out stays hers when it turns out to have arrived", async () => {
  const { context, page, errors } = await phone(390, 844, { storageState: muna });
  assert.equal((await cartOf(page)).some((l) => l.includes(ROSE)), false);
  await openConfirmation(page);
  await loseSend(page, true);
  await page.goto(`${BASE}/s/${ready.stores.rana}/p/${ROSE}`);
  await add(page);
  await page.waitForTimeout(1200);
  await page.goto(`${BASE}/s/${ready.stores.rana}/checkout`);
  await id(page, "checkout-recover").click();
  await id(page, "checkout-done").waitFor();
  assert.match(await id(page, "checkout-done-left").innerText(), /بقي في سلتك قطعة/);
  await page.waitForTimeout(1200);
  assert.equal((await cartOf(page)).filter((l) => l.includes(ROSE)).length, 1);
  assert.deepEqual(errors, []);
  await context.close();
});

test("her account moved to another store after a lost reorder: it is asked about there, and found once", async () => {
  const { context, page, errors } = await phone(390, 844, { storageState: muna });
  const { orders } = await admin();
  await openConfirmation(page);
  await loseSend(page, true);
  await page.goto(`${BASE}/s/${ready.stores.sara}/checkout`);
  await id(page, "checkout-switch").click();
  await id(page, "checkout-linked-elsewhere").waitFor({ state: "detached" });
  await comparison(page);
  await id(page, "reorder-confirm").click();
  await page.waitForURL(new RegExp(`/s/${ready.stores.sara}/checkout`));
  await id(page, "checkout-sent").waitFor();
  await id(page, "checkout-recover").click();
  await id(page, "checkout-done").waitFor();
  assert.match(await id(page, "checkout-done-follows").innerText(), /رنا/, "the store it was sent to follows it");
  assert.equal((await admin()).orders, orders + 1);
  assert.deepEqual(errors, []);
  await context.close();
});
