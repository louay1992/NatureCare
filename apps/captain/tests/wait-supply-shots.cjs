/* Preview screenshots of «بانتظار التوفّر» on the captain's side, on the web export, local fixtures only: never a real
 * account. The answers have the shape of supabase/migrations/20261213100000_product_availability.sql
 * (`captain_wait_supply()` → groups of items with route direct_main / direct_peer / shipping and the waiting orders).
 * The walk: the round's row «قائمة الاستلام» → the orders' strips → one order's routes (call, «أسند الطلب إلى …» opening the
 * existing hand-over with that captain chosen) → the details → «قائمة الاستلام» from the stock tab → an invoice settles
 * one order: after the refresh its card reads «تم تأكيد توفّر المنتجات».
 * Usage: npm run export:web && node tests/wait-supply-shots.cjs [out-dir] [variant ...]
 * Variants (all when none is named): 320 390 820 night large reduced. Not part of CI. */
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const http = require("node:http");

const variants = {
  320: { width: 320, height: 640, theme: "cedar" },
  390: { width: 390, height: 844, theme: "cedar" },
  820: { width: 820, height: 1180, theme: "cedar" },
  night: { width: 390, height: 844, theme: "night" },
  large: { width: 390, height: 844, theme: "cedar", font: "large" },
  reduced: { width: 390, height: 844, theme: "cedar", reduced: true },
};

const now = () => new Date().toISOString(), ago = (h) => new Date(Date.now() - h * 36e5).toISOString();
const order = (id, no, name, items) => ({
  id, order_no: no, captain_id: "captain1", status: "assigned", order_source: "marketer_app", customer_name: name, customer_phone: "0944123456",
  customer_address: "دمشق، المزة، شارع الفيلات الغربية", governorate: "دمشق", total: 95000, items_total: 90000, delivery_fee: 5000,
  created_at: ago(5), status_at: ago(5), note: null,
  order_items: items.map(([pid, pname, qty], i) => ({ id: id + "-i" + i, product_id: pid, qty, unit_price: 30000, list_price: 25000, products: { name: pname } })),
});
const O1 = "00000000-0000-0000-0000-000000001301", O2 = "00000000-0000-0000-0000-000000001302", O3 = "00000000-0000-0000-0000-000000001303";
const orders = [
  order(O1, 1301, "ريم سعيد", [["p-shampoo", "شامبو الأعشاب الطبيعي", 1], ["p-argan", "زيت الأرغان المغربي النقي", 1]]),
  order(O2, 1302, "لينا خليل", [["p-cream", "كريم الترطيب العميق", 2]]),
  order(O3, 1303, "سارة عمر", [["p-shampoo", "شامبو الأعشاب الطبيعي", 2]]),
];
const ref = (id, no, qty, h) => ({ order_id: id, order_no: no, qty, since: ago(h), marketer: "رنا" });
function waitGroups(settled) {
  const shampoo = settled ? [ref(O1, 1301, 1, 5)] : [ref(O1, 1301, 1, 5), ref(O3, 1303, 2, 3)];
  return [
    { route: "direct", warehouse_name: "مستودع المزة", source_name: "المستودع الرئيسي", province_name: "دمشق", oldest: ago(5), items: [
      { product_id: "p-shampoo", name: "شامبو الأعشاب الطبيعي", barcode: "6291041500213", route: "direct_main", waiting: settled ? 1 : 3, covered: 0, qty: settled ? 1 : 3, orders: shampoo },
      { product_id: "p-argan", name: "زيت الأرغان المغربي النقي", barcode: "6291041500299", route: "direct_peer", waiting: 1, covered: 0, qty: 1,
        source_captain: { id: "c2", name: "سامر الحلبي", phone: "0944000002" }, orders: [ref(O1, 1301, 1, 5)] },
    ] },
    { route: "shipping", warehouse_name: "مستودع المزة", source_name: "المستودع الرئيسي", province_name: "دمشق", oldest: ago(2), items: [
      { product_id: "p-cream", name: "كريم الترطيب العميق", barcode: null, route: "shipping", waiting: 2, covered: 0, qty: 2, orders: [ref(O2, 1302, 2, 2)] },
    ] },
  ];
}
const holdLine = (pid, name, short) => ({ product_id: pid, name, needed: short, short, state: "out", eta: new Date(Date.now() + 40 * 36e5).toISOString(), eta_basis: "lead", incoming: 0, since: ago(5), transfer: null });
function holds(settled) {
  return [
    { order_id: O1, order_no: 1301, status: "assigned", customer_name: "ريم سعيد", since: ago(5), eta: new Date(Date.now() + 40 * 36e5).toISOString(),
      lines: [holdLine("p-shampoo", "شامبو الأعشاب الطبيعي", 1), holdLine("p-argan", "زيت الأرغان المغربي النقي", 1)] },
    { order_id: O2, order_no: 1302, status: "assigned", customer_name: "لينا خليل", since: ago(2), eta: new Date(Date.now() + 96 * 36e5).toISOString(), lines: [holdLine("p-cream", "كريم الترطيب العميق", 2)] },
    ...(settled ? [] : [{ order_id: O3, order_no: 1303, status: "assigned", customer_name: "سارة عمر", since: ago(3), eta: new Date(Date.now() + 40 * 36e5).toISOString(), lines: [holdLine("p-shampoo", "شامبو الأعشاب الطبيعي", 2)] }]),
  ];
}

(async () => {
  const dist = path.resolve(__dirname, "../dist/web");
  const out = path.resolve(process.argv[2] || path.join(__dirname, "../test-results/wait-supply"));
  const wanted = process.argv.slice(3).length ? process.argv.slice(3) : Object.keys(variants);
  const server = http.createServer(async (req, res) => {
    try {
      const file = path.join(dist, new URL(req.url, "http://localhost").pathname);
      const f = path.extname(file) ? file : path.join(dist, "index.html");
      res.setHeader("content-type", f.endsWith(".js") ? "application/javascript" : f.endsWith(".png") ? "image/png" : f.endsWith(".ttf") ? "font/ttf" : "text/html");
      res.end(await fs.readFile(f));
    } catch { res.writeHead(404); res.end(); }
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const origin = "http://127.0.0.1:" + server.address().port;
  const browser = await chromium.launch({ headless: true, args: JSON.parse(process.env.PLAYWRIGHT_CHROMIUM_ARGS_JSON || "[]"),
    ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH } : {}) });
  const failures = [];

  await fs.mkdir(out, { recursive: true });
  for (const name of wanted) {
    const v = variants[name];
    if (!v) { console.log("unknown variant", name); continue; }
    let settled = false;
    const calls = [];
    const context = await browser.newContext({ viewport: { width: v.width, height: v.height }, timezoneId: "Asia/Damascus", deviceScaleFactor: 2, serviceWorkers: "block",
      reducedMotion: v.reduced ? "reduce" : "no-preference" });
    await context.routeWebSocket("**/*", (ws) => ws.close());
    await context.route("**/*", async (route) => {
      const req = route.request(), u = new URL(req.url());
      if (u.origin === origin) return route.continue();
      if (!u.hostname.endsWith(".supabase.co")) return route.abort();
      const p = u.pathname;
      const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
      if (req.method() === "OPTIONS") return route.fulfill({ status: 200, headers: cors });
      const json = (status, value) => route.fulfill({ status, contentType: "application/json", headers: cors, body: JSON.stringify(value) });
      const fn = p.split("/").pop();
      calls.push(fn);
      let result = [];
      if (p === "/functions/v1/app-diagnostics") return json(202, { accepted: true });
      if (p.endsWith("/token")) result = { access_token: "eyJhbGciOiJIUzI1NiJ9." + Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600, sub: "u1" })).toString("base64url") + ".s", token_type: "bearer",
        expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: "r", user: { id: "u1", aud: "authenticated", role: "authenticated", email: "u1@captain.local", app_metadata: {}, user_metadata: {}, created_at: now() } };
      else if (fn === "subscription_access") result = { schema: 1, allowed: true, configured: true, checked_at: now(), expires_at: new Date(Date.now() + 864e5).toISOString(), reason: "active" };
      else if (fn === "captains") result = { id: "captain1", auth_user_id: "u1", name: "محمد التجريبي", active: true, warehouse_id: "w1" };
      else if (fn === "working_orders") result = orders;
      else if (fn === "settings") result = Object.entries({ currency: "ل.س", business_name: "NatureCare", phone_country: "963", low_stock: "3" }).map(([key, value]) => ({ key, value }));
      else if (fn === "captain_balances") result = { balance: 0, delivered_count: 0, delivered_total: 0, paid_total: 0, fees_total: 0 };
      else if (fn === "stock") result = [{ product_id: "p-shampoo", qty: settled ? 2 : 0, products: { name: "شامبو الأعشاب الطبيعي" } }, { product_id: "p-argan", qty: 0, products: { name: "زيت الأرغان المغربي النقي" } }];
      else if (fn === "captain_workbench") result = { incoming: [], outgoing: [], edits: [] };
      else if (fn === "captain_withdrawals") result = { custody: 0, fees_total: 0, open: [], done: [] };
      else if (fn === "captain_operations") result = { now: now(), followups: [], revisions: [], decisions: [], settings: {}, areas: [{ id: "a1", name: "المزة", province: "دمشق" }], provinces: [] };
      else if (fn === "captain_stock_holds") result = holds(settled);
      else if (fn === "captain_wait_supply") result = waitGroups(settled);
      else if (fn === "captain_handoff_candidates") result = [
        { id: "c3", name: "نور الشامي", phone: "0944000003", warehouse: "مستودع كفرسوسة", covers_area: true, same_warehouse: false, open_orders: 4 },
        { id: "c2", name: "سامر الحلبي", phone: "0944000002", warehouse: "مستودع المالكي", covers_area: true, same_warehouse: false, open_orders: 2 },
      ];
      else if (fn === "order_history" || fn === "order_marks") result = [];
      else if (p.includes("/rpc/") && fn !== "mark_notifications_read") return json(404, { code: "PGRST202", message: "Could not find the function" });
      return json(200, result);
    });

    const dir = path.join(out, name);
    await fs.mkdir(dir, { recursive: true });
    const page = await context.newPage(), errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const shot = async (label, wait = 650) => { await page.waitForTimeout(wait); await page.screenshot({ path: path.join(dir, `wait-${name}-${label}.png`) }); console.log("shot", name, label); };
    const fits = async (label) => {
      const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (wide > 1) failures.push(`${name} ${label}: the page is ${wide}px wider than the screen`);
    };
    const closeSheet = async () => { await page.getByTestId("sheet-panel").getByRole("button", { name: "إغلاق", exact: true }).first().click(); await page.getByTestId("sheet-panel").waitFor({ state: "detached" }).catch(() => {}); await page.waitForTimeout(300); };
    try {
      await page.goto(origin);
      await page.getByTestId("login-phone").waitFor({ timeout: 20000 });
      await page.getByTestId("login-phone").fill("0991234567"); await page.getByTestId("login-password").fill("fixture-password"); await page.getByTestId("login-submit").click();
      await page.getByTestId("dashboard-screen").waitFor({ timeout: 20000 });
      if (v.theme !== "cedar" || v.font) {
        await page.getByTestId("tab-account").click();
        await page.getByTestId("account-preferences").click();
        await page.getByTestId("pref-sections").waitFor();
        if (v.theme !== "cedar") await page.getByTestId("theme-" + v.theme).click();
        if (v.font) await page.getByRole("radio", { name: "حجم النص كبير", exact: true }).click();
        await page.getByTestId("changes-bar").getByRole("button", { name: "مراجعة التغييرات", exact: true }).click();
        await page.getByTestId("prefs-review-apply").click();
        await page.getByTestId("prefs-review").waitFor({ state: "detached" });
        await page.getByRole("button", { name: /^رجوع إلى / }).first().click();
        await page.getByTestId("pref-sections").waitFor({ state: "detached" });
        await page.getByTestId("tab-home").click();
      }

      // 1. Home: «قائمة الاستلام» with the waiting orders and what to fetch.
      const entry = page.getByTestId("home-wait-follow");
      await entry.waitFor({ timeout: 20000 });
      assert.match((await entry.textContent()) || "", /3 طلبات بانتظار التوفّر، منتجان للاستلام/);
      await shot("01-home-entry"); await fits("home");

      // 2. The orders: each waiting card names its products' routes instead of the plain hold strip.
      await page.getByTestId("tab-orders").click();
      await page.getByRole("button", { name: "حالة جديد", exact: true }).click();
      const strip1 = page.getByTestId("wait-" + O1);
      await strip1.waitFor({ timeout: 20000 });
      assert.equal(await page.getByTestId("hold-" + O1).count(), 0, "the wait strip replaces the hold strip");
      await page.getByTestId("wait-" + O2).getByText("بمناقلة شحن: كريم الترطيب العميق ×2", { exact: true }).waitFor();
      await shot("02-orders-strips"); await fits("orders");

      // 3. One order's routes: collect from the main warehouse; take from captain سامر (call, hand the order to him).
      await strip1.click();
      const panel = page.getByTestId("sheet-panel");
      await panel.getByText("ما الذي ينقص؟", { exact: true }).waitFor();
      await panel.getByTestId("wait-panel").waitFor();
      await panel.getByLabel("استلم شامبو الأعشاب الطبيعي من المستودع الرئيسي، 1", { exact: true }).waitFor();
      await panel.getByLabel("خذ زيت الأرغان المغربي النقي من الكابتن سامر الحلبي، 1", { exact: true }).waitFor();
      await panel.getByTestId("wait-call-p-argan").waitFor();
      await shot("03-order-routes"); await fits("routes");
      const box = await panel.getByTestId("wait-assign-p-argan").boundingBox();
      assert.ok(box && box.height >= 47.5, "48dp action, got " + box?.height);
      await panel.getByTestId("wait-assign-p-argan").click();
      await page.getByText("إسناد الطلب لكابتن آخر", { exact: true }).waitFor();
      await page.getByText("سامر الحلبي", { exact: true }).first().waitFor();
      await shot("04-handoff-preselected"); await fits("handoff");
      await closeSheet();

      // 4. The details carry the same panel.
      await page.getByTestId("order-card-" + O1).or(page.getByText("ريم سعيد", { exact: true }).first()).first().click();
      await page.getByText("تفاصيل الطلب", { exact: true }).first().waitFor();
      await page.getByTestId("sheet-panel").getByTestId("wait-panel").scrollIntoViewIfNeeded();
      await shot("05-details-panel"); await fits("details");
      await closeSheet();

      // 5. «قائمة الاستلام» from the stock tab: main warehouse, captain سامر, and the shipped part, with the orders.
      await page.getByTestId("tab-stock").click();
      await page.getByTestId("stock-work").click();
      await page.getByTestId("stock-pickup").click();
      const list = page.getByTestId("pickup-list");
      await list.waitFor();
      await list.getByTestId("pickup-main").getByText("للطلب 1301", { exact: true }).waitFor();
      await list.getByTestId("pickup-main").getByText("للطلب 1303", { exact: true }).waitFor();
      await list.getByTestId("pickup-peer-c2").waitFor();
      await list.getByTestId("pickup-shipping").waitFor();
      await shot("06-pickup-list"); await fits("pickup");
      await page.getByTestId("pickup-share").scrollIntoViewIfNeeded();
      await shot("06b-pickup-share", 400);
      await closeSheet();

      // 6. An invoice brought the shampoo for #1303: after the refresh its card says the products are confirmed.
      settled = true;
      const before = calls.filter((c) => c === "captain_wait_supply").length;
      await page.getByTestId("tab-orders").click();
      await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
      for (let i = 0; i < 80 && calls.filter((c) => c === "captain_wait_supply").length === before; i++) await page.waitForTimeout(25);
      const ready = page.getByTestId("wait-ready-" + O3);
      await ready.waitFor({ timeout: 10000 });
      await ready.scrollIntoViewIfNeeded();
      if (!v.reduced) await shot("07-ready-moving", 120);
      await shot("07b-ready"); await fits("ready");
      await ready.click();
      await ready.waitFor({ state: "detached" });
      if (errors.length) failures.push(`${name}: page errors: ${errors.join(" | ")}`);
    } catch (e) {
      failures.push(`${name}: ${e.message.split("\n")[0]}`);
      await page.screenshot({ path: path.join(dir, `wait-${name}-failure.png`) }).catch(() => {});
    }
    await context.close();
  }
  await browser.close();
  server.close();
  if (failures.length) { console.log("FAILURES\n" + failures.join("\n")); process.exitCode = 1; }
  else console.log("wait-supply shots: all variants passed");
})();
