// Her order at its last moment, in a real browser on the isolated local server (the real functions, synthetic data;
// owner's acceptance request of 22 December 2026, section 2): a price that rises after her review is shown beside the
// old one and needs her yes before one order is placed at it; an answer lost on the way is asked for again, after the
// page was closed too, and never becomes a second order; a product hidden while she orders leaves the order with a word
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
  assert.deepEqual([(await admin()).orders, (await admin()).dearest], [orders + 1, 144]);
  assert.deepEqual(errors, []);
  await admin({ product: ROSE, price: 100 });
  await context.close();
});

test("an answer lost on the way: the same order is asked for again, after closing the page too, and there is only one", async () => {
  const { context, page, errors } = await ready("0944400012", [[ROSE, 2]]);
  await id(page, "checkout-summary").waitFor();
  const { orders } = await admin();
  // The server places the order; its answer never arrives, twice.
  let lost = 0;
  const lose = async (route) => { await route.fetch(); lost++; await route.abort("failed"); };
  await page.route("**/rpc/customer_submit_order", lose);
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
  assert.equal((await admin()).orders, orders + 1, "one order for three sends");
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
