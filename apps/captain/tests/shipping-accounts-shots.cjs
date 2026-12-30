/* The captain's account with the shipping companies on the web export, driven the way he goes through it, local fixtures only:
 * never a real account. Every answer has the shape of 20261205150000_shipping_captain_accounts (sections 5 and 6).
 * Usage: npm run export:web && node tests/shipping-accounts-shots.cjs [out-dir] [variant ...]
 * Variants (all when none is named): 390-cedar 320-cedar 390-night 360-large 390-reduced. Not part of CI. */
const { chromium } = require("playwright");
const fs = require("node:fs/promises");
const path = require("node:path");
const http = require("node:http");
const { dressPrefs } = require("./pref-steps.cjs");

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

  /** Bringing a key into view scrolls the page's fixed frame as well, which no finger can do: it is put back before a picture. */
  const settle = (page) => page.evaluate(() => { for (const e of document.querySelectorAll("div")) if (e.scrollTop && !/auto|scroll/.test(getComputedStyle(e).overflowY)) e.scrollTop = 0; });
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

    const sent = [];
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
      if (p.includes("/rpc/")) sent.push({ fn, body });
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
    const shot = async (label, wait = 600) => { await page.waitForTimeout(wait); await settle(page); await page.screenshot({ path: path.join(out, name + "-" + label + ".png") }); console.log("shot", name + "-" + label); };
    const fits = async (label) => {
      const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (wide > 1) failures.push(`${name} ${label}: the page is ${wide}px wider than the screen`);
    };
    const one = (id) => page.getByTestId(id).last(), has = async (id) => (await page.getByTestId(id).count()) > 0, calls = (rpc) => sent.filter((c) => c.fn === rpc);
    const must = (ok, say) => { if (!ok) failures.push(`${name}: ${say}`); };
    const tap = async (id, wait = 500) => { await one(id).scrollIntoViewIfNeeded().catch(() => {}); await one(id).click(); await page.waitForTimeout(wait); };
    const type = async (id, text) => { await one(id).fill(text); await page.keyboard.press("Tab"); await page.waitForTimeout(300); };
    const press = async (label, wait = 700) => { await page.getByRole("button", { name: label }).last().click(); await page.waitForTimeout(wait); };
    const back = () => press(/^رجوع/), figures = (id) => one(id).evaluate((n) => /\d{1,3}(?:,\d{3})+/.test(n.innerText));
    /** In from the tool of his shipping list, where he meets the parcels every day. */
    const enter = async () => {
      await tap("tab-orders", 900); if (await has("mode-shipping")) await tap("mode-shipping");
      await tap("shipping-lens-open", 700); await tap("open-shipping-accounts", 900); await page.getByTestId("shipping-companies").waitFor();
    };
    try {
      await page.goto(origin);
      await page.getByTestId("login-phone").waitFor({ timeout: 20000 });
      await page.getByTestId("login-phone").fill("0991234567"); await page.getByTestId("login-password").fill("fixture-password"); await page.getByTestId("login-submit").click();
      await page.getByTestId("dashboard-screen").waitFor({ timeout: 20000 });
      await dressPrefs(page, v);
      await enter(); await shot("01-account"); await fits("account");
      await tap("shipping-company-c1", 900); await page.getByTestId("carrier-order-1201").waitFor(); await shot("02-company"); await fits("company");
      if (v.full) {
        // What waits: the late ones alone, then what is still with the company.
        await tap("shipping-overdue", 700); must(await has("carrier-order-1202") && !(await has("carrier-order-1201")), "the late filter shows the late ones alone"); await shot("03-late"); await tap("shipping-overdue", 700);
        await tap("shipping-tab-in_flight", 700); await page.getByTestId("carrier-order-1205").waitFor(); await shot("04-with-the-company");
        // A parcel of it is marked lost, and the mark is taken off again.
        await tap("carrier-order-1205", 900); await page.getByTestId("carrier-order-sheet").waitFor(); await shot("05-parcel"); await fits("parcel"); await tap("carrier-flag", 700); await tap("carrier-flag-save"); must(!calls("captain_flag_carrier_order").length, "a mark needs its kind and a note"); await shot("06-mark-asks");
        await tap("carrier-flag-kind-lost"); await type("carrier-flag-note", "الشركة لا تجد الطرد في فرع حلب"); await tap("carrier-flag-save", 1000); await page.getByTestId("carrier-order-flag").waitFor(); await shot("07-marked"); await fits("marked");
        await tap("carrier-flag-edit", 700); await tap("carrier-flag-clear", 600); await type("carrier-flag-resolution", "وجدته الشركة"); await shot("08-found-again"); await tap("carrier-flag-save", 1000); must(calls("captain_clear_carrier_flag").length === 1 && !(await has("carrier-order-flag")), "the mark is off");
        await press(/^إغلاق/);
        // Its payments: one is cancelled, the answer is lost on the way, and the same press settles it without cancelling twice.
        await tap("shipping-tab-payments", 700); await tap("carrier-payment-3", 1000); await page.getByTestId("carrier-payment-sheet").waitFor(); await shot("09-payment"); await fits("payment");
        await tap("carrier-void", 700); await tap("carrier-void-confirm"); must(!calls("captain_void_carrier_payment").length, "a cancelled payment needs its reason"); await shot("10-cancel-asks-why");
        await type("carrier-void-reason", "سُجّلت بالخطأ"); await tap("carrier-void-confirm", 900); await page.getByTestId("carrier-void-lost").waitFor(); await shot("11-answer-lost"); await tap("carrier-void-confirm", 1400); await shot("12-cancelled");
        await back(); await tap("shipping-tab-due", 700); must(await has("carrier-order-1190"), "the parcel of a cancelled payment waits again"); await shot("13-waits-again"); await back();
        // The search finds a parcel wherever it stands: its number, a phone in groups or in the international form, a name, a waybill of digits with a dash.
        await tap("shipping-search-open");
        for (const [text, no, label] of [["1205", 1205, "number"], ["0933 0000 1205", 1205, "phone"], ["+963 933 0000 1205", 1205, "international"], ["لمى", 1207, "returning"], ["100-2345", 1206, "waybill"]]) { await one("shipping-search").fill(text); await page.getByTestId("carrier-order-" + no).waitFor({ timeout: 6000 }); await shot("14-search-" + label, 300); }
        await back();
        // What has a problem, and the statement as a file.
        await tap("shipping-flagged", 900); await page.getByTestId("carrier-order-1208").waitFor(); await shot("15-problems"); await fits("problems"); await press(/^إغلاق/); await tap("shipping-export", 900); await page.getByTestId("carrier-export-pdf").waitFor(); await shot("16-statement"); await fits("statement"); await back();
        // What he received is written: less than expected asks why; the first answer is lost, everything stays as sent, and the same request goes again.
        await tap("shipping-company-c1", 900); await tap("shipping-record", 1000); await page.getByTestId("carrier-record-order-1201").waitFor(); await shot("17-record"); await tap("carrier-record-save"); must(!calls("captain_record_carrier_payment").length, "a payment needs its parcels"); await shot("18-record-asks");
        await tap("carrier-record-order-1201"); await tap("carrier-record-order-1203"); await type("carrier-record-fee-1203", "3500"); await type("carrier-record-amount", "135000"); await page.getByTestId("carrier-record-match").waitFor(); await shot("19-less-than-expected"); await fits("record");
        await page.getByRole("radio", { name: "خصمت الشركة رسوماً أعلى" }).click(); await tap("carrier-record-save", 900); await page.getByTestId("carrier-record-resend").waitFor(); await shot("20-answer-lost"); must(!(await one("carrier-record-amount").isEditable()), "the amount stays as it was sent until the answer comes");
        await tap("carrier-record-save", 1200); await page.getByTestId("carrier-receipt").waitFor(); const [first, second, more] = calls("captain_record_carrier_payment").map((c) => JSON.stringify(c.body)); must(!!first && first === second && !more, "the same request twice, never a second payment"); await shot("21-recorded");
        await tap("carrier-record-done", 900); must(!(await has("carrier-order-1201")), "what was paid leaves «لم تُقبض»"); await shot("22-after"); await back();
        // The payments come fifty at a time; the next ones stand under the first.
        await tap("shipping-company-c2", 900); await tap("shipping-tab-payments", 900); await tap("shipping-payments-more", 1200); await page.getByTestId("carrier-payment-149").waitFor(); must(!(await has("shipping-payments-more")), "nothing more to read"); await shot("23-older-payments"); await back();
        // Out to the list he came from, and in again from «كل الأقسام».
        await back(); await page.getByTestId("shipping-list").waitFor(); await tap("tab-account", 900); await tap("open-hub", 900); await tap("hub-shipping-accounts", 1000); await page.getByTestId("shipping-companies").waitFor(); await back(); must(await has("hub-shipping-accounts"), "back to the sections he came from");
        // His amounts are hidden: none of them is read anywhere, nor offered in clear while a payment is written.
        await tap("tab-account", 900); await tap("toggle-amounts", 700); await enter(); must(!(await figures("shipping-accounts-screen")), "an amount shows on the account while amounts are hidden"); await shot("24-hidden");
        await tap("shipping-company-c1", 900); await tap("shipping-tab-payments", 700); must(!(await figures("shipping-company-page")), "an amount shows on the company's page while amounts are hidden"); await shot("25-hidden-payments");
        await tap("shipping-record", 1000); await tap("carrier-record-order-1202"); must(!(await has("carrier-record-match")), "the net is offered in clear while amounts are hidden"); await type("carrier-record-amount", "1"); await tap("carrier-record-day-other"); await type("carrier-record-date", "2026-02-30");
        const before = calls("captain_record_carrier_payment").length; await tap("carrier-record-save"); must(calls("captain_record_carrier_payment").length === before, "a day that does not exist is not sent"); must(!(await figures("carrier-record-sheet")), "an amount shows while a payment is written and amounts are hidden"); await shot("26-hidden-record");
      } else {
        await tap("shipping-record", 1000); await page.getByTestId("carrier-record-order-1201").waitFor(); await tap("carrier-record-order-1201"); await type("carrier-record-amount", "81000"); await shot("17-record"); await fits("record"); await back();
        await tap("shipping-tab-payments", 700); await tap("carrier-payment-3", 1000); await shot("09-payment"); await fits("payment"); await back(); await back(); await tap("shipping-flagged", 900); await shot("15-problems"); await fits("problems");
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
