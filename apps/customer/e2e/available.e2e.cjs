// «العنوان مغلق», the captain's note and «أنا متاح الآن» in a real browser (phase 4.2b; acceptance A16), on the isolated
// local server (scripts/customer-store-local.cjs: the real migration chain, synthetic data). Layla's scheduled order: the
// captain finds nobody at the address and writes her a note; her order says so, with the note, and offers «أنا متاح الآن»
// within thumb reach. She offers a time that suits her; the request shows as sent at once and after a reload, and the
// button gives way to calling her captain. A newer attempt (her phone off) offers it again. Offline, the sheet says the
// request did not reach him and stays open. Screenshots at 320, 390, 768 and 1280 px go to $SHOTS (if set). A group of
// its own (customer-check.yml's journeys matrix).
//
//   (cd apps/customer && ./scripts/export-local.sh) && node --test apps/customer/e2e/available.e2e.cjs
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
const NOTE = "وصلت ولم أجد أحداً. أعود بعد العصر.";
let server, ready, browser;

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
const shot = async (page, name) => { if (!SHOTS) return; await page.waitForTimeout(500); await page.screenshot({ path: path.join(SHOTS, `${name}.png`) }); };
async function signIn(page, number) {
  await id(page, "sign-in-phone").fill(number);
  await id(page, "sign-in-send").click();
  const demo = (await id(page, "sign-in-demo").innerText()).match(/\d{6}/)[0];
  await page.keyboard.type(demo);
  await id(page, "sign-in").waitFor({ state: "detached", timeout: 15000 });
}
/** A screen shows the kept copy of her order first and then reads it again: wait for the text the newer read brings. */
const waitText = (page, testId, text) => page.waitForFunction(([t, want]) => document.querySelector(`[data-testid="${t}"]`)?.textContent === want, [testId, text]);
async function attempt(body) {
  const res = await fetch(`${BASE}/__local/attempt`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  assert.equal(res.status, 200, await res.text());
}

test("a closed address with a note → «أنا متاح الآن» with a time that suits her → sent, after a reload too → a newer attempt asks again", async () => {
  const { context, page, errors } = await phone();
  const order = ready.customer.orders.scheduled;
  await attempt({ order, status: "no_answer", result: "address_closed", note: NOTE });
  await page.goto(`${BASE}/orders/${order}`);
  await id(page, "order-sign-in").click();
  await signIn(page, ready.customer.phone);
  await id(page, "order-hero").waitFor();
  assert.equal(await id(page, "order-stage").innerText(), "تعذّر الوصول إلى العنوان");
  assert.match(await id(page, "order-public-note").innerText(), new RegExp(`ملاحظة من الكابتن[\\s\\S]*${NOTE}`));
  assert.match(await id(page, "order-next").innerText(), /لم يجد أحداً/);
  // The one action of the state, within thumb reach.
  const box = await id(page, "order-available").boundingBox();
  assert.ok(box && box.y + box.height <= 844, "«أنا متاح الآن» is on screen");
  await shot(page, "390-available-offer");

  await id(page, "order-available").click();
  await id(page, "available-when").waitFor();
  // «الآن» is chosen first; the windows carry Damascus time.
  assert.equal(await id(page, "available-now").getAttribute("aria-checked"), "true");
  await shot(page, "390-available-sheet");
  const later = (await id(page, "available-today-0").count()) ? "available-today-0" : "available-tomorrow";
  // The choice's title is its hours («من … إلى …»), its day is the line under it.
  const label = (await id(page, later).innerText()).split("\n").find((line) => line.startsWith("من "));
  await id(page, later).click();
  await id(page, "available-send").click();
  await id(page, "available").waitFor({ state: "detached" });
  await id(page, "order-available-sent").waitFor();
  assert.match(await id(page, "order-available-sent").innerText(), /أبلغنا الكابتن أنك متاح/);
  assert.match(await id(page, "order-available-sent").innerText(), new RegExp(label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  // Sent: the button gives way to calling her captain.
  assert.equal(await id(page, "order-available").count(), 0);
  await id(page, "order-call").waitFor();
  await shot(page, "390-available-sent");

  // After a reload the request is read from the server.
  await page.reload();
  await id(page, "order-available-sent").waitFor();
  assert.equal(await id(page, "order-available").count(), 0);

  // A newer attempt (her phone off) offers it again, and the note stays.
  await attempt({ order, status: "closed" });
  await page.reload();
  await waitText(page, "order-stage", "كان هاتفك مغلقاً حين حاول الكابتن الاتصال بك");
  await id(page, "order-available").waitFor();
  assert.equal(await id(page, "order-available-sent").count(), 0);

  // Offline: the sheet says it did not reach him, and stays open to try again.
  await id(page, "order-available").click();
  await id(page, "available-when").waitFor();
  await context.setOffline(true);
  await id(page, "available-send").click();
  await id(page, "available-error").waitFor();
  assert.match(await id(page, "available-error").innerText(), /لم يصل طلبك إلى الكابتن|تعذّر/);
  await id(page, "available").waitFor();
  await shot(page, "390-available-offline");
  await context.setOffline(false);
  await id(page, "available-send").click();
  await id(page, "order-available-sent").waitFor();
  assert.deepEqual(errors, []);
  await context.close();
});

test("the order screen with «أنا متاح الآن» from 320 px to a wide screen, and with reduced motion", async () => {
  const order = ready.customer.orders.proposed;
  await attempt({ order, status: "no_answer", result: "address_closed", note: NOTE });
  for (const [width, height] of [[320, 640], [768, 1024], [1280, 860]]) {
    const { context, page, errors } = await phone(width, height, width === 320 ? { reducedMotion: "reduce" } : {});
    await page.goto(`${BASE}/orders/${order}`);
    await id(page, "order-sign-in").click();
    await signIn(page, ready.customer.phone);
    await id(page, "order-public-note").waitFor();
    const box = await id(page, "order-available").boundingBox();
    assert.ok(box && box.x >= 0 && box.x + box.width <= width && box.y + box.height <= height, `the action fits at ${width}px`);
    // Nothing runs off the side.
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `no sideways scroll at ${width}px`);
    await shot(page, `${width}-available-offer`);
    await id(page, "order-available").click();
    await id(page, "available-when").waitFor();
    // The action of the sheet is on screen whatever the width: the choices scroll above it (measured once it settled).
    await page.waitForTimeout(500);
    const send = await id(page, "available-send").boundingBox();
    assert.ok(send && send.y >= 0 && send.y + send.height <= height, `«أخبر الكابتن» is on screen at ${width}px`);
    await shot(page, `${width}-available-sheet`);
    assert.deepEqual(errors, []);
    await context.close();
  }
});
