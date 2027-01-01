// An order she has not seen placed, in a real browser on the isolated local server (the real functions, synthetic data):
// its answer comes after she left the page, or is lost while someone else uses the device, another store is hers, or
// another tab is open. Each time she is told of it before a second one can be sent; what she added to her cart since stays,
// what she filled in stays, and nobody is shown another person's orders, name or address.
//
//   (cd apps/customer && ./scripts/export-local.sh) && node --test apps/customer/e2e/{unseen,shared}.e2e.cjs
const { test, before, after, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const path = require("node:path");
const fs = require("node:fs");
const { chromium } = require("playwright");
const { add: addHere } = require("./steps.cjs");

const ROOT = path.resolve(__dirname, "../../..");
const PORT = Number(process.env.PORT || 8787);
const BASE = `http://127.0.0.1:${PORT}`;
const SHOTS = process.env.SHOTS;
const ROSE = "00000000-0000-4000-8000-000000000001";
const OIL = "00000000-0000-4000-8000-000000000004";
// Two groups in the checks: a device of her own, and one shared with another person or another tab (shared.e2e.cjs).
const hers = (name, run) => process.env.SHARED || test(name, run);
const shared = (name, run) => process.env.SHARED && test(name, run);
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
  await signIn(`09444001${String(nours++).padStart(2, "0")}`, "نور التجريبية");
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
const mainAddress = "شارع الثورة، بناء 3";
/** A new order needs an explicit choice even when the previous address is the default.
 *  Each tab picks its own address. Reusing an exact match leaves the account's default intact. */
async function confirmAddress(on, area, address) {
  await id("address-add", on).or(id("newAddress",on)).first().waitFor();
  const saved = on.locator("button.ad-head").filter({ hasText: area }).filter({ hasText: address });
  if (await saved.count()) {
    await saved.first().click();
  } else {
    if(!await id("newAddress",on).isVisible())await id("address-add", on).click();
    if(!await id("address-province",on).inputValue())assert.ok(await id("address-area", on).isDisabled(), "the province comes first");
    await id("address-province", on).selectOption({ label: "Damascus" });
    await id("address-area", on).selectOption({ label: area });
    await id("address-detail", on).fill(address);
    await id("address-save", on).click();
  }
  await saved.first().or(id("checkout-address-detail",on)).first().waitFor();
  if(await saved.count()){
  assert.equal(await saved.first().getAttribute("aria-pressed"), "true");
  await id("address-confirm", on).click();
  }
  await id("checkout-address-detail", on).waitFor();
  assert.equal(await text("checkout-address-detail", on), address);
  assert.ok((await text("checkout-place", on)).includes(area));
}
async function reviewCart() {
  await id("cart-checkout").click();
  // When the account is still being restored, the address picker is entered from checkout.
  await id("address-add").or(id("newAddress")).or(id("checkout-select-address")).first().waitFor();
  if (!await id("newAddress").isVisible()&&!await id("address-add").isVisible()) await id("checkout-select-address").click();
  await confirmAddress(page, "Mazza", mainAddress);
}
/** Into the checkout as she does it, from the store, so Back leads there. */
async function toCheckout(code = ready.stores.rana) {
  await page.goto(`${BASE}/s/${code}/p/${ROSE}`);
  await addHere(page);
  await page.waitForTimeout(900);
  await page.goto(`${BASE}/s/${code}`);
  await id("tab-cart").click();
  await reviewCart();
  await id("checkout").waitFor();
}
async function filled(on = page, area = "Mazza", address = mainAddress) {
  await id("checkout-select-address", on).waitFor();
  if (await id("newAddress",on).isVisible()) await confirmAddress(on,area,address);
  if (!await id("checkout-address-detail", on).isVisible() || await text("checkout-address-detail", on) !== address) {
    await id("checkout-select-address", on).click();
    await confirmAddress(on, area, address);
  }
  assert.ok((await text("checkout-place", on)).includes(area));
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

hers("back in the store while her order is on its way: she is told it arrived, its products leave the cart, and what she added stays", async () => {
  await nour();
  await toCheckout(ready.stores.sara);
  await filled();
  const n = await orders();
  const answer = await hold();
  await id("checkout-back").click();
  await id(`tile-${OIL}`).first().click();
  await addHere(page);
  await page.waitForTimeout(1800); // her cart is saved to her account, over the order's own change of it
  answer();
  await page.getByText(/استلمنا طلبك رقم/).waitFor();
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

hers("a product added just before the answer comes stays in her cart", async () => {
  await nour();
  await toCheckout(ready.stores.sara);
  await filled();
  const answer = await hold();
  await id("checkout-back").click();
  await id(`tile-${OIL}`).first().click();
  await addHere(page);
  answer();
  await page.getByText(/استلمنا طلبك رقم/).waitFor();
  await page.waitForTimeout(1800);
  assert.deepEqual(await cart(ready.stores.sara), [OIL]);
  // Her account holds the same: emptied on this device, it comes back from there.
  await page.evaluate((c) => localStorage.removeItem(`naturecare.customer.cart.${c}`), ready.stores.sara);
  await page.reload();
  await page.waitForTimeout(1800);
  assert.deepEqual(await cart(ready.stores.sara), [OIL]);
});

hers("on «طلباتي» when the answer comes: her next checkout shows that order first, and only then lets her order again", async () => {
  await toCheckout();
  await filled();
  const n = await orders();
  const answer = await hold();
  await id("checkout-back").click();
  await id("tab-orders").click();
  await id("orders").first().waitFor();
  await id("store-cover").waitFor({ state: "detached" });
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

shared("another person orders on the same device meanwhile: the first one is still asked about hers", async () => {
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

hers("a lost cart order found after signing out and in: its product leaves her cart", async () => {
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

shared("the next person sees nothing of the first one's orders, name or address, with the connection down too", async () => {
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

shared("tabs left open on the first person's comparison and confirmation start over for whoever is signed in now", async () => {
  await forgetPlacedOnce();
  await openReorder();
  await priced();
  const old = await context.newPage(), compared = await context.newPage();
  await openReorder(old);
  await priced(old);
  await compared.goto(`${BASE}/orders/${ready.reorder.order}/reorder`);
  await id("reorder-confirm", compared).waitFor();
  const n = await orders();
  await page.bringToFront();
  await salma();
  await old.bringToFront();
  await id("checkout-open-sign-in", old).or(id("checkout-reorder-gone", old)).first().waitFor();
  await compared.bringToFront();
  await id("reorder-confirm", compared).waitFor({ state: "detached" });
  await compared.waitForTimeout(1500);
  for (const tab of [old, compared]) assert.doesNotMatch(await tab.locator("body").innerText(), /منى|0944300|٠٩٤٤٣٠٠/);
  assert.equal(await page.evaluate(() => Object.values(localStorage).some((v) => /منى|0944300/.test(v))), false);
  assert.equal(await unseen(), "");
  assert.equal(await orders(), n);
});

shared("a store left open by the first person: what the next one adds there joins her own cart only", async () => {
  await nour();
  await toCheckout(ready.stores.sara);
  await page.waitForTimeout(900);
  const store = await context.newPage();
  await store.goto(`${BASE}/s/${ready.stores.sara}`);
  await id("tab-cart", store).waitFor();
  await store.waitForTimeout(1200);
  await page.bringToFront();
  await id("checkout-sign-out").click();
  await id("checkout-open-sign-in").click();
  await signIn(`09444001${String(nours++).padStart(2, "0")}`, "سمر التجريبية");
  await page.waitForTimeout(1200);
  await store.bringToFront();
  await id(`tile-${OIL}`, store).first().click();
  await addHere(store);
  await store.waitForTimeout(2000);
  assert.deepEqual(await cart(ready.stores.sara), [OIL]);
  await page.evaluate((c) => localStorage.removeItem(`naturecare.customer.cart.${c}`), ready.stores.sara);
  await store.reload();
  await store.waitForTimeout(1800);
  assert.deepEqual(await cart(ready.stores.sara), [OIL], "her account holds the same");
});

hers("the answer comes as the page slides away: she is told in the store", async () => {
  for (const gap of [20, 150]) {
    await nour();
    await toCheckout(ready.stores.sara);
    await filled();
    const answer = await hold();
    await page.evaluate(() => document.querySelector('[data-testid="checkout-back"]').click());
    await page.waitForTimeout(gap);
    answer();
    await page.getByText(/استلمنا طلبك رقم/).waitFor();
    await page.waitForTimeout(1200);
    assert.deepEqual(await cart(ready.stores.sara), []);
    assert.equal(await unseen(), "");
  }
});

hers("she left and it was not placed, or its answer was lost: she is told so, with the way back to it", async () => {
  const n = await orders();
  for (const [reply, title] of [
    [{ json: { status: "intake_paused" } }, "لم نسجّل طلبك"],
    [{ status: 400, json: { code: "P0001", message: "X", details: "سبب من الخادم.", hint: null } }, "لم نسجّل طلبك"],
    [null, "لم يصلنا تأكيد طلبك"],
  ]) {
    await nour();
    await toCheckout(ready.stores.sara);
    await filled();
    await page.route("**/rpc/customer_submit_order", async (r) => { await new Promise((go) => setTimeout(go, 1500)); await (reply ? r.fulfill(reply) : r.abort("failed")); }, { times: 1 });
    await id("checkout-confirm").click();
    await id("checkout-back").click();
    await page.getByText(title, { exact: true }).waitFor();
    await page.waitForTimeout(4500);
    await shot(`390-${reply ? "unplaced" : "unanswered"}-in-store`);
    await page.getByText("افتح الطلب").click();
    await id(reply ? "checkout-place" : "checkout-sent").waitFor();
    assert.deepEqual(await cart(ready.stores.sara), [ROSE]);
  }
  assert.equal(await orders(), n);
});

hers("the answer comes while she is in another app: she is told when she is back", async () => {
  await nour();
  await toCheckout(ready.stores.sara);
  await filled();
  const answer = await hold();
  await id("checkout-back").click();
  await id("checkout").waitFor({ state: "detached" });
  await page.evaluate(() => { Object.defineProperty(document, "visibilityState", { get: () => "hidden", configurable: true }); document.dispatchEvent(new Event("visibilitychange")); });
  answer();
  await page.waitForTimeout(5000);
  assert.notEqual(await unseen(), "", "kept until she has seen it");
  await page.evaluate(() => { delete document.visibilityState; document.dispatchEvent(new Event("visibilitychange")); });
  await page.getByText(/استلمنا طلبك رقم/).waitFor();
  await page.waitForTimeout(800);
  assert.equal(await unseen(), "");
});

hers("a product added right after an order, before her account is read again, stays", async () => {
  await nour();
  await toCheckout(ready.stores.sara);
  await filled();
  await page.route("**/rpc/customer_session", async (r) => { await new Promise((go) => setTimeout(go, 4000)); await r.continue(); });
  await id("checkout-confirm").click();
  await id("checkout-done").waitFor();
  await id("checkout-done-back").click();
  await id(`tile-${OIL}`).first().click();
  await addHere(page);
  await page.waitForTimeout(7000);
  assert.deepEqual(await cart(ready.stores.sara), [OIL]);
});

hers("the checkout twice in her history: after Back, the button still confirms, and a changed price is shown", async () => {
  await nour();
  await toCheckout(ready.stores.sara);
  await filled();
  await page.evaluate(() => { history.pushState({ depth: (history.state?.depth ?? 0) + 1 }, "", location.href); });
  await id("checkout-back").click();
  await page.waitForTimeout(600);
  await priced();
  const n = await orders();
  await admin({ product: ROSE, price: 140 });
  try {
    await id("checkout-confirm").click();
    await id("checkout-changed").waitFor();
    assert.equal(await orders(), n);
  } finally { await admin({ product: ROSE, price: 115 }); }
});

hers("her session ended while the checkout was open: confirming asks her to sign in, and her cart stays", async () => {
  await nour();
  await toCheckout(ready.stores.sara);
  await filled();
  const n = await orders();
  await page.route("**/auth/v1/token**", (r) => r.fulfill({ status: 400, json: { code: "refresh_token_not_found", error_code: "refresh_token_not_found", msg: "Invalid Refresh Token" } }));
  await page.evaluate(() => { const k = "naturecare.customer.auth", v = JSON.parse(localStorage.getItem(k)); v.expires_at = Math.floor(Date.now() / 1000) - 10; localStorage.setItem(k, JSON.stringify(v)); });
  await id("checkout-confirm").click();
  await id("checkout-open-sign-in").waitFor();
  assert.deepEqual(await cart(ready.stores.sara), [ROSE]);
  assert.equal(await orders(), n);
});

const counts = () => page.evaluate((c) => (JSON.parse(localStorage.getItem(`naturecare.customer.cart.${c}`) || "{}").lines ?? []).map((l) => l.qty), ready.stores.sara);
/** Raises a count and lowers it again `wait` ms later, on a slow line. */
async function raiseAndLower(wait) {
  // A request still held when the line is quick again is sent on by the browser itself, and cannot be sent on twice.
  await context.route("**/rpc/**", async (r) => { await new Promise((go) => setTimeout(go, 1200)); await r.continue().catch(() => {}); });
  await page.goto(`${BASE}/s/${ready.stores.sara}?cart`);
  await page.getByRole("button", { name: /^زد عدد/ }).first().waitFor();
  await page.waitForTimeout(4500);
  await page.getByRole("button", { name: /^زد عدد/ }).first().click();
  await page.waitForTimeout(wait);
  assert.deepEqual(await counts(), [2]);
  await page.getByRole("button", { name: /^أنقص عدد/ }).first().click();
  await page.waitForTimeout(9000);
  assert.deepEqual(await counts(), [1]);
  await context.unroute("**/rpc/**");
  await page.evaluate((c) => localStorage.removeItem(`naturecare.customer.cart.${c}`), ready.stores.sara);
  await page.reload();
  await page.waitForTimeout(1800);
  assert.deepEqual(await counts(), [1], "her account holds the same");
}
hers("a save that landed unheard: the count she lowers after it stays lowered", async () => {
  await nour();
  await toCheckout(ready.stores.sara);
  await page.goto(`${BASE}/s/${ready.stores.sara}?cart`);
  await page.waitForTimeout(1800);
  await page.route("**/rpc/customer_cart_save", async (r) => { await r.fetch(); await r.abort("failed"); }, { times: 1 });
  await page.getByRole("button", { name: /^زد عدد/ }).first().click();
  await page.waitForTimeout(1800);
  await page.getByRole("button", { name: /^أنقص عدد/ }).first().click();
  await page.waitForTimeout(3500);
  assert.deepEqual(await held(page), [[[ROSE, 1]], [[ROSE, 1]]]);
});
hers("signed out and in again as herself before a slow save is answered: her account keeps its cart", async () => {
  await nour();
  const number = `09444001${String(nours - 1).padStart(2, "0")}`;
  await toCheckout(ready.stores.sara);
  await page.goto(`${BASE}/s/${ready.stores.sara}/p/${OIL}`);
  await page.waitForTimeout(1500);
  const landed = page.waitForEvent("requestfinished", (r) => r.url().endsWith("/rpc/customer_cart_save"));
  await page.route("**/rpc/customer_cart_save", async (r) => { const answer = await r.fetch(); await new Promise((go) => setTimeout(go, 9000)); await r.fulfill({ response: answer }); }, { times: 1 });
  await addHere(page);
  await page.waitForTimeout(1200);
  if (!await id("cart-checkout").isVisible()) { await id("product-back").click(); await id("tab-cart").click(); }
  await reviewCart();
  await id("checkout-sign-out").click();
  await id("checkout-open-sign-in").click();
  await signIn(number);
  await landed;
  await page.waitForTimeout(3000);
  assert.deepEqual(await held(page), [[[ROSE, 1], [OIL, 1]].sort(), [[ROSE, 1], [OIL, 1]].sort()]);
});
hers("a product her device had no room to keep stays on her account", async () => {
  await nour();
  await toCheckout(ready.stores.sara);
  await page.addInitScript((oil) => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) { if (sessionStorage.full && /[.]cart[.][^.]+$/.test(k) && v.includes(oil)) throw new DOMException("full", "QuotaExceededError"); set.call(this, k, v); };
  }, OIL);
  await page.goto(`${BASE}/s/${ready.stores.sara}/p/${OIL}`);
  await page.evaluate(() => { sessionStorage.full = "1"; });
  await page.waitForTimeout(1500);
  await addHere(page);
  await page.waitForTimeout(2500);
  await page.reload();
  await page.waitForTimeout(3000);
  await page.evaluate(() => { sessionStorage.removeItem("full"); });
  assert.deepEqual((await held(page))[1], [[ROSE, 1], [OIL, 1]].sort());
});
hers("signing in again after her session ended: leaving for the message with the code keeps her place", async () => {
  await nour();
  await toCheckout(ready.stores.sara);
  await filled();
  await page.route("**/auth/v1/token**", (r) => r.fulfill({ status: 400, json: { code: "refresh_token_not_found", error_code: "refresh_token_not_found", msg: "Invalid Refresh Token" } }));
  await page.evaluate(() => { const k = "naturecare.customer.auth", v = JSON.parse(localStorage.getItem(k)); v.expires_at = Math.floor(Date.now() / 1000) - 10; localStorage.setItem(k, JSON.stringify(v)); });
  await id("checkout-confirm").click();
  await id("checkout-open-sign-in").click();
  await id("sign-in-phone").fill("0944400199");
  await id("sign-in-send").click();
  await id("sign-in-demo").waitFor();
  await page.evaluate(() => { document.dispatchEvent(new Event("visibilitychange")); window.dispatchEvent(new Event("focus")); });
  await page.waitForTimeout(2000);
  assert.ok(await id("sign-in-demo").isVisible());
});
hers("a count she raises then lowers while it is still being saved stays as she left it", async () => {
  await nour();
  await toCheckout(ready.stores.sara);
  await raiseAndLower(900);
});
shared("the same with the store open in a second tab", async () => {
  await nour();
  await toCheckout(ready.stores.sara);
  const second = await context.newPage();
  await second.goto(`${BASE}/s/${ready.stores.sara}`);
  await id("tab-cart", second).waitFor();
  await second.waitForTimeout(1200);
  await page.bringToFront();
  await raiseAndLower(2200);
});

shared("two tabs: what one ordered does not come back when she adds a product in the other", async () => {
  await nour();
  await toCheckout(ready.stores.sara);
  const store = await context.newPage();
  await store.goto(`${BASE}/s/${ready.stores.sara}`);
  await id("tab-cart", store).waitFor();
  await store.waitForTimeout(1200);
  await page.bringToFront();
  await filled();
  await id("checkout-confirm").click();
  await id("checkout-done").waitFor();
  await page.waitForTimeout(1200);
  await store.bringToFront();
  await id(`tile-${OIL}`, store).first().click();
  await addHere(store);
  await store.waitForTimeout(2500);
  assert.deepEqual(await cart(ready.stores.sara), [OIL]);
  await store.evaluate((c) => localStorage.removeItem(`naturecare.customer.cart.${c}`), ready.stores.sara);
  await store.reload();
  await store.waitForTimeout(1800);
  assert.deepEqual(await cart(ready.stores.sara), [OIL], "nor from her account");
});

/** What her cart holds on the device, then on her account: [product, count]. */
const held = async (on) => {
  const kept = () => on.evaluate((c) => (JSON.parse(localStorage.getItem(`naturecare.customer.cart.${c}`) || "{}").lines ?? []).map((l) => [l.product_id, l.qty]).sort(), ready.stores.sara);
  const device = await kept();
  await on.evaluate((c) => localStorage.removeItem(`naturecare.customer.cart.${c}`), ready.stores.sara);
  await on.reload();
  await on.waitForTimeout(1800);
  return [device, await kept()];
};
const add = async (product, on = page) => {
  if (!new URL(on.url()).pathname.endsWith(ready.stores.sara)) await on.goto(`${BASE}/s/${ready.stores.sara}`);
  await id(`tile-${product}`, on).or(id(`pin-${product}`, on)).first().click(); // a recommended product stands on her shelf of them
  await addHere(on);
};
/** The store in two tabs, one rose in her cart. */
async function twoTabs() {
  await nour();
  await toCheckout(ready.stores.sara);
  await id("checkout-back").click();
  await page.waitForTimeout(1500);
  const second = await context.newPage();
  await second.goto(`${BASE}/s/${ready.stores.sara}`);
  await id("tab-cart", second).waitFor();
  await second.waitForTimeout(1500);
  await page.bringToFront();
  return second;
}
const loseSave = () => page.route("**/rpc/customer_cart_save", (r) => r.abort("failed"), { times: 1 });

shared("a product added in one tab while her order leaves from the other on a slow line stays, on the device and her account", async () => {
  const second = await twoTabs();
  if (!await id("cart-checkout").isVisible()) await id("tab-cart").click();
  await reviewCart();
  await filled();
  const n = await orders();
  await context.route("**/rpc/**", async (r) => { await new Promise((go) => setTimeout(go, 1500)); const answer = await r.fetch(); await new Promise((go) => setTimeout(go, 750)); await r.fulfill({ response: answer }).catch(() => {}); });
  await id("checkout-confirm").click();
  await page.waitForTimeout(200);
  await second.bringToFront();
  await add(OIL, second);
  await second.waitForTimeout(16000);
  await context.unroute("**/rpc/**");
  assert.equal(await orders(), n + 1);
  assert.deepEqual(await held(second), [[[OIL, 1]], [[OIL, 1]]]);
});

shared("a product one tab could not save, or had no time to, is saved by the other, and one it removed stays removed", async () => {
  const second = await twoTabs();
  if (await id("cart-close").isVisible()) await id("cart-close").click();
  await loseSave();
  await add(OIL);
  await page.waitForTimeout(1800);
  await second.bringToFront();
  await add(ROSE, second);
  await second.waitForTimeout(4000);
  assert.deepEqual(await held(second), [[[ROSE, 2], [OIL, 1]].sort(), [[ROSE, 2], [OIL, 1]].sort()], "a save that failed");
  await page.bringToFront();
  await page.goto(`${BASE}/s/${ready.stores.sara}?cart`);
  await page.waitForTimeout(1500);
  await loseSave();
  await page.locator(`[data-testid^="cart-remove-${OIL}"]`).click();
  await page.waitForTimeout(1800);
  await second.bringToFront();
  await add(ROSE, second);
  await second.waitForTimeout(4000);
  assert.deepEqual(await held(second), [[[ROSE, 3]], [[ROSE, 3]]], "a removal that was not saved");
  await page.goto(`${BASE}/s/${ready.stores.sara}/p/${OIL}`);
  await addHere(page);
  await page.waitForTimeout(150);
  await page.close();
  await second.waitForTimeout(3500);
  assert.deepEqual(await held(second), [[[ROSE, 3], [OIL, 1]].sort(), [[ROSE, 3], [OIL, 1]].sort()], "a tab closed at once");
});

shared("a save that is never answered in one tab does not hold back what she adds in the other", async () => {
  const second = await twoTabs();
  if (await id("cart-close").isVisible()) await id("cart-close").click();
  await page.route("**/rpc/customer_cart_save", () => {}, { times: 1 });
  await add(ROSE);
  await page.waitForTimeout(1500);
  await second.bringToFront();
  await add(OIL, second);
  await second.waitForTimeout(25000);
  assert.deepEqual(await held(second), [[[ROSE, 2], [OIL, 1]].sort(), [[ROSE, 2], [OIL, 1]].sort()]);
});

shared("two tabs that read the store at different prices do not write the cart back and forth", async () => {
  await nour();
  await toCheckout(ready.stores.sara);
  const later = await context.newPage();
  await admin({ product: ROSE, price: 130 });
  try {
    await page.evaluate(() => { window.writes = 0; window.addEventListener("storage", (e) => { if (String(e.key).includes(".cart.")) window.writes += 1; }); });
    await later.goto(`${BASE}/s/${ready.stores.sara}`);
    await id("tab-cart", later).waitFor();
    await later.waitForTimeout(3000);
    assert.ok(await page.evaluate(() => window.writes) <= 3);
    assert.deepEqual(await cart(ready.stores.sara), [ROSE]);
  } finally { await admin({ product: ROSE, price: 115 }); }
});

shared("she signs out while one of her orders is still being read: nothing of it stays on the device", async () => {
  await forgetPlacedOnce();
  await page.goto(`${BASE}/orders`);
  await page.locator('[data-testid^="order-card-"]').last().waitFor();
  await page.route("**/rpc/customer_order_view", async (r) => { const answer = await r.fetch(); await new Promise((go) => setTimeout(go, 9000)); await r.fulfill({ response: answer }).catch(() => {}); }, { times: 1 });
  const read = page.waitForResponse("**/rpc/customer_order_view", { timeout: 30000 });
  await page.locator('[data-testid^="order-card-"]').last().click();
  await id("order-reorder").click();
  await id("reorder-confirm").click();
  await id("checkout-sign-out").click();
  await id("checkout-open-sign-in").waitFor();
  await read;
  await page.waitForTimeout(800);
  assert.equal(await page.evaluate(() => Object.values(localStorage).some((v) => /منى|0944300/.test(v))), false);
});

shared("two tabs on one cart: the second does not order it again, and what she filled in there outlives the first one's lost order", async () => {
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
  assert.equal(await text("checkout-address-detail", second), "عنوان جديد في كفرسوسة");
  await page.bringToFront();
  await page.goto(`${BASE}/s/${ready.stores.rana}/checkout`);
  await id("checkout-place").waitFor();
  await filled();
  await id("checkout-confirm").click();
  await id("checkout-done").waitFor();
  await page.waitForTimeout(1200);
  await second.bringToFront();
  await second.getByText(/السلة فارغة/).first().waitFor();
  assert.equal(await id("checkout-confirm", second).count(), 0);
  await second.waitForTimeout(800);
  assert.equal(await orders(), n + 1);
});

shared("two tabs on one cart confirmed at the same moment: one order", async () => {
  // The answer takes its time, so the second tap always lands while the first order is on its way.
  await context.route("**/rpc/customer_submit_order", async (r) => { await new Promise((go) => setTimeout(go, 1500)); await r.continue(); });
  const tap = () => document.querySelector('[data-testid="checkout-confirm"]').click();
  // A browser may show one tab what the other wrote a moment late, so once is not enough.
  for (let round = 1; round <= 3; round++) {
    await toCheckout();
    await filled();
    const second = await context.newPage();
    await second.goto(`${BASE}/s/${ready.stores.rana}/checkout`);
    await id("checkout-place", second).waitFor();
    await filled(second);
    const n = await orders();
    await Promise.all([page.evaluate(tap), second.evaluate(tap)]);
    const other = await Promise.race([[page, second], [second, page]].map(async ([a, b]) => { await id("checkout-done", a).waitFor(); return b; }));
    await other.bringToFront();
    await id("checkout-sent", other).waitFor();
    await other.waitForTimeout(1500);
    assert.equal(await orders(), n + 1, `round ${round}`);
    await second.close();
  }
});

// Last: it moves her account to another store.
hers("a lost reorder, then her account moved and its products taken through the cart of the new store: asked about first", async () => {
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
