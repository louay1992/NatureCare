// Her order at its last moment, in the production marketer web (owner's acceptance request of 22 December 2026, section
// 2), for the marketer and for the supervisor selling from the same shop. Served like web.nature-care.net against a fake
// NatureCare server that prices, refuses and records orders as the real functions do
// (the repository's order reconfirm tests prove those on the database): nothing reaches the real backend.
//
//   node tests/e2e/order-reconfirm.cjs <dist/marketer> <screenshots dir> <the site's netlify.toml>
//   ROLE=supervisor | DEVICE=android (default) | DEVICE=narrow (320 px)
//
// - A price that rises after her review: the refused send shows the price she reviewed beside the new one, the effect on
//   the total and on her profit; nothing is sent until she agrees, then one order goes out at the new price.
// - A review reopened after the app was closed is checked again before anything can be sent, with her quantity and profit.
// - A synced price change under an open review asks for the price again at once, and one that touches nothing of hers
//   does not.
// - A product hidden after the review: the reason, the way to her cart, and the line still there with its quantity.
// - A purchase from the balance: what is taken from it before and after, with no profit row (marketer).
// - An order kept without a connection: the new price beside the kept one before it is sent (marketer).
// - Express: its terms change after her review (dearer, saved again as they were, switched off, no captain, the area out of
//   it), whoever pays it and for regular delivery too: read again with the price, shown on the bill, the card and the send
//   as one figure, never a loop of refusals and never «nothing changed» when something did.
// - Express chosen and confirmed, then the app closed and opened again without a connection, for each payer: the screens say
//   that the order waits for her word, it never leaves as regular delivery on its own, and once the connection is back she
//   sends it with Express at the terms of now, or as regular delivery. An order without Express still goes by itself, once.
// - The order changed while its price is on its way: a price, a refusal or a lost connection that belongs to the order before
//   the change never lands on the new one, she is free at once, and «nothing changed» is never said of a price she never saw.
const playwright = require(process.env.PLAYWRIGHT_PATH || "playwright");
const http = require("http");
const fs = require("fs");
const path = require("path");
const assert = require("node:assert/strict");

const root = path.resolve(process.argv[2] || "../../dist/marketer");
const out = path.resolve(process.argv[3] || "shots/order-reconfirm");
fs.mkdirSync(out, { recursive: true });
if (!process.argv[4]) throw Error("usage: node tests/e2e/order-reconfirm.cjs <dist/marketer> <screenshots dir> <the site's netlify.toml>");
const csp = fs.readFileSync(path.resolve(process.argv[4]), "utf8").match(/Content-Security-Policy = "([^"]+)"/)[1];
const role = process.env.ROLE === "supervisor" ? "supervisor" : "marketer";
const device = process.env.DEVICE || "android";
const viewport = { android: { width: 412, height: 915 }, narrow: { width: 320, height: 640 } }[device];

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const exp = Math.floor(Date.now() / 1000) + 3600;
const jwt = `${b64({ alg: "HS256" })}.${b64({ sub: "u1", exp, role: "authenticated", session_id: "80000000-0000-4000-8000-000000000001" })}.sig`;
const user = { id: "u1", aud: "authenticated", role: "authenticated", email: "0912345678@sales.naturecare.local", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" };
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAHnOcQAAAAABJRU5ErkJggg==", "base64");

// The server: what it sells now, what the phone was told last (`told`), and what it recorded.
// `policy`: the area's Express terms (none at first), `terms`: how often the phone read them.
const server = { price: { p1: 45000, p2: 30000 }, fee: 5000, hidden: new Set(), orders: [], quotes: 0, sends: [], down: false, policy: null, stamp: 0, terms: 0, captain: true, areasDown: false, areasDelay: 0, stockDelay: 0, quoteAt: 0, termsAt: 0, quoteDelay: 0, quoteLost: false, far: false };
// `far`: the second area costs 9,000 to deliver to.
const feeOf = (area) => (server.far && area === "a2" ? 9000 : server.fee);
let told = { ...server.price };
const names = { p1: "كريم مرطّب", p2: "شامبو بالأعشاب" };
const catalog = () => ({ team_id: "t1", team: "فريق دمشق", categories: [{ id: "c1", name: "العناية بالبشرة" }], provinces: [{ id: "pr1", name: "دمشق" }], areas: [{ id: "a1", name: "المزة", province_id: "pr1", delivery_fee: 5000 }, { id: "a2", name: "المالكي", province_id: "pr1", delivery_fee: 5000 }], // a2 never has Express
  products: Object.keys(names).filter((id) => !server.hidden.has(id)).map((id) => ({ id, name: names[id], category_id: "c1", description: "وصف " + names[id], price: told[id], max_profit: 5000, max_order_qty: 20, media: [{ kind: "image", url: "https://img.test/p.png" }] })) });
const refuse = (message) => [{ message, code: "P0001" }, 400];
function price(items, balance, area) {
  const lines = items.filter((i) => i.product_id);
  if (lines.some((i) => server.hidden.has(i.product_id))) return null;
  const priced = lines.map((i) => { const base = server.price[i.product_id] - (balance ? 5000 : 0), profit = balance ? undefined : i.profit;
    return { product_id: i.product_id, name: names[i.product_id], qty: i.qty, unit_price: base + (profit ?? 0), ...(balance ? {} : { profit, price: base }) }; });
  const items_total = priced.reduce((sum, i) => sum + i.unit_price * i.qty, 0);
  const q = { items: priced, items_total, delivery_fee: feeOf(area), total: items_total + feeOf(area) };
  return { ...q, revision: Buffer.from(JSON.stringify(q)).toString("base64").slice(-60) };
}
const HIDDEN = "منتج غير متاح أو تسعيره يحتاج مراجعة";
function submit(body, balance) {
  const before = server.orders.find((o) => o.request === body.p_request);
  if (before) return before.id;
  const q = price(body.p_items, balance, body.p_area);
  if (!q) return refuse(HIDDEN);
  if (q.revision !== body.p_revision) return refuse(balance ? "تغيّر السعر أو الأجرة أو الحصص؛ راجعي الملخص مجدداً"
    : role === "supervisor" ? "تغيّر السعر أو أجرة التوصيل أو فريقكِ الأساسي؛ راجعي الطلب من جديد" : "تغيّر السعر أو أجرة التوصيل؛ راجع الملخص وأكد مجددًا");
  const id = "order-" + (server.orders.length + 1);
  const service = body.p_service, express = service && service.payer !== "regular" ? difference(q, server.policy) : 0;
  server.orders.push({ id, request: body.p_request, total: q.total + (service?.payer === "customer" ? express : 0), items: q.items, customer: body.p_customer, balance, ...(service ? { payer: service.payer, express } : {}) });
  return id;
}
/** Exact, as the database's numeric is: 5,000 at ×1.6 adds 3,000. */
const difference = (q, p) => Math.ceil((q.delivery_fee * (Math.round(p.factor * 100) - 100)) / 100);
/** express_submit: the order as the plain function saves it, then the area's terms and the amount she confirmed, or nothing. */
function submitExpress(body) {
  if (server.orders.some((o) => o.request === body.p_request)) return submit(body, false);
  const q = price(body.p_items, false, body.p_area), s = body.p_service, p = server.policy;
  if (!q || q.revision !== body.p_revision) return submit(body, false);
  if (!p || s.updated !== p.updated) return refuse("تغيّرت خيارات المنطقة، راجعي السعر مجدداً");
  const extra = s.payer === "regular" ? 0 : difference(q, p);
  if (extra && !p.enabled) return refuse("التوصيل السريع غير متاح لهذا الطلب");
  if (s.payer === "profit" && q.items.reduce((sum, i) => sum + i.profit * i.qty, 0) < extra) return refuse("ربح الطلب لا يكفي لفرق الاستعجال");
  if (s.total !== q.total + (s.payer === "customer" ? extra : 0) || s.extra !== extra) return refuse("تغيّر المبلغ، أكّدي السعر مجدداً");
  if (extra && !server.captain) return refuse("لا يوجد كابتن جاهز أو مخزون كافٍ، راجعي التوصيل");
  return submit(body, false);
}
const history = () => server.orders.filter((o) => !o.balance).map((o, i) => ({ id: o.id, order_no: 201 + i, status: "new", customer_name: o.customer.name, customer_phone: o.customer.phone,
  customer_address: o.customer.address, created_at: new Date().toISOString(), delivery_fee: server.fee, total: o.total, assignment_reason: null, items: o.items, adjustments: [] }));
const team = { id: "t1", primary: true, name: "فريق دمشق", join_code: "001234", margin: 7, pending_members: 0, active_members: 3, capacity: 50, capacity_warn: 80 };

function answer(u, body) {
  const name = u.pathname.split("/").pop();
  if (u.pathname.endsWith("/auth/v1/token")) return { access_token: jwt, refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: exp, user };
  if (u.pathname.endsWith("/auth/v1/settings")) return { external: { google: false }, disable_signup: true };
  if (u.pathname.endsWith("/auth/v1/user")) return { ...user, identities: [] };
  if (u.pathname.endsWith("/auth/v1/logout")) return [null, 204];
  if (u.pathname.endsWith("/functions/v1/app-diagnostics")) return [{ accepted: true }, 202];
  if (name === "marketer_availability_check") return { province_id: body.p_province, area_id: body.p_area, items: body.p_items.map(({ product_id, qty }) => ({ product_id, qty, state: "immediate" })) };
  // The change-only sync: every card at first, then only what moved since her cursor.
  if (name === (role === "supervisor" ? "supervisor_catalogue_sync" : "catalogue_sync")) {
    const { products, ...top } = catalog(), shown = Object.fromEntries(products.map((p) => [p.id, p.price]));
    const cursor = "c1." + Buffer.from(JSON.stringify(shown)).toString("hex");
    if (body.p_cursor === cursor) return { schema: 2, mode: "delta", cursor };
    const held = body.p_cursor ? JSON.parse(Buffer.from(body.p_cursor.slice(3), "hex").toString()) : null;
    return held ? { schema: 2, mode: "delta", cards: products.filter((p) => held[p.id] !== p.price), removed: Object.keys(held).filter((id) => !(id in shown)).map((id) => "s:" + id), cursor }
      : { schema: 2, mode: "full", complete: true, cards: products, top, order: products.map((p) => "s:" + p.id), cursor };
  }
  if (name === (role === "supervisor" ? "supervisor_quote_sale" : "commerce_quote_order")) { server.quotes++; server.quoteAt = Date.now(); return price(body.p_items, false, body.p_area) ?? refuse(HIDDEN); }
  if (name === (role === "supervisor" ? "supervisor_submit_sale" : "commerce_submit_order")) { server.sends.push(body); return submit(body, false); }
  if (name === "express_areas") { server.terms++; const { enabled, ...p } = server.policy ?? {}; return server.policy ? { a1: { ...p, available: enabled } } : {}; }
  if (name === "express_submit") { server.sends.push(body); return submitExpress(body); }
  if (name === "personal_order_quote") { const q = price(body.p_items, true, body.p_area); return q ? { ...q, available: 500000, remaining: 500000 - q.total } : refuse(HIDDEN); }
  if (name === "personal_order_submit") { server.sends.push(body); return submit(body, true); }
  const personal = { enabled: role === "marketer", held: 0, available: 500000, role, name: "ليلى حسن", phone: "0912345678", offers: [], team_id: "t1", teams: [{ id: "t1", name: "فريق دمشق" }],
    areas: catalog().areas, products: Object.keys(names).map((id) => ({ id, name: names[id], description: "", price: told[id] - 5000, image: null, max_order_qty: 20 })) };
  const rpc = {
    staff_password_changed: { must_change_password: false },
    staff_my_profile: { name: "ليلى حسن", role, team: "فريق دمشق", membership: role === "supervisor" ? null : "approved", province: "دمشق", must_change_password: false },
    supervisor_session: { state: "active", name: "ليلى حسن", teams: [team] },
    marketer_home_card_feed: [], marketer_scheduled_cards: [], app_brand_logo: null, marketer_live_orders: { as_of: new Date().toISOString(), orders: [] },
    marketer_home_preferences: { cards: [], goal: null }, marketer_order_edit_requests: [], marketer_activity: { notices: [], unread: 0, followups: [] }, marketer_read_notice: null,
    marketer_profit_preferences: { p1: 2000 }, marketer_account: { id: "u1", name: "ليلى حسن", phone: "0912345678", avatar_path: null },
    commerce_catalog: catalog(), supervisor_storefront_catalog: catalog(), commerce_my_orders: history(), marketer_order_history: history(), commerce_my_order_events: [],
    marketer_order_followup: null, marketer_order_revisions: null, earnings_my_statement: { balance: 500000, held: 0, settings: { enabled: true, min: 100, note: "", fee: null }, entries: [], withdrawals: [] },
    goals_home: { enabled: false }, team_challenges: { enabled: false }, marketer_google_signup_status: { available: false, eligible: false },
    personal_order_context: personal, personal_order_access: personal, supervisor_personal_order_context: { ...personal, enabled: false }, personal_order_list: [],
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
  const browser = await playwright.chromium.launch({ proxy: { server: "http://127.0.0.1:9", bypass: "localhost,127.0.0.1" } });
  const ctx = await browser.newContext({ viewport, isMobile: true, hasTouch: true, deviceScaleFactor: 2, locale: "ar", serviceWorkers: "block",
    reducedMotion: device === "narrow" ? "reduce" : "no-preference" });
  await ctx.addInitScript(() => { try { localStorage.setItem("naturecare-install-invite", JSON.stringify({ installed: true })); } catch { /* storage refused */ } });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("https://img.test/**", (r) => r.fulfill({ body: png, contentType: "image/png" }));
  await page.route("https://kppfaheorfkpifihjcpw.supabase.co/**", async (r) => {
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
    if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers });
    if (server.down || (server.areasDown && r.request().url().endsWith("/express_areas"))) return r.abort("failed");
    if (server.areasDelay && r.request().url().endsWith("/express_areas")) { await new Promise((next) => setTimeout(next, server.areasDelay)); server.termsAt = Date.now(); }
    if (server.stockDelay && r.request().url().endsWith("/marketer_availability_check")) await new Promise((next) => setTimeout(next, server.stockDelay));
    if (server.quoteDelay && /quote/.test(r.request().url())) {
      const lost = server.quoteLost;
      await new Promise((next) => setTimeout(next, server.quoteDelay));
      server.lateAt = Date.now();
      if (lost) return r.abort("failed").catch(() => {});
    }
    let body = {};
    try { body = JSON.parse(r.request().postData() || "{}"); } catch { /* not JSON */ }
    const result = answer(new URL(r.request().url()), body);
    const [data, status] = Array.isArray(result) && result.length === 2 && typeof result[1] === "number" ? result : [result, 200];
    return r.fulfill({ status, contentType: "application/json", body: status === 204 ? "" : JSON.stringify(data), headers }).catch(() => {});
  });
  const checks = [];
  const mark = (check) => { checks.push(check); console.log(`order-reconfirm (${role}, ${device}):`, check); };
  const shot = async (name, at) => { if (at) await at.scrollIntoViewIfNeeded(); await page.waitForTimeout(400); await page.screenshot({ path: path.join(out, `${role}-${device}-${name}.png`) }); };
  const button = (name) => page.getByRole("button", { name, exact: true }).filter({ visible: true }).first();
  const tap = async (locator) => { await locator.scrollIntoViewIfNeeded(); await locator.tap(); };
  const id = (name) => page.getByTestId(name).filter({ visible: true }).first();
  const text = (value) => page.getByText(value).filter({ visible: true }).first();
  const inactive = async (locator) => (await locator.getAttribute("aria-disabled")) === "true" || locator.isDisabled();
  const said = async (locator) => (await locator.innerText()).replace(/[\u200e\u200f\u2066-\u2069]/g, "");
  const cart = async (product, qty) => {
    await page.goto(base + "/?s=home/product:" + product);
    await button("أضيفي إلى السلة").waitFor();
    // Her saved profit arrives a moment after a page opened from its link; the field shows zero until then.
    await page.waitForFunction(() => [...document.querySelectorAll("input")].some((i) => i.checkVisibility() && i.value.replace(/\D/g, "") === "2000"));
    for (let n = 1; n < qty; n++) await tap(page.getByRole("button", { name: /^زيادة/ }).filter({ visible: true }).first());
    await tap(button("أضيفي إلى السلة"));
    await button("أُضيف إلى السلة").waitFor();
    await tap(button("عرض السلة"));
    await button("إتمام الطلب").waitFor();
  };
  const review = async ({ balance = false } = {}) => {
    await tap(button("إتمام الطلب"));
    await page.fill('input[aria-label="اسم الزبون"]', "سلمى");
    await page.fill('input[aria-label="رقم موبايل الزبون"]', "0944000" + (100 + server.orders.length));
    if (balance) await tap(page.getByRole("switch", { name: "اطلب وادفع من رصيدي" }));
    await tap(button("التالي"));
    await tap(button("اختاري المحافظة"));
    await page.getByRole("textbox", { name: "ابحثي عن منطقة أو محافظة", exact: true }).fill("مزه");
    await tap(page.getByRole("radio", { name: /^المزة.*دمشق$/ }));
    await page.getByRole("heading", { name: "أين يصل الطلب؟", exact: true }).waitFor({ state: "detached" });
    await page.fill('textarea[aria-label="العنوان التفصيلي"], input[aria-label="العنوان التفصيلي"]', "شارع المزة بجانب الجامع");
    await tap(button("مراجعة السعر وأجرة التوصيل"));
  };
  const sendButton = () => button("تأكيد وإرسال الطلب");
  const reviewed = async () => { await sendButton().waitFor(); await page.waitForFunction(() => ![...document.querySelectorAll('[aria-label="تأكيد وإرسال الطلب"]')].some((b) => b.getAttribute("aria-disabled") === "true")); };
  const done = async () => { await text(/استلم النظام طلبك/).waitFor(); };
  /** The connection lost and back: the phone asks for what changed. */
  const sync = async () => {
    await page.evaluate(() => { window.dispatchEvent(new Event("offline")); });
    await page.evaluate(() => { window.dispatchEvent(new Event("online")); });
  };
  // Express, an order of two creams (profit 4,000 with 2,000 each).
  const agree = async (total) => tap(page.getByRole("switch", { name: new RegExp("^تأكيد المبلغ\\D*" + total) }).filter({ visible: true }).first());
  /** The send button of an area with Express names the amount. */
  const fix = () => page.getByRole("button", { name: /^تثبيت الطلب بمبلغ/ }).filter({ visible: true }).first();
  /** What the bill, the button and the card say now, and that the order can go. */
  const bill = async () => (await said(text("على الزبون شامل التوصيل").locator("xpath=.."))).match(/[\d,]+/)[0];
  const terms = (over = {}) => { server.policy = { updated: "u" + ++server.stamp, enabled: true, rural: false, minutes: 180, factor: 1.4, messages: false, ...over }; };
  const express = async (payer) => {
    told = { ...server.price };
    await cart("p1", 2);
    await review();
    await id("express-review").waitFor();
    if (payer !== "regular") await tap(page.getByRole("button", { name: payer === "customer" ? /^من الزبون/ : /^من ربحي/ }).filter({ visible: true }).first());
  };

  try {
    await page.goto(base + "/");
    await page.waitForSelector('input[aria-label="رقم الموبايل"]');
    await page.fill('input[aria-label="رقم الموبايل"]', "0912345678");
    await page.fill('input[aria-label="كلمة المرور"]', "good");
    await page.locator('[aria-label="تسجيل الدخول"]').last().tap();
    await page.getByRole("tab", { name: "حسابي", exact: true }).waitFor();

    // 1. The price rises between the review and the send.
    await cart("p1", 2);
    await review();
    await reviewed();
    const mine = await said(text(/^ربحك المتوقع/).locator("xpath=.."));
    assert.match(mine, /4,000/, "her profit on two pieces: " + mine);
    server.price.p1 = 48000;
    await tap(sendButton());
    await id("price-change").waitFor();
    assert.match(await said(id("price-change-p1:")), /كريم مرطّب[\s\S]*47,000[\s\S]*50,000/);
    assert.match(await said(id("price-change-total")), /99,000[\s\S]*105,000/);
    assert.match(await said(id("price-change-profit")), /كما هو[\s\S]*4,000/);
    assert.ok(await inactive(sendButton()), "nothing can be sent before she agrees");
    assert.deepEqual([server.orders.length, server.sends.length], [0, 1], "no order at the old price, and no second send on its own");
    const box = await id("price-change").boundingBox();
    assert.ok(box.x >= 0 && box.x + box.width <= viewport.width + 1, "the card fits the screen");
    await shot("01-price-moved", id("price-change"));
    await tap(button("أوافق على السعر الجديد"));
    await id("price-change").waitFor({ state: "detached" });
    await reviewed();
    await tap(sendButton());
    await done();
    assert.deepEqual(server.orders.map((o) => [o.total, o.items[0].qty, o.items[0].profit]), [[105000, 2, 2000]], "one order, at the price she agreed to, with her quantity and profit");
    assert.equal(new Set(server.sends.map((s) => s.p_request)).size, 2, "the refused request is not reused for other terms");
    mark("a price that rose after the review: both prices, the total and her profit, one order after her yes");

    // 1b. The last look at availability is slow: from the tap the screen shows the send, and nothing can be edited behind it.
    server.price.p1 = 45000; told = { ...server.price };
    await cart("p1", 2);
    await review();
    await reviewed();
    server.stockDelay = 3000;
    const [sends, orders] = [server.sends.length, server.orders.length];
    await tap(sendButton());
    await id("checkout-sending").waitFor({ timeout: 1500 });
    assert.ok(await inactive(button("تعديل البيانات")), "what she would change now would not reach the order");
    assert.equal(server.sends.length, sends, "the send still waits for the last look");
    await done();
    server.stockDelay = 0;
    server.price.p1 = 48000;
    assert.deepEqual([server.sends.length, server.orders.length, server.orders.at(-1).total], [sends + 1, orders + 1, 99000]);
    mark("a slow last look at availability: the screen says the order is being sent from the tap, and the details stay as sent");

    // 2. A review kept through closing the app: checked before it can be sent, nothing of hers lost.
    told = { ...server.price };
    await cart("p1", 3);
    await review();
    await reviewed();
    await page.waitForTimeout(500);
    server.price.p1 = 46000;
    const asked = server.quotes;
    await page.goto(base + "/");
    await page.getByRole("tab", { name: "حسابي", exact: true }).waitFor();
    await tap(page.getByRole("button", { name: /^السلة/ }).filter({ visible: true }).first());
    await button("إتمام الطلب").waitFor();
    await tap(button("إتمام الطلب"));
    await id("price-change").waitFor();
    assert.equal(server.quotes, asked + 1, "asked once");
    assert.match(await said(id("price-change-total")), /155,000[\s\S]*149,000/, "three pieces, as she left them");
    assert.ok(await inactive(sendButton()));
    await shot("02-reopened-review", id("price-change"));
    await tap(button("أوافق على السعر الجديد"));
    await reviewed();
    mark("a review reopened after closing the app: asked again once, shown beside the one she reviewed");

    // 3. A sync under the open review: another product changes nothing, hers asks again at once.
    const quotes = server.quotes;
    server.price.p2 = 31000; told = { ...server.price, p1: 48000 };
    await sync();
    await page.waitForTimeout(6500);
    assert.equal(server.quotes, quotes, "a product that is not in her order: no question to the server");
    server.price.p1 = 47000; told = { ...server.price };
    await sync();
    await id("price-change").waitFor({ timeout: 20000 });
    assert.match(await said(id("price-change-total")), /149,000[\s\S]*152,000/);
    await tap(button("أوافق على السعر الجديد"));
    await reviewed();
    await page.waitForTimeout(1500);
    assert.equal(server.quotes, quotes + 1, "asked once for one change");
    mark("a synced price change under the review: asked at once and once; another product's change asks nothing");

    // 4. Her product is hidden, then shown again.
    server.hidden.add("p1");
    await tap(sendButton());
    await text(HIDDEN).waitFor();
    assert.ok(await inactive(sendButton()));
    await shot("03-hidden-product", button("مراجعة السلة"));
    await tap(button("مراجعة السلة"));
    await button("إتمام الطلب").waitFor();
    assert.match(await said(page.locator("body")), /كريم مرطّب/, "the line is still in her cart");
    // The sync then takes the product out of the phone's catalogue: the line keeps its name and says how many she had.
    await sync();
    await text(/الكمية 3 · لم يعد في الكتالوج/).waitFor();
    assert.match(await said(page.locator("body")), /كريم مرطّب/, "its name is still on the line");
    await shot("03b-removed-product", text(/لم يعد في الكتالوج/));
    server.hidden.clear();
    await sync();
    await text(/لم يعد في الكتالوج/).waitFor({ state: "detached" });
    await tap(button("إتمام الطلب"));
    await reviewed();
    assert.equal(await page.getByTestId("price-change").count(), 0, "back at the price she agreed to: nothing to agree to");
    await tap(sendButton());
    await done();
    assert.deepEqual([server.orders.at(-1).total, server.orders.at(-1).items[0].qty], [152000, 3]);
    mark("a hidden product: the reason, the way to her cart with its three pieces, and the order once it is back");

    if (role === "marketer") {
      // 5. A purchase from her balance.
      await cart("p1", 1);
      await review({ balance: true });
      const pay = button("تأكيد والدفع من رصيدي");
      await pay.waitFor();
      server.price.p1 = 50000;
      await tap(pay);
      await id("price-change").waitFor();
      assert.match(await said(id("price-change-total")), /يُخصم من رصيدك[\s\S]*47,000[\s\S]*50,000/);
      assert.equal(await page.getByTestId("price-change-profit").count(), 0, "a purchase has no profit row");
      const before = server.orders.length;
      assert.ok(await inactive(pay));
      await tap(button("أوافق على السعر الجديد"));
      await page.waitForTimeout(300);
      await tap(pay);
      await text(/استلم النظام طلبك/).waitFor();
      assert.deepEqual([server.orders.length, server.orders.at(-1).total], [before + 1, 50000]);
      mark("a purchase from the balance: what leaves it before and after, then one hold");

      // 6. An order kept without a connection.
      told = { ...server.price };
      await cart("p1", 1);
      server.down = true;
      await review();
      await tap(button("حفظ الطلب وإرساله عند الاتصال"));
      await text(/حُفظ الطلب على هذا الجهاز/).waitFor();
      const kept = server.orders.length;
      server.price.p1 = 53000;
      server.down = false;
      // The app asks by itself once the connection is back; her «إعادة المحاولة» only brings it forward, if still offered.
      await button("إعادة المحاولة").tap({ timeout: 3000 }).catch(() => {});
      await id("outbox-change-rows").waitFor();
      assert.match(await said(id("outbox-change-p1:")), /52,000[\s\S]*55,000/);
      assert.match(await said(id("outbox-change-total")), /57,000[\s\S]*60,000/);
      assert.match(await said(id("outbox-change-profit")), /كما هو[\s\S]*2,000/);
      assert.equal(server.orders.length, kept, "nothing sent at another price than the one she kept");
      await shot("04-kept-order", id("outbox-change-rows"));
      await tap(button("اعتماد السعر الجديد وإرسال"));
      await text(/أُرسل الطلب المحفوظ/).waitFor();
      assert.deepEqual([server.orders.length, server.orders.at(-1).total], [kept + 1, 60000]);
      mark("an order kept offline: its lines, total and profit beside the new ones, one order after her yes");

      // 6b. A review of hers opened again without a connection: the estimate says what the system's last total was.
      told = { ...server.price, p1: 50000 };
      await cart("p1", 1);
      await review();
      await reviewed();
      await page.waitForTimeout(500);
      await page.goto(base + "/");
      await page.getByRole("tab", { name: "حسابي", exact: true }).waitFor();
      await tap(page.getByRole("button", { name: /^السلة/ }).filter({ visible: true }).first());
      await button("إتمام الطلب").waitFor();
      server.down = true;
      await tap(button("إتمام الطلب"));
      await text(/آخر إجمالي راجعتِه من النظام/).waitFor();
      assert.match(await said(text(/آخر إجمالي راجعتِه من النظام/)), /60,000/);
      assert.match(await said(text(/\(تقديري\)$/).locator("xpath=..")), /57,000/);
      await shot("04b-estimate", text(/آخر إجمالي راجعتِه من النظام/));
      server.down = false;
      await tap(button("إعادة المحاولة بالاتصال الآن"));
      await reviewed();
      assert.equal(await page.getByTestId("price-change").count(), 0, "the price she had reviewed is still the price");
      await tap(sendButton());
      await done();
      assert.equal(server.orders.at(-1).total, 60000);
      mark("a review reopened offline: the last total of the system beside the estimate, then the same price confirmed");
    }
    // 7. Express. Its terms are read again with the price after a refusal, whoever pays the difference.
    Object.assign(server, { price: { p1: 45000, p2: 30000 }, fee: 5000 });
    let sent, saved, reads;
    const refused = async () => { [sent, saved, reads] = [server.sends.length, server.orders.length, server.terms]; await tap(fix()); };
    const go = async (total) => { assert.match(await said(fix()), new RegExp(total), "the button says what is sent"); await tap(fix()); await done(); };
    const nothingSaved = () => assert.deepEqual([server.sends.length, server.orders.length], [sent + 1, saved], "one refused send, no order, and no second send on its own");

    // Dearer, the customer pays: the card, the bill and what is sent are one figure.
    terms();
    await express("customer");
    await agree("101,000");
    assert.equal(await bill(), "101,000");
    terms({ factor: 1.8 });
    server.areasDelay = 1200;
    await refused();
    await id("price-change").waitFor();
    server.areasDelay = 0;
    nothingSaved();
    assert.ok(server.quoteAt < server.termsAt, "the new price is asked for beside the terms, not after them");
    assert.equal(server.terms, reads + 1, "the terms were read once, at once");
    assert.match(await said(id("price-change-express-customer")), /فرق Express على الزبون[\s\S]*2,000[\s\S]*4,000/);
    assert.match(await said(id("price-change-total")), /101,000[\s\S]*103,000/);
    assert.match(await said(id("price-change-profit")), /كما هو[\s\S]*4,000/);
    assert.equal(await bill(), "103,000", "the bill on the same screen");
    assert.equal(await page.getByText(/لم يتغيّر/).filter({ visible: true }).count(), 0, "never «nothing changed»");
    assert.equal(await page.getByRole("switch", { name: /^تأكيد المبلغ/ }).filter({ visible: true }).count(), 0, "one question at a time");
    assert.ok(await inactive(fix()));
    await shot("05-express-dearer", id("price-change"));
    await tap(button("أوافق على السعر الجديد"));
    await id("price-change").waitFor({ state: "detached" });
    assert.equal(await page.getByText(/لم يتغيّر/).filter({ visible: true }).count(), 0, "nor after her yes");
    await agree("103,000");
    await go("103,000");
    assert.deepEqual([server.sends.length, server.orders.length, server.orders.at(-1).total, server.orders.at(-1).payer, server.orders.at(-1).express], [sent + 2, saved + 1, 103000, "customer", 4000]);
    mark("Express dearer, paid by the customer: its difference and the total before and after, one order at the figure she agreed to");

    // Dearer, out of her profit: the customer's total stands, her profit moves.
    terms();
    await express("profit");
    await agree("99,000");
    terms({ factor: 1.6 });
    await refused();
    await id("price-change").waitFor();
    nothingSaved();
    assert.match(await said(id("price-change-express-profit")), /فرق Express من ربحك[\s\S]*2,000[\s\S]*3,000/);
    assert.match(await said(id("price-change-total")), /كما هو[\s\S]*99,000/);
    assert.match(await said(id("price-change-profit")), /2,000[\s\S]*1,000/);
    await tap(button("أوافق على السعر الجديد"));
    await agree("99,000");
    await go("99,000");
    assert.deepEqual([server.orders.length, server.orders.at(-1).total, server.orders.at(-1).payer, server.orders.at(-1).express], [saved + 1, 99000, "profit", 3000]);
    mark("Express dearer, out of her profit: her profit before and after, the customer's total the same");

    // The delivery fee and with it the difference; the product's price stands.
    terms();
    await express("customer");
    await agree("101,000");
    server.fee = 6000;
    await refused();
    await id("price-change").waitFor();
    nothingSaved();
    assert.match(await said(id("price-change-delivery")), /5,000[\s\S]*6,000/);
    assert.match(await said(id("price-change-express-customer")), /2,000[\s\S]*2,400/);
    assert.match(await said(id("price-change-total")), /101,000[\s\S]*102,400/);
    assert.equal(await bill(), "102,400");
    await tap(button("أوافق على السعر الجديد"));
    await agree("102,400");
    await go("102,400");
    assert.equal(server.orders.at(-1).total, 102400);
    server.fee = 5000;
    mark("a delivery fee that rose: its Express difference rises with it, on the card and on the bill");

    // Saved again as they were: nothing of hers moved, she is told so, and the next send goes through.
    terms();
    await express("customer");
    await agree("101,000");
    terms();
    await refused();
    await text(/لم يتغيّر عليكِ شيء/).waitFor();
    nothingSaved();
    assert.equal(await page.getByTestId("price-change").count(), 0);
    await agree("101,000");
    await go("101,000");
    assert.deepEqual([server.sends.length, server.orders.at(-1).total], [sent + 2, 101000], "no loop of refusals");
    mark("Express saved again as it was: the truth in words, and the next send goes through");

    // Switched off after her review: the order goes on as regular delivery, only after her yes.
    terms();
    await express("customer");
    await agree("101,000");
    terms({ enabled: false });
    await refused();
    await id("price-change").waitFor();
    nothingSaved();
    assert.match(await said(id("price-change")), /يصل بالتوصيل العادي/);
    assert.match(await said(id("price-change-total")), /101,000[\s\S]*99,000/);
    assert.equal(await bill(), "99,000");
    await shot("06-express-off", id("price-change"));
    await tap(button("أوافق على السعر الجديد"));
    await agree("99,000");
    await go("99,000");
    assert.deepEqual([server.sends.length, server.orders.at(-1).total, server.orders.at(-1).payer], [sent + 2, 99000, "regular"]);
    mark("Express switched off: its difference leaves the bill, and the order goes as regular delivery after her yes");

    // No captain can take it now, although the area's terms did not move: not offered on this order again.
    terms();
    await express("customer");
    await agree("101,000");
    server.captain = false;
    await refused();
    await id("price-change").waitFor();
    nothingSaved();
    assert.match(await said(id("price-change")), /لا يوجد كابتن جاهز[\s\S]*يصل بالتوصيل العادي/);
    await tap(button("أوافق على السعر الجديد"));
    await agree("99,000");
    await go("99,000");
    assert.deepEqual([server.sends.length, server.orders.at(-1).total], [sent + 2, 99000]);
    server.captain = true;
    mark("no captain for Express: the server's reason, then the order as regular delivery after her yes");

    // The area out of Express: her Express first, then a regular order there.
    terms();
    await express("customer");
    await agree("101,000");
    server.policy = null;
    await refused();
    await id("price-change").waitFor();
    nothingSaved();
    assert.match(await said(id("price-change-total")), /101,000[\s\S]*99,000/);
    await tap(button("أوافق على السعر الجديد"));
    await reviewed();
    await tap(sendButton());
    await done();
    assert.deepEqual([server.sends.length, server.orders.at(-1).total, server.orders.at(-1).payer], [sent + 2, 99000, undefined]);

    // Regular delivery where Express runs: other terms move no amount of hers, and she is not told that nothing changed.
    terms();
    await express("regular");
    await agree("99,000");
    terms({ factor: 2 });
    await refused();
    await text(/تغيّرت خيارات التوصيل في هذه المنطقة، ولم يتغيّر مبلغ طلبك ولا ربحك/).waitFor();
    nothingSaved();
    assert.equal(await page.getByText(/لم يتغيّر عليكِ شيء/).filter({ visible: true }).count(), 0);
    await shot("07-regular-new-terms", text(/تغيّرت خيارات التوصيل/));
    await agree("99,000");
    // Confirmed: the word about the terms goes, so the next one is the next refusal's.
    await text(/تغيّرت خيارات التوصيل/).waitFor({ state: "detached" });
    server.policy = null;
    await refused();
    await text(/تغيّرت خيارات التوصيل في هذه المنطقة/).waitFor();
    nothingSaved();
    await reviewed();
    await tap(sendButton());
    await done();
    assert.deepEqual([server.sends.length, server.orders.at(-1).total], [sent + 2, 99000]);
    mark("the area out of Express, and regular delivery under new terms: said as it is, and the order still goes");

    // The terms cannot be read after the refusal: nothing is claimed and nothing goes until they are.
    terms();
    await express("customer");
    await agree("101,000");
    terms({ factor: 1.8 });
    server.areasDown = true;
    await refused();
    await text(/تعذّر التحقق من خيارات Express/).waitFor();
    assert.ok(await inactive(fix()));
    assert.equal(await page.getByText(/لم يتغيّر/).filter({ visible: true }).count(), 0);
    const quoted = server.quotes;
    await page.waitForTimeout(2500);
    assert.equal(server.quotes, quoted, "no loop of questions");
    server.areasDown = false;
    await tap(button("إعادة المحاولة"));
    await id("price-change").waitFor();
    assert.match(await said(id("price-change-total")), /101,000[\s\S]*103,000/);
    nothingSaved();
    // Closed and opened again: her Express, its difference and the question are still there.
    await page.waitForTimeout(500);
    await page.goto(base + "/");
    await tap(page.getByRole("button", { name: /^السلة/ }).filter({ visible: true }).first());
    await tap(button("إتمام الطلب"));
    await id("price-change").waitFor();
    assert.match(await said(id("price-change-total")), /101,000[\s\S]*103,000/);
    await tap(button("أوافق على السعر الجديد"));
    await agree("103,000");
    await go("103,000");
    assert.deepEqual([server.orders.length, server.orders.at(-1).total], [saved + 1, 103000]);
    mark("the terms unread after a refusal: a retry of hers, no claim and no loop; the question survives closing the app");

    // Her Express, then the order corrected to an area that has none: a regular order she can send, and why it is one.
    terms();
    for (const payer of ["customer", "profit"]) {
      await express(payer);
      await agree(payer === "customer" ? "101,000" : "99,000");
      await tap(button("تعديل البيانات"));
      await tap(button("اختاري المنطقة"));
      await tap(page.getByRole("radio", { name: /المالكي/ }).or(page.getByRole("button", { name: /المالكي/ })).filter({ visible: true }).first());
      await tap(button("مراجعة السعر وأجرة التوصيل"));
      await reviewed();
      const why = text(/لا يتوفر Express في هذه المنطقة/);
      await why.waitFor();
      assert.equal(await page.getByTestId("express-review").filter({ visible: true }).count(), 0, "no Express to choose there");
      await page.waitForFunction(() => { const b = [...document.querySelectorAll("[role=button]")].find((one) => one.checkVisibility() && /تأكيد وإرسال الطلب/.test(one.textContent)); return b && b.getAttribute("aria-disabled") !== "true"; }, null, { timeout: 10000 });
      await shot("05c-area-without-express-" + payer, why);
      const placed = server.orders.length;
      await tap(sendButton());
      await done();
      assert.deepEqual([server.orders.length, server.orders.at(-1).total, server.orders.at(-1).express], [placed + 1, 99000, undefined], "one regular order, at its price");
    }
    mark("Express chosen, then an area without it: said, and the order goes as regular delivery, for each payer");

    // 7b. The order changed while its price is on its way.
    const toArea = async (name) => {
      await tap(button("اختاري المنطقة"));
      await tap(page.getByRole("radio", { name }).or(page.getByRole("button", { name })).filter({ visible: true }).first());
      await page.getByRole("heading", { name: "أين يصل الطلب؟", exact: true }).waitFor({ state: "detached" });
    };
    const ask = button("مراجعة السعر وأجرة التوصيل");
    /** Asks for the price over a slow network, changes the area meanwhile, and lets the old answer come. */
    const changedMeanwhile = async (area, late) => {
      Object.assign(server, { quoteDelay: 5000, lateAt: 0, quoteLost: late === "lost" });
      if (late === "refused") server.hidden.add("p1");
      await tap(ask);
      await page.waitForTimeout(400);
      assert.ok(await inactive(ask), "her price is being asked");
      await toArea(area);
      // At once, not when the old answer comes: what happened in words, and a button that works.
      await text(/غيّرتِ الطلب ونحن نحسب سعره/).waitFor({ timeout: 2000 });
      await page.waitForFunction(() => { const b = [...document.querySelectorAll('[aria-label="مراجعة السعر وأجرة التوصيل"]')].find((one) => one.checkVisibility()); return b && b.getAttribute("aria-disabled") !== "true"; }, null, { timeout: 2000 });
      assert.equal(server.lateAt, 0, "the old answer is still on its way");
      while (!server.lateAt) await page.waitForTimeout(100);
      await page.waitForTimeout(1200);
      assert.ok(await ask.isVisible(), "the old answer opens no review");
      assert.doesNotMatch(await said(page.locator("body")), new RegExp(`مراجعة الطلب|${HIDDEN}|تقديري|انتهى عرض`), "nor does it leave a price, a refusal or an estimate");
      Object.assign(server, { quoteDelay: 0, quoteLost: false });
      server.hidden.clear();
    };
    Object.assign(server, { policy: null, far: true });
    server.price.p1 = 45000; told = { ...server.price };
    await cart("p1", 2);
    await review();
    await reviewed();
    await tap(button("تعديل البيانات"));
    await changedMeanwhile(/المالكي/, "priced");
    await shot("09-changed-meanwhile", text(/غيّرتِ الطلب ونحن نحسب سعره/));
    await changedMeanwhile(/المزة/, "refused");
    await changedMeanwhile(/المالكي/, "lost");
    [sent, saved] = [server.sends.length, server.orders.length];
    await tap(ask);
    await reviewed();
    assert.match(await said(page.locator("body")), /9,000[\s\S]*103,000/, "the second area's own fee and total");
    assert.equal(await page.getByText(/لم يتغيّر/).filter({ visible: true }).count(), 0);
    await tap(sendButton());
    await done();
    assert.deepEqual([server.sends.length, server.orders.length, server.orders.at(-1).total, server.sends.at(-1).p_area], [sent + 1, saved + 1, 103000, "a2"], "one send, one order, at the area on her screen");
    mark("the area changed while a price, a refusal or a lost connection was on its way: none of it lands, and she asks again at once");

    // Refused for its price, then changed by her: the next price is another order's, and nothing is said to have stayed.
    await cart("p1", 2);
    await review();
    await reviewed();
    server.price.p1 = 48000; told = { ...server.price };
    server.quoteDelay = 5000;
    [sent, saved] = [server.sends.length, server.orders.length];
    await tap(sendButton());
    await text(/نتحقق من السعر الآن/).waitFor();
    await tap(button("تعديل البيانات"));
    await toArea(/المالكي/);
    await text(/غيّرتِ الطلب ونحن نحسب سعره/).waitFor({ timeout: 2000 });
    server.quoteDelay = 0;
    await tap(ask);
    await reviewed();
    assert.match(await said(page.locator("body")), /9,000[\s\S]*109,000/);
    assert.equal(await page.getByText(/لم يتغيّر/).filter({ visible: true }).count(), 0, "a dearer order is never said to be the same");
    await tap(sendButton());
    await done();
    assert.deepEqual([server.sends.length, server.orders.length, server.orders.at(-1).total], [sent + 2, saved + 1, 109000]);
    mark("a refused price, then another area: its own price, and never «nothing changed»");

    if (role === "marketer") {
      server.price.p1 = 45000; told = { ...server.price };
      await cart("p1", 1);
      server.quoteDelay = 5000;
      await review({ balance: true });
      await page.waitForTimeout(400);
      server.quoteDelay = 0;
      await toArea(/المالكي/);
      await text(/غيّرتِ الطلب ونحن نحسب سعره/).waitFor({ timeout: 2000 });
      await page.waitForTimeout(6000);
      assert.ok(await ask.isVisible(), "the old answer opens no review");
      await tap(ask);
      const pay = button("تأكيد والدفع من رصيدي");
      await pay.waitFor();
      assert.match(await said(text(/^يُخصم من رصيدك$/).locator("xpath=..")), /49,000/, "the second area's price");
      await tap(pay);
      await done();
      assert.equal(server.orders.at(-1).total, 49000);
      mark("a purchase from the balance whose area changed meanwhile: only its own price");
    }
    server.far = false;
    server.price.p1 = 45000; told = { ...server.price };

    // The Express terms still on their way beside the price of a review reopened: the same.
    const reopen = async () => {
      await page.waitForTimeout(600);
      await page.goto(base + "/");
      await tap(page.getByRole("button", { name: /^السلة/ }).filter({ visible: true }).first());
      await tap(button("إتمام الطلب"));
    };
    terms();
    await express("customer");
    await agree("101,000");
    server.areasDelay = 5000;
    await reopen();
    await text(/نتحقق من السعر الآن/).waitFor();
    await tap(button("تعديل البيانات"));
    await toArea(/المالكي/);
    await text(/غيّرتِ الطلب ونحن نحسب سعره/).waitFor({ timeout: 2000 });
    await page.waitForTimeout(6000);
    server.areasDelay = 0;
    assert.ok(await ask.isVisible(), "the terms of the order before open no review");
    await tap(ask);
    await reviewed();
    await text(/لا يتوفر Express في هذه المنطقة/).waitFor();
    // That area has no Express and she was told; then no connection: the first area's difference is not in the estimate.
    await tap(button("تعديل البيانات"));
    server.down = true;
    await tap(ask);
    await text("مراجعة الطلب دون اتصال").waitFor();
    const figure = async (label) => (await said(text(label).locator("xpath=.."))).match(/[\d,]+(?=\D*$)/)?.[0];
    assert.equal(await figure(/\(تقديري\)$/), "99,000", "the estimate of this area alone");
    assert.match(await said(text(/^فرق Express/).locator("xpath=..")), /يُحسب عند الاتصال/);
    await id("estimate-express").waitFor();
    await shot("10-estimate-other-area", id("estimate-express"));
    server.down = false;
    await tap(button("إعادة المحاولة بالاتصال الآن"));
    await reviewed();
    await tap(sendButton());
    await done();
    assert.equal(server.orders.at(-1).total, 99000);
    mark("Express of the first area: its terms on their way open no review of the second, and its difference is not in an estimate there");

    // The second area has no Express, and that is known together with a price that rose: the card says both.
    terms();
    await express("customer");
    await agree("101,000");
    server.areasDown = true;
    await reopen();
    await text(/تعذّر التحقق من خيارات Express/).waitFor();
    await tap(button("تعديل البيانات"));
    await toArea(/المالكي/);
    await tap(ask);
    await text(/تعذّر التحقق من خيارات Express/).waitFor();
    server.price.p1 = 48000; told = { ...server.price };
    server.areasDown = false;
    await tap(button("إعادة المحاولة"));
    await id("price-change").waitFor();
    assert.match(await said(id("price-change")), /Express[\s\S]*يصل بالتوصيل العادي/, "her Express is gone, said where she agrees");
    assert.match(await said(id("price-change-total")), /99,000[\s\S]*105,000/);
    await shot("11-no-express-price-moved", id("price-change"));
    await tap(button("أوافق على السعر الجديد"));
    await reviewed();
    await tap(sendButton());
    await done();
    assert.deepEqual([server.orders.at(-1).total, server.orders.at(-1).payer], [105000, undefined]);
    server.price.p1 = 45000; told = { ...server.price };
    mark("an area without Express and a price that rose, known together: the card says the order goes as regular delivery");

    // 8. Express chosen and confirmed, then no connection: whoever pays the difference, it waits for her word.
    const everywhere = async () => (await said(page.locator("body"))).replace(/\n+/g, " | ");
    /** The review she confirmed, reopened from a closed app without a connection. */
    const reopenedOffline = async () => {
      await page.waitForTimeout(600);
      await page.goto(base + "/");
      await page.getByRole("tab", { name: "حسابي", exact: true }).waitFor();
      await tap(page.getByRole("button", { name: /^السلة/ }).filter({ visible: true }).first());
      await button("إتمام الطلب").waitFor();
      server.down = true;
      await tap(button("إتمام الطلب"));
      await text("مراجعة الطلب دون اتصال").waitFor();
      await page.waitForTimeout(500);
    };
    const amount = async (label) => (await said(text(label).locator("xpath=.."))).match(/[\d,]+(?=\D*$)/)[0];
    const kept = async (payer, total, profit) => {
      terms();
      await express(payer);
      await agree(total);
      await reopenedOffline();
      assert.doesNotMatch(await everywhere(), /لن يُرسل الطلب قبل التأكد|تعذّر التحقق من خيارات Express|يُرسل تلقائياً|وإرساله عند الاتصال/, "nothing on the screen that will not be so");
      assert.match(await said(id("estimate-express")), /لن يُرسل الطلب وحده[\s\S]*مع Express أو بالتوصيل العادي/);
      assert.deepEqual([await amount(/^فرق Express/), await amount(/^ربحك المتوقع/), await amount(/\(تقديري\)$/)], ["2,000", profit, total], "her Express is in the estimate, on whoever pays it");
      await shot(`08-${payer}-offline`, button("حفظ الطلب لتأكيده عند الاتصال"));
      [sent, saved] = [server.sends.length, server.orders.length];
      await tap(button("حفظ الطلب لتأكيده عند الاتصال"));
      await text(/اخترتِ Express، فلا يُرسل وحده/).waitFor();
      assert.match(await said(id("outbox-express")), /الفرق 2,000[\s\S]*يُرسل بعد تأكيدك/);
      assert.doesNotMatch(await everywhere(), /تلقائي/);
    };
    const waitsForHer = async () => {
      await id("outbox-change-rows").waitFor();
      await page.waitForTimeout(1500);
      assert.deepEqual([server.sends.length, server.orders.length], [sent, saved], "back online: nothing sent before her word");
      assert.doesNotMatch(await everywhere(), /تلقائي/);
    };
    const sentOnce = async (sends) => {
      await page.waitForFunction(() => /أُرسل الطلب المحفوظ|استلم النظام الطلب/.test(document.body.innerText));
      await sync();
      await page.waitForTimeout(6500);
      assert.deepEqual([server.sends.length, server.orders.length], [sent + sends, saved + 1], "one order");
    };

    // The customer pays. The app is closed a second time before the connection is back, and Express is dearer then.
    await kept("customer", "101,000", "4,000");
    // The marketer's app opens from the copy on the phone; the supervisor's workspace has none and says so until she is back.
    await page.goto(base + "/");
    if (role === "marketer") {
      await page.getByRole("tab", { name: "حسابي", exact: true }).waitFor();
      await id("offline-banner").waitFor();
      assert.match(await everywhere(), /طلب Express يُرسل بعد تأكيدك/);
      await tap(page.getByRole("tab", { name: "طلباتي", exact: true }));
      await id("outbox-express").waitFor();
      assert.doesNotMatch(await everywhere(), /تلقائي/);
      await shot("08-customer-kept", id("outbox-express"));
    } else await button("إعادة تحميل الحساب").waitFor();
    terms({ factor: 1.8 });
    server.down = false;
    if (role === "marketer") await sync();
    else {
      await tap(button("إعادة تحميل الحساب"));
      await tap(page.getByRole("tab", { name: "طلباتي", exact: true }));
    }
    await waitsForHer();
    assert.match(await said(id("outbox-panel")), /اخترتِ Express لهذا الطلب[\s\S]*×1\.8، خلال 3 ساعات/, "the terms of now");
    assert.match(await said(id("outbox-change-express-customer")), /2,000[\s\S]*4,000/);
    assert.match(await said(id("outbox-change-total")), /101,000[\s\S]*103,000/);
    assert.match(await said(id("outbox-change-profit")), /كما هو[\s\S]*4,000/);
    assert.match(await said(id("outbox-regular")), /بالتوصيل العادي[\s\S]*99,000[\s\S]*4,000/);
    const panel = await id("outbox-panel").boundingBox();
    assert.ok(panel.x >= 0 && panel.x + panel.width <= viewport.width + 1, "the question fits the screen");
    await shot("08-customer-back", id("outbox-regular"));
    await tap(page.getByRole("button", { name: /^إرسال مع Express · 103,000/ }).filter({ visible: true }).first());
    await sentOnce(1);
    assert.deepEqual([server.orders.at(-1).total, server.orders.at(-1).payer, server.orders.at(-1).express], [103000, "customer", 4000]);
    mark("Express paid by the customer, kept offline and the app closed twice: never sent alone, then once at the terms she confirmed");

    // Her profit pays. No captain can take it once she confirms: the reason, and regular delivery only by her word.
    await kept("profit", "99,000", "2,000");
    server.captain = false;
    server.down = false;
    await sync();
    await waitsForHer();
    assert.match(await said(id("outbox-change-total")), /كما هو[\s\S]*99,000/);
    assert.match(await said(id("outbox-change-profit")), /كما هو[\s\S]*2,000/);
    assert.match(await said(id("outbox-regular")), /99,000[\s\S]*4,000/, "what regular delivery leaves her");
    await shot("08-profit-back", id("outbox-regular"));
    await tap(page.getByRole("button", { name: /^إرسال مع Express · 99,000/ }).filter({ visible: true }).first());
    await text(/لا يوجد كابتن جاهز[\s\S]*لن يُرسل بالتوصيل العادي إلا بموافقتك/).waitFor();
    assert.deepEqual([server.sends.length, server.orders.length], [sent + 1, saved]);
    assert.equal(await page.getByRole("button", { name: /^إرسال مع Express/ }).filter({ visible: true }).count(), 0);
    assert.match(await said(id("outbox-change-profit")), /2,000[\s\S]*4,000/);
    await shot("08-profit-refused", id("outbox-change-rows"));
    await tap(page.getByRole("button", { name: /^إرسال بالتوصيل العادي · 99,000/ }).filter({ visible: true }).first());
    await sentOnce(2);
    assert.deepEqual([server.orders.at(-1).total, server.orders.at(-1).payer], [99000, undefined]);
    server.captain = true;
    mark("Express out of her profit, kept offline: her profit before and after, the refusal's reason, regular delivery only after her word");

    // Without Express, as before: kept, and sent by itself, once.
    terms();
    await express("regular");
    await agree("99,000");
    await reopenedOffline();
    assert.equal(await page.getByTestId("estimate-express").count(), 0);
    [sent, saved] = [server.sends.length, server.orders.length];
    await tap(button("حفظ الطلب وإرساله عند الاتصال"));
    await text(/يُرسل تلقائياً حين يعود الاتصال/).waitFor();
    server.down = false;
    await sync();
    await sentOnce(1);
    assert.equal(server.orders.at(-1).total, 99000);
    server.policy = null;
    mark("regular delivery kept offline: sent by itself once the connection is back, one order");
    assert.deepEqual(errors, []);
    fs.writeFileSync(path.join(out, `${role}-${device}.json`), JSON.stringify({ role, device, scope: "production marketer web; fake server", checks }, null, 2));
    console.log(`order-reconfirm (${role}, ${device}): ${checks.length} checks passed`);
  } catch (error) {
    await page.screenshot({ path: path.join(out, `${role}-${device}-failed.png`), fullPage: true }).catch(() => {});
    console.error(error);
    process.exitCode = 1;
  } finally {
    await browser.close();
    files.close();
  }
});
