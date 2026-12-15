// The customer's first journey in a real browser, on the isolated local server (scripts/customer-store-local.cjs: the
// real migration chain, synthetic data): open a seller's link, see her store, open a product, choose an option, add it,
// close and reopen the page and find the cart as it was; the browser's back button, a reload of a deep page, a wrong
// code, a paused store, an Arabic search and «أضف الروتين». Screenshots for each width go to $SHOTS (if set).
//
//   (cd apps/customer && ./scripts/export-local.sh) && node --test apps/customer/e2e/store.e2e.cjs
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

async function phone(width = 390, height = 844, extra = {}) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, isMobile: width < 700, hasTouch: width < 700, locale: "ar-SY", ...extra });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  return { context, page, errors };
}
const shot = async (page, name) => { if (!SHOTS) return; await page.waitForTimeout(500); await page.screenshot({ path: path.join(SHOTS, `${name}.png`) }); };
const id = (page, testId) => page.getByTestId(testId);

test("the first journey: link → store → product → option → cart that survives closing the page", async () => {
  const { context, page, errors } = await phone();
  await page.goto(`${BASE}/s/${stores.sara}`);
  await id(page, "store-cover").waitFor();
  await assert.doesNotReject(id(page, "preview-banner").waitFor(), "a preview says it is one");
  assert.match(await id(page, "store-cover").innerText(), /معرض سارة/);
  assert.match(await id(page, `tile-${OIL}`).first().innerText(), /٦٣|63/, "Oil at her price after her offer… or before: see the product");
  await shot(page, "390-store");

  await id(page, `tile-${ROSE}`).first().click();
  await page.waitForURL(`**/s/${stores.sara}/p/${ROSE}`);
  await id(page, "product-name").waitFor();
  assert.match(await id(page, "product-name").innerText(), /كريم الورد/);
  assert.match(await id(page, "product-price").innerText(), /١١٥|115/);
  assert.equal(await id(page, `option-${ROSE}`).getAttribute("aria-disabled"), null);
  await shot(page, "390-product");
  await id(page, "product-add").click();
  await id(page, "product-cart").getByText("1").waitFor();

  // Close the page entirely and open the link again: the cart is still there.
  await page.close();
  const again = await context.newPage();
  await again.goto(`${BASE}/s/${stores.sara}`);
  await id(again, "cart-bar").waitFor();
  assert.match(await id(again, "cart-bar").innerText(), /السلة/);
  await id(again, "cart-bar").click();
  await again.waitForURL(/\?cart/);
  await id(again, `cart-line-${ROSE}:${ROSE}`).waitFor();
  await id(again, "cart-orders-closed").waitFor();
  await shot(again, "390-cart");
  // The browser's back button closes the cart and keeps the store.
  await again.goBack();
  await id(again, "cart-sheet").waitFor({ state: "detached" });
  assert.ok(again.url().endsWith(`/s/${stores.sara}`));
  assert.deepEqual(errors, []);
  await context.close();
});

test("a deep link reloads where it was, and back from it returns to the store", async () => {
  const { context, page, errors } = await phone();
  await page.goto(`${BASE}/s/${stores.sara}/p/${OIL}`);
  await id(page, "product-name").waitFor();
  await page.reload();
  await id(page, "product-name").waitFor();
  assert.match(await id(page, "product-price").innerText(), /٦٣|63/);
  await id(page, "product-back").click();
  await id(page, "store-cover").waitFor();
  assert.ok(page.url().endsWith(`/s/${stores.sara}`));
  assert.deepEqual(errors, []);
  await context.close();
});

test("Arabic search forgives the spelling, and the routine adds its steps", async () => {
  const { context, page } = await phone();
  await page.goto(`${BASE}/s/${stores.sara}`);
  await id(page, "store-search").fill("الارغان");
  await id(page, "store-results").waitFor();
  assert.equal(await page.locator(`[data-testid^="tile-"]`).count(), 1);
  assert.match(page.url(), /q=/, "the search is in the address");
  await shot(page, "390-search");
  await id(page, "store-search").fill("شامبو");
  await id(page, "store-no-results").waitFor();
  await id(page, "store-search").fill("");
  await id(page, "routine-add-night").click();
  await id(page, "cart-bar").waitFor();
  assert.match(await id(page, "cart-bar").innerText(), /٢|2/);
  await context.close();
});

test("a wrong code, a paused store and an unknown address each say what happened", async () => {
  const { context, page } = await phone(320, 640);
  await page.goto(`${BASE}/s/ZZZZZ9`);
  await id(page, "store-not-found").waitFor();
  await shot(page, "320-not-found");
  await page.goto(`${BASE}/s/${stores.hala}`);
  await id(page, "store-paused").waitFor();
  await page.goto(`${BASE}/nothing/here`);
  await id(page, "home").waitFor();
  await page.goto(`${BASE}/`);
  await id(page, "home-code").fill(stores.sara.toLowerCase());
  await id(page, "home-open").click();
  await id(page, "store-cover").waitFor();
  await context.close();
});

test("every width from 320 to a wide desktop, larger text and reduced motion", async () => {
  for (const [w, h] of [[320, 640], [768, 1024], [1280, 900]]) {
    const { context, page, errors } = await phone(w, h, { reducedMotion: "reduce" });
    await page.goto(`${BASE}/s/${stores.sara}`);
    await id(page, "store-cover").waitFor();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflow <= 0, `${w}: no sideways scroll`);
    await shot(page, `${w}-store`);
    await page.goto(`${BASE}/s/${stores.sara}/p/${ROSE}`);
    await id(page, "product-name").waitFor();
    await shot(page, `${w}-product`);
    assert.deepEqual(errors, []);
    await context.close();
  }
  const { context, page } = await phone(390, 844);
  await page.goto(`${BASE}/s/${stores.sara}/p/${ROSE}`);
  await id(page, "product-name").waitFor();
  await page.addStyleTag({ content: "html { font-size: 130% }" });
  await page.evaluate(() => { document.body.style.zoom = "1.3"; });
  await id(page, "product-add").waitFor();
  await shot(page, "390-product-large-text");
  await context.close();
});

test("a slow line shows the store loading, then the store", async () => {
  const { context, page } = await phone();
  await page.route("**/rest/v1/rpc/customer_store", async (route) => { await new Promise((r) => setTimeout(r, 7000)); await route.continue(); });
  await page.goto(`${BASE}/s/${stores.sara}`);
  await id(page, "store-loading").waitFor();
  await id(page, "store-slow").waitFor({ timeout: 9000 });
  await shot(page, "390-slow");
  await id(page, "store-cover").waitFor({ timeout: 15000 });
  await context.close();
});
