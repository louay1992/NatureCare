// The shop's commerce screens after the Apple pass (P2 of the native/Apple plan, 8 December 2026), in the production
// marketer web: served like web.nature-care.net (every path the page, /marketer/* as files, the site's CSP from
// netlify.toml), against a fake NatureCare server. Nothing reaches the real backend: the browser's proxy refuses every
// host but this machine and page.route answers the NatureCare server.
//
//   node tests/e2e/apple-shop.cjs <dist/marketer> <screenshots dir> <the site's netlify.toml>
//   DEVICE=iphone (WebKit 390 × 844) | iphone-se (WebKit 375 × 667) | android (Chromium 412 × 915, default) |
//          android-small (360 × 800) | narrow (320 × 568) | desktop (1280 × 800)
//   REDUCED_MOTION=1 (the system setting), TEXT_SIZE=larger (the app's «أكبر»), THEME=night (the app's «ليلي»),
//   SCALE=2 (screenshots at 2×)
//
// Checks, in one visit:
// - Home's balance panel joins the stage only once the wallet answers: no loading words and no failure line meanwhile
//   (main's home stage, #272, replaced the card that waited as a block and offered a retry).
// - The pricing sheet keeps its decision buttons and its error in the footer with the keyboard down; with it up the field
//   she types in stays in view (after an error too, 320 px with the largest text included) with the primary action.
// - The shop cards use the kit's type roles: no text under 13 px, line heights that keep Arabic marks, two lines
//   reserved for the name at her text size.
// - The catalogue's price filter says that «إلى» is below «من» while she types, and its button waits.
// - The checkout with a payment step: a refused send shows its reason right above «تأكيد وإرسال الطلب», and the
//   browser's Back walks review → payment → place → customer before it leaves the checkout.
// - The personal shop: a search with no result offers to clear it; a failed cancel says so inside its sheet.
// - The personal checkout: the address and «مراجعة السعر والرصيد» above the keyboard, a refused review right above that
//   button with the keyboard closed and open, and a page that grows back with the window when the keyboard closes.
// «In view» is a hit test (elementFromPoint), not only a bounding box: a clipped or covered element fails.
// PLAYWRIGHT_PATH: a Playwright install whose browsers are present (default: require("playwright")).
/* global Buffer */
const playwright = require(process.env.PLAYWRIGHT_PATH || "playwright");
const http = require("http");
const fs = require("fs");
const path = require("path");
const assert = require("node:assert/strict");
const { openAllProducts } = require("./products-entry.cjs");

const root = path.resolve(process.argv[2] || "../../dist/marketer");
const out = path.resolve(process.argv[3] || "shots/apple-shop");
fs.mkdirSync(out, { recursive: true });
if (!process.argv[4]) throw Error("usage: node tests/e2e/apple-shop.cjs <dist/marketer> <screenshots dir> <the site's netlify.toml>");
const csp = fs.readFileSync(path.resolve(process.argv[4]), "utf8").match(/Content-Security-Policy = "([^"]+)"/)[1];
const device = process.env.DEVICE || "android";
const reduced = process.env.REDUCED_MOTION === "1";
const larger = process.env.TEXT_SIZE === "larger";
const night = process.env.THEME === "night";

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const exp = Math.floor(Date.now() / 1000) + 3600;
const jwt = `${b64({ alg: "HS256" })}.${b64({ sub: "u1", exp, role: "authenticated" })}.sig`;
const user = { id: "u1", aud: "authenticated", role: "authenticated", email: "0912345678@sales.naturecare.local", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" };
const img = "https://img.test/p.png";
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAHnOcQAAAAABJRU5ErkJggg==", "base64");
const product = (i, name, price, cat, summary) => ({ id: "p" + i, name, category_id: cat, description: "وصف " + name, summary, price, max_profit: 5000, max_order_qty: 20, media: [{ kind: "image", url: img }] });
const catalog = { categories: [{ id: "c1", name: "العناية بالبشرة" }, { id: "c2", name: "العناية بالشعر" }], provinces: [{ id: "pr1", name: "دمشق" }], areas: [{ id: "a1", name: "المزة", province_id: "pr1" }],
  products: [product(1, "كريم مرطّب", 45000, "c1", "ترطيب يدوم طوال اليوم"), product(2, "شامبو بالأعشاب الطبيعية للشعر الجاف والمتضرر مع زيت الأرغان", 30000, "c2", "للشعر الجاف"),
    product(3, "سيروم فيتامين سي", 80000, "c1"), product(4, "زيت الأرغان", 52000, "c2"), product(5, "صابون الغار", 15000, "c1")] };
const pricing = { id: "pricing-1", order_id: "o1", order_no: 101, customer_name: "ريم أحمد", status: "pending", captain: "سامي", created_at: new Date().toISOString(),
  items: [{ product_id: "p2", name: "شامبو", qty: 2, price: 30000, max_profit: 5000 }] };
const orders = [{ id: "o1", order_no: 101, status: "new", customer_name: "ريم أحمد", customer_phone: "0933111222", customer_address: "المزة", created_at: new Date().toISOString(),
  delivery_fee: 5000, total: 55000, assignment_reason: null, items: [{ name: "كريم مرطّب", qty: 1, unit_price: 50000, profit: 5000 }], adjustments: [] }];
const statement = { balance: 120000, held: 0, settings: { enabled: true, min: 100, note: "", fee: null }, entries: [], withdrawals: [] };
const personal = { enabled: true, name: "ليلى حسن", phone: "0912345678", role: "supervisor", available: 120000, held: 50000, offers: [], team_id: "t1",
  teams: [{ id: "t1", name: "فريق دمشق" }], areas: [{ id: "a1", name: "المزة", province_id: "pr1", delivery_fee: 5000 }],
  products: catalog.products.map((p) => ({ id: p.id, name: p.name, description: p.description, price: p.price - 5000, image: img, max_order_qty: 5 })) };
const personalOrders = [{ id: "po1", order_no: 501, status: "new", state: "held", created_at: new Date().toISOString(), total: 50000, items_total: 45000, delivery_fee: 5000,
  customer_address: "المزة، شارع الجلاء", customer_name: "ليلى حسن", customer_phone: "0912345678", items: [{ name: "كريم مرطّب", qty: 1, unit_price: 40000 }] }];
const refusal = "نفدت الكمية المتاحة من كريم مرطّب. خفّفي الكمية ثم أعيدي المراجعة.";
// The wallet answers slowly and fails until the journey lets it through; the personal shop's context answers slowly.
const wallet = { slow: 4000, fails: true, hold: night };
const personalQuote = { fails: true, refusal: "تعذّرت مراجعة السعر الآن. أعيدي المحاولة بعد قليل." };
const calls = {};

async function answer(u, body) {
  const name = u.pathname.split("/").pop();
  calls[name] = (calls[name] || 0) + 1;
  if (u.pathname.endsWith("/auth/v1/token")) return body.password === "good" ? { access_token: jwt, refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: exp, user } : [{ error_description: "Invalid login credentials", error: "invalid_grant" }, 400];
  if (u.pathname.endsWith("/auth/v1/settings")) return { external: { google: false }, disable_signup: true };
  if (u.pathname.endsWith("/auth/v1/user")) return { ...user, identities: [] };
  if (u.pathname.endsWith("/auth/v1/logout")) return [null, 204];
  if (u.pathname.endsWith("/functions/v1/app-diagnostics")) return [{ accepted: true }, 202];
  if (name === "earnings_my_statement") {
    while (wallet.hold) await new Promise((resolve) => setTimeout(resolve, 100));
    await new Promise((resolve) => setTimeout(resolve, wallet.slow));
    return wallet.fails ? [{ message: "upstream unavailable" }, 503] : statement;
  }
  if (name === "personal_order_context" || name === "personal_order_access") { await new Promise((resolve) => setTimeout(resolve, 1200)); return personal; }
  if (name === "marketer_availability_check") return {
    province_id: body.p_province, area_id: body.p_area,
    items: body.p_items.map(({ product_id, qty }) => ({ product_id, qty, state: "immediate" })),
  };
  if (name === "commerce_quote_order_v2" || name === "commerce_quote_order") {
    const items = body.p_items.filter((item) => item.product_id);
    const itemsTotal = items.reduce((sum, item) => sum + item.qty * (45000 + item.profit), 0);
    return { revision: "rev1", items_total: itemsTotal, delivery_fee: 5000, area_fee: 5000, door_fee: 0, delivery_mode: "street", payment_method: "cash", total: itemsTotal + 5000,
      items: items.map((item) => ({ product_id: item.product_id, name: "كريم مرطّب", qty: item.qty, unit_price: 45000 + item.profit, profit: item.profit })) };
  }
  // A refusal the server gives for a reason (definitive): the checkout shows it where she pressed.
  if (name === "commerce_submit_order_v2" || name === "commerce_submit_order") return [{ message: refusal, code: "P0001" }, 400];
  if (name === "marketer_decide_order_edit") return [{ message: "تعذّر حفظ قرارك الآن. أعيدي المحاولة.", code: "P0001" }, 400];
  if (name === "personal_order_cancel") return [{ message: "تعذّر إلغاء الطلب الآن. بقي الطلب كما هو.", code: "P0001" }, 400];
  // The personal checkout's price review: refused once (the journey checks where that shows), then answered.
  if (name === "personal_order_quote") {
    if (personalQuote.fails) return [{ message: personalQuote.refusal, code: "P0001" }, 400];
    const items = body.p_items.map((item) => ({ product_id: item.product_id, name: "كريم مرطّب", qty: item.qty, unit_price: 40000 }));
    const itemsTotal = items.reduce((sum, item) => sum + item.qty * item.unit_price, 0);
    return { items, items_total: itemsTotal, delivery_fee: 5000, total: itemsTotal + 5000, available: 120000, remaining: 120000 - itemsTotal - 5000 };
  }
  const rpc = {
    staff_password_changed: { must_change_password: false },
    staff_my_profile: { name: "ليلى حسن", role: "marketer", team: "فريق دمشق", membership: "approved", province: "دمشق", must_change_password: false },
    marketer_home_card_feed: [], app_brand_logo: null, marketer_live_orders: { as_of: new Date().toISOString(), orders: [] },
    marketer_home_preferences: { cards: ["balance"], goal: null }, marketer_order_edit_requests: [pricing],
    marketer_activity: { notices: [], unread: 0, followups: [] }, marketer_read_notice: null,
    marketer_profit_preferences: {}, marketer_save_profit_preference: null, marketer_account: { id: "u1", name: "ليلى حسن", phone: "0912345678", avatar_path: null },
    commerce_catalog: catalog, commerce_my_orders: orders, marketer_order_history: orders, commerce_my_order_events: [],
    marketer_order_followup: null, marketer_order_revisions: null,
    commerce_checkout_options: { door_enabled: true, door_fee: 3000, shamcash_enabled: false, methods: ["cash"] },
    goals_home: { enabled: false }, team_challenges: { enabled: false },
    marketer_google_signup_status: { available: false, eligible: false },
    personal_order_list: personalOrders,
  };
  if (name in rpc) return rpc[name];
  return [{ message: "not in this fixture: " + u.pathname }, 404];
}

// iPhone Safari's keyboard, as the page sees it (the same stand-in as web-keyboard.cjs): the visual viewport shrinks
// while a text field has the focus.
function iphoneKeyboard(height) {
  const target = new EventTarget();
  const viewport = Object.assign(target, { height: innerHeight, offsetTop: 0, offsetLeft: 0, pageTop: 0, pageLeft: 0, scale: 1 });
  // Read live: at the time this script runs the page has not applied its viewport tag yet (and a 2× screenshot context
  // reports device pixels then), so a copied width would claim a tablet.
  Object.defineProperty(viewport, "width", { get: () => document.documentElement.clientWidth || innerWidth });
  let opened = false;
  window.addEventListener("resize", () => { if (!opened) viewport.height = innerHeight; });
  Object.defineProperty(window, "visualViewport", { configurable: true, get: () => viewport });
  const editable = (el) => !!el && (el.tagName === "TEXTAREA" || (el.tagName === "INPUT" && !/^(checkbox|radio|range|button|submit|file|hidden)$/i.test(el.type)));
  const set = (open) => {
    const next = open ? innerHeight - height : innerHeight;
    let pan = 0;
    if (open) {
      const box = document.activeElement.getBoundingClientRect();
      pan = Math.max(0, Math.min(height, Math.round(box.bottom + 12 - next)));
    }
    if (viewport.height === next && (!open || viewport.offsetTop >= pan)) return;
    viewport.height = next;
    opened = open;
    if (pan > viewport.offsetTop) { viewport.offsetTop = pan; viewport.dispatchEvent(new Event("scroll")); }
    if (!open) viewport.offsetTop = 0;
    viewport.dispatchEvent(new Event("resize"));
  };
  const scrollTo = window.scrollTo.bind(window);
  window.scrollTo = (...args) => {
    const y = typeof args[0] === "object" ? args[0].top : args[1];
    if (y === 0 && viewport.offsetTop) { viewport.offsetTop = 0; viewport.dispatchEvent(new Event("scroll")); }
    return scrollTo(...args);
  };
  document.addEventListener("focusin", (event) => { if (editable(event.target)) setTimeout(() => set(true), 60); }, true);
  document.addEventListener("focusout", () => setTimeout(() => set(editable(document.activeElement)), 60), true);
}

const IPHONE_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1";
const ANDROID_UA = "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0 Mobile Safari/537.36";
const devices = {
  iphone: { engine: "webkit", viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, userAgent: IPHONE_UA, keyboard: 336 },
  "iphone-se": { engine: "webkit", viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true, userAgent: IPHONE_UA, keyboard: 260 },
  android: { engine: "chromium", viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true, userAgent: ANDROID_UA, keyboard: 330 },
  "android-small": { engine: "chromium", viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true, userAgent: ANDROID_UA, keyboard: 300 },
  narrow: { engine: "chromium", viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true, userAgent: ANDROID_UA, keyboard: 260 },
  desktop: { engine: "chromium", viewport: { width: 1280, height: 800 }, keyboard: 0 },
};
const size = devices[device];
if (!size) throw Error("unknown DEVICE " + device);
const safariKeyboard = size.engine === "webkit";

const server = http.createServer((q, r) => {
  const url = decodeURIComponent(q.url.split("?")[0]);
  const file = url.startsWith("/marketer/") ? path.join(root, url.slice("/marketer/".length)) : path.join(root, "index.html");
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { r.writeHead(404); return r.end(); }
  const type = { ".js": "text/javascript", ".html": "text/html; charset=utf-8", ".png": "image/png", ".ttf": "font/ttf", ".json": "application/json", ".webmanifest": "application/manifest+json" }[path.extname(file)] || "application/octet-stream";
  r.writeHead(200, { "content-type": type, "content-security-policy": csp });
  fs.createReadStream(file).pipe(r);
}).listen(Number(process.env.PORT || 0), async () => {
  const base = "http://localhost:" + server.address().port;
  const browser = await playwright[size.engine].launch({ proxy: { server: "http://127.0.0.1:9", bypass: "localhost,127.0.0.1" } });
  const { engine: _engine, keyboard: _keyboard, ...options } = size;
  const ctx = await browser.newContext({ ...options, deviceScaleFactor: Number(process.env.SCALE || 1), locale: "ar", serviceWorkers: "block",
    reducedMotion: reduced ? "reduce" : "no-preference" });
  await ctx.addInitScript(() => { try { localStorage.setItem("naturecare-install-invite", JSON.stringify({ installed: true })); } catch { /* storage refused */ } });
  if (safariKeyboard) await ctx.addInitScript(iphoneKeyboard, size.keyboard);
  const desktop = device === "desktop";
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => { if (!(size.engine === "webkit" && /due to access control checks/.test(e.message))) errors.push(e.message); });
  await page.route("https://img.test/**", (r) => r.fulfill({ body: png, contentType: "image/png" }));
  await page.route("https://kppfaheorfkpifihjcpw.supabase.co/**", async (r) => {
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
    if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers });
    let body = {};
    try { body = JSON.parse(r.request().postData() || "{}"); } catch { /* not JSON */ }
    const result = await answer(new URL(r.request().url()), body);
    const [data, status] = Array.isArray(result) && result.length === 2 && typeof result[1] === "number" ? result : [result, 200];
    return r.fulfill({ status, contentType: "application/json", body: status === 204 ? "" : JSON.stringify(data), headers }).catch(() => {});
  });
  const tag = `${device}${night ? "-night" : ""}${larger ? "-larger" : ""}${reduced ? "-reduced" : ""}`;
  const shot = async (name, wait = 350) => { await page.waitForTimeout(wait); await page.screenshot({ path: path.join(out, `${tag}-${name}.png`) }); console.log("capture:", name); };
  const tap = async (locator) => { await locator.scrollIntoViewIfNeeded().catch(() => {}); return desktop ? locator.click() : locator.tap(); };
  const button = (name, exact = true) => page.getByRole("button", { name, exact }).filter({ visible: true });
  // Android's stand-in: the window shrinks while a text field has the focus (resizes-content).
  const androidKeyboard = async (open) => {
    if (safariKeyboard || desktop) return;
    await page.setViewportSize({ width: size.viewport.width, height: size.viewport.height - (open ? size.keyboard : 0) });
  };
  // The sheet makes its room and brings the field above the keyboard a few frames after the keyboard is up; on a loaded
  // machine that can take longer than the half second. Wait for it, for a short time only: inView still decides.
  const focus = async (locator) => {
    await tap(locator); await androidKeyboard(true); await page.waitForTimeout(500);
    for (let turn = 0; turn < 25; turn++) {
      const [box, seen] = [await locator.boundingBox(), await visibleArea()];
      if (!box || (box.y >= seen.from - 1 && box.y + box.height <= seen.to + 1)) return;
      await page.waitForTimeout(100);
    }
  };
  const blur = async () => { await page.evaluate(() => document.activeElement && document.activeElement.blur && document.activeElement.blur()); await androidKeyboard(false); await page.waitForTimeout(350); };
  const visibleArea = () => page.evaluate(() => { const vv = window.visualViewport; return vv ? { from: vv.offsetTop, to: vv.offsetTop + vv.height } : { from: 0, to: innerHeight }; });
  // In view: inside the part of the page the keyboard leaves, and really drawn there. A bounding box still reports an
  // element cut off by a shorter scroll container, or covered by a sheet's footer, so the page is also asked what it shows
  // at the element's top, middle and foot (elementFromPoint must be the element or inside it).
  const inView = async (locator, what) => {
    const box = await locator.boundingBox();
    assert.ok(box, `${what}: on screen`);
    const { from, to } = await visibleArea();
    assert.ok(box.y >= from - 1 && box.y + box.height <= to + 1, `${what} is in view (${Math.round(box.y)}–${Math.round(box.y + box.height)}, seen ${Math.round(from)}–${Math.round(to)})`);
    const hidden = await locator.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const inset = Math.min(4, r.height / 4);
      return [r.top + inset, r.top + r.height / 2, r.bottom - inset].map((y) => {
        const hit = document.elementFromPoint(r.left + r.width / 2, y);
        return hit && (hit === el || el.contains(hit)) ? null : `${Math.round(y)}: ${hit ? (hit.getAttribute("aria-label") || hit.textContent || hit.tagName).slice(0, 40) : "nothing"}`;
      }).filter(Boolean);
    });
    assert.deepEqual(hidden, [], `${what} is drawn, not cut off or covered`);
    return box;
  };
  const textOnPage = (text) => page.getByText(text, { exact: true }).filter({ visible: true });

  try {
    await page.goto(base + "/");
    await page.waitForSelector('input[aria-label="رقم الموبايل"]');
    await page.fill('input[aria-label="رقم الموبايل"]', "0912345678");
    await page.fill('input[aria-label="كلمة المرور"]', "good");
    await tap(page.locator('[aria-label="تسجيل الدخول"]').last());

    // Her theme (night), as a marketer sets it, before anything is checked; the balance stays slow until then.
    if (night) {
      await tap(page.getByRole("tab", { name: "حسابي", exact: true }));
      await tap(button("مظهر التطبيق").first());
      await tap(page.getByRole("radio", { name: "ليلي", exact: true }));
      await tap(button("مراجعة التغييرات").last());
      await tap(button("اعتماد المظهر").last());
      await page.getByRole("heading", { name: "مظهر التطبيق", exact: true }).waitFor({ state: "hidden" });
      await tap(page.getByRole("tab", { name: "الرئيسية", exact: true }));
      wallet.hold = false;
    }

    // 1. Home's balance. Since main's home stage (#272, HomeStage/StagePanels) the balance is a panel of the stage that
    // appears only once the wallet has answered: while it loads, or when the load fails, the stage shows its other
    // panels and never a loading line in words (the Apple pass's waiting block and its retry went with the old card).
    // She turns the stage through every panel while the wallet is slow, then again once it has answered.
    const width = size.viewport.width;
    const onScreen = async (locator) => {
      // Check the current panel without waiting 30s for an intentionally absent balance on each turn.
      if (!(await locator.count())) return false;
      const box = await locator.boundingBox().catch(() => null);
      return !!box && box.x >= -1 && box.x + box.width <= width + 1;
    };
    const balanceTitle = page.getByText("رصيدي المالي", { exact: true }).first();
    const next = page.getByRole("button", { name: "البطاقة التالية", exact: true }).first();
    await page.getByTestId("home-stage").first().waitFor({ timeout: 15000 });
    const turnTo = async (locator, turns) => {
      for (let turn = 0; turn < turns && !(await onScreen(locator)); turn++) {
        if (!(await next.count())) break;
        await tap(next);
        await page.waitForTimeout(reduced ? 150 : 600);
      }
      return onScreen(locator);
    };
    assert.equal(await turnTo(balanceTitle, 8), false, "no balance panel before the wallet answers");
    assert.equal(await page.getByText(/جارٍ تحميل الرصيد/).count(), 0, "no loading line in words");
    await shot("01-balance-waiting", 100);
    await textOnPage("تعذّر تحميل الرصيد.").waitFor({ state: "detached", timeout: 1000 }).catch(() => {});
    assert.equal(await textOnPage("تعذّر تحميل الرصيد.").count(), 0, "the stage does not speak of a failed wallet load");
    wallet.fails = false;
    wallet.slow = 0;
    // A fresh page load asks the wallet again (useOverview loads it once per revision); she is still signed in.
    // The stage can mount with only one panel while the wallet request is still in flight.
    const walletReady = page.waitForResponse((response) =>
      response.request().method() === "POST" && new URL(response.url()).pathname.endsWith("/earnings_my_statement") && response.ok(),
      { timeout: 15000 });
    await Promise.all([page.reload(), walletReady]);
    await page.getByTestId("home-stage").first().waitFor({ timeout: 15000 });
    const amount = page.getByText(/120[,٬]000/).filter({ visible: true }).first();
    if (!(await onScreen(balanceTitle))) await next.or(balanceTitle).first().waitFor({ timeout: 15000 });
    assert.ok(await turnTo(balanceTitle, 10), "the balance panel joins the stage once the wallet answers");
    await amount.waitFor({ timeout: 15000 });
    await shot("03-balance-loaded");

    // 2. Her text size (the largest), as a marketer sets it, before the sheets and pages that must keep their actions.
    if (larger) {
      await tap(page.getByRole("tab", { name: "حسابي", exact: true }));
      await tap(button("مظهر التطبيق").first());
      await tap(page.getByRole("radio", { name: "أكبر", exact: true }));
      await tap(button("مراجعة التغييرات").last());
      await tap(button("اعتماد المظهر").last());
      await page.getByRole("heading", { name: "مظهر التطبيق", exact: true }).waitFor({ state: "hidden" });
      await tap(page.getByRole("tab", { name: "الرئيسية", exact: true }));
    }

    // 3. The pricing sheet: with the keyboard down the error and both decision buttons sit in the footer; with it up the
    // footer keeps only the primary action, so the field she types in stays in view. With too little room above the
    // keyboard for a footer (checkoutSteps.ts, decisionPlacement: under 360 px at her text size), the primary action
    // follows the field in the body instead, right under it.
    // Jasmine exposes the details through its task summary. Original has the action directly.
    const pricingTask = textOnPage("بانتظار تسعيرك").first();
    const reviewProducts = button("مراجعة المنتجات المضافة").first();
    await pricingTask.or(reviewProducts).first().waitFor();
    if (!(await reviewProducts.isVisible())) await tap(pricingTask);
    await tap(reviewProducts);
    await tap(button("رفض الإضافات").last());
    const reason = page.locator('textarea[aria-label^="سبب الرفض"], input[aria-label^="سبب الرفض"]').first();
    await reason.waitFor();
    const decideWithKeyboard = async (what, name) => {
      await inView(reason, `the reason she is typing${what}`);
      await shot(name);
      const confirm = button("تأكيد الرفض").last();
      const { from, to } = await visibleArea();
      if (desktop || to - from >= 360 * (larger ? 1.24 : 1)) return inView(confirm, `«تأكيد الرفض» with the keyboard up${what}`);
      const [field, action] = [await reason.boundingBox(), await confirm.boundingBox()];
      assert.ok(action.y >= field.y + field.height && action.y - (field.y + field.height) < 140, `«تأكيد الرفض» follows the field${what} (${Math.round(field.y + field.height)} → ${Math.round(action.y)})`);
      await confirm.scrollIntoViewIfNeeded();
      return inView(confirm, `«تأكيد الرفض» a short scroll under the field${what}`);
    };
    await focus(reason);
    await decideWithKeyboard("", "04-pricing-reject-keyboard");
    await page.keyboard.type("الزبونة لا تريد الإضافة");
    await blur();
    await tap(button("تأكيد الرفض").last());
    const decideError = textOnPage("تعذّر حفظ قرارك الآن. أعيدي المحاولة.");
    await decideError.waitFor();
    await page.waitForTimeout(reduced ? 200 : 700);
    const errorBox = await inView(decideError, "the decision's error");
    const confirmBox = await inView(button("تأكيد الرفض").last(), "«تأكيد الرفض» after the error");
    assert.ok(errorBox.y + errorBox.height <= confirmBox.y + 1, "the error sits above the button it answers");
    await shot("05-pricing-error");
    // She edits the reason after the refusal: the field she types in stays in view above the keyboard, the primary
    // action with it; the error and «العودة للتسعير» follow the field in the body.
    await focus(reason);
    await page.keyboard.type(" الآن");
    await page.waitForTimeout(reduced ? 300 : 700);
    await decideWithKeyboard(", after the error", "05b-pricing-error-then-keyboard");
    assert.equal(await page.getByText("تعذّر حفظ قرارك الآن. أعيدي المحاولة.", { exact: true }).count(), 1, "the error is said once");
    await blur();
    await page.goBack();
    await button("تأكيد الرفض").waitFor({ state: "detached", timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(500);

    // 4. The shop cards: the kit's roles, two lines reserved for the name, nothing under 13 px.
    await tap(page.getByRole("tab", { name: "المنتجات", exact: true }));
    const card = page.locator('[data-testid^="shop-card-"]').filter({ visible: true });
    await card.first().waitFor({ timeout: 15000 });
    await page.waitForTimeout(reduced ? 300 : 1200);
    const type = await page.evaluate((names) => {
      const cards = [...document.querySelectorAll('[data-testid^="shop-card-"]')].filter((el) => el.getBoundingClientRect().height > 0);
      return cards.slice(0, 4).map((el) => {
        const texts = [...el.querySelectorAll("div, span")].filter((t) => t.childElementCount === 0 && t.textContent.trim());
        const nameEl = texts.find((t) => names.includes(t.textContent.trim()));
        const sizes = texts.map((t) => { const s = getComputedStyle(t); return { text: t.textContent.trim().slice(0, 24), size: parseFloat(s.fontSize), line: parseFloat(s.lineHeight) }; });
        const n = nameEl && getComputedStyle(nameEl);
        return { name: n && { size: parseFloat(n.fontSize), line: parseFloat(n.lineHeight), min: parseFloat(n.minHeight), height: nameEl.getBoundingClientRect().height }, sizes };
      });
    }, catalog.products.map((p) => p.name));
    assert.ok(type.length > 0, "shop cards are on screen");
    const scale = larger ? 1.24 : 1;
    for (const entry of type) {
      assert.ok(entry.name, "each card shows its name");
      assert.ok(entry.name.line >= entry.name.size * 1.5, `the name's line keeps Arabic marks (${entry.name.size}/${entry.name.line})`);
      assert.ok(entry.name.min >= 2 * Math.round(21 * scale) - 1, `two lines reserved at her size (${entry.name.min})`);
      for (const text of entry.sizes) {
        if (/^\d+$/.test(text.text)) continue; // a rank's digit inside its disc
        assert.ok(text.size >= 12.9, `«${text.text}» is ${text.size}px: no text under 13 px`);
        assert.ok(!text.line || text.line >= text.size * 1.25, `«${text.text}» has room for its marks (${text.size}/${text.line})`);
      }
    }
    await page.locator('[data-testid^="shop-card-"]').first().evaluate((el) => el.scrollIntoView({ block: "center" }));
    await shot("06-shop-cards", larger ? 1800 : 600);

    // 5. The catalogue's price filter: an inverted range says so while she types, and the button waits.
    await openAllProducts(page);
    await tap(page.getByRole("button", { name: /^الفلاتر والترتيب/ }).filter({ visible: true }).first());
    const from = page.locator('input[aria-label="من"]').filter({ visible: true });
    const to = page.locator('input[aria-label="إلى"]').filter({ visible: true });
    await from.waitFor();
    await from.fill("50000");
    await to.fill("20000");
    const inverted = textOnPage("أقل من الحد الأدنى. صحّحي أحد الحدّين.");
    await inverted.waitFor();
    const results = page.getByRole("button", { name: /^عرض النتائج/ }).filter({ visible: true }).last();
    assert.equal(await results.getAttribute("aria-disabled"), "true", "«عرض النتائج» waits while the range is inverted");
    await shot("07-filter-inverted");
    await from.fill("20000");
    await to.fill("90000");
    await inverted.waitFor({ state: "hidden" });
    assert.notEqual(await results.getAttribute("aria-disabled"), "true", "a valid range lets her see the results");
    // No saved quotes in this fixture. A customer-price budget must not
    // silently substitute the company's wholesale price.
    assert.equal(await results.getAttribute("aria-label"), "عرض النتائج (0)");
    await tap(button("سعر الشركة").filter({ visible: true }).last());
    assert.match(await results.getAttribute("aria-label") || await results.innerText(), /\([1-9]\d*\)/, "the button counts the results");
    await tap(results);
    await results.waitFor({ state: "hidden" });

    // 6. The checkout with a payment step: a refused send shows its reason above the send button; Back walks the steps.
    await tap(page.getByRole("button", { name: /كريم مرطّب/ }).filter({ visible: true }).first());
    const add = page.getByRole("button", { name: /أضيفي إلى السلة|تحديث السلة/ }).filter({ visible: true }).last();
    await add.waitFor();
    await tap(add);
    await page.waitForTimeout(900);
    await tap(page.getByRole("button", { name: /السلة/ }).filter({ visible: true }).first());
    await tap(button("إتمام الطلب").last());
    const customer = page.locator('input[aria-label="اسم الزبون"]').filter({ visible: true }).first();
    await customer.waitFor();
    await customer.fill("ريم أحمد");
    await page.locator('input[aria-label="رقم موبايل الزبون"]').filter({ visible: true }).first().fill("0944000111");
    await tap(button("التالي").last());
    const street = page.locator('textarea[aria-label^="عنوان نقطة الاستلام"], input[aria-label^="عنوان نقطة الاستلام"]').filter({ visible: true }).first();
    await street.waitFor();
    // The place sheet opened over the step is closed by Back first (the newest layer), and the step stays.
    await tap(button("اختاري المحافظة").first());
    const placeTitle = page.getByRole("heading", { name: "أين يصل الطلب؟", exact: true });
    await placeTitle.waitFor();
    await page.goBack();
    await placeTitle.waitFor({ state: "detached", timeout: 5000 });
    await street.waitFor();
    await tap(button("اختاري المحافظة").first());
    await page.getByRole("textbox", { name: "ابحثي عن منطقة أو محافظة", exact: true }).fill("مزه");
    await tap(page.getByRole("radio", { name: "المزة، دمشق", exact: true }));
    await placeTitle.waitFor({ state: "detached" });
    await street.fill("المزة، شارع الجلاء، قرب الصيدلية");
    const toPayment = button("التالي: طريقة الدفع").last();
    await page.waitForFunction(() => [...document.querySelectorAll('[aria-label="التالي: طريقة الدفع"]')].some((el) => el.getAttribute("aria-disabled") !== "true"));
    await tap(toPayment);
    await page.getByText("طريقة الدفع", { exact: true }).filter({ visible: true }).first().waitFor();
    await tap(button("مراجعة السعر وأجرة التوصيل").last());
    const send = button("تأكيد وإرسال الطلب").last();
    await send.waitFor({ timeout: 15000 });
    await page.waitForTimeout(500);
    await tap(send);
    const refused = textOnPage(refusal);
    await refused.waitFor({ timeout: 15000 });
    await page.waitForTimeout(700);
    const refusedBox = await inView(refused, "the send's refusal");
    const sendBox = await send.boundingBox();
    assert.ok(refusedBox.y + refusedBox.height <= sendBox.y + 1, "the refusal sits above «تأكيد وإرسال الطلب»");
    assert.ok(sendBox.y - (refusedBox.y + refusedBox.height) < 48, `and right above it (${Math.round(sendBox.y - refusedBox.y - refusedBox.height)} px)`);
    assert.equal(await page.getByText(refusal, { exact: true }).count(), 1, "said once, where she pressed");
    await shot("08-send-refused");
    await page.goBack();
    await button("مراجعة السعر وأجرة التوصيل").last().waitFor({ timeout: 5000 });
    await shot("09-back-payment");
    await page.goBack();
    await street.waitFor({ timeout: 5000 });
    assert.equal(await street.inputValue(), "المزة، شارع الجلاء، قرب الصيدلية", "the place she typed is kept");
    await page.goBack();
    await customer.waitFor({ timeout: 5000 });
    assert.equal(await customer.inputValue(), "ريم أحمد");
    await shot("10-back-customer");
    await page.goBack();
    await page.locator('input[aria-label="اسم الزبون"]').filter({ visible: true }).waitFor({ state: "detached", timeout: 5000 });
    await button("إتمام الطلب").last().waitFor({ timeout: 5000 });
    await shot("11-back-cart", 900);
    for (let step = 0; step < 6 && await page.getByTestId("shell-layer").count(); step++) { await page.goBack(); await page.waitForTimeout(600); }

    // 7. The personal shop: it waits as its own skeleton, an empty search offers to clear it, a failed cancel says so in its sheet.
    await tap(page.getByRole("tab", { name: "حسابي", exact: true }));
    await tap(page.getByRole("button", { name: /طلب لنفسي/ }).filter({ visible: true }).first());
    const loading = page.getByTestId("personal-shop-loading").filter({ visible: true });
    if (await loading.waitFor({ timeout: 1000 }).then(() => true, () => false)) await shot("12-personal-waiting", 50);
    const search = page.locator('input[aria-label="البحث عن منتج"]').filter({ visible: true });
    await search.waitFor({ timeout: 15000 });
    await shot("13-personal-shop");
    await search.fill("منتج غير موجود");
    await button("مسح البحث").last().waitFor();
    await shot("14-personal-empty-search");
    await tap(button("مسح البحث").last());
    await page.getByText("كريم مرطّب", { exact: true }).filter({ visible: true }).first().waitFor();
    await tap(page.getByRole("button", { name: /^طلباتي الشخصية/ }).filter({ visible: true }).first());
    await page.getByText("طلب شخصي 501", { exact: true }).filter({ visible: true }).first().waitFor();
    await tap(button("إلغاء الطلب وفك حجز المبلغ").first());
    const confirmCancel = button("تأكيد الإلغاء وفك الحجز").last();
    await tap(confirmCancel);
    const cancelError = textOnPage("تعذّر إلغاء الطلب الآن. بقي الطلب كما هو.");
    await cancelError.waitFor();
    await page.waitForTimeout(reduced ? 200 : 700);
    const cancelErrorBox = await inView(cancelError, "the cancel's error, in its sheet");
    const confirmCancelBox = await inView(confirmCancel, "«تأكيد الإلغاء وفك الحجز»");
    assert.ok(cancelErrorBox.y + cancelErrorBox.height <= confirmCancelBox.y + 1, "the error sits above the button it answers");
    assert.equal(await page.getByText("تعذّر إلغاء الطلب الآن. بقي الطلب كما هو.", { exact: true }).count(), 1, "said once, in the sheet");
    await shot("15-personal-cancel-failed");
    await tap(button("الاحتفاظ بالطلب").last());
    await confirmCancel.waitFor({ state: "detached", timeout: 5000 }).catch(() => {});

    // 8. The personal checkout: the address and its «مراجعة السعر والرصيد» above the keyboard, a refused review right
    // above that button with the keyboard closed and open, and a page that grows back with the window once the keyboard
    // closes (it used to keep the keyboard's height under an empty list and cut the quote off).
    await tap(page.getByRole("button", { name: /^المنتجات$/ }).filter({ visible: true }).first());
    await tap(button("أضيفي لطلبك الشخصي").first());
    await tap(button("متابعة إلى العنوان والدفع").last());
    const recipient = page.locator('input[aria-label="اسم المستلمة"]').filter({ visible: true });
    await recipient.waitFor();
    await recipient.fill("سارة علي");
    await page.locator('input[aria-label="الموبايل"]').filter({ visible: true }).first().fill("0944000111");
    await tap(page.getByText("المزة", { exact: true }).filter({ visible: true }).first());
    const address = page.locator('textarea[aria-label="العنوان التفصيلي"], input[aria-label="العنوان التفصيلي"]').filter({ visible: true }).first();
    const reviewPersonal = button("مراجعة السعر والرصيد").last();
    // Do the field (with its label) and the button under it fit in the part of the page's list above the keyboard? The
    // reveal brings both only when they do (webKeyboard.ts: a 32 px label room and 12 px margins), else the field alone.
    const fits = async () => {
      const [field, action, seen] = [await address.boundingBox(), await reviewPersonal.boundingBox(), await visibleArea()];
      const list = await address.evaluate((el) => {
        let node = el.parentElement;
        while (node && !(node.scrollHeight > node.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(node).overflowY))) node = node.parentElement;
        const r = (node || document.documentElement).getBoundingClientRect();
        return { top: r.top, bottom: r.bottom };
      });
      const room = Math.min(seen.to, list.bottom) - Math.max(seen.from, list.top) - 2 * 12;
      return action.y + action.height - (field.y - 32) <= room;
    };
    await focus(address);
    await page.keyboard.type("شارع الجلاء");
    await page.waitForTimeout(reduced ? 300 : 800);
    await inView(address, "the address she is typing");
    if (!desktop && await fits()) await inView(reviewPersonal, "«مراجعة السعر والرصيد» under the address, above the keyboard");
    await shot("16-personal-address-keyboard");
    await blur();
    await tap(reviewPersonal);
    const reviewRefused = textOnPage(personalQuote.refusal);
    await reviewRefused.waitFor({ timeout: 10000 });
    await page.waitForTimeout(reduced ? 300 : 700);
    await reviewPersonal.scrollIntoViewIfNeeded();
    const refusedAt = await inView(reviewRefused, "the refused review, keyboard closed");
    const reviewAt = await inView(reviewPersonal, "«مراجعة السعر والرصيد» after the refusal");
    assert.ok(refusedAt.y + refusedAt.height <= reviewAt.y + 1 && reviewAt.y - (refusedAt.y + refusedAt.height) < 48, "the refusal sits right above the button it answers");
    assert.equal(await page.getByText(personalQuote.refusal, { exact: true }).count(), 1, "said once, where she pressed");
    await shot("17-personal-review-refused");
    await focus(address);
    await page.keyboard.type("، قرب الصيدلية");
    await page.waitForTimeout(reduced ? 300 : 800);
    await inView(address, "the address, after the refusal");
    if (!desktop && await fits()) {
      await inView(reviewRefused, "the refusal with the keyboard open");
      await inView(reviewPersonal, "«مراجعة السعر والرصيد» with the keyboard open, after the refusal");
    }
    await shot("18-personal-refused-keyboard");
    await blur();
    // The page follows the window back: no blank band under a list that kept the keyboard's height.
    // Its foot: the window's, or the top of the bottom bar when the bar shows.
    const pageFoot = () => reviewPersonal.evaluate((el) => {
      let node = el.parentElement;
      while (node && !(node.scrollHeight > node.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(node).overflowY))) node = node.parentElement;
      const bar = [...document.querySelectorAll('[role="tablist"]')].map((tabs) => tabs.getBoundingClientRect()).find((r) => r.height > 0 && r.top > innerHeight / 2);
      return { foot: node ? Math.round(node.getBoundingClientRect().bottom) : -1, end: Math.round(bar ? bar.top : innerHeight) };
    });
    for (let sample = 0; sample < 4; sample++) {
      const { foot, end } = await pageFoot();
      assert.ok(foot >= end - 2, `the checkout's scroll view reaches the foot of the window after the keyboard (${foot} of ${end})`);
      await page.waitForTimeout(400);
    }
    personalQuote.fails = false;
    await tap(reviewPersonal);
    const confirmPersonal = button("تأكيد الطلب والدفع من رصيدي").last();
    await confirmPersonal.waitFor({ timeout: 10000 });
    await page.waitForTimeout(reduced ? 300 : 800);
    assert.equal(await page.getByText(personalQuote.refusal, { exact: true }).count(), 0, "the refusal leaves with a review that worked");
    await confirmPersonal.scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    await inView(confirmPersonal, "«تأكيد الطلب والدفع من رصيدي» under the quote");
    await shot("19-personal-quote");

    assert.deepEqual(errors, [], "no browser runtime errors");
    console.log(JSON.stringify({ device, engine: size.engine, larger, reduced, ok: true, calls: Object.keys(calls).length }));
  } catch (error) {
    await page.screenshot({ path: path.join(out, `${tag}-failure.png`) }).catch(() => {});
    console.error(errors.join("\n"));
    throw error;
  } finally {
    await browser.close();
    server.close();
  }
});
