// Orders, customers and notices after the Apple pass (P4 of the native/Apple plan, 8 December 2026), in the production
// marketer web: served like web.nature-care.net (every path the page, /marketer/* as files, the site's CSP from
// netlify.toml), against a fake NatureCare server. Nothing reaches the real backend: the browser's proxy refuses every
// host but this machine and page.route answers the NatureCare server.
//
//   node tests/e2e/apple-orders.cjs <dist/marketer> <screenshots dir> <the site's netlify.toml>
//   DEVICE=iphone (WebKit 390 × 844) | iphone-se (WebKit 375 × 667) | android (Chromium 412 × 915, default) |
//          android-small (360 × 800) | narrow (320 × 568) | desktop (1280 × 800)
//   REDUCED_MOTION=1 (the system setting), TEXT_SIZE=larger (the app's «أكبر»), THEME=night (the app's «ليلي»),
//   SCALE=2 (screenshots at 2×), CPU_THROTTLE=4 (Chromium's CPU slow-down during the scroll measure),
//   SCROLL_ONLY=1 (only the scroll measure, for comparing two builds), LATENCY=1200 (every server answer that many ms late:
//   a slow network)
//
// Checks, in one visit:
// - A refresh that fails over an empty list says so twice with a way out: the danger banner with «إعادة المحاولة» and an
//   empty state «تعذّر تحميل الطلبات» (never «لا توجد طلبات بعد»); on a computer the refresh button ends on a warning,
//   never the success check. The retry brings the orders.
// - Scrolling the orders and the customers: long tasks and slow frames counted (Chromium), reported for comparison.
// - The filters sheet: a start after the end is said under the dates before she presses anything, and the button waits
//   with the reason; «تطبيق» then closes the sheet with its own exit (sampled frame by frame: it slides and fades).
// - The order record: a long shipping stage wraps under the title instead of overflowing; the number, the contact and the
//   address can be selected; «الإبقاء على الطلب» closes the cancel sheet with its exit.
// - The customers: call and WhatsApp are never inside the row's button (screen readers reach them); a narrow window or a
//   large text puts them on their own line; a press dims the card.
// - The notices: the loading rows are the kit's placeholders; with a type chosen, unread notices and the largest text,
//   «قراءة الجميع» stays inside the window.
// - The preferences: a choice that is not the first opens with its pill already under it (no slide from the first).
// PLAYWRIGHT_PATH: a Playwright install whose browsers are present (default: require("playwright")).
/* global Buffer */
const playwright = require(process.env.PLAYWRIGHT_PATH || "playwright");
const http = require("http");
const fs = require("fs");
const path = require("path");
const assert = require("node:assert/strict");

const root = path.resolve(process.argv[2] || "../../dist/marketer");
const out = path.resolve(process.argv[3] || "shots/apple-orders");
fs.mkdirSync(out, { recursive: true });
if (!process.argv[4]) throw Error("usage: node tests/e2e/apple-orders.cjs <dist/marketer> <screenshots dir> <the site's netlify.toml>");
const csp = fs.readFileSync(path.resolve(process.argv[4]), "utf8").match(/Content-Security-Policy = "([^"]+)"/)[1];
const device = process.env.DEVICE || "android";
const reduced = process.env.REDUCED_MOTION === "1";
const larger = process.env.TEXT_SIZE === "larger";
const night = process.env.THEME === "night";
const scrollOnly = process.env.SCROLL_ONLY === "1";
const latency = Number(process.env.LATENCY || 0);

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const exp = Math.floor(Date.now() / 1000) + 3600;
const jwt = `${b64({ alg: "HS256" })}.${b64({ sub: "u1", exp, role: "authenticated" })}.sig`;
const user = { id: "u1", aud: "authenticated", role: "authenticated", email: "0912345678@sales.naturecare.local", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" };
const SHIPPED = "0b5c3a2e-7d41-4c1f-9a3b-5e6f7a8b9c01";
const day = (n) => new Date(Date.now() - n * 86400000).toISOString();
const line = (name, qty, unit_price, profit) => ({ product_id: "p1", name, qty, unit_price, profit });
const base = { customer_address: "دمشق، المزة، شارع الجلاء، بناء 12، الطابق الثالث", customer_note: null, delivery_fee: 5000, assignment_reason: null,
  province: "دمشق", area: "المزة", area_id: "a1", adjustments: [] };
const first = ["ريم", "سلمى", "هبة", "لينا", "دانة", "منى", "رهف", "نور", "جود", "تالا"], last = ["الحلبي", "الخطيب", "يوسف", "حداد", "عيسى", "القبّاني", "الشامي", "سليمان"];
// Sixty orders: an open one followed by a shipping company (its stage is the longest badge), and delivered ones for 40
// customers, so the customers list scrolls.
const orders = [{ ...base, id: SHIPPED, order_no: 1001, status: "new", customer_name: "عبير محمود القبّاني", customer_phone: "0933111222", created_at: day(0),
  total: 55000, items_total: 50000, items: [line("كريم مرطّب", 1, 50000, 5000)], customer_note: "الاتصال قبل الوصول بنصف ساعة" }];
for (let i = 0; i < 59; i++) {
  const phone = "0944" + String(100000 + (i % 40) * 37).padStart(6, "0");
  orders.push({ ...base, id: "o" + i, order_no: 900 - i, status: i % 3 ? "delivered" : "assigned", customer_name: `${first[i % 10]} ${last[i % 8]}`,
    customer_phone: phone, created_at: day(1 + i), delivered_at: day(1 + i), status_at: day(1 + i), total: 35000 + (i % 5) * 5000, items_total: 30000 + (i % 5) * 5000,
    items: [line(i % 2 ? "شامبو بالأعشاب" : "كريم مرطّب", 1 + (i % 3), 30000, 3000)] });
}
const shippingRows = [{ order_id: SHIPPED, stage: "awaiting_confirmation", company: "شركة الشحن السريع", waybill_no: "SY-55120", has_notice: false, update_pending: false }];
const at = (h) => new Date(Date.now() - h * 3600000).toISOString();
const notices = [];
for (let i = 0; i < 18; i++) notices.push({ id: "n" + i, kind: i % 3 === 0 ? "system" : "order", order_id: i % 3 ? "o" + i : undefined,
  title: i % 3 ? "طلب " + (900 - i) : "تحديث النظام", body: i % 3 ? "تم التسليم" : "تحسينات على التطبيق.", created_at: at(i + 1), read_at: i < 6 ? null : at(0) });
// The history answers empty, then fails, then lets the orders through; the inbox waits until the journey lets it answer.
const state = { history: "empty", inboxHold: !scrollOnly, cancels: 0 };
const calls = {};

async function answer(u, body) {
  const name = u.pathname.split("/").pop();
  calls[name] = (calls[name] || 0) + 1;
  if (u.pathname.endsWith("/auth/v1/token")) return body.password === "good" ? { access_token: jwt, refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: exp, user } : [{ error_description: "Invalid login credentials", error: "invalid_grant" }, 400];
  if (u.pathname.endsWith("/auth/v1/settings")) return { external: { google: false }, disable_signup: true };
  if (u.pathname.endsWith("/auth/v1/user")) return { ...user, identities: [] };
  if (u.pathname.endsWith("/auth/v1/logout")) return [null, 204];
  if (u.pathname.endsWith("/functions/v1/app-diagnostics")) return [{ accepted: true }, 202];
  if (name === "marketer_order_history" || name === "commerce_my_orders") {
    if (state.history === "fail") return [{ message: "upstream unavailable" }, 503];
    return state.history === "empty" ? [] : orders;
  }
  if (name === "marketer_activity") {
    while (state.inboxHold) await new Promise((resolve) => setTimeout(resolve, 100));
    return { notices, unread: notices.filter((n) => !n.read_at).length, followups: [] };
  }
  if (name === "marketer_cancel_order" || name === "commerce_cancel_order") { state.cancels++; return [{ message: "unexpected cancel" }, 400]; }
  const rpc = {
    staff_password_changed: { must_change_password: false },
    staff_my_profile: { name: "ليلى حسن", role: "marketer", team: "فريق دمشق", membership: "approved", province: "دمشق", must_change_password: false },
    marketer_home_card_feed: [], app_brand_logo: null, marketer_live_orders: { as_of: new Date().toISOString(), orders: [] },
    marketer_home_preferences: { cards: [], goal: null }, marketer_order_edit_requests: [],
    marketer_read_notice: null, marketer_notice_history: [],
    marketer_profit_preferences: {}, marketer_save_profit_preference: null, marketer_account: { id: "u1", name: "ليلى حسن", phone: "0912345678", avatar_path: null },
    commerce_catalog: { categories: [{ id: "c1", name: "العناية بالبشرة" }], provinces: [{ id: "pr1", name: "دمشق" }], areas: [{ id: "a1", name: "المزة", province_id: "pr1", delivery_fee: 5000 }],
      products: [{ id: "p1", name: "كريم مرطّب", category_id: "c1", description: "كريم يومي", price: 45000, max_profit: 5000, max_order_qty: 6, media: [] }] },
    commerce_my_order_events: [], marketer_order_followup: null, marketer_order_revisions: null,
    marketer_shipping_orders: shippingRows,
    commerce_checkout_options: { door_enabled: false, door_fee: 0, shamcash_enabled: false, methods: ["cash"] },
    goals_home: { enabled: false }, team_challenges: { enabled: false },
    marketer_google_signup_status: { available: false, eligible: false },
    earnings_my_statement: { balance: 120000, held: 0, settings: { enabled: true, min: 100, note: "", fee: null }, entries: [], withdrawals: [] },
  };
  if (name in rpc) return rpc[name];
  return [{ message: "not in this fixture: " + u.pathname }, 404];
}

const IPHONE_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1";
const ANDROID_UA = "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0 Mobile Safari/537.36";
const devices = {
  iphone: { engine: "webkit", viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, userAgent: IPHONE_UA },
  "iphone-se": { engine: "webkit", viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true, userAgent: IPHONE_UA },
  android: { engine: "chromium", viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true, userAgent: ANDROID_UA },
  "android-small": { engine: "chromium", viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true, userAgent: ANDROID_UA },
  narrow: { engine: "chromium", viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true, userAgent: ANDROID_UA },
  desktop: { engine: "chromium", viewport: { width: 1280, height: 800 } },
};
const size = devices[device];
if (!size) throw Error("unknown DEVICE " + device);
const desktop = device === "desktop";

// Scrolls the list that holds `selector` through its whole height and back, one step a frame, and counts what the page
// could not keep up with: long tasks (Chromium) and frames that took more than 50 ms.
async function scrollMeasure(page, selector) {
  return page.evaluate(async (cardSelector) => {
    const card = document.querySelector(cardSelector);
    let scroller = card;
    while (scroller && !(scroller.scrollHeight > scroller.clientHeight + 40 && /(auto|scroll)/.test(getComputedStyle(scroller).overflowY))) scroller = scroller.parentElement;
    if (!scroller) return { error: "no scroller" };
    const long = [];
    let observer = null;
    try { observer = new PerformanceObserver((list) => long.push(...list.getEntries().map((e) => e.duration))); observer.observe({ type: "longtask" }); } catch { /* WebKit: no long tasks */ }
    const end = scroller.scrollHeight - scroller.clientHeight;
    const frames = [];
    let last = performance.now();
    await new Promise((done) => {
      let y = 0, down = true;
      const step = (now) => {
        frames.push(now - last); last = now;
        y = down ? Math.min(end, y + 28) : Math.max(0, y - 28);
        scroller.scrollTop = y;
        if (down && y >= end) down = false;
        else if (!down && y <= 0) return done();
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
    await new Promise((done) => setTimeout(done, 300));
    observer?.disconnect();
    const slow = frames.slice(1).filter((ms) => ms > 50);
    return { distance: end, frames: frames.length, slowFrames: slow.length, worstFrame: Math.round(Math.max(0, ...frames.slice(1))),
      longTasks: long.length, longTaskMs: Math.round(long.reduce((a, b) => a + b, 0)) };
  }, selector);
}

// A pull on the list, as a finger does it on a phone browser: the kit's pull-to-refresh reads the page's touch events.
async function pullToRefresh(page, x, y) {
  await page.evaluate(async ({ x, y }) => {
    const target = document.elementFromPoint(x, y);
    const fire = (type, clientY) => {
      const event = new Event(type, { bubbles: true, cancelable: true });
      Object.defineProperty(event, "touches", { value: clientY == null ? [] : [{ clientX: x, clientY }] });
      target.dispatchEvent(event);
    };
    fire("touchstart", y);
    for (let i = 1; i <= 16; i++) { fire("touchmove", y + i * 14); await new Promise((done) => requestAnimationFrame(done)); }
    fire("touchend", null);
  }, { x, y });
}

const server = http.createServer((q, r) => {
  const url = decodeURIComponent(q.url.split("?")[0]);
  const file = url.startsWith("/marketer/") ? path.join(root, url.slice("/marketer/".length)) : path.join(root, "index.html");
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { r.writeHead(404); return r.end(); }
  const type = { ".js": "text/javascript", ".html": "text/html; charset=utf-8", ".png": "image/png", ".ttf": "font/ttf", ".json": "application/json", ".webmanifest": "application/manifest+json" }[path.extname(file)] || "application/octet-stream";
  r.writeHead(200, { "content-type": type, "content-security-policy": csp });
  fs.createReadStream(file).pipe(r);
}).listen(Number(process.env.PORT || 0), async () => {
  const site = "http://localhost:" + server.address().port;
  const browser = await playwright[size.engine].launch({ proxy: { server: "http://127.0.0.1:9", bypass: "localhost,127.0.0.1" } });
  const { engine: _engine, ...options } = size;
  const ctx = await browser.newContext({ ...options, deviceScaleFactor: Number(process.env.SCALE || 1), locale: "ar", serviceWorkers: "block",
    reducedMotion: reduced ? "reduce" : "no-preference" });
  await ctx.addInitScript(() => { try { localStorage.setItem("naturecare-install-invite", JSON.stringify({ installed: true })); } catch { /* storage refused */ } });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => { if (!(size.engine === "webkit" && /due to access control checks/.test(e.message))) errors.push(e.message); });
  await page.route("https://kppfaheorfkpifihjcpw.supabase.co/**", async (r) => {
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
    if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers });
    let body = {};
    try { body = JSON.parse(r.request().postData() || "{}"); } catch { /* not JSON */ }
    if (latency) await new Promise((resolve) => setTimeout(resolve, latency));
    const result = await answer(new URL(r.request().url()), body);
    const [data, status] = Array.isArray(result) && result.length === 2 && typeof result[1] === "number" ? result : [result, 200];
    return r.fulfill({ status, contentType: "application/json", body: status === 204 ? "" : JSON.stringify(data), headers }).catch(() => {});
  });
  const tag = `${device}${night ? "-night" : ""}${larger ? "-larger" : ""}${reduced ? "-reduced" : ""}${latency ? "-slow" : ""}`;
  const shot = async (name, wait = 350) => { await page.waitForTimeout(wait); await page.screenshot({ path: path.join(out, `${tag}-${name}.png`) }); console.log("capture:", name); };
  const tap = async (locator) => { await locator.scrollIntoViewIfNeeded().catch(() => {}); return desktop ? locator.click() : locator.tap(); };
  const button = (name, exact = true) => page.getByRole("button", { name, exact }).filter({ visible: true });
  const textOnPage = (text) => page.getByText(text, { exact: true }).filter({ visible: true });
  const width = size.viewport.width;
  const report = { device, engine: size.engine, larger, reduced, night, latency };
  // Chromium runs the scroll measure on a CPU slowed CPU_THROTTLE times (4 by default: a mid-range Android phone), so the
  // work each scroll event does shows up as long tasks; WebKit has no such control and measures as it is.
  const cpu = Number(process.env.CPU_THROTTLE || 4);
  const throttled = async (measure) => {
    if (size.engine !== "chromium" || cpu <= 1) return measure();
    const cdp = await ctx.newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: cpu });
    try { return { ...await measure(), cpu }; } finally { await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 }); await cdp.detach(); }
  };
  // Follows a sheet's title from now until it is gone (at most 3 s, while the tap itself waits for the button): an exit
  // that animates gives frames between where it rested and gone.
  const sampleExit = (title) => page.evaluate((title) => new Promise((done) => {
    const frames = [];
    const started = performance.now();
    const look = () => {
      const el = [...document.querySelectorAll('[data-testid="sheet-title"]')].find((node) => node.textContent.includes(title));
      let opacity = 1;
      for (let node = el; node; node = node.parentElement) opacity *= Number(getComputedStyle(node).opacity);
      const t = Math.round(performance.now() - started);
      frames.push(el ? { t, top: Math.round(el.getBoundingClientRect().top), opacity: Math.round(opacity * 100) / 100 } : { t, gone: true });
      if (!el || t > 3000) done(frames); else requestAnimationFrame(look);
    };
    look();
  }), title);
  const assertExit = (frames, what) => {
    const shown = frames.filter((f) => !f.gone);
    assert.ok(frames.at(-1).gone, `${what}: the sheet is gone after its exit`);
    if (reduced) return;
    // The last frame where the sheet rested (fully shown, at its highest): every frame after it is the exit itself, not
    // an entrance still finishing when the sampling began.
    const top = Math.min(...shown.map((f) => f.top));
    let restAt = -1;
    shown.forEach((f, i) => { if (f.opacity >= 0.99 && f.top <= top + 1) restAt = i; });
    const between = restAt >= 0 ? shown.slice(restAt + 1) : [];
    report.exits = { ...report.exits, [what]: between.length ? frames.at(-1).t - shown[restAt].t : 0 };
    // A sheet removed at once goes from rest to gone with nothing between. One drawn frame part-way (lower, fainter) is
    // the proof: a busy WebKit at 2x can draw a single frame of the 180ms exit, an idle one draws five to ten.
    assert.ok(between.length >= 1, `${what}: the sheet slides and fades out instead of vanishing (${JSON.stringify(frames.slice(0, 12))})`);
  };

  try {
    await page.goto(site + "/");
    await page.waitForSelector('input[aria-label="رقم الموبايل"]');
    await page.fill('input[aria-label="رقم الموبايل"]', "0912345678");
    await page.fill('input[aria-label="كلمة المرور"]', "good");
    await tap(page.locator('[aria-label="تسجيل الدخول"]').last());

    // 0. The notices while they load: the kit's placeholder rows, with the light that sweeps (still under reduced motion).
    if (!scrollOnly) {
      const bell = page.getByRole("button", { name: /^الإشعارات/ }).filter({ visible: true }).first();
      await bell.waitFor({ timeout: 20000 });
      await tap(bell);
      await page.getByRole("heading", { name: "الإشعارات", exact: true }).waitFor();
      await page.waitForTimeout(reduced ? 200 : 700);
      const placeholders = await page.evaluate(() => [...document.querySelectorAll('[data-testid="notice-surface"] div')].filter((el) => {
        const box = el.getBoundingClientRect();
        return box.width === 34 && box.height === 34;
      }).length);
      assert.ok(placeholders >= 3, `the inbox waits as placeholder rows (${placeholders})`);
      await shot("00-notices-loading", 50);
      state.inboxHold = false;
      await page.getByTestId("notice-count").filter({ visible: true }).first().waitFor();
      await page.getByRole("button", { name: "إغلاق مركز الإشعارات", exact: true }).click();
      await page.getByRole("heading", { name: "الإشعارات", exact: true }).waitFor({ state: "hidden" });
    }

    // Her text size (the largest) and theme (night), as a marketer sets them.
    if (larger || night) {
      await tap(page.getByRole("tab", { name: "حسابي", exact: true }));
      await tap(button("مظهر التطبيق").first());
      if (night) await tap(page.getByRole("radio", { name: "ليلي", exact: true }));
      if (larger) await tap(page.getByRole("radio", { name: "أكبر", exact: true }));
      await tap(button("مراجعة التغييرات").last());
      await tap(button("اعتماد المظهر").last());
      await page.getByRole("heading", { name: "مظهر التطبيق", exact: true }).waitFor({ state: "hidden" });
      // Its «اعتُمدت التغييرات» notice leaves on its own before the orders are looked at.
      await textOnPage("اعتُمدت التغييرات").waitFor({ state: "hidden", timeout: 15000 });
    }

    // 1. A failed refresh over an empty list: the banner and the empty state both say it, both offer the retry.
    await tap(page.getByRole("tab", { name: "طلباتي", exact: true }));
    if (!scrollOnly) {
      await textOnPage("لا توجد طلبات بعد").waitFor({ timeout: 15000 });
      state.history = "fail";
      if (desktop) await button("تحديث").first().click();
      else {
        const empty = await textOnPage("لا توجد طلبات بعد").boundingBox();
        await pullToRefresh(page, width / 2, empty.y - 40);
      }
      const failure = textOnPage("تعذّر تحميل الطلبات");
      await failure.waitFor({ timeout: 15000 });
      assert.equal(await textOnPage("لا توجد طلبات بعد").count(), 0, "never «لا توجد طلبات بعد» under a failure");
      const retries = page.getByRole("button", { name: "إعادة المحاولة", exact: true }).filter({ visible: true });
      assert.ok(await retries.count() >= 2, "the banner and the empty state each offer «إعادة المحاولة»");
      if (desktop) {
        await button("تعذّر التحديث، إعادة المحاولة").first().waitFor({ timeout: 4000 });
        assert.equal(await textOnPage("تم التحديث").count(), 0, "a failed refresh never shows the success note");
      }
      await shot("01-orders-refresh-failed", desktop ? 50 : 350);
      state.history = "ok";
      await tap(retries.last());
      await page.getByText("عبير محمود القبّاني", { exact: false }).filter({ visible: true }).first().waitFor({ timeout: 15000 });
      await failure.waitFor({ state: "hidden" });
      await shot("02-orders-loaded");
    } else {
      state.history = "ok";
      await page.reload();
      await page.getByText("عبير محمود القبّاني", { exact: false }).filter({ visible: true }).first().waitFor({ timeout: 20000 });
    }

    // 2. Scrolling the orders: long tasks and slow frames.
    await page.waitForTimeout(800);
    report.ordersScroll = await throttled(() => scrollMeasure(page, '[data-testid^="order-card"], [aria-label^="طلب "]'));
    console.log("orders scroll:", JSON.stringify(report.ordersScroll));

    if (!scrollOnly) {
      // 3. The filters: the range problem said before she presses anything, the button waits, «تطبيق» leaves with the exit.
      await tap(page.getByRole("button", { name: /^تصفية وترتيب/ }).filter({ visible: true }).first());
      await page.getByRole("heading", { name: "تصفية وترتيب الطلبات", exact: true }).waitFor();
      await tap(button("من تاريخ").last());
      await page.getByRole("heading", { name: "من تاريخ", exact: true }).waitFor();
      const fromExit = sampleExit("من تاريخ");
      await tap(button("اليوم").last());
      assertExit(await fromExit, "a day picked");
      await tap(button("حتى تاريخ").last());
      await page.getByRole("heading", { name: "حتى تاريخ", exact: true }).waitFor();
      await tap(button("الشهر السابق").last());
      await page.waitForTimeout(250);
      await tap(page.getByRole("dialog", { name: "حتى تاريخ" }).getByRole("radio").nth(12));
      await page.getByRole("heading", { name: "حتى تاريخ", exact: true }).waitFor({ state: "hidden" });
      const problem = textOnPage("تاريخ البداية بعد تاريخ النهاية. اختاري بداية قبل النهاية أو في يومها.");
      await problem.waitFor();
      const apply = page.getByTestId("orders-apply-filters").filter({ visible: true });
      assert.equal(await apply.getAttribute("aria-disabled"), "true", "the button waits while the range is backwards");
      assert.match(await apply.innerText(), /تاريخ البداية بعد النهاية/, "and says why");
      await problem.scrollIntoViewIfNeeded();
      await shot("03-filter-range-problem");
      await tap(button("حتى تاريخ").last());
      await tap(button("مسح التاريخ").last());
      await problem.waitFor({ state: "hidden" });
      assert.notEqual(await apply.getAttribute("aria-disabled"), "true", "a valid range lets her apply");
      const filterExit = sampleExit("تصفية وترتيب الطلبات");
      await tap(apply);
      if (!reduced) await shot("04-filter-exit-midway", 0);
      assertExit(await filterExit, "«تطبيق»");
      await page.getByRole("button", { name: /^تصفية وترتيب، فلتر واحد مفعّل/ }).filter({ visible: true }).first().waitFor();

      // 4. The order record: the header wraps a long stage, the details can be selected, «الإبقاء» leaves with the exit.
      await tap(page.getByText("عبير محمود القبّاني", { exact: false }).filter({ visible: true }).first());
      const title = textOnPage("طلب 1001").last();
      await title.waitFor({ timeout: 10000 });
      const badge = page.getByText("بانتظار التأكيد مع الزبون", { exact: true }).filter({ visible: true }).first();
      await badge.waitFor();
      const [titleBox, badgeBox] = [await title.boundingBox(), await badge.boundingBox()];
      assert.ok(badgeBox.x >= -1 && badgeBox.x + badgeBox.width <= width + 1, `the stage stays inside the window (${Math.round(badgeBox.x)}–${Math.round(badgeBox.x + badgeBox.width)})`);
      if (width <= 360 && larger) assert.ok(badgeBox.y >= titleBox.y + titleBox.height - 4, "at this width and text size the stage drops under the title");
      const select = await page.evaluate(() => {
        const find = (text) => [...document.querySelectorAll("div, span")].find((el) => el.childElementCount === 0 && el.textContent.includes(text) && el.getBoundingClientRect().height > 0);
        const selectable = (el) => el ? getComputedStyle(el).userSelect || getComputedStyle(el).webkitUserSelect : "missing";
        const style = (text) => selectable(find(text));
        const phone = [...document.querySelectorAll('[data-testid="order-customer-phone"]')].find((el) => el.getBoundingClientRect().height > 0);
        // The name and phone are independent selectable text runs: the phone stays LTR without adding hidden bidi
        // controls to its copied value. A combined name + separator selector no longer describes this behavior.
        return { number: style("طلب 1001"), contactName: style("عبير محمود القبّاني"), contactPhone: selectable(phone), address: style("شارع الجلاء، بناء 12"), note: style("الاتصال قبل الوصول") };
      });
      for (const [what, value] of Object.entries(select)) assert.ok(value !== "none" && value !== "missing", `the order's ${what} can be selected (${value})`);
      const savedPhone = page.getByTestId("order-customer-phone").filter({ visible: true });
      assert.equal(await savedPhone.textContent(), "+963933111222", "the selectable phone contains only its clean canonical number");
      assert.equal(await savedPhone.evaluate((el) => getComputedStyle(el).direction), "ltr", "the phone keeps + before its digits in the Arabic interface");
      await shot("05-order-record");
      const cancel = button("إلغاء الطلب").first();
      if (await cancel.count()) {
        await tap(cancel);
        await button("الإبقاء على الطلب").last().waitFor();
        const cancelTitle = await page.getByTestId("sheet-title").filter({ visible: true }).last().innerText();
        const keepExit = sampleExit(cancelTitle.trim());
        await tap(button("الإبقاء على الطلب").last());
        assertExit(await keepExit, "«الإبقاء على الطلب»");
        assert.equal(state.cancels, 0, "keeping the order sends nothing");
      } else console.log("note: this order offers no cancel here");
      await page.goBack();
      await textOnPage("طلب 1001").waitFor({ state: "hidden", timeout: 5000 }).catch(() => {});
      await page.waitForTimeout(600);
    }

    // 5. The customers: contact buttons outside the row's button, their own line when narrow, a press that answers.
    await tap(button("العملاء").first());
    const callButtons = page.getByRole("button", { name: /^اتصال بـ/ });
    await callButtons.first().waitFor({ timeout: 10000 });
    await page.waitForTimeout(600);
    if (!scrollOnly) {
      const nested = await page.evaluate(() => [...document.querySelectorAll('[aria-label^="اتصال بـ"], [aria-label^="واتساب "]')]
        .filter((el) => el.parentElement && el.parentElement.closest('[role="button"]')).map((el) => el.getAttribute("aria-label")));
      assert.deepEqual(nested, [], "call and WhatsApp are never inside the row's button");
      const rowOpen = page.getByRole("button", { name: /^طلبات / }).filter({ visible: true }).first();
      const [openBox, callBox] = [await rowOpen.boundingBox(), await callButtons.filter({ visible: true }).first().boundingBox()];
      const stacked = width / (larger ? 1.24 : 1) < 360;
      if (stacked) assert.ok(callBox.y >= openBox.y + openBox.height - 2, "narrow: call and WhatsApp take their own line under the name");
      else assert.ok(Math.abs((callBox.y + callBox.height / 2) - (openBox.y + openBox.height / 2)) < openBox.height / 2, "wide: they sit beside the name");
      await shot("06-customers");
      // A press dims the whole card before her orders open.
      const center = { x: openBox.x + openBox.width / 2, y: openBox.y + openBox.height / 2 };
      const cardOpacity = () => page.evaluate(({ x, y }) => {
        let el = document.elementFromPoint(x, y);
        let lowest = 1;
        for (; el; el = el.parentElement) lowest = Math.min(lowest, Number(getComputedStyle(el).opacity));
        return lowest;
      }, center);
      await page.mouse.move(center.x, center.y);
      await page.mouse.down();
      await page.waitForTimeout(120);
      const dimmed = await cardOpacity();
      assert.ok(dimmed < 0.9, `a press dims the card (${dimmed})`);
      await page.mouse.up();
      await page.getByRole("button", { name: /^طلبات / }).filter({ visible: true }).first().waitFor({ state: "detached", timeout: 5000 }).catch(() => {});
      await page.waitForTimeout(500);
      const customerPhone = page.getByTestId("customer-phone").filter({ visible: true });
      await customerPhone.waitFor();
      const phone = await customerPhone.evaluate((el) => getComputedStyle(el).userSelect || getComputedStyle(el).webkitUserSelect);
      assert.ok(phone !== "none" && phone !== "missing", `the customer's phone can be selected (${phone})`);
      assert.equal(await customerPhone.textContent(), "+963944100037", "the customer's selectable phone contains its clean canonical number");
      assert.equal(await customerPhone.evaluate((el) => getComputedStyle(el).direction), "ltr", "the customer's phone keeps + before its digits");
      await shot("07-customer-detail");
      await page.goBack();
      await callButtons.first().waitFor({ timeout: 5000 });
      await page.waitForTimeout(500);
    }
    report.customersScroll = await throttled(() => scrollMeasure(page, '[aria-label^="اتصال بـ"]'));
    console.log("customers scroll:", JSON.stringify(report.customersScroll));
    if (scrollOnly) { console.log(JSON.stringify(report)); return; }
    await page.goBack();
    await page.waitForTimeout(600);

    // 6. The notices: with a type chosen, unread notices and her text size, «قراءة الجميع» stays inside the window.
    await tap(page.getByRole("tab", { name: "الرئيسية", exact: true }));
    await tap(page.getByRole("button", { name: /^الإشعارات/ }).filter({ visible: true }).first());
    await page.getByRole("heading", { name: "الإشعارات", exact: true }).waitFor();
    await page.getByTestId("notice-kind").filter({ visible: true }).first().waitFor();
    await tap(page.getByTestId("notice-kind").filter({ visible: true }).first());
    const kindExit = sampleExit("نوع الإشعار");
    await tap(page.getByTestId("notice-kind-order").filter({ visible: true }).first());
    assertExit(await kindExit, "a type picked");
    const readAll = button("تعليم الجميع كمقروء").first();
    await readAll.waitFor();
    const readBox = await readAll.boundingBox();
    assert.ok(readBox.x >= -1 && readBox.x + readBox.width <= width + 1, `«قراءة الجميع» stays inside the window (${Math.round(readBox.x)}–${Math.round(readBox.x + readBox.width)} of ${width})`);
    const kindBox = await page.getByTestId("notice-kind").filter({ visible: true }).first().boundingBox();
    assert.ok(kindBox.x >= -1 && kindBox.x + kindBox.width <= width + 1, "the type's pill stays inside the window");
    await shot("08-notices-tools");
    await page.getByRole("button", { name: "إغلاق مركز الإشعارات", exact: true }).click();
    await page.getByRole("heading", { name: "الإشعارات", exact: true }).waitFor({ state: "hidden" });

    // 7. The preferences: a chosen option that is not the first opens with the pill already under it.
    await tap(page.getByRole("tab", { name: "حسابي", exact: true }));
    await tap(button("تفضيلات العرض").first());
    await page.getByRole("heading", { name: "تفضيلات العرض", exact: true }).waitFor();
    await tap(page.getByRole("radio", { name: "تفصيلية", exact: true }));
    await page.waitForTimeout(500);
    await tap(page.getByRole("radio", { name: "الرئيسية", exact: true }));
    await page.waitForTimeout(400);
    const pill = page.evaluate(() => new Promise((done) => {
      const frames = [];
      const started = performance.now();
      const look = () => {
        const group = document.querySelector('[role="radiogroup"][aria-label="بطاقات الطلبات"]');
        const marker = group && [...group.children].find((el) => getComputedStyle(el).pointerEvents === "none" && el.getBoundingClientRect().width > 0);
        if (marker) {
          const g = group.getBoundingClientRect(), m = marker.getBoundingClientRect();
          frames.push(Math.round(g.right - m.right));
        }
        if (performance.now() - started < 700) requestAnimationFrame(look); else done(frames);
      };
      look();
    }));
    await tap(page.getByRole("radio", { name: "العرض", exact: true }));
    const offsets = await pill;
    assert.ok(offsets.length > 3, "the pill was seen");
    assert.ok(offsets[0] > 20, `from its first frame the pill rests under «تفصيلية» (${offsets.slice(0, 6)})`);
    assert.equal(new Set(offsets).size, 1, `and never slides there (${offsets.slice(0, 12)})`);
    await shot("09-preferences-pill");
    await tap(button("إغلاق").last());
    const leave = button("الخروج دون حفظ").last();
    if (await leave.waitFor({ timeout: 2000 }).then(() => true, () => false)) await tap(leave);
    await page.getByRole("heading", { name: "تفضيلات العرض", exact: true }).waitFor({ state: "hidden" });

    assert.deepEqual(errors, [], "no browser runtime errors");
    console.log(JSON.stringify({ ...report, ok: true, calls: Object.keys(calls).length }));
  } catch (error) {
    await page.screenshot({ path: path.join(out, `${tag}-failure.png`) }).catch(() => {});
    console.error(errors.join("\n"));
    throw error;
  } finally {
    await browser.close();
    server.close();
  }
});
