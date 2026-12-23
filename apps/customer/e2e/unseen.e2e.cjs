// An order she has not seen placed, in a real browser on the isolated local server (the real functions, synthetic data):
// its answer comes after she left the page, or is lost while someone else uses the device, another store is hers, or
// another tab is open. Each time she is told of it before a second one can be sent; what she added to her cart since stays,
// what she filled in stays, and nobody is shown another person's orders, name or address.
//
//   (cd apps/customer && ./scripts/export-local.sh) && node --test apps/customer/e2e/unseen.e2e.cjs
const { test, before, after, beforeEach, afterEach } = require("node:test");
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
let server, ready, browser, muna, context, page, errors;

before(async () => {
  server = spawn(process.execPath, [path.join(ROOT, "scripts/customer-store-local.cjs"), "--port", String(PORT)], { stdio: ["ignore", "pipe", "inherit"] });
  ready = await new Promise((resolve, reject) => {
    let out = "";
    server.stdout.on("data", (d) => { out += d; const line = out.split("\n").find((l) => l.startsWith("{")); if (line) resolve(JSON.parse(line)); });
    server.on("exit", (code) => reject(new Error(`server exited ${code}`)));
  });
  browser = await chromium.launch(process.env.CI ? {} : { executablePath: process.env.BROWSER_BINARY || "/opt/pw-browsers/chromium" });
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
  await open();
  await page.goto(`${BASE}/orders/${ready.reorder.order}`);
  await id("order-sign-in").click();
  await signIn(ready.reorder.phone);
  await id("order-receipt").waitFor();
  muna = await context.storageState();
  await context.close();
});
after(async () => { await browser?.close(); server?.kill(); });
beforeEach(() => open(muna));
afterEach(async () => { assert.deepEqual(errors, []); await context.close(); });

async function open(storageState) {
  context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: "ar-SY", storageState });
  errors = [];
  context.on("page", (p) => { p.setDefaultTimeout(15000); p.on("pageerror", (e) => errors.push(String(e))); });
  page = await context.newPage();
}
const id = (testId, on = page) => on.getByTestId(testId);
const admin = async (change = {}) => (await fetch(`${BASE}/local/admin`, { method: "POST", body: JSON.stringify(change) })).json();
const orders = async () => (await admin()).orders;
const text = async (testId, on = page) => (await id(testId, on).innerText()).replace(/\s+/g, " ");
const shot = async (name) => { if (!SHOTS) return; await page.waitForTimeout(500); await page.screenshot({ path: path.join(SHOTS, `${name}.png`) }); };
const cart = (code = ready.stores.rana) => page.evaluate((c) => (JSON.parse(localStorage.getItem(`naturecare.customer.cart.${c}`) || "{}").lines ?? []).map((l) => l.product_id), code);
const unseen = () => page.evaluate(() => Object.entries(localStorage).filter(([k]) => k.includes(".attempt.")).map(([k, v]) => k + v).join(""));
const priced = (on = page) => id("checkout-confirm", on).filter({ hasText: "·" }).waitFor();

async function signIn(number, name) {
  await id("sign-in-phone").fill(number);
  await id("sign-in-send").click();
  await page.keyboard.type((await id("sign-in-demo").innerText()).match(/\d{6}/)[0]);
  if (name) { await id("sign-in-name").fill(name); await id("sign-in-name-done").click(); }
  await id("sign-in").waitFor({ state: "detached" });
}
/** A new customer of Sara's, whose store has the oil too. */
let nours = 0;
async function nour() {
  await context.close();
  await open();
  await page.goto(`${BASE}/s/${ready.stores.sara}/checkout`);
  await id("checkout-open-sign-in").click();
  await signIn(`094440008${nours++}`, "نور التجريبية");
  await page.waitForTimeout(1000);
}
let salmaKnown = false;
/** The next person, on the checkout the first one signed out of. */
async function salma() {
  await id("checkout-sign-out").click();
  await id("checkout-open-sign-in").click();
  await signIn("0944400077", salmaKnown ? undefined : "سلمى أخرى");
  salmaKnown = true;
}
async function choose(area, on = page) {
  await id("checkout-place", on).getByRole("button").first().click();
  await on.getByText("Damascus").last().click();
  await on.getByText(area).last().click();
}
/** Into the checkout as she does it, from the store, so Back leads there. */
async function toCheckout(code = ready.stores.rana) {
  await page.goto(`${BASE}/s/${code}/p/${ROSE}`);
  await id("product-add").click();
  await page.waitForTimeout(900);
  await page.goto(`${BASE}/s/${code}`);
  await id("cart-bar").click();
  await id("cart-checkout").click();
  await id("checkout").waitFor();
}
async function filled(on = page, area = "Mazza", address = "شارع الثورة، بناء 3") {
  await choose(area, on);
  await id("checkout-address", on).fill(address);
  await priced(on);
}
async function openReorder(on = page) {
  await on.goto(`${BASE}/orders/${ready.reorder.order}/reorder`);
  await id("reorder-confirm", on).click();
  await id("checkout", on).waitFor();
}
/** The order leaves and its answer never comes back; `arrives`: whether the server got it. */
async function lose(arrives, on = page) {
  await on.route("**/rpc/customer_submit_order", async (r) => { if (arrives) await r.fetch(); await r.abort("failed"); }, { times: 1 });
  await id("checkout-confirm", on).click();
  await id("checkout-sent", on).waitFor();
}
/** The order leaves and its answer waits until it is let through. */
async function hold() {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const landed = new Promise((resolve) => {
    void page.route("**/rpc/customer_submit_order", async (r) => { const answer = await r.fetch(); resolve(); await gate; await r.fulfill({ response: answer }); }, { times: 1 });
  });
  await id("checkout-confirm").click();
  await landed;
  return release;
}
const forgetPlaced = () => page.evaluate(() => Object.keys(localStorage).filter((k) => k.includes("reorder-placed")).forEach((k) => localStorage.removeItem(k)));

test("back in the store while her order is on its way: she is told it arrived, its products leave the cart, and what she added stays", async () => {
  await nour();
  await toCheckout(ready.stores.sara);
  await filled();
  const n = await orders();
  const answer = await hold();
  await id("checkout-back").click();
  await id(`tile-${OIL}`).first().click();
  await id("product-add").click();
  await page.waitForTimeout(1800); // her cart is saved to her account, over the order's own change of it
  answer();
  await page.getByText(/وصل طلبك رقم/).waitFor();
  await shot("390-arrived-in-store");
  await page.waitForTimeout(1500);
  assert.deepEqual(await cart(ready.stores.sara), [OIL]);
  assert.equal(await unseen(), "", "told, so nothing is left to ask");
  await page.goto(`${BASE}/s/${ready.stores.sara}/checkout`);
  await filled();
  await id("checkout-confirm").click();
  await id("checkout-done").waitFor();
  assert.equal(await orders(), n + 2, "the second order is the oil she chose");
  assert.deepEqual(await cart(ready.stores.sara), []);
});

test("a product added just before the answer comes stays in her cart", async () => {
  await nour();
  await toCheckout(ready.stores.sara);
  await filled();
  const answer = await hold();
  await id("checkout-back").click();
  await id(`tile-${OIL}`).first().click();
  await id("product-add").click();
  answer();
  await page.getByText(/وصل طلبك رقم/).waitFor();
  await page.waitForTimeout(1800);
  assert.deepEqual(await cart(ready.stores.sara), [OIL]);
  // Her account holds the same: emptied on this device, it comes back from there.
  await page.evaluate((c) => localStorage.removeItem(`naturecare.customer.cart.${c}`), ready.stores.sara);
  await page.reload();
  await page.waitForTimeout(1800);
  assert.deepEqual(await cart(ready.stores.sara), [OIL]);
});

test("on «طلباتي» when the answer comes: her next checkout shows that order first, and only then lets her order again", async () => {
  await toCheckout();
  await filled();
  const n = await orders();
  const answer = await hold();
  await id("checkout-back").click();
  await id("store-orders").click();
  await id("orders").first().waitFor();
  await id("store-orders").waitFor({ state: "detached" });
  answer();
  await page.waitForFunction(() => Object.entries(localStorage).some(([k, v]) => k.includes(".attempt.") && v.includes('"answered"')));
  await page.goto(`${BASE}/s/${ready.stores.rana}/checkout`);
  await id("checkout-sent").waitFor();
  assert.match(await text("checkout-sent"), /سجّلنا طلبك السابق/);
  await shot("390-answered-away");
  await id("checkout-recover").click();
  await id("checkout-done").waitFor();
  await page.waitForTimeout(1200);
  assert.deepEqual(await cart(), []);
  assert.equal(await orders(), n + 1);
  assert.equal(await unseen(), "");
});

test("another person orders on the same device meanwhile: the first one is still asked about hers", async () => {
  await openReorder();
  await priced();
  const n = await orders();
  await lose(true);
  await forgetPlaced();
  await salma();
  await toCheckout();
  assert.equal(await id("checkout-sent").count(), 0);
  await filled();
  await id("checkout-confirm").click();
  await id("checkout-done").waitFor();
  assert.equal(await orders(), n + 2);
  await page.goto(`${BASE}/s/${ready.stores.rana}/checkout`);
  await id("checkout-sign-out").click();
  await id("checkout-open-sign-in").click();
  await signIn(ready.reorder.phone);
  await openReorder();
  await id("checkout-recover").click();
  await id("checkout-done").waitFor();
  assert.equal(await orders(), n + 2, "found, not sent again");
});

test("a lost cart order found after signing out and in: its product leaves her cart", async () => {
  await toCheckout();
  await filled();
  const n = await orders();
  await lose(true);
  await page.reload();
  await id("checkout-sent").waitFor();
  await page.waitForTimeout(1500);
  await id("checkout-sign-out").click();
  await id("checkout-open-sign-in").click();
  await signIn(ready.reorder.phone);
  await id("checkout-recover").click();
  await id("checkout-done").waitFor();
  await page.waitForTimeout(1500);
  assert.deepEqual(await cart(), []);
  assert.equal(await orders(), n + 1);
});

test("the next person sees nothing of the first one's orders, name or address, with the connection down too", async () => {
  await page.goto(`${BASE}/orders`);
  await page.locator('[data-testid^="order-card-"]').last().click();
  await id("order-reorder").click();
  await id("reorder-confirm").click();
  await priced();
  await salma();
  await page.route("**/rpc/customer_order_view", (r) => r.abort("failed"));
  const seen = [];
  const look = async () => { for (let i = 0; i < 8; i++) { seen.push(await page.locator("body").innerText()); await page.waitForTimeout(150); } };
  await id("checkout-back").click();
  await look();
  await page.goBack();
  await look();
  await page.unroute("**/rpc/customer_order_view");
  await page.goBack();
  await look();
  await id("orders").first().waitFor();
  await page.waitForTimeout(1500);
  await look();
  assert.doesNotMatch(seen.join("\n"), /منى|0944300|٠٩٤٤٣٠٠/);
  assert.equal(await page.locator('[data-testid^="order-card-"]').count(), 1, "her own order only");
});

test("a tab left open on the first person's confirmation starts over for whoever is signed in now", async () => {
  await forgetPlacedOnce();
  await openReorder();
  await priced();
  const old = await context.newPage();
  await openReorder(old);
  await priced(old);
  const n = await orders();
  await page.bringToFront();
  await salma();
  await old.bringToFront();
  await id("checkout-confirm", old).click();
  await id("checkout-reorder-gone", old).waitFor();
  assert.doesNotMatch(await old.locator("body").innerText(), /منى/);
  assert.equal(await unseen(), "");
  assert.equal(await orders(), n);
});

test("two tabs on one cart: the second does not order it again, and what she filled in there outlives the first one's lost order", async () => {
  await admin({ serve: "Kafarsouseh" });
  await toCheckout();
  await filled();
  const second = await context.newPage();
  await second.goto(`${BASE}/s/${ready.stores.rana}/checkout`);
  await id("checkout-place", second).waitFor();
  await filled(second, "Kafarsouseh", "عنوان جديد في كفرسوسة");
  const n = await orders();
  await page.bringToFront();
  await lose(false);
  await second.bringToFront();
  await id("checkout-confirm", second).click();
  await id("checkout-recover", second).click();
  await id("checkout-lost-continue", second).click();
  await priced(second);
  assert.match(await text("checkout-place", second), /Kafarsouseh/);
  assert.equal(await id("checkout-address", second).inputValue(), "عنوان جديد في كفرسوسة");
  await page.bringToFront();
  await page.goto(`${BASE}/s/${ready.stores.rana}/checkout`);
  await id("checkout-place").waitFor();
  await filled();
  await id("checkout-confirm").click();
  await id("checkout-done").waitFor();
  await page.waitForTimeout(1200);
  await second.bringToFront();
  await id("checkout-confirm", second).click();
  await second.getByText(/تغيّرت سلتك في نافذة أخرى|سلتك فارغة/).first().waitFor();
  await second.waitForTimeout(800);
  assert.equal(await orders(), n + 1);
});

test("two tabs on one cart confirmed at the same moment: one order", async () => {
  await toCheckout();
  await filled();
  const second = await context.newPage();
  await second.goto(`${BASE}/s/${ready.stores.rana}/checkout`);
  await id("checkout-place", second).waitFor();
  await filled(second);
  const n = await orders();
  const tap = () => document.querySelector('[data-testid="checkout-confirm"]').click();
  await Promise.all([page.evaluate(tap), second.evaluate(tap)]);
  const [first, other] = await Promise.race([[page, second], [second, page]].map(async ([a, b]) => { await id("checkout-done", a).waitFor(); return [a, b]; }));
  assert.ok(first);
  await other.bringToFront();
  await id("checkout-sent", other).or(other.getByText("تغيّرت سلتك في نافذة أخرى")).first().waitFor();
  await other.waitForTimeout(1500);
  assert.equal(await orders(), n + 1);
});

// Last: it moves her account to another store.
test("a lost reorder, then her account moved and its products taken through the cart of the new store: asked about first", async () => {
  await forgetPlacedOnce();
  await openReorder();
  await priced();
  const n = await orders();
  await lose(true);
  await page.goto(`${BASE}/s/${ready.stores.sara}/checkout`);
  await id("checkout-switch").click();
  await id("checkout-linked-elsewhere").waitFor({ state: "detached" });
  await page.goto(`${BASE}/orders/${ready.reorder.order}/reorder`);
  await id("reorder-cart").click();
  await id("cart-checkout").click();
  await id("checkout-sent").waitFor();
  assert.match(await text("checkout-sent"), /رنا/, "the store it went to is named");
  await shot("390-lost-elsewhere");
  await id("checkout-recover").click();
  await id("checkout-done").waitFor();
  assert.match(await text("checkout-done-follows"), /رنا/);
  assert.equal(await orders(), n + 1);
  assert.ok((await cart(ready.stores.sara)).includes(ROSE), "this store's cart is hers to decide on");
});
async function forgetPlacedOnce() { await page.goto(BASE); await forgetPlaced(); }
