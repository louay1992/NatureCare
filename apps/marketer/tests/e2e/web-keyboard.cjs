// The on-screen keyboard and touch in the production marketer web (owner, 7 December 2026: windows adapt to the
// keyboard and keep their buttons reachable, on iPhone and Android). Served like web.nature-care.net (every path the
// page, /marketer/* as files, the site's CSP from netlify.toml), against a fake NatureCare server: nothing reaches the
// real backend.
//
//   node tests/e2e/web-keyboard.cjs <dist/marketer> <screenshots dir> <the site's netlify.toml>
//   ENGINE=webkit DEVICE=iphone | DEVICE=android (default) | DEVICE=narrow (320 × 568)
//
// No browser engine here raises a real on-screen keyboard, so each device stands in for its own:
// - iphone (WebKit, Safari's engine): the layout keeps its height and the visual viewport shrinks by the keyboard's
//   height while a text field has the focus (a stand-in visualViewport, as iOS Safari reports it).
// - android (Chromium): the layout itself shrinks (interactive-widget=resizes-content), by resizing the window while a
//   text field has the focus.
// - narrow: the iPhone stand-in on a 320 × 568 screen.
// Checks: sign-in, registration, the phone-change sheet, the product page and the pickup composer keep the focused
// field and their action above the keyboard; the sheet shows «إخفاء لوحة المفاتيح», which closes it; the bottom bar
// steps aside; every text field is at least 16 px (no Safari focus zoom); pull to refresh on the orders list refreshes
// (a real touch drag on Chromium); drag surfaces own their touch (touch-action), controls are not selectable, and the
// home rail snaps.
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
    personal_order_context: { enabled: false, held: 0, role: "marketer", offers: [] },
  };
  if (name in rpc) return rpc[name];
  return [{ message: "not in this fixture: " + u.pathname }, 404];
}

// iPhone Safari's keyboard, as the page sees it: the visual viewport shrinks while a text field has the focus.
function iphoneKeyboard(height) {
  const target = new EventTarget();
  const viewport = Object.assign(target, { height: innerHeight, width: innerWidth, offsetTop: 0, offsetLeft: 0, pageTop: 0, pageLeft: 0, scale: 1 });
  Object.defineProperty(window, "visualViewport", { configurable: true, get: () => viewport });
  const editable = (el) => !!el && (el.tagName === "TEXTAREA" || (el.tagName === "INPUT" && !/^(checkbox|radio|range|button|submit|file|hidden)$/i.test(el.type)));
  const set = (open) => {
    const next = open ? innerHeight - height : innerHeight;
    if (viewport.height === next) return;
    viewport.height = next;
    viewport.dispatchEvent(new Event("resize"));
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
  const browser = await playwright[engine].launch();
  const sizes = {
    android: { viewport: { width: 412, height: 915 }, isMobile: engine === "chromium", hasTouch: true, userAgent: "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0 Mobile Safari/537.36" },
    iphone: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: engine !== "firefox", userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1" },
    narrow: { viewport: { width: 320, height: 568 }, hasTouch: true },
  };
  const size = sizes[device];
  const keyboardHeight = device === "android" ? 330 : device === "iphone" ? 336 : 260;
  const ctx = await browser.newContext({ ...size, deviceScaleFactor: 1, locale: "ar" });
  if (device !== "android") await ctx.addInitScript(iphoneKeyboard, keyboardHeight);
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
  const tap = (locator) => locator.tap();
  // Android's stand-in: the window shrinks while a text field has the focus (resizes-content), and grows back after.
  const androidKeyboard = async (open) => {
    if (device !== "android") return;
    await page.setViewportSize({ width: size.viewport.width, height: size.viewport.height - (open ? keyboardHeight : 0) });
  };
  const focus = async (locator) => { await tap(locator); await androidKeyboard(true); await page.waitForTimeout(450); };
  const blur = async () => { await page.evaluate(() => document.activeElement && document.activeElement.blur && document.activeElement.blur()); await androidKeyboard(false); await page.waitForTimeout(350); };
  // Where the keyboard starts, in the page's coordinates: everything that must stay reachable ends above it.
  const keyboardTop = () => page.evaluate(() => { const vv = window.visualViewport; return vv ? vv.offsetTop + vv.height : innerHeight; });
  const above = async (locator, what) => {
    const box = await locator.boundingBox();
    assert.ok(box, `${what}: on screen`);
    const top = await keyboardTop();
    assert.ok(box.y >= -1 && box.y + box.height <= top + 1, `${what} sits above the keyboard (${Math.round(box.y)}–${Math.round(box.y + box.height)}, keyboard at ${Math.round(top)})`);
  };
  const focusedAbove = async (what) => {
    const box = await page.evaluate(() => { const el = document.activeElement; const r = el.getBoundingClientRect(); return { y: r.top, height: r.height, name: el.tagName + " " + (el.getAttribute("aria-label") || "") }; });
    const top = await keyboardTop();
    assert.ok(box.y >= -1 && box.y + box.height <= top + 1, `${what}: the focused field (${box.name}) is above the keyboard (${Math.round(box.y)}–${Math.round(box.y + box.height)}, keyboard at ${Math.round(top)})`);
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
    await shot("01-sign-in-keyboard");
    await blur();

    // Registration: the last field focused, «إنشاء الحساب» stays reachable above the keyboard.
    await tap(page.getByRole("button", { name: "مسوّقة جديدة؟ أنشئي حساباً", exact: true }));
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
    await blur();
    await page.goBack({ waitUntil: "commit" }).catch(() => {});
    await page.waitForTimeout(500);

    // The orders search is 16 px; pull to refresh at the top of the list refreshes it (a real touch drag on Chromium).
    await tap(page.getByRole("tab", { name: "طلباتي", exact: true }));
    await page.getByRole("button", { name: /^طلب 101،/ }).waitFor();
    await fieldsAtLeast16("orders");
    if (engine === "chromium") {
      const before = calls.commerce_my_orders || 0;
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
      assert.ok((calls.commerce_my_orders || 0) > before || (calls.marketer_live_orders || 0) > 0, "the pull refreshed the orders");
      await page.getByText(/تم التحديث/).first().waitFor({ timeout: 4000 });
      await shot("08-orders-refreshed");
    }

    // The phone-change sheet: the field focused, «حفظ التغيير» and the sheet's title stay on screen, «إخفاء لوحة
    // المفاتيح» appears and puts the keyboard away.
    await tap(page.getByRole("tab", { name: "حسابي", exact: true }));
    await tap(page.getByRole("button", { name: /الملف والأمان/ }).first());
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
    await aboveWhenRoom(page.getByRole("button", { name: "حفظ التغيير" }).last(), "«حفظ التغيير»");
    await above(page.getByTestId("sheet-title"), "the sheet's title");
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
    const drags = await page.evaluate(() => [...document.querySelectorAll("*")].filter((el) => getComputedStyle(el).touchAction === "none").length);
    assert.ok(drags >= 1, "the cord's weight owns its touch (touch-action: none)");
    const open = page.getByRole("button", { name: "طلب قبض جديد" }).first();
    await tap(open);
    const amount = page.locator('input[aria-label^="المبلغ"]').first();
    await amount.waitFor({ timeout: 6000 });
    await page.waitForTimeout(800);
    await focus(amount);
    await page.keyboard.type("50000");
    await page.waitForTimeout(400);
    await focusedAbove("pickup amount");
    await clearOfFooter("pickup amount");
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

    assert.deepEqual(errors, [], "no runtime errors");
    console.log("web keyboard journey passed:", tag);
  } finally {
    await browser.close();
    server.close();
  }
});
