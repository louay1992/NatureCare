// Her order at its last moment, in a real browser on the isolated local server (the real functions, synthetic data;
// owner's acceptance request of 22 December 2026, section 2): a price that rises after her review is shown beside the
// old one and needs her yes before one order is placed at it; after an answer lost on the way she asks whether the order
// arrived, after the page was closed too: asking places nothing, an order that arrived is found (and what she put in her
// cart since stays), and one that never arrived is hers to review and confirm again, once; a product hidden while she orders leaves the order with a word
// about it and comes back to the cart, with its count, once it is shown again.
//
//   (cd apps/customer && ./scripts/export-local.sh) && node --test apps/customer/e2e/reconfirm.e2e.cjs
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const path = require("node:path");
const fs = require("node:fs");
const { chromium } = require("playwright");

const ROOT = path.resolve(__dirname, "../../..");
const PORT = Number(process.env.PORT || 8787);
const BASE = `http://127.0.0.1:${PORT}`;
const SHOTS = process.env.SHOTS;
const ROSE = "00000000-0000-4000-8000-000000000001";
const OIL = "00000000-0000-4000-8000-000000000004";
/** A line's key in the cart: the rose is ordered in its first colour, which is the rose itself. */
const line = (product) => (product === ROSE ? `${ROSE}:${ROSE}` : `${product}:`);
let server, stores, browser;

before(async () => {
  server = spawn(process.execPath, [path.join(ROOT, "scripts/customer-store-local.cjs"), "--port", String(PORT)], { stdio: ["ignore", "pipe", "inherit"] });
  stores = await new Promise((resolve, reject) => {
    let out = "";
    server.stdout.on("data", (d) => { out += d; const line = out.split("\n").find((l) => l.startsWith("{")); if (line) resolve(JSON.parse(line).stores); });
    server.on("exit", (code) => reject(new Error(`server exited ${code}`)));
  });
  browser = await chromium.launch(process.env.CI ? {} : { executablePath: "/opt/pw-browsers/chromium" });
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
});
after(async () => { await browser?.close(); server?.kill(); });

const id = (page, testId) => page.getByTestId(testId);
const latin = (text) => text.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[٬,]/g, "");
/** The administration, and what the database holds. */
const admin = async (change = {}) => (await fetch(`${BASE}/local/admin`, { method: "POST", body: JSON.stringify(change) })).json();
const shot = async (page, name) => { if (!SHOTS) return; await page.waitForTimeout(500); await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true }); };

/** Signed in from Sara's link with a cart, her place chosen and her address written: one tap from an order. */
async function ready(phone, cart, { width = 360, height = 740 } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: "ar-SY" });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  for (const [product, count] of cart) {
    await page.goto(`${BASE}/s/${stores.sara}/p/${product}`);
    await id(page, "product-add").click();
    await page.goto(`${BASE}/s/${stores.sara}?cart`);
    await id(page, `cart-line-${line(product)}`).waitFor();
    for (let n = 1; n < count; n++) await id(page, `cart-qty-${line(product)}-more`).click();
    await page.waitForTimeout(400);
  }
  await page.goto(`${BASE}/s/${stores.sara}/checkout`);
  await id(page, "checkout-open-sign-in").click();
  await id(page, "sign-in-phone").fill(phone);
  await id(page, "sign-in-send").click();
  await page.keyboard.type((await id(page, "sign-in-demo").innerText()).match(/\d{6}/)[0]);
  await id(page, "sign-in-name").waitFor({ timeout: 15000 });
  await id(page, "sign-in-name").fill("أحمد الاختبار");
  await id(page, "sign-in-name-done").click();
  await id(page, "sign-in").waitFor({ state: "detached" });
  await place(page);
  return { context, page, errors };
}
async function place(page) {
  await page.getByRole("button", { name: /المحافظة/ }).first().click();
  await page.getByText("Damascus").last().click();
  await page.getByText("Mazza").last().click();
  await id(page, "checkout-address").fill("المزة، شارع الجلاء، بناء 4");
}
const total = async (page) => Number(latin(await id(page, "checkout-total").innerText()).match(/\d+(\.\d+)?/)[0]);

test("a price that rose after her review: both prices, no order until she agrees, then one order at the new one", async () => {
  const { context, page, errors } = await ready("0944400011", [[ROSE, 1]], { width: 320, height: 640 });
  await id(page, "checkout-summary").waitFor();
  assert.equal(await total(page), 122);
  assert.doesNotMatch(await id(page, "checkout-validity").innerText(), /محفوظ/, "no promise the server does not keep");
  const { orders } = await admin({ product: ROSE, price: 120 });
  await id(page, "checkout-confirm").click();
  await id(page, "checkout-changed").waitFor();
  const panel = latin(await id(page, "checkout-changed").innerText());
  assert.match(panel, /122[\s\S]*144/, "the total before and after");
  assert.match(panel, /115[\s\S]*137/, "the piece before and after");
  assert.doesNotMatch(panel, /ربح|هامش|كلفة/, "nothing of her seller's profit");
  assert.equal(await total(page), 144, "the invoice no longer shows the old total as hers");
  // The panel comes to her: the button she pressed is at the foot of a long page.
  const inView = async () => { await page.waitForTimeout(900); const box = await id(page, "checkout-accept-change").boundingBox(); return box.y > 0 && box.y + box.height < 640; };
  assert.ok(await inView(), "her yes to the new price is on screen");
  assert.equal(await id(page, "checkout-confirm").count(), 0, "nothing to confirm before it");
  await page.mouse.wheel(0, -3000);
  await id(page, "checkout-see-change").click();
  assert.ok(await inView(), "and one tap away if she scrolls back");
  assert.equal((await admin()).orders, orders, "nothing was ordered at the old price");
  await shot(page, "320-changed");
  await id(page, "checkout-accept-change").click();
  await id(page, "checkout-changed").waitFor({ state: "detached" });
  await id(page, "checkout-confirm").click();
  await id(page, "checkout-done").waitFor();
  assert.match(latin(await id(page, "checkout-done").innerText()), /144/);
  assert.deepEqual([(await admin()).orders, (await admin()).latest], [orders + 1, 144]);
  assert.deepEqual(errors, []);
  await admin({ product: ROSE, price: 100 });
  await context.close();
});

test("an answer lost on the way: the order is found again, after closing the page too, and there is only one", async () => {
  const { context, page, errors } = await ready("0944400012", [[ROSE, 2]]);
  await id(page, "checkout-summary").waitFor();
  const { orders } = await admin();
  // The server places the order; its answer never arrives, and neither does the first answer about it.
  let lost = 0;
  const lose = async (route) => { await route.fetch(); lost++; await route.abort("failed"); };
  await page.route(/\/rpc\/customer_(submit_order|order_answer)$/, lose);
  await id(page, "checkout-confirm").click();
  await id(page, "checkout-sent").waitFor();
  assert.equal(await id(page, "checkout-confirm").count(), 0, "nothing else can be ordered over it");
  await id(page, "checkout-recover").click();
  await id(page, "checkout-recover").filter({ hasText: "تحقق من طلبي" }).waitFor();
  assert.equal(lost, 2);
  await shot(page, "360-sent-unconfirmed");
  await page.close();
  const again = await context.newPage();
  await again.goto(`${BASE}/s/${stores.sara}/checkout`);
  await id(again, "checkout-sent").waitFor();
  await id(again, "checkout-recover").click();
  await id(again, "checkout-done").waitFor();
  assert.equal((await admin()).orders, orders + 1, "one order for one send and two questions");
  await again.goto(`${BASE}/s/${stores.sara}/checkout`);
  await id(again, "checkout-message-info").waitFor();
  assert.equal(await id(again, "checkout-sent").count(), 0, "answered: nothing left to check");
  assert.deepEqual(errors, []);
  await context.close();
});

test("a product hidden while she orders: it leaves with a word, the rest is priced, and it returns with its count", async () => {
  const { context, page, errors } = await ready("0944400013", [[ROSE, 1], [OIL, 3]]);
  await id(page, "checkout-summary").waitFor();
  const before = await total(page);
  await admin({ product: OIL, published: false });
  await id(page, "checkout-confirm").click();
  await id(page, "checkout-cart-changes").waitFor();
  assert.match(await id(page, "checkout-cart-changes").innerText(), /زيت الأرغان[\s\S]*لم يعد في المعرض/);
  await page.waitForFunction((was) => { const t = document.querySelector('[data-testid="checkout-total"]'); return t && !t.textContent.includes(was); }, String(before), { timeout: 10000 }).catch(() => {});
  await page.waitForTimeout(1200);
  assert.equal(await total(page), 122, "the rose alone, and its delivery");
  await shot(page, "360-hidden-product");
  await admin({ product: OIL, published: true });
  await page.goto(`${BASE}/s/${stores.sara}?cart`);
  await id(page, `cart-line-${line(OIL)}`).waitFor();
  assert.match(await id(page, "cart-changes").innerText(), /عاد إلى المعرض/);
  assert.equal(await id(page, `cart-qty-${line(OIL)}-input`).inputValue(), "3", "with the three she had chosen");
  await shot(page, "360-back-in-cart");
  assert.deepEqual(errors, []);
  await context.close();
});

/** A send that never reaches the server, or whose answer never comes back; everything after it works. */
async function loseSend(page, arrives) {
  await page.route("**/rpc/customer_submit_order", async (route) => { if (arrives) await route.fetch(); await route.abort("failed"); }, { times: 1 });
  await id(page, "checkout-confirm").click();
  await id(page, "checkout-sent").waitFor();
}
/** Back in the store, she adds the oil; the page then opens the checkout again. */
async function addOil(page) {
  await page.goto(`${BASE}/s/${stores.sara}/p/${OIL}`);
  await id(page, "product-add").click();
  await page.waitForTimeout(900);
  await page.goto(`${BASE}/s/${stores.sara}/checkout`);
  await id(page, "checkout-sent").waitFor();
}
/** What the browser asks the server to order. */
const countSends = (page) => { const sends = []; page.on("request", (q) => { if (q.url().endsWith("/rpc/customer_submit_order") && q.method() === "POST") sends.push(q.postDataJSON()); }); return sends; };

test("an order that never arrived, her cart edited since: both are shown, nothing goes until she confirms, then one order", async () => {
  const { context, page, errors } = await ready("0944400014", [[ROSE, 1]], { width: 320, height: 640 });
  await id(page, "checkout-summary").waitFor();
  const { orders } = await admin();
  const sends = countSends(page);
  await loseSend(page, false);
  await addOil(page);
  assert.match(await id(page, "checkout-sent").innerText(), /التحقق لا يرسل أي طلب/);
  // The price moved in the days between.
  await admin({ product: ROSE, price: 120 });
  await id(page, "checkout-recover").click();
  await id(page, "checkout-lost-continue").waitFor();
  assert.deepEqual([(await admin()).orders, sends.length], [orders, 1], "asking placed nothing and sent nothing");
  assert.match(latin(await id(page, "checkout-lost-lines").innerText()), /كريم الورد[\s\S]*122/, "what it held, and its total then");
  assert.doesNotMatch(await id(page, "checkout-lost-lines").innerText(), /زيت الأرغان/);
  assert.match(await id(page, "checkout-lost-cart").innerText(), /كريم الورد[\s\S]*زيت الأرغان/);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, "no sideways scroll");
  await shot(page, "320-never-arrived-edited");
  await id(page, "checkout-lost-continue").click();
  await id(page, "checkout-summary").waitFor();
  await id(page, "checkout-confirm").filter({ hasText: "·" }).waitFor();
  assert.equal(await id(page, "checkout-address").inputValue(), "المزة، شارع الجلاء، بناء 4", "her place and address are still there");
  assert.match(await id(page, "checkout-summary").innerText(), /زيت الأرغان/, "her edited cart");
  const now = await total(page);
  assert.ok(now > 142, "at the price of now: " + now);
  assert.deepEqual([(await admin()).orders, sends.length], [orders, 1], "still nothing sent");
  await shot(page, "320-never-arrived-review");
  await id(page, "checkout-confirm").click();
  await id(page, "checkout-done").waitFor();
  assert.equal((await admin()).orders, orders + 1);
  assert.notEqual(sends[0].p_request, sends[1].p_request, "the old attempt is closed, not used again");
  // The first send turns up late: it finds its attempt closed.
  const late = await page.evaluate(async ([url, body]) => {
    const key = Object.keys(localStorage).find((k) => /auth/i.test(k) && localStorage.getItem(k)?.includes("access_token"));
    const token = JSON.parse(localStorage.getItem(key)).access_token;
    return (await fetch(url, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body: JSON.stringify(body) })).json();
  }, [`${BASE}/rest/v1/rpc/customer_submit_order`, sends[0]]);
  assert.equal(late.status, "conflict");
  assert.equal((await admin()).orders, orders + 1, "no second order from the old send");
  assert.deepEqual(errors, []);
  await admin({ product: ROSE, price: 100 });
  await context.close();
});

test("an order that never arrived: she may take back what it held, and an unedited cart is only reviewed again", async () => {
  const { context, page, errors } = await ready("0944400015", [[ROSE, 2]]);
  await id(page, "checkout-summary").waitFor();
  const { orders } = await admin();
  await loseSend(page, false);
  await addOil(page);
  await id(page, "checkout-recover").click();
  await id(page, "checkout-lost-restore").click();
  await id(page, "checkout-confirm").filter({ hasText: "·" }).waitFor();
  assert.doesNotMatch(await id(page, "checkout-summary").innerText(), /زيت الأرغان/);
  assert.equal((await admin()).orders, orders);
  // Lost again, with nothing edited: one way on.
  await loseSend(page, false);
  await id(page, "checkout-recover").click();
  await id(page, "checkout-lost-continue").waitFor();
  assert.deepEqual([await id(page, "checkout-lost-restore").count(), await id(page, "checkout-lost-cart").count()], [0, 0]);
  await shot(page, "360-never-arrived");
  await id(page, "checkout-lost-continue").click();
  await id(page, "checkout-confirm").filter({ hasText: "·" }).click();
  await id(page, "checkout-done").waitFor();
  assert.equal((await admin()).orders, orders + 1);
  assert.deepEqual(errors, []);
  await context.close();
});

test("an order that did arrive, her cart edited since: it is found, never doubled, and the edit stays in her cart", async () => {
  const { context, page, errors } = await ready("0944400016", [[ROSE, 2]]);
  await id(page, "checkout-summary").waitFor();
  const { orders } = await admin();
  const sends = countSends(page);
  await loseSend(page, true);
  await addOil(page);
  await id(page, "checkout-recover").click();
  await id(page, "checkout-done").waitFor();
  assert.match(await id(page, "checkout-done-left").innerText(), /قطعة واحدة خارج هذا الطلب/);
  await shot(page, "360-arrived-edited");
  assert.deepEqual([(await admin()).orders, sends.length], [orders + 1, 1]);
  await page.waitForTimeout(900);
  await page.goto(`${BASE}/s/${stores.sara}?cart`);
  await id(page, `cart-line-${line(OIL)}`).waitFor();
  await page.waitForTimeout(900);
  assert.equal(await id(page, `cart-line-${line(ROSE)}`).count(), 0, "what was ordered left the cart");
  assert.deepEqual(errors, []);
  await context.close();
});

test("the store hid a product of the lost order: not called her edit, and once the order did arrive it never comes back", async () => {
  const { context, page, errors } = await ready("0944400017", [[ROSE, 2], [OIL, 1]]);
  await id(page, "checkout-summary").waitFor();
  const { orders } = await admin();
  /** The product hidden or shown again, and the checkout opened afresh. */
  const publish = async (published) => { await admin({ product: ROSE, published }); await page.waitForTimeout(700); await page.goto(`${BASE}/s/${stores.sara}/checkout`); };
  await loseSend(page, false);
  await publish(false);
  await id(page, "checkout-recover").click();
  await id(page, "checkout-lost-cart").waitFor();
  const now = await id(page, "checkout-lost-cart").innerText();
  assert.match(now, /سلتك الآن[\s\S]*زيت الأرغان/);
  assert.doesNotMatch(now, /تعديلك|كريم الورد/, "she edited nothing");
  await shot(page, "360-never-arrived-hidden");
  await publish(true);
  await id(page, "checkout-recover").click();
  await id(page, "checkout-lost-continue").click();
  await id(page, "checkout-confirm").filter({ hasText: "·" }).waitFor();
  // This one arrives; its product is hidden before she asks, and shown again after.
  await loseSend(page, true);
  await publish(false);
  await id(page, "checkout-recover").click();
  await id(page, "checkout-done").waitFor();
  assert.equal((await admin()).orders, orders + 1);
  await page.waitForTimeout(900);
  await publish(true);
  await page.goto(`${BASE}/s/${stores.sara}?cart`);
  await page.waitForTimeout(1500);
  assert.equal(await id(page, `cart-line-${line(ROSE)}`).count(), 0, "already ordered: not in her cart again");
  assert.equal(await id(page, `cart-line-${line(OIL)}`).count(), 0);
  assert.deepEqual(errors, []);
  await context.close();
});

test("she takes back a lost order whose product left the store: it leaves her cart again, at the prices of now, and she can order", async () => {
  const { context, page, errors } = await ready("0944400019", [[ROSE, 1], [OIL, 1]]);
  await id(page, "checkout-summary").waitFor();
  const { orders } = await admin();
  await loseSend(page, false);
  await admin({ product: OIL, published: false });
  await admin({ product: ROSE, price: 120 });
  try {
    await page.waitForTimeout(700);
    await page.goto(`${BASE}/s/${stores.sara}/checkout`);
    await id(page, "checkout-recover").click();
    await id(page, "checkout-lost-restore").click();
    // The store is asked again and answers that nothing changed since the page opened: what she took back is put to it all the same.
    await page.waitForFunction(([code, rose]) => { const { lines } = JSON.parse(localStorage.getItem(`naturecare.customer.cart.${code}`)); return lines.length === 1 && lines[0].product_id === rose && lines[0].price === 137; },
      [stores.sara, ROSE], { timeout: 10000 });
    const told = await id(page, "checkout-cart-changes").innerText();
    assert.match(told, /زيت الأرغان النقي: لم يعد في المعرض/);
    assert.match(told, /كريم الورد المرطّب: تغيّر السعر/);
    await id(page, "checkout-confirm").filter({ hasText: "·" }).waitFor();
    assert.doesNotMatch(await id(page, "checkout-summary").innerText(), /زيت الأرغان/);
    await shot(page, "360-taken-back-without-hidden");
    await id(page, "checkout-confirm").click();
    await id(page, "checkout-done").waitFor();
    assert.deepEqual([(await admin()).orders, (await admin()).latest], [orders + 1, 144]);
  } finally { await admin({ product: OIL, published: true }); await admin({ product: ROSE, price: 100 }); }
  assert.deepEqual(errors, []);
  await context.close();
});

test("a sold-out line of her cart is listed beside the lost order, whose contents would replace it", async () => {
  const { context, page, errors } = await ready("0944400018", [[ROSE, 1]]);
  await id(page, "checkout-summary").waitFor();
  await loseSend(page, false);
  await addOil(page);
  // The oil runs out: the store says so on its next reading.
  await page.route("**/rpc/customer_store_sync", async (route) => {
    // The whole store, whatever this device holds: what it says of the oil is not what it said before, nor its hash.
    const response = await route.fetch({ postData: JSON.stringify({ ...route.request().postDataJSON(), p_known: null }) }), body = await response.json();
    for (const product of body.products ?? []) if (product.id === OIL) product.available = false;
    if (body.hash) body.hash = "0".repeat(32);
    await route.fulfill({ response, json: body });
  });
  await page.goto(`${BASE}/s/${stores.sara}/p/${ROSE}`);
  await id(page, "product-add").click();
  await page.waitForTimeout(700);
  await page.goto(`${BASE}/s/${stores.sara}/checkout`);
  await id(page, "checkout-recover").click();
  await id(page, "checkout-lost-restore").waitFor();
  assert.match(await id(page, "checkout-lost-cart").innerText(), /بعد تعديلك[\s\S]*كريم الورد[\s\S]*زيت الأرغان[\s\S]*قطعة واحدة، نفد حالياً/);
  await shot(page, "360-never-arrived-sold-out");
  // The day's limit of closed attempts (the server's own test holds it): its reason, with no word of a connection.
  await page.route("**/rpc/customer_order_answer", (route) => route.fulfill({ status: 400, contentType: "application/json",
    body: JSON.stringify({ code: "P0001", message: "TOO_MANY", details: "بدأت من جديد مرات كثيرة خلال يوم. أعد المحاولة لاحقاً.", hint: null }) }));
  await id(page, "checkout-lost-continue").click();
  await id(page, "checkout-message-danger").filter({ hasText: "مرات كثيرة خلال يوم. أعد المحاولة لاحقاً. لم نرسل أي طلب." }).waitFor();
  assert.doesNotMatch(await id(page, "checkout-message-danger").innerText(), /الاتصال/);
  assert.deepEqual(errors, []);
  await context.close();
});
