// Web push of the marketer web (owner, 7 December 2026): the notifications row in «حسابي», the notifications sheet in every
// state, the browser's question from her tap, the subscription saved for her account and removed by the switch, a
// notification's tap opening its order (and never another account's), the worker showing a pushed message, and the
// iPhone tab sent to the home-screen app first, the home-screen app's whole path (the question still closable, then
// saved), a cold open from a notification (this browser's binding only), and both ways out of the account (a session
// the server revoked, and «تسجيل الخروج») after which a delivered message shows no text. Served like web.nature-care.net (the site's [[headers]] from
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
const jwt = (exp) => `${b64({ alg: "HS256" })}.${b64({ sub: "u1", exp, role: "authenticated" })}.sig`;
const user = { id: "u1", aud: "authenticated", role: "authenticated", email: "0912345678@sales.naturecare.local", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" };
const ORDER = "6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b";
const BINDING = "4b8e6c1a-2f3d-4e5a-9b6c-7d8e9f0a1b2c";
// A real P-256 public key (65 bytes, uncompressed): the app turns it into the subscription's applicationServerKey.
const VAPID = "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U";
const catalog = { categories: [{ id: "c1", name: "العناية بالبشرة" }], provinces: [{ id: "pr1", name: "دمشق" }], areas: [{ id: "a1", name: "المزة", province_id: "pr1" }],
  products: [{ id: "p1", name: "كريم مرطّب", category_id: "c1", description: "وصف", price: 45000, max_profit: 5000, max_order_qty: 20, media: [] }] };
const orders = [{ id: ORDER, order_no: 101, status: "delivering", customer_name: "ريم أحمد", customer_phone: "0933111222", customer_address: "المزة", created_at: new Date().toISOString(), delivery_fee: 5000, total: 55000, assignment_reason: null, items: [{ name: "كريم مرطّب", qty: 1, unit_price: 50000, profit: 5000 }], adjustments: [] }];

/** What the fake server was asked (per browser context). */
const TEAM = "7f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b";
const NOTICE = "8f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b";
function fixture(supervisor = false) {
  // `expiresIn`: a short session is refreshed often; `revoked`: the server refuses the refresh (an admin's password reset).
  const calls = { key: 0, saved: [], removed: [], resolved: [], details: [], expiresIn: 3600, revoked: false, refused: 0 };
  let expiresAt = 0, session = 0;
  const answer = async (u, body, method) => {
    const name = u.pathname.split("/").pop();
    if (u.pathname.endsWith("/auth/v1/token")) {
      const refresh = u.searchParams.get("grant_type") === "refresh_token";
      if (refresh && calls.revoked) {
        // Exercise a rejected refresh of an expired session. A background read can start the request
        // early. Auth keeps a still-valid token on proactive refusal and caches that refusal for 60 s.
        const remaining = expiresAt * 1000 - Date.now();
        if (remaining > 0) await new Promise(resolve => setTimeout(resolve, remaining + 1));
        calls.refused++;
        return [{ code: "refresh_token_not_found", error: "invalid_grant", error_description: "Invalid Refresh Token: Refresh Token Not Found" }, 400];
      }
      if (!refresh) session++;
      expiresAt = Math.floor(Date.now() / 1000) + calls.expiresIn;
      return { access_token: jwt(expiresAt), refresh_token: "r" + session, token_type: "bearer", expires_in: calls.expiresIn, expires_at: expiresAt, user };
    }
    if (u.pathname.endsWith("/auth/v1/settings")) return { external: { google: false }, disable_signup: true };
    if (u.pathname.endsWith("/auth/v1/user")) return { ...user, identities: [] };
    if (u.pathname.endsWith("/auth/v1/logout")) return [null, 204];
    if (u.pathname.endsWith("/functions/v1/app-diagnostics")) return [{ accepted: true }, 202];
    if (u.pathname.endsWith("/functions/v1/send-push") && method === "GET") { calls.key++; return { key: VAPID }; }
    if (name === "save_sales_web_push_subscription") {
      calls.saved.push(body);
      return { account_id: user.id, binding_id: BINDING, app_scope: supervisor ? "supervisor" : "marketer" };
    }
    if (name === "remove_sales_web_push_subscription") { calls.removed.push(body); return null; }
    if (supervisor && name === "staff_my_profile") return { name: "هدى", role: "supervisor", membership: null, must_change_password: false };
    if (supervisor && name === "supervisor_session") return { state: "active", teams: [
      { id: TEAM, name: "فريق الاختبار", join_code: "TEST", primary: true, active_members: 1, pending_members: 0 },
    ] };
    if (supervisor && name === "supervisor_storefront_catalog") return catalog;
    if (supervisor && name === "supervisor_web_follow_destination") {
      calls.resolved.push(body);
      return body.p_binding === BINDING && body.p_notice === NOTICE ? { team: TEAM, record: ORDER } : null;
    }
    if (supervisor && name === "supervisor_order_detail") {
      calls.details.push(body);
      return { order_no: 333, status: "delivered", created_at: new Date().toISOString(), items: [], items_total: 5000, total: 6000 };
    }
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
      personal_order_context: { enabled: false, held: 0, role: "marketer", offers: [] }, personal_order_access: { enabled: false, held: 0, role: "marketer", offers: [] },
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

/** The browser's push service, replaced in the page: a subscription with real-looking keys that outlives a reload (as a
 *  real one does), kept in this origin's storage with the counts the checks read. */
function fakePushService() {
  const b64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const kept = JSON.parse(localStorage.getItem("__push") || "null") || { subscribed: 0, unsubscribed: 0, endpoint: null, key: null };
  const save = () => localStorage.setItem("__push", JSON.stringify({ subscribed: window.__push.subscribed, unsubscribed: window.__push.unsubscribed,
    endpoint: window.__push.current?.endpoint ?? null, key: window.__push.current ? kept.key : null }));
  window.__push = { subscribed: kept.subscribed, unsubscribed: kept.unsubscribed, current: null, reads: 0 };
  // Leaving the account, the app reads what is on screen and closes it (webPush.ts disable): how many reads have ended.
  if (typeof ServiceWorkerRegistration !== "undefined") {
    const read = ServiceWorkerRegistration.prototype.getNotifications;
    ServiceWorkerRegistration.prototype.getNotifications = async function (...options) {
      const shown = await read.apply(this, options);
      window.__push.reads++;
      return shown;
    };
  }
  const make = (endpoint, key) => {
    const p256dh = b64url([4, ...Array.from({ length: 64 }, (_, i) => (i * 7 + 3) % 256)]);
    const auth = b64url(Array.from({ length: 16 }, (_, i) => (i * 13 + 1) % 256));
    const subscription = { endpoint, expirationTime: null, options: { userVisibleOnly: true, applicationServerKey: new Uint8Array(key).buffer },
      toJSON: () => ({ endpoint, expirationTime: null, keys: { p256dh, auth } }),
      unsubscribe: async () => { window.__push.unsubscribed++; window.__push.current = null; save(); return true; } };
    kept.key = key;
    window.__push.current = subscription;
    save();
    return subscription;
  };
  if (kept.endpoint && kept.key) make(kept.endpoint, kept.key);
  if (typeof PushManager !== "undefined") {
    PushManager.prototype.getSubscription = async function () { return window.__push.current; };
    PushManager.prototype.subscribe = async function (options) {
      return make("https://fcm.googleapis.com/fcm/send/e2e-" + (++window.__push.subscribed), [...new Uint8Array(options.applicationServerKey.buffer || options.applicationServerKey)]);
    };
  }
}

async function run() {
  const base = "http://localhost:" + server.address().port;
  // Chromium: the full browser in its new headless mode (the headless shell refuses notifications even when granted).
  const browser = await playwright[engine].launch({ ...(engine === "chromium" ? { channel: process.env.CHROMIUM_CHANNEL || "chromium" } : {}), proxy: { server: "http://127.0.0.1:9", bypass: "localhost,127.0.0.1" } });
  const problems = [];
  const open = async (name, options = {}, { before } = {}) => {
    const ctx = await browser.newContext({ deviceScaleFactor: 1, locale: "ar", ...options });
    const { calls, answer } = fixture(name === "supervisor");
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
      const result = await answer(new URL(r.request().url()), body, r.request().method());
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
  /** The sheet's bell shows no slash (on): the slash path is undrawn or transparent. */
  const slashHidden = async (page, where) => {
    let marks = [];
    for (let i = 0; i < 20; i++) {
      marks = await page.evaluate(() => [...document.querySelectorAll('[data-testid="push-sheet-bell"] path[d="M4.4 4.2 19.8 19.6"]')]
        .map((e) => ({ offset: parseFloat(e.getAttribute("stroke-dashoffset") ?? e.style.strokeDashoffset ?? "0"), opacity: parseFloat(e.getAttribute("opacity") ?? (e.style.opacity || "1")) })));
      if (marks.length && marks.every((m) => m.opacity === 0 || m.offset > 1)) return;
      await page.waitForTimeout(150);
    }
    assert.fail(`${where}: the bell's slash is gone once notifications are on: ${JSON.stringify(marks)}`);
  };
  const signOut = async (page, tap) => {
    await h.account(page, tap);
    const button = page.getByRole("button", { name: "تسجيل الخروج", exact: true }).first();
    await button.scrollIntoViewIfNeeded();
    await tap(button);
    const field = page.locator('input[aria-label="رقم الموبايل"]');
    // The confirmation, when the app asks for one.
    for (let i = 0; i < 20 && !(await field.count()); i++) {
      const confirm = page.getByRole("button", { name: "تسجيل الخروج", exact: true });
      if ((await confirm.count()) > 1) { await confirm.last().click().catch(() => {}); break; }
      await page.waitForTimeout(150);
    }
    await field.waitFor({ timeout: 20000 });
  };
  const h = { signIn, account, fits, slashHidden, signOut };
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
  // The shared production web build signs in a supervisor without a sales membership.
  {
    const { ctx, page, calls, tap, csp } = await open("supervisor", phone, {
      before: async c => c.grantPermissions(["notifications"], { origin: base }),
    });
    await h.signIn(page);
    await page.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 20000 });
    await tap(await h.account(page, tap));
    await tap(page.getByTestId("push-allow"));
    await page.getByTestId("push-done").waitFor({ timeout: 15000 });
    await tap(page.getByTestId("push-finish"));
    assert.equal(calls.saved.length, 1);
    const msg = { app_scope: "supervisor", binding_id: BINDING, url: "/?notification=1&team_notice=" + NOTICE };
    await deliver(ctx, page, base, { ...msg, title: "مشرفة NatureCare", body: "لديكِ إشعار جديد" });
    const [received] = await showing(page, 1);
    assert.deepEqual(received.data, msg);
    const post = data => page.evaluate(payload => navigator.serviceWorker.dispatchEvent(
      new MessageEvent("message", { data: { type: "naturecare:push-tap", data: payload } })), data);
    await post({ ...msg, app_scope: "marketer" });
    await post({ ...msg, binding_id: ORDER });
    await page.waitForTimeout(500);
    assert.deepEqual(calls.resolved, []);
    await post(received.data);
    await page.getByTestId("team-order-detail").waitFor({ timeout: 15000 });
    assert.deepEqual(calls.resolved, [{ p_notice: NOTICE, p_binding: BINDING }]);
    assert.deepEqual(calls.details, [{ p_team: TEAM, p_order: ORDER }]);
    await page.goto(base + msg.url + "&binding_id=" + BINDING + "&app_scope=supervisor");
    await page.getByTestId("team-order-detail").waitFor({ timeout: 20000 });
    assert.equal(calls.resolved.length, 2);
    assert.doesNotMatch(page.url(), /team_notice|binding_id|app_scope/);
    await csp();
    await ctx.close();
  }
  // 1. Off → the sheet explains → the browser asks from her tap → saved for her account → on. Then a pushed message, a
  //    tap that opens its order, a tap for another account that opens nothing, and the switch that stops it.
  {
    // Headless Chromium refuses notifications unless granted: the browser grants them (so the worker can show them), and
    // the page sees the question as a first visit would (not asked yet, then her «السماح» in the browser's prompt).
    const { ctx, page, calls, shot, tap, csp } = await open("enable", phone, { before: async (c) => {
      await c.grantPermissions(["notifications"], { origin: base });
      await c.addInitScript(() => {
        let answer = localStorage.getItem("__permission") || "default"; // the answer outlives a reload, as the browser's does
        Object.defineProperty(Notification, "permission", { get: () => answer, configurable: true });
        Notification.requestPermission = () => { window.__asked = (window.__asked || 0) + 1; window.__askedInTap = navigator.userActivation?.isActive ?? null; answer = "granted"; localStorage.setItem("__permission", answer); return Promise.resolve(answer); };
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
    // The browser answered at once (inside the bell's first beat): the answer wins, the slash retracts.
    await h.slashHidden(page, "done at once");
    await page.waitForTimeout(1500);
    await h.slashHidden(page, "done, after the ring");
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
    await page.goBack();
    await page.getByRole("heading", { name: "طلب 101", exact: true }).waitFor({ state: "hidden" });

    // A cold open from a notification (the app was closed: the worker opens /?order=…&binding_id=…): this browser's
    // binding opens the order and the address keeps no binding; another binding opens nothing.
    await page.goto(base + "/?order=" + ORDER + "&notification=1&binding_id=" + BINDING + "&app_scope=marketer");
    await page.getByRole("heading", { name: "طلب 101", exact: true }).waitFor({ timeout: 20000 });
    assert.doesNotMatch(page.url(), /binding_id|app_scope/, "the address keeps no binding");
    await shot("05b-cold-link-opens-order");
    await page.goto(base + "/?order=" + ORDER + "&notification=1&binding_id=0000&app_scope=marketer");
    await page.getByRole("tab", { name: "الرئيسية", exact: true }).waitFor({ timeout: 20000 });
    await page.waitForTimeout(3000);
    assert.equal(await page.getByRole("heading", { name: "طلب 101", exact: true }).count(), 0, "another binding's link opens nothing");
    assert.doesNotMatch(page.url(), /binding_id|order=/, "and leaves nothing in the address");

    // The switch stops it at once: the browser unsubscribes, the server forgets it, and the sheet does not open.
    await h.account(page, tap);
    await tap(page.getByRole("switch", { name: "إشعارات الطلبات" }));
    await page.getByText("عند تغيّر حالة طلباتك، دون اسم الزبون أو رقمه").waitFor({ timeout: 10000 });
    assert.equal(await page.evaluate(() => window.__push.unsubscribed), 1, "the browser unsubscribes");
    assert.deepEqual(calls.removed, [{ p_endpoint: "https://fcm.googleapis.com/fcm/send/e2e-1", p_binding: BINDING }], "the server removes it");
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
  // 3. Ways out of the account. A session the server revoked (the refresh is refused): the worker forgets the binding and
  //    the browser unsubscribes, so a message still queued for her shows no text. Then «تسجيل الخروج»: the same, and the
  //    server removes the subscription.
  {
    const { ctx, page, calls, shot, tap } = await open("leave", phone, { before: async (c) => {
      await c.grantPermissions(["notifications"], { origin: base });
    } });
    calls.expiresIn = 4; // a session that runs out within seconds (refreshed on every look while the server allows it)
    const enable = async () => {
      const row = await h.account(page, tap);
      await tap(row);
      await page.getByTestId("push-allow").waitFor();
      await tap(page.getByTestId("push-allow"));
      await page.getByTestId("push-done").waitFor({ timeout: 15000 });
      await tap(page.getByTestId("push-finish"));
      await page.getByText("مفعّلة على هذا المتصفح: رقم الطلب وحالته فقط").waitFor();
    };
    // The app closes what is on screen `times` times as she leaves, the last one after the sign-in page is already there:
    // the message comes once that is over, or it would be closed with the rest before anyone reads it.
    const reads = () => page.evaluate(() => window.__push.reads);
    const left = async (label, before, times) => {
      await page.waitForFunction((n) => window.__push.reads >= n, before + times, { timeout: 15000 });
      assert.equal(await page.evaluate(async () => !!(await (await caches.open("naturecare-push")).match("/marketer/push-binding"))), false, `${label}: the worker forgets the binding`);
      assert.equal(await page.evaluate(() => window.__push.current), null, `${label}: the browser unsubscribes`);
      await deliver(ctx, page, base, { title: "تحديث طلبك رقم 101", body: "خرج الطلب للتوصيل " + label, tag: "m-" + label, app_scope: "marketer", binding_id: BINDING, url: "/?order=" + ORDER });
      const [message] = await showing(page, 1);
      assert.equal(message.title, "NatureCare", `${label}: a message after leaving is shown without its text`);
      assert.doesNotMatch(JSON.stringify(message), /101|خرج الطلب/);
      await page.evaluate(async () => (await (await navigator.serviceWorker.getRegistration("/")).getNotifications()).forEach((n) => n.close()));
    };
    await h.signIn(page);
    await page.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 20000 });
    await enable();
    const beforeRevoked = await reads();
    calls.revoked = true;
    // Her access token runs out, then she comes back to the app: the refresh is refused and the session ends.
    await page.waitForTimeout(calls.expiresIn * 1000 + 500);
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await page.locator('input[aria-label="رقم الموبايل"]').waitFor({ timeout: 40000 });
    assert.ok(calls.refused > 0, "the server rejected the expired session's refresh");
    await left("revoked", beforeRevoked, 1); // the session that ended (App.tsx onAuthStateChange)
    await shot("10-revoked-signed-out");
    calls.revoked = false;
    calls.removed.length = 0;
    await h.signIn(page);
    await h.account(page, tap);
    await page.getByText("عند تغيّر حالة طلباتك، دون اسم الزبون أو رقمه").waitFor({ timeout: 10000 });
    await enable();
    const beforeSignOut = await reads();
    await h.signOut(page, tap);
    assert.deepEqual(calls.removed.map((r) => r.p_endpoint), ["https://fcm.googleapis.com/fcm/send/e2e-2"], "«تسجيل الخروج» removes it on the server");
    await left("sign-out", beforeSignOut, 2); // «تسجيل الخروج» itself, then the session that ended
    await ctx.close();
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
  // 2. The home-screen app, not asked yet: the sheet says iPhone will ask; while the question is open the sheet can still
  //    be closed; then «سماح», a web.push.apple.com subscription saved for her account, done (no slash), and the row and
  //    the sheet speak of this iPhone, not a browser. The worker is a stand-in registration (see noWorker).
  {
    const { ctx, page, calls, shot, tap, csp } = await open("standalone enable", phone, { before: (c) => c.addInitScript(() => {
      Object.defineProperty(navigator, "standalone", { value: true });
      let answer = "default";
      let latest = null;
      const fake = function Notification() {};
      Object.defineProperty(fake, "permission", { get: () => answer });
      // iOS answers when she taps «سماح»: each question waits for window.__answer (only the latest one is answered).
      fake.requestPermission = () => { window.__asked = (window.__asked || 0) + 1; return new Promise((ok) => { latest = ok; }); };
      window.__answer = (value) => { answer = value; latest?.(value); };
      window.Notification = fake;
      if (typeof window.PushManager === "undefined") window.PushManager = function PushManager() {};
      const b64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
      window.__push = { subscribed: 0, unsubscribed: 0, current: null };
      const pushManager = {
        getSubscription: async () => window.__push.current,
        subscribe: async (options) => {
          const endpoint = "https://web.push.apple.com/e2e-" + (++window.__push.subscribed);
          const p256dh = b64url([4, ...Array.from({ length: 64 }, (_, i) => (i * 7 + 3) % 256)]);
          const auth = b64url(Array.from({ length: 16 }, (_, i) => (i * 13 + 1) % 256));
          const subscription = { endpoint, options: { applicationServerKey: options.applicationServerKey.buffer || options.applicationServerKey },
            toJSON: () => ({ endpoint, keys: { p256dh, auth } }), unsubscribe: async () => { window.__push.unsubscribed++; window.__push.current = null; return true; } };
          window.__push.current = subscription;
          return subscription;
        },
      };
      const registration = { active: {}, installing: null, waiting: null, scope: location.origin + "/", pushManager, getNotifications: async () => [],
        addEventListener() {}, removeEventListener() {}, update: async () => undefined };
      if (navigator.serviceWorker) {
        navigator.serviceWorker.register = async () => registration;
        navigator.serviceWorker.getRegistration = async () => registration;
        Object.defineProperty(navigator.serviceWorker, "ready", { get: () => Promise.resolve(registration) });
      }
    }) });
    await h.signIn(page);
    const row = await h.account(page, tap);
    await page.getByText("عند تغيّر حالة طلباتك، دون اسم الزبون أو رقمه").waitFor();
    await tap(row);
    await page.getByTestId("push-sheet-ready").waitFor();
    assert.match(await page.getByTestId("push-ready-note").innerText(), /سيسألكِ iPhone مرة واحدة/, "iOS asks, not a browser");
    await h.fits(page, "standalone ready");
    await shot("04-standalone-ready");
    // The question is open: «لاحقًا» and × still close the sheet.
    await tap(page.getByTestId("push-allow"));
    await page.getByTestId("push-sheet-waiting").waitFor();
    assert.equal(await page.evaluate(() => window.__asked), 1);
    assert.equal(await page.getByRole("button", { name: "إغلاق", exact: true }).isEnabled(), true, "× works while iPhone asks");
    await shot("05-standalone-asking");
    await tap(page.getByTestId("push-later"));
    await page.getByTestId("push-sheet-waiting").waitFor({ state: "hidden" });
    assert.equal(calls.saved.length, 0, "nothing saved without her «سماح»");
    // Again, and «سماح».
    await tap(row);
    await page.getByTestId("push-allow").waitFor();
    await tap(page.getByTestId("push-allow"));
    await page.getByTestId("push-sheet-waiting").waitFor();
    await page.evaluate(() => window.__answer("granted"));
    await page.getByTestId("push-done").waitFor({ timeout: 15000 });
    assert.match(await page.getByTestId("push-done").innerText(), /على هذا iPhone/);
    assert.equal(calls.saved.length, 1, "saved once");
    assert.match(calls.saved[0].p_endpoint, /^https:\/\/web\.push\.apple\.com\/e2e-1$/);
    await h.slashHidden(page, "standalone done");
    await page.waitForTimeout(1200);
    await shot("06-standalone-done");
    await tap(page.getByTestId("push-finish"));
    await page.getByText("مفعّلة على هذا iPhone: رقم الطلب وحالته فقط").waitFor();
    await shot("07-standalone-row-on");
    await tap(row);
    await page.getByTestId("push-sheet-on").waitFor();
    assert.match(await page.getByTestId("push-on-reason").innerText(), /إلى NatureCare على هذا iPhone/);
    assert.doesNotMatch(await page.getByTestId("push-sheet-on").innerText(), /المتصفح/, "no browser in the home-screen app");
    await shot("08-standalone-sheet-on");
    await csp();
    await ctx.close();
  }
  // 3. The home-screen app with notifications refused in Settings: iOS's own steps.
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
    await page.getByText("مرفوضة في إعدادات iPhone: اضغطي لخطوات السماح").waitFor();
    await shot("09-standalone-row-denied");
    await tap(row);
    await page.getByTestId("push-sheet-denied").waitFor();
    await page.getByTestId("push-denied-steps").waitFor();
    await h.fits(page, "standalone denied");
    await shot("10-standalone-sheet-denied");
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
