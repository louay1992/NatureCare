/* The captain's shipping pages on the web export, driven the way he goes through them, local fixtures only (never a real account): pictures, and
 * what must hold on the way. 1 the list, 2 agreeing with the customer, 3 the hand-over, 4 the parcels at the companies, 5 pieces there and a parcel
 * given to another customer, 6 the days and the message, 7 the companies' fees, 8 the filters, 9 another way to pay.
 * Usage: npm run export:web && BATCH=1 node tests/shipping-shots-v2.cjs <out-dir>   (batches 1..9; W, H, THEME, LARGE=1). Not part of CI. */
const { chromium } = require("playwright");
const fs = require("node:fs/promises");
const path = require("node:path");
const http = require("node:http");
const { openPrefs, dressPrefs } = require("./pref-steps.cjs");
(async () => {
  const dist = path.resolve(__dirname, "../dist/web"), out = path.resolve(process.argv[2] || "test-results/shipping-v2");
  const batch = Number(process.env.BATCH || 1);
  await fs.mkdir(out, { recursive: true });
  const server = http.createServer(async (req, res) => {
    try { const file = path.join(dist, new URL(req.url, "http://localhost").pathname); const f = path.extname(file) ? file : path.join(dist, "index.html");
      res.setHeader("content-type", f.endsWith(".js") ? "application/javascript" : f.endsWith(".png") ? "image/png" : f.endsWith(".ttf") ? "font/ttf" : "text/html"); res.end(await fs.readFile(f));
    } catch { res.writeHead(404); res.end(); }
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const origin = "http://127.0.0.1:" + server.address().port;
  const browser = await chromium.launch({ headless: true, executablePath: process.env.BROWSER_BINARY || undefined });
  const now = () => new Date().toISOString(), ago = (d) => new Date(Date.now() - d * 864e5).toISOString();
  const uid = (n) => "00000000-0000-0000-0000-0000000002" + String(n).padStart(2, "0");
  const item = (q = 2) => ({ id: "i" + q, product_id: "p1", qty: q, unit_price: 30000, list_price: 25000, products: { name: "مجموعة العناية اليومية" } });
  const base = { captain_id: "captain1", customer_phone: "0944123456", governorate: "حلب", total: 165000, items_total: 150000, delivery_fee: 15000, area_id: "a1", province_id: "pr1",
    created_at: ago(1), status_at: now(), order_source: "marketer_app", fulfillment_warehouse_id: "w1", order_items: [item()], fulfillment_type: "shipping", shipping_company_id: "co1", cod_state: "not_due",
    customer_address: "حلب، الشهباء، شارع الجامعة، بناء رقم ٤٢" };
  const mk = (n, name, status, stage, extra = {}) => ({ ...base, id: uid(n), order_no: 3000 + n, customer_name: name, status, shipping_stage: stage,
    waybill_no: ["awaiting_confirmation", "awaiting_handoff"].includes(stage) ? null : "ZJ-77" + n + "0912", shipping_handed_at: ["awaiting_confirmation", "awaiting_handoff"].includes(stage) ? null : ago(2), ...extra });
  let orders = [
    mk(1, "ريم العلي", "assigned", "awaiting_confirmation"),
    mk(2, "سامر حداد", "no_answer", "awaiting_confirmation", { shipping_contact: "no_answer" }),
    mk(3, "ليلى حسن", "assigned", "awaiting_handoff", { shipping_confirmed_at: now(), shipping_confirmed_total: 165000 }),
    mk(4, "نور الدين بن عبد الرحمن الأيوبي", "in_delivery", "in_transit"),
    mk(5, "هالة يوسف", "in_delivery", "arrived", { shipping_handed_at: ago(8) }),
    mk(6, "ماهر ناصر", "in_delivery", "delivery_failed", { shipping_handed_at: ago(16) }),
    mk(7, "دينا قاسم", "in_delivery", "handed_to_carrier"),
    mk(8, "باسل خوري", "delivered", "delivered_by_carrier", { cod_state: "due_from_carrier", cod_amount: 165000, delivered_at: ago(1) }),
    mk(9, "رنا سليمان", "cancelled", "return_received", { return_loss_bearer: "captain", return_loss_amount: 12000 }),
    mk(10, "وسيم عيسى", "in_delivery", "in_transit", { receipt_update_pending: true, reassigned_from: uid(11) }),
    { ...base, id: uid(20), order_no: 3020, customer_name: "أحمد محمد", status: "assigned", fulfillment_type: "delivery", shipping_company_id: null, shipping_stage: null, governorate: "دمشق", customer_address: "دمشق، المزة" },
    { ...base, id: uid(21), order_no: 3021, customer_name: "سارة أحمد", status: "in_delivery", fulfillment_type: "delivery", shipping_company_id: null, shipping_stage: null, governorate: "دمشق", customer_address: "دمشق، المالكي" },
  ];
  const due = () => orders.filter((o) => o.status === "in_delivery" && o.shipping_handed_at).map((o) => { const days = Math.floor((Date.now() - Date.parse(o.shipping_handed_at)) / 864e5);
    const state = days >= 14 ? "return" : days >= 7 ? "pickup" : null; return state && { order_id: o.id, state, days, pickup_days: 7, return_days: 14 }; }).filter(Boolean);
  const company = { id: "co1", name: "زاجل للشحن", tracking_url: "https://zajil.example/t/{waybill}", return_loss_bearer: "naturecare" };
  // Batch 8: the orders spread over two provinces and three areas, so each state shows its area headings and filters.
  if (batch === 8) {
    const areaOf = { 3002: "a2", 3004: "a5", 3010: "a2", 3012: "a5" };
    orders = orders.map((o) => (areaOf[o.order_no] ? { ...o, area_id: areaOf[o.order_no], governorate: areaOf[o.order_no] === "a5" ? "دمشق" : "حلب" } : o));
    orders.push({ ...orders[0], id: uid(12), order_no: 3012, customer_name: "جود الأحمد", area_id: "a5", governorate: "دمشق", shipping_contact: "closed", status: "closed" });
  }
  // Batch 9: a confirmed shipping order paid in advance by Sham Cash (fee 0) that the officer switches to cash to the company.
  const methodCalls = [];
  if (batch === 9) orders = orders.map((o) => o.order_no === 3003 ? { ...o, payment_method: "shamcash_prepaid", payment_status: "awaiting", collection_fee: 0, total: 165000 } : o);
  // His account with the company, from the same parcels: what it received and has not paid yet, and what is still with it.
  const accounts = () => orders.filter((o) => o.shipping_stage).map((o) => ({ id: o.id, order_no: o.order_no, customer_name: o.customer_name, customer_phone: o.customer_phone, status: o.status, stage: o.shipping_stage,
    state: o.shipping_stage === "delivered_by_carrier" ? "due" : o.status === "in_delivery" ? "in_flight" : o.status === "cancelled" ? "closed" : "awaiting", waybill_no: o.waybill_no, company_id: "co1", company_name: "زاجل للشحن", tracking_url: null, province: o.governorate,
    area: "الشهباء", total: o.total, items_total: o.items_total, owed_amount: 0, cod_amount: o.total, expected_fee: 3500, payment_method: "cash", handed_at: o.shipping_handed_at || null, delivered_at: o.delivered_at || null, created_at: o.created_at, overdue: false, payment: null, flag: null }));
  const overview = () => { const of = (state) => { const rows = accounts().filter((r) => r.state === state), total = rows.reduce((n, r) => n + r.cod_amount, 0); return { count: rows.length, total, fees: rows.length * 3500, net: total - rows.length * 3500, overdue: 0, oldest: null, lost: 0, disputed: 0, payments: 0 }; };
    const all = { due: of("due"), in_flight: of("in_flight"), flagged: of("flagged"), received: of("received") };
    return { currency: "ل.س", as_of: now(), owed_to_company: 150000, companies: [{ id: "co1", name: "زاجل للشحن", active: true, tracking_url: null, remit_days: 7, ...all }], totals: all }; };
  const receipts = {}, sent = []; let slow = 0;
  let fees = [
    { company_id: "co1", company: "زاجل للشحن", updated_at: now(), updated_by_admin: false,
      tiers: [{ from: 0, to: 100000, fee: 1500 }, { from: 100001, to: 250000, fee: 3500 }, { from: 250001, to: null, fee: 5000 }],
      areas: [{ area_id: "a1", name: "الشهباء", province: "حلب" }, { area_id: "a2", name: "الفرقان", province: "حلب" }, { area_id: "a3", name: "السبيل", province: "حلب" }],
      exceptions: [{ area_id: "a2", name: "الفرقان", province: "حلب", tiers: [{ from: 0, to: null, fee: 2500 }], updated_at: now(), updated_by_admin: true }] },
    { company_id: "co2", company: "الأمل للشحن", updated_at: null, updated_by_admin: false, tiers: [], areas: [{ area_id: "a4", name: "الحمدانية", province: "حلب" }], exceptions: [] },
  ];
  const context = await browser.newContext({ viewport: { width: Number(process.env.W || 390), height: Number(process.env.H || 844) }, timezoneId: "Asia/Damascus", deviceScaleFactor: 2, serviceWorkers: "block" });
  await context.routeWebSocket("**/*", (ws) => ws.close());
  await context.route("**/*", async (route) => {
    const req = route.request(), u = new URL(req.url());
    if (u.origin === origin) return route.continue();
    if (u.hostname === "zajil.example") return route.fulfill({ status: 200, body: "tracking" });
    if (!u.hostname.endsWith(".supabase.co")) return route.abort();
    const p = u.pathname; let body = {}; try { body = req.postDataJSON?.() || {}; } catch { body = {}; }
    const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
    if (req.method() === "OPTIONS") return route.fulfill({ status: 200, headers: cors });
    if (p.includes("/rpc/")) sent.push({ fn: p.split("/").pop(), body });
    let result = [];
    if (p.startsWith("/storage/v1/object/sign/")) result = { signedURL: "/object/sign/shipping-receipts/x.jpg?token=t" };
    else if (p.startsWith("/storage/v1/object/")) result = { Key: p.replace("/storage/v1/object/", ""), Id: "obj" };
    else if (p.endsWith("/token")) result = { access_token: "eyJhbGciOiJIUzI1NiJ9." + Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600, sub: "u1" })).toString("base64url") + ".s", token_type: "bearer", expires_in: 3600,
      expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: "r", user: { id: "u1", aud: "authenticated", role: "authenticated", email: "u1@captain.local", app_metadata: {}, user_metadata: {}, created_at: now() } };
    else if (p.endsWith("/subscription_access")) result = { schema: 1, allowed: true, configured: true, checked_at: now(), expires_at: new Date(Date.now() + 864e5).toISOString(), reason: "active" };
    else if (p.endsWith("/captains")) result = { id: "captain1", auth_user_id: "u1", name: "محمد التجريبي", active: true, warehouse_id: "w1" };
    else if (p.endsWith("/working_orders")) result = orders;
    else if (p.endsWith("/settings")) result = Object.entries({ currency: "ل.س", business_name: "NatureCare", phone_country: "963" }).map(([key, value]) => ({ key, value }));
    else if (p.endsWith("/captain_balances")) result = { balance: 0, delivered_count: 0, delivered_total: 0, paid_total: 0, fees_total: 0 };
    else if (p.endsWith("/shipping_company_lookup")) result = [company];
    else if (p.endsWith("/captain_shipping_due")) result = due();
    else if (p.endsWith("/captain_carrier_overview")) result = overview();
    else if (p.endsWith("/captain_carrier_orders")) { const rows = accounts().filter((r) => body.p_filters?.state === "all" || r.state === body.p_filters?.state); result = { total: rows.length, offset: 0, rows }; }
    else if (p.endsWith("/captain_shipping_fees")) result = fees;
    else if (p.endsWith("/captain_save_shipping_fees")) {
      fees = fees.map((c) => c.company_id !== body.p_company ? c : !body.p_area ? { ...c, tiers: body.p_tiers, updated_at: now(), updated_by_admin: false }
        : { ...c, exceptions: [...c.exceptions.filter((e) => e.area_id !== body.p_area), ...(body.p_tiers.length ? [{ ...c.areas.find((x) => x.area_id === body.p_area), tiers: body.p_tiers, updated_at: now(), updated_by_admin: false }] : [])] });
      result = fees;
    }
    else if (p.endsWith("/captain_shipping_settings")) result = { defaults: { pickup_days: 7, return_days: 14 }, areas: [
      { area_id: "a1", name: "الشهباء", province: "حلب", pickup_days: 7, return_days: 14, is_default: true, company_id: "co1", company: "زاجل للشحن", delivery_fee: 15000, officer_fee: 3000 },
      { area_id: "a2", name: "الفرقان", province: "حلب", pickup_days: 5, return_days: 12, is_default: false, company_id: "co1", company: "زاجل للشحن", delivery_fee: 15000, officer_fee: 3000 },
      { area_id: "a4", name: "الزهرة", province: "حمص", pickup_days: 7, return_days: 14, is_default: true, company_id: "co2", company: "الأمل للشحن", delivery_fee: 20000, officer_fee: 2500 }] };
    else if (p.endsWith("/captain_shipping_stock")) result = { companies: [{ id: "co1", name: "زاجل للشحن", pieces: 10, orders: 5, products: [{ product_id: "p1", name: "مجموعة العناية اليومية", qty: 8, orders: 4 }, { product_id: "p2", name: "زيت الأرغان", qty: 2, orders: 1 }] }],
      by_product: [{ product_id: "p1", name: "مجموعة العناية اليومية", qty: 8, orders: 4, companies: [{ id: "co1", name: "زاجل للشحن", qty: 8 }] }, { product_id: "p2", name: "زيت الأرغان", qty: 2, orders: 1, companies: [{ id: "co1", name: "زاجل للشحن", qty: 2 }] }],
      orders: orders.filter((o) => o.status === "in_delivery").map((o) => ({ order_id: o.id, order_no: o.order_no, customer_name: o.customer_name, company_id: "co1", stage: o.shipping_stage, waybill_no: o.waybill_no, days: Math.floor((Date.now() - Date.parse(o.shipping_handed_at)) / 864e5), items: [{ product_id: "p1", name: "مجموعة العناية اليومية", qty: 2 }] })) };
    else if (p.endsWith("/shipping_reassign_candidates")) result = body.p_order === uid(3) ? { role: "target", rows: [{ id: uid(6), order_no: 3006, customer_name: "ماهر ناصر", area: "الشهباء", same_area: true, stage: "delivery_failed", waybill_no: "ZJ-7760912", days: 16, total: 165000 }] }
      : { role: "source", rows: [{ id: uid(3), order_no: 3003, customer_name: "ليلى حسن", area: "الشهباء", same_area: true, total: 165000, confirmed_at: now() }] };
    else if (p.endsWith("/shipping_receipt_intent")) { const id = "rc-" + body.p_request; receipts[id] = { order: body.p_order }; result = { id, bucket: "shipping-receipts", path: body.p_order + "/" + id, confirmed: false }; }
    else if (p.endsWith("/shipping_receipt_confirm")) result = { id: body.p_id, kind: "handoff", bucket: "shipping-receipts", path: "x/" + body.p_id, created_at: now() };
    else if (p.endsWith("/shipping_receipt_list")) result = Object.entries(receipts).filter(([, r]) => r.order === body.p_order).map(([id]) => ({ id, kind: "handoff", bucket: "shipping-receipts", path: "x/" + id, created_at: now() }));
    else if (/\/rpc\/shipping_(contact|handoff|progress|deliver|start_return|receive_return|reassign)$/.test(p)) {
      if (slow) await new Promise((r) => setTimeout(r, slow));
      const op = p.split("/").pop(), id = body.p_order || body.p_source;
      orders = orders.map((o) => o.id !== id ? o : op === "shipping_contact" ? (body.p_outcome === "confirmed" ? { ...o, status: "assigned", shipping_stage: "awaiting_handoff", shipping_contact: null, shipping_confirmed_at: now(), shipping_confirmed_total: 165000 }
          : { ...o, status: body.p_outcome, shipping_contact: body.p_outcome, captain_note: body.p_note })
        : op === "shipping_handoff" ? { ...o, status: "in_delivery", shipping_stage: "handed_to_carrier", waybill_no: body.p_waybill, shipping_handed_at: now() }
        : op === "shipping_progress" ? { ...o, shipping_stage: body.p_stage } : op === "shipping_deliver" ? { ...o, status: "delivered", shipping_stage: "delivered_by_carrier" } : o);
      result = {};
    } else if (p.endsWith("/captain_payment_method_quote")) {
      const cash = body.p_method === "cash"; methodCalls.push({ name: "quote", body });
      result = { order_id: body.p_order, method: body.p_method, shipping: true, collection_before: 0, collection_after: cash ? 3500 : 0, total_before: 165000, total_after: cash ? 168500 : 165000, reconfirm: cash };
    } else if (p.endsWith("/captain_change_payment_method")) {
      methodCalls.push({ name: "change", body });
      orders = orders.map((o) => o.id !== body.p_order ? o : { ...o, payment_method: body.p_method, payment_status: body.p_method === "shamcash_prepaid" ? "awaiting" : "due",
        collection_fee: body.p_method === "cash" ? 3500 : 0, total: body.p_method === "cash" ? 168500 : 165000, shipping_stage: "awaiting_confirmation", shipping_confirmed_at: null, shipping_confirmed_total: null });
      const o = orders.find((x) => x.id === body.p_order);
      result = { order_id: o.id, order_no: o.order_no, method: o.payment_method, status: o.payment_status, changed: true, fulfillment: "shipping", collection_fee: o.collection_fee };
    } else if (p.endsWith("/captain_workbench")) result = { incoming: [], outgoing: [], edits: [] };
    else if (p.endsWith("/captain_withdrawals")) result = { custody: 0, fees_total: 0, open: [], done: [] };
    else if (p.includes("/rpc/captain_operations") && batch === 8) result = { now: now(), followups: [], revisions: [], decisions: [], settings: {},
      areas: [{ id: "a1", name: "الشهباء", province: "حلب" }, { id: "a2", name: "الفرقان", province: "حلب" }, { id: "a5", name: "المزة", province: "دمشق" }], provinces: [] };
    else if (p.includes("/rpc/captain_operations") || /\/captain_(account_overview|custody_log|payment_breakdown)$/.test(p)) return route.fulfill({ status: 404, headers: cors, contentType: "application/json", body: JSON.stringify({ code: "PGRST202", message: "Could not find the function" }) });
    return route.fulfill({ status: 200, contentType: "application/json", headers: cors, body: JSON.stringify(result) });
  });
  const page = await context.newPage(), errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  /** Bringing a key into view scrolls the page's fixed frame as well, which no finger can do: it is put back before a picture. */
  const settle = (page) => page.evaluate(() => { for (const e of document.querySelectorAll("div")) if (e.scrollTop && !/auto|scroll/.test(getComputedStyle(e).overflowY)) e.scrollTop = 0; });
  const shot = async (name, full = false) => { await page.waitForTimeout(600); await settle(page); await page.screenshot({ path: path.join(out, name + ".png"), fullPage: full }); console.log("shot", name); };
  const width = Number(process.env.W || 390), one = (id) => page.getByTestId(id).last(), has = async (id) => (await page.getByTestId(id).count()) > 0;
  const must = (ok, say) => { if (!ok) throw new Error(say); }, calls = (fn) => sent.filter((c) => c.fn === fn), norm = (t) => t.replace(/\u00A0/g, " ").replace(/\s+/g, " ");
  const tap = async (id, wait = 500) => { await one(id).click(); await page.waitForTimeout(wait); };
  const type = async (id, text) => { await one(id).fill(text); await page.keyboard.press("Tab"); await page.waitForTimeout(300); };
  const press = async (name, wait = 600) => { await page.getByRole("button", { name }).last().click(); await page.waitForTimeout(wait); };
  /** What cannot be taken back is held for three seconds. */
  const hold = async (id, ms = 3400) => { await one(id).scrollIntoViewIfNeeded(); const b = await one(id).boundingBox(); await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await page.waitForTimeout(ms); await page.mouse.up(); await page.waitForTimeout(400); };
  const down = async (y) => { await page.mouse.move(width / 2, 520); await page.mouse.wheel(0, y); await page.waitForTimeout(350); };
  const row = (n) => page.getByTestId("order-" + uid(n));
  /** The parcel's row, in whichever of the three parts of the list it stands. */
  const reveal = async (n) => {
    for (const part of ["yours", "away", "done"]) {
      await tap("shipping-tab-" + part, 450);
      for (let i = 0; i < 12 && !(await row(n).count()); i++) await down(420);
      if (await row(n).count()) return row(n).first().scrollIntoViewIfNeeded();
    }
    throw new Error("no parcel " + n);
  };
  const open = async (n) => { await reveal(n); await row(n).first().click(); await page.getByTestId("shipping-page").waitFor(); await page.waitForTimeout(700); };
  const leave = async () => { await press(/^رجوع/); await page.getByTestId("shipping-page").waitFor({ state: "detached" }); };
  const paper = async () => Buffer.from(await page.evaluate(() => { // a harmless notice drawn on every machine: no personal files, no real customer
    const canvas = document.createElement("canvas"), ctx = canvas.getContext("2d"); canvas.width = 900; canvas.height = 1200;
    ctx.fillStyle = "#fffcf4"; ctx.fillRect(0, 0, 900, 1200); ctx.fillStyle = "#10462e"; ctx.textAlign = "center"; ctx.font = "bold 56px sans-serif"; ctx.fillText("إشعار شحن تجريبي", 450, 330); ctx.fillText("ZJ-5530012", 450, 460);
    return canvas.toDataURL("image/jpeg", 0.9).split(",")[1];
  }), "base64");
  try {
    await page.goto(origin);
    await page.getByTestId("login-phone").waitFor({ timeout: 20000 });
    await page.getByTestId("login-phone").fill("0991234567"); await page.getByTestId("login-password").fill("fixture-password"); await page.getByTestId("login-submit").click();
    await page.getByTestId("dashboard-screen").waitFor({ timeout: 20000 });
    await dressPrefs(page, { theme: process.env.THEME, font: process.env.LARGE });
    await tap("tab-orders", 900);
    await one("mode-shipping").waitFor({ timeout: 15000 });
    if (batch === 1) await shot("1-01-delivery-with-the-pair");
    await tap("mode-shipping"); await page.getByTestId("shipping-list").waitFor();
    if (batch === 1) {
      await shot("1-02-yours");
      // The pair pressed again and again while the pages still change places: the one he chose last stays.
      await page.evaluate(async () => {
        for (const to of ["delivery", "shipping", "delivery", "shipping"]) { [...document.querySelectorAll(`[data-testid="mode-${to}"]`)].pop()?.click(); await new Promise((go) => requestAnimationFrame(() => requestAnimationFrame(go))); }
      });
      await page.waitForTimeout(900); must(await has("shipping-list"), "the shipping list stays after quick presses"); must((await one("mode-shipping").getAttribute("aria-selected")) === "true", "«شحن» stays chosen");
      await down(700); await shot("1-03-yours-further");
      await tap("shipping-tab-away"); await shot("1-04-at-the-companies"); await tap("shipping-tab-done"); await shot("1-05-ended");
      await tap("shipping-search-open"); await one("shipping-search").fill("ZJ-774"); await page.waitForTimeout(500); must((await row(4).count()) === 1 && !(await row(5).count()), "found by its waybill, and only it"); await shot("1-06-found");
      await one("shipping-search").fill("لا أحد"); await page.waitForTimeout(500); must(await has("shipping-no-results"), "says that nothing was found"); await shot("1-07-nothing");
    }
    if (batch === 2) {
      await open(1); await shot("2-01-parcel-to-agree"); await tap("shipping-second", 700); await page.getByTestId("shipping-confirm").waitFor();
      await tap("shipping-submit"); must(!calls("shipping_contact").length, "nothing is saved before he checked"); await shot("2-02-what-is-left");
      await tap("shipping-check-info"); await tap("shipping-check-amount"); await shot("2-03-both-checked");
      await tap("shipping-submit", 1400); must(calls("shipping_contact").length === 1 && calls("shipping_contact")[0].body.p_outcome === "confirmed", "one confirmation"); must(!(await has("shipping-confirm")), "the window closed"); await shot("2-04-agreed"); await leave();
      await open(2); await tap("shipping-events-open", 700); await shot("2-05-what-happened"); await tap("shipping-op-cancel_by_customer", 700); await tap("shipping-submit"); must(calls("shipping_contact").length === 1, "a cancel needs its reason"); await shot("2-06-cancel-asks-why");
    }
    if (batch === 3) {
      await open(3); await tap("shipping-main", 900); await page.getByTestId("shipping-handover").waitFor(); await tap("shipping-submit"); must(!calls("shipping_handoff").length, "no hand-over without the notice"); await shot("3-01-what-is-left");
      await tap("shipping-receipt-open", 900); await shot("3-02-camera");
      const [chooser] = await Promise.all([page.waitForEvent("filechooser", { timeout: 5000 }), page.getByRole("button", { name: /اختر الصورة/ }).first().click()]); await chooser.setFiles({ name: "notice.jpg", mimeType: "image/jpeg", buffer: await paper() });
      await page.getByTestId("shipping-receipt-send").waitFor(); await shot("3-03-the-picture"); await tap("shipping-receipt-send", 1600); await shot("3-04-uploaded");
      await type("shipping-waybill", "zj-٥٥٣٠٠١٢"); await shot("3-05-ready"); slow = 1800; await tap("shipping-submit", 700); await shot("3-06-saving"); await page.getByTestId("shipping-success").waitFor({ timeout: 8000 }); slow = 0; await shot("3-07-handed");
      must(calls("shipping_handoff").length === 1 && calls("shipping_handoff")[0].body.p_waybill === "ZJ-5530012", "the waybill as the company writes it: " + calls("shipping_handoff")[0]?.body.p_waybill);
      if (await has("shipping-offer-whatsapp")) { await tap("shipping-offer-whatsapp", 900); await shot("3-08-the-customer-is-told"); }
    }
    if (batch === 4) {
      for (const [n, name] of [[7, "handed"], [4, "on-the-way"], [5, "arrived"], [6, "not-received"], [10, "name-to-change"], [8, "delivered"], [9, "returned"]]) { await open(n); await shot("4-" + name); await leave(); }
      await open(6); await tap("shipping-events-open", 700); await shot("4-what-happened"); await tap("shipping-op-start_return", 700); await shot("4-coming-back"); await tap("shipping-submit", 1500); must(calls("shipping_start_return").length === 1, "its return began"); await leave();
      await open(5); await tap("shipping-events-open", 700); await tap("shipping-op-deliver", 700); await hold("shipping-submit", 700); must(!calls("shipping_deliver").length, "a short press records nothing"); await shot("4-hold-to-record");
      await hold("shipping-submit"); await page.getByTestId("shipping-success").waitFor({ timeout: 8000 }); must(calls("shipping_deliver").length === 1, "recorded once"); await shot("4-received");
    }
    if (batch === 5) {
      await tap("shipping-lens-open", 700); await tap("open-shipping-stock", 900); await page.getByTestId("stock-totals").waitFor(); await shot("5-01-pieces"); await page.getByTestId("stock-product-p1").getByRole("button").first().click(); await shot("5-02-its-parcels");
      await press(/^رجوع/, 900); must(!(await has("shipping-stock")), "back to the list");
      if (await has("remind-customers")) { await tap("remind-customers", 800); await shot("5-03-remind-in-turn"); await press(/^إغلاق/); }
      await open(6); await tap("shipping-match-open", 1200); await page.getByTestId("reassign-confirm").waitFor(); await shot("5-04-to-another-customer"); await down(1600); await tap("reassign-ack"); await hold("reassign-do", 700); must(!calls("shipping_reassign").length, "a short press gives nothing"); await shot("5-05-ready");
      await hold("reassign-do"); await page.getByTestId("reassign-success").waitFor({ timeout: 8000 }); must(calls("shipping_reassign").length === 1 && calls("shipping_reassign")[0].body.p_target === uid(3), "given once, to the order he saw"); await shot("5-06-given");
    }
    if (batch === 6) {
      await openPrefs(page, "shipping"); await page.getByTestId("shipping-settings").waitFor(); await shot("6-01-settings");
      await tap("shipping-area-a1", 700); await type("pickup-days-a1", "15"); await tap("shipping-days-save"); must(!calls("captain_shipping_settings").some((c) => c.body.p_save), "the reminder must come before the return"); await shot("6-02-days-not-right");
      await type("pickup-days-a1", "6"); await shot("6-03-days"); await tap("shipping-days-save", 1300); must(calls("captain_shipping_settings").filter((c) => c.body.p_save).length === 1 && !(await has("shipping-days")), "saved once, window closed");
      await one("pickup-template").scrollIntoViewIfNeeded(); await tap("pickup-template", 800); await shot("6-04-message"); await one("template-text").fill("مرحباً {الاسم}، طردك وصل {الفرع}"); await tap("template-save"); must(await has("shipping-message"), "an unknown word is not saved"); await shot("6-05-message-not-right");
    }
    if (batch === 7) {
      const saved = () => calls("captain_save_shipping_fees");
      await openPrefs(page, "shipping"); await page.getByTestId("shipping-fees").waitFor(); await one("fees-co1").scrollIntoViewIfNeeded(); await shot("7-01-companies"); await tap("fees-co1", 1000); await shot("7-02-bands");
      await type("fees-co1-company-trial", "165000"); await shot("7-03-try-an-amount"); await tap("fees-co1-company-add", 600); await tap("fees-co1-company-save", 700); must(!saved().length, "a band without its fee is not saved"); await shot("7-04-new-band-asks");
      await type("fees-co1-company-band-2-to", "200000"); await type("fees-co1-company-band-3-fee", "6500"); await shot("7-05-end-before-start"); await type("fees-co1-company-band-2-to", "400000"); await tap("fees-co1-company-save", 1300); must(saved().length === 1 && saved()[0].body.p_tiers.length === 4, "four bands saved once"); await shot("7-06-saved");
      await tap("fees-co1", 1000); await one("fees-exception-a2").scrollIntoViewIfNeeded(); await tap("fees-exception-a2", 1000); await shot("7-07-exception"); await press(/^رجوع/); await one("fees-pick-a3").scrollIntoViewIfNeeded(); await tap("fees-pick-a3", 1000); await shot("7-08-new-exception"); await press(/^رجوع/); await press(/^رجوع/);
      await one("fees-co2").scrollIntoViewIfNeeded(); await tap("fees-co2", 1000); await shot("7-09-no-fees-yet");
    }
    if (batch === 8) {
      await tap("shipping-lens-open", 700); await shot("8-01-filters"); await tap("shipping-filter-province-دمشق"); await shot("8-02-a-province"); await press("اعرض القائمة", 700); must((await row(12).count()) === 1 && !(await row(1).count()), "only the parcels of Damascus"); await shot("8-03-only-damascus");
      await tap("shipping-filter-clear"); must((await row(1).count()) === 1, "all of them again");
    }
    if (batch === 9) { // a later change of method: the fee it adds, the customer's consent, the parcel back among the calls
      await open(3); must(!(await has("confirm-payment-" + uid(3))), "the officer does not confirm a payment to the administration's code");
      await one("shipping-amounts").scrollIntoViewIfNeeded(); await shot("9-01-paid-in-advance"); await one("shipping-change-method").scrollIntoViewIfNeeded(); await tap("shipping-change-method", 800); await page.getByTestId("payment-methods").waitFor(); must(!(await has("method-shamcash_cod")), "no Sham Cash on delivery for shipping"); await shot("9-02-methods");
      await tap("method-cash", 900); await page.getByTestId("method-change-summary").waitFor(); const says = norm(await one("method-change-summary").innerText()); must(["165,000", "168,500"].every((t) => says.includes(t)), "what it was and what it becomes: " + says);
      must(norm(await one("method-reconfirm").innerText()).includes("يعود الطلب إلى «أكّد مع الزبون»"), "the customer must agree again"); await type("payment-method-note", "لم يتمكن الزبون من التحويل"); await shot("9-03-what-changes");
      await tap("payment-method-save", 2200); const change = methodCalls.find((c) => c.name === "change"); must(change?.body.p_method === "cash" && change.body.p_note === "لم يتمكن الزبون من التحويل", "change call " + JSON.stringify(change)); await shot("9-04-saved");
    }
    console.log("page errors:", JSON.stringify(errors));
  } catch (e) { console.error("FAILED", e.message.split("\n").slice(0, 12).join("\n")); await page.screenshot({ path: path.join(out, "zz-failure-b" + batch + ".png") }).catch(() => {}); process.exitCode = 1; }
  finally { await browser.close(); server.close(); }
})();
