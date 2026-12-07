// Web push of the marketer web (owner, 7 December 2026): the notifications row in «حسابي», the notifications sheet in every
// state, the browser's question from her tap, the subscription saved for her account and removed by the switch, a
// notification's tap opening its order (and never another account's), the worker showing a pushed message, and the
// iPhone tab sent to the home-screen app first. Served like web.nature-care.net (the site's [[headers]] from
// netlify.toml), against a fake NatureCare server: nothing reaches the real backend (the browser's proxy refuses every
// host but this machine). The browser's push service is replaced in the page (headless browsers have none), so the
// subscription is a fake one; delivery itself is the worker's real push handler, driven through the DevTools protocol.
//
//   node tests/e2e/web-push.cjs <dist/marketer> <screenshots dir> <the site's netlify.toml>
//   DEVICE=android (default, Chromium 412 px) | DEVICE=iphone (WebKit 390 px) | DEVICE=narrow (320 px) | DEVICE=desktop
const playwright = require(process.env.PLAYWRIGHT_PATH || "playwright");
const http = require("http");
const fs = require("fs");
const path = require("path");
const assert = require("node:assert/strict");

const root = path.resolve(process.argv[2] || "../../dist/marketer");
const out = path.resolve(process.argv[3] || "shots/push");
fs.mkdirSync(out, { recursive: true });
const device = process.env.DEVICE || "android";
const engine = device === "iphone" ? "webkit" : "chromium";
if (!process.argv[4]) throw Error("usage: node tests/e2e/web-push.cjs <dist/marketer> <screenshots dir> <the site's netlify.toml>");
const toml = fs.readFileSync(path.resolve(process.argv[4]), "utf8");
const blocks = [...toml.matchAll(/\[\[headers\]\]\s*\n\s*for = "([^"]+)"\s*\n\s*\[headers\.values\]\s*\n((?:\s*[A-Za-z-]+ = "(?:[^"\\]|\\.)*"\s*\n?)+)/g)]
  .map(([, pattern, body]) => ({ pattern, values: Object.fromEntries([...body.matchAll(/^\s*([A-Za-z-]+) = "((?:[^"\\]|\\.)*)"/gm)].map(([, k, v]) => [k, v.replace(/\\"/g, '"')])) }));
const matches = (pattern, url) => new RegExp("^" + pattern.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*") + "$").test(url);

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const exp = Math.floor(Date.now() / 1000) + 3600;
const jwt = `${b64({ alg: "HS256" })}.${b64({ sub: "u1", exp, role: "authenticated" })}.sig`;
const user = { id: "u1", aud: "authenticated", role: "authenticated", email: "0912345678@sales.naturecare.local", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" };
const ORDER = "6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b";
const BINDING = "4b8e6c1a-2f3d-4e5a-9b6c-7d8e9f0a1b2c";
// A real P-256 public key (65 bytes, uncompressed): the app turns it into the subscription's applicationServerKey.
const VAPID = "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U";
const catalog = { categories: [{ id: "c1", name: "العناية بالبشرة" }], provinces: [{ id: "pr1", name: "دمشق" }], areas: [{ id: "a1", name: "المزة", province_id: "pr1" }],
  products: [{ id: "p1", name: "كريم مرطّب", category_id: "c1", description: "وصف", price: 45000, max_profit: 5000, max_order_qty: 20, media: [] }] };
const orders = [{ id: ORDER, order_no: 101, status: "delivering", customer_name: "ريم أحمد", customer_phone: "0933111222", customer_address: "المزة", created_at: new Date().toISOString(), delivery_fee: 5000, total: 55000, assignment_reason: null, items: [{ name: "كريم مرطّب", qty: 1, unit_price: 50000, profit: 5000 }], adjustments: [] }];

/** What the fake server was asked (per browser context). */
function fixture() {
  const calls = { key: 0, saved: [], removed: [] };
  const answer = (u, body, method) => {
    const name = u.pathname.split("/").pop();
    if (u.pathname.endsWith("/auth/v1/token")) return { access_token: jwt, refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: exp, user };
    if (u.pathname.endsWith("/auth/v1/settings")) return { external: { google: false }, disable_signup: true };
    if (u.pathname.endsWith("/auth/v1/user")) return { ...user, identities: [] };
    if (u.pathname.endsWith("/auth/v1/logout")) return [null, 204];
    if (u.pathname.endsWith("/functions/v1/app-diagnostics")) return [{ accepted: true }, 202];
    if (u.pathname.endsWith("/functions/v1/send-push") && method === "GET") { calls.key++; return { key: VAPID }; }
    if (name === "save_marketer_push_subscription") { calls.saved.push(body); return BINDING; }
    if (name === "remove_marketer_push_subscription") { calls.removed.push(body); return null; }
    const rpc = {
      staff_password_changed: { must_change_password: false },
      staff_my_profile: { name: "ليلى حسن", role: "marketer", team: "فريق دمشق", membership: "approved", province: "دمشق", must_change_password: false },
      marketer_home_card_feed: [], app_brand_logo: null, marketer_live_orders: { as_of: new Date().toISOString(), orders: [] },
      marketer_home_preferences: { cards: [], goal: null }, marketer_order_edit_requests: [], marketer_activity: { notices: [], unread: 0, followups: [] }, marketer_read_notice: null,
      marketer_profit_preferences: {}, marketer_account: { id: "u1", name: "ليلى حسن", phone: "0912345678", avatar_path: null },
      commerce_catalog: catalog, commerce_my_orders: orders, marketer_order_history: orders, commerce_my_order_events: [],
      marketer_order_followup: null, marketer_order_revisions: null,
      earnings_my_statement: { balance: 120000, held: 20000, settings: { enabled: true, min: 100, note: "", fee: 5000 }, entries: [], withdrawals: [] },
      goals_home: { enabled: false }, team_challenges: { enabled: false }, marketer_register_provinces: [{ id: "pr1", name: "دمشق" }],
      marketer_google_signup_status: { available: false, eligible: false },
      personal_order_context: { enabled: false, held: 0, role: "marketer", offers: [] },
    };
    if (name in rpc) return rpc[name];
    return [{ message: "not in this fixture: " + u.pathname }, 404];
  };
  return { calls, answer };
}

const types = { ".js": "text/javascript", ".html": "text/html; charset=utf-8", ".png": "image/png", ".ttf": "font/ttf", ".json": "application/json", ".webmanifest": "application/manifest+json" };
const server = http.createServer((q, r) => {
  const url = decodeURIComponent(q.url.split("?")[0]);
  const file = url.startsWith("/marketer/") ? path.join(root, url.slice("/marketer/".length)) : path.join(root, "index.html");
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { if (process.env.DEBUG) console.log("404", url); r.writeHead(404); return r.end(); }
  const served = url.startsWith("/marketer/") ? url : "/marketer/index.html";
  const headers = { "content-type": types[path.extname(file)] || "application/octet-stream" };
  for (const b of blocks) if (matches(b.pattern, url) || matches(b.pattern, served)) Object.assign(headers, b.values);
  r.writeHead(200, headers); fs.createReadStream(file).pipe(r);
}).listen(Number(process.env.PORT || 0), () => run().then(() => server.close(), (problem) => { console.error(problem); server.close(); process.exitCode = 1; }));

const UA = {
  android: "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0 Mobile Safari/537.36",
  iphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1",
  desktop: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0 Safari/537.36",
};

/** The browser's push service, replaced in the page: a subscription with real-looking keys, kept for the page's life. */
function fakePushService() {
  const b64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  window.__push = { subscribed: 0, unsubscribed: 0, current: null };
  const make = (options) => {
    const endpoint = "https://fcm.googleapis.com/fcm/send/e2e-" + (++window.__push.subscribed);
    const p256dh = b64url([4, ...Array.from({ length: 64 }, (_, i) => (i * 7 + 3) % 256)]);
    const auth = b64url(Array.from({ length: 16 }, (_, i) => (i * 13 + 1) % 256));
    const subscription = { endpoint, expirationTime: null, options: { userVisibleOnly: true, applicationServerKey: options.applicationServerKey.buffer || options.applicationServerKey },
      toJSON: () => ({ endpoint, expirationTime: null, keys: { p256dh, auth } }),
      unsubscribe: async () => { window.__push.unsubscribed++; window.__push.current = null; return true; } };
    window.__push.current = subscription;
    return subscription;
  };
  if (typeof PushManager !== "undefined") {
    PushManager.prototype.getSubscription = async function () { return window.__push.current; };
    PushManager.prototype.subscribe = async function (options) { return make(options); };
  }
}

async function run() {
  const base = "http://localhost:" + server.address().port;
  // Chromium: the full browser in its new headless mode (the headless shell refuses notifications even when granted).
  const browser = await playwright[engine].launch({ ...(engine === "chromium" ? { channel: process.env.CHROMIUM_CHANNEL || "chromium" } : {}), proxy: { server: "http://127.0.0.1:9", bypass: "localhost,127.0.0.1" } });
  const problems = [];
  const open = async (name, options = {}, { before } = {}) => {
    const ctx = await browser.newContext({ deviceScaleFactor: 1, locale: "ar", ...options });
    const { calls, answer } = fixture();
    // The install invitation (S5a) is answered: these checks are about notifications.
    await ctx.addInitScript(() => { if (!sessionStorage.getItem("nc-seeded")) { sessionStorage.setItem("nc-seeded", "1"); localStorage.setItem("naturecare-install-invite", JSON.stringify({ shown: 3, at: Date.now(), installed: false })); } });
    await ctx.addInitScript(() => { window.__csp = []; document.addEventListener("securitypolicyviolation", (e) => window.__csp.push(`${e.violatedDirective} ${e.blockedURI}`)); });
    await ctx.addInitScript(fakePushService);
    if (before) await before(ctx);
    await ctx.route("https://kppfaheorfkpifihjcpw.supabase.co/**", async (r) => {
      const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
      if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers });
      let body = {};
      try { body = JSON.parse(r.request().postData() || "{}"); } catch { /* not JSON */ }
      const result = answer(new URL(r.request().url()), body, r.request().method());
      const [data, status] = Array.isArray(result) && result.length === 2 && typeof result[1] === "number" ? result : [result, 200];
      return r.fulfill({ status, contentType: "application/json", body: status === 204 ? "" : JSON.stringify(data), headers });
    });
    const page = await ctx.newPage();
    if (process.env.DEBUG) page.on("console", (m) => console.log("console:", m.text()));
    page.on("pageerror", (e) => { if (!(engine === "webkit" && /due to access control checks/.test(e.message))) problems.push(`${name}: ${e.message}`); });
    const shot = async (label) => { await page.waitForTimeout(600); await page.screenshot({ path: path.join(out, `${device}-${label}.png`) }); console.log("capture:", label); };
    const tap = (locator) => (options.hasTouch ? locator.tap() : locator.click());
    const csp = async () => assert.deepEqual(await page.evaluate(() => window.__csp), [], `${name}: no CSP refusal`);
    return { ctx, page, calls, shot, tap, csp };
  };
  const signIn = async (page) => {
    await page.goto(base + "/");
    await page.waitForSelector('input[aria-label="رقم الموبايل"]', { timeout: 30000 });
    await page.fill('input[aria-label="رقم الموبايل"]', "0912345678");
    await page.fill('input[aria-label="كلمة المرور"]', "good");
    await page.locator('[aria-label="تسجيل الدخول"]').click();
    await page.getByRole("tab", { name: "الرئيسية", exact: true }).waitFor({ timeout: 30000 });
    const later = page.getByRole("button", { name: "لاحقاً", exact: true });
    await later.first().waitFor({ timeout: 5000 }).then(() => later.first().click(), () => {});
  };
  const account = async (page, tap) => {
    await tap(page.getByRole("tab", { name: "حسابي", exact: true }));
    const row = page.getByRole("button", { name: "إشعارات الطلبات", exact: true });
    await row.first().waitFor({ timeout: 15000 });
    await row.first().scrollIntoViewIfNeeded();
    return row.first();
  };
  const fits = async (page, where) => {
    await page.waitForTimeout(500);
    const { width, scroll } = await page.evaluate(() => ({ width: innerWidth, scroll: document.scrollingElement.scrollWidth }));
    assert.ok(scroll <= width, `${where}: nothing wider than the screen (${scroll} > ${width})`);
    for (const id of ["push-allow", "push-later", "push-install-guide", "push-recheck", "push-finish", "push-stop"]) {
      const button = page.getByTestId(id);
      if (!(await button.count())) continue;
      const box = await button.boundingBox();
      const view = page.viewportSize();
      assert.ok(box && box.y >= 0 && box.y + box.height <= view.height + 1 && box.x >= 0 && box.x + box.width <= view.width + 1, `${where}: «${id}» is on the screen`);
    }
  };
  const h = { signIn, account, fits };
  try {
    if (device === "android") await android(base, open, h);
    else if (device === "iphone") await iphone(base, open, h);
    else if (device === "narrow") await sized(base, open, h, { viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true, userAgent: UA.android, reducedMotion: "reduce" }, "320");
    else if (device === "desktop") await sized(base, open, h, { viewport: { width: 1280, height: 800 }, userAgent: UA.desktop }, "1280");
    else throw Error("unknown DEVICE " + device);
    assert.deepEqual(problems, [], "no page errors");
    console.log(`web-push ${device}: all checks passed`);
  } catch (problem) {
    // The screen at the failure, for the report.
    for (const [i, c] of browser.contexts().entries()) for (const p of c.pages()) await p.screenshot({ path: path.join(out, `${device}-failure-${i}.png`) }).catch(() => {});
    throw problem;
  } finally {
    await browser.close();
  }
}

/** The worker's push handler, driven as the browser's push service would (Chromium's DevTools protocol). */
async function deliver(ctx, page, base, data) {
  const cdp = await ctx.newCDPSession(page);
  const registrations = [];
  cdp.on("ServiceWorker.workerRegistrationUpdated", (e) => registrations.push(...e.registrations));
  await cdp.send("ServiceWorker.enable");
  for (let i = 0; i < 20 && !registrations.some((r) => r.scopeURL === base + "/"); i++) await page.waitForTimeout(200);
  const registration = registrations.find((r) => r.scopeURL === base + "/");
  assert.ok(registration, "the worker is registered for the whole site");
  await cdp.send("ServiceWorker.deliverPushMessage", { origin: base, registrationId: registration.registrationId, data: JSON.stringify(data) });
  await cdp.detach();
}
const shown = (page) => page.evaluate(async () => (await (await navigator.serviceWorker.getRegistration("/")).getNotifications()).map((n) => ({ title: n.title, body: n.body, data: n.data })));
/** Until the worker has shown `count` notifications. */
async function showing(page, count) {
  for (let i = 0; i < 40; i++) { const now = await shown(page); if (now.length >= count) return now; await page.waitForTimeout(200); }
  assert.fail(`the worker shows ${count} notification(s): ${JSON.stringify(await shown(page))}`);
}

async function android(base, open, h) {
  const phone = { viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true, userAgent: UA.android };
  // 1. Off → the sheet explains → the browser asks from her tap → saved for her account → on. Then a pushed message, a
  //    tap that opens its order, a tap for another account that opens nothing, and the switch that stops it.
  {
    // Headless Chromium refuses notifications unless granted: the browser grants them (so the worker can show them), and
    // the page sees the question as a first visit would (not asked yet, then her «السماح» in the browser's prompt).
    const { ctx, page, calls, shot, tap, csp } = await open("enable", phone, { before: async (c) => {
      await c.grantPermissions(["notifications"], { origin: base });
      await c.addInitScript(() => {
        let answer = "default";
        Object.defineProperty(Notification, "permission", { get: () => answer, configurable: true });
        Notification.requestPermission = () => { window.__asked = (window.__asked || 0) + 1; window.__askedInTap = navigator.userActivation?.isActive ?? null; answer = "granted"; return Promise.resolve(answer); };
      });
    } });
    await h.signIn(page);
    await page.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 20000 });
    const row = await h.account(page, tap);
    await page.getByText("عند تغيّر حالة طلباتك، دون اسم الزبون أو رقمه").waitFor();
    assert.equal(await page.getByRole("switch", { name: "إشعارات الطلبات" }).count(), 1, "a switch, like the other preferences");
    await shot("01-row-off");
    await tap(row);
    await page.getByTestId("push-sheet-ready").waitFor();
    await page.getByText("تحديثات طلباتك", { exact: true }).waitFor();
    await h.fits(page, "ready");
    await shot("02-sheet-ready");
    await tap(page.getByTestId("push-allow"));
    await page.getByTestId("push-done").waitFor({ timeout: 15000 });
    assert.equal(await page.evaluate(() => window.__asked), 1, "the browser asks once");
    assert.equal(await page.evaluate(() => window.__askedInTap), true, "the question comes from her tap");
    assert.equal(calls.key, 1, "the server's key is read once");
    assert.equal(calls.saved.length, 1, "the subscription is saved once");
    assert.match(calls.saved[0].p_endpoint, /^https:\/\/fcm\.googleapis\.com\/fcm\/send\/e2e-1$/);
    assert.equal(calls.saved[0].p_p256dh.length, 87, "the browser's public key");
    assert.equal(calls.saved[0].p_auth.length, 22, "the browser's auth secret");
    assert.equal(await page.evaluate(async () => (await (await caches.open("naturecare-push")).match("/marketer/push-binding"))?.json()).then((v) => v?.binding), BINDING,
      "the worker can read this browser's binding");
    await page.waitForTimeout(1500); // past the bell's ring, the slash retracted
    await shot("03-sheet-done");
    await tap(page.getByTestId("push-finish"));
    await page.getByTestId("push-sheet-done").waitFor({ state: "hidden" });
    await page.getByText("مفعّلة على هذا المتصفح: رقم الطلب وحالته فقط").waitFor();
    assert.equal(await page.getByRole("switch", { name: "إشعارات الطلبات" }).evaluate((el) => el.getAttribute("aria-checked") ?? String(el.checked)), "true", "the switch is on");
    await shot("04-row-on");

    // A pushed message: the worker's real handler shows its Arabic text for this browser's binding, and another
    // account's message without its text.
    await deliver(ctx, page, base, { title: "تحديث طلبك رقم 101", body: "خرج الطلب للتوصيل", tag: "m" + ORDER, app_scope: "marketer", binding_id: BINDING, url: "/?order=" + ORDER + "&notification=1" });
    const first = await showing(page, 1);
    assert.deepEqual(first.map((n) => [n.title, n.body]), [["تحديث طلبك رقم 101", "خرج الطلب للتوصيل"]], "her message is shown with its text");
    await deliver(ctx, page, base, { title: "تحديث طلبك رقم 999", body: "سرّي", tag: "m-other", app_scope: "marketer", binding_id: "another-binding", url: "/?order=" + ORDER });
    const neutral = (await showing(page, 2)).find((n) => n.title !== "تحديث طلبك رقم 101");
    assert.equal(neutral.title, "NatureCare", "another account's message is shown without its text");
    assert.doesNotMatch(JSON.stringify(neutral), /999|سرّي/);

    // A tap (the worker posts it to the open app): another account's opens nothing; hers opens the order.
    const post = (data) => page.evaluate((message) => navigator.serviceWorker.dispatchEvent(new MessageEvent("message", { data: message })), { type: "naturecare:push-tap", data });
    await post({ app_scope: "marketer", binding_id: "another-binding", url: "/?order=" + ORDER + "&notification=1" });
    await page.waitForTimeout(1500);
    assert.equal(await page.getByRole("heading", { name: "طلب 101", exact: true }).count(), 0, "another account's tap opens nothing");
    await post({ app_scope: "marketer", binding_id: BINDING, url: "/?order=" + ORDER + "&notification=1" });
    await page.getByRole("heading", { name: "طلب 101", exact: true }).waitFor({ timeout: 10000 });
    await shot("05-tap-opens-order");

    // The switch stops it at once: the browser unsubscribes, the server forgets it, and the sheet does not open.
    await page.goBack();
    await page.getByRole("heading", { name: "طلب 101", exact: true }).waitFor({ state: "hidden" });
    await h.account(page, tap);
    await tap(page.getByRole("switch", { name: "إشعارات الطلبات" }));
    await page.getByText("عند تغيّر حالة طلباتك، دون اسم الزبون أو رقمه").waitFor({ timeout: 10000 });
    assert.equal(await page.evaluate(() => window.__push.unsubscribed), 1, "the browser unsubscribes");
    assert.deepEqual(calls.removed, [{ p_endpoint: "https://fcm.googleapis.com/fcm/send/e2e-1" }], "the server removes it");
    assert.equal(await page.locator('[data-testid^="push-sheet-"]').count(), 0, "turning it off does not open the sheet");
    assert.deepEqual(await shown(page), [], "shown notifications are closed");
    assert.equal(await page.evaluate(async () => !!(await (await caches.open("naturecare-push")).match("/marketer/push-binding"))), false, "the worker forgets the binding");
    await shot("06-row-off-again");
    await csp();
    await ctx.close();
  }
  // 2. The browser says no: the sheet shows the browser's own steps, and «أعيدي الفحص» once allowed in settings.
  {
    const { ctx, page, calls, shot, tap } = await open("refused", phone, { before: (c) => c.addInitScript(() => {
      let answer = "denied";
      Object.defineProperty(Notification, "permission", { get: () => answer, configurable: true });
      Notification.requestPermission = async () => answer;
      window.__allow = () => { answer = "granted"; };
    }) });
    await h.signIn(page);
    const row = await h.account(page, tap);
    await page.getByText("مرفوضة في إعدادات المتصفح: اضغطي لخطوات السماح").waitFor();
    await page.getByText("مرفوضة", { exact: true }).waitFor();
    await shot("07-row-denied");
    // The bell says so too, and leads to the same sheet.
    await tap(page.getByRole("tab", { name: "الرئيسية", exact: true }));
    await tap(page.getByRole("button", { name: /^الإشعارات/ }).first());
    await page.getByText("إذن الإشعارات مرفوض في المتصفح، فلا تصلك التنبيهات خارج التطبيق.").waitFor();
    await shot("08-bell-denied");
    await tap(page.getByText("خطوات السماح", { exact: true }));
    await page.getByTestId("push-sheet-denied").waitFor();
    await page.getByTestId("push-denied-steps").waitFor();
    await h.fits(page, "denied");
    await shot("09-sheet-denied");
    await page.evaluate(() => window.__allow());
    await tap(page.getByTestId("push-recheck"));
    await page.getByTestId("push-sheet-ready").waitFor();
    assert.equal(calls.saved.length, 0, "nothing is saved before her tap on «السماح بالإشعارات»");
    await ctx.close();
    void row;
  }
}

async function iphone(base, open, h) {
  const phone = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, userAgent: UA.iphone };
  // Once a worker controls the page, WebKit sends its requests through it and routing no longer sees them: the worker is
  // refused here (as in a private window, which the app handles), which these screens do not need.
  const noWorker = (c) => c.addInitScript(() => { if (navigator.serviceWorker) navigator.serviceWorker.register = () => Promise.reject(Error("no worker in this check")); });
  // 1. A Safari tab: notifications need the home-screen app, and the sheet leads to the install guide.
  {
    const { ctx, page, calls, shot, tap, csp } = await open("tab", phone, { before: noWorker });
    await h.signIn(page);
    const row = await h.account(page, tap);
    await page.getByText("على iPhone تصل بعد إضافة التطبيق إلى الشاشة الرئيسية").waitFor();
    await page.getByText("تحتاج الإضافة", { exact: true }).waitFor();
    assert.equal(await page.getByRole("switch", { name: "إشعارات الطلبات" }).count(), 0, "no switch that cannot work in a tab");
    await shot("01-row-install");
    await tap(row);
    await page.getByTestId("push-sheet-install").waitFor();
    await page.getByTestId("push-install-steps").waitFor();
    await h.fits(page, "install");
    await shot("02-sheet-install");
    await tap(page.getByTestId("push-install-guide"));
    await page.getByTestId("install-hero").waitFor({ timeout: 8000 });
    assert.equal(await page.locator('[data-testid^="push-sheet-"]').count(), 0, "one sheet at a time");
    await shot("03-install-guide");
    assert.equal(calls.key + calls.saved.length, 0, "a tab never subscribes");
    await csp();
    await ctx.close();
  }
  // 2. The home-screen app with notifications refused in Settings: iOS's own steps.
  {
    const { ctx, page, shot, tap } = await open("standalone denied", phone, { before: async (c) => { await noWorker(c); await c.addInitScript(() => {
      Object.defineProperty(navigator, "standalone", { value: true });
      const fake = function Notification() {};
      fake.permission = "denied";
      fake.requestPermission = async () => "denied";
      window.Notification = fake;
      if (typeof window.PushManager === "undefined") window.PushManager = function PushManager() {};
    }); } });
    await h.signIn(page);
    const row = await h.account(page, tap);
    await page.getByText("مرفوضة", { exact: true }).waitFor();
    await shot("04-standalone-row-denied");
    await tap(row);
    await page.getByTestId("push-sheet-denied").waitFor();
    await page.getByTestId("push-denied-steps").waitFor();
    await h.fits(page, "standalone denied");
    await shot("05-standalone-sheet-denied");
    await ctx.close();
  }
}

/** The sheet at the narrowest phone (reduced motion) and on a computer. */
async function sized(base, open, h, options, label) {
  const { ctx, page, shot, tap, csp } = await open(label, options);
  await h.signIn(page);
  const row = await h.account(page, tap);
  await shot("01-row");
  await tap(row);
  await page.getByTestId("push-sheet-ready").waitFor();
  await h.fits(page, label);
  await shot("02-sheet-ready");
  await csp();
  await ctx.close();
}
