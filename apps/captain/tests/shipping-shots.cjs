/* Preview screenshots of the captain's shipping UI on the web export, against local fixtures only (never a real
 * account): the order list with a card per stage, and every step of the shipping sheet with its states. Not part of CI.
 * Usage: npm run export:web && node tests/shipping-shots.cjs <out-dir> */
const { chromium } = require("playwright");
const fs = require("node:fs/promises");
const path = require("node:path");
const http = require("node:http");
(async () => {
  const dist = path.resolve(__dirname, "../dist/web"), out = path.resolve(process.argv[2] || path.join(__dirname, "../test-results/shipping"));
  await fs.mkdir(out, { recursive: true });
  const server = http.createServer(async (req, res) => {
    try {
      const file = path.join(dist, new URL(req.url, "http://localhost").pathname);
      const f = path.extname(file) ? file : path.join(dist, "index.html");
      res.setHeader("content-type", f.endsWith(".js") ? "application/javascript" : f.endsWith(".png") ? "image/png" : f.endsWith(".json") ? "application/json" : f.endsWith(".ttf") ? "font/ttf" : "text/html");
      res.end(await fs.readFile(f));
    } catch { res.writeHead(404); res.end(); }
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const origin = "http://127.0.0.1:" + server.address().port;
  const browser = await chromium.launch({ headless: true, executablePath: process.env.BROWSER_BINARY || undefined });
  const now = () => new Date().toISOString();
  const uid = (n) => "00000000-0000-0000-0000-0000000001" + String(n).padStart(2, "0");
  const item = { id: "i1", product_id: "p1", qty: 2, unit_price: 30000, list_price: 25000, products: { name: "مجموعة العناية اليومية" } };
  const base = { captain_id: "captain1", customer_phone: "0944123456", governorate: "حلب", total: 165000, items_total: 150000, delivery_fee: 15000,
    created_at: now(), status_at: now(), order_source: "marketer_app", fulfillment_warehouse_id: "w1", order_items: [item],
    fulfillment_type: "shipping", shipping_company_id: "co1", cod_state: "not_due" };
  const mk = (n, name, status, stage, extra = {}) => ({ ...base, id: uid(n), order_no: 2000 + n, customer_name: name, status, shipping_stage: stage,
    customer_address: "حلب، الشهباء، شارع الجامعة، بناء رقم ٤٢، الطابق الثالث", waybill_no: stage === "awaiting_handoff" ? null : "ZJ-88" + n + "1204", ...extra });
  let orders = [
    mk(1, "ريم العلي", "assigned", "awaiting_handoff"),
    mk(2, "سامر حداد", "in_delivery", "handed_to_carrier"),
    mk(3, "نور الدين بن عبد الرحمن الأيوبي", "in_delivery", "in_transit"),
    mk(4, "هالة يوسف", "in_delivery", "delivery_failed"),
    mk(5, "ليلى حسن", "delivered", "delivered_by_carrier", { cod_state: "due_from_carrier", cod_amount: 165000, delivered_at: now() }),
    mk(6, "ماهر ناصر", "in_delivery", "return_started"),
    mk(7, "دينا قاسم", "cancelled", "return_received", { return_loss_bearer: "captain", return_loss_amount: 12000 }),
    { ...base, id: uid(8), order_no: 2008, customer_name: "أحمد محمد (توصيل عادي)", status: "assigned", fulfillment_type: "delivery", shipping_company_id: null, shipping_stage: null, governorate: "دمشق", customer_address: "دمشق، المزة" },
  ];
  const company = { id: "co1", name: "زاجل للشحن", tracking_url: "https://zajil.example/t/{waybill}", return_loss_bearer: "naturecare" };
  let slow = 0, failNext = null, owner = "u1";
  const calls = [];
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: "Asia/Damascus", deviceScaleFactor: 2, serviceWorkers: "block" });
  await context.routeWebSocket("**/*", (ws) => ws.close());
  await context.route("**/*", async (route) => {
    const req = route.request(), u = new URL(req.url());
    if (u.origin === origin) return route.continue();
    if (!u.hostname.endsWith(".supabase.co")) return route.abort();
    const p = u.pathname, body = req.postDataJSON?.() || {};
    calls.push(p);
    const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
    let result = [];
    if (p.endsWith("/token")) result = { access_token: "eyJhbGciOiJIUzI1NiJ9." + Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600, sub: owner })).toString("base64url") + ".s", token_type: "bearer", expires_in: 3600,
      expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: "r", user: { id: owner, aud: "authenticated", role: "authenticated", email: owner + "@captain.local", app_metadata: {}, user_metadata: {}, created_at: now() } };
    else if (p.endsWith("/subscription_access")) result = { schema: 1, allowed: true, configured: true, checked_at: now(), expires_at: new Date(Date.now() + 864e5).toISOString(), reason: "active" };
    else if (p.endsWith("/captains")) result = { id: "captain1", auth_user_id: owner, name: "محمد التجريبي", active: true, warehouse_id: "w1" };
    else if (p.endsWith("/working_orders")) result = orders;
    else if (p.endsWith("/settings")) result = Object.entries({ currency: "ل.س", business_name: "NatureCare", phone_country: "963", captain_can_edit_price: "true" }).map(([key, value]) => ({ key, value }));
    else if (p.endsWith("/captain_balances")) result = { balance: 50000, delivered_count: 8, delivered_total: 100000, paid_total: 50000, fees_total: 40000 };
    else if (p.endsWith("/shipping_company_lookup")) { if (slow) await new Promise((r) => setTimeout(r, slow)); result = [company]; }
    else if (/\/rpc\/shipping_(handoff|progress|deliver|start_return|receive_return)$/.test(p)) {
      if (slow) await new Promise((r) => setTimeout(r, slow));
      if (failNext) { const message = failNext; failNext = null; return route.fulfill({ status: 400, contentType: "application/json", headers: cors, body: JSON.stringify({ code: "P0001", message }) }); }
      const op = p.split("/").pop();
      orders = orders.map((o) => o.id !== body.p_order ? o : op === "shipping_handoff" ? { ...o, status: "in_delivery", shipping_stage: "handed_to_carrier", waybill_no: body.p_waybill }
        : op === "shipping_progress" ? { ...o, shipping_stage: body.p_stage } : op === "shipping_deliver" ? { ...o, status: "delivered", shipping_stage: "delivered_by_carrier", cod_state: "due_from_carrier", cod_amount: 165000, delivered_at: now() }
        : op === "shipping_start_return" ? { ...o, shipping_stage: "return_started" } : { ...o, status: "cancelled", shipping_stage: "return_received", return_loss_bearer: body.p_bearer, return_loss_amount: body.p_loss });
      result = {};
    } else if (p.endsWith("/notifications") || p.endsWith("/price_requests") || p.endsWith("/captain_payments")) result = [];
    else if (p.endsWith("/captain_workbench")) result = { incoming: [], outgoing: [], edits: [] };
    else if (p.endsWith("/captain_stock")) result = { schema: 1, rows: [] };
    else if (p.endsWith("/captain_withdrawals")) result = { custody: 0, fees_total: 0, open: [], done: [] };
    else if (p.endsWith("/subscription_access")) result = {};
    return route.fulfill({ status: p.includes("/rpc/captain_operations") ? 404 : 200, contentType: "application/json", headers: cors,
      body: JSON.stringify(p.includes("/rpc/captain_operations") ? { code: "PGRST202", message: "Could not find the function" } : result) });
  });
  const page = await context.newPage(), errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const shot = async (name, full = false) => { await page.waitForTimeout(450); await page.screenshot({ path: path.join(out, name + ".png"), fullPage: full }); console.log("shot", name); };
  try {
    await page.goto(origin);
    await page.getByTestId("login-phone").waitFor({ timeout: 20000 });
    await page.getByTestId("login-phone").fill("0991234567");
    await page.getByTestId("login-password").fill("fixture-password");
    await page.getByTestId("login-submit").click();
    await page.getByTestId("dashboard-screen").waitFor({ timeout: 20000 });
    await page.getByText("الطلبات", { exact: true }).last().click();
    await page.getByTestId("order-" + uid(1)).waitFor({ timeout: 15000 });
    const reveal = async (n) => {
      const card = page.getByTestId("order-" + uid(n));
      for (let i = 0; i < 12 && !(await card.count()); i++) { await page.mouse.move(195, 500); await page.mouse.wheel(0, 420); await page.waitForTimeout(250); }
      await card.scrollIntoViewIfNeeded();
      return card;
    };
    const open = async (n, label) => { const card = await reveal(n); await card.getByRole("button", { name: label, exact: typeof label === "string" }).last().click(); await page.getByText(/شحن الطلب #/).first().waitFor({ timeout: 6000 }).catch(() => { console.log("SHEET DID NOT OPEN for order", n, JSON.stringify(errors)); return page.screenshot({ path: path.join(out, "zz-not-open-" + n + ".png") }); }); await page.waitForTimeout(500); };
    const close = async () => { await page.getByRole("button", { name: "إغلاق" }).first().click().catch(() => page.keyboard.press("Escape")); await page.waitForTimeout(500); };
    await shot("01-list-new");
    if (!process.env.SKIP_FLOW1) {
    // 1. Hand-off: choose -> waybill -> accepted -> failure -> saving -> success -> card
    await open(1, /تسليم الشحنة/);
    await shot("02-sheet-choose");
    await page.getByRole("button", { name: /سلّمت الشحنة للشركة/ }).first().click();
    await shot("03-sheet-waybill-empty");
    await page.getByRole("button", { name: /حفظ الخطوة/ }).click();
    await shot("04-sheet-waybill-required");
    await page.getByLabel("رقم البوليصة").fill("zj-5530012");
    await shot("05-sheet-waybill-accepted");
    failNext = "رقم البوليصة مستخدم لطلب آخر عند هذه الشركة";
    await page.getByRole("button", { name: /حفظ الخطوة/ }).click();
    await shot("06-sheet-failure");
    slow = 2200;
    await page.getByRole("button", { name: /حفظ الخطوة|أعد/ }).click();
    await page.waitForTimeout(900); await shot("07-sheet-saving");
    await page.waitForTimeout(2200); await shot("08-sheet-success");
    slow = 0;
    await page.waitForTimeout(1500);
    }
    // 2. In delivery: the list and each stage's choices
    await page.getByText("قيد التوصيل", { exact: true }).first().click();
    await page.waitForTimeout(700);
    await shot("09-list-in-delivery");
    await reveal(4); await shot("09-list-in-delivery-2");
    for (const [n, name, label] of [[3, "in-transit", "سجّل وصول الشحنة"], [4, "delivery-failed", "تابع المحاولة الفاشلة"], [6, "return-started", "استلم الشحنة الراجعة"]]) {
      await open(n, label);
      await shot("10-sheet-" + name);
      await close();
    }
    // 3. Failed attempt form, return form (company default), confirm step, small screen
    await open(3, "سجّل وصول الشحنة");
    await page.getByRole("button", { name: /عمليات أخرى/ }).first().click().catch(() => {});
    await shot("10-sheet-in-transit-more");
    await page.getByRole("button", { name: /محاولة تسليم فاشلة/ }).first().click();
    await shot("11-sheet-failed-attempt-form");
    await page.getByRole("button", { name: "رجوع" }).first().click();
    await page.waitForTimeout(500);
    await page.getByRole("button", { name: /عمليات أخرى/ }).first().click().catch(() => {});
    await page.getByRole("button", { name: /رجعت الشحنة/ }).first().click();
    await shot("12-sheet-return-form");
    await page.getByLabel("مبلغ الخسارة").fill("٢٥٠٠٠");
    await shot("13-sheet-return-filled");
    await page.getByRole("button", { name: "متابعة", exact: true }).last().click();
    await shot("14-sheet-confirm-final");
    await page.setViewportSize({ width: 360, height: 560 });
    await page.waitForTimeout(500); await shot("15-small-screen");
    await page.setViewportSize({ width: 390, height: 844 });
    console.log("page errors:", JSON.stringify(errors));
  } catch (e) { console.error("FAILED", e.message); await page.screenshot({ path: path.join(out, "zz-failure.png") }).catch(() => {}); process.exitCode = 1; }
  finally { await browser.close(); server.close(); }
})();
