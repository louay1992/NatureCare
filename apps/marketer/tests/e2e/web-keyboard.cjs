// The on-screen keyboard and touch in the production marketer web (owner, 7 December 2026: windows adapt to the
// keyboard and keep their buttons reachable, on iPhone and Android). Served like web.nature-care.net (every path the
// page, /marketer/* as files, the site's CSP from netlify.toml), against a fake NatureCare server: nothing reaches the
// real backend.
//
//   node tests/e2e/web-keyboard.cjs <dist/marketer> <screenshots dir> <the site's netlify.toml>
//   ENGINE=webkit DEVICE=iphone | DEVICE=android (default) | DEVICE=narrow (320 × 568) | DEVICE=desktop (1280 × 800)
//
// No browser engine here raises a real on-screen keyboard, so each device stands in for its own:
// - iphone (WebKit, Safari's engine): the layout keeps its height and the visual viewport shrinks by the keyboard's
//   height while a text field has the focus, and pans down as Safari does so the focused field clears the keyboard
//   (a stand-in visualViewport, as iOS Safari reports it; window.scrollTo(0, 0) undoes the pan, as in Safari).
// - android (Chromium): the layout itself shrinks (interactive-widget=resizes-content), by resizing the window while a
//   text field has the focus.
// - narrow: the iPhone stand-in on a 320 × 568 screen.
// - desktop (Chromium, mouse): no keyboard; a shorter window while typing is not taken for one, and the lists that a
//   phone pulls show a refresh button.
// Checks: sign-in, registration, the phone-change sheet, the product page and the pickup composer keep the focused
// field and their action above the keyboard; the sheet shows «إخفاء لوحة المفاتيح», which closes it; the bottom bar
// steps aside; every text field is at least 16 px (no Safari focus zoom); pull to refresh on the orders list refreshes
// (a real touch drag on Chromium, synthetic touch events on WebKit); dragging the wallet's gold cord moves the cord, not the
// list, and refreshes nothing; drag surfaces own their touch (touch-action), controls are not selectable, and the home
// rail snaps; the checkout's place step keeps its note and its action above the keyboard.
// PLAYWRIGHT_PATH: a Playwright install whose browsers are present (default: this app's).
const playwright = require(process.env.PLAYWRIGHT_PATH || "playwright");
const http = require("http");
const fs = require("fs");
const path = require("path");
const assert = require("node:assert/strict");

const root = path.resolve(process.argv[2] || "../../dist/marketer");
const out = path.resolve(process.argv[3] || "shots/keyboard");
fs.mkdirSync(out, { recursive: true });
const device = process.env.DEVICE || "android";
const engine = process.env.ENGINE || (device === "iphone" ? "webkit" : "chromium");
if (!process.argv[4]) throw Error("usage: node tests/e2e/web-keyboard.cjs <dist/marketer> <screenshots dir> <the site's netlify.toml>");
const toml = fs.readFileSync(path.resolve(process.argv[4]), "utf8");
const csp = toml.match(/Content-Security-Policy = "([^"]+)"/)[1];

const ORDER = "6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b";
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const exp = Math.floor(Date.now() / 1000) + 3600;
const jwt = `${b64({ alg: "HS256" })}.${b64({ sub: "u1", exp, role: "authenticated" })}.sig`;
const user = { id: "u1", aud: "authenticated", role: "authenticated", email: "0912345678@sales.naturecare.local", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" };
const img = "https://img.test/p.png";
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAHnOcQAAAAABJRU5ErkJggg==", "base64");
const product = (i, name, price, cat) => ({ id: "p" + i, name, category_id: cat, description: "وصف " + name, price, max_profit: 5000, max_order_qty: 20, media: [{ kind: "image", url: img }] });
const catalog = { categories: [{ id: "c1", name: "العناية بالبشرة" }, { id: "c2", name: "العناية بالشعر" }], provinces: [{ id: "pr1", name: "دمشق" }], areas: [{ id: "a1", name: "المزة", province_id: "pr1" }],
  products: [product(1, "كريم مرطّب", 45000, "c1"), product(2, "شامبو بالأعشاب الطبيعية للشعر الجاف والمتضرر", 30000, "c2"), product(3, "سيروم فيتامين سي", 80000, "c1"), product(4, "زيت الأرغان", 52000, "c2"), product(5, "صابون الغار", 15000, "c1")] };
const orders = Array.from({ length: 6 }, (_, i) => ({ id: i ? ORDER.slice(0, -1) + i : ORDER, order_no: 101 + i, status: "new", customer_name: "ريم أحمد", customer_phone: "0933111222", customer_address: "المزة",
  created_at: new Date(Date.now() - i * 3600e3).toISOString(), delivery_fee: 5000, total: 55000, assignment_reason: null, items: [{ name: "كريم مرطّب", qty: 1, unit_price: 50000, profit: 5000 }], adjustments: [] }));
// No delivery fee: the pickup composer opens on its amount step.
const statement = { balance: 120000, held: 0, settings: { enabled: true, min: 100, note: "", fee: null }, entries: [], withdrawals: [] };
const calls = {};
// Reading the orders list (the history, or the older endpoint when the history is not there).
const orderReads = () => (calls.marketer_order_history || 0) + (calls.commerce_my_orders || 0);

function answer(u, method, body) {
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
    marketer_home_preferences: { cards: [], goal: null }, marketer_order_edit_requests: [], marketer_activity: { notices: [], unread: 0, followups: [] }, marketer_read_notice: null,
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

// iPhone Safari's keyboard, as the page sees it: the visual viewport shrinks while a text field has the focus, and pans
// down (offsetTop) when the focused field would end under the keyboard, as Safari does; scrollTo(0, 0) undoes the pan.
function iphoneKeyboard(height) {
  const target = new EventTarget();
  const viewport = Object.assign(target, { height: innerHeight, width: innerWidth, offsetTop: 0, offsetLeft: 0, pageTop: 0, pageLeft: 0, scale: 1 });
  Object.defineProperty(window, "visualViewport", { configurable: true, get: () => viewport });
  const editable = (el) => !!el && (el.tagName === "TEXTAREA" || (el.tagName === "INPUT" && !/^(checkbox|radio|range|button|submit|file|hidden)$/i.test(el.type)));
  window.__pans = 0;
  window.__panResets = 0;
  const set = (open) => {
    const next = open ? innerHeight - height : innerHeight;
    let pan = 0;
    if (open) {
      const box = document.activeElement.getBoundingClientRect();
      pan = Math.max(0, Math.min(height, Math.round(box.bottom + 12 - next)));
    }
    if (viewport.height === next && (!open || viewport.offsetTop >= pan)) return;
    viewport.height = next;
    if (pan > viewport.offsetTop) { viewport.offsetTop = pan; window.__pans++; viewport.dispatchEvent(new Event("scroll")); }
    if (!open) viewport.offsetTop = 0;
    viewport.dispatchEvent(new Event("resize"));
  };
  const scrollTo = window.scrollTo.bind(window);
  window.scrollTo = (...args) => {
    const y = typeof args[0] === "object" ? args[0].top : args[1];
    if (y === 0 && viewport.offsetTop) { viewport.offsetTop = 0; window.__panResets++; viewport.dispatchEvent(new Event("scroll")); }
    return scrollTo(...args);
  };
  window.__keyboardHeight = height;
  document.addEventListener("focusin", (event) => { if (editable(event.target)) setTimeout(() => set(true), 60); }, true);
  document.addEventListener("focusout", () => setTimeout(() => set(editable(document.activeElement)), 60), true);
}

const server = http.createServer((q, r) => {
  const url = decodeURIComponent(q.url.split("?")[0]);
  const file = url.startsWith("/marketer/") ? path.join(root, url.slice("/marketer/".length)) : path.join(root, "index.html");
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { r.writeHead(404); return r.end(); }
  const type = { ".js": "text/javascript", ".html": "text/html; charset=utf-8", ".png": "image/png", ".ttf": "font/ttf", ".json": "application/json", ".webmanifest": "application/manifest+json" }[path.extname(file)] || "application/octet-stream";
  r.writeHead(200, { "content-type": type, "content-security-policy": csp });
  fs.createReadStream(file).pipe(r);
}).listen(Number(process.env.PORT || 0), async () => {
  const base = "http://localhost:" + server.address().port;
  // Nothing may reach the real backend: the worker (web/sw.js, tests/e2e/web-pwa.cjs) is kept out, because once it
  // controls the page WebKit sends the page's requests through it past every route, and the browser's proxy refuses
  // every host but this machine.
  const browser = await playwright[engine].launch({ proxy: { server: "http://127.0.0.1:9", bypass: "localhost,127.0.0.1" } });
  const sizes = {
    android: { viewport: { width: 412, height: 915 }, isMobile: engine === "chromium", hasTouch: true, userAgent: "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0 Mobile Safari/537.36" },
    iphone: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: engine !== "firefox", userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1" },
    narrow: { viewport: { width: 320, height: 568 }, hasTouch: true },
    desktop: { viewport: { width: 1280, height: 800 } },
  };
  const size = sizes[device];
  const keyboardHeight = device === "android" ? 330 : device === "iphone" ? 336 : 260;
  const ctx = await browser.newContext({ ...size, deviceScaleFactor: 1, locale: "ar", serviceWorkers: "block" });
  // The install invitation (src/live/web/InstallInvite.tsx) opens by itself on a first visit; these journeys are about
  // other things, so it is marked as already installed (tests/e2e/web-pwa.cjs covers it).
  await ctx.addInitScript(() => { try { localStorage.setItem("naturecare-install-invite", JSON.stringify({ installed: true })); } catch { /* storage refused */ } });
  if (device === "iphone" || device === "narrow") await ctx.addInitScript(iphoneKeyboard, keyboardHeight);
  const desktop = device === "desktop";
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => { if (!(engine === "webkit" && /due to access control checks/.test(e.message))) errors.push(e.message); });
  await page.route("https://img.test/**", (r) => r.fulfill({ body: png, contentType: "image/png" }));
  await page.route("https://kppfaheorfkpifihjcpw.supabase.co/**", async (r) => {
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
    if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers });
    const u = new URL(r.request().url());
    let body = {};
    try { body = JSON.parse(r.request().postData() || "{}"); } catch { /* not JSON */ }
    const result = answer(u, r.request().method(), body);
    const [data, status] = Array.isArray(result) && result.length === 2 && typeof result[1] === "number" ? result : [result, 200];
    return r.fulfill({ status, contentType: "application/json", body: status === 204 ? "" : JSON.stringify(data), headers });
  });
  const tag = `${device}-${engine}`;
  const shot = async (name) => { await page.waitForTimeout(350); await page.screenshot({ path: path.join(out, `${tag}-${name}.png`) }); console.log("capture:", name); };
  const tap = (locator) => (desktop ? locator.click() : locator.tap());
  // Android's stand-in: the window shrinks while a text field has the focus (resizes-content), and grows back after.
  const androidKeyboard = async (open) => {
    if (device !== "android") return;
    await page.setViewportSize({ width: size.viewport.width, height: size.viewport.height - (open ? keyboardHeight : 0) });
  };
  const focus = async (locator) => { await tap(locator); await androidKeyboard(true); await page.waitForTimeout(450); };
  const blur = async () => { await page.evaluate(() => document.activeElement && document.activeElement.blur && document.activeElement.blur()); await androidKeyboard(false); await page.waitForTimeout(350); };
  // Where the keyboard starts, in the page's coordinates: everything that must stay reachable ends above it.
  // What she sees: from the top of Safari's pan (0 when the page is not panned) down to the keyboard.
  const visibleArea = () => page.evaluate(() => { const vv = window.visualViewport; return vv ? { from: vv.offsetTop, to: vv.offsetTop + vv.height } : { from: 0, to: innerHeight }; });
  const keyboardTop = async () => (await visibleArea()).to;
  const above = async (locator, what) => {
    const box = await locator.boundingBox();
    assert.ok(box, `${what}: on screen`);
    const { from, to } = await visibleArea();
    assert.ok(box.y >= from - 1 && box.y + box.height <= to + 1, `${what} sits in view above the keyboard (${Math.round(box.y)}–${Math.round(box.y + box.height)}, seen ${Math.round(from)}–${Math.round(to)})`);
  };
  const focusedAbove = async (what) => {
    const box = await page.evaluate(() => { const el = document.activeElement; const r = el.getBoundingClientRect(); return { y: r.top, height: r.height, name: el.tagName + " " + (el.getAttribute("aria-label") || "") }; });
    const { from, to } = await visibleArea();
    assert.ok(box.y >= from - 1 && box.y + box.height <= to + 1, `${what}: the focused field (${box.name}) is in view above the keyboard (${Math.round(box.y)}–${Math.round(box.y + box.height)}, seen ${Math.round(from)}–${Math.round(to)})`);
  };
  // A frame that made room keeps the top of the screen in view: Safari's pan is undone there (and only there).
  const notPanned = async (what) => {
    if (device !== "iphone" && device !== "narrow") return;
    await page.waitForTimeout(200);
    const top = await page.evaluate(() => window.visualViewport.offsetTop);
    assert.equal(top, 0, `${what}: the page is not left panned (the frame made room itself)`);
  };
  // The action that follows the focused field shows with it whenever both fit between the top of the field's scroller
  // and the keyboard; when they do not (320x568 with its keyboard leaves 308 px), the field wins and the action is one
  // scroll away.
  const aboveWhenRoom = async (locator, what) => {
    const room = await locator.evaluate((action) => {
      const field = document.activeElement;
      let scroller = field.parentElement;
      while (scroller && !(scroller.scrollHeight > scroller.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(scroller).overflowY))) scroller = scroller.parentElement;
      const vv = window.visualViewport;
      const bottom = Math.min(scroller ? scroller.getBoundingClientRect().bottom : innerHeight, vv ? vv.offsetTop + vv.height : innerHeight);
      const top = scroller ? scroller.getBoundingClientRect().top : 0;
      return action.getBoundingClientRect().bottom - field.getBoundingClientRect().top + 32 <= bottom - top;
    });
    if (room) return above(locator, what);
    console.log(`${what}: no room for it beside the focused field at this size; the field comes first`);
  };
  // The focused field ends above the composer's footer too (the footer sits on the keyboard).
  const clearOfFooter = async (what) => {
    const gap = await page.evaluate(() => {
      const footer = document.querySelector('[data-testid="composer-footer"]');
      return footer ? footer.getBoundingClientRect().top - document.activeElement.getBoundingClientRect().bottom : 0;
    });
    assert.ok(gap >= -1, `${what}: the focused field ends above the footer (${Math.round(gap)} px)`);
  };
  const fieldsAtLeast16 = async (where) => {
    const small = await page.evaluate(() => [...document.querySelectorAll("input:not([type=hidden]):not([aria-hidden=true]), textarea")]
      .filter((el) => el.getBoundingClientRect().width > 4)
      .map((el) => [el.getAttribute("aria-label") || el.placeholder || el.name, parseFloat(getComputedStyle(el).fontSize)]).filter(([, px]) => px < 16));
    assert.deepEqual(small, [], `${where}: text fields under 16 px make Safari zoom the page`);
  };
  try {
    await page.goto(base + "/");
    await page.waitForSelector('input[aria-label="رقم الموبايل"]');
    const viewport = await page.evaluate(() => document.querySelector('meta[name="viewport"]').content);
    assert.match(viewport, /interactive-widget=resizes-content/);
    await fieldsAtLeast16("sign-in");

    // Sign-in: the password field focused, the keyboard up: the field and «تسجيل الدخول» stay above it.
    await page.fill('input[aria-label="رقم الموبايل"]', "0912345678");
    await focus(page.locator('input[aria-label="كلمة المرور"]'));
    await focusedAbove("sign-in password");
    await above(page.locator('[aria-label="تسجيل الدخول"]').last(), "«تسجيل الدخول»");
    await notPanned("sign-in");
    await shot("01-sign-in-keyboard");
    await blur();

    // Registration: the last field focused, «إنشاء الحساب» stays reachable above the keyboard.
    await tap(page.getByRole("button", { name: "إنشاء حساب جديد", exact: true }));
    await page.getByRole("heading", { name: "إنشاء حساب مسوّقة", exact: true }).waitFor();
    await page.waitForTimeout(700);
    await fieldsAtLeast16("registration");
    const lastField = page.locator("input:not([type=hidden]):not([aria-hidden=true])").last();
    await focus(lastField);
    await focusedAbove("registration, last field");
    const create = page.getByRole("button", { name: /إنشاء الحساب|إرسال طلب الانضمام|إنشاء حساب/ }).last();
    await above(create, "the registration's send button");
    await shot("02-register-keyboard");
    await blur();
    await page.goBack({ waitUntil: "commit" }).catch(() => {});
    await page.getByRole("heading", { name: "تسجيل الدخول", exact: true }).waitFor();

    await page.fill('input[aria-label="رقم الموبايل"]', "0912345678");
    await page.fill('input[aria-label="كلمة المرور"]', "good");
    await blur();
    await tap(page.locator('[aria-label="تسجيل الدخول"]').last());
    await page.waitForSelector("text=أهلاً ليلى");

    if (desktop) {
      // A computer cannot pull: the orders list shows «تحديث», which turns, refreshes and says so.
      await tap(page.getByRole("tab", { name: "طلباتي", exact: true }));
      await page.getByRole("button", { name: /^طلب 101،/ }).waitFor();
      const refresh = page.getByRole("button", { name: "تحديث", exact: true });
      await refresh.waitFor();
      const before = orderReads();
      await refresh.click();
      await page.getByText(/تم التحديث/).first().waitFor({ timeout: 4000 });
      assert.ok(orderReads() > before, "the button refreshed the orders");
      await shot("d1-orders-refreshed");
      // The keyboard reaches it too: Enter on the focused button refreshes again.
      await refresh.focus();
      const again = orderReads();
      await page.keyboard.press("Enter");
      await page.waitForTimeout(1400);
      assert.ok(orderReads() > again, "Enter on «تحديث» refreshes");
      // A shorter window while typing (a resize, a docked DevTools) is not an on-screen keyboard: the bar stays.
      await page.locator('input[aria-label="بحث"]:visible').first().click();
      await page.setViewportSize({ width: 1280, height: 600 });
      await page.waitForTimeout(500);
      assert.equal(await page.locator('[data-testid="bottom-navigation"]').isVisible(), true, "a computer's shorter window keeps the bottom bar");
      await shot("d2-orders-short-window-typing");
      await page.setViewportSize({ width: 1280, height: 800 });
      await blur();
      // The wallet: «تحديث» beside the list's title, and «تم التحديث» once it is done.
      await tap(page.getByRole("tab", { name: "حسابي", exact: true }));
      await tap(page.getByRole("button", { name: "الرصيد وكشف الحركات" }).first());
      const walletRefresh = page.getByRole("button", { name: "تحديث", exact: true }).first();
      await walletRefresh.waitFor();
      await page.waitForTimeout(600);
      const statements = calls.earnings_my_statement || 0;
      await walletRefresh.click();
      await page.getByText("تم التحديث", { exact: true }).first().waitFor({ timeout: 4000 });
      assert.ok((calls.earnings_my_statement || 0) > statements, "the wallet's «تحديث» read the statement again");
      await shot("d3-wallet-refreshed");
      assert.deepEqual(errors, [], "no runtime errors");
      console.log("web keyboard journey passed:", tag);
      return;
    }

    // Home: the catalogue rail snaps on the web too; controls are not selectable on a long press.
    const snap = await page.evaluate(() => {
      const cards = [...document.querySelectorAll('[role="button"]')].filter((el) => getComputedStyle(el).scrollSnapAlign !== "none");
      const rail = cards[0] && (() => { for (let n = cards[0].parentElement; n; n = n.parentElement) if (getComputedStyle(n).scrollSnapType !== "none") return getComputedStyle(n).scrollSnapType; })();
      const button = document.querySelector('[role="button"]');
      return { cards: cards.length, rail, select: button && getComputedStyle(button).webkitUserSelect || getComputedStyle(button).userSelect,
        overscroll: getComputedStyle(document.documentElement).overscrollBehaviorY };
    });
    assert.ok(snap.cards >= 4, "the rail's cards snap: " + JSON.stringify(snap));
    assert.match(String(snap.rail), /x mandatory/);
    assert.equal(snap.select, "none", "a long press on a control selects nothing");
    assert.equal(snap.overscroll, "none", "the browser's own pull-to-refresh is off");
    await shot("03-home");

    // The products search: 16 px (no zoom), and the bottom bar steps aside while typing.
    await tap(page.getByRole("tab", { name: "المنتجات", exact: true }));
    const search = page.locator('[data-testid="products-search"], input[aria-label="بحث"]').first();
    await search.waitFor();
    await fieldsAtLeast16("products search");
    await focus(search);
    assert.equal(await page.locator('[data-testid="bottom-navigation"]').isVisible(), false, "the bottom bar steps aside while the keyboard is up");
    await shot("04-products-search-keyboard");
    await blur();
    await page.locator('[data-testid="bottom-navigation"]').waitFor();

    // A product: typing the profit keeps «أضيفي إلى السلة» on the keyboard.
    await tap(page.getByRole("button", { name: /كريم مرطّب/ }).first());
    const profit = page.locator('input[aria-label^="ربحك لكل قطعة"]').first();
    await profit.waitFor();
    await fieldsAtLeast16("product");
    await focus(profit);
    await focusedAbove("product profit");
    await above(page.getByRole("button", { name: /أضيفي إلى السلة|تحديث السلة/ }).last(), "«أضيفي إلى السلة»");
    await shot("05-product-profit-keyboard");
    await page.keyboard.type("5000");
    await blur();

    // The checkout: the place step's note focused keeps the note and its action above the keyboard, and the page is not
    // left panned (its frame made room). Before, only Safari's own pan showed the note, and the app took it away.
    await tap(page.getByRole("button", { name: /أضيفي إلى السلة|تحديث السلة/ }).last());
    await page.waitForTimeout(800);
    await tap(page.getByRole("button", { name: /السلة/ }).first());
    await page.getByTestId("profit-discard").click();
    await tap(page.getByRole("button", { name: "إتمام الطلب" }).last());
    const customerName = page.locator('input[aria-label="اسم الزبون"]').first();
    await customerName.waitFor();
    await customerName.fill("ريم أحمد");
    await page.locator('input[aria-label="رقم موبايل الزبون"]').first().fill("0933111222");
    await blur();
    await tap(page.getByRole("button", { name: "التالي" }).last());
    const note = page.locator('textarea[aria-label^="ملاحظة"], input[aria-label^="ملاحظة"]').first();
    await note.waitFor();
    await page.waitForTimeout(600);
    await fieldsAtLeast16("checkout");
    await focus(note);
    await page.waitForTimeout(500);
    await focusedAbove("checkout note");
    await notPanned("checkout note");
    await aboveWhenRoom(page.getByRole("button", { name: /مراجعة السعر|التالي: طريقة الدفع/ }).last(), "the place step's action");
    await shot("05b-checkout-note-keyboard");
    await blur();
    // Back to the tabs: the header's «رجوع» walks the steps and the layers (the cart, the product) until none is left.
    for (let step = 0; step < 8 && await page.getByTestId("shell-layer").count(); step++) {
      await tap(page.getByRole("button", { name: "رجوع", exact: true }).first());
      await page.waitForTimeout(700);
    }
    await page.getByTestId("shell-layer").waitFor({ state: "detached" });

    // The orders search is 16 px; pull to refresh at the top of the list refreshes it (a real touch drag on Chromium).
    await tap(page.getByRole("tab", { name: "طلباتي", exact: true }));
    await page.getByRole("button", { name: /^طلب 101،/ }).waitFor();
    await fieldsAtLeast16("orders");
    if (engine === "chromium") {
      const before = orderReads();
      const card = await page.getByRole("button", { name: /^طلب 102،/ }).boundingBox();
      const cdp = await ctx.newCDPSession(page);
      const x = Math.round(card.x + card.width / 2), y = Math.round(card.y + 10);
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
      for (let step = 1; step <= 14; step++) {
        await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y + step * 16 }] });
        await page.waitForTimeout(16);
      }
      await page.waitForTimeout(120);
      const mark = await page.locator('[data-testid="pull-refresh"]').first().boundingBox();
      assert.ok(mark && mark.y > 0, "the pull mark comes down with the finger");
      await page.screenshot({ path: path.join(out, `${tag}-06-orders-pulling.png`) });
      console.log("capture: 06-orders-pulling");
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await page.waitForTimeout(150);
      await page.screenshot({ path: path.join(out, `${tag}-07-orders-refreshing.png`) });
      console.log("capture: 07-orders-refreshing");
      await page.waitForFunction((n) => true, before);
      await page.waitForTimeout(900);
      assert.ok(orderReads() > before, "the pull refreshed the orders");
      await page.getByText(/تم التحديث/).first().waitFor({ timeout: 4000 });
      await shot("08-orders-refreshed");
    } else {
      // WebKit: Playwright cannot drive a real touch drag (and WebKit's Touch has no constructor here), so the same pull is
      // made of touch events carrying the finger's place, dispatched on the card under it.
      const before = orderReads();
      const card = await page.getByRole("button", { name: /^طلب 102،/ }).boundingBox();
      const result = await page.evaluate(async ({ x, y }) => {
        const target = document.elementFromPoint(x, y);
        const touch = (at) => ({ identifier: 1, target, clientX: x, clientY: at, pageX: x, pageY: at });
        const fire = (type, at) => {
          const event = new Event(type, { bubbles: true, cancelable: true, composed: true });
          const list = at == null ? [] : [touch(at)];
          Object.defineProperties(event, { touches: { value: list }, targetTouches: { value: list }, changedTouches: { value: [touch(at ?? y)] } });
          target.dispatchEvent(event);
        };
        fire("touchstart", y);
        for (let step = 1; step <= 14; step++) { fire("touchmove", y + step * 16); await new Promise((done) => setTimeout(done, 16)); }
        await new Promise((done) => setTimeout(done, 120));
        const mark = document.querySelector('[data-testid="pull-refresh"]');
        const shown = mark ? getComputedStyle(mark).opacity : "none";
        fire("touchend");
        return shown;
      }, { x: Math.round(card.x + card.width / 2), y: Math.round(card.y + 10) });
      assert.equal(result, "1", "the pull mark comes down with the touches (WebKit)");
      await page.waitForTimeout(1100);
      assert.ok(orderReads() > before, "the pull refreshed the orders (WebKit)");
      await page.getByText(/تم التحديث/).first().waitFor({ timeout: 4000 });
      await shot("08-orders-refreshed");
    }
    // No refresh button on a phone (the list pulls).
    assert.equal(await page.getByRole("button", { name: "تحديث", exact: true }).count(), 0, "a touch screen pulls; it shows no refresh button");

    // The phone-change sheet: the field focused, «حفظ التغيير» and the sheet's title stay on screen, «إخفاء لوحة
    // المفاتيح» appears and puts the keyboard away.
    await tap(page.getByRole("tab", { name: "حسابي", exact: true }));
    await tap(page.getByRole("button", { name: /الملف الشخصي/ }).first());
    const phoneRow = page.getByRole("button", { name: "تغيير رقم الموبايل", exact: true }).first();
    await phoneRow.waitFor();
    await tap(phoneRow);
    await page.getByTestId("sheet-title").waitFor();
    await page.waitForTimeout(400);
    const sheetField = page.locator('[role="dialog"] input:not([type=hidden]):not([aria-hidden=true])').first();
    await fieldsAtLeast16("phone sheet");
    await focus(sheetField);
    await page.waitForTimeout(300);
    await focusedAbove("phone sheet field");
    // «حفظ التغيير» is the sheet's footer, which rides on the keyboard: reachable at every size, 320 × 568 included.
    await above(page.getByRole("button", { name: "حفظ التغيير" }).last(), "«حفظ التغيير»");
    await above(page.getByTestId("sheet-title"), "the sheet's title");
    await notPanned("phone sheet");
    const hide = page.getByRole("button", { name: "إخفاء لوحة المفاتيح" });
    await hide.waitFor();
    await shot("09-phone-sheet-keyboard");
    await tap(hide);
    await androidKeyboard(false);
    await hide.waitFor({ state: "hidden" });
    await shot("10-phone-sheet-keyboard-hidden");
    await page.goBack({ waitUntil: "commit" }).catch(() => {});
    await page.getByTestId("sheet-title").waitFor({ state: "hidden" });

    // The wallet: the gold cord owns its touch; the pickup composer's amount keeps «مراجعة وتأكيد» on the keyboard and,
    // back from the review, «تعديل المبلغ» focuses the field inside the tap (Safari raises the keyboard only then).
    await page.goBack({ waitUntil: "commit" }).catch(() => {});
    await tap(page.getByRole("tab", { name: "حسابي", exact: true }));
    await tap(page.getByRole("button", { name: "الرصيد وكشف الحركات" }).first());
    await tap(page.getByRole("button", { name: "سجل طلبات القبض" }).first());
    await page.getByRole("heading", { name: "سجل طلبات القبض", exact: true }).waitFor();
    await page.waitForTimeout(2500); // the tag falls, bounces and settles
    await shot("11-wallet-pickups");
    const open = page.getByRole("button", { name: "طلب قبض جديد" }).first();
    const cordOwns = await open.evaluate((button) => { for (let node = button; node; node = node.parentElement) if (getComputedStyle(node).touchAction === "none") return true; return false; });
    assert.ok(cordOwns, "the cord's weight owns its touch (touch-action: none on the weight)");
    const amount = page.locator('input[aria-label^="المبلغ"]').first();
    if (engine === "chromium") {
      // Dragging the weight down: the cord stretches and opens the composer; the list under it neither moves nor
      // refreshes (the list's pull leaves a drag surface alone).
      const statements = calls.earnings_my_statement || 0;
      const box = await open.boundingBox();
      const cdp = await ctx.newCDPSession(page);
      const x = Math.round(box.x + box.width / 2), y = Math.round(box.y + box.height / 2);
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
      for (let step = 1; step <= 16; step++) {
        await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y + step * 12 }] });
        await page.waitForTimeout(20);
      }
      await page.waitForTimeout(150);
      const lists = await page.evaluate(() => [...document.querySelectorAll('[data-testid="pull-refresh"]')].map((mark) => {
        const moved = getComputedStyle(mark.previousElementSibling).transform;
        const shift = moved === "none" ? 0 : Number(moved.replace(/^matrix\(|\)$/g, "").split(",")[5]);
        return { shift, opacity: Number(getComputedStyle(mark).opacity) };
      }));
      assert.ok(lists.length >= 1, "the wallet's lists pull");
      for (const list of lists) {
        assert.equal(list.shift, 0, "the list stays put under the cord");
        assert.equal(list.opacity, 0, "no pull mark under the cord");
      }
      await shot("11b-wallet-cord-pulled");
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await amount.waitFor({ timeout: 6000 });
      await page.waitForTimeout(600);
      assert.equal(calls.earnings_my_statement || 0, statements, "the cord opens the composer and refreshes nothing");
    } else {
      await tap(open);
      await amount.waitFor({ timeout: 6000 });
    }
    await page.waitForTimeout(800);
    await focus(amount);
    await page.keyboard.type("50000");
    await page.waitForTimeout(400);
    await focusedAbove("pickup amount");
    await clearOfFooter("pickup amount");
    await notPanned("pickup amount");
    await above(page.getByRole("button", { name: "مراجعة وتأكيد" }).last(), "«مراجعة وتأكيد»");
    await shot("12-composer-amount-keyboard");
    await tap(page.getByRole("button", { name: "مراجعة وتأكيد" }).last());
    await androidKeyboard(false);
    const edit = page.getByRole("button", { name: "تعديل المبلغ" }).first();
    await edit.waitFor();
    await page.waitForTimeout(500);
    const focusedInTap = await edit.evaluate((button) => {
      button.click();
      const active = document.activeElement;
      return !!active && active.tagName === "INPUT" && /^المبلغ/.test(active.getAttribute("aria-label") || "");
    });
    assert.ok(focusedInTap, "«تعديل المبلغ» focuses the amount inside the tap");
    await androidKeyboard(true);
    await page.waitForTimeout(500);
    await focusedAbove("pickup amount, back from the review");
    await clearOfFooter("pickup amount, back from the review");
    await shot("13-composer-edit-amount-focused");
    await blur();

    if (device === "iphone" || device === "narrow") {
      // The stand-in did pan like Safari, and the frames that made room undid it.
      const [pans, resets] = await page.evaluate(() => [window.__pans, window.__panResets]);
      console.log(`Safari stand-in: ${pans} pans, ${resets} undone by a frame that made room`);
      assert.ok(pans > 0 && resets > 0, "the journey exercised Safari's pan and its reset");
    }
    assert.deepEqual(errors, [], "no runtime errors");
    console.log("web keyboard journey passed:", tag);
  } finally {
    await browser.close();
    server.close();
  }
});
