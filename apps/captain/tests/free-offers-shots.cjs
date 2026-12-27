/* Preview screenshots of free-piece offers (phase 5: 1+1, 2+1, a gift) and basket-value gifts (phase 6) in the captain
 * app, on the web export, local fixtures only: never a real account. The answers have the shape of
 * supabase/migrations/20261207050000_offers_free_pieces.sql and 20261207060000_offers_basket.sql:
 *  - working_orders' lines carry `offer` without the administration prices: role paid / trigger / free (phase 5), role
 *    basket on the counted lines and the gift a free line of kind basket (phase 6);
 *  - captain_catalog carries basket_offers (phase 6); its products carry free_offer here too, which the server does not
 *    send yet (the private sale reads it when it comes);
 *  - captain_edit_order refuses in the server's own words; captain_sale_submit answers with `basket`.
 * Usage: npm run export:web && node tests/free-offers-shots.cjs <5|6> [out-dir] [variant ...]
 * Variants (all when none is named): 320 390 820 night large reduced. Not part of CI. */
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

// A drawn pack for the gift's picture, Latin print only (the picture never depends on the machine's fonts).
const pack = (print, body, cap) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><rect width="200" height="200" fill="#fff"/>
<rect x="80" y="22" width="40" height="30" rx="6" fill="${cap}"/><path d="M52 70q0-22 48-22q48 0 48 22v100q0 14-14 14h-68q-14 0-14-14z" fill="${body}"/>
<rect x="66" y="100" width="68" height="42" rx="6" fill="#fffaf0"/><text x="100" y="128" font-size="17" font-family="sans-serif" font-weight="700" text-anchor="middle" fill="#1d3b29">${print}</text></svg>`;

(async () => {
  const phase = process.argv[2] === "6" ? 6 : 5;
  const dist = path.resolve(__dirname, "../dist/web");
  const out = path.resolve(process.argv[3] || path.join(__dirname, `../test-results/free-offers-${phase}`));
  const wanted = process.argv.slice(4).length ? process.argv.slice(4) : Object.keys(variants);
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

  // ───── Phase 5: the offers, the catalogue, an order sold with them ─────
  const bundle = { id: "f-rose", kind: "bundle", title: "2+1 تونر ماء الورد", description: "مع كل قطعتين، قطعة ثالثة مجانية.", buy_qty: 2, get_qty: 1,
    gift_product_id: null, gift_name: "", starts_at: ago(1), ends_at: later(2 * DAY), max_per_order: 2, remaining: null };
  const oneOne = { id: "f-cream", kind: "bundle", title: "1+1 كريم الترطيب", description: "", buy_qty: 1, get_qty: 1, gift_product_id: null, gift_name: "",
    starts_at: ago(1), ends_at: null, max_per_order: 3, remaining: 4 };
  const gift = { id: "f-paste", kind: "gift", title: "هدية مع المعجون", description: "", buy_qty: 2, get_qty: 1, gift_product_id: "p6", gift_name: "فرشاة أسنان خشبية",
    starts_at: ago(1), ends_at: later(6 * HOUR), max_per_order: null, remaining: null };
  // ───── Phase 6: two basket tiers ─────
  const tiers = [
    { id: "t100", kind: "basket", title: "هدية 100 ألف", description: "", min_total: 100000, get_qty: 1, gift_product_id: "p7", gift_name: "زيت الأرغان 30 مل",
      gift_image: "https://img.test/gift-argan.svg", starts_at: ago(2), ends_at: later(5 * DAY), remaining: 40,
      // Several gifts per tier (owner, 7 December 2026): he picks one of the gifts of every tier the cart reaches.
      gifts: [{ product_id: "p7", name: "زيت الأرغان 30 مل", image: "https://img.test/gift-argan.svg" },
        { product_id: "p9", name: "مرطّب الشفاه بزبدة الكاكاو", image: null }] },
    { id: "t250", kind: "basket", title: "هدية 250 ألف", description: "", min_total: 250000, get_qty: 2, gift_product_id: "p8", gift_name: "زبدة الشيا للجسم",
      gift_image: "https://img.test/gift-shea.svg", starts_at: ago(2), ends_at: null, remaining: null,
      gifts: [{ product_id: "p8", name: "زبدة الشيا للجسم", image: "https://img.test/gift-shea.svg" }] },
  ];
  const catalog = (forOrder) => [
    { id: "p1", name: "تونر ماء الورد", category: "العناية بالبشرة", admin_price: 21000, profit_cap: 4200, available: 12, ...(phase === 5 ? { free_offer: bundle } : {}),
      // Phase 6: a live discount, which keeps the basket gift away from the cart it joins (owner, 8 December 2026).
      ...(phase === 6 ? { admin_price: 16800, regular_admin_price: 21000, offer: { id: "d-rose", kind: "discount", title: "خصم ماء الورد", description: "",
        discount_type: "percent", discount_value: 20, ends_at: later(DAY), max_per_order: null, remaining: null } } : {}),
      ...(forOrder ? { marketer: { price: 23000, max_profit: 4600, saved_profit: 1000 } } : {}) },
    { id: "p2", name: "كريم الترطيب العميق", category: "العناية بالبشرة", admin_price: 47000, profit_cap: 9400, available: 9, ...(phase === 5 ? { free_offer: oneOne } : {}),
      ...(forOrder ? { marketer: { price: 52000, max_profit: 10400, saved_profit: 2000 } } : {}) },
    { id: "p3", name: "معجون أسنان بالأعشاب", category: "العناية بالفم", admin_price: 16000, profit_cap: 3200, available: 20, ...(phase === 5 ? { free_offer: gift } : {}),
      ...(forOrder ? { marketer: { price: 18000, max_profit: 3600, saved_profit: 1000 } } : {}) },
    { id: "p4", name: "شامبو الأعشاب للشعر الجاف", category: "العناية بالشعر", admin_price: 27000, profit_cap: 5400, available: 20,
      ...(forOrder ? { marketer: { price: 30000, max_profit: 6000, saved_profit: 1000 } } : {}) },
    { id: "p5", name: "سيروم فيتامين سي المركّز للبشرة الباهتة والبقع الداكنة مع حمض الهيالورونيك", category: "العناية بالبشرة", admin_price: 72000, profit_cap: 14400, available: 6,
      ...(forOrder ? { marketer: { price: 80000, max_profit: 16000, saved_profit: 2000 } } : {}) },
  ];
  const line = (id, product, name, qty, unit, offer) => ({ id, product_id: product, qty, unit_price: unit, list_price: unit, offer, products: { name } });
  const terms5 = (o, role, extra = {}) => ({ id: o.id, kind: o.kind, role, title: o.title, buy_qty: o.buy_qty, get_qty: o.get_qty, gift_product_id: o.gift_product_id,
    gift_name: o.gift_name, ends_at: o.ends_at, ...extra });
  const order5 = {
    id: "00000000-0000-0000-0000-000000000501", order_no: 5021, captain_id: "captain1", customer_name: "ميرا الحسن", customer_phone: "0944555666", governorate: "دمشق",
    customer_address: "دمشق، المزة فيلات غربية، قرب الجامع", area_id: "a1", province_id: "pr1", status: "assigned", fulfillment_type: "delivery", order_source: "marketer_app",
    fulfillment_warehouse_id: "w1", created_at: ago(0.05), status_at: now(), items_total: 117000, delivery_fee: 5000, total: 122000,
    order_items: [
      line("i1", "p1", "تونر ماء الورد", 2, 24000, terms5(bundle, "paid", { regular_unit_price: 24000 })),
      line("i2", "p3", "معجون أسنان بالأعشاب", 2, 19000, terms5(gift, "trigger", { regular_unit_price: 19000 })),
      { ...line("i3", "p4", "شامبو الأعشاب للشعر الجاف", 1, 31000, null), list_price: 30000 },
      line("i4", "p1", "تونر ماء الورد", 1, 0, terms5(bundle, "free", { regular_unit_price: 0, for_product: "p1" })),
      line("i5", "p6", "فرشاة أسنان خشبية", 1, 0, terms5(gift, "free", { regular_unit_price: 0, for_product: "p3" })),
    ],
  };
  const tierLine = (t, role, unit, extra = {}) => ({ id: t.id, kind: "basket", role, title: t.title, min_total: t.min_total, regular_unit_price: unit, ...extra });
  const order6 = {
    ...order5, id: "00000000-0000-0000-0000-000000000601", order_no: 6031, customer_name: "سلمى يوسف", items_total: 196000, total: 201000,
    order_items: [
      line("j1", "p5", "سيروم فيتامين سي المركّز للبشرة الباهتة والبقع الداكنة مع حمض الهيالورونيك", 1, 82000, tierLine(tiers[0], "basket", 82000)),
      line("j2", "p4", "شامبو الأعشاب للشعر الجاف", 2, 31000, tierLine(tiers[0], "basket", 31000)),
      line("j3", "p2", "كريم الترطيب العميق", 1, 52000, null),
      line("j4", "p7", "زيت الأرغان 30 مل", 1, 0, tierLine(tiers[0], "free", 0, { get_qty: 1, gift_product_id: "p7" })),
    ],
  };
  const order = phase === 5 ? order5 : order6;
  const editRefusal = phase === 5 ? "الكمية المتاحة غير كافية لحجز الطلب"
    : "لا تنزل قيمة المنتجات المحسوبة في هدية السلة «هدية 100 ألف» عن حدها (100000.00 بأسعار اللوحة)؛ لإزالة الهدية أزل منتجاتها كلها";
  const submits = [];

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
      if (u.hostname === "img.test") {
        const art = u.pathname.includes("shea") ? pack("SHEA", "#e9d8b4", "#2f6b45") : pack("ARGAN", "#c58b2b", "#3a2a12");
        return route.fulfill({ status: 200, contentType: "image/svg+xml", body: art });
      }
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
        result = saleFixture(fn, body, catalog(false), phase === 6 ? { basket_offers: tiers } : {});
      else if (fn === "captain_catalog") result = { schema: 1, products: catalog(!!body.p_order), ...(phase === 6 ? { basket_offers: tiers } : {}) };
      else if (fn === "captain_edit_order") return json(400, { code: "P0001", message: editRefusal, details: null, hint: null });
      else if (fn === "captain_sale_submit") {
        submits.push(body);
        // The pick is an item {"basket_gift": id}; the server takes it out before pricing (20261207130000).
        const choice = (body.p_items || []).find((it) => it.basket_gift)?.basket_gift ?? null;
        const items = (body.p_items || []).filter((it) => it.product_id);
        const counted = items.reduce((sum, it) => sum + (catalog(false).find((c) => c.id === it.product_id)?.admin_price ?? 0) * it.qty, 0);
        const reached = [...tiers].reverse().find((t) => t.min_total <= counted);
        const next = tiers.find((t) => t.min_total > counted);
        const step = (t) => ({ id: t.id, title: t.title, min_total: t.min_total, get_qty: t.get_qty, gift_product_id: t.gift_product_id, gift_name: t.gift_name });
        const gifts = [...tiers].filter((t) => t.min_total <= counted).reverse().flatMap((t) => t.gifts.map((g) => ({ tier_id: t.id, title: t.title, min_total: t.min_total, get_qty: t.get_qty, ...g })));
        const chosen = gifts.some((g) => g.product_id === choice) ? choice : null;
        result = { order_id: "00000000-0000-0000-0000-000000000777", order_no: 7001, total: counted, owed: counted, profit: 0,
          ...(phase === 6 ? { basket: { counted_total: counted, reached: reached ? step(reached) : null, next: next ? { ...step(next), missing: next.min_total - counted } : null,
            gifts, chosen, dropped: !!choice && !chosen } } : {}) };
      }
      else if (fn === "order_history") result = [];
      else if (fn === "order_marks") result = [];
      else if (p.includes("/rpc/") && fn !== "mark_notifications_read") return json(404, { code: "PGRST202", message: "Could not find the function" });
      return json(200, result);
    });

    const page = await context.newPage(), errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const shot = async (label, wait = 600) => { await page.waitForTimeout(wait); await page.screenshot({ path: path.join(dir, `free-${phase}-${name}-${label}.png`) }); console.log("shot", name, label); };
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

      // 1. The order card, opened: each line by its role (the paid pieces, the product bringing a gift, the free pieces
      //    «هدية» and 0 with what brought them; phase 6: the counted lines and «هدية السلة»).
      await page.getByTestId("tab-orders").click();
      for (let i = 0; i < 12 && !(await card.count()); i++) { await page.mouse.move(v.width / 2, v.height * 0.6); await page.mouse.wheel(0, 400); await page.waitForTimeout(200); }
      await card.scrollIntoViewIfNeeded();
      await card.getByRole("button", { name: "توسيع الطلب" }).first().click();
      const freeId = phase === 5 ? "i4" : "j4";
      await card.getByTestId("free-line-" + freeId).waitFor();
      if (phase === 5) {
        await card.getByTestId("paid-line-i1").waitFor();
        await card.getByTestId("trigger-line-i2").waitFor();
        await card.getByTestId("free-line-i5").getByText("هدية مع معجون أسنان بالأعشاب").waitFor();
      } else {
        await card.getByTestId("basket-line-j1").waitFor();
        // Every free piece carries «هدية» and 0 (owner, 7 December 2026); the note says what brought it.
        await card.getByTestId("free-line-j4").getByText("هدية", { exact: true }).waitFor();
        await card.getByTestId("free-line-j4").getByText("هدية السلة «هدية 100 ألف»").waitFor();
        assert.equal(await card.getByTestId("basket-line-j3").count(), 0, "a line outside the tier carries nothing");
      }
      await card.getByTestId("free-line-" + freeId).scrollIntoViewIfNeeded();
      await shot("01-order-card"); await fits("order card");

      // 2. The order's details (the delivery sheet's list): the same lines, the free one tagged «هدية» at 0.
      await card.getByRole("button", { name: /^كل تفاصيل الطلب/ }).first().click();
      await page.getByTestId("order-products").waitFor();
      await page.getByTestId("order-products").getByTestId("free-line-" + freeId).scrollIntoViewIfNeeded();
      await shot("02-order-details"); await fits("order details");
      await page.keyboard.press("Escape");
      await page.waitForTimeout(500);
      await page.goto(origin);
      await page.getByTestId("dashboard-screen").waitFor({ timeout: 20000 });
      await page.getByTestId("tab-orders").click();
      for (let i = 0; i < 12 && !(await card.count()); i++) { await page.mouse.move(v.width / 2, v.height * 0.6); await page.mouse.wheel(0, 400); await page.waitForTimeout(200); }
      await card.scrollIntoViewIfNeeded();

      // 3. «تعديل المنتجات»: the free lines read-only with their rule; phase 5: the paid line never drops below the
      //    condition; a refusal is said by the save button in the server's words.
      await card.getByRole("button", { name: "إجراءات الطلب " + order.order_no }).first().click();
      await page.getByTestId("context-menu").getByRole("menuitem", { name: "تعديل المنتجات" }).click();
      await page.getByTestId("edit-free-lines").waitFor();
      assert.equal(await page.getByTestId("edit-line-p7").count() + await page.getByTestId("edit-line-p6").count(), 0, "no free line among the editable lines");
      if (phase === 5) {
        const paid = page.getByTestId("edit-line-p1");
        await page.getByTestId("edit-offer-min-p1").waitFor();
        assert.ok(await paid.getByRole("button", { name: /^إنقاص / }).first().isDisabled(), "«−» rests at the offer's condition");
        await paid.scrollIntoViewIfNeeded();
        await shot("03-edit-min");
        await page.getByTestId("edit-free-lines").scrollIntoViewIfNeeded();
        await shot("03b-edit-free-lines"); await fits("edit items");
        await paid.getByRole("button", { name: /^زيادة / }).first().click();
      } else {
        await page.getByTestId("edit-basket-note").waitFor();
        await page.getByTestId("edit-free-lines").scrollIntoViewIfNeeded();
        await shot("03-edit-basket"); await fits("edit items");
        await page.getByTestId("edit-line-p4").getByRole("button", { name: /^إنقاص / }).first().click();
      }
      await page.getByTestId("changes-bar").getByRole("button", { name: "مراجعة التغييرات", exact: true }).click();
      await page.getByTestId("edit-review").waitFor();
      await page.getByTestId("edit-save").click();
      await page.getByTestId("edit-error").waitFor();
      assert.equal(await page.getByTestId("edit-error").innerText(), editRefusal, "the server's words, as they are");
      await page.getByTestId("edit-error").scrollIntoViewIfNeeded();
      await shot("04-edit-refused");
      await page.keyboard.press("Escape");
      await page.waitForTimeout(400);
      await page.goto(origin);
      await page.getByTestId("dashboard-screen").waitFor({ timeout: 20000 });

      // 4. The private sale.
      await page.getByTestId("tab-sale").click();
      await openCategory(page, "العناية بالبشرة");
      await page.getByTestId("sale-product-p1").waitFor();
      if (phase === 5) {
        // The gallery's free tags, then the cart: the predicted free pieces, the hint below the condition, the bundle's
        // paid pieces at the regular console price with his profit.
        await page.getByTestId("sale-free-p1").waitFor();
        await shot("05-sale-gallery", 900); await fits("sale gallery");
        await addToSale(page, catalog(false), ["p1", "p2", "p3"], v.reduced ? 150 : 700);
        await page.getByTestId("sale-cart").click();
        await page.getByTestId("cart-line-p1").waitFor();
        await page.getByTestId("cart-free-hint-p1").waitFor();
        await page.getByTestId("cart-free-line-p2").waitFor();
        await shot("06-sale-cart"); await fits("cart");
        await page.getByTestId("cart-line-p1").getByRole("button", { name: /^زيادة / }).first().click();
        await page.getByTestId("cart-free-line-p1").waitFor();
        await page.getByTestId("cart-free-line-p1").scrollIntoViewIfNeeded();
        await shot("07-sale-cart-free-arrives", 120);
        await shot("07b-sale-cart-free-settled");
      } else {
        // The bar below the first tier, then the tier reached: the celebration, the suggestion and the gift he picks.
        // 2 × 27,000 + 16,000 = 70,000 at the console price: 30,000 short of the first tier.
        await addToSale(page, catalog(false), ["p4", "p4", "p3"], v.reduced ? 150 : 700);
        await page.getByTestId("sale-cart").click();
        await page.getByTestId("cart-basket").waitFor();
        await page.waitForTimeout(500);
        const headline = await page.getByTestId("cart-basket-headline").textContent();
        assert.match(headline, /^بقي .+ للحصول على هدية مجانية مميزة$/);
        assert.equal(await page.getByTestId("cart-basket-offer").count(), 0, "no suggestion below the first tier");
        await page.getByTestId("cart-basket").scrollIntoViewIfNeeded();
        await shot("05-sale-cart-progress"); await fits("cart");
        // Two more pieces: 124,000, the first tier reached and the second ahead.
        await page.getByTestId("cart-line-p4").getByRole("button", { name: /^زيادة / }).first().click();
        await page.waitForTimeout(150);
        await page.getByTestId("cart-line-p4").getByRole("button", { name: /^زيادة / }).first().click();
        // While the fill holds at the end, the card says the basket is eligible; then the words toward the next gift.
        if (!v.reduced) await page.getByTestId("cart-basket-headline").filter({ hasText: "قيمة السلة مؤهلة للحصول على هدية مجانية مميزة" }).first().waitFor({ timeout: 1500 });
        // The gift is a suggestion (owner, 7 December 2026): nothing is added until he picks one.
        const offer = page.getByTestId("cart-basket-offer");
        await offer.waitFor();
        assert.equal(await page.getByTestId("cart-basket-gift").count(), 0, "no gift is added on its own");
        assert.equal(await page.getByTestId("cart-basket-offer-title").textContent(), "قيمة السلة مؤهلة للحصول على هدية مجانية مميزة");
        const total = await page.getByTestId("cart-total").textContent();
        await offer.scrollIntoViewIfNeeded();
        await shot("06-sale-cart-reached-moment", 220);
        await shot("06b-sale-cart-eligible");
        assert.match(await page.getByTestId("cart-basket-headline").textContent(), /^بقي .+ لهدية مجانية أكبر$/);
        // «أضف هدية» opens the eligible gifts under the card; a pick joins at 0 and leaves the total as it was.
        await page.getByTestId("cart-basket-offer-add").click();
        await page.getByTestId("cart-basket-gifts").waitFor();
        await page.getByTestId("cart-basket-gifts").scrollIntoViewIfNeeded();
        await shot("06c-sale-cart-gift-list", 260); await fits("gift list");
        await page.getByTestId("cart-basket-gifts-p9").click();
        await page.getByTestId("cart-basket-gift").waitFor();
        await page.getByTestId("cart-basket-gifts").waitFor({ state: "detached" });
        assert.equal(await page.getByTestId("cart-total").textContent(), total, "the gift never changes the total");
        await page.getByTestId("cart-basket-gift").scrollIntoViewIfNeeded();
        await shot("06d-sale-cart-gift-picked", 380);
        // Removing it leaves the order as it was; the suggestion stays until the sale is sent.
        await page.getByTestId("cart-basket-offer-remove").click();
        await page.getByTestId("cart-basket-gift").waitFor({ state: "detached" });
        assert.equal(await page.getByTestId("cart-total").textContent(), total, "removing the gift changes nothing either");
        await page.getByTestId("cart-basket-offer-add").click();
        await page.getByTestId("cart-basket-gifts-p7").click();
        await page.getByTestId("cart-basket-gift").getByText("زيت الأرغان 30 مل").first().waitFor();
        await page.getByTestId("cart-submit").click();
        await page.getByText(/أُنشئ الطلب الخاص #7001 مع هدية السلة: زيت الأرغان 30 مل/).first().waitFor();
        await shot("07-sale-done", 200);
        const sent = submits.at(-1).p_items;
        assert.ok(sent.every((it) => it.product_id !== "p7"), "the gift is never sent as a line");
        assert.deepEqual(sent.filter((it) => it.basket_gift), [{ basket_gift: "p7" }], "the pick goes as one basket_gift item");
        // A cart with the discounted toner is offered no gift (owner, 8 December 2026): the card names the offer.
        await page.getByTestId("tab-sale").click();
        await openCategory(page, "العناية بالبشرة");
        await page.getByTestId("sale-product-p1").waitFor();
        await addToSale(page, catalog(false), ["p1", "p4", "p4", "p4", "p4"], v.reduced ? 150 : 500);
        await page.getByTestId("sale-cart").click();
        await page.getByTestId("cart-basket-blocked").waitFor();
        assert.equal(await page.getByTestId("cart-basket-blocked-line").textContent(), "هدية السلة لا تُجمع مع أي عرض آخر، وفي هذا الطلب عرض «خصم ماء الورد».");
        assert.equal(await page.getByTestId("cart-basket").count(), 0, "no bar toward a gift the sale cannot take");
        assert.equal(await page.getByTestId("cart-basket-offer").count(), 0, "and nothing to pick");
        await page.getByTestId("cart-basket-blocked").scrollIntoViewIfNeeded();
        await shot("08-sale-cart-blocked", 260); await fits("blocked cart");
      }
      if (errors.length) failures.push(`${name}: page errors: ${errors.join(" | ")}`);
    } catch (e) {
      failures.push(`${name}: ${e.message.split("\n")[0]}`);
      await page.screenshot({ path: path.join(dir, `free-${phase}-${name}-failure.png`) }).catch(() => {});
    }
    await context.close();
  }
  await browser.close();
  server.close();
  if (failures.length) { console.log("FAILURES\n" + failures.join("\n")); process.exitCode = 1; }
  else console.log(`free offers phase ${phase} shots: all variants passed`);
})();
