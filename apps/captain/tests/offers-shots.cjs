/* Preview screenshots of time-limited discounts (offers phase 2) in the captain app, on the web export, local fixtures
 * only: never a real account. The answers have the shape of supabase/migrations/20261207020000_offers_discounts.sql:
 * captain_catalog's products carry admin_price (discounted), regular_admin_price and offer, a marketer's product its
 * marketer {price, regular_price, max_profit, saved_profit}; an order's lines carry offer (as sold).
 * Usage: npm run export:web && node tests/offers-shots.cjs [out-dir] [variant ...]
 * Variants (all when none is named): 320 390 820 night large reduced. Not part of CI.
 * Note: the server's working_orders does not send order_items.offer yet; the fixture sends it, so the card and the
 * details show what they will show once it does. */
const { saleFixture, openCategory, addToSale } = require("./sale-fixture.cjs");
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

(async () => {
  const dist = path.resolve(__dirname, "../dist/web");
  const out = path.resolve(process.argv[2] || path.join(__dirname, "../test-results/offers"));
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
  const now = () => new Date().toISOString(), ago = (d) => new Date(Date.now() - d * 864e5).toISOString();
  const later = (ms) => new Date(Date.now() + ms).toISOString();
  const HOUR = 3600_000, DAY = 24 * HOUR;
  const failures = [];

  // ───── The offers and the catalogue ─────
  const offer = (id, title, type, value, ends, extra = {}) => ({ id, kind: "discount", title, description: "", discount_type: type, discount_value: value,
    starts_at: ago(1), ends_at: ends, max_per_order: null, remaining: null, ...extra });
  const winter = offer("o-winter", "عرض الشتاء", "percent", 20, later(5 * HOUR + 20 * 60_000), { description: "خصم على الترطيب العميق طوال أيام البرد.", max_per_order: 3 });
  const argan = offer("o-argan", "أسبوع الأرغان", "amount", 10000, later(4 * DAY), { remaining: 7 });
  const sun = offer("o-sun", "صيف مبكر", "percent", 25, later(20 * DAY), { remaining: 2 });
  const season = offer("o-season", "عرض نهاية الموسم على منتجات العناية بالبشرة الحساسة", "percent", 15, null);
  const catalog = (forOrder) => [
    { id: "p1", name: "كريم الترطيب العميق", category: "العناية بالبشرة", admin_price: 41600, regular_admin_price: 52000, offer: winter, profit_cap: 8320, available: 12,
      ...(forOrder ? { marketer: { price: 41600, regular_price: 52000, max_profit: 8320, saved_profit: null } } : {}) },
    { id: "p2", name: "زيت الأرغان المغربي النقي", category: "العناية بالشعر", admin_price: 35000, regular_admin_price: 45000, offer: argan, profit_cap: 7000, available: 9,
      ...(forOrder ? { marketer: { price: 35000, regular_price: 45000, max_profit: 7000, saved_profit: 2000 } } : {}) },
    { id: "p3", name: "شامبو الأعشاب للشعر الجاف", category: "العناية بالشعر", admin_price: 27000, offer: null, profit_cap: 5400, available: 20,
      ...(forOrder ? { marketer: { price: 27000, max_profit: 5400, saved_profit: 1000 } } : {}) },
    { id: "p4", name: "واقي الشمس SPF 50", category: "الواقي الشمسي", admin_price: 51000, regular_admin_price: 68000, offer: sun, profit_cap: 10200, available: 2,
      ...(forOrder ? { marketer: { price: 51000, regular_price: 68000, max_profit: 10200, saved_profit: 4000 } } : {}) },
    { id: "p5", name: "سيروم فيتامين سي المركّز للبشرة الباهتة والبقع الداكنة مع حمض الهيالورونيك", category: "العناية بالبشرة", admin_price: 68000, regular_admin_price: 80000,
      offer: season, profit_cap: 13600, available: 6, ...(forOrder ? { marketer: { price: 68000, regular_price: 80000, max_profit: 13600, saved_profit: 2000 } } : {}) },
  ];
  // A line as sold: the customer's unit price and the regular one beside the offer.
  const sold = (o, regular) => ({ id: o.id, kind: "discount", title: o.title, discount_type: o.discount_type, discount_value: o.discount_value, ends_at: o.ends_at, regular_unit_price: regular });
  const order = {
    id: "00000000-0000-0000-0000-000000000301", order_no: 3001, captain_id: "captain1", customer_name: "نور الهدى", customer_phone: "0944555666", governorate: "دمشق",
    customer_address: "دمشق، المزة فيلات غربية، قرب الجامع", area_id: "a1", province_id: "pr1", status: "assigned", fulfillment_type: "delivery", order_source: "marketer_app",
    fulfillment_warehouse_id: "w1", created_at: ago(0.05), status_at: now(), items_total: 144200, delivery_fee: 5000, total: 149200,
    order_items: [
      { id: "i1", product_id: "p1", qty: 2, unit_price: 43600, list_price: 41600, offer: sold(winter, 54000), products: { name: "كريم الترطيب العميق" } },
      { id: "i2", product_id: "p2", qty: 1, unit_price: 37000, list_price: 35000, offer: sold(argan, 47000), products: { name: "زيت الأرغان المغربي النقي" } },
      { id: "i3", product_id: "p3", qty: 1, unit_price: 20000, list_price: 18000, products: { name: "معجون أسنان بالأعشاب" } },
    ],
  };

  await fs.mkdir(out, { recursive: true });
  for (const name of wanted) {
    const v = variants[name];
    if (!v) { console.log("unknown variant", name); continue; }
    const dir = path.join(out, name);
    await fs.mkdir(dir, { recursive: true });
    const context = await browser.newContext({ viewport: { width: v.width, height: v.height }, timezoneId: "Asia/Damascus", deviceScaleFactor: 2, serviceWorkers: "block",
      reducedMotion: v.reduced ? "reduce" : "no-preference" });
    await context.routeWebSocket("**/*", (ws) => ws.close());
    await context.route("**/*", async (route) => {
      const req = route.request(), u = new URL(req.url());
      if (u.origin === origin) return route.continue();
      if (!u.hostname.endsWith(".supabase.co")) return route.abort();
      const p = u.pathname; let body = {}; try { body = req.postDataJSON?.() || {}; } catch { body = {}; }
      const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
      if (req.method() === "OPTIONS") return route.fulfill({ status: 200, headers: cors });
      const json = (status, value) => route.fulfill({ status, contentType: "application/json", headers: cors, body: JSON.stringify(value) });
      const fn = p.split("/").pop();
      let result = [];
      if (p === "/functions/v1/app-diagnostics") return json(202, { accepted: true });
      if (p.endsWith("/token")) result = { access_token: "eyJhbGciOiJIUzI1NiJ9." + Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600, sub: "u1" })).toString("base64url") + ".s", token_type: "bearer",
        expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: "r", user: { id: "u1", aud: "authenticated", role: "authenticated", email: "u1@captain.local", app_metadata: {}, user_metadata: {}, created_at: now() } };
      else if (fn === "subscription_access") result = { schema: 1, allowed: true, configured: true, checked_at: now(), expires_at: new Date(Date.now() + 864e5).toISOString(), reason: "active" };
      else if (fn === "captains") result = { id: "captain1", auth_user_id: "u1", name: "محمد التجريبي", active: true, warehouse_id: "w1" };
      else if (fn === "working_orders") result = [order];
      else if (fn === "settings") result = Object.entries({ currency: "ل.س", business_name: "NatureCare", phone_country: "963" }).map(([key, value]) => ({ key, value }));
      else if (fn === "captain_balances") result = { balance: 0, delivered_count: 0, delivered_total: 0, paid_total: 0, fees_total: 0 };
      else if (fn === "stock") result = catalog(false).map((c) => ({ product_id: c.id, qty: c.available, products: { name: c.name } }));
      else if (fn === "captain_workbench") result = { incoming: [], outgoing: [], edits: [] };
      else if (fn === "captain_withdrawals") result = { custody: 0, fees_total: 0, open: [], done: [] };
      else if (fn === "captain_operations") result = { now: now(), followups: [], revisions: [], decisions: [], settings: {}, areas: [{ id: "a1", name: "المزة", province: "دمشق" }], provinces: [] };
      else if (fn === "captain_sale_directory" || fn === "captain_sale_selection")
        result = saleFixture(fn, body, catalog(false));
      else if (fn === "captain_catalog") result = { schema: 1, products: catalog(!!body.p_order) };
      else if (fn === "order_history") result = [];
      else if (fn === "order_marks") result = [];
      else if (p.includes("/rpc/") && fn !== "mark_notifications_read") return json(404, { code: "PGRST202", message: "Could not find the function" });
      return json(200, result);
    });

    const page = await context.newPage(), errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const shot = async (label, wait = 600) => { await page.waitForTimeout(wait); await page.screenshot({ path: path.join(dir, `offers-${name}-${label}.png`) }); console.log("shot", name, label); };
    const fits = async (label) => {
      const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (wide > 1) failures.push(`${name} ${label}: the page is ${wide}px wider than the screen`);
    };
    const card = page.getByTestId("order-" + order.id);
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

      // 1. The order card, opened: each offer line shows its tag by its title and the unit price with the regular one
      //    struck; the line without an offer shows nothing more.
      await page.getByTestId("tab-orders").click();
      for (let i = 0; i < 12 && !(await card.count()); i++) { await page.mouse.move(v.width / 2, v.height * 0.6); await page.mouse.wheel(0, 400); await page.waitForTimeout(200); }
      await card.scrollIntoViewIfNeeded();
      await card.getByRole("button", { name: "توسيع الطلب" }).first().click();
      await card.getByTestId("offer-line-i1").waitFor();
      assert.equal(await card.getByTestId("offer-line-i3").count(), 0, "a line without an offer shows no offer row");
      await card.getByTestId("offer-line-i2").scrollIntoViewIfNeeded();
      await shot("01-order-card"); await fits("order card");

      // 2. Editing the products of a marketer's order: the lines, then «إضافة منتج» with each offer's price.
      await card.getByRole("button", { name: "إجراءات الطلب " + order.order_no }).first().click();
      await page.getByTestId("context-menu").getByRole("menuitem", { name: "تعديل المنتجات" }).click();
      await page.getByTestId("edit-line-p1").waitFor();
      await shot("02-edit-items"); await fits("edit items");
      // The offer's limit on an existing line: 2 pieces of p1 under «3 per order»; one press reaches it, «+» switches
      // off and the line says why (the server excludes the line's own pieces from the remaining count).
      const line = page.getByTestId("edit-line-p1");
      await line.getByRole("button", { name: /^زيادة / }).first().click();
      await page.getByTestId("edit-offer-limit-p1").waitFor();
      assert.ok(await line.getByRole("button", { name: /^زيادة / }).first().isDisabled(), "«+» stops at the offer's limit");
      await line.scrollIntoViewIfNeeded();
      await shot("02b-edit-cap");
      await page.getByTestId("edit-add").click();
      await page.getByTestId("add-p5").waitFor();
      await shot("03-edit-picker"); await fits("edit picker");
      await page.getByTestId("add-p5").scrollIntoViewIfNeeded();
      await shot("03b-edit-picker-long");
      await page.keyboard.press("Escape");
      await page.waitForTimeout(400);
      await page.goto(origin);
      await page.getByTestId("dashboard-screen").waitFor({ timeout: 20000 });

      // 3. The private sale: the gallery's offer cards (tag, struck price, time left), then the cart with its limits and
      //    the customer's saving.
      await page.getByTestId("bar-flower").click(); await page.getByTestId("bag-sale").click();
      await openCategory(page, "العناية بالبشرة");
      await page.getByTestId("sale-product-p1").waitFor();
      await page.getByTestId("sale-offer-p1").waitFor();
      await shot("04-sale-gallery", 900); await fits("sale gallery");
      await addToSale(page, catalog(false), ["p1", "p1", "p1", "p4"], v.reduced ? 150 : 700);
      await openCategory(page, "العناية بالبشرة");
      await page.getByTestId("sale-product-p1").waitFor();
      assert.ok(await page.getByTestId("sale-product-p1").isDisabled(), "the offer's limit (3 a order) stops the fourth piece");
      await page.getByTestId("sale-product-p1").scrollIntoViewIfNeeded();
      await shot("05-sale-limit");
      await page.getByTestId("sale-cart").click();
      await page.getByTestId("cart-line-p1").waitFor();
      await shot("06-sale-cart"); await fits("cart");
      await page.getByTestId("cart-savings").scrollIntoViewIfNeeded().catch(() => {});
      await shot("06b-sale-cart-savings");
      if (errors.length) failures.push(`${name}: page errors: ${errors.join(" | ")}`);
    } catch (e) {
      failures.push(`${name}: ${e.message.split("\n")[0]}`);
      await page.screenshot({ path: path.join(dir, `offers-${name}-failure.png`) }).catch(() => {});
    }
    await context.close();
  }
  await browser.close();
  server.close();
  if (failures.length) { console.log("FAILURES\n" + failures.join("\n")); process.exitCode = 1; }
  else console.log("offers shots: all variants passed");
})();
