// The notification centre in a real browser (owner, 25 December 2026), on the isolated local server
// (scripts/customer-store-local.cjs: the real migration chain, synthetic data). A guest's centre leads to signing in; an
// order that leaves with the captain rings the bell and says so while she looks elsewhere; the notice opens the order and
// Back returns to the centre; reading one, the whole, the filters; the addresses, the focus and Escape; an empty cart's
// scene. Screenshots go to $SHOTS (if set).
//
//   (cd apps/customer && ./scripts/export-local.sh) && node --test apps/customer/e2e/notices.e2e.cjs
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
let server, ready, browser;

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
const shot = async (page, name) => { if (!SHOTS) return; await page.waitForTimeout(500); await page.screenshot({ path: path.join(SHOTS, `${name}.png`) }); };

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

const rows = (page) => page.locator('[data-testid^="notice-"]:not([data-testid="notice-dot"])');
const focused = (page) => page.evaluate(() => document.activeElement?.getAttribute("data-testid"));
const back = (page) => page.evaluate(() => window.dispatchEvent(new Event("focus")));

test("a guest: a quiet bell, and a centre that leads to signing in", async () => {
  const { context, page, errors } = await phone(320, 640);
  await page.goto(`${BASE}/s/${ready.stores.sara}`);
  await id(page, "open-notices").first().waitFor();
  assert.equal(await id(page, "notices-count").count(), 0);
  await id(page, "open-notices").first().click();
  await id(page, "notices-guest").waitFor();
  await page.waitForURL(`${BASE}/notices`);
  await shot(page, "320-guest");
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "no sideways scroll");
  await page.keyboard.press("Escape");
  await id(page, "notices-layer").waitFor({ state: "detached" });
  await page.waitForURL(`${BASE}/s/${ready.stores.sara}`);
  assert.equal(await focused(page), "open-notices", "the focus returns to the bell");
  await id(page, "open-notices").first().click();
  await id(page, "notices-sign-in").click();
  await id(page, "account-guest").waitFor();
  assert.deepEqual(errors, []);
  await context.close();
});

test("an order leaves with the captain: the bell counts it, a word says it, and it opens, comes back and is read", async () => {
  const { context, page, errors } = await phone();
  const { sara } = ready.stores;
  await page.goto(`${BASE}/s/${sara}/p/${ROSE}`);
  await add(page);
  await page.goto(`${BASE}/s/${sara}?cart`);
  await id(page, "cart-checkout").click();
  await id(page, "checkout-open-sign-in").click();
  await signIn(page, "0944700001", "نور التجربة");
  await id(page, "checkout-account").waitFor();
  await page.getByRole("button", { name: /المحافظة/ }).first().click();
  await page.getByText("Damascus").last().click();
  await page.getByText("Mazza").last().click();
  await id(page, "checkout-summary").waitFor();
  await id(page, "checkout-address").fill("المزة، شارع الجلاء، بناء 4");
  await id(page, "checkout-confirm").click();
  await id(page, "checkout-done-follow").click();
  await page.waitForURL(/\/orders\/[0-9a-f-]{36}$/);
  const order = page.url().split("/orders/")[1];

  // Nothing yet: the empty centre says what would be in it.
  await page.goto(`${BASE}/s/${sara}`);
  await id(page, "open-notices").first().click();
  await id(page, "notices-empty").waitFor();
  await shot(page, "390-empty");
  await id(page, "notices-close").click();
  await id(page, "notices-layer").waitFor({ state: "detached" });

  // It leaves while she is in the store.
  assert.equal((await fetch(`${BASE}/__local/on-the-way`, { method: "POST", body: JSON.stringify({ order }) })).status, 200);
  await back(page);
  await id(page, "notices-count").first().waitFor();
  const word = page.getByText(/طلبك رقم .* في الطريق إليك/).first();
  await word.waitFor();
  await shot(page, "390-word");

  await id(page, "open-notices").first().click();
  await rows(page).first().waitFor();
  await page.waitForTimeout(700);
  assert.match(await id(page, "notices-unread").innerText(), /لم تقرأ/);
  assert.match(await rows(page).first().getAttribute("aria-label"), /^غير مقروء، طلبك رقم/);
  await shot(page, "390-centre");
  const all = await rows(page).count();
  await rows(page).first().click();
  await page.waitForURL(`${BASE}/orders/${order}`);
  await id(page, "order-hero").waitFor();
  await page.goBack();
  await page.waitForURL(`${BASE}/notices`);
  await rows(page).first().waitFor();
  assert.equal(await rows(page).count(), all);
  await id(page, "notices-unread").filter({ hasText: "قرأت كل جديد" }).waitFor();
  assert.equal(await id(page, "notice-dot").count(), 0);
  assert.equal(await id(page, "notices-settle").count(), 0, "nothing left to read, nothing to press");

  // The filters, and the one with nothing in it.
  await id(page, "notices-read-unread").click();
  await id(page, "notices-empty").filter({ hasText: "قرأت كل إشعاراتك" }).waitFor();
  await id(page, "notices-empty-action").click();
  await rows(page).first().waitFor();

  // A reload keeps the centre and its way back; the server kept what she read.
  await page.reload();
  await rows(page).first().waitFor();
  await id(page, "notices-unread").filter({ hasText: "قرأت كل جديد" }).waitFor();
  await id(page, "notices-close").click();
  await page.waitForURL(`${BASE}/s/${sara}`);
  // Opened by its address, it closes to her orders.
  await page.goto("about:blank");
  const direct = await context.newPage();
  await direct.goto(`${BASE}/notices`);
  await rows(direct).first().waitFor();
  await id(direct, "notices-close").click();
  await direct.waitForURL(`${BASE}/orders`);
  await direct.close();
  await page.goto(`${BASE}/orders`);
  await page.locator(`[data-testid="order-card-${order}"]`).waitFor();
  assert.equal(await id(page, "notices-count").count(), 0);
  // Signing out leaves nothing of hers behind the bell.
  await page.goto(`${BASE}/s/${sara}/account`);
  await id(page, "account-sign-out").click();
  await id(page, "account-guest").waitFor();
  await id(page, "open-notices").first().click();
  await id(page, "notices-guest").waitFor();
  assert.equal(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("naturecare.customer.notices.")).length), 0);
  assert.deepEqual(errors, []);
  await context.close();
});

test("«قراءة الجميع» reads what is there; a wide window opens the centre as a panel; less motion only fades it", async () => {
  const { context, page, errors } = await phone(1280, 860, { reducedMotion: "reduce" });
  await page.goto(`${BASE}/orders`);
  await id(page, "orders-sign-in").click().catch(() => undefined);
  await signIn(page, ready.customer.phone);
  await page.locator('[data-testid^="order-card-"]').first().waitFor();
  await id(page, "open-notices").first().click();
  await rows(page).first().waitFor();
  const box = await id(page, "notices").boundingBox();
  assert.ok(box.x === 0 && box.width === 460 && box.height === 860, `a panel at the bell's side (${JSON.stringify(box)})`);
  assert.equal(await id(page, "notices").evaluate((el) => el.getAnimations().length), 0, "no growing circle");
  await shot(page, "1280-centre");
  if (await id(page, "notices-settle").count()) {
    await id(page, "notices-settle").click();
    await id(page, "notices-unread").filter({ hasText: "قرأت كل جديد" }).waitFor();
  }
  await page.reload();
  await rows(page).first().waitFor();
  await id(page, "notices-unread").filter({ hasText: "قرأت كل جديد" }).waitFor();
  assert.deepEqual(errors, []);
  await context.close();
});

test("an empty cart: the scene, the way to the store and something to start with", async () => {
  const { context, page, errors } = await phone(320, 640);
  await page.goto(`${BASE}/s/${ready.stores.sara}?cart`);
  await id(page, "cart-empty").waitFor();
  await id(page, "cart-empty-scene").waitFor();
  await id(page, "cart-suggestions").waitFor();
  await shot(page, "320-cart-empty");
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "no sideways scroll");
  await id(page, "cart-browse").click();
  await id(page, "cart-empty").waitFor({ state: "detached" });
  assert.deepEqual(errors, []);
  await context.close();
});
