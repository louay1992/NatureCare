/* Preview screenshots of the shipping officer journey (v2) on the web export, local fixtures only (never a real account).
 * Usage: npm run export:web && BATCH=1 node tests/shipping-shots-v2.cjs <out-dir>   (batches 1..9). Not part of CI. */
const { chromium } = require("playwright");
const fs = require("node:fs/promises");
const path = require("node:path");
const http = require("node:http");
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
  const receipts = {}; let slow = 0;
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
    else if (p.includes("/rpc/captain_operations")) return route.fulfill({ status: 404, headers: cors, contentType: "application/json", body: JSON.stringify({ code: "PGRST202", message: "Could not find the function" }) });
    return route.fulfill({ status: 200, contentType: "application/json", headers: cors, body: JSON.stringify(result) });
  });
  const page = await context.newPage(), errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const shot = async (name, full = false) => { await page.waitForTimeout(600); await page.screenshot({ path: path.join(out, name + ".png"), fullPage: full }); console.log("shot", name); };
  const tap = async (loc) => { await loc.first().scrollIntoViewIfNeeded().catch(() => {}); await loc.first().click(); await page.waitForTimeout(450); };
  // The screen's «N تغييرات» bar: «مراجعة» lists the changes, «اعتماد التفضيلات» applies them all (cards included).
  const applyAll = async () => {
    await tap(page.getByTestId("changes-bar").getByRole("button", { name: "مراجعة التغييرات", exact: true }));
    await tap(page.getByTestId("prefs-review-apply"));
    await page.getByTestId("prefs-review").waitFor({ state: "detached" });
  };
  const card = (n) => page.getByTestId("order-" + uid(n));
  const reveal = async (n) => { for (let i = 0; i < 14 && !(await card(n).count()); i++) { await page.mouse.move(195, 520); await page.mouse.wheel(0, 420); await page.waitForTimeout(220); } await card(n).scrollIntoViewIfNeeded(); };
  const openSheet = async (n, label) => { await reveal(n); await tap(card(n).getByRole("button", { name: label, exact: true })); await page.getByText(/شحن الطلب #/).first().waitFor({ timeout: 6000 }); await page.waitForTimeout(400); };
  const closeSheet = async () => { await page.getByRole("button", { name: /^إغلاق$|^تم$/ }).last().click().catch(() => page.keyboard.press("Escape")); await page.waitForTimeout(500); };
  try {
    await page.goto(origin);
    await page.getByTestId("login-phone").waitFor({ timeout: 20000 });
    await page.getByTestId("login-phone").fill("0991234567"); await page.getByTestId("login-password").fill("fixture-password"); await page.getByTestId("login-submit").click();
    await page.getByTestId("dashboard-screen").waitFor({ timeout: 20000 });
    await page.getByText("الطلبات", { exact: true }).last().click();
    await page.getByTestId("orders-switcher").waitFor({ timeout: 15000 });
    if (process.env.THEME) { // THEME=night|coast: pick the theme through the app's own preferences, then come back
      await page.getByRole("button", { name: "تخصيص عرض الطلبات" }).first().click();
      await tap(page.getByTestId("theme-" + process.env.THEME)); await applyAll(); await page.waitForTimeout(1200);
      await page.getByRole("button", { name: /^رجوع إلى / }).first().click(); await page.waitForTimeout(600);
      await page.getByText("الطلبات", { exact: true }).last().click(); await page.getByTestId("orders-switcher").waitFor({ timeout: 15000 });
    }
    if (batch === 1) {
      await shot("1-01-delivery-with-switcher");
      await tap(page.getByTestId("switch-shipping"));
      await page.getByTestId("shipping-list").waitFor();
      await shot("1-02-shipping-top");
      await page.evaluate(async () => {
        const delivery = document.querySelector('[data-testid="switch-delivery"]');
        const shipping = document.querySelector('[data-testid="switch-shipping"]');
        delivery.click();
        shipping.click();
        delivery.click();
        shipping.click();
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      });
      await page.getByTestId("shipping-list").waitFor({ timeout: 5000 });
      for (let i = 3; i <= 7; i++) { await page.mouse.move(195, 520); await page.mouse.wheel(0, 700); await shot("1-0" + i + "-shipping-scroll"); }
      await page.setViewportSize({ width: Number(process.env.W || 390), height: Number(process.env.H || 844) });
    }
    if (batch >= 2) { await tap(page.getByTestId("switch-shipping")); await page.getByTestId("shipping-list").waitFor(); }
    if (batch === 2) {
      await openSheet(1, "تواصل وأكّد مع الزبون"); await shot("2-01-sheet-confirm-choose");
      await tap(page.getByRole("button", { name: /أكّد الزبون/ })); await shot("2-02-confirm-form");
      await page.getByRole("checkbox").first().click().catch(() => {}); await shot("2-03-confirm-one-checked");
      await page.getByRole("checkbox").nth(1).click().catch(() => {}); await shot("2-04-confirm-both-checked");
      await closeSheet();
      await openSheet(2, "تواصل وأكّد مع الزبون"); await tap(page.getByRole("button", { name: /ملاحظة أخرى/ })); await shot("2-05-contact-note");
      await closeSheet();
      await openSheet(1, "تواصل وأكّد مع الزبون"); await tap(page.getByRole("button", { name: /ألغى الزبون/ })); await shot("2-06-customer-cancel");
      await closeSheet();
    }
    if (batch === 3) {
      await openSheet(3, "سلّم الشحنة للشركة"); await shot("3-01-ready-choose");
      await tap(page.getByRole("button", { name: /تم التسليم للشركة/ })); await shot("3-02-handoff-form");
      await page.getByTestId("shipping-waybill").fill("zj-٥٥٣٠٠١٢"); await shot("3-03-waybill-typed");
      // Generate a harmless receipt fixture on every machine. No personal files or real customer data.
      const jpg = Buffer.from(await page.evaluate(() => {
        const canvas = document.createElement("canvas");
        canvas.width = 900;
        canvas.height = 600;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#fffcf4";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.fillStyle = "#10462e";
        ctx.textAlign = "center";
        ctx.font = "bold 46px sans-serif";
        ctx.fillText("إشعار شحن تجريبي", 450, 230);
        ctx.fillText("ZJ-5530012", 450, 330);
        return canvas.toDataURL("image/jpeg", 0.9).split(",")[1];
      }), "base64");
      await tap(page.getByTestId("shipping-receipt-open")); await shot("3-04-camera");
      await page.getByRole("button", { name: "تأكيد التسليم للشركة" }).last().click(); await shot("3-04b-photo-required");
      const [chooser] = await Promise.all([page.waitForEvent("filechooser", { timeout: 5000 }).catch(() => null), page.getByRole("button", { name: /اختر الصورة/ }).first().click()]);
      if (chooser) await chooser.setFiles({ name: "notice.jpg", mimeType: "image/jpeg", buffer: jpg }); else console.log("no file chooser");
      await page.waitForTimeout(900); await shot("3-05-photo-preview");
      slow = 0; await tap(page.getByTestId("shipping-receipt-send")).catch(() => {}); await page.waitForTimeout(1500); await shot("3-06-photo-uploaded");
      const names = await page.getByRole("button").allInnerTexts(); console.log("buttons:", names.filter(Boolean).slice(-6).join(" | "));
      slow = 1800; await page.getByRole("button", { name: "تأكيد التسليم للشركة" }).last().click().catch(() => {}); await page.waitForTimeout(900); await shot("3-07-saving");
      await page.waitForTimeout(2200); await shot("3-08-share-offer"); slow = 0;
      await closeSheet();
    }
    if (batch === 4) {
      for (const [n, name] of [[7, "handed"], [4, "in-transit"], [5, "arrived-pickup-due"], [6, "failed-return-due"], [10, "update-pending"]]) {
        await reveal(n); const btn = card(n).getByRole("button", { name: /^(سجّل خروجها للطريق|سجّل وصول الشحنة|سجّل استلام الزبون|تابع المحاولة الفاشلة|استلم الشحنة الراجعة)$/ });
        if (await btn.count()) { await tap(btn); await page.getByText(/شحن الطلب #/).first().waitFor({ timeout: 6000 }).catch(() => {}); await shot("4-" + name); await closeSheet(); }
        else { await card(n).scrollIntoViewIfNeeded(); await shot("4-" + name + "-card"); }
      }
      await openSheet(6, "تابع المحاولة الفاشلة"); await page.getByRole("button", { name: /عمليات أخرى/ }).first().click().catch(() => {}); await page.waitForTimeout(500); await shot("4-other-ops");
      await tap(page.getByRole("button", { name: /رجعت|تم إرجاعه/ })).catch(() => {}); await shot("4-return-form"); await closeSheet();
      await tap(page.getByTestId("section-delivered")); await tap(page.getByTestId("section-returned")); await reveal(8); await shot("4-delivered-and-returned-cards");
    }
    if (batch === 5) {
      await tap(page.getByTestId("open-shipping-stock")); await page.getByTestId("shipping-stock").waitFor(); await shot("5-01-stock");
      await tap(page.getByTestId("stock-product-p1").getByRole("button").first()).catch(() => {}); await shot("5-02-stock-drill");
      await page.getByRole("button", { name: "رجوع إلى طلبات الشحن" }).first().click(); await page.waitForTimeout(700); await page.getByTestId("shipping-list").waitFor();
      if (await page.getByTestId("remind-customers").count()) { await tap(page.getByTestId("remind-customers")); await shot("5-03-remind-flow"); await closeSheet(); }
      await reveal(3); await card(3).getByRole("button", { name: /شحنة مطابقة متاحة/ }).first().click().catch(async () => { await openSheet(3, "سلّم الشحنة للشركة"); await tap(page.getByRole("button", { name: /استبدال|شحنة عند الشركة/ })); });
      await page.waitForTimeout(800); await shot("5-04-reassign-candidates");
      await tap(page.getByTestId("reassign-row-" + uid(6))).catch(() => {}); await shot("5-05-reassign-confirm");
      await closeSheet();
    }
    if (batch === 6) {
      await page.getByText("حسابي", { exact: true }).last().click(); await page.waitForTimeout(800);
      await page.getByText("تفضيلات الكابتن").first().click(); await page.waitForTimeout(800); await page.getByTestId("pref-sections").getByText("الشحن", { exact: true }).first().click(); await page.waitForTimeout(600);
      const st = page.getByTestId("shipping-settings");
      for (let i = 0; i < 25 && !(await st.isVisible().catch(() => false)); i++) { await page.mouse.move(195, 520); await page.mouse.wheel(0, 600); await page.waitForTimeout(200); }
      await st.scrollIntoViewIfNeeded(); await shot("6-01-settings-days");
      await page.getByTestId("pickup-days-a1").fill("15").catch(() => {}); await shot("6-02-settings-invalid");
      await page.getByTestId("pickup-days-a1").fill("6").catch(() => {}); await page.waitForTimeout(400); await shot("6-02b-settings-bar");
      for (let i = 0; i < 3; i++) { await page.mouse.wheel(0, 500); await page.waitForTimeout(250); }
      await shot("6-03-reminder-template");
    }
    if (batch === 7) { // collection fees per company, in the shipping settings
      await page.getByText("حسابي", { exact: true }).last().click(); await page.waitForTimeout(800);
      await page.getByText("تفضيلات الكابتن").first().click(); await page.waitForTimeout(800); await page.getByTestId("pref-sections").getByText("الشحن", { exact: true }).first().click(); await page.waitForTimeout(600);
      const card7 = page.getByTestId("shipping-fees");
      for (let i = 0; i < 30 && !(await card7.isVisible().catch(() => false)); i++) { await page.mouse.move(195, 520); await page.mouse.wheel(0, 600); await page.waitForTimeout(200); }
      await card7.scrollIntoViewIfNeeded(); await page.waitForTimeout(500); await shot("7-01-fees-companies");
      await tap(page.getByTestId("fees-co1").getByRole("button").first()); await page.waitForTimeout(500);
      await page.getByTestId("fees-co1-company").scrollIntoViewIfNeeded(); await shot("7-02-fees-bands");
      await page.getByTestId("fees-co1-company-trial").fill("165000"); await page.waitForTimeout(700); await page.getByTestId("fees-co1-company-trial").scrollIntoViewIfNeeded(); await shot("7-03-fees-try-amount");
      await tap(page.getByTestId("fees-co1-company-add")); await page.waitForTimeout(500); await page.getByTestId("fees-co1-company-band-3").scrollIntoViewIfNeeded(); await shot("7-04-fees-add-band-needs-end");
      await page.getByTestId("fees-co1-company-band-2-to").fill("200000"); await page.getByTestId("fees-co1-company-band-3-fee").fill("6500"); await page.keyboard.press("Tab");
      await page.waitForTimeout(400); await page.getByTestId("fees-co1-company-band-2").scrollIntoViewIfNeeded(); await shot("7-05-fees-end-before-start");
      await page.getByTestId("fees-co1-company-band-2-to").fill("400000"); await page.keyboard.press("Tab"); await page.waitForTimeout(300);
      await shot("7-05b-fees-bar-counts"); // the screen's bar appears with the change count
      await applyAll(); await page.waitForTimeout(700); await page.getByTestId("fees-saved-company").scrollIntoViewIfNeeded().catch(() => {}); await page.mouse.wheel(0, 200); await page.waitForTimeout(300); await shot("7-06-fees-saved");
      await tap(page.getByTestId("fees-exception-a2").getByRole("button").first()); await page.waitForTimeout(600); await page.getByTestId("fees-exception-a2").scrollIntoViewIfNeeded(); await shot("7-07-fees-exception-open");
      await tap(page.getByTestId("fees-co1-add-exception")); await page.waitForTimeout(500); await page.getByTestId("fees-co1-add-exception").or(page.getByTestId("fees-pick-a1")).first().scrollIntoViewIfNeeded(); await shot("7-08-fees-pick-area");
      await tap(page.getByTestId("fees-pick-a3")); await page.waitForTimeout(600); await page.getByTestId("fees-co1-new-exception").scrollIntoViewIfNeeded(); await shot("7-09-fees-new-exception");
      await tap(page.getByTestId("fees-co2").getByRole("button").first()); await page.waitForTimeout(600); await page.getByTestId("fees-co2").scrollIntoViewIfNeeded(); await shot("7-10-fees-empty-company");
    }
    if (batch === 8) { // each state sorted by province and area, with its own filters
      await reveal(1); await page.getByTestId("filter-confirm-chip").first().scrollIntoViewIfNeeded().catch(() => {}); await page.mouse.wheel(0, -120); await page.waitForTimeout(400); await shot("8-01-confirm-filters-areas");
      await tap(page.getByTestId("filter-confirm-chip-no_answer")); await page.waitForTimeout(500); await shot("8-02-confirm-no-answer");
      await tap(page.getByTestId("filter-confirm-chip-all"));
      await tap(page.getByTestId("filter-confirm-area-a2")); await page.waitForTimeout(500); await shot("8-03-confirm-area");
      await page.getByTestId("filter-at_company-chip").first().scrollIntoViewIfNeeded().catch(() => {}); await page.mouse.wheel(0, -120); await page.waitForTimeout(400); await shot("8-04-at-company-filters");
    }
    if (batch === 9) { // a later change of method: the fee it adds, the officer's confirmation, the message
      const norm = (t) => t.replace(/\u00A0/g, " ").replace(/\s+/g, " ");
      await reveal(3);
      if (await page.getByTestId("confirm-payment-" + uid(3)).count()) throw new Error("the officer must not confirm a payment to the administration's code");
      await openSheet(3, "سلّم الشحنة للشركة");
      if (!norm(await page.getByTestId("shipping-amounts").innerText()).includes("رسوم التحصيل 0 ل.س لا رسوم تحصيل مع الدفع المسبق بشام كاش")) throw new Error("prepaid shows a fee of 0 with its reason");
      await shot("9-01-sheet-prepaid-fee-0");
      await tap(page.getByTestId("shipping-change-method")); await page.getByTestId("payment-methods").waitFor();
      if (await page.getByTestId("method-shamcash_cod").count()) throw new Error("no Sham Cash on delivery for shipping");
      await page.getByTestId("method-cash-glow").waitFor(); await page.getByTestId("method-shamcash_prepaid-glow").waitFor();
      if (norm(await page.getByTestId("method-cash-glow").innerText()) !== "تُضاف رسوم تحصيل للطلب") throw new Error("the cash card says a collection fee is added");
      if (norm(await page.getByTestId("method-shamcash_prepaid-glow").innerText()) !== "لا تُحسب رسوم تحصيل للطلب") throw new Error("the prepaid card says no collection fee");
      await shot("9-02-method-sheet-glow");
      await tap(page.getByTestId("method-cash")); await page.getByTestId("method-change-summary").waitFor();
      const summary = norm(await page.getByTestId("method-change-summary").innerText());
      for (const t of ["تُضاف رسوم تحصيل بقيمة 3,500 ل.س", "165,000 ل.س", "168,500 ل.س", "يعود الطلب لخطوة تأكيد الزبون"]) if (!summary.includes(t)) throw new Error("summary: " + t + " in " + summary);
      await page.getByTestId("payment-method-note").fill("لم يتمكن الزبون من التحويل");
      await shot("9-03-change-summary");
      await tap(page.getByTestId("payment-method-review")); await page.getByTestId("method-confirm").waitFor();
      if (!norm(await page.getByTestId("payment-method-save").innerText()).includes("تأكيد التغيير وإضافة 3,500 ل.س")) throw new Error("confirm label");
      await shot("9-04-confirm");
      await tap(page.getByTestId("payment-method-save"));
      await page.getByText(/أُضيفت رسوم تحصيل 3,500/).first().waitFor({ timeout: 6000 });
      const change = methodCalls.find((c) => c.name === "change");
      if (!change || change.body.p_method !== "cash" || change.body.p_note !== "لم يتمكن الزبون من التحويل") throw new Error("change call " + JSON.stringify(change));
      await shot("9-05-saved-toast");
      await reveal(3); await card(3).scrollIntoViewIfNeeded(); await shot("9-06-card-back-to-confirmation");
    }
    console.log("page errors:", JSON.stringify(errors));
  } catch (e) { console.error("FAILED", e.message.split("\n")[0]); await page.screenshot({ path: path.join(out, "zz-failure-b" + batch + ".png") }).catch(() => {}); process.exitCode = 1; }
  finally { await browser.close(); server.close(); }
})();
