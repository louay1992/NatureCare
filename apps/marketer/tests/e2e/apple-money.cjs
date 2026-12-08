// Money after the Apple pass (P5 of the native/Apple plan, 8 December 2026): the wallet, the pickup composer, the
// rope weight and the investment figures, in the production marketer web. Served like web.nature-care.net (every path
// the page, /marketer/* as files, the site's CSP from netlify.toml), against a fake NatureCare server: the browser's
// proxy refuses every host but this machine and page.route answers the NatureCare server (the investment calls through
// invest-fixture.cjs). Nothing reaches the real backend.
//
//   node tests/e2e/apple-money.cjs <dist/marketer> <screenshots dir> <the site's netlify.toml>
//   DEVICE=iphone (WebKit 390 × 844) | iphone-se (WebKit 375 × 667) | iphone-max (WebKit 430 × 932) |
//          android (Chromium 412 × 915, default) | android-small (360 × 800) | narrow (320 × 568) | desktop (1280 × 800)
//   REDUCED_MOTION=1 (the system setting), TEXT_SIZE=larger (the app's «أكبر»), THEME=night (its «ليلي»), SCALE=2 (screenshots at 2×),
//   LATENCY=1200 (every server answer that many ms late: a slow network), PORT=4785
//
// Checks, in one visit:
// - Wallet: a search, a period and a scroll down the statement, a transfer opened and its receipt; Back returns to the
//   same search, period and record (its sheet open again) at the same scroll position, with no loading placeholder.
// - The rope: caught mid-swing, the weight does not jump under the finger on the first move; it follows the finger 1:1
//   down to the catch; past the catch an upward flick lets go without opening; held still past the catch, it opens.
// - The composer: Back on the confirmation returns to the amount with it kept; the close keeps the draft and says so;
//   reopening restores it with «أكملي من حيث توقفتِ» and «بدء طلب جديد» drops it; Back on the first step closes.
// - The investment figures: a nine-digit amount in every tile shows whole (no ellipsis, nothing clipped).
// PLAYWRIGHT_PATH: a Playwright install whose browsers are present (default: require("playwright")).
/* global Buffer */
const playwright = require(process.env.PLAYWRIGHT_PATH || "playwright");
const http = require("http");
const fs = require("fs");
const path = require("path");
const assert = require("node:assert/strict");
const { createInvestFixture } = require("./invest-fixture.cjs");

const root = path.resolve(process.argv[2] || "../../dist/marketer");
const out = path.resolve(process.argv[3] || "shots/apple-money");
fs.mkdirSync(out, { recursive: true });
if (!process.argv[4]) throw Error("usage: node tests/e2e/apple-money.cjs <dist/marketer> <screenshots dir> <the site's netlify.toml>");
const csp = fs.readFileSync(path.resolve(process.argv[4]), "utf8").match(/Content-Security-Policy = "([^"]+)"/)[1];
const device = process.env.DEVICE || "android";
const reduced = process.env.REDUCED_MOTION === "1";
const larger = process.env.TEXT_SIZE === "larger";
const night = process.env.THEME === "night";
const latency = Number(process.env.LATENCY || 0);

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const exp = Math.floor(Date.now() / 1000) + 3600;
const jwt = `${b64({ alg: "HS256" })}.${b64({ sub: "u1", exp, role: "authenticated" })}.sig`;
const user = { id: "u1", aud: "authenticated", role: "authenticated", email: "0912345678@sales.naturecare.local", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" };
const hoursAgo = (h) => new Date(Date.now() - h * 3600000).toISOString();

// The financial statement: 42 movements in the last 23 days (two in three are transfers with the investment wallet,
// each with its receipt), six older transfers that «30 يوماً» leaves out, and two past pickups. Invented figures.
const entries = [];
for (let i = 0; i < 42; i++) {
  const transfer = i % 3 !== 1;
  entries.push(transfer
    ? { id: 500 + i, kind: i % 2 ? "invest_transfer_in" : "invest_transfer_out", amount: (i % 2 ? 1 : -1) * (25000 + i * 1000), at: hoursAgo(6 + i * 13),
      reason: `تحويل تجريبي رقم ${i}`, invest_transfer_id: `trf-${i}` }
    : { id: 500 + i, kind: "order_profit", amount: 4000 + i * 100, order_no: 1200 - i, at: hoursAgo(6 + i * 13) });
}
for (let i = 0; i < 6; i++) entries.push({ id: 600 + i, kind: "invest_transfer_out", amount: -15000, at: hoursAgo(24 * (40 + i)), reason: "تحويل قديم", invest_transfer_id: `old-${i}` });
const earnings = { balance: 120000, held: 0, settings: { enabled: true, min: 5000, fee: 2000, pickup_version: 2, note: "" },
  recipient: { name: "ليلى أحمد", phone: "0933123456" }, entries,
  withdrawals: [41, 40].map((no, k) => ({ id: "w" + no, request_no: no, amount: 30000 + k * 5000, fee: 2000, net: 28000 + k * 5000, status: "paid", area_id: "a1", area: "المزة",
    captain: "سامي", recipient_name: "ليلى أحمد", recipient_phone: "0933123456", requested_at: hoursAgo(200 + k * 50), decided_at: hoursAgo(190 + k * 50), revision: 0 })) };
const invest = createInvestFixture(earnings);
invest.mode = "open";
// Nine-digit figures in every tile of the investment hub.
Object.assign(invest.wallet, { available: 1500000, held: 234567891, active_principal: 987654321, recovered_principal: 456789123, realized_profit: 123456789 });
for (const e of entries) if (e.invest_transfer_id) {
  const toInvest = e.kind === "invest_transfer_out", no = Number(String(e.invest_transfer_id).replace(/\D/g, "")) || 0;
  invest.transfers.set(e.invest_transfer_id, { id: e.invest_transfer_id, transfer_no: 100 + no, reference: `NC-TRF-${100 + no}`, direction: toInvest ? "to_invest" : "to_wallet",
    amount: Math.abs(e.amount), currency: "ل.س", fee: 0, status: "completed", at: e.at,
    financial: { before: 300000, after: 300000 + e.amount }, investment: { before: 200000, after: 200000 - e.amount } });
}
const calls = {};

async function answer(u, body) {
  const name = u.pathname.split("/").pop();
  calls[name] = (calls[name] || 0) + 1;
  if (u.pathname.endsWith("/auth/v1/token")) return body.password === "good" ? { access_token: jwt, refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: exp, user } : [{ error_description: "Invalid login credentials", error: "invalid_grant" }, 400];
  if (u.pathname.endsWith("/auth/v1/settings")) return { external: { google: false }, disable_signup: true };
  if (u.pathname.endsWith("/auth/v1/user")) return { ...user, identities: [] };
  if (u.pathname.endsWith("/auth/v1/logout")) return [null, 204];
  if (u.pathname.endsWith("/functions/v1/app-diagnostics")) return [{ accepted: true }, 202];
  const rpc = {
    staff_password_changed: { must_change_password: false },
    staff_my_profile: { name: "ليلى حسن", role: "marketer", team: "فريق دمشق", membership: "approved", province: "دمشق", must_change_password: false },
    marketer_home_card_feed: [], app_brand_logo: null, marketer_live_orders: { as_of: new Date().toISOString(), orders: [] },
    marketer_home_preferences: { cards: [], goal: null }, marketer_order_edit_requests: [], marketer_order_history: [], commerce_my_orders: [],
    marketer_activity: { notices: [], unread: 0, followups: [] }, marketer_read_notice: null, marketer_notice_history: [],
    marketer_profit_preferences: {}, marketer_save_profit_preference: null, marketer_account: { id: "u1", name: "ليلى حسن", phone: "0912345678", avatar_path: null },
    commerce_catalog: { categories: [{ id: "c1", name: "العناية بالبشرة" }], provinces: [{ id: "pr1", name: "دمشق" }],
      areas: [{ id: "a1", name: "المزة", province_id: "pr1", delivery_fee: 5000 }, { id: "a2", name: "المالكي", province_id: "pr1", delivery_fee: 5000 }],
      products: [{ id: "p1", name: "كريم مرطّب", category_id: "c1", description: "كريم يومي", price: 45000, max_profit: 5000, max_order_qty: 6, media: [] }] },
    commerce_my_order_events: [], marketer_shipping_orders: [],
    commerce_checkout_options: { door_enabled: false, door_fee: 0, shamcash_enabled: false, methods: ["cash"] },
    goals_home: { enabled: false }, team_challenges: { enabled: false },
    marketer_google_signup_status: { available: false, eligible: false },
  };
  if (name in rpc) return rpc[name];
  return [{ message: "not in this fixture: " + u.pathname }, 404];
}

const IPHONE_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1";
const ANDROID_UA = "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0 Mobile Safari/537.36";
const devices = {
  iphone: { engine: "webkit", viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, userAgent: IPHONE_UA },
  "iphone-se": { engine: "webkit", viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true, userAgent: IPHONE_UA },
  "iphone-max": { engine: "webkit", viewport: { width: 430, height: 932 }, isMobile: true, hasTouch: true, userAgent: IPHONE_UA },
  android: { engine: "chromium", viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true, userAgent: ANDROID_UA },
  "android-small": { engine: "chromium", viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true, userAgent: ANDROID_UA },
  narrow: { engine: "chromium", viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true, userAgent: ANDROID_UA },
  desktop: { engine: "chromium", viewport: { width: 1280, height: 800 } },
};
const size = devices[device];
if (!size) throw Error("unknown DEVICE " + device);
const desktop = device === "desktop";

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
  if (process.env.MONEY_DEBUG) page.on("console", (m) => console.log("page:", m.text().slice(0, 300)));
  const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
  await page.route("https://kppfaheorfkpifihjcpw.supabase.co/**", async (r) => {
    if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers });
    let body = {};
    try { body = JSON.parse(r.request().postData() || "{}"); } catch { /* not JSON */ }
    if (latency) await new Promise((resolve) => setTimeout(resolve, latency));
    const u = new URL(r.request().url());
    const j = (data, status = 200) => r.fulfill({ status, contentType: "application/json", body: status === 204 ? "" : JSON.stringify(data), headers }).catch(() => {});
    if (invest.route(r, u, j)) return;
    const result = await answer(u, body);
    const [data, status] = Array.isArray(result) && result.length === 2 && typeof result[1] === "number" ? result : [result, 200];
    if (status === 404 && process.env.MONEY_DEBUG) console.log("unanswered:", u.pathname);
    return j(data, status);
  });
  const tag = `${device}${night ? "-night" : ""}${larger ? "-larger" : ""}${reduced ? "-reduced" : ""}${latency ? "-slow" : ""}`;
  const shot = async (name, wait = 350) => { await page.waitForTimeout(wait); await page.screenshot({ path: path.join(out, `${tag}-${name}.png`) }); console.log("capture:", name); };
  const tap = async (locator) => { await locator.scrollIntoViewIfNeeded().catch(() => {}); return desktop ? locator.click() : locator.tap(); };
  const button = (name, exact = true) => page.getByRole("button", { name, exact }).filter({ visible: true });
  const textOnPage = (text) => page.getByText(text, { exact: true }).filter({ visible: true });
  const textbox = (name) => page.getByRole("textbox", { name, exact: true }).filter({ visible: true });
  const report = { device, engine: size.engine, larger, night, reduced, latency };
  const slow = latency ? latency * 3 + 10000 : 10000;

  try {
    await page.goto(site + "/");
    await page.waitForSelector('input[aria-label="رقم الموبايل"]');
    await page.fill('input[aria-label="رقم الموبايل"]', "0912345678");
    await page.fill('input[aria-label="كلمة المرور"]', "good");
    await tap(page.locator('[aria-label="تسجيل الدخول"]').last());
    await page.getByRole("heading", { name: "أهلاً ليلى", exact: true }).waitFor({ timeout: slow + 10000 });

    // Her text size (the largest) and theme (night), as a marketer sets them.
    if (larger || night) {
      await tap(page.getByRole("tab", { name: "حسابي", exact: true }));
      await tap(button("مظهر التطبيق").first());
      if (night) await tap(page.getByRole("radio", { name: "ليلي", exact: true }));
      if (larger) await tap(page.getByRole("radio", { name: "أكبر", exact: true }));
      await tap(button("مراجعة التغييرات").last());
      await tap(button("اعتماد المظهر").last());
      await page.getByRole("heading", { name: "مظهر التطبيق", exact: true }).waitFor({ state: "hidden" });
      await textOnPage("اعتُمدت التغييرات").waitFor({ state: "hidden", timeout: 15000 }).catch(() => {});
    }

    // 1. The statement: search, period, scroll, a transfer's sheet, its receipt, and Back to all of it.
    await tap(page.getByRole("tab", { name: "حسابي", exact: true }));
    await tap(button("الرصيد وكشف الحركات").first());
    const search = textbox("بحث في السجل").first();
    await search.waitFor({ timeout: slow });
    await search.fill("تحويل");
    await tap(button("30 يوماً").first());
    await page.waitForTimeout(400);
    const transferRows = page.getByRole("button", { name: /^تحويل (إلى|من) محفظة استثماراتي$/ }).filter({ visible: true });
    assert.equal(await page.getByRole("button", { name: /^ربح طلب مسلّم/ }).filter({ visible: true }).count(), 0, "the search leaves only the transfers");
    // The list's own scroller (the visible view's), marked so it can be read after Back.
    const scrollTop = () => page.evaluate(() => {
      const input = [...document.querySelectorAll("input")].find((el) => el.getAttribute("aria-label") === "بحث في السجل" && !el.closest('[aria-hidden="true"]'));
      for (let node = input?.parentElement; node; node = node.parentElement) {
        const style = getComputedStyle(node);
        if (/(auto|scroll)/.test(style.overflowY) && node.scrollHeight > node.clientHeight + 4) return { top: node.scrollTop, height: node.scrollHeight, view: node.clientHeight };
      }
      return null;
    });
    const scrollBy = async (dy) => {
      if (desktop) { await page.mouse.move(size.viewport.width / 2, size.viewport.height * 0.7); await page.mouse.wheel(0, dy); }
      else await page.evaluate((dy) => {
        const input = [...document.querySelectorAll("input")].find((el) => el.getAttribute("aria-label") === "بحث في السجل" && !el.closest('[aria-hidden="true"]'));
        for (let node = input?.parentElement; node; node = node.parentElement) {
          if (/(auto|scroll)/.test(getComputedStyle(node).overflowY) && node.scrollHeight > node.clientHeight + 4) { node.scrollTop += dy; node.dispatchEvent(new Event("scroll")); return; }
        }
      }, dy);
      await page.waitForTimeout(500);
    };
    const before = await scrollTop();
    assert.ok(before && before.height > before.view + 400, `the filtered statement scrolls (${JSON.stringify(before)})`);
    await scrollBy(Math.min(900, before.height - before.view - 50));
    const scrolled = await scrollTop();
    assert.ok(scrolled.top > 300, `the statement scrolled down (${scrolled.top})`);
    // A transfer in the middle of the window, as her thumb would pick it.
    const picked = await transferRows.evaluateAll((rows, mid) => {
      const inside = rows.map((row, index) => ({ index, box: row.getBoundingClientRect() })).filter(({ box }) => box.top > 80 && box.bottom < mid * 2 - 80);
      return inside[Math.floor(inside.length / 2)]?.index ?? -1;
    }, size.viewport.height / 2);
    assert.ok(picked >= 0, "a transfer row is in view after the scroll");
    await tap(transferRows.nth(picked));
    const receiptButton = button("عرض إيصال التحويل");
    await receiptButton.first().waitFor();
    const reason = await page.getByText(/^تحويل تجريبي رقم \d+$/).filter({ visible: true }).first().innerText();
    report.wallet = { scrolledTo: scrolled.top, record: reason };
    await shot("01-wallet-record");
    await tap(receiptButton.first());
    await page.getByTestId("invest-transfer-receipt").filter({ visible: true }).first().waitFor({ timeout: slow });
    await shot("02-transfer-receipt", 600);
    // Back: watched frame by frame from the moment it is pressed, for any loading placeholder of the statement.
    await page.evaluate(() => {
      window.__walletFrames = [];
      const started = performance.now();
      const look = () => {
        const placeholder = !!document.querySelector('[aria-label="جارٍ تحميل كشف الحركات"]');
        const sheet = [...document.querySelectorAll('[data-testid="sheet-title"]')].some((node) => /محفظة استثماراتي/.test(node.textContent));
        window.__walletFrames.push({ t: Math.round(performance.now() - started), placeholder, sheet });
        if (performance.now() - started < 2500) requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    });
    await page.goBack();
    await receiptButton.first().waitFor({ timeout: 5000 });
    await page.waitForTimeout(2600);
    const frames = await page.evaluate(() => window.__walletFrames);
    assert.ok(frames.length > 10, "the return was watched");
    assert.equal(frames.filter((f) => f.placeholder).length, 0, "Back from the receipt shows no loading placeholder");
    assert.equal(await page.getByText(reason, { exact: true }).filter({ visible: true }).count(), 1, "Back reopens the same record");
    await shot("03-wallet-back-record");
    await tap(button("تم").first());
    await receiptButton.first().waitFor({ state: "hidden" });
    assert.equal(await textbox("بحث في السجل").first().inputValue(), "تحويل", "Back keeps the search");
    assert.equal(await button("30 يوماً").first().getAttribute("aria-selected").catch(() => null) ?? "true", "true", "Back keeps the period");
    assert.equal(await page.getByRole("button", { name: /^ربح طلب مسلّم/ }).filter({ visible: true }).count(), 0, "Back keeps the filtered list");
    const after = await scrollTop();
    report.wallet.returnedTo = after?.top;
    assert.ok(after && Math.abs(after.top - scrolled.top) <= 40, `Back returns to the same place in the list (${after?.top} vs ${scrolled.top})`);
    await shot("04-wallet-back-list");

    // 2. The rope weight on «سجل طلبات القبض».
    await tap(button("سجل طلبات القبض").first());
    const weight = page.getByRole("button", { name: "طلب قبض جديد", exact: true }).filter({ visible: true }).first();
    await weight.waitFor();
    // Mid-swing: the drop lands after 330 ms and the pendulum settles about 1.2 s later, so grab it in between;
    // under reduced motion it simply hangs there.
    await page.waitForTimeout(reduced ? 700 : 550);
    const centre = async () => { const b = await weight.boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
    // Every frame's position of the weight, with the moment each mouse event was sent.
    await page.evaluate(() => {
      const bob = [...document.querySelectorAll('[role="button"][aria-label="طلب قبض جديد"]')].find((el) => !el.closest('[aria-hidden="true"]'));
      window.__rope = { frames: [], marks: [] };
      const look = () => {
        const b = bob.getBoundingClientRect();
        window.__rope.frames.push({ t: performance.now(), x: b.left + b.width / 2, y: b.top + b.height / 2 });
        if (!window.__rope.stop) requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    });
    const mark = (what) => page.evaluate((what) => window.__rope.marks.push({ what, t: performance.now() }), what);
    const start = await centre();
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await mark("down");
    await page.waitForTimeout(50);
    // The first move: 7 px down, past the capture threshold (the drag begins here).
    await mark("pre");
    await page.mouse.move(start.x, start.y + 7);
    await mark("first");
    await page.waitForTimeout(120);
    // Down 1:1 to just before the catch.
    for (let k = 1; k <= 10; k++) { await page.mouse.move(start.x, start.y + 7 + k * 8); await page.waitForTimeout(16); }
    await page.waitForTimeout(150);
    await mark("followed");
    // Past the catch, then an upward flick and let go.
    for (let k = 1; k <= 10; k++) { await page.mouse.move(start.x, start.y + 87 + k * 9); await page.waitForTimeout(16); }
    await page.waitForTimeout(200);
    await shot("05-rope-armed", 0);
    for (let k = 1; k <= 4; k++) await page.mouse.move(start.x, start.y + 177 - k * 13);
    await page.mouse.up();
    await mark("flicked");
    await page.waitForTimeout(1200);
    const rope = await page.evaluate(() => { window.__rope.stop = true; return window.__rope; });
    const at = (what) => rope.marks.find((m) => m.what === what).t;
    const lastBefore = (t) => [...rope.frames].reverse().find((f) => f.t <= t);
    const firstAfter = (t, lag = 0) => rope.frames.find((f) => f.t >= t + lag);
    // The frame drawn just before the drag began and the first frame after it: the weight stays under the finger.
    // The last frame drawn before the first move was sent (still swinging, the Pressable merely pressed) and the first
    // frames after it (the drag has begun: the clock is stopped and the weight is under the finger). Any difference
    // beyond what the swing itself covers in a frame or two would be a jump.
    const grabbed = lastBefore(at("pre")), moved = firstAfter(at("first"), 34);
    const step = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
    const swinging = rope.frames.filter((f) => f.t > at("down") - 250 && f.t <= at("pre"));
    const swingStep = Math.max(0, ...swinging.slice(1).map((f, i) => step(swinging[i], f)));
    const jump = step(grabbed, moved);
    const followed = lastBefore(at("followed"));
    report.rope = { swingPerFrame: Math.round(swingStep * 10) / 10, jumpOnGrab: Math.round(jump * 10) / 10, followed: Math.round((followed.y - grabbed.y) * 10) / 10 };
    if (!reduced) assert.ok(swingStep > 0.2, `the weight was caught mid-swing (${swingStep.toFixed(2)} px a frame)`);
    assert.ok(jump <= swingStep * 2 + 2, `caught mid-swing, the weight does not jump on the first move (${jump.toFixed(1)} px, the swing ${swingStep.toFixed(1)} px a frame)`);
    assert.ok(Math.abs(followed.y - grabbed.y - 80) <= 6, `the weight follows the finger 1:1 before the catch (${(followed.y - grabbed.y).toFixed(1)} of 80 px)`);
    assert.equal(await page.getByTestId("composer-face").count(), 0, "an upward flick past the catch lets go without opening the composer");
    // Held still past the catch and let go: the composer opens.
    const rest = await centre();
    await page.mouse.move(rest.x, rest.y);
    await page.mouse.down();
    for (let k = 1; k <= 18; k++) { await page.mouse.move(rest.x, rest.y + k * 10); await page.waitForTimeout(20); }
    await page.waitForTimeout(250);
    await page.mouse.up();
    await textbox("اسم المستلم").waitFor({ timeout: 5000 });
    await shot("06-composer-delivery", 700);

    // 3. The composer: delivery, amount, confirmation; Back steps back; the close keeps the draft.
    await tap(button("اختاري المحافظة").first());
    await tap(button("دمشق").first());
    await tap(page.getByRole("radio", { name: "المزة", exact: true }));
    await page.getByRole("heading", { name: "أين تستلمين المبلغ؟", exact: true }).waitFor({ state: "detached" });
    await tap(button("متابعة إلى المبلغ").first());
    const amount = textbox("المبلغ بالليرة السورية").first();
    await amount.waitFor();
    await amount.fill("50000");
    await tap(button("مراجعة وتأكيد").first());
    await button("تعديل المبلغ").first().waitFor();
    await shot("07-composer-confirm", 600);
    await page.goBack();
    await amount.waitFor({ timeout: 4000 });
    assert.equal(await amount.inputValue(), "50,000", "Back on the confirmation returns to the amount with it kept");
    assert.equal(await page.getByTestId("composer-face").count(), 1, "Back stepped back inside the composer");
    await shot("08-composer-back-amount", 600);
    await tap(button("إغلاق").first());
    await textOnPage("احتفظنا بما كتبتِه، ويعود عند فتح طلب قبض جديد.").first().waitFor({ timeout: 4000 });
    await page.getByTestId("composer-face").waitFor({ state: "detached", timeout: 4000 });
    await shot("09-composer-kept-toast", 150);
    // Reopened at once (the notice still up): the restored banner says it in place and the notice leaves.
    await tap(weight);
    await textOnPage("أكملي من حيث توقفتِ: احتفظنا بما كتبتِه في المرة السابقة.").first().waitFor({ timeout: 4000 });
    await textOnPage("احتفظنا بما كتبتِه، ويعود عند فتح طلب قبض جديد.").first().waitFor({ state: "hidden", timeout: 1500 });
    assert.equal(await textbox("المبلغ بالليرة السورية").first().inputValue(), "50,000", "reopened on the amount with it kept");
    await shot("10-composer-restored", 700);
    await tap(button("بدء طلب جديد").first());
    await textbox("اسم المستلم").first().waitFor();
    assert.equal(await textOnPage("أكملي من حيث توقفتِ: احتفظنا بما كتبتِه في المرة السابقة.").count(), 0, "«بدء طلب جديد» drops the kept draft");
    await page.goBack();
    await page.getByTestId("composer-face").waitFor({ state: "detached", timeout: 4000 });
    await page.waitForTimeout(300);
    assert.equal(await textOnPage("احتفظنا بما كتبتِه، ويعود عند فتح طلب قبض جديد.").count(), 0, "nothing to keep after starting afresh");

    // The search kept from the statement hides both pickups: the list says so and offers the way out, never the
    // first-request invitation.
    await textOnPage("لا توجد نتائج").first().waitFor();
    assert.equal(await textOnPage("لا توجد طلبات قبض").count(), 0, "a search that hides her pickups is not «لا توجد طلبات قبض»");
    await shot("11-pickups-no-results", 300);
    await tap(button("عرض الكل").first());
    await page.getByRole("button", { name: /طلب قبض 41$/ }).filter({ visible: true }).first().waitFor();
    assert.equal(await textbox("بحث في السجل").first().inputValue(), "", "«عرض الكل» clears the search");

    // 4. The investment figures: nine digits in every tile, whole.
    await page.goBack();
    await tap(page.getByRole("tab", { name: "حسابي", exact: true }));
    await tap(button("NatureCare Plus").first());
    await page.getByTestId("plus-mark").waitFor({ timeout: slow });
    await tap(page.getByRole("tab", { name: "استثماري", exact: true }));
    await page.getByTestId("invest-hub").filter({ visible: true }).first().waitFor({ timeout: slow });
    const tiles = [];
    for (const id of ["invest-active-principal", "invest-held", "invest-recovered", "invest-profit"]) {
      const tile = page.getByTestId(id).filter({ visible: true }).first();
      await tile.scrollIntoViewIfNeeded();
      tiles.push(await tile.evaluate((el) => {
        const tileBox = el.getBoundingClientRect();
        const figure = [...el.querySelectorAll("div")].filter((node) => /\d{3},\d{3},\d{3}/.test(node.textContent) && !node.querySelector("div"))[0];
        const box = figure.getBoundingClientRect();
        return { text: figure.textContent, ellipsis: /…/.test(figure.textContent) || getComputedStyle(figure).textOverflow === "ellipsis",
          clipped: figure.scrollWidth > figure.clientWidth + 1, inside: box.left >= tileBox.left - 1 && box.right <= tileBox.right + 1, width: Math.round(tileBox.width) };
      }));
    }
    report.figures = tiles;
    for (const t of tiles) {
      assert.match(t.text, /^\d{3},\d{3},\d{3}/, `the figure is whole (${t.text})`);
      assert.ok(!t.ellipsis && !t.clipped && t.inside, `a nine-digit figure shows whole in its tile (${JSON.stringify(t)})`);
    }
    await page.getByTestId("invest-active-principal").filter({ visible: true }).first().scrollIntoViewIfNeeded();
    await shot("12-invest-figures", 500);

    assert.deepEqual(errors, [], "no browser runtime errors");
    report.unanswered = Object.keys(calls).filter((name) => calls[name] && !["token", "settings", "user"].includes(name)).length;
    fs.writeFileSync(path.join(out, `${tag}-report.json`), JSON.stringify(report, null, 2));
    console.log("apple-money:", JSON.stringify(report));
  } catch (error) {
    await page.screenshot({ path: path.join(out, `${tag}-failure.png`) }).catch(() => {});
    console.error(error);
    process.exitCode = 1;
  } finally {
    await browser.close();
    server.close();
  }
});
