// The marketer web at its edges (owner, 7 December 2026: every interface works and looks as good as the native app, at
// 320 px and with large text too). Served like web.nature-care.net (every path the page, /marketer/* as files, the
// site's CSP from netlify.toml), against a fake NatureCare server: nothing reaches the real backend.
//
//   node tests/e2e/web-hardening.cjs <dist/marketer> <screenshots dir> <the site's netlify.toml>
//   ENGINE=webkit DEVICE=iphone | DEVICE=android (default) | DEVICE=narrow (320 px) | DEVICE=desktop (1280 px)
//
// Checks: the shared header never cuts its title or the home wordmark (the cart turns into its compact icon on a narrow
// screen), and the bottom bar never cuts a tab's name, here and on a page zoomed to 260 px (Safari's aA, Android's text
// size); a finger on the floating Plus badge opens Plus, not the card under it, and a finger on a sheet's backdrop with
// reduced motion closes the sheet only (the browser's click after a touch used to press what lay beneath); a refresh the
// server answers with an error keeps her screen and says it failed (it used to replace the app with «تعذّر فتح حسابك
// الآن»); a slow first send keeps the order summary with «جارٍ إرسال الطلب…» instead of the «سبق إرساله» recovery
// warning, sends once, and a reload after it opens «طلباتي»; an order that is not hers says so with the way back;
// registration survives a reload (the address and the fields that are not secret, never the passwords).
// PLAYWRIGHT_PATH: a Playwright install whose browsers are present (default: this app's).
// RACE=refresh replays at will the race that failed step 5 about once in a hundred CI runs (desktop, December 2026), with
// events only, never a timer: the fake server holds every order read from step 5's opening onwards, the press on
// «تحديث بيانات الحساب والكتالوج» goes down once the app's own load has asked for one, its pointerdown answers them (as
// the server is then: failing in the step as it stood), and the press is let go only once the offline banner that answer
// brings is on the page. The press goes down and up with the mouse. Step 5 waits for that load instead: it lets the held
// read go when it waits for it (the latest the read can be answered), before the server fails, and then passes.
const playwright = require(process.env.PLAYWRIGHT_PATH || "playwright");
const http = require("http");
const fs = require("fs");
const path = require("path");
const assert = require("node:assert/strict");

const root = path.resolve(process.argv[2] || "../../dist/marketer");
const out = path.resolve(process.argv[3] || "shots/hardening");
fs.mkdirSync(out, { recursive: true });
const device = process.env.DEVICE || "android";
const engine = process.env.ENGINE || (device === "iphone" ? "webkit" : "chromium");
if (!process.argv[4]) throw Error("usage: node tests/e2e/web-hardening.cjs <dist/marketer> <screenshots dir> <the site's netlify.toml>");
const toml = fs.readFileSync(path.resolve(process.argv[4]), "utf8");
const csp = toml.match(/Content-Security-Policy = "([^"]+)"/)[1];

const ORDER = "6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b";
const MISSING = "00000000-0000-4000-8000-000000000000";
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const exp = Math.floor(Date.now() / 1000) + 3600;
const jwt = `${b64({ alg: "HS256" })}.${b64({ sub: "u1", exp, role: "authenticated" })}.sig`;
const user = { id: "u1", aud: "authenticated", role: "authenticated", email: "0912345678@sales.naturecare.local", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" };
const img = "https://img.test/p.png";
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAHnOcQAAAAABJRU5ErkJggg==", "base64");
const product = (i, name, price, cat) => ({ id: "p" + i, name, category_id: cat, description: "وصف " + name, price, max_profit: 5000, max_order_qty: 20, media: [{ kind: "image", url: img }] });
const catalog = { categories: [{ id: "c1", name: "العناية بالبشرة" }, { id: "c2", name: "العناية بالشعر" }], provinces: [{ id: "pr1", name: "دمشق" }], areas: [{ id: "a1", name: "المزة", province_id: "pr1" }],
  products: [product(1, "كريم مرطّب", 45000, "c1"), product(2, "شامبو بالأعشاب الطبيعية للشعر الجاف والمتضرر", 30000, "c2"), product(3, "سيروم فيتامين سي", 80000, "c1")] };
let orders = [{ id: ORDER, order_no: 101, status: "new", customer_name: "ريم أحمد", customer_phone: "0933111222", customer_address: "المزة", created_at: new Date().toISOString(), delivery_fee: 5000, total: 85000, assignment_reason: null, items: [{ name: "سيروم فيتامين سي", qty: 1, unit_price: 80000, profit: 5000 }], adjustments: [] }];
const statement = { balance: 120000, held: 20000, settings: { enabled: true, min: 100, note: "", fee: 5000 }, entries: [], withdrawals: [] };
const activity = { notices: [], unread: 0, followups: [] };
// What the fake server is doing right now (a step turns these on and off).
const server = { failOrders: false, submitDelay: 0, submits: [], hold: false, held: [], onHeld: [], slowPress: false };
const race = process.env.RACE === "refresh";
const orderRead = (name) => name === "commerce_my_orders" || name === "marketer_order_history";
// The order reads held by RACE=refresh go now, answered as the server is at this moment. How many went.
const releaseHeld = () => { server.hold = false; return server.held.splice(0).map((go) => go()).length; };

function answer(u, body) {
  const name = u.pathname.split("/").pop();
  if (u.pathname.endsWith("/auth/v1/token")) return body.password === "good" ? { access_token: jwt, refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: exp, user } : [{ error_description: "Invalid login credentials", error: "invalid_grant" }, 400];
  if (u.pathname.endsWith("/auth/v1/settings")) return { external: { google: false }, disable_signup: true };
  if (u.pathname.endsWith("/auth/v1/user")) return { ...user, identities: [] };
  if (u.pathname.endsWith("/auth/v1/logout")) return [null, 204];
  if (u.pathname.endsWith("/functions/v1/app-diagnostics")) return [{ accepted: true }, 202];
  if ((name === "commerce_my_orders" || name === "marketer_order_history") && server.failOrders) return [{ message: "upstream unavailable" }, 503];
  if (name === "marketer_availability_check") return {
    province_id: body.p_province, area_id: body.p_area,
    items: body.p_items.map(({ product_id, qty }) => ({ product_id, qty, state: "immediate" })),
  };
  if (name === "commerce_quote_order") return { revision: "rev1", items_total: 45000, delivery_fee: 5000, total: 50000, items: body.p_items.map((i) => ({ name: "كريم مرطّب", qty: i.qty, unit_price: 45000, profit: i.profit })) };
  const rpc = {
    staff_password_changed: { must_change_password: false },
    staff_my_profile: { name: "ليلى حسن", role: "marketer", team: "فريق دمشق", membership: "approved", province: "دمشق", must_change_password: false },
    marketer_home_card_feed: [], marketer_scheduled_cards: [], app_brand_logo: null, marketer_live_orders: { as_of: new Date().toISOString(), orders: [] },
    marketer_home_preferences: { cards: [], goal: null }, marketer_order_edit_requests: [], marketer_activity: activity, marketer_read_notice: null,
    marketer_profit_preferences: {}, marketer_account: { id: "u1", name: "ليلى حسن", phone: "0912345678", avatar_path: null },
    commerce_catalog: catalog, commerce_my_orders: orders, marketer_order_history: orders, commerce_my_order_events: [],
    marketer_order_followup: null, marketer_order_revisions: null, earnings_my_statement: statement,
    goals_home: { enabled: false }, team_challenges: { enabled: false }, marketer_register_provinces: [{ id: "pr1", name: "دمشق" }],
    marketer_google_signup_status: { available: false, eligible: false },
    personal_order_context: { enabled: false, held: 0, role: "marketer", offers: [] }, personal_order_access: { enabled: false, held: 0, role: "marketer", offers: [] },
  };
  if (name in rpc) return rpc[name];
  return [{ message: "not in this fixture: " + u.pathname }, 404];
}

const files = http.createServer((q, r) => {
  const url = decodeURIComponent(q.url.split("?")[0]);
  const file = url.startsWith("/marketer/") ? path.join(root, url.slice("/marketer/".length)) : path.join(root, "index.html");
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { r.writeHead(404); return r.end(); }
  const type = { ".js": "text/javascript", ".html": "text/html; charset=utf-8", ".png": "image/png", ".ttf": "font/ttf", ".json": "application/json", ".webmanifest": "application/manifest+json" }[path.extname(file)] || "application/octet-stream";
  r.writeHead(200, { "content-type": type, "content-security-policy": csp });
  fs.createReadStream(file).pipe(r);
}).listen(Number(process.env.PORT || 0), async () => {
  const base = "http://localhost:" + files.address().port;
  // Nothing may reach the real backend: the worker is kept out and the browser's proxy refuses every host but this machine.
  const browser = await playwright[engine].launch({ proxy: { server: "http://127.0.0.1:9", bypass: "localhost,127.0.0.1" } });
  const sizes = {
    android: { viewport: { width: 412, height: 915 }, isMobile: engine === "chromium", hasTouch: true, userAgent: "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0 Mobile Safari/537.36" },
    iphone: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: engine !== "firefox", userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1" },
    narrow: { viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: engine === "chromium" },
    desktop: { viewport: { width: 1280, height: 800 } },
  };
  const size = sizes[device];
  const errors = [];
  const tag = `${device}-${engine}`;
  const open = async (options = {}) => {
    const ctx = await browser.newContext({ ...size, ...options, deviceScaleFactor: 1, locale: "ar", serviceWorkers: "block" });
    await ctx.addInitScript(() => { try { localStorage.setItem("naturecare-install-invite", JSON.stringify({ installed: true })); } catch { /* storage refused */ } });
    if (race) {
      // RACE=refresh: her pointerdown on the refresh row answers the held order reads (window.__raceReleased: how many).
      await ctx.exposeBinding("__raceRelease", () => releaseHeld());
      await ctx.addInitScript(() => window.addEventListener("pointerdown", (e) => {
        if (e.target instanceof Element && e.target.closest('[aria-label="تحديث بيانات الحساب والكتالوج"]')) window.__raceReleased = window.__raceRelease();
      }, true));
    }
    const page = await ctx.newPage();
    page.on("pageerror", (e) => { if (!(engine === "webkit" && /due to access control checks/.test(e.message))) errors.push(e.message); });
    await page.route("https://img.test/**", (r) => r.fulfill({ body: png, contentType: "image/png" }));
    await page.route("https://kppfaheorfkpifihjcpw.supabase.co/**", async (r) => {
      const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
      if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers });
      const u = new URL(r.request().url());
      let body = {};
      try { body = JSON.parse(r.request().postData() || "{}"); } catch { /* not JSON */ }
      // RACE=refresh: answered as the server is once let go (a read of a page that has gone since cannot be answered).
      const held = server.hold && orderRead(u.pathname.split("/").pop());
      if (held) await new Promise((go) => { server.held.push(go); server.onHeld.splice(0).forEach((seen) => seen()); });
      if (u.pathname.endsWith("/commerce_submit_order")) {
        server.submits.push(body.p_request);
        if (server.submitDelay) await new Promise((done) => setTimeout(done, server.submitDelay));
        if (!orders.some((o) => o.id === "o2")) orders = [{ ...orders[0], id: "o2", order_no: 102, customer_name: body.p_customer.name, created_at: new Date().toISOString() }, ...orders];
        return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify("o2"), headers });
      }
      const result = answer(u, body);
      const [data, status] = Array.isArray(result) && result.length === 2 && typeof result[1] === "number" ? result : [result, 200];
      const sent = r.fulfill({ status, contentType: "application/json", body: status === 204 ? "" : JSON.stringify(data), headers });
      return held ? sent.catch(() => {}) : sent;
    });
    return page;
  };
  let page = await open();
  const shot = async (name, at = page) => { await at.waitForTimeout(450); await at.screenshot({ path: path.join(out, `${tag}-${name}.png`) }); console.log("capture:", name); };
  const address = (at = page) => { const u = new URL(at.url()); return u.pathname + decodeURIComponent(u.search); };
  // RACE=refresh: down on the row while an order read is held, then up only once the offline banner its answer brings is
  // on the page.
  const slowPress = async (locator) => {
    if (server.hold && !server.held.length) await new Promise((seen) => server.onHeld.push(seen));
    await locator.scrollIntoViewIfNeeded();
    const box = await locator.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    if (await page.evaluate(() => window.__raceReleased)) await page.locator('[data-testid="offline-banner"]').first().waitFor({ state: "attached", timeout: 10000 }).catch(() => {});
    await page.mouse.up();
  };
  const tap = (locator) => (server.slowPress ? slowPress(locator) : size.hasTouch ? locator.tap() : locator.click());
  // The order read of the app's own load once a page opens: the first one asked for after the page's navigation.
  const rpcName = (q) => new URL(q.url()).pathname.split("/").pop();
  const ownOrderRead = (at = page) => {
    let opened = false;
    return at.waitForEvent("request", { timeout: 30000, predicate: (q) => {
      if (q.isNavigationRequest() && q.frame() === at.mainFrame()) opened = true;
      else return opened && q.method() === "POST" && orderRead(rpcName(q));
      return false;
    } });
  };
  // RACE=refresh: a step that waits for that read lets it go once it is held.
  const answerHeldRead = async () => {
    if (!server.hold) return;
    if (!server.held.length) await new Promise((seen) => server.onHeld.push(seen));
    releaseHeld();
  };
  const button = (name, at = page) => at.getByRole("button", { name, exact: true }).filter({ visible: true }).first();
  const tab = (name, at = page) => at.getByRole("tab", { name, exact: true });
  const signIn = async (at = page) => {
    await at.goto(base + "/");
    await at.waitForSelector('input[aria-label="رقم الموبايل"]');
    await at.fill('input[aria-label="رقم الموبايل"]', "0912345678");
    await at.fill('input[aria-label="كلمة المرور"]', "good");
    await tap(at.locator('[aria-label="تسجيل الدخول"]'));
    await at.waitForSelector("text=أهلاً ليلى", { timeout: 30000 });
  };
  // Every visible header heading and every tab label shows whole: nothing cut by an ellipsis or a clamp.
  const uncut = async (where, at = page) => {
    const cut = await at.evaluate(() => {
      const visible = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
      const header = document.querySelector('[data-testid="shell-header"]');
      // A heading may take two lines but never more than it shows; a tab's name is one line, never cut at its side.
      const headings = [...(header ? header.querySelectorAll('[role="heading"]') : [])].filter(visible)
        // (The Arabic face's ascent runs a few pixels past its line box: only a whole hidden line counts.)
        .filter((el) => el.scrollWidth > el.clientWidth + 1 || el.scrollHeight - el.clientHeight >= (parseFloat(getComputedStyle(el).lineHeight) || 30) * 0.75);
      const tabs = [...document.querySelectorAll('[role="tab"] div[dir], [role="tab"] [dir="auto"]')].filter(visible)
        .filter((el) => el.scrollWidth > el.clientWidth + 1);
      return [...headings, ...tabs].map((el) => `${el.textContent} (${el.scrollWidth}x${el.scrollHeight} in ${el.clientWidth}x${el.clientHeight})`);
    });
    assert.deepEqual(cut, [], `${where}: cut text`);
  };
  try {
    await signIn();

    // 1. The header and the tab bar at this size: home, then the inner screens whose titles used to be cut at 320 px.
    await uncut("home");
    assert.equal(await page.getByRole("heading", { name: /NatureCare/ }).filter({ visible: true }).count() > 0, true, "the home header names NatureCare");
    await shot("01-home-header");
    for (const [route, title] of [["home/wallet:statement", "رصيدي المالي"], ["home/wallet:pickups", "طلبات القبض"], ["account/settings", "الملف الشخصي"],
      ["account/settings:security", "الأمان"], ["account/settings:storage", "الإعدادات"],
      ["home/product:p1", "تفاصيل المنتج"], ["products:catalog", "كل المنتجات"], ["orders/order:" + ORDER, "طلب 101"]]) {
      await page.goto(base + "/?s=" + route);
      await page.getByRole("heading", { name: title, exact: true }).filter({ visible: true }).first().waitFor({ timeout: 15000 });
      await page.waitForTimeout(300);
      await uncut(route);
    }
    await shot("02-product-header");
    // The order's lines keep each amount and the customer's phone whole («80,000 ل.س» never splits over two lines).
    await page.goto(base + "/?s=orders/order:" + ORDER);
    await page.getByRole("heading", { name: "طلب 101", exact: true }).filter({ visible: true }).first().waitFor();
    const orderPhone = page.getByTestId("order-customer-phone").filter({ visible: true });
    await orderPhone.waitFor();
    assert.equal(await orderPhone.count(), 1, "the order's phone is present before checking its line height");
    assert.equal(await orderPhone.textContent(), "+963933111222", "the order's phone is the clean canonical number");
    const phoneLine = await orderPhone.evaluate((el) => ({ height: el.getBoundingClientRect().height, lineHeight: parseFloat(getComputedStyle(el).lineHeight) || 24 }));
    assert.ok(phoneLine.height <= phoneLine.lineHeight * 1.5, "the phone number stays on one line");
    const split = await page.evaluate(() => [...document.querySelectorAll("div[dir]")].filter((el) => el.children.length === 0 && /^\d[\d,]*\s?ل\.س/.test(el.textContent.replace(/[‪-‮⁦-⁩]/g, "").trim()))
      .filter((el) => { const line = parseFloat(getComputedStyle(el).lineHeight) || 24; return el.getBoundingClientRect().height > line * 1.5; }).map((el) => el.textContent));
    assert.deepEqual(split, [], "an amount broke over two lines");
    await shot("03-order-lines");

    // 2. A page zoomed to 260 px (the largest text in Safari or Chrome narrows the page): the home header keeps the
    //    brand whole and the caption on one line; the tab bar keeps its names (or the selected one) whole.
    if (device === "narrow") {
      const zoomed = await open({ viewport: { width: 260, height: 563 } });
      await signIn(zoomed);
      await uncut("home at 260 px", zoomed);
      const caption = await zoomed.getByText("المسوّقة", { exact: true }).filter({ visible: true }).first().boundingBox();
      assert.ok(caption && caption.height < 30, `the caption stays on one line (${caption && Math.round(caption.height)} px tall)`);
      await shot("04-home-260", zoomed);
      await zoomed.goto(base + "/?s=home/wallet:statement");
      await zoomed.getByRole("heading", { name: "رصيدي المالي", exact: true }).filter({ visible: true }).first().waitFor();
      await uncut("wallet at 260 px", zoomed);
      await shot("05-wallet-260", zoomed);
      await zoomed.context().close();
    }

    // 3. A finger on a sheet's backdrop with reduced motion closes the sheet and nothing under it.
    if (size.hasTouch) {
      await page.goto(base + "/?s=orders");
      await page.getByRole("button", { name: /^طلب 101،/ }).waitFor();
      await page.emulateMedia({ reducedMotion: "reduce" });
      await tap(page.getByRole("button", { name: /تصفية/ }).first());
      await page.getByText("تصفية وترتيب الطلبات").first().waitFor();
      const cart = await page.getByRole("button", { name: /^السلة/ }).filter({ visible: true }).first().boundingBox();
      assert.ok(cart, "the header's cart sits under the backdrop");
      await page.touchscreen.tap(cart.x + cart.width / 2, cart.y + cart.height / 2);
      await page.waitForFunction(() => !document.querySelector('[role="dialog"]'));
      await page.waitForTimeout(500);
      assert.equal(address(), "/?s=orders", "the cart under the backdrop was not opened");
      await shot("06-scrim-closed-only");
      await page.emulateMedia({ reducedMotion: "no-preference" });

      // 4. A finger on the floating Plus badge opens Plus, not the card under it.
      await page.goto(base + "/");
      await page.waitForSelector("text=أهلاً ليلى");
      const flower = page.getByTestId("portal-logo").filter({ visible: true }).first();
      await flower.waitFor({ timeout: 15000 });
      await page.waitForTimeout(1200);
      const box = await flower.boundingBox();
      await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
      await page.waitForFunction(() => location.search.includes("programme"), null, { timeout: 8000 });
      await page.waitForTimeout(1500);
      assert.equal(address(), "/?s=home/programme", "Plus opened, nothing under the badge");
      await shot("07-plus-by-touch");
    }

    // 5. A refresh the server answers with an error keeps her screen, with the stale banner and the reason.
    //    The app's own load after opening (from the copy kept on the device) ends first, its order read answered: the
    //    server failing while that read was in flight turned the screen offline under the press, and the banner moved the
    //    row 60 px between mousedown and mouseup, so the click landed elsewhere (about one CI run in a hundred; RACE=refresh).
    if (race) Object.assign(server, { hold: true, slowPress: true });
    const opening = ownOrderRead();
    await page.goto(base + "/?s=account");
    await tab("حسابي").waitFor();
    const firstRead = await opening;
    await answerHeldRead();
    const firstAnswer = await firstRead.response();
    assert.equal(firstAnswer && firstAnswer.status(), 200, "the app's own load read her orders");
    await firstAnswer.finished();
    const refreshRow = '[role="button"][aria-label="تحديث بيانات الحساب والكتالوج"]';
    await page.waitForFunction((row) => { const el = document.querySelector(row); return !!el && el.getAttribute("aria-busy") === "false" && el.getAttribute("aria-disabled") !== "true"; }, refreshRow);
    assert.equal(await page.getByTestId("offline-banner").count(), 0, "her screen is online before the refresh");
    // The press reaching the row shows as the row's own refresh (aria-busy), watched from before the press.
    await page.evaluate((row) => {
      const el = document.querySelector(row);
      window.__refreshPressed = false;
      new MutationObserver(() => { if (el.getAttribute("aria-busy") === "true") window.__refreshPressed = true; }).observe(el, { attributes: true, attributeFilter: ["aria-busy"] });
    }, refreshRow);
    server.failOrders = true;
    const manualRead = page.waitForRequest((q) => q.method() === "POST" && orderRead(rpcName(q)), { timeout: 10000 });
    await tap(button("تحديث بيانات الحساب والكتالوج"));
    await page.waitForFunction(() => window.__refreshPressed, null, { timeout: 10000 });
    const manualAnswer = await (await manualRead).response();
    assert.equal(manualAnswer && manualAnswer.status(), 503, "her refresh read the orders again and the server failed it");
    const banner = page.getByTestId("offline-banner").filter({ visible: true }).first();
    await banner.waitFor({ timeout: 10000 });
    assert.match(await banner.getAttribute("aria-label"), /^دون اتصال\. البيانات المعروضة محفوظة/, "the stale banner says what is shown");
    await page.getByText(/تعذّر التحديث/).filter({ visible: true }).first().waitFor({ timeout: 10000 });
    assert.equal(await page.getByText("تعذّر فتح حسابك الآن").count(), 0, "the app was not replaced by the account gate");
    assert.ok(await tab("حسابي").isVisible(), "the tab bar is still there");
    await shot("08-refresh-failed-kept");
    server.failOrders = false;
    Object.assign(server, { slowPress: false });
    releaseHeld();

    // 6. An order that is not in her list: read once, then said so with the way back.
    await page.goto(base + "/?s=orders/order:" + MISSING);
    await page.getByText("هذا الطلب غير موجود في طلباتك", { exact: true }).waitFor({ timeout: 10000 });
    await shot("09-order-missing");
    await tap(button("العودة إلى طلباتي"));
    await page.getByRole("button", { name: /^طلب 101،/ }).waitFor();
    assert.equal(address(), "/?s=orders");

    // 7. A slow first send: the summary stays with «جارٍ إرسال الطلب…», never the «سبق إرساله» warning; one send; a
    //    reload after it opens «طلباتي».
    await page.goto(base + "/?s=home/product:p1");
    const add = button("أضيفي إلى السلة");
    await add.waitFor();
    await tap(add);
    await button("أُضيف إلى السلة").waitFor();
    // Into the cart from the page itself: a reload a moment after the add could land before the sealed cart is written.
    await tap(button("عرض السلة"));
    await button("إتمام الطلب").waitFor();
    await tap(button("إتمام الطلب"));
    await page.fill('input[aria-label="اسم الزبون"]', "سلمى");
    await page.fill('input[aria-label="رقم موبايل الزبون"]', "0944000111");
    await tap(button("التالي"));
    await tap(button("اختاري المحافظة"));
    await page.getByRole("textbox", { name: "ابحثي عن منطقة أو محافظة", exact: true }).fill("مزه");
    await tap(page.getByRole("radio", { name: "المزة، دمشق", exact: true }));
    await page.getByRole("heading", { name: "أين يصل الطلب؟", exact: true }).waitFor({ state: "detached" });
    await page.fill('textarea[aria-label="العنوان التفصيلي"], input[aria-label="العنوان التفصيلي"]', "شارع المزة بجانب الجامع");
    await tap(button("مراجعة السعر وأجرة التوصيل"));
    await page.getByText("مراجعة الطلب", { exact: true }).waitFor();
    server.submitDelay = 3000;
    server.submits = [];
    await tap(button("تأكيد وإرسال الطلب"));
    await page.getByTestId("checkout-sending").waitFor({ timeout: 3000 });
    assert.equal(await page.getByText(/هذا طلب سبق إرساله/).count(), 0, "no recovery warning during the first send");
    assert.ok(await page.getByText("مراجعة الطلب", { exact: true }).isVisible(), "the order summary stays on screen");
    await shot("10-sending");
    await page.getByText(/استلم النظام طلبك/).first().waitFor({ timeout: 15000 });
    assert.equal(new Set(server.submits).size, 1, "one order request");
    server.submitDelay = 0;
    await shot("11-sent");
    assert.equal(address(), "/?s=orders", "the confirmation is written as «طلباتي»");
    await page.reload();
    await page.getByRole("tab", { name: "طلباتي", exact: true, selected: true }).waitFor();
    await page.getByRole("button", { name: /^طلب 102،/ }).waitFor();
    await shot("12-reload-after-send");

    // 8. Registration survives a reload: the page and the fields that are not secret, never the passwords.
    const fresh = await open();
    await fresh.goto(base + "/");
    await fresh.waitForSelector('input[aria-label="رقم الموبايل"]');
    await tap(fresh.getByRole("button", { name: "إنشاء حساب جديد", exact: true }));
    await fresh.getByRole("heading", { name: "إنشاء حساب مسوّقة", exact: true }).waitFor();
    await fresh.waitForFunction(() => location.search.includes("auth=register"));
    await fresh.fill('input[aria-label="الاسم الكامل"]', "سلمى محمد");
    await fresh.fill('input[aria-label="رقم الموبايل"]', "0933000111");
    await fresh.fill('input[aria-label="كلمة مرور NatureCare"]', "secret123");
    await fresh.waitForTimeout(300);
    await fresh.reload();
    await fresh.getByRole("heading", { name: "إنشاء حساب مسوّقة", exact: true }).waitFor();
    assert.equal(await fresh.inputValue('input[aria-label="الاسم الكامل"]'), "سلمى محمد");
    assert.equal(await fresh.inputValue('input[aria-label="رقم الموبايل"]'), "0933000111");
    assert.equal(await fresh.inputValue('input[aria-label="كلمة مرور NatureCare"]'), "", "the password is never kept");
    assert.ok(!(await fresh.evaluate(() => JSON.stringify(sessionStorage) + JSON.stringify(localStorage))).includes("secret123"), "the password is stored nowhere");
    await shot("13-register-after-reload", fresh);
    await fresh.context().close();

    assert.deepEqual(errors, [], "no runtime errors");
    console.log("web hardening journey passed:", tag);
  } finally {
    await browser.close();
    files.close();
  }
});
