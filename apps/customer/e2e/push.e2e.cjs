// Her order notifications in a real browser (phase 4.3b), on the isolated local server (scripts/customer-store-local.cjs:
// the real migration chain with customer_save_push_subscription and its siblings, synthetic data, send-push's VAPID key
// from the same server). The browser's push service cannot be reached from a test, so the Push API is faked in the page
// (addInitScript): PushManager hands out an endpoint on https://fcm.googleapis.com/fcm/send/… with its keys, and
// Notification.requestPermission answers as the journey says. The service worker itself (public/sw.js) is the real one,
// registered by the store at /sw.js.
//   - while the owner has notifications off (customer_push_status says not available), neither the card nor the row shows;
//   - once on, nothing is asked at a first visit; after her order the card asks; «نعم، أخبرني» saves this browser for her (the
//     endpoint and the consent's version reach the database) and the check says «سنخبرك بتحديثات طلبك»;
//   - turned on, «طلباتي» asks no more; «حسابي»'s switch removes it (the server first, then the browser);
//   - «ليس الآن» hides it, after a reload and on her next order too;
//   - the browser's refusal says honestly how to allow it again, here and in «طلباتي»;
//   - signing out removes it from the server and the browser; the next customer on this browser is asked again, and
//     nothing is saved for him until he says yes;
//   - an iPhone in Safari, not opened from the home screen, gets the steps to add it, and is told it cannot work otherwise;
//   - turned off again: a browser still saved reads as paused in «حسابي», with «إزالة»; a yes that meets the switch
//     turned off (PUSH_OFF) says they are paused, keeps nothing and never shows a generic error;
//   - at 320, 390, 768 and 1280 px the card's buttons and «تابع طلبك» stay on screen.
// Screenshots go to $SHOTS (if set). A group of its own (customer-check.yml's journeys matrix).
//
//   (cd apps/customer && ./scripts/export-local.sh) && node --test apps/customer/e2e/push.e2e.cjs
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
const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1";
let server, stores, browser;

before(async () => {
  server = spawn(process.execPath, [path.join(ROOT, "scripts/customer-store-local.cjs"), "--port", String(PORT)], { stdio: ["ignore", "pipe", "inherit"] });
  stores = await new Promise((resolve, reject) => {
    let out = "";
    server.stdout.on("data", (d) => { out += d; const line = out.split("\n").find((l) => l.startsWith("{")); if (line) resolve(JSON.parse(line).stores); });
    server.on("exit", (code) => reject(new Error(`server exited ${code}`)));
  });
  browser = await chromium.launch(process.env.CI ? {} : { executablePath: process.env.BROWSER_BINARY || "/opt/pw-browsers/chromium" });
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
});
after(async () => { await browser?.close(); server?.kill(); });

/** The browser's push service and permission question, faked in the page; the subscription lives in localStorage, as a
 *  real one outlives a reload. `__fake_push_answer` is what the question answers (granted unless a journey says). */
function fakePush() {
  if (location.protocol !== "http:" || typeof PushManager === "undefined") return;
  const SUB = "__fake_push_sub", PERM = "__fake_push_perm", ANSWER = "__fake_push_answer";
  const make = (d) => ({
    endpoint: d.endpoint, expirationTime: null, options: { userVisibleOnly: true, applicationServerKey: new Uint8Array(d.key).buffer },
    toJSON: () => ({ endpoint: d.endpoint, expirationTime: null, keys: { p256dh: d.p256dh, auth: d.auth } }),
    unsubscribe: async () => { localStorage.removeItem(SUB); return true; },
  });
  PushManager.prototype.getSubscription = async function getSubscription() { const raw = localStorage.getItem(SUB); return raw ? make(JSON.parse(raw)) : null; };
  PushManager.prototype.subscribe = async function subscribe(options) {
    if (!options || options.userVisibleOnly !== true) throw new DOMException("userVisibleOnly is required", "NotAllowedError");
    const key = new Uint8Array(options.applicationServerKey);
    if (key.length !== 65 || key[0] !== 4) throw new DOMException("not a P-256 key", "InvalidAccessError");
    if (localStorage.getItem(PERM) !== "granted") throw new DOMException("permission", "NotAllowedError");
    const d = { endpoint: "https://fcm.googleapis.com/fcm/send/e2e-" + crypto.randomUUID(), p256dh: "BNcR" + "q".repeat(83), auth: "e2eAuthSecret01", key: [...key] };
    localStorage.setItem(SUB, JSON.stringify(d));
    return make(d);
  };
  Object.defineProperty(Notification, "permission", { configurable: true, get: () => localStorage.getItem(PERM) || "default" });
  Notification.requestPermission = async () => {
    window.__asked = (window.__asked || 0) + 1;
    const answer = localStorage.getItem(ANSWER) || "granted";
    if (answer !== "default") localStorage.setItem(PERM, answer);
    return answer;
  };
}

async function phone(width = 390, height = 844, extra = {}) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, isMobile: width < 700, hasTouch: width < 700, locale: "ar-SY", ...extra });
  await context.addInitScript(fakePush);
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  // The push functions she calls, with what she sent.
  const calls = [];
  page.on("request", (r) => {
    const m = r.url().match(/\/rest\/v1\/rpc\/(customer_(?:save|remove)_push_subscription|customer_push_status)$/);
    if (m && r.method() === "POST") calls.push({ name: m[1], body: JSON.parse(r.postData() || "{}") });
  });
  return { context, page, errors, calls };
}
const id = (page, testId) => page.getByTestId(testId);
const shot = async (page, name) => { if (!SHOTS) return; await page.waitForTimeout(600); await page.screenshot({ path: path.join(SHOTS, `push-${name}.png`) }); };
/** What the database holds of the customers' subscriptions. */
const held = async () => (await fetch(`${BASE}/__local/push`)).json();
/** The owner's switch (customer_push_settings: enabled with its function), as the local server keeps it. */
const available = async (on) => assert.equal((await fetch(`${BASE}/__local/push-available`, { method: "POST", body: JSON.stringify({ on }) })).status, 200);
const fakeSub = (page) => page.evaluate(() => JSON.parse(localStorage.getItem("__fake_push_sub") || "null"));

async function signIn(page, number, name = "زبون الإشعارات") {
  await id(page, "sign-in-phone").fill(number);
  await id(page, "sign-in-send").click();
  await page.keyboard.type((await id(page, "sign-in-demo").innerText()).match(/\d{6}/)[0]);
  const named = id(page, "sign-in-name");
  await Promise.race([named.waitFor({ timeout: 15000 }), id(page, "sign-in").waitFor({ state: "detached", timeout: 15000 })]);
  if (await named.count()) { await named.fill(name); await id(page, "sign-in-name-done").click(); }
  await id(page, "sign-in").waitFor({ state: "detached", timeout: 15000 });
}
/** A rose in her cart, then her order from Sara's store, signing in first when `number` is given. */
async function order(page, number) {
  await page.goto(`${BASE}/s/${stores.sara}/p/${ROSE}`);
  await add(page);
  await page.goto(`${BASE}/s/${stores.sara}/checkout`);
  if (number) { await id(page, "checkout-open-sign-in").click(); await signIn(page, number); }
  await page.getByRole("button", { name: /المحافظة/ }).first().click();
  await page.getByText("Damascus").last().click();
  await page.getByText("Mazza").last().click();
  await id(page, "checkout-address").fill("المزة، شارع الجلاء، بناء 4");
  await id(page, "checkout-summary").waitFor();
  await id(page, "checkout-confirm").click();
  await id(page, "checkout-done").waitFor();
}
const inside = (box, width, height) => !!box && box.x >= 0 && box.x + box.width <= width + 0.5 && box.y >= 0 && box.y + box.height <= height + 0.5;

test("while the owner has notifications off, neither the card nor the row offers them", async () => {
  await available(false);
  const { context, page, errors, calls } = await phone();
  await order(page, "0944500008");
  await page.waitForTimeout(1500);
  assert.equal(await id(page, "push-card").count(), 0, "no card after her order");
  await page.goto(`${BASE}/orders`);
  await id(page, "orders-tabs").waitFor();
  await page.waitForTimeout(1200);
  assert.equal(await id(page, "push-row").count(), 0, "no row in «طلباتي»");
  assert.equal(await page.evaluate(() => window.__asked || 0), 0);
  assert.equal(calls.filter((c) => c.name === "customer_save_push_subscription").length, 0);
  assert.ok(calls.some((c) => c.name === "customer_push_status" && c.body.p_endpoint === null), "the store asked whether they are on");
  assert.deepEqual(errors, []);
  await context.close();
  await available(true);
});

test("nothing at a first visit; after her order «نعم، أخبرني» saves this browser for her; «طلباتي» asks no more and «حسابي»'s switch removes it", async () => {
  const { context, page, errors, calls } = await phone();
  await page.goto(`${BASE}/s/${stores.sara}`);
  await id(page, "store-cover").waitFor();
  await page.waitForTimeout(800);
  assert.equal(await id(page, "push-card").count(), 0, "never at a first visit");
  assert.equal(await page.evaluate(() => window.__asked || 0), 0, "the browser is not asked by itself");
  // The store is installable: its manifest and worker are served as the build writes them.
  const manifest = await (await fetch(`${BASE}/manifest.webmanifest`)).json();
  assert.equal(manifest.lang, "ar"); assert.equal(manifest.dir, "rtl"); assert.equal(manifest.start_url, "/"); assert.equal(manifest.display, "standalone");
  assert.match(await (await fetch(`${BASE}/sw.js`)).text(), /notificationclick/);

  await order(page, "0944500001");
  await id(page, "push-card").waitFor();
  assert.match(await id(page, "push-title").innerText(), /نخبرك حين يتحرّك طلبك؟/);
  assert.match(await id(page, "push-body").innerText(), /شاشة القفل[\s\S]*طلباتك فقط[\s\S]*«حسابي»/);
  assert.equal(await page.evaluate(() => window.__asked || 0), 0, "asked only after her yes");
  await shot(page, "390-card");

  await id(page, "push-yes").click();
  await id(page, "push-title").filter({ hasText: "سنخبرك بتحديثات طلبك" }).waitFor();
  assert.equal(await page.evaluate(() => window.__asked), 1);
  const sub = await fakeSub(page);
  assert.match(sub.endpoint, /^https:\/\/fcm\.googleapis\.com\/fcm\/send\//);
  const saved = calls.find((c) => c.name === "customer_save_push_subscription");
  assert.ok(saved, "customer_save_push_subscription was called");
  assert.deepEqual(saved.body, { p_endpoint: sub.endpoint, p_p256dh: sub.p256dh, p_auth: sub.auth, p_consent_version: "orders-v1" });
  assert.deepEqual((await held()).filter((r) => r.endpoint === sub.endpoint), [{ endpoint: sub.endpoint, consent_version: "orders-v1", phone: "0944500001" }]);
  // The real worker is in place for her notifications.
  assert.equal(await page.evaluate(async () => (await navigator.serviceWorker.getRegistration("/"))?.active?.scriptURL), `${BASE}/sw.js`);
  await shot(page, "390-card-on");

  // On, «طلباتي» asks nothing any more (owner, 25 December 2026); «حسابي» holds the switch, which turns it off (the
  // server first, then the browser).
  await id(page, "checkout-done-follow").click();
  await page.goto(`${BASE}/orders`);
  await id(page, "orders-tabs").waitFor();
  await page.waitForTimeout(1200);
  assert.equal(await id(page, "push-row").count(), 0, "turned on: «طلباتي» does not ask again");
  await page.goto(`${BASE}/s/${stores.sara}/account`);
  await id(page, "push-row").waitFor();
  await id(page, "push-row-detail").filter({ hasText: "مفعّلة على هذا الجهاز" }).waitFor();
  assert.equal(await id(page, "push-row-switch").getAttribute("aria-checked"), "true");
  await shot(page, "390-account-on");
  const box = await id(page, "push-row-switch").boundingBox();
  assert.ok(inside(box, 390, 844) && box.height >= 44, "the row is on screen and a full target");
  await id(page, "push-row-switch").click();
  await id(page, "push-row-detail").filter({ hasText: "متوقفة" }).waitFor();
  assert.equal(await id(page, "push-row-switch").getAttribute("aria-checked"), "false");
  assert.deepEqual(calls.filter((c) => c.name === "customer_remove_push_subscription").map((c) => c.body), [{ p_endpoint: sub.endpoint }]);
  assert.deepEqual((await held()).filter((r) => r.endpoint === sub.endpoint), [], "gone from the server");
  assert.equal(await fakeSub(page), null, "and from the browser");
  await shot(page, "390-account-off");
  // Off, «طلباتي» offers it again; her tap there is her yes, and the offer leaves with a word on where the switch is.
  await page.goto(`${BASE}/orders`);
  await id(page, "push-row-detail").filter({ hasText: "متوقفة" }).waitFor();
  await id(page, "push-row-switch").click();
  await id(page, "push-row").waitFor({ state: "detached" });
  await page.getByText("فعّلنا الإشعارات على هذا الجهاز").first().waitFor();
  assert.equal((await held()).filter((r) => r.phone === "0944500001").length, 1);
  // «حسابي»: the chat has its own switch, kept for this browser on the server; her order updates stay on.
  await page.goto(page.url().replace(/\/orders.*/, `/s/${stores.sara}/account`));
  const chat = id(page, "push-chat-switch");
  await chat.waitFor();
  assert.equal(await chat.getAttribute("aria-checked"), "false", "her yes was for her orders: chat waits for its own");
  await shot(page, "390-chat-off");
  for (const [word, checked] of [["ننبّهك حين", "true"], ["لا ننبّهك", "false"]]) {
    await chat.click();
    await id(page, "push-chat-detail").filter({ hasText: word }).waitFor();
    await page.waitForTimeout(500);
    await page.reload();
    await chat.waitFor();
    await id(page, "push-chat-detail").filter({ hasText: word }).waitFor();
    assert.equal(await chat.getAttribute("aria-checked"), checked);
    assert.equal(await id(page, "push-row-switch").getAttribute("aria-checked"), "true");
  }
  assert.deepEqual(errors, []);
  await context.close();
});

test("«ليس الآن» hides the card, after a reload and on her next order too; «طلباتي» still offers it", async () => {
  const { context, page, errors, calls } = await phone();
  await order(page, "0944500002");
  await id(page, "push-card").waitFor();
  await id(page, "push-later").click();
  await id(page, "push-card").waitFor({ state: "detached" });
  await page.waitForTimeout(100);
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("data-testid")), "checkout-done-follow", "the focus goes to «تابع طلبك», not the page");
  assert.equal(await page.evaluate(() => window.__asked || 0), 0, "the browser was never asked");
  await page.reload();
  await page.waitForTimeout(800);
  await order(page);
  await page.waitForTimeout(1500);
  assert.equal(await id(page, "push-card").count(), 0, "put off on this device: not on the next order");
  assert.equal(calls.filter((c) => c.name === "customer_save_push_subscription").length, 0);
  await page.goto(`${BASE}/orders`);
  await id(page, "push-row-detail").filter({ hasText: "متوقفة" }).waitFor();
  assert.deepEqual(errors, []);
  await context.close();
});

test("the browser's refusal says how to allow it again, in the card and in «طلباتي»", async () => {
  const { context, page, errors } = await phone(360, 780, { userAgent: ANDROID });
  await order(page, "0944500003");
  await id(page, "push-card").waitFor();
  await page.evaluate(() => localStorage.setItem("__fake_push_answer", "denied"));
  await id(page, "push-yes").click();
  await id(page, "push-denied").waitFor();
  assert.match(await id(page, "push-title").innerText(), /لم يسمح المتصفح بالإشعارات/);
  assert.match(await id(page, "push-denied").innerText(), /الأذونات[\s\S]*الإشعارات[\s\S]*سماح/, "Android Chrome's own way");
  assert.equal((await held()).filter((r) => r.phone === "0944500003").length, 0);
  await id(page, "push-card").scrollIntoViewIfNeeded();
  await shot(page, "360-card-denied");
  await page.goto(`${BASE}/orders`);
  await id(page, "push-row-detail").filter({ hasText: "المتصفح يمنعها" }).waitFor();
  await id(page, "push-row-switch").click();
  await id(page, "push-denied").waitFor();
  // «تحقّق مجدداً» while the browser still refuses says so.
  await id(page, "push-denied-retry").click();
  await id(page, "push-still-denied").waitFor();
  assert.match(await id(page, "push-still-denied").innerText(), /ما زال المتصفح يمنعها/);
  await shot(page, "360-orders-denied");
  // She allowed it in the browser's settings: «تحقّق مجدداً» goes through.
  await page.evaluate(() => { localStorage.setItem("__fake_push_answer", "granted"); localStorage.setItem("__fake_push_perm", "granted"); });
  await id(page, "push-denied-retry").click();
  await id(page, "push-row").waitFor({ state: "detached" });
  assert.equal((await held()).filter((r) => r.phone === "0944500003").length, 1);
  assert.deepEqual(errors, []);
  await context.close();
});

test("signing out removes this browser's subscription from the server and the browser; the next customer is asked again", async () => {
  const { context, page, errors, calls } = await phone();
  await order(page, "0944500004");
  await id(page, "push-yes").click();
  await id(page, "push-title").filter({ hasText: "سنخبرك بتحديثات طلبك" }).waitFor();
  const sub = await fakeSub(page);
  assert.equal((await held()).filter((r) => r.endpoint === sub.endpoint).length, 1);
  await page.goto(`${BASE}/s/${stores.sara}/checkout`);
  await id(page, "checkout-sign-out").click();
  await id(page, "checkout-open-sign-in").waitFor();
  assert.deepEqual(calls.filter((c) => c.name === "customer_remove_push_subscription").map((c) => c.body), [{ p_endpoint: sub.endpoint }]);
  assert.deepEqual((await held()).filter((r) => r.endpoint === sub.endpoint), [], "gone from the server");
  assert.equal(await fakeSub(page), null, "and from the browser");

  // Another customer on the same browser: nothing is saved for him until he says yes.
  const before = calls.filter((c) => c.name === "customer_save_push_subscription").length;
  await order(page, "0944500005");
  await id(page, "push-card").waitFor();
  assert.match(await id(page, "push-title").innerText(), /نخبرك حين يتحرّك طلبك؟/);
  assert.equal(calls.filter((c) => c.name === "customer_save_push_subscription").length, before);
  assert.equal((await held()).filter((r) => r.phone === "0944500005").length, 0);
  await id(page, "push-yes").click();
  await id(page, "push-title").filter({ hasText: "سنخبرك بتحديثات طلبك" }).waitFor();
  assert.equal((await held()).filter((r) => r.phone === "0944500005").length, 1);
  assert.deepEqual(errors, []);
  await context.close();
});

test("an iPhone in Safari, not from the home screen: the steps to add the store, and why it cannot work otherwise", async () => {
  const { context, page, errors, calls } = await phone(390, 844, { userAgent: IPHONE });
  await order(page, "0944500006");
  await id(page, "push-card").waitFor();
  await id(page, "push-install").waitFor();
  assert.match(await id(page, "push-title").innerText(), /iPhone[\s\S]*الشاشة الرئيسية/);
  assert.match(await id(page, "push-install-why").innerText(), /لا يرسل iPhone الإشعارات إلى صفحة في المتصفح/);
  for (const step of ["push-install-share", "push-install-add", "push-install-open"]) await id(page, step).waitFor();
  assert.match(await id(page, "push-install-add").innerText(), /إضافة إلى الشاشة الرئيسية/);
  assert.equal(await id(page, "push-yes").count(), 0, "nothing to allow from a tab");
  await id(page, "push-card").scrollIntoViewIfNeeded();
  await shot(page, "390-iphone-install");
  // «طلباتي» says the same, on request.
  await page.goto(`${BASE}/orders`);
  await id(page, "push-row-detail").filter({ hasText: "الشاشة الرئيسية" }).waitFor();
  await id(page, "push-row-switch").click();
  await id(page, "push-install-steps").waitFor();
  await shot(page, "390-iphone-orders");
  assert.equal(await page.evaluate(() => window.__asked || 0), 0);
  assert.equal(calls.filter((c) => c.name === "customer_save_push_subscription").length, 0);
  assert.deepEqual(errors, []);
  await context.close();
});

test("the card's buttons and «تابع طلبك» stay on screen at 320, 390, 768 and 1280 px", async () => {
  const { context, page, errors } = await phone(390, 844);
  await order(page, "0944500007");
  await id(page, "push-card").waitFor();
  for (const [width, height] of [[320, 640], [390, 844], [768, 1024], [1280, 860]]) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(400);
    for (const button of ["push-yes", "push-later"]) {
      await id(page, button).scrollIntoViewIfNeeded();
      const box = await id(page, button).boundingBox();
      assert.ok(inside(box, width, height), `${button} on screen at ${width}px (${JSON.stringify(box)})`);
      assert.ok(box.height >= 44, `${button} is a full target at ${width}px`);
    }
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `no sideways scroll at ${width}px`);
    await shot(page, `${width}-card`);
    // The order's own way on is on screen without scrolling: the card sits under it.
    await page.evaluate(() => { for (const el of document.querySelectorAll('[data-testid="checkout-done"], [data-testid="checkout-done"] *')) if (el.scrollTop) el.scrollTop = 0; });
    await page.waitForTimeout(200);
    assert.ok(inside(await id(page, "checkout-done-follow").boundingBox(), width, height), `«تابع طلبك» on screen at ${width}px`);
  }
  assert.deepEqual(errors, []);
  await context.close();
});

test("turned off again: a browser still saved reads as paused, with «إزالة»; a yes that meets the switch off keeps nothing", async () => {
  await available(true);
  const { context, page, errors, calls } = await phone();
  await order(page, "0944500009");
  await id(page, "push-yes").click();
  await id(page, "push-title").filter({ hasText: "سنخبرك بتحديثات طلبك" }).waitFor();
  const sub = await fakeSub(page);
  await available(false);
  await page.goto(`${BASE}/s/${stores.sara}/account`);
  await id(page, "push-row-detail").filter({ hasText: "متوقفة مؤقتاً من المتجر" }).waitFor();
  assert.match(await id(page, "push-row-detail").innerText(), /ما زال محفوظاً/);
  await id(page, "push-row-remove").waitFor();
  await shot(page, "390-account-paused");
  await id(page, "push-row-switch").click();
  await id(page, "push-row-detail").filter({ hasText: "لا شيء محفوظ لهذا الجهاز" }).waitFor();
  assert.deepEqual(calls.filter((c) => c.name === "customer_remove_push_subscription").map((c) => c.body), [{ p_endpoint: sub.endpoint }]);
  assert.deepEqual((await held()).filter((r) => r.endpoint === sub.endpoint), [], "removed while off");
  assert.equal(await fakeSub(page), null);
  await page.reload();
  await id(page, "account-me").waitFor();
  await page.waitForTimeout(1200);
  assert.equal(await id(page, "push-row").count(), 0, "nothing saved and off: nothing shown");

  // The card was offered while on; the owner turns it off before her yes: PUSH_OFF at saving says paused, keeps nothing.
  await available(true);
  await order(page);
  await id(page, "push-card").waitFor();
  await available(false);
  const saves = calls.filter((c) => c.name === "customer_save_push_subscription").length;
  await id(page, "push-yes").click();
  await id(page, "push-title").filter({ hasText: "الإشعارات متوقفة الآن" }).waitFor();
  assert.doesNotMatch(await id(page, "push-card").innerText(), /تعذّر/, "never a generic error");
  assert.equal(calls.filter((c) => c.name === "customer_save_push_subscription").length, saves, "the key comes with the state: nothing is sent to save once it is off");
  assert.equal((await held()).filter((r) => r.phone === "0944500009").length, 0);
  assert.equal(await fakeSub(page), null, "nothing kept in the browser");
  await shot(page, "390-card-paused");
  await id(page, "push-later").click();
  await id(page, "push-card").waitFor({ state: "detached" });
  assert.equal(await page.evaluate(() => localStorage.getItem("naturecare.customer.push.later")), null, "not her «ليس الآن»");
  assert.deepEqual(errors, []);
  await context.close();
  await available(true);
});
