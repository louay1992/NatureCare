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
const server = { price: { p1: 45000, p2: 30000 }, fee: 5000, hidden: new Set(), orders: [], quotes: 0, sends: [], down: false };
let told = { ...server.price };
const names = { p1: "كريم مرطّب", p2: "شامبو بالأعشاب" };
const catalog = () => ({ team_id: "t1", team: "فريق دمشق", categories: [{ id: "c1", name: "العناية بالبشرة" }], provinces: [{ id: "pr1", name: "دمشق" }], areas: [{ id: "a1", name: "المزة", province_id: "pr1", delivery_fee: 5000 }],
  products: Object.keys(names).map((id) => ({ id, name: names[id], category_id: "c1", description: "وصف " + names[id], price: told[id], max_profit: 5000, max_order_qty: 20, media: [{ kind: "image", url: "https://img.test/p.png" }] })) });
const refuse = (message) => [{ message, code: "P0001" }, 400];
function price(items, balance) {
  const lines = items.filter((i) => i.product_id);
  if (lines.some((i) => server.hidden.has(i.product_id))) return null;
  const priced = lines.map((i) => { const base = server.price[i.product_id] - (balance ? 5000 : 0), profit = balance ? undefined : i.profit;
    return { product_id: i.product_id, name: names[i.product_id], qty: i.qty, unit_price: base + (profit ?? 0), ...(balance ? {} : { profit, price: base }) }; });
  const items_total = priced.reduce((sum, i) => sum + i.unit_price * i.qty, 0);
  const q = { items: priced, items_total, delivery_fee: server.fee, total: items_total + server.fee };
  return { ...q, revision: Buffer.from(JSON.stringify(q)).toString("base64").slice(-60) };
}
const HIDDEN = "منتج غير متاح أو تسعيره يحتاج مراجعة";
function submit(body, balance) {
  const before = server.orders.find((o) => o.request === body.p_request);
  if (before) return before.id;
  const q = price(body.p_items, balance);
  if (!q) return refuse(HIDDEN);
  if (q.revision !== body.p_revision) return refuse(balance ? "تغيّر السعر أو الأجرة أو الحصص؛ راجعي الملخص مجدداً"
    : role === "supervisor" ? "تغيّر السعر أو أجرة التوصيل أو فريقكِ الأساسي؛ راجعي الطلب من جديد" : "تغيّر السعر أو أجرة التوصيل؛ راجع الملخص وأكد مجددًا");
  const id = "order-" + (server.orders.length + 1);
  server.orders.push({ id, request: body.p_request, total: q.total, items: q.items, customer: body.p_customer, balance });
  return id;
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
    const { products, ...top } = catalog(), cursor = "c1." + Buffer.from(JSON.stringify(told)).toString("hex");
    if (body.p_cursor === cursor) return { schema: 2, mode: "delta", cursor };
    const held = body.p_cursor ? JSON.parse(Buffer.from(body.p_cursor.slice(3), "hex").toString()) : null;
    return held ? { schema: 2, mode: "delta", cards: products.filter((p) => held[p.id] !== p.price), cursor }
      : { schema: 2, mode: "full", complete: true, cards: products, top, order: products.map((p) => "s:" + p.id), cursor };
  }
  if (name === (role === "supervisor" ? "supervisor_quote_sale" : "commerce_quote_order")) { server.quotes++; return price(body.p_items, false) ?? refuse(HIDDEN); }
  if (name === (role === "supervisor" ? "supervisor_submit_sale" : "commerce_submit_order")) { server.sends.push(body); return submit(body, false); }
  if (name === "personal_order_quote") { const q = price(body.p_items, true); return q ? { ...q, available: 500000, remaining: 500000 - q.total } : refuse(HIDDEN); }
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
    personal_order_context: personal, supervisor_personal_order_context: { ...personal, enabled: false }, personal_order_list: [],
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
    if (server.down) return r.abort("failed");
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
    await tap(page.getByRole("radio", { name: "المزة، دمشق", exact: true }));
    await page.getByRole("heading", { name: "أين يصل الطلب؟", exact: true }).waitFor({ state: "detached" });
    await page.fill('textarea[aria-label="العنوان التفصيلي"], input[aria-label="العنوان التفصيلي"]', "شارع المزة بجانب الجامع");
    await tap(button("مراجعة السعر وأجرة التوصيل"));
  };
  const sendButton = () => button("تأكيد وإرسال الطلب");
  const reviewed = async () => { await sendButton().waitFor(); await page.waitForFunction(() => ![...document.querySelectorAll('[aria-label="تأكيد وإرسال الطلب"]')].some((b) => b.getAttribute("aria-disabled") === "true")); };
  const done = async () => { await text(/استلم النظام طلبك/).waitFor(); };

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
    await page.evaluate(() => { window.dispatchEvent(new Event("offline")); });
    await page.evaluate(() => { window.dispatchEvent(new Event("online")); });
    await page.waitForTimeout(6500);
    assert.equal(server.quotes, quotes, "a product that is not in her order: no question to the server");
    server.price.p1 = 47000; told = { ...server.price };
    await page.evaluate(() => { window.dispatchEvent(new Event("offline")); });
    await page.evaluate(() => { window.dispatchEvent(new Event("online")); });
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
    server.hidden.clear();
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
    }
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
