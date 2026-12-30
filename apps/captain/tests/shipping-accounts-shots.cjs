/* Evidence screenshots of the two balances in «حسابي» and of «الشحن والتسوية», on the web export, local fixtures only:
 * never a real account. Every answer has the shape of 20261205150000_shipping_captain_accounts (sections 5 and 6).
 * Usage: npm run export:web && node tests/shipping-accounts-shots.cjs [out-dir] [variant ...]
 * Variants (all when none is named): 390-cedar 320-cedar 390-night 360-large 390-reduced. Not part of CI. */
const { chromium } = require("playwright");
const fs = require("node:fs/promises");
const path = require("node:path");
const http = require("node:http");

const variants = {
  "390-cedar": { width: 390, theme: "cedar", full: true },
  "320-cedar": { width: 320, theme: "cedar", full: true },
  "390-night": { width: 390, theme: "night" },
  "360-large": { width: 360, theme: "cedar", font: "large" },
  "390-reduced": { width: 390, theme: "cedar", reduced: true },
};

(async () => {
  const dist = path.resolve(__dirname, "../dist/web");
  const out = path.resolve(process.argv[2] || path.join(__dirname, "../test-results/shipping-accounts"));
  const wanted = process.argv.slice(3).length ? process.argv.slice(3) : Object.keys(variants);
  await fs.mkdir(out, { recursive: true });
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

  for (const name of wanted) {
    const v = variants[name];
    if (!v) { console.log("unknown variant", name); continue; }
    // ───── The server of this run ─────
    const companies = [
      { id: "c1", name: "الشركة السريعة للشحن", active: true, tracking_url: "https://track.example/{waybill}", remit_days: 7 },
      { id: "c2", name: "بريد الشمال", active: true, tracking_url: null, remit_days: 10 },
    ];
    const order = (no, company, state, extra = {}) => ({
      id: "o" + no, order_no: no, customer_name: extra.customer_name || "زبون " + no, customer_phone: "09330000" + no, status: state === "in_flight" ? "in_delivery" : "delivered",
      stage: state === "in_flight" ? "handed_to_carrier" : "delivered_by_carrier", state, waybill_no: "WB-" + (5000 + no), company_id: company,
      company_name: companies.find((c) => c.id === company).name, province: "حلب", area: "الجميلية", total: extra.total || 85000, items_total: 75000, owed_amount: state === "in_flight" ? 0 : 75000,
      cod_amount: extra.total || 85000, expected_fee: 4000, payment_method: "cash", handed_at: ago(5), delivered_at: state === "in_flight" ? null : ago(extra.days || 2), created_at: ago(6),
      overdue: !!extra.overdue, payment: null, ...extra,
    });
    const s = {
      orders: [
        order(1201, "c1", "due", { customer_name: "سارة أحمد" }),
        order(1202, "c1", "due", { customer_name: "نور الهدى بنت عبد الرحمن الأيوبي الدمشقي", total: 1250000, overdue: true, days: 12 }),
        order(1203, "c1", "due", { customer_name: "رنا يوسف", total: 62000 }),
        order(1204, "c2", "due", { customer_name: "ميس حداد" }),
        order(1205, "c1", "in_flight", { customer_name: "هبة عمر" }),
        // A waybill of digits with a dash: the search finds it as typed.
        order(1206, "c2", "in_flight", { customer_name: "سلمى خليل", total: 99000, waybill_no: "100-2345" }),
        order(1190, "c1", "received", { customer_name: "دانا الخطيب", payment: { id: "p1", payment_no: 3, received_on: ago(1).slice(0, 10), fee: 4000 } }),
        // On its way back from the company: neither due nor in flight, found by a search.
        order(1207, "c2", "returning", { customer_name: "لمى سعيد", status: "in_delivery", stage: "return_started", delivered_at: null, owed_amount: 0 }),
        // Disputed with the company (20261205210000): kept in view under its own state, apart from the unpaid ones.
        order(1208, "c2", "disputed", { customer_name: "عُلا منصور", total: 140000,
          flag: { id: "f1", kind: "disputed", note: "تقول الشركة إن الزبونة لم تدفع، والزبونة تقول إنها دفعت للمندوب", base_state: "due", flagged_at: ago(3), updated_at: ago(3) } }),
      ],
      payments: [
        { id: "p1", payment_no: 3, company_id: "c1", company_name: companies[0].name, received_on: ago(1).slice(0, 10), received_amount: 80000, gross_amount: 85000, fees_total: 4000,
          expected_net: 81000, difference: -1000, note: "حوالة عبر المكتب", created_at: ago(1), voided_at: null, void_reason: null },
        { id: "p0", payment_no: 2, company_id: "c2", company_name: companies[1].name, received_on: ago(9).slice(0, 10), received_amount: 50000, gross_amount: 0, fees_total: 0,
          expected_net: 0, difference: 0, note: null, created_at: ago(9), voided_at: ago(8), void_reason: "سُجّلت مرتين" },
        // Older voided payments, so the list runs past the server's page of 50.
        ...Array.from({ length: 52 }, (_, i) => ({ id: "pv" + i, payment_no: 200 - i, company_id: "c2", company_name: companies[1].name, received_on: ago(20 + i).slice(0, 10),
          received_amount: 10000, gross_amount: 0, fees_total: 0, expected_net: 0, difference: 0, note: null, created_at: ago(20 + i), voided_at: ago(19 + i), void_reason: "تجربة" })),
      ],
      shippingBalance: 1544000,
    };
    const overviewOf = () => {
      const per = (c) => {
        const mine = s.orders.filter((o) => o.company_id === c.id);
        const due = mine.filter((o) => o.state === "due"), fl = mine.filter((o) => o.state === "in_flight");
        const paid = s.payments.filter((p) => p.company_id === c.id && !p.voided_at);
        const marked = mine.filter((o) => o.state === "lost" || o.state === "disputed");
        return { ...c, due: { count: due.length, total: due.reduce((n, o) => n + o.cod_amount, 0), fees: due.length * 4000, net: due.reduce((n, o) => n + o.cod_amount, 0) - due.length * 4000,
          overdue: due.filter((o) => o.overdue).length, oldest: due[0]?.delivered_at || null }, in_flight: { count: fl.length, total: fl.reduce((n, o) => n + o.cod_amount, 0) },
          flagged: { count: marked.length, lost: marked.filter((o) => o.state === "lost").length, disputed: marked.filter((o) => o.state === "disputed").length,
            total: marked.reduce((n, o) => n + o.cod_amount, 0) },
          // received.count is the paid orders (the orders of its payments not voided), payments how many payments carried them.
          received: { count: mine.filter((o) => o.state === "received" && paid.some((p) => p.id === o.payment?.id)).length,
            total: paid.reduce((n, p) => n + p.received_amount, 0), payments: paid.length, last_on: paid[0]?.received_on || null } };
      };
      const list = companies.map(per);
      const sum = (k, f) => list.reduce((n, c) => n + c[k][f], 0);
      return { currency: "ل.س", as_of: now(), owed_to_company: s.shippingBalance, companies: list,
        totals: { due: { count: sum("due", "count"), total: sum("due", "total"), fees: sum("due", "fees"), net: sum("due", "net"), overdue: sum("due", "overdue") },
          in_flight: { count: sum("in_flight", "count"), total: sum("in_flight", "total") },
          flagged: { count: sum("flagged", "count"), lost: sum("flagged", "lost"), disputed: sum("flagged", "disputed"), total: sum("flagged", "total") }, received: { count: sum("received", "count"), total: sum("received", "total"), payments: sum("received", "payments") } } };
    };
    const ledger = [
      { seq: 21, at: now(), kind: "collection", title: "تحصيل طلب الشحن #1190", amount: 75000, currency: "ل.س", direction: "in", before: 400000, after: 475000, source: "live", status: "posted", order_no: 1190, party: "دانا الخطيب", scope: "shipping" },
      { seq: 22, at: now(), kind: "collection", title: "تحصيل طلب", amount: 100000, currency: "ل.س", direction: "in", before: 475000, after: 575000, source: "live", status: "posted", order_no: 1235, party: "سارة أحمد", scope: "delivery" },
    ];
    const accountOverview = { currency: "ل.س", balance: 1894000, peer_available: 1894000, peer_reserved: 0, as_of: now(), from: "2026-12-05", to: "2026-12-05", opening: 400000, closing: 1894000,
      flow: { count: 2, in: 175000, out: 0, net: 175000 }, orders: { count: 2, value: 175000, collected: 175000 }, pickups: { count: 0, deducted: 0, net: 0, fees: 0 },
      payments: { count: 0, total: 0 }, wages: { delivery: 5000, pickup: 0, paid: null }, adjustments: { count: 0, total: 0 },
      days: [{ day: "2026-12-05", delivered: 2 }], recent: ledger.slice().reverse(), backfilled_until: null,
      scopes: { delivery: 350000, shipping: 1544000, shipping_officer: true } };

    const context = await browser.newContext({ viewport: { width: v.width, height: 800 }, timezoneId: "Asia/Damascus", deviceScaleFactor: 2, serviceWorkers: "block",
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
      const missing = () => json(404, { code: "PGRST202", message: "Could not find the function" });
      const fn = p.split("/").pop();
      let result = [];
      if (p === "/functions/v1/app-diagnostics") return json(202, { accepted: true });
      if (p.endsWith("/token")) result = { access_token: "eyJhbGciOiJIUzI1NiJ9." + Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600, sub: "u1" })).toString("base64url") + ".s", token_type: "bearer",
        expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: "r", user: { id: "u1", aud: "authenticated", role: "authenticated", email: "u1@captain.local", app_metadata: {}, user_metadata: {}, created_at: now() } };
      else if (fn === "subscription_access") result = { schema: 1, allowed: true, configured: true, checked_at: now(), expires_at: new Date(Date.now() + 864e5).toISOString(), reason: "active" };
      else if (fn === "captains") result = { id: "captain1", auth_user_id: "u1", name: "محمد التجريبي", active: true, warehouse_id: "w1" };
      else if (fn === "settings") result = Object.entries({ currency: "ل.س", business_name: "NatureCare", phone_country: "963" }).map(([key, value]) => ({ key, value }));
      else if (fn === "captain_balances") result = { balance: accountOverview.balance, shipping_balance: s.shippingBalance, delivered_count: 2, delivered_total: 175000, paid_total: 0, fees_total: 0 };
      else if (fn === "notifications") result = [];
      else if (fn === "captain_workbench") result = { incoming: [], outgoing: [], edits: [] };
      else if (fn === "captain_withdrawals") result = { custody: accountOverview.balance, fees_total: 0, open: [], done: [] };
      else if (fn === "captain_operations") result = { now: now(), followups: [], revisions: [], decisions: [], settings: {}, areas: [{ id: "a1", name: "المزة", province: "دمشق" }], provinces: [] };
      else if (fn === "captain_pickups") result = { custody: accountOverview.balance, currency: "ل.س", counts: {}, total: 0, rows: [] };
      else if (fn === "captain_account_overview") result = accountOverview;
      else if (fn === "captain_custody_log") {
        const tot = { count: ledger.length, in: 175000, out: 0, net: 175000 };
        result = { currency: "ل.س", from: body.p_from, to: body.p_to, as_of: now(), current: true, opening: 400000, closing: 1894000, day: tot, filtered: tot, rows: body.p_desc ? ledger.slice().reverse() : ledger };
      } else if (fn === "captain_rounds") result = [];
      else if (fn === "captain_carrier_overview") result = overviewOf();
      else if (fn === "captain_carrier_orders") {
        const f = body.p_filters || {}, q = String(f.search || "").toLowerCase().replace(/^#/, "").trim();
        // Like the server: a search made of a phone's characters with 4 digits or more also matches the stored phone in
        // its local form (public.norm_phone: digits, 00963 / 963 turned into 0) when typed in the international form.
        const norm = (v) => { const d = String(v || "").replace(/\D/g, ""); return d.startsWith("00963") ? "0" + d.slice(5) : d.startsWith("963") ? "0" + d.slice(3) : d.length === 9 && d.startsWith("9") ? "0" + d : d; };
        const qd = q.replace(/\D/g, "");
        const qp = /^\+?[0-9 ().-]+$/.test(q) && qd.length >= 4
          ? (q.startsWith("+") || qd.startsWith("00") || /^963\d{9}$/.test(qd) ? norm(q) : qd) : "";
        const list = s.orders.filter((o) => (f.state === "all" || !f.state || o.state === f.state || (f.state === "flagged" && (o.state === "lost" || o.state === "disputed"))) && (!f.company || o.company_id === f.company)
          && (!q || String(o.order_no) === q || o.waybill_no.toLowerCase().includes(q) || o.customer_name.includes(q) || o.customer_phone.includes(q)
            || (qp && norm(o.customer_phone).includes(qp)) || (qp && qp === qd && new RegExp("^(00)?" + qd).test(o.customer_phone.replace(/\D/g, "")))));
        result = { total: list.length, offset: f.offset || 0, rows: list.slice(f.offset || 0, (f.offset || 0) + 30) };
      } else if (fn === "captain_carrier_payments") {
        // 50 a page from p_offset, newest first, without a count (the contract: { rows }).
        const off = body.p_offset || 0;
        result = { rows: s.payments.filter((p) => !body.p_company || p.company_id === body.p_company).slice(off, off + 50).map((p) => ({ ...p, orders: 1 })) };
      } else if (fn === "captain_flag_carrier_order") {
        const o = s.orders.find((x) => x.id === body.p_order);
        const base = o.flag ? o.flag.base_state : o.state;
        Object.assign(o, { state: body.p_kind, flag: { id: "f-" + o.id, kind: body.p_kind, note: body.p_note, base_state: base, flagged_at: o.flag?.flagged_at || now(), updated_at: now() } });
        result = o;
      } else if (fn === "captain_clear_carrier_flag") {
        const o = s.orders.find((x) => x.id === body.p_order);
        Object.assign(o, { state: o.flag.base_state, flag: null });
        result = o;
      } else if (fn === "captain_shipping_settings") result = { defaults: { pickup_days: 3, return_days: 14 }, areas: [{ area_id: "a1", name: "المزة", province: "دمشق", pickup_days: 3, return_days: 14 }] };
      else if (fn === "captain_carrier_payment") {
        const pay = s.payments.find((x) => x.id === body.p_id);
        result = { ...pay, items: s.orders.filter((o) => o.payment?.id === pay.id).map((o) => ({ order_id: o.id, order_no: o.order_no, customer_name: o.customer_name, waybill_no: o.waybill_no, cod_amount: o.cod_amount, fee: o.payment.fee, net: o.cod_amount - o.payment.fee })) };
      } else if (fn === "captain_void_carrier_payment") {
        // The void goes through, but its first answer is lost on the way: closing the sheet reads the screen again.
        const pay = s.payments.find((x) => x.id === body.p_id);
        if (!pay.voided_at) {
          Object.assign(pay, { voided_at: now(), void_reason: body.p_reason });
          for (const o of s.orders) if (o.payment?.id === pay.id) Object.assign(o, { state: "due", payment: null });
        }
        if (!s.voidDropped) { s.voidDropped = true; return route.abort("internetdisconnected"); }
        result = { ...pay, items: [] };
      } else if (fn === "captain_record_carrier_payment") {
        // The first answer is lost on the way: the app keeps the form frozen and sends the same request again.
        if (!s.dropped) { s.dropped = true; return route.abort("internetdisconnected"); }
        const items = body.p_items.map((i) => ({ o: s.orders.find((x) => x.id === i.order_id), fee: i.fee ?? 4000 }));
        const gross = items.reduce((n, i) => n + i.o.cod_amount, 0), fees = items.reduce((n, i) => n + i.fee, 0);
        const pay = { id: "p" + (s.payments.length + 1), payment_no: 4, company_id: body.p_company, company_name: companies.find((c) => c.id === body.p_company).name, received_on: body.p_received_on,
          received_amount: body.p_received, gross_amount: gross, fees_total: fees, expected_net: gross - fees, difference: body.p_received - (gross - fees), note: body.p_note, created_at: now(), voided_at: null, void_reason: null };
        for (const i of items) Object.assign(i.o, { state: "received", payment: { id: pay.id, payment_no: pay.payment_no, received_on: pay.received_on, fee: i.fee } });
        s.payments.unshift(pay);
        result = { ...pay, items: items.map((i) => ({ order_id: i.o.id, order_no: i.o.order_no, customer_name: i.o.customer_name, waybill_no: i.o.waybill_no, cod_amount: i.o.cod_amount, fee: i.fee, net: i.o.cod_amount - i.fee })) };
      } else if (p.includes("/rpc/") && fn !== "working_orders" && fn !== "mark_notifications_read") return missing();
      return json(200, result);
    });

    const page = await context.newPage(), errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const shot = async (label, wait = 600) => { await page.waitForTimeout(wait); await page.screenshot({ path: path.join(out, name + "-" + label + ".png") }); console.log("shot", name + "-" + label); };
    const fits = async (label) => {
      const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (wide > 1) failures.push(`${name} ${label}: the page is ${wide}px wider than the screen`);
    };
    const screen = page.getByTestId("shipping-accounts-screen");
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
      // «حسابي»: one total, two balances, and the way into «الشحن والتسوية».
      await page.getByTestId("tab-account").click();
      await page.getByTestId("custody-scope-shipping").waitFor();
      await shot("01-account-two-balances"); await fits("account");
      await page.getByTestId("custody-scope-shipping").click();
      await screen.getByTestId("carrier-order-1201").waitFor();
      await shot("02-shipping-due"); await fits("due");
      if (v.full) {
        await page.mouse.wheel(0, 600); await shot("03-due-scrolled");
        await page.mouse.wheel(0, -2000);
        await screen.getByTestId("shipping-tile-in_flight").click();
        await screen.getByTestId("carrier-order-1205").waitFor(); await shot("04-in-flight");
        await screen.getByTestId("shipping-tile-received").click();
        await screen.getByTestId("carrier-order-1190").waitFor(); await shot("05-received");
        await screen.getByTestId("carrier-order-1190").click();
        await page.getByTestId("carrier-order-sheet").waitFor(); await shot("06-order-sheet");
        await page.getByTestId("carrier-order-payment").click();
        await page.getByTestId("carrier-payment-sheet").getByTestId("carrier-payment-received").waitFor(); await shot("07-payment-sheet");
        await page.getByTestId("carrier-void").click(); await page.getByTestId("carrier-void-reason").waitFor(); await shot("08-void-reason");
        // The void's answer is lost: the sheet says so and can be closed; closing reads the screen again, so the order
        // the void freed leaves «مقبوضة» and the summary counts it as not collected again.
        const paySheet = page.getByTestId("carrier-payment-sheet");
        await page.getByTestId("carrier-void-reason").fill("سُجّلت بالخطأ"); await page.getByTestId("carrier-void-confirm").click();
        await paySheet.getByText("لم يصل الرد", { exact: false }).waitFor(); await shot("08b-void-reply-lost", 300);
        await paySheet.getByRole("button", { name: "إغلاق", exact: true }).click(); await paySheet.waitFor({ state: "detached" });
        await screen.getByTestId("carrier-order-1190").waitFor({ state: "detached" });
        await screen.getByRole("button", { name: /^لم تُقبض: 5 طلبات/ }).waitFor(); await shot("08c-after-lost-void");
        // The search finds an order wherever it stands.
        await screen.getByTestId("shipping-search").fill("1205");
        await screen.getByTestId("shipping-search-note").waitFor(); await screen.getByTestId("carrier-order-1205").waitFor(); await shot("09-search");
        await screen.getByTestId("shipping-search-clear").click(); await screen.getByTestId("shipping-search-note").waitFor({ state: "detached" });
        // A phone typed in groups is searched on its digits; a parcel on its way back reads as such.
        await screen.getByTestId("shipping-search").fill("0933 0000 1205");
        await screen.getByTestId("shipping-search-note").waitFor(); await screen.getByTestId("carrier-order-1205").waitFor(); await shot("09b-search-phone");
        await screen.getByTestId("shipping-search-clear").click(); await screen.getByTestId("shipping-search-note").waitFor({ state: "detached" });
        await screen.getByTestId("shipping-search").fill("لمى");
        await screen.getByTestId("carrier-order-1207").waitFor(); await shot("09c-search-returning");
        await screen.getByTestId("shipping-search-clear").click(); await screen.getByTestId("shipping-search-note").waitFor({ state: "detached" });
        // The international form finds the phone kept in the local form; a waybill of digits with a dash is found as typed.
        await screen.getByTestId("shipping-search").fill("+963 933 0000 1205");
        await screen.getByTestId("shipping-search-note").waitFor(); await screen.getByTestId("carrier-order-1205").waitFor(); await shot("09d-search-international");
        await screen.getByTestId("shipping-search-clear").click(); await screen.getByTestId("shipping-search-note").waitFor({ state: "detached" });
        await screen.getByTestId("shipping-search").fill("100-2345");
        await screen.getByTestId("shipping-search-note").waitFor(); await screen.getByTestId("carrier-order-1206").waitFor(); await shot("09e-search-waybill");
        await screen.getByTestId("shipping-search-clear").click(); await screen.getByTestId("shipping-search-note").waitFor({ state: "detached" });
        // A disputed parcel: the notice above the lists opens «معلّمة»; marking a parcel lost and clearing it again.
        await screen.getByTestId("shipping-flagged").waitFor(); await shot("09f-flagged-notice"); await fits("flagged notice");
        await screen.getByTestId("shipping-flagged").click(); await screen.getByTestId("carrier-order-1208").waitFor(); await shot("09g-flagged-tab");
        await screen.getByTestId("shipping-tile-in_flight").click(); await screen.getByTestId("carrier-order-1205").click();
        const os = page.getByTestId("carrier-order-sheet");
        await os.getByTestId("carrier-flag").click(); await os.getByTestId("carrier-flag-note").waitFor(); await shot("09h-flag-form");
        await os.getByTestId("carrier-flag-save").click(); await os.getByText("اختر: ضائع أو متنازع عليه").waitFor(); await shot("09i-flag-errors", 300);
        await os.getByTestId("carrier-flag-kind-lost").click(); await os.getByTestId("carrier-flag-note").fill("الشركة لا تجد الطرد في فرع حلب");
        await os.getByTestId("carrier-flag-save").click(); await os.getByTestId("carrier-order-flag").waitFor(); await shot("09j-flagged-sheet", 400); await fits("flagged sheet");
        await os.getByTestId("carrier-flag-clear").click(); await os.getByTestId("carrier-flag-resolution").fill("وجدته الشركة"); await shot("09k-clear-form", 300);
        await os.getByTestId("carrier-flag-save").click(); await os.getByTestId("carrier-flag").waitFor();
        await os.getByRole("button", { name: "إغلاق", exact: true }).first().click(); await os.waitFor({ state: "detached" });
        // The statement of the companies, as PDF or Excel.
        await screen.getByTestId("shipping-export").click();
        const ex = page.getByTestId("carrier-export-sheet");
        await ex.getByTestId("carrier-export-pdf").waitFor(); await shot("09l-export-sheet"); await fits("export");
        await ex.getByRole("button", { name: "إغلاق", exact: true }).first().click(); await ex.waitFor({ state: "detached" });
        await screen.getByTestId("shipping-company-c1").click(); await screen.getByTestId("shipping-tile-due").click();
        await screen.getByTestId("carrier-order-1202").waitFor(); await shot("10-company-filter");
        // Recording a payment.
        await page.getByTestId("shipping-record").click();
        const rec = page.getByTestId("carrier-record-sheet");
        await rec.getByTestId("carrier-record-order-1201").waitFor(); await shot("11-record-empty");
        await rec.getByTestId("carrier-record-save").click(); await shot("12-record-errors", 300);
        await rec.getByTestId("carrier-record-order-1201").click(); await rec.getByTestId("carrier-record-order-1203").click();
        await rec.getByTestId("carrier-record-fee-1203").fill("3500");
        await rec.getByTestId("carrier-record-amount").fill("135000");
        await rec.getByTestId("carrier-record-match").waitFor();
        await shot("13-record-filled"); await fits("record");
        await rec.getByTestId("carrier-record-save").click();
        // The reply never arrived: everything stays as it was sent, only «تسجيل الدفعة» and closing remain.
        await rec.getByTestId("carrier-record-resend").waitFor(); await shot("13b-record-resend");
        if (await rec.getByTestId("carrier-record-amount").isEditable()) failures.push(`${name}: the amount stays editable while a resend is pending`);
        await rec.getByTestId("carrier-record-save").click();
        await rec.getByTestId("carrier-receipt").waitFor(); await shot("14-receipt");
        await rec.getByTestId("carrier-record-done").click(); await rec.waitFor({ state: "detached" });
        await shot("15-after-record", 900);
        // The payments: 50 a page, the next page added under the first where he is.
        await screen.getByTestId("shipping-company-all").click();
        await screen.getByRole("tab", { name: "الدفعات", exact: true }).click();
        const more = screen.getByTestId("shipping-payments-more");
        await more.waitFor(); await more.scrollIntoViewIfNeeded(); await shot("16-payments-more");
        await more.click(); await screen.getByTestId("carrier-payment-149").waitFor(); await more.waitFor({ state: "detached" });
        await shot("17-payments-page-2");
        // Back goes to where the screen was opened from: «حسابي» here, «الإعدادات» from the hub.
        await page.mouse.wheel(0, -20000);
        await screen.getByRole("button", { name: "رجوع إلى حسابي", exact: true }).click();
        await page.getByTestId("custody-scope-shipping").waitFor(); await shot("18-back-to-account");
        await page.getByTestId("open-hub").click();
        await page.getByRole("button",{name:"العمليات المالية",exact:true}).click();
        await page.getByTestId("hub-shipping-accounts").click();
        await screen.getByRole("button", { name: "رجوع إلى الأقسام", exact: true }).click();
        await page.getByTestId("hub-shipping-accounts").waitFor(); await shot("19-back-to-hub");
        // A hidden balance hides every amount, in the lists and in the payment being recorded.
        await page.getByTestId("tab-account").click(); await page.getByTestId("toggle-amounts").click();
        await page.getByTestId("custody-scope-shipping").click(); await screen.getByTestId("carrier-order-1202").waitFor();
        await screen.getByRole("tab", { name: "الدفعات", exact: true }).click(); await screen.getByTestId("carrier-payment-3").waitFor(); await shot("20-hidden-payments");
        await page.getByTestId("shipping-record").click();
        await rec.getByTestId("carrier-record-company-c1").click(); await rec.getByTestId("carrier-record-order-1202").click();
        // «= الصافي» would write the masked net in clear in the amount field: not offered while the balance is hidden.
        await rec.getByTestId("carrier-draft-total").waitFor();
        if (await rec.getByTestId("carrier-record-match").count()) failures.push(`${name}: «= الصافي» shows while the balance is hidden`);
        await rec.getByTestId("carrier-record-amount").fill("1"); await rec.getByTestId("carrier-record-date").fill("2026-02-30");
        await rec.getByTestId("carrier-record-save").click(); await shot("21-hidden-record-bad-date", 300);
        const leaked = await rec.evaluate((n) => /\d{1,3}(?:,\d{3})+/.test(n.innerText));
        if (leaked) failures.push(`${name}: an amount shows in the record sheet while the balance is hidden`);
        await rec.getByRole("button", { name: "إغلاق", exact: true }).first().click(); await rec.waitFor({ state: "detached" });
      }
      if (errors.length) failures.push(`${name}: page errors: ${errors.join(" | ")}`);
    } catch (e) {
      failures.push(`${name}: ${e.message.split("\n")[0]}`);
      await page.screenshot({ path: path.join(out, name + "-failure.png") }).catch(() => {});
    }
    await context.close();
  }
  await browser.close(); server.close();
  if (failures.length) { console.log("FAILURES\n" + failures.join("\n")); process.exitCode = 1; } else console.log("all variants passed");
})();
