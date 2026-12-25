// The customer's first journey in a real browser, on the isolated local server (scripts/customer-store-local.cjs: the
// real migration chain, synthetic data): open a seller's link, see her store, open a product, choose an option, add it,
// close and reopen the page and find the cart as it was; the browser's back button, a reload of a deep page, a wrong
// code, a paused store, an Arabic search and «أضف الروتين»; then signing in with a code, confirming a test order, and
// what a second person on the same device sees. Screenshots for each width go to $SHOTS (if set).
//
//   (cd apps/customer && ./scripts/export-local.sh) && node --test apps/customer/e2e/store.e2e.cjs
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const path = require("node:path");
const fs = require("node:fs");
const { chromium } = require("playwright");
const { add, STORE_READ } = require("./steps.cjs");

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

  await id(page, `pin-${ROSE}`).first().click();
  await page.waitForURL(`**/s/${stores.sara}/p/${ROSE}`);
  await id(page, "product-name").waitFor();
  assert.match(await id(page, "product-name").innerText(), /كريم الورد/);
  assert.match(await id(page, "product-price").innerText(), /١١٥|115/);
  assert.equal(await id(page, `option-${ROSE}`).getAttribute("aria-disabled"), null);
  await shot(page, "390-product");
  await add(page);
  await id(page, "product-cart").getByText("١", { exact: true }).waitFor();

  // Close the page entirely and open the link again: the cart is still there.
  await page.close();
  const again = await context.newPage();
  await again.goto(`${BASE}/s/${stores.sara}`);
  await id(again, "tab-cart").waitFor();
  assert.match(await id(again, "tab-cart").getAttribute("aria-label"), /السلة، قطعة/);
  await id(again, "tab-cart").click();
  await again.waitForURL(/\?cart/);
  await id(again, `cart-line-${ROSE}:${ROSE}`).waitFor();
  // A local or preview build takes test orders: the cart leads to them, and says they are tests.
  assert.match(await id(again, "cart-checkout").innerText(), /التجريبي/);
  // NatureCare's customer threshold: how far the cart is, and what it would get (an estimate; the quote is the measure).
  assert.match(await id(again, "cart-threshold-next").innerText(), /لتحصل على خصم ١٠٪/);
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
  // NatureCare's free delivery with the oil is named on its page, beside Sara's own discount.
  assert.match(await id(page, "product-deal-delivery").innerText(), /توصيل مجاني لطلبك مع هذا المنتج/);
  await shot(page, "390-product-deal");
  // What her discount saves is read once, as words and the figure with its currency, never as the wheels' 0-9 strips.
  const saving = id(page, "product-offer-saving");
  assert.match(await saving.getByRole("img").first().getAttribute("aria-label"), /^[٠-٩٬٫]+ ل\.س$/);
  assert.equal(await saving.locator('[aria-hidden="true"]').first().isVisible(), true, "the drawn wheels are hidden from assistive tech");
  // In her cart, the discount says it is already hers, and what her offers save her rolls up under the total.
  await add(page);
  await id(page, "product-cart").click();
  await page.locator('[data-testid^="cart-offer-"]').first().waitFor();
  // Both of the oil's offers stay in the cart: Sara's discount and NatureCare's free delivery, which the footer repeats.
  assert.match(await page.locator('[data-testid^="cart-offer-"]').first().innerText(), /خصم[\s\S]*توصيل مجاني/);
  assert.match(await id(page, "cart-delivery-note").innerText(), /التوصيل مجاني/);
  assert.match(await id(page, "cart-offer-saving").innerText(), /توفيرك التقديري مع العروض/);
  await shot(page, "390-cart-offers");
  await id(page, "cart-close").click();
  await id(page, "product-back").click();
  await id(page, "store-cover").waitFor();
  assert.ok(page.url().endsWith(`/s/${stores.sara}`));
  assert.deepEqual(errors, []);
  await context.close();
});

test("the store arrives once a session: back from a product and a search show tiles and tags in place", async () => {
  const { context, page, errors } = await phone();
  const opacity = (locator) => locator.evaluate((el) => getComputedStyle(el).opacity);
  await page.goto(`${BASE}/s/${stores.sara}`);
  await id(page, "store-cover").waitFor();
  await page.waitForTimeout(1600); // the first arrival (stagger, pop and shine, 1435 ms at most) has ended
  await id(page, `pin-${ROSE}`).first().click();
  await id(page, "product-name").waitFor();
  await id(page, "product-back").click();
  await id(page, "store-cover").waitFor();
  // Read at once: a replayed arrival would still be fading here (the tile takes 280 ms; its tag waits those 280 ms, then pops in 200).
  assert.equal(await opacity(id(page, `tile-${OIL}`).first()), "1", "a tile does not arrive again on Back");
  assert.equal(await opacity(id(page, `offer-of-tile-${OIL}`).first()), "1", "nor does its offer tag pop again");
  await id(page, "store-search").fill("الارغان");
  await id(page, "store-results").waitFor();
  assert.equal(await opacity(id(page, "store-results").locator('[data-testid^="tile-"]').first()), "1", "search results appear in place");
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
  await id(page, "tab-cart").waitFor();
  // The rose comes in colours: the routine never picks one for her, it says so and adds the rest.
  await id(page, "tab-cart-count").getByText("١").waitFor();
  await page.getByText(/كريم الورد[^،]*: اختر/).first().waitFor();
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

test("a pinned product without a photo shows the flower, as the grid does, not an empty box", async () => {
  const { context, page } = await phone();
  await page.route(STORE_READ, async (route) => {
    const res = await route.fetch();
    const body = await res.json();
    const read = Array.isArray(body) ? body[0] : body;
    const bare = (p) => ({ ...p, media: [], options: (p.options ?? []).map((o) => ({ ...o, media: [] })) });
    const products = (read.products ?? read.customer_store?.products ?? []);
    for (let i = 0; i < products.length; i++) if (products[i].id === ROSE) products[i] = bare(products[i]);
    await route.fulfill({ response: res, json: body });
  });
  await page.goto(`${BASE}/s/${stores.sara}`);
  await id(page, `pin-${ROSE}`).waitFor();
  assert.equal(await id(page, `pin-${ROSE}`).locator('[data-testid="picture-placeholder"]').count(), 1);
  assert.equal(await id(page, `pin-${ROSE}`).locator('img:not([src^="data:image/webp"])').count(), 0, "only the logo stands there");
  await shot(page, "390-pin-no-photo");
  await context.close();
});

test("a slow line shows the store loading, then the store", async () => {
  const { context, page } = await phone();
  await page.route(STORE_READ, async (route) => { await new Promise((r) => setTimeout(r, 7000)); await route.continue(); });
  await page.goto(`${BASE}/s/${stores.sara}`);
  await id(page, "store-loading").waitFor();
  await id(page, "store-slow").waitFor({ timeout: 9000 });
  await shot(page, "390-slow");
  await id(page, "store-cover").waitFor({ timeout: 15000 });
  await context.close();
});

test("A01, A12, A24: sign in from her link (a wrong code, then the right one), confirm a test order once, come back", async () => {
  const { context, page, errors } = await phone(360, 740);
  await page.goto(`${BASE}/s/${stores.sara}/p/${ROSE}`);
  await add(page);
  await page.goto(`${BASE}/s/${stores.sara}?cart`);
  await id(page, "cart-checkout").click();
  await page.waitForURL(`**/s/${stores.sara}/checkout`);
  await id(page, "checkout-test").waitFor();
  await id(page, "checkout-open-sign-in").click();
  // The seller is named before her account exists.
  assert.match(await id(page, "sign-in").innerText(), /معرض سارة/);
  await id(page, "sign-in-phone").fill("+963 944 400 001");
  await id(page, "sign-in-send").click();
  const demo = (await id(page, "sign-in-demo").innerText()).match(/\d{6}/)[0];
  await shot(page, "360-sign-in-code");
  await page.keyboard.type(demo === "000000" ? "111111" : "000000");
  await id(page, "sign-in-error").waitFor();
  assert.match(await id(page, "sign-in-error").innerText(), /غير صحيح/);
  await page.waitForTimeout(1600);
  await page.keyboard.type(demo);
  await id(page, "sign-in-name").waitFor({ timeout: 15000 });
  await id(page, "sign-in-name").fill("أحمد الاختبار");
  await id(page, "sign-in-name-done").click();
  await id(page, "sign-in").waitFor({ state: "detached" });
  await id(page, "checkout-account").waitFor();
  assert.match(await id(page, "checkout-account").innerText(), /نقاطك ٥٠|نقاطك 50/, "one welcome entry, marked as a test value");

  // Where: an area nobody serves says so; Mazza is served. The store speaks to its customer as a man.
  const where = await id(page, "checkout").innerText();
  assert.match(where, /اختر المحافظة/);
  assert.doesNotMatch(where, /اختاري|ابحثي/);
  await page.getByRole("button", { name: /المحافظة/ }).first().click();
  await page.getByText("Damascus").last().click();
  await page.getByText("Kafarsouseh").last().click();
  await id(page, "checkout-message-danger").waitFor();
  assert.match(await id(page, "checkout-message-danger").innerText(), /Kafarsouseh/);
  await page.getByRole("button", { name: /المنطقة/ }).first().click();
  await page.getByText("Mazza").last().click();
  await id(page, "checkout-summary").waitFor();
  assert.match(await id(page, "checkout-total").innerText(), /١٢٢|122/, "115 for the rose and 7 for Mazza");
  assert.match(await id(page, "checkout-threshold-next").innerText(), /لتحصل على خصم ١٠٪[\s\S]*لا تُحسب/, "the quote names the next threshold");
  await id(page, "checkout-address").fill("المزة، شارع الجلاء، بناء 4");
  await shot(page, "360-checkout");
  const confirm = id(page, "checkout-confirm");
  assert.match(await confirm.innerText(), /١٢٢|122/, "the button names the amount");
  const box = await confirm.boundingBox();
  assert.ok(box && box.y + box.height <= 740, "the confirm button is on screen");
  // A double tap places one order. The account's cart the order emptied is taken as it is, never saved over.
  const refusedSaves = [];
  page.on("response", (r) => { if (r.url().includes("/rpc/customer_cart_save") && r.status() >= 400) refusedSaves.push(r.status()); });
  await confirm.dblclick();
  await id(page, "checkout-done").waitFor();
  await page.waitForTimeout(1500);
  assert.deepEqual(refusedSaves, [], "no cart save is refused after the order");
  assert.match(await id(page, "checkout-done").innerText(), /تجريبي/);
  // The order number in the store's own digits, as the amounts beside it.
  assert.match(await id(page, "checkout-done").innerText(), /رقم الطلب [٠-٩]+، والمجموع [٠-٩٬]+\sل\.س/);
  await shot(page, "360-checkout-done");
  // Back in the store, the cart is empty and nothing complains.
  await id(page, "checkout-done-back").click();
  await id(page, "store-cover").waitFor();
  await page.waitForTimeout(800);
  assert.equal(await id(page, "tab-cart").getAttribute("aria-label"), "السلة فارغة", "nothing counted after the order");
  assert.deepEqual(refusedSaves, []);

  // Closing and coming back: still signed in, the cart empty after the order.
  await page.close();
  const again = await context.newPage();
  await again.goto(`${BASE}/s/${stores.sara}/checkout`);
  await id(again, "checkout-account").waitFor();
  await id(again, "checkout-message-info").waitFor();
  assert.match(await id(again, "checkout-message-info").innerText(), /السلة فارغة/);
  // She signs out; the next person on this device finds nothing of hers.
  await id(again, "checkout-sign-out").click();
  await id(again, "checkout-open-sign-in").waitFor();
  await again.goto(`${BASE}/s/${stores.sara}`);
  await id(again, "store-cover").waitFor();
  assert.equal(await id(again, "tab-cart").getAttribute("aria-label"), "السلة فارغة");
  assert.deepEqual(errors, []);
  await context.close();
});

test("a picture opened large covers the whole page: its words, its bar and the way back to them", async () => {
  const { context, page, errors } = await phone();
  await page.goto(`${BASE}/s/${stores.sara}/p/${OIL}`);
  await id(page, "product-name").waitFor();
  await id(page, "media-zoom").click();
  await id(page, "zoom").waitFor();
  // Every point she can touch belongs to the picture, not to what lies under it.
  const through = await page.evaluate(() => {
    const zoom = document.querySelector('[data-testid="zoom"]'), out = [];
    for (let y = 4; y < window.innerHeight; y += 24) for (const x of [8, window.innerWidth / 2, window.innerWidth - 8]) if (!zoom.contains(document.elementFromPoint(x, y))) out.push([x, y]);
    return out;
  });
  assert.deepEqual(through, []);
  await id(page, "zoom-close").click();
  await id(page, "zoom").waitFor({ state: "detached" });
  await id(page, "product-name").waitFor();
  assert.deepEqual(errors, []);
  await context.close();
});

test("a sheet caught on its way up is held where it is, comes back open, and leaves with a throw", async () => {
  const { context, page, errors } = await phone();
  await page.goto(`${BASE}/s/${stores.sara}?sec=all`);
  await id(page, "open-filters").waitFor();
  const panel = page.getByRole("dialog"), top = async () => (await panel.boundingBox()).y;
  await id(page, "open-filters").click();
  await panel.waitFor();
  await page.waitForTimeout(500);
  const home = await top(), x = 195;
  // Pulled down a little and let go: back where it was.
  await page.mouse.move(x, home + 20);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) { await page.mouse.move(x, home + 20 + i * 10); await page.waitForTimeout(16); }
  assert.ok((await top()) - home > 40, "it follows the finger");
  await page.waitForTimeout(150);
  await page.mouse.up();
  await page.waitForTimeout(600);
  assert.ok(Math.abs((await top()) - home) < 1, "let go short of the middle, it is open again");
  // Caught before it settles: no part of the way it still had to go is lost.
  await page.mouse.move(x, home + 20);
  await page.mouse.down();
  for (let i = 1; i <= 6; i++) { await page.mouse.move(x, home + 20 + i * 12); await page.waitForTimeout(16); }
  await page.waitForTimeout(120);
  await page.mouse.up();
  await page.waitForTimeout(40);
  await page.mouse.down();
  await page.mouse.move(x, home + 104);
  await page.mouse.move(x, home + 92);
  await page.waitForTimeout(120);
  await page.mouse.up();
  await page.waitForTimeout(600);
  assert.ok(Math.abs((await top()) - home) < 1, "caught and let go, it is open again");
  // Pulled down fast and then held still: it is the finger's choice where it stopped, not the speed it had before, so it
  // comes back (the browser's gesture library reports the last move's speed however long ago that was).
  await page.mouse.move(x, home + 20);
  await page.mouse.down();
  for (let i = 1; i <= 5; i++) { await page.mouse.move(x, home + 20 + i * 24); await page.waitForTimeout(8); }
  await page.waitForTimeout(250);
  await page.mouse.up();
  await page.waitForTimeout(600);
  assert.equal(await panel.count(), 1, "held still, then let go: it stays");
  assert.ok(Math.abs((await top()) - home) < 1, "and it is open again");
  // Thrown down: it leaves, though the finger went less than half its height.
  await page.mouse.move(x, home + 20);
  await page.mouse.down();
  for (let i = 1; i <= 5; i++) { await page.mouse.move(x, home + 20 + i * 24); await page.waitForTimeout(8); }
  await page.mouse.up();
  await panel.waitFor({ state: "detached", timeout: 2000 });
  assert.deepEqual(errors, []);
  await context.close();
});

test("a line taken out of the cart lets the ones under it glide to their place, and the figures stay right", async () => {
  const { context, page, errors } = await phone();
  for (const product of [ROSE, OIL]) {
    await page.goto(`${BASE}/s/${stores.sara}/p/${product}`);
    await add(page);
    await id(page, "product-view-cart").waitFor();
    await page.waitForTimeout(300);
  }
  await id(page, "product-cart").click();
  const lines = page.locator('[data-testid^="cart-line-"]');
  await lines.nth(1).waitFor();
  await page.waitForTimeout(500);
  const from = (await lines.nth(1).boundingBox()).y, to = (await lines.first().boundingBox()).y;
  const under = await lines.nth(1).elementHandle();
  await page.locator('[data-testid^="cart-remove-"]').first().click();
  const path = await under.evaluate((el) => new Promise((done) => { const at = [], start = performance.now(); const step = () => { at.push(el.getBoundingClientRect().top); if (performance.now() - start < 450) requestAnimationFrame(step); else done(at); }; step(); }));
  assert.ok(path.some((y) => y < from - 3 && y > to + 3), `it passes between the two places: ${path.slice(0, 8)}`);
  assert.ok(Math.abs(path.at(-1) - to) < 1.5, "and rests in the first one's");
  assert.equal(await lines.count(), 1);
  assert.deepEqual(errors, []);
  await context.close();
});

test("several products taken out are one line above the total, over nothing, and one «تراجع» brings them all back", async () => {
  const { context, page, errors } = await phone(360, 740);
  for (const product of [ROSE, OIL]) {
    await page.goto(`${BASE}/s/${stores.sara}/p/${product}`);
    await add(page);
    await id(page, "product-view-cart").waitFor();
    await page.waitForTimeout(300);
  }
  await id(page, "product-cart").click();
  const lines = page.locator('[data-testid^="cart-line-"]');
  await lines.nth(1).waitFor();
  const names = await lines.evaluateAll((all) => all.map((el) => el.dataset.testid));
  await page.locator('[data-testid^="cart-remove-"]').first().click();
  await id(page, "cart-undo").waitFor();
  assert.match(await id(page, "cart-undo").innerText(), /^أزلنا /);
  await page.waitForTimeout(500);
  // Nothing lies over the line that stays, its controls or the total; the notice is between the two.
  const placed = await page.evaluate(() => {
    const box = (q) => document.querySelector(q)?.getBoundingClientRect();
    const line = box('[data-testid^="cart-line-"]'), undo = box('[data-testid="cart-undo"]'), pay = box('[data-testid="cart-checkout"]'), list = box('[data-testid="cart-lines"]');
    const seen = document.elementFromPoint(line.x + line.width / 2, line.y + 20)?.closest('[data-testid^="cart-line-"]');
    return { seen: !!seen, under: undo.top >= list.bottom - 0.5, above: undo.bottom <= pay.top, toasts: document.querySelectorAll('[data-testid="toast-action"]').length };
  });
  assert.deepEqual(placed, { seen: true, under: true, above: true, toasts: 0 });
  await shot(page, "360-cart-undo");
  await page.locator('[data-testid^="cart-remove-"]').first().click();
  await id(page, "cart-empty").waitFor();
  assert.equal((await page.getByTestId("cart-undo").count()), 1);
  assert.match(await id(page, "cart-undo").innerText(), /أزلنا منتجين من السلة/);
  await shot(page, "360-cart-undo-both");
  await id(page, "cart-undo-back").click();
  assert.deepEqual(await lines.evaluateAll((all) => all.map((el) => el.dataset.testid)), names, "each in the place it left");
  assert.equal(await id(page, "cart-undo").count(), 0);
  assert.deepEqual(errors, []);
  await context.close();
});

test("the owner's logo opens in its three rings; when they cannot come, the whole logo stands there", async () => {
  for (const lost of [false, true]) {
    const { context, page, errors } = await phone();
    if (lost) await page.route("**/assets/logo/**", (route) => route.abort());
    await page.goto(`${BASE}/`);
    await id(page, "home").waitFor();
    await page.waitForTimeout(2200);
    const drawn = await page.evaluate(() => [...document.querySelectorAll('[data-testid="home"] img')].map((img) => {
      let seen = 1; for (let el = img; el; el = el.parentElement) seen *= Number(getComputedStyle(el).opacity) || (el === img ? 1 : 0);
      return { kind: img.src.startsWith("data:") ? "whole" : /logo\/(\w+)/.exec(img.src)?.[1], ready: img.naturalWidth > 0, seen };
    }));
    assert.deepEqual(drawn, lost ? [{ kind: "whole", ready: true, seen: 1 }] : ["outer", "inner", "heart"].map((kind) => ({ kind, ready: true, seen: 1 })));
    await shot(page, lost ? "390-door-whole" : "390-door-rings");
    assert.deepEqual(errors, []);
    await context.close();
  }
});

test("her filters and her area wait in the «N تغييرات» bar: counted, read before and after, taken back one by one", async () => {
  for (const [width, height] of [[320, 640], [390, 844], [1280, 860]]) {
    const { context, page, errors } = await phone(width, height), bar = id(page, "changes-bar"), at = `${width}`;
    await page.goto(`${BASE}/s/${stores.sara}?sec=all`);
    await id(page, "open-filters").click();
    const sheet = page.getByRole("dialog");
    await sheet.waitFor();
    assert.equal(await bar.count(), 0, `${at}: no bar before a change`);
    await id(page, "filter-avail").click();
    await bar.getByText("تغيير واحد", { exact: true }).waitFor();
    await id(page, "sort-price_asc").click();
    await bar.getByText("تغييران", { exact: true }).waitFor();
    assert.doesNotMatch(page.url(), /avail|sort/, `${at}: nothing is applied yet`);
    // The count opens the bar upwards: each change before and after, and everything whole inside the screen.
    await id(page, "changes-bar-count").click();
    await id(page, "changes-bar-list").getByText("الأقل سعراً", { exact: true }).waitFor();
    assert.equal(await id(page, "changes-bar-count").getAttribute("aria-expanded"), "true");
    await page.waitForTimeout(400);
    for (const part of ["changes-bar-count", "changes-bar-discard", "filter-show"]) {
      const b = await id(page, part).boundingBox();
      assert.ok(b.x >= 0 && b.x + b.width <= width && b.y + b.height <= height && b.height >= 43.5, `${at} ${part}: ${JSON.stringify(b)}`);
      assert.ok(await id(page, part).evaluate((e) => [...e.querySelectorAll("div"), e].every((n) => n.scrollWidth <= n.clientWidth + 1)), `${at} ${part}: its words are whole`);
    }
    await shot(page, `changes-${width}`);
    await page.getByRole("button", { name: "التراجع عن تغيير الترتيب", exact: true }).click();
    await bar.getByText("تغيير واحد", { exact: true }).waitFor();
    await id(page, "changes-bar-discard").click();
    await bar.waitFor({ state: "detached" });
    assert.notEqual(await id(page, "filter-avail").getAttribute("aria-selected"), "true");
    // Left without applying: the list is as it was, and one press applies what she had chosen.
    await id(page, "filter-avail").click();
    await bar.waitFor();
    await id(page, "filter-sheet-close").click();
    await sheet.waitFor({ state: "detached" });
    assert.doesNotMatch(page.url(), /avail/, `${at}: closing applies nothing`);
    await page.getByRole("button", { name: "طبّق", exact: true }).click();
    await page.waitForURL(/avail/);
    await id(page, "open-filters").click();
    await sheet.waitFor();
    await id(page, "filter-clear").click();
    await id(page, "filter-show").click();
    await sheet.waitFor({ state: "detached" });
    await page.waitForURL((u) => !/avail/.test(u.href));

    // The first area is taken at once; another in its place shows both with their fees and waits for her yes.
    await page.goto(`${BASE}/s/${stores.sara}`);
    await id(page, "open-area").click();
    await sheet.waitFor();
    const areas = page.locator('[data-testid^="area-"][role="button"]:not([aria-disabled="true"]):not([data-testid="area-sheet-close"]):not([data-testid="area-back"])');
    await areas.first().click();
    await id(page, "area-back").waitFor();
    const first = (await areas.first().getAttribute("aria-label")).split("،")[0];
    await areas.first().click();
    await sheet.waitFor({ state: "detached" });
    await id(page, "open-area").getByText(first).waitFor();
    await id(page, "open-area").click();
    await sheet.waitFor();
    assert.equal(await bar.count(), 0);
    await id(page, "area-clear").click();
    await bar.getByText("تغيير واحد", { exact: true }).waitFor();
    await id(page, "changes-bar-count").click();
    assert.match(await id(page, "changes-bar-list").innerText(), new RegExp(`${first}[\\s\\S]*بلا منطقة`));
    await shot(page, `changes-area-${width}`);
    await id(page, "area-sheet-close").click();
    await sheet.waitFor({ state: "detached" });
    await id(page, "open-area").getByText(first).waitFor();
    await id(page, "open-area").click();
    await id(page, "area-clear").click();
    await id(page, "area-apply").click();
    await sheet.waitFor({ state: "detached" });
    assert.equal(await id(page, "open-area").getByText(first).count(), 0, `${at}: her yes takes the area off`);
    assert.deepEqual(errors, []);
    await context.close();
  }
});
