// «طلباتي», the order screen and the receipt in a real browser (phase 4), on the isolated local server
// (scripts/customer-store-local.cjs: the real migration chain, synthetic data; Layla is seeded with orders in every
// state). Sign in, place an order, «استلمنا طلبك» leads into it, the order changes while she reads it, back to the list
// with its tab and place kept, a reload keeps the screen, «تحميل المزيد»; an order link opened signed out resumes after
// signing in, and an order that is not hers reads as «غير موجود». Screenshots at 320, 390, 768 and 1280 px go to
// $SHOTS (if set). A group of its own beside store.e2e.cjs (customer-check.yml's journeys matrix).
//
//   (cd apps/customer && ./scripts/export-local.sh) && node --test apps/customer/e2e/orders.e2e.cjs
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
let server, ready, browser, layla;

before(async () => {
  server = spawn(process.execPath, [path.join(ROOT, "scripts/customer-store-local.cjs"), "--port", String(PORT)], { stdio: ["ignore", "pipe", "inherit"] });
  ready = await new Promise((resolve, reject) => {
    let out = "";
    server.stdout.on("data", (d) => { out += d; const line = out.split("\n").find((l) => l.startsWith("{")); if (line) resolve(JSON.parse(line)); });
    server.on("exit", (code) => reject(new Error(`server exited ${code}`)));
  });
  browser = await chromium.launch(process.env.CI ? {} : { executablePath: "/opt/pw-browsers/chromium" });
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
/** The list is virtualised: its cards render in batches, so a count waits for them. */
const cardCount = (page, n) => page.waitForFunction((k) => document.querySelectorAll('[data-testid^="order-card-"]').length === k, n, { timeout: 10000 });
const scrollTop = (page, testId) => page.evaluate((t) => document.querySelector(`[data-testid="${t}"]`).scrollTop, testId);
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

/** The sign-in sheet, from the step that opened it: her phone, then the demo code; a new phone gives a name. */
async function signIn(page, number, name) {
  await id(page, "sign-in-phone").fill(number);
  await id(page, "sign-in-send").click();
  const demo = (await id(page, "sign-in-demo").innerText()).match(/\d{6}/)[0];
  await page.keyboard.type(demo);
  if (name) {
    await id(page, "sign-in-name").waitFor({ timeout: 15000 });
    await id(page, "sign-in-name").fill(name);
    await id(page, "sign-in-name-done").click();
  }
  await id(page, "sign-in").waitFor({ state: "detached", timeout: 15000 });
}

test("sign in, order, «استلمنا طلبك» → the order, a change while she reads, back to her list as it was, a reload", async () => {
  const { context, page, errors } = await phone();
  const { sara } = ready.stores;
  await page.goto(`${BASE}/s/${sara}/p/${ROSE}`);
  await add(page);
  await page.goto(`${BASE}/s/${sara}?cart`);
  await id(page, "cart-checkout").click();
  await id(page, "checkout-open-sign-in").click();
  await signIn(page, ready.customer.phone);
  await id(page, "checkout-account").waitFor();
  await firstAddress(page);
  await id(page, "checkout-summary").waitFor();
  // The recipient and the gift message share the existing order contact, never another address.
  await id(page,"checkout-gift").check();
  await id(page,"checkout-note").fill("يوم سعيد");
  assert.match(await id(page,"checkout-gift-card").innerText(), /يوم سعيد/);
  assert.equal(await id(page,"checkout-address-detail").count(), 1);
  await id(page,"checkout-gift").uncheck();
  assert.equal(await id(page,"checkout-note").inputValue(),"يوم سعيد");
  await id(page,"checkout-note").fill("");
  // The return policy before she buys, under the total.
  assert.match(await id(page, "checkout-return-policy").innerText(), /لا تُعاد أجرة التوصيل[\s\S]*المجانية تُرجَع مع القطع التي استحقّتها/);
  await id(page, "checkout-confirm").click();
  await id(page, "checkout-done").waitFor();
  // A store signed in shows «طلباتي»; «استلمنا طلبك» leads into the order itself.
  await id(page, "checkout-done-follow").click();
  await page.waitForURL(/\/orders\/[0-9a-f-]{36}$/);
  const order = page.url().split("/orders/")[1];
  await id(page, "order-hero").waitFor();
  assert.match(await id(page, "order-stage").innerText(), /جاري التحضير/);
  assert.match(await id(page, "order-window").innerText(), /لم يُحدّد وقت الوصول بعد/, "no window yet, and no invented hour");
  assert.match(await id(page, "order-courier").innerText(), /كابتن التوصيل[\s\S]*Sami/);
  // A Latin name beside Arabic falls to a sans serif, never the browser's default serif.
  const face = await id(page, "order-courier").getByText("Sami").evaluate((el) => getComputedStyle(el).fontFamily);
  assert.match(face, /^Arabic(Bold)?, system-ui,.*sans-serif$/, face);
  assert.equal(await id(page, "order-courier-call").getAttribute("aria-label"), "اتصل بالكابتن Sami");
  assert.match(await id(page, "order-call").innerText(), /اتصل بالكابتن/);
  const box = await id(page, "order-call").boundingBox();
  assert.ok(box && box.y + box.height <= 844, "the primary action is on screen, within thumb reach");
  assert.match(await id(page, "order-help").innerText(), /معرض سارة/);

  // The captain leaves with it while she reads: the page comes back to the front, the stage changes in place, and a
  // screen reader hears one sentence.
  const heroBefore = await id(page, "order-hero").boundingBox();
  const moved = await fetch(`${BASE}/__local/on-the-way`, { method: "POST", body: JSON.stringify({ order }) });
  assert.equal(moved.status, 200);
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.getByTestId("order-stage").getByText("طلبك قيد التوصيل").waitFor();
  assert.equal(await id(page, "order-status").innerText(), "تغيّرت حالة طلبك: طلبك قيد التوصيل.");
  assert.equal(await id(page, "order-status").getAttribute("aria-live"), "polite");
  assert.equal((await id(page, "order-hero").boundingBox()).y, heroBefore.y, "nothing above the stage moved");
  assert.match(await id(page, "order-timeline").innerText(), /طلبك قيد التوصيل/);

  // Back: her list, the new order first, in its words.
  await id(page, "order-back").click();
  await page.waitForURL(`${BASE}/orders`);
  await cards(page).first().waitFor();
  assert.equal(await cards(page).first().getAttribute("data-testid"), `order-card-${order}`);
  assert.match(await cards(page).first().innerText(), /في الطريق[\s\S]*تتبّع الطلب/);
  // Twelve orders: ten, then «تحميل المزيد» brings the rest.
  await cardCount(page, 10);
  await id(page, "orders-more").click();
  await id(page, "orders-end").waitFor();
  await cardCount(page, 12);

  // A tab rides in the address; the place in it is kept through an order and back, and through a reload.
  await id(page, "orders-tab-completed").click();
  await page.waitForURL(`${BASE}/orders?tab=completed`);
  await page.getByTestId(`card-returns-${ready.customer.orders.returned}`).waitFor();
  assert.match(await id(page, `card-returns-${ready.customer.orders.returned}`).innerText(), /أُرجع جزء منه/);
  await page.evaluate(() => { document.querySelector('[data-testid="orders"]').scrollTop = 600; });
  await page.waitForTimeout(300);
  const at = await scrollTop(page, "orders");
  assert.ok(at > 400, `scrolled (${at})`);
  let target = null;
  for (const card of await cards(page).all()) {
    const b = await card.boundingBox();
    if (b && b.y > 150 && b.y + 40 < 844) { target = card; break; }
  }
  await target.click({ position: { x: 40, y: 20 } });
  await id(page, "order-hero").waitFor();
  assert.match(page.url(), /\/orders\/[0-9a-f-]{36}\?tab=completed$/);
  await id(page, "order-back").click();
  await page.waitForURL(`${BASE}/orders?tab=completed`);
  await cards(page).first().waitFor();
  await page.waitForTimeout(400);
  assert.ok(Math.abs((await scrollTop(page, "orders")) - at) <= 4, "Back returns to the same place in the tab");
  // The push prompt above the cards may finish loading after the list.
  // Simulate that change in height without changing the saved scroll offset.
  await page.evaluate(() => {
    const row = document.createElement("div");
    row.id = "late-order-row";
    row.style.height = "72px";
    document.querySelector('[data-testid="orders-tabs"]').parentElement.before(row);
  });
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.ok(Math.abs((await scrollTop(page, "orders")) - at) <= 4, "a late notification row does not move the saved offset");
  await page.evaluate(() => document.getElementById("late-order-row").remove());
  await page.reload();
  await cards(page).first().waitFor();
  await page.waitForTimeout(600);
  assert.equal(page.url(), `${BASE}/orders?tab=completed`);
  assert.ok(Math.abs((await scrollTop(page, "orders")) - at) <= 4, "a reload lands where she was");

  // A reload of an order keeps the order.
  await page.goto(`${BASE}/orders/${order}`);
  await id(page, "order-hero").waitFor();
  await page.reload();
  await id(page, "order-hero").waitFor();
  assert.match(await id(page, "order-stage").innerText(), /طلبك قيد التوصيل/);
  layla = await context.storageState();
  assert.deepEqual(errors, []);
  await context.close();
});

test("an order link opened signed out resumes after signing in; one that is not hers is «غير موجود»", async () => {
  const { scheduled } = ready.customer.orders;
  {
    const { context, page, errors } = await phone(360, 740);
    await page.goto(`${BASE}/orders/${scheduled}`);
    await id(page, "order-sign-in").click();
    await signIn(page, ready.customer.phone);
    await id(page, "order-hero").waitFor();
    assert.equal(page.url(), `${BASE}/orders/${scheduled}`);
    assert.match(await id(page, "order-window").innerText(), /موعد التوصيل مؤكَّد[\s\S]*من .* إلى .*[\s\S]*بتوقيت دمشق/);
    // The scheduled stage came with no status change: it closes the steps with no time of its own.
    assert.match(await id(page, "order-timeline").innerText(), /الحالة الآن[\s\S]*تمت جدولة طلبك/);
    // An id that is nobody's reads the same as one that is someone else's.
    await page.goto(`${BASE}/orders/00000000-0000-4000-8000-00000000dead`);
    await id(page, "order-not-found").waitFor();
    assert.match(await id(page, "order-not-found").innerText(), /غير موجود/);
    assert.deepEqual(errors, []);
    await context.close();
  }
  const { context, page, errors } = await phone(360, 740);
  await page.goto(`${BASE}/orders/${scheduled}`);
  await id(page, "order-sign-in").click();
  await signIn(page, "0944400077", "سامر التجريبي");
  await id(page, "order-not-found").waitFor();
  const text = await id(page, "order-not-found").innerText();
  assert.match(text, /هذا الطلب غير موجود/);
  for (const secret of ["ليلى", "Sami", "0944000001", "المزة", "٢٣١"]) assert.ok(!(await page.content()).includes(secret), `nothing of hers shows: ${secret}`);
  await shot(page, "360-order-not-found");
  // Her own list is empty, with a way forward.
  await id(page, "order-not-found-orders").click();
  await id(page, "orders-empty-all").waitFor();
  assert.match(await id(page, "orders-empty-all").innerText(), /لا طلبات بعد/);
  await id(page, "orders-tab-cancelled").click();
  await id(page, "orders-empty-cancelled").waitFor();
  assert.deepEqual(errors, []);
  await context.close();
});

test("every width from 320 to a wide desktop: the list, an order on its way, and a receipt with a return", async () => {
  assert.ok(layla, "the first journey signed in");
  const { scheduled, returned } = ready.customer.orders;
  {
    // Signed in, the root opens her own store (launch.ts), and its bar leads to «طلباتي».
    const { context, page } = await phone(390, 844, { storageState: layla });
    await page.goto(`${BASE}/`);
    await page.waitForURL(`${BASE}/s/${ready.stores.sara}`);
    await id(page, "tab-orders").click();
    await page.waitForURL(`${BASE}/orders`);
    await cards(page).first().waitFor();
    await context.close();
  }
  {
    // Her captain is named but his number has not come: no call is offered; the action that works is help with the
    // order, brought into view. Then the connection drops: the order stays, said offline beside the action, and
    // nothing above moves.
    const { context, page, errors } = await phone(390, 844, { storageState: layla });
    await page.route("**/rest/v1/rpc/customer_order_view", async (route) => {
      const res = await route.fetch();
      const body = await res.json();
      if (body.order?.courier) body.order.courier.phone = null;
      await route.fulfill({ response: res, json: body });
    });
    await page.goto(`${BASE}/orders/${scheduled}`);
    await id(page, "order-courier").waitFor();
    assert.match(await id(page, "order-courier-phone").innerText(), /لم يصلنا رقم الكابتن بعد/);
    assert.equal(await id(page, "order-courier-call").count(), 0, "no call button without a number");
    assert.equal(await id(page, "order-call").count(), 0);
    await id(page, "order-help-action").click();
    await page.waitForTimeout(800);
    const help = await id(page, "order-help").boundingBox();
    assert.ok(help && help.y >= 0 && help.y < 844, "help is brought into view");
    assert.match(await id(page, "order-help-courier").innerText(), /لم يصلنا رقم الكابتن بعد/);
    await shot(page, "390-order-no-courier-phone");
    await page.evaluate(() => document.querySelector('[data-testid="order"]').scrollTop = 0);
    const hero = await id(page, "order-hero").boundingBox();
    await page.unroute("**/rest/v1/rpc/customer_order_view");
    await page.route("**/rest/v1/rpc/customer_order_view", (route) => route.abort("internetdisconnected"));
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await id(page, "order-stale").waitFor();
    assert.equal((await id(page, "order-hero").boundingBox()).y, hero.y, "the offline line does not push the order down");
    assert.match(await id(page, "order-stage").innerText(), /تمت جدولة طلبك/);
    await shot(page, "390-order-offline");
    assert.ok(errors.every((e) => /fetch|network|Failed/i.test(e)), errors.join("\n"));
    await context.close();
  }
  for (const [w, h] of [[320, 640], [390, 844], [768, 1024], [1280, 900]]) {
    const { context, page, errors } = await phone(w, h, { storageState: layla, reducedMotion: w >= 768 ? "reduce" : "no-preference" });
    await page.goto(`${BASE}/orders`);
    await cards(page).first().waitFor();
    const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(await overflow() <= 0, `${w}: the list has no sideways scroll`);
    await shot(page, `${w}-orders`);
    await page.goto(`${BASE}/orders/${scheduled}`);
    await id(page, "order-courier").waitFor();
    assert.ok(await overflow() <= 0, `${w}: the order has no sideways scroll`);
    await shot(page, `${w}-order-active`);
    await fullShot(page, "order", `${w}-order-active-full`);
    await page.goto(`${BASE}/orders/${returned}`);
    await id(page, "order-receipt").waitFor();
    assert.ok(await overflow() <= 0, `${w}: the receipt has no sideways scroll`);
    if (w === 390) {
      assert.match(await id(page, "receipt-returned-lines").innerText(), /القطع المُرجعة[\s\S]*كريم الورد[\s\S]*١ × ١١٥\sل\.س[\s\S]*− ١١٥\sل\.س/);
      assert.match(await id(page, "receipt-total").innerText(), /٢٨٨/);
      assert.match(await id(page, "receipt-returned").innerText(), /١١٥/);
      assert.match(await id(page, "receipt-net").innerText(), /الصافي بعد الإرجاع[\s\S]*١٧٣/);
      assert.match(await id(page, "receipt-policy").innerText(), /لا تُعاد أجرة التوصيل/);
      assert.equal(await id(page, "receipt-qr").getByRole("img", { name: /رمز QR يفتح الطلب رقم ٨/ }).count(), 1, "the code has a text alternative");
      assert.match(await id(page, "receipt-qr").innerText(), new RegExp(`/orders/${returned}`));
      assert.match(await id(page, "order-returns").innerText(), /أُرجع جزء منه/);
    }
    await fullShot(page, "order", `${w}-order-receipt-full`);
    assert.deepEqual(errors, []);
    await context.close();
  }
  // Larger text: the receipt still reads at 390.
  const { context, page } = await phone(390, 844, { storageState: layla });
  await page.goto(`${BASE}/orders/${returned}`);
  await id(page, "order-receipt").waitFor();
  await page.evaluate(() => { document.body.style.zoom = "1.3"; });
  await page.evaluate(() => document.querySelector('[data-testid="order-receipt"]').scrollIntoView());
  await shot(page, "390-order-receipt-large-text");
  await context.close();
});
