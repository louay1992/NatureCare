/* Preview screenshots of boxes and sachets (packs, phase 4) in the captain app's stock section, on the web export, local
 * fixtures only: never a real account. The answers have the shape of supabase/migrations/20261207040000_packs.sql:
 * captain_stock_page rows for a box or a sachet carry `pack` (the pair's numbers and the row's role), captain_pack_action
 * opens or assembles and answers with the pair's new numbers or an Arabic refusal, captain_pack_state reads the pair,
 * and captain_catalog counts what a sachet's free boxes would open (`available`, with `pack: {box_id, size}`).
 * The walk: the pair cards → «تفكيك» (stepper, live preview, the limit) → a refusal (an order reserved a box meanwhile:
 * the limits follow the server) → success (toast, the figures settle, the dot travels) → «تجميع» on the second pair →
 * a side's card with the movements «تفكيك» → the private sale's «يُفتح من علبة».
 * Usage: npm run export:web && node tests/packs-shots.cjs [out-dir] [variant ...]
 * Variants (all when none is named): 320 390 820 night large reduced. Not part of CI. */
const { saleFixture, openCategory } = require("./sale-fixture.cjs");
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

/** The warehouse: two pairs and a few plain products; the actions change it as the server would. */
function warehouse() {
  const products = {
    "box-tea": { name: "شاي الأعشاب المهدّئ · علبة", category: "المتممات الغذائية", qty: 3, reserved: 0 },
    "sachet-tea": { name: "شاي الأعشاب المهدّئ · ظرف", category: "المتممات الغذائية", qty: 4, reserved: 1, pack_of: "box-tea", size: 10 },
    "box-coffee": { name: "القهوة الخضراء للتنحيف · علبة", category: "التنحيف", qty: 1, reserved: 1 },
    "sachet-coffee": { name: "القهوة الخضراء للتنحيف · ظرف", category: "التنحيف", qty: 46, reserved: 2, pack_of: "box-coffee", size: 20 },
    "p-argan": { name: "زيت الأرغان المغربي النقي", category: "العناية بالشعر", qty: 9, reserved: 0 },
    "p-cream": { name: "كريم الترطيب العميق", category: "العناية بالبشرة", qty: 2, reserved: 0 },
    "p-sun": { name: "واقي الشمس SPF 50", category: "الواقي الشمسي", qty: 0, reserved: 0 },
  };
  const free = (id) => Math.max(0, products[id].qty - products[id].reserved);
  const sachetOf = (id) => (products[id].pack_of ? id : Object.keys(products).find((k) => products[k].pack_of === id));
  const state = (sachet) => {
    const s = products[sachet], boxId = s.pack_of, b = products[boxId];
    return { warehouse_id: "w1", size: s.size, box: { id: boxId, name: b.name, on_hand: b.qty, free: free(boxId) },
      sachet: { id: sachet, name: s.name, on_hand: s.qty, free: free(sachet) }, can_open: free(boxId), can_assemble: Math.floor(free(sachet) / s.size) };
  };
  const movements = [];
  return {
    products, state, sachetOf, movements,
    page(filters) {
      const q = (filters.search || "").trim();
      const rows = Object.entries(products).filter(([, p]) => !q || p.name.includes(q)).map(([id, p]) => {
        const available = free(id), st = available <= 0 ? "out" : available <= 3 ? "low" : "ok";
        const sachet = sachetOf(id);
        return { product_id: id, name: p.name, category_id: p.category, category: p.category, on_hand: p.qty, reserved: p.reserved, available, state: st, image: null,
          ...(sachet ? { pack: { ...state(sachet), role: sachet === id ? "sachet" : "box" } } : {}) };
      });
      const cats = [...new Set(rows.map((r) => r.category))].map((c) => ({ id: c, name: c, total: rows.filter((r) => r.category === c).length }));
      return { schema: 1, page_size: 50, offset: 0, low: 3, total: rows.length, counts: { all: rows.length, low: rows.filter((r) => r.state === "low").length,
        out: rows.filter((r) => r.state === "out").length, reserved: rows.filter((r) => r.reserved > 0).length }, categories: cats, groups: null, rows };
    },
    act(product, action, boxes) {
      const sachet = sachetOf(product);
      if (!sachet) throw Error("هذا المنتج ليس علبة ظروف ولا ظرفاً من علبة");
      const s = products[sachet], b = products[s.pack_of];
      if (action === "open") {
        if (free(s.pack_of) < boxes) throw Error(`العلب المغلقة المتاحة ${free(s.pack_of)} فقط`);
        b.qty -= boxes; s.qty += boxes * s.size;
        movements.unshift({ id: "m" + movements.length, kind: "unpack", qty: -boxes, product: s.pack_of }, { id: "n" + movements.length, kind: "unpack", qty: boxes * s.size, product: sachet });
      } else {
        if (free(sachet) < boxes * s.size) throw Error(`الظروف المفتوحة المتاحة ${free(sachet)} فقط، والعلبة تحتاج ${s.size} ظروف`);
        b.qty += boxes; s.qty -= boxes * s.size;
        movements.unshift({ id: "m" + movements.length, kind: "pack", qty: boxes, product: s.pack_of }, { id: "n" + movements.length, kind: "pack", qty: -boxes * s.size, product: sachet });
      }
      return state(sachet);
    },
  };
}

(async () => {
  const dist = path.resolve(__dirname, "../dist/web");
  const out = path.resolve(process.argv[2] || path.join(__dirname, "../test-results/packs"));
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
  const failures = [];

  await fs.mkdir(out, { recursive: true });
  for (const name of wanted) {
    const v = variants[name];
    if (!v) { console.log("unknown variant", name); continue; }
    const dir = path.join(out, name);
    await fs.mkdir(dir, { recursive: true });
    const wh = warehouse();
    // The first «تفكيك» meets an order that reserved two of the three boxes meanwhile (the server's refusal).
    let raced = false;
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
      else if (fn === "working_orders") result = [];
      else if (fn === "settings") result = Object.entries({ currency: "ل.س", business_name: "NatureCare", phone_country: "963", low_stock: "3" }).map(([key, value]) => ({ key, value }));
      else if (fn === "captain_balances") result = { balance: 0, delivered_count: 0, delivered_total: 0, paid_total: 0, fees_total: 0 };
      else if (fn === "stock") result = Object.entries(wh.products).map(([id, p]) => ({ product_id: id, qty: p.qty, products: { name: p.name } }));
      else if (fn === "captain_workbench") result = { incoming: [], outgoing: [], edits: [] };
      else if (fn === "captain_withdrawals") result = { custody: 0, fees_total: 0, open: [], done: [] };
      else if (fn === "captain_operations") result = { now: now(), followups: [], revisions: [], decisions: [], settings: {}, areas: [{ id: "a1", name: "المزة", province: "دمشق" }], provinces: [] };
      else if (fn === "captain_stock_page") result = wh.page(body.p_filters || {});
      else if (fn === "captain_stock_movements") {
        const rows = wh.movements.filter((m) => m.product === body.p_product).map((m, i) => ({ id: m.id, kind: m.kind, qty: m.qty, qty_before: null, qty_after: null, created_at: new Date(Date.now() - i * 60_000).toISOString(), note: m.kind === "unpack" ? "تفكيك" : "تجميع" }));
        rows.push({ id: "inv", kind: "invoice", qty: 5, qty_before: 0, qty_after: 5, created_at: ago(3), invoice_no: 41 });
        result = { page_size: 20, offset: 0, total: rows.length, on_hand: wh.products[body.p_product]?.qty ?? 0, rows };
      } else if (fn === "captain_pack_state") result = wh.state(wh.sachetOf(body.p_product));
      else if (fn === "captain_pack_action") {
        if (!raced && body.p_action === "open") { raced = true; wh.products["box-tea"].reserved = 2; }
        try { result = wh.act(body.p_product, body.p_action, body.p_boxes); }
        catch (e) { return json(400, { code: "P0001", message: e.message, details: null, hint: null }); }
      } else if (["captain_catalog", "captain_sale_directory", "captain_sale_selection"].includes(fn)) {
        const free = (id) => Math.max(0, wh.products[id].qty - wh.products[id].reserved);
        result = { schema: 1, products: [
          { id: "box-tea", name: wh.products["box-tea"].name, category: "المتممات الغذائية", admin_price: 90000, profit_cap: 18000, available: free("box-tea") },
          { id: "sachet-tea", name: wh.products["sachet-tea"].name, category: "المتممات الغذائية", admin_price: 9500, profit_cap: 1900, available: free("sachet-tea") + free("box-tea") * 10, pack: { box_id: "box-tea", size: 10 } },
          // Every free sachet of coffee is in its two boxes: the next one sold opens a box.
          { id: "box-coffee2", name: "القهوة الخضراء للتنحيف · علبة", category: "التنحيف", admin_price: 150000, profit_cap: 30000, available: 2 },
          { id: "sachet-coffee2", name: "القهوة الخضراء للتنحيف · ظرف", category: "التنحيف", admin_price: 8000, profit_cap: 1600, available: 40, pack: { box_id: "box-coffee2", size: 20 } },
          { id: "p-argan", name: "زيت الأرغان المغربي النقي", category: "العناية بالشعر", admin_price: 45000, profit_cap: 9000, available: 9 },
        ] };
        if (fn !== "captain_catalog") result = saleFixture(fn, body, result.products);
      } else if (fn === "order_history") result = [];
      else if (fn === "order_marks") result = [];
      else if (p.includes("/rpc/") && fn !== "mark_notifications_read") return json(404, { code: "PGRST202", message: "Could not find the function" });
      return json(200, result);
    });

    const page = await context.newPage(), errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const shot = async (label, wait = 600) => { await page.waitForTimeout(wait); await page.screenshot({ path: path.join(dir, `packs-${name}-${label}.png`) }); console.log("shot", name, label); };
    const fits = async (label) => {
      const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (wide > 1) failures.push(`${name} ${label}: the page is ${wide}px wider than the screen`);
    };
    const text = async (id) => (await page.getByTestId(id).first().textContent())?.trim();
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
      }

      // 1. The stock list: each box and its sachets as one card, where the first of the two stood.
      await page.getByTestId("tab-stock").click();
      const tea = page.getByTestId("pack-card-sachet-tea"), coffee = page.getByTestId("pack-card-sachet-coffee");
      await tea.waitFor({ timeout: 20000 });
      assert.equal(await page.getByTestId("pack-card-box-tea").count(), 0, "one card per pair");
      assert.equal(await text("pack-box-sachet-tea-value"), "3");
      assert.equal(await text("pack-sachet-sachet-tea-value"), "3", "the free sachets: 4 on hand, 1 reserved");
      await coffee.getByText("العلب المغلقة كلها محجوزة لطلبات").waitFor();
      assert.ok(await page.getByTestId("pack-open-sachet-coffee").isDisabled(), "no free box to open");
      await tea.scrollIntoViewIfNeeded();
      await shot("01-stock-pairs"); await fits("stock");
      await coffee.scrollIntoViewIfNeeded();
      await shot("01b-stock-pair-blocked");

      // 2. «تفكيك»: the stepper, the live preview, the limit.
      await page.getByTestId("pack-open-sachet-tea").click();
      await page.getByTestId("pack-sheet").waitFor();
      assert.equal(await text("pack-preview"), "بعد التفكيك: 2 علبة، 14 ظرفاً");
      await shot("02-open-sheet"); await fits("open sheet");
      await page.getByTestId("pack-count-more").click();
      await page.getByText("بعد التفكيك: 1 علبة، 24 ظرفاً", { exact: true }).waitFor();
      await shot("03-open-two");
      await page.getByTestId("pack-count-input").fill("5");
      await page.getByText("الحد الآن 3 علب", { exact: true }).waitFor();
      assert.ok(await page.getByTestId("pack-confirm").isDisabled(), "more than the free boxes cannot be confirmed");
      await shot("03b-open-limit");
      await page.getByTestId("pack-count-input").fill("2");

      // 3. The server refuses (an order reserved two boxes meanwhile): the reason, and the limits follow it.
      await page.getByTestId("pack-confirm").click();
      await page.getByTestId("pack-error").getByText("العلب المغلقة المتاحة 1 فقط").waitFor();
      await page.getByText("الحد الآن 1 علبة", { exact: true }).waitFor();
      await shot("04-open-refused");
      await page.getByTestId("pack-count-input").fill("1");
      await page.getByText("المتاح الآن حتى 1 علبة", { exact: true }).waitFor();

      // 4. Success: the sheet closes, the toast says what changed, the figures settle and the dot travels.
      await page.getByTestId("pack-confirm").click();
      await page.getByTestId("pack-sheet").waitFor({ state: "detached" });
      await page.getByText("فُكّكت 1 علبة · صار عندك 2 علبة و14 ظرفاً").waitFor();
      if (!v.reduced) await shot("05-open-done-moving", 180);
      await page.waitForFunction(() => document.querySelector('[data-testid="pack-sachet-sachet-tea-value"]')?.textContent?.trim() === "13");
      assert.equal(await text("pack-box-sachet-tea-value"), "0", "two boxes on hand, both reserved");
      await shot("05b-open-done", 700);
      await tea.getByText("العلب المغلقة كلها محجوزة لطلبات").waitFor();

      // 5. «تجميع» on the coffee: 44 free sachets make 2 boxes.
      await coffee.scrollIntoViewIfNeeded();
      await page.getByTestId("pack-assemble-sachet-coffee").click();
      await page.getByTestId("pack-sheet").waitFor();
      await page.getByTestId("pack-count-more").click();
      await page.getByText("بعد التجميع: 3 علب، 6 ظروف", { exact: true }).waitFor();
      assert.ok(await page.getByTestId("pack-count-more").isDisabled(), "two boxes at most");
      await shot("06-assemble-sheet");
      await page.getByTestId("pack-confirm").click();
      await page.getByText("جُمّعت 2 علبة · صار عندك 3 علب و6 ظروف").waitFor();
      await page.waitForFunction(() => document.querySelector('[data-testid="pack-box-sachet-coffee-value"]')?.textContent?.trim() === "2");
      await coffee.scrollIntoViewIfNeeded();
      await shot("06b-assemble-done", 700);

      // 6. A side of the pair opens its product: its movements name «تفكيك».
      await tea.scrollIntoViewIfNeeded();
      await page.getByTestId("pack-box-sachet-tea").click();
      await page.getByTestId("stock-movements").getByText("تفكيك", { exact: true }).first().waitFor();
      await page.getByTestId("stock-movements").scrollIntoViewIfNeeded();
      await shot("07-box-movements"); await fits("movements");
      await page.keyboard.press("Escape");
      await page.waitForTimeout(400);

      // 7. The private sale: a sachet whose next piece opens a box says so, quietly.
      await page.getByTestId("bar-flower").click(); await page.getByTestId("bag-sale").click();
      await openCategory(page, "المتممات الغذائية");
      await page.getByTestId("sale-product-sachet-tea").waitFor();
      assert.equal(await page.getByTestId("sale-opens-box-sachet-tea").count(), 0, "13 open sachets cover the next piece");
      await openCategory(page, "التنحيف");
      await page.getByTestId("sale-product-sachet-coffee2").waitFor({ timeout: 20000 });
      await page.getByTestId("sale-opens-box-sachet-coffee2").waitFor();
      await page.getByTestId("sale-product-sachet-coffee2").scrollIntoViewIfNeeded();
      await shot("08-sale-opens-box", 900); await fits("sale");
      if (errors.length) failures.push(`${name}: page errors: ${errors.join(" | ")}`);
    } catch (e) {
      failures.push(`${name}: ${e.message.split("\n")[0]}`);
      await page.screenshot({ path: path.join(dir, `packs-${name}-failure.png`) }).catch(() => {});
    }
    await context.close();
  }
  await browser.close();
  server.close();
  if (failures.length) { console.log("FAILURES\n" + failures.join("\n")); process.exitCode = 1; }
  else console.log("packs shots: all variants passed");
})();
