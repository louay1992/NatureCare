// The store a device keeps (src/storeCopy.ts, useStore.ts), in a real browser on the isolated local server: a second visit
// shows it at once and asks only whether anything changed; what changed takes its place, in the cart too; without a
// connection it is shown as what it is, and no order opens on it; a store that closed leaves the device; and a server that
// does not have the conditional read yet still serves it. Screenshots go to $SHOTS (if set).
//
//   (cd apps/customer && ./scripts/export-local.sh) && node --test apps/customer/e2e/kept.e2e.cjs
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const path = require("node:path");
const fs = require("node:fs");
const { chromium } = require("playwright");
const { add } = require("./steps.cjs");

const ROOT = path.resolve(__dirname, "../../..");
const PORT = Number(process.env.PORT || 8787);
const BASE = `http://127.0.0.1:${PORT}`;
const SHOTS = process.env.SHOTS;
const ROSE = "00000000-0000-4000-8000-000000000001";
const OIL = "00000000-0000-4000-8000-000000000004";
const READ = "**/rest/v1/rpc/customer_store*";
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
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}.png`) }); };
const admin = async (body) => { const r = await fetch(`${BASE}/local/admin`, { method: "POST", body: JSON.stringify(body) }); assert.ok(r.ok); return r.json(); };

/** A device that visited Sara's store once. `calls`: every read of a store since, with what it cost. `hold()`: the next reads wait. */
async function visited(width = 390, height = 844) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, isMobile: width < 700, hasTouch: width < 700, locale: "ar-SY" });
  // Whether there is a connection is this file's to say (READ below), not the machine's it runs on.
  await context.addInitScript(() => Object.defineProperty(navigator, "onLine", { get: () => true }));
  const errors = [], calls = [];
  let gate = null, mode = null;
  await context.route(READ, async (route) => {
    const name = route.request().url().split("/").pop(), asked = route.request().postDataJSON();
    if (gate) await gate.promise;
    if (mode === "offline") return route.abort("internetdisconnected");
    if (mode === "error") return route.fulfill({ status: 500, body: "{}" });
    if (mode === "legacy" && name !== "customer_store") { calls.push({ name, status: 404 }); return route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ code: "PGRST202" }) }); }
    try {
      const response = await route.fetch(), text = await response.text();
      calls.push({ name, known: asked.p_known ?? null, bytes: text.length, status: JSON.parse(text).status });
      await route.fulfill({ response, body: text });
    } catch { /* its page was closed meanwhile */ }
  });
  const open = async (at = `/s/${stores.sara}`) => { const page = await context.newPage(); page.on("pageerror", (e) => errors.push(String(e))); await page.goto(BASE + at); return page; };
  const first = await open();
  await id(first, "store-cover").waitFor();
  // Kept once it is on the device, not when it is on the screen.
  await first.waitForFunction((code) => new Promise((resolve) => {
    const opening = indexedDB.open("naturecare-customer", 1);
    opening.onsuccess = () => { const db = opening.result; if (!db.objectStoreNames.contains("texts")) { db.close(); resolve(false); return; }
      const ask = db.transaction("texts").objectStore("texts").get(`store.${code}`); ask.onsuccess = () => { db.close(); resolve(!!ask.result); }; };
    opening.onerror = () => resolve(false);
  }), stores.sara);
  await first.close();
  return { context, open, errors, calls, set: (m) => { mode = m; },
    hold: () => { gate = {}; gate.promise = new Promise((r) => { gate.release = r; }); const mine = gate; return () => { gate = null; mine.release(); }; } };
}

test("a second visit shows the store at once and asks only whether anything changed", async () => {
  const d = await visited();
  const release = d.hold(), page = await d.open();
  await id(page, "store-cover").waitFor();
  await id(page, "store-refreshing").waitFor();
  assert.match(await id(page, "store-cover").innerText(), /معرض سارة/);
  assert.equal(await id(page, "store-loading").count(), 0, "no skeleton");
  assert.equal(await page.title(), "معرض سارة · NatureCare");
  await shot(page, "390-kept-refreshing");
  release();
  await id(page, "store-refreshing").waitFor({ state: "detached" });
  assert.equal(d.calls.length, 2);
  assert.equal(d.calls[0].status, "open"); assert.equal(d.calls[0].known, null);
  assert.equal(d.calls[1].status, "same"); assert.match(d.calls[1].known, /^[0-9a-f]{32}$/);
  assert.ok(d.calls[1].bytes < 100, `${d.calls[1].bytes} bytes`);
  assert.equal(await id(page, "store-stale").count(), 0);
  // And a page she reloads deep in the store, its product drawn from the same copy.
  await page.goto(`${BASE}/s/${stores.sara}/p/${ROSE}`);
  await id(page, "product-name").waitFor();
  assert.deepEqual(d.errors, []);
  await d.context.close();
});

test("what changed since takes its place without a tap, and her cart says so only once the server has", async () => {
  const d = await visited();
  let page = await d.open(`/s/${stores.sara}/p/${ROSE}`);
  await add(page);
  await id(page, "product-cart").getByText("١", { exact: true }).waitFor();
  await page.waitForTimeout(400);
  const old = await id(page, "product-price").innerText();
  await page.close();
  const { price } = await fetch(`${BASE}/rest/v1/rpc/customer_store`, { method: "POST", body: JSON.stringify({ p_code: stores.sara }) }).then((r) => r.json()).then((s) => s.products.find((p) => p.id === ROSE));
  await admin({ product: ROSE, price: 133 });
  try {
    const release = d.hold();
    page = await d.open(`/s/${stores.sara}/p/${ROSE}`);
    await id(page, "product-price").waitFor();
    assert.equal(await id(page, "product-price").innerText(), old, "the kept price first");
    await page.waitForTimeout(300);
    const cart = () => page.evaluate((code) => JSON.parse(localStorage.getItem(`naturecare.customer.cart.${code}`)).lines[0].price, stores.sara);
    assert.equal(await cart(), price);
    release();
    await page.waitForFunction((was) => document.querySelector('[data-testid="product-price"]').innerText !== was, old);
    await page.waitForFunction(([code, was]) => JSON.parse(localStorage.getItem(`naturecare.customer.cart.${code}`)).lines[0].price !== was, [stores.sara, price]);
    assert.equal(d.calls.at(-1).status, "open", "the whole store, since something changed");
    await id(page, "product-cart").click();
    await id(page, "cart-changes").waitFor();
    await shot(page, "390-kept-changed");
  } finally { await admin({ product: ROSE, price: 100 }); }
  assert.deepEqual(d.errors, []);
  await d.context.close();
});

test("without a connection the store is shown as what this device kept, no order opens on it, and it follows by itself after", async () => {
  const d = await visited(360, 740);
  d.set("offline");
  const page = await d.open();
  await id(page, "store-stale").waitFor();
  assert.match(await id(page, "store-stale").innerText(), /دون اتصال\. هذا آخر ما حفظناه على جهازك، الساعة .+ وقد يكون تغيّر\./);
  await id(page, `tile-${OIL}`).first().waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await shot(page, "360-kept-offline");
  await id(page, `pin-${ROSE}`).first().click();
  await add(page);
  await id(page, "product-cart").click();
  await id(page, "cart-checkout").waitFor();
  assert.equal(await id(page, "cart-threshold").count(), 0, "a discount nobody confirmed today is not promised");
  await id(page, "cart-checkout").click();
  await page.waitForURL(`**/s/${stores.sara}/checkout`);
  await id(page, "store-retry").waitFor();
  assert.equal(await id(page, "checkout-test").count(), 0, "no order on an unanswered copy");
  await shot(page, "360-kept-offline-checkout");
  d.set(null);
  await page.evaluate(() => dispatchEvent(new Event("online")));
  await id(page, "checkout-test").waitFor();
  await page.goto(`${BASE}/s/${stores.sara}?cart`);
  await id(page, "cart-threshold").waitFor();
  d.set("error");
  const other = await d.open();
  await id(other, "store-stale").filter({ hasText: "تعذّر التحديث الآن" }).waitFor();
  d.set(null);
  await id(other, "store-stale-retry").click();
  await id(other, "store-stale").waitFor({ state: "detached" });
  assert.deepEqual(d.errors, []);
  await d.context.close();
});

test("a product newer than the copy waits for the server; one that left the store is said to have, not guessed", async () => {
  await admin({ product: OIL, published: false });
  const d = await visited();
  await admin({ product: OIL, published: true });
  const release = d.hold(), page = await d.open(`/s/${stores.sara}/p/${OIL}`);
  await id(page, "store-loading").waitFor();
  release();
  await id(page, "product-name").waitFor();
  assert.match(await id(page, "product-name").innerText(), /زيت الأرغان/);
  assert.deepEqual(d.errors, []);
  await d.context.close();
});

test("a store that stopped is no longer shown, and leaves the device", async () => {
  const d = await visited();
  await d.context.route(READ, (route) => route.fulfill({ json: { status: "paused", store: { code: stores.sara, display_name: "معرض سارة" } } }));
  const page = await d.open();
  await id(page, "store-cover").waitFor({ state: "detached" });
  await page.getByText("معرض سارة", { exact: false }).first().waitFor();
  await page.waitForTimeout(500);
  await d.context.route(READ, (route) => route.abort("internetdisconnected"));
  await page.reload();
  await id(page, "store-retry").waitFor();
  assert.equal(await id(page, "store-cover").count(), 0);
  assert.deepEqual(d.errors, []);
  await d.context.close();
});

test("a server without the conditional read: the whole store at each visit, shown at once all the same", async () => {
  const d = await visited();
  d.set("legacy");
  const release = d.hold(), page = await d.open();
  await id(page, "store-cover").waitFor();
  release();
  await id(page, "store-refreshing").waitFor({ state: "detached" });
  assert.deepEqual(d.calls.slice(-3).map((c) => [c.name, c.status]), [["customer_store_light", 404], ["customer_store_sync", 404], ["customer_store", "open"]]);
  assert.deepEqual(d.errors, []);
  await d.context.close();
});

test("a slow line is said to be slow where the page waits for the server, a kept copy or not", async () => {
  const d = await visited();
  const release = d.hold(), page = await d.open(`/s/${stores.sara}/checkout`);
  await id(page, "store-loading").waitFor();
  assert.doesNotMatch(await id(page, "store-loading").innerText(), /بطيء/);
  await page.getByText("الاتصال بطيء", { exact: false }).waitFor({ timeout: 9000 });
  release();
  await id(page, "checkout-test").waitFor();
  assert.deepEqual(d.errors, []);
  await d.context.close();
});

test("a browser storage that never answers holds neither the store nor her photo back", async () => {
  const d = await visited();
  // The local store has no photos of its own: hers is put in its answer, and its link signed here.
  await d.context.route(READ, async (route) => { const response = await route.fetch(), body = await response.json(); body.store.photo = "sara/photo.jpg"; await route.fulfill({ response, json: body }); });
  await d.context.route("**/storage/v1/object/sign/**", (route) => route.fulfill({ json: { signedURL: "/object/sign/photo.jpg?token=t" } }));
  await d.context.addInitScript(() => { IDBFactory.prototype.open = () => new EventTarget(); });
  const page = await d.open(), picture = page.waitForRequest((q) => q.url().endsWith("/object/sign/photo.jpg?token=t"), { timeout: 8000 });
  await id(page, "store-cover").waitFor();
  await picture;
  assert.deepEqual(d.errors, []);
  await d.context.close();
});
