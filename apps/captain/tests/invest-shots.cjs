/* Evidence screenshots (and a short recording) of «إيداعات المحفظة» on the web export, local fixtures only: never a
 * real account. Every answer has the shape of docs/investment/server-contract.md section 4.
 * Usage: npm run export:web && node tests/invest-shots.cjs [out-dir] [variant ...]
 * Variants (all when none is named): 390-cedar 360-cedar 390-coast 360-coast 390-night 360-night 360-large
 * 390-reduced 360-dense 390-comfortable motion. Not part of CI.
 * `motion` saves frames through the confirmation; INVEST_VIDEO=1 also records it (needs Playwright's own ffmpeg build). */
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const http = require("node:http");
const variants = {
  "390-cedar": { width: 390, theme: "cedar", full: true },
  "360-cedar": { width: 360, theme: "cedar", full: true },
  "390-coast": { width: 390, theme: "coast" },
  "360-coast": { width: 360, theme: "coast" },
  "390-night": { width: 390, theme: "night", full: true },
  "360-night": { width: 360, theme: "night" },
  "360-large": { width: 360, theme: "cedar", font: "large", full: true },
  "390-reduced": { width: 390, theme: "cedar", reduced: true },
  "360-dense": { width: 360, theme: "cedar", density: "مكثّفة (4 طلبات)", listOnly: true },
  "390-comfortable": { width: 390, theme: "cedar", density: "مريحة (طلبان)", listOnly: true },
  // Motion on: frames through the way back to the list and a recording of the whole confirmation.
  motion: { width: 390, theme: "cedar", motion: true },
};

(async () => {
  const dist = path.resolve(__dirname, "../dist/web");
  const out = path.resolve(process.argv[2] || path.join(__dirname, "../test-results/invest"));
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
    const dep = (no, who, amount, extra = {}) => ({ id: "dep-" + no, deposit_no: no, status: "pending", amount, revision: 1, created_at: ago(0.01 * (40 - no)), name: who, phone: "09330000" + no, area: "المزة", ...extra });
    const ledger = [
      { seq: 10, at: now(), kind: "invest_deposit_reversal", title: "تصحيح إيداع محفظة", amount: -120000, currency: "ل.س", direction: "out", before: 620000, after: 500000, source: "live", status: "posted", invest_deposit_id: "dep-20", deposit_no: 20, party: "دانا الخطيب" },
      { seq: 11, at: now(), kind: "collection", title: "تحصيل طلب", amount: 100000, currency: "ل.س", direction: "in", before: 500000, after: 600000, source: "live", status: "posted", order_no: 1235, party: "سارة أحمد" },
      { seq: 12, at: now(), kind: "pickup_payout", title: "صرف طلب قبض", amount: -50000, currency: "ل.س", direction: "out", before: 600000, after: 550000, source: "live", status: "posted", request_no: 4, party: "ميرا", fee: 2000, net: 48000 },
      { seq: 13, at: now(), kind: "admin_payment", title: "تسديد للإدارة", amount: -200000, currency: "ل.س", direction: "out", before: 550000, after: 350000, source: "live", status: "posted", party: "الإدارة" },
    ];
    const s = {
      custody: 350000, confirms: 0, down: false, missing: false, ledger,
      overview: { currency: "ل.س", balance: 350000, peer_available: 350000, peer_reserved: 0, as_of: now(), from: "2026-12-03", to: "2026-12-03", opening: 620000, closing: 350000,
        flow: { count: 4, in: 100000, out: 370000, net: -270000 }, orders: { count: 1, value: 100000, collected: 100000 }, pickups: { count: 1, deducted: 50000, net: 48000, fees: 2000 },
        payments: { count: 1, total: 200000 }, wages: { delivery: 5000, pickup: 2000, paid: null }, adjustments: { count: 0, total: 0 }, invest_deposits: { count: 0, total: -120000 },
        days: [{ day: "2026-12-03", delivered: 1 }], recent: ledger.slice().reverse(), backfilled_until: null },
      rows: [
        dep(31, "ريم العلي", 200000, { phone: "0933123456", note: "بعد الخامسة مساءً، البناء خلف الصيدلية" }),
        dep(32, "هبة عمر", 150000, { area: "كفرسوسة", revision: 2, meanwhile: "edit" }),
        dep(33, "نور الهدى بنت عبد الرحمن الأيوبي الدمشقي", 1250000.5, { area: "مشروع دمر، الجزيرة السابعة" }),
        dep(34, "رنا يوسف", 75000, { area: "الميدان" }),
        dep(37, "سلمى خليل", 50000, { lose: "offline" }),
        { ...dep(20, "دانا الخطيب", 120000), status: "confirmed", revision: 3, received: 120000, custody_before: 100000, custody_after: 220000, confirmed_at: ago(2), reversed: true, touched: 1 },
        { ...dep(18, "ميس حداد", 60000), status: "cancelled", revision: 2, touched: 2 },
      ],
    };
    const context = await browser.newContext({ viewport: { width: v.width, height: 800 }, timezoneId: "Asia/Damascus", deviceScaleFactor: 2, serviceWorkers: "block",
      reducedMotion: v.reduced ? "reduce" : "no-preference", ...(v.motion && process.env.INVEST_VIDEO === "1" ? { recordVideo: { dir: path.join(out, "video"), size: { width: v.width, height: 800 } } } : {}) });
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
      const refuse = (message, code = "P0001") => json(400, { code, message, details: null, hint: null });
      const fn = p.split("/").pop();
      let result = [];
      if (p === "/functions/v1/app-diagnostics") return json(202, { accepted: true });
      if (p.endsWith("/token")) result = { access_token: "eyJhbGciOiJIUzI1NiJ9." + Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600, sub: "u1" })).toString("base64url") + ".s", token_type: "bearer",
        expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: "r", user: { id: "u1", aud: "authenticated", role: "authenticated", email: "u1@captain.local", app_metadata: {}, user_metadata: {}, created_at: now() } };
      else if (fn === "subscription_access") result = { schema: 1, allowed: true, configured: true, checked_at: now(), expires_at: new Date(Date.now() + 864e5).toISOString(), reason: "active" };
      else if (fn === "captains") result = { id: "captain1", auth_user_id: "u1", name: "محمد التجريبي", active: true, warehouse_id: "w1" };
      else if (fn === "settings") result = Object.entries({ currency: "ل.س", business_name: "NatureCare", phone_country: "963" }).map(([key, value]) => ({ key, value }));
      else if (fn === "captain_balances") result = { balance: s.custody, delivered_count: 1, delivered_total: 100000, paid_total: 200000, fees_total: 2000 };
      else if (fn === "notifications") result = s.missing ? [] : [{ id: "n-invest", kind: "invest_deposit", level: "info", title: "طلب إيداع محفظة NC-DEP-31",
        body: "استلام 200,000 ل.س من ريم العلي. لا يُضاف الرصيد قبل تأكيدك للاستلام.", created_at: now(), read_by: [] }];
      else if (fn === "captain_workbench") result = { incoming: [], outgoing: [], edits: [] };
      else if (fn === "captain_withdrawals") result = { custody: s.custody, fees_total: 2000, open: [], done: [] };
      else if (fn === "captain_operations") result = { now: now(), followups: [], revisions: [], decisions: [], settings: {}, areas: [{ id: "a1", name: "المزة", province: "دمشق" }], provinces: [] };
      else if (fn === "captain_pickups") result = { custody: s.custody, currency: "ل.س", counts: {}, total: 0, rows: [] };
      else if (fn === "captain_account_overview") result = s.overview;
      else if (fn === "captain_custody_log") {
        const f = s.ledger.filter((r) => (!body.p_kind || r.kind === body.p_kind) && (!body.p_direction || (body.p_direction === "in" ? r.amount > 0 : r.amount < 0)));
        const tot = (list) => ({ count: list.length, in: list.filter((r) => r.amount > 0).reduce((n, r) => n + r.amount, 0), out: -list.filter((r) => r.amount < 0).reduce((n, r) => n + r.amount, 0), net: list.reduce((n, r) => n + r.amount, 0) });
        result = { currency: "ل.س", from: body.p_from, to: body.p_to, as_of: now(), current: true, opening: s.overview.opening, closing: s.overview.closing, day: tot(s.ledger), filtered: tot(f), rows: body.p_desc ? f.slice().reverse() : f };
      } else if (fn === "captain_custody_entry") { const e = s.ledger.find((r) => r.seq === body.p_seq); result = { ...e, why: e.why || "تغيّرت عهدتك.", reference: "NC-C-" + body.p_seq, backfilled: false }; }
      else if (fn === "captain_round_preview") result = { captain: "محمد التجريبي", from: now(), to: now(), currency: "ل.س", last_seq: s.ledger.at(-1).seq, delivered: [], postponed: [], returns: [],
        money: { opening: s.overview.opening, collections: 100000, pickups: 50000, payments: 200000, adjustments: 0, invest_deposits: s.overview.invest_deposits.total, closing: s.overview.closing },
        wages: { orders: 0, pickups: 0, gifts: 0, exchanges: 0, incentives: 0, total: 0, sham: 0 },
        cash: { custody: s.overview.closing, handed: 0, given: 0, held: s.overview.closing, sham: 0, pocket: s.overview.closing, own: 0, shipping: 0, shipping_held: 0 },
        operations: s.ledger.slice().reverse(), operations_count: s.ledger.length, previous: null };
      else if (fn === "captain_rounds") result = [];
      else if (/^captain_(invest_deposits|confirm_invest_deposit|decline_invest_deposit)$/.test(fn)) {
        if (s.missing) return missing();
        if (s.down) return route.abort("failed");
        if (s.slow) await new Promise((r) => setTimeout(r, s.slow));
        const labels = { pending: "بانتظار الاستلام", confirmed: "تم الاستلام", declined: "تعذّر الاستلام", cancelled: "أُلغي الطلب" };
        const rowOf = (d) => ({ id: d.id, deposit_no: d.deposit_no, reference: "NC-DEP-" + d.deposit_no, status: d.status, status_label: labels[d.status], amount: d.amount, currency: "ل.س", revision: d.revision,
          created_at: d.created_at, name: d.name, phone: d.phone, area: d.area, note: d.note ?? null, received: d.received ?? null, difference_reason: d.difference_reason ?? null,
          custody_before: d.custody_before ?? null, custody_after: d.custody_after ?? null, confirmed_at: d.confirmed_at ?? null, decline_reason: d.decline_reason ?? null, reversed: !!d.reversed });
        if (fn === "captain_invest_deposits") {
          const open = (body.p_state ?? "open") === "open";
          const shown = s.rows.filter((d) => (d.status === "pending") === open).sort((x, y) => (open ? y.deposit_no - x.deposit_no : (y.touched || 0) - (x.touched || 0)));
          result = { custody: s.custody, currency: "ل.س", counts: { open: s.rows.filter((d) => d.status === "pending").length, done: s.rows.filter((d) => d.status !== "pending").length },
            total: shown.length, offset: body.p_offset || 0, rows: shown.map(rowOf) };
        } else {
          const d = s.rows.find((x) => x.id === body.p_id);
          if (!d) return refuse("طلب الإيداع غير موجود");
          if (fn === "captain_confirm_invest_deposit") {
            if (d.status !== "confirmed") {
              if (d.meanwhile === "edit") { d.meanwhile = null; d.revision++; d.amount = 180000; }
              if (d.status !== "pending" || d.revision !== body.p_revision) return refuse("تغيّر طلب الإيداع. حدّث القائمة.", "NC409");
              const got = Number(body.p_received), why = String(body.p_reason ?? "").trim() || null;
              if (got !== d.amount && !why) return refuse("اكتب سبب اختلاف المبلغ المستلم عن المطلوب");
              Object.assign(d, { status: "confirmed", received: got, difference_reason: got !== d.amount ? why : null, custody_before: s.custody, custody_after: s.custody + got, confirmed_at: now(), revision: d.revision + 1, touched: Date.now() });
              s.custody += got; s.confirms++;
              const seq = s.ledger.at(-1).seq + 1, o = s.overview;
              s.ledger = [...s.ledger, { seq, at: now(), kind: "invest_deposit", title: "استلام إيداع محفظة", amount: got, currency: "ل.س", direction: "in", before: d.custody_before, after: d.custody_after, source: "live", status: "posted",
                invest_deposit_id: d.id, deposit_no: d.deposit_no, party: d.name, why: "تغيّرت عهدتك +" + got.toLocaleString("en-US") + " ل.س: إيداع محفظة NC-DEP-" + d.deposit_no + " · " + d.name + "." }];
              s.overview = { ...o, balance: s.custody, closing: s.custody, peer_available: s.custody, flow: { count: o.flow.count + 1, in: o.flow.in + got, out: o.flow.out, net: o.flow.net + got },
                invest_deposits: { count: o.invest_deposits.count + 1, total: o.invest_deposits.total + got }, recent: s.ledger.slice().reverse() };
              if (d.lose) { if (d.lose === "offline") s.down = true; d.lose = false; return route.abort("failed"); }
            }
            result = { id: d.id, deposit_no: d.deposit_no, reference: "NC-DEP-" + d.deposit_no, name: d.name, requested: d.amount, received: d.received, difference: d.received - d.amount,
              difference_reason: d.difference_reason ?? null, currency: "ل.س", custody_before: d.custody_before, custody_after: d.custody_after, confirmed_at: d.confirmed_at };
          } else {
            if (d.status !== "declined") {
              if (d.status !== "pending" || d.revision !== body.p_revision) return refuse("تغيّر طلب الإيداع. حدّث القائمة.", "NC409");
              Object.assign(d, { status: "declined", decline_reason: String(body.p_reason || "").trim(), revision: d.revision + 1, touched: Date.now() });
            }
            result = rowOf(d);
          }
        }
      } else if (p.includes("/rpc/") && fn !== "working_orders" && fn !== "mark_notifications_read") return missing();
      return json(200, result);
    });

    const page = await context.newPage(), errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const shot = async (label, wait = 500) => { await page.waitForTimeout(wait); await page.screenshot({ path: path.join(out, name + "-" + label + ".png") }); console.log("shot", name + "-" + label); };
    const inv = page.getByTestId("invest-deposits-screen"), one = page.getByTestId("invest-page"), receipt = page.getByTestId("invest-receipt");
    // A deposit is a page of its own: he says what he counted, then holds the button.
    const take = async (no, full = true) => { await inv.getByTestId("invest-task-" + no).click(); await one.waitFor(); if (full) await one.getByTestId("invest-full").click(); };
    const hold = async () => { await one.getByTestId("invest-confirm").click({ delay: 3250 }); };
    const leaveReceipt = async () => { await page.getByTestId("invest-done").click(); await receipt.waitFor({ state: "detached" }); };
    const backToList = async () => { await page.getByRole("button", { name: "رجوع إلى إيداعات المحفظة", exact: true }).last().click(); await one.waitFor({ state: "detached" }); };
    const refreshApp = async () => { await page.getByTestId("open-hub").click(); await page.getByRole("button", { name: "تحديث البيانات", exact: true }).click(); await page.waitForTimeout(700); await page.getByTestId("tab-account").click(); };
    const deposits = async () => { await page.getByTestId("tab-account").click(); await page.getByTestId("quick-invest-deposits").click(); };
    // No horizontal overflow and no clipped label at this width: the page never scrolls sideways.
    const fits = async (label) => {
      const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (wide > 1) failures.push(`${name} ${label}: the page is ${wide}px wider than the screen`);
    };
    try {
      await page.goto(origin);
      await page.getByTestId("login-phone").waitFor({ timeout: 20000 });
      await page.getByTestId("login-phone").fill("0991234567"); await page.getByTestId("login-password").fill("fixture-password"); await page.getByTestId("login-submit").click();
      await page.getByTestId("dashboard-screen").waitFor({ timeout: 20000 });
      // The look of this run, through the app's own preferences.
      if (v.theme !== "cedar" || v.font || v.density) {
        await page.getByTestId("tab-account").click();
        await page.getByTestId("account-preferences").click();
        await page.getByTestId("pref-sections").waitFor();
        if (v.theme !== "cedar") await page.getByTestId("theme-" + v.theme).click();
        if (v.font) await page.getByRole("radio", { name: "حجم النص كبير", exact: true }).click();
        if (v.density) { await page.getByTestId("pref-sections").getByRole("radio", { name: /^البطاقات/ }).click(); await page.getByRole("radio", { name: v.density, exact: true }).click(); }
        await page.getByTestId("changes-bar").getByRole("button", { name: "مراجعة التغييرات", exact: true }).click();
        await page.getByTestId("prefs-review-apply").click();
        await page.getByTestId("prefs-review").waitFor({ state: "detached" });
        await page.getByRole("button", { name: /^رجوع إلى / }).first().click();
        await page.getByTestId("pref-sections").waitFor({ state: "detached" });
        await page.getByTestId("tab-home").click();
      }
      if (v.listOnly) {
        await deposits();
        await inv.getByTestId("invest-task-31").waitFor();
        await shot("01-list"); await fits("list");
        await inv.getByTestId("invest-task-31").scrollIntoViewIfNeeded();
        await page.mouse.wheel(0, 500); await shot("02-list-scrolled");
        await context.close();
        continue;
      }
      if (v.motion) {
        // The whole confirmation with motion on: the page, the hold, the receipt, then the way back to a list without the line.
        await deposits();
        await inv.getByTestId("invest-task-31").waitFor();
        await page.waitForTimeout(900);
        await take(31);
        await page.waitForTimeout(600);
        const box = await one.getByTestId("invest-confirm").boundingBox();
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.down();
        await page.waitForTimeout(1500); await page.screenshot({ path: path.join(out, "motion-01-holding.png") });
        await page.waitForTimeout(1750);
        s.slow = 900;
        await page.mouse.up();
        await page.waitForTimeout(350); await page.screenshot({ path: path.join(out, "motion-02-waiting.png") });
        s.slow = 0;
        await receipt.waitFor();
        await page.waitForTimeout(120); await page.screenshot({ path: path.join(out, "motion-03-receipt-arriving.png") });
        await page.waitForTimeout(900); await page.screenshot({ path: path.join(out, "motion-04-receipt.png") });
        await page.getByTestId("invest-done").click();
        const frames = [];
        const t0 = Date.now();
        for (let i = 0; i < 12; i++) { frames.push([Date.now() - t0, await page.screenshot()]); }
        let n = 0;
        for (const [at, png] of frames) { n++; await fs.writeFile(path.join(out, `motion-05-back-${String(n).padStart(2, "0")}-${at}ms.png`), png); }
        console.log("motion frames", frames.length, "over", frames.at(-1)[0], "ms");
        assert.equal(await inv.getByTestId("invest-task-31").count(), 0);
        await page.screenshot({ path: path.join(out, "motion-06-settled.png") });
        // While the reason is being recorded the button says so.
        await take(34, false);
        await one.getByTestId("invest-decline").click();
        const step = page.getByTestId("invest-decline-step");
        await step.getByRole("radio", { name: "طلبت تأجيل الموعد", exact: true }).click();
        s.slow = 1500;
        await step.getByTestId("invest-decline-confirm").click();
        await page.waitForTimeout(500); await page.screenshot({ path: path.join(out, "motion-07-decline-waiting.png") });
        s.slow = 0;
        await page.getByTestId("invest-declined").waitFor();
        await page.waitForTimeout(400);
        await page.getByTestId("invest-done").click();
        await page.waitForTimeout(700);
        const video = page.video();
        await context.close();
        if (video) { const file = await video.path(); await fs.rename(file, path.join(out, "motion-confirm-and-decline.webm")).catch(() => {}); console.log("video", "motion-confirm-and-decline.webm"); }
        continue;
      }

      // ───── The ways in ─────
      await page.getByTestId("tab-account").click();
      await page.getByTestId("quick-invest-deposits").scrollIntoViewIfNeeded();
      await shot("02-account", 900); await fits("account");
      if (v.full) {
        await page.getByTestId("open-hub").click();
        await page.getByTestId("hub-invest-deposits").scrollIntoViewIfNeeded();
        await shot("03-hub-entry");
        await page.getByTestId("tab-account").click();
        await page.getByTestId("notifications-button").click();
        await page.getByTestId("sheet-panel").getByRole("button", { name: "إيداعات", exact: true }).click();
        await page.getByTestId("sheet-panel").getByRole("button", { name: "طلب إيداع محفظة NC-DEP-31", exact: true }).click();
        await shot("04-notification");
        await page.getByTestId("sheet-panel").getByRole("button", { name: "عرض إيداعات المحفظة", exact: true }).click();
      } else await page.getByTestId("quick-invest-deposits").click();

      // ───── The list ─────
      await inv.getByTestId("invest-task-31").waitFor();
      await shot("05-list", 900); await fits("list");

      // ───── Equal amount: the page, the receipt, custody up ─────
      await take(31, false);
      await shot("06-page"); await fits("page");
      await one.getByTestId("invest-full").click();
      await shot("07-review"); await fits("review");
      if (v.full) { await one.getByTestId("invest-flow").scrollIntoViewIfNeeded(); await shot("08-review-scrolled"); }
      await hold();
      await receipt.waitFor();
      await shot("09-receipt", 900); await fits("receipt");
      if (v.full) { await receipt.getByTestId("invest-receipt-copy").scrollIntoViewIfNeeded(); await shot("10-receipt-scrolled"); }
      await leaveReceipt();

      // ───── The console edits the request while he confirms, then he takes less ─────
      await take(32);
      await hold();
      await one.getByTestId("invest-refusal").waitFor();
      await shot("12-stale-changed"); await fits("stale");
      await one.getByTestId("invest-reviewed").click();
      await one.getByTestId("invest-part").click();
      await one.getByTestId("invest-received-input").fill("170000");
      await shot("13-difference-needs-reason");
      await one.getByTestId("invest-difference-other").click();
      await one.getByTestId("invest-difference-reason").fill("دفعت 170 ألفاً وتكمل الباقي لاحقاً");
      await one.getByTestId("invest-difference").scrollIntoViewIfNeeded();
      await shot("14-difference-with-reason"); await fits("difference");
      if (v.full) {
        await one.getByTestId("invest-received-input").fill("0"); await shot("15-amount-error");
        // Above the request: stopped in the field, before anything is sent.
        await one.getByTestId("invest-received-input").fill("250000"); await one.getByTestId("invest-received-input").blur();
        await one.getByTestId("invest-missing").waitFor(); await shot("15b-above-request");
        await one.getByTestId("invest-received-input").fill("170000");
      }
      await hold();
      await receipt.waitFor();
      await shot("16-receipt-difference", 900);
      await leaveReceipt();

      // ───── «لم أستلم المبلغ» ─────
      await take(34, false);
      await one.getByTestId("invest-decline").click();
      const step = page.getByTestId("invest-decline-step");
      await step.waitFor();
      await shot("17-decline-empty"); await fits("decline");
      await step.getByRole("radio", { name: "لم تردّ على الاتصال", exact: true }).click();
      await shot("18-decline-reason");
      await step.getByTestId("invest-decline-confirm").click();
      await page.getByTestId("invest-declined").waitFor();
      await shot("19-declined");
      await page.getByTestId("invest-done").click();
      await page.getByTestId("invest-declined").waitFor({ state: "detached" });

      // ───── A lost answer, with the connection gone ─────
      await take(37);
      await hold();
      await one.getByTestId("invest-retry").waitFor();
      await shot("20-lost-reply"); await fits("lost reply");
      s.down = false;
      await one.getByTestId("invest-retry").click();
      await receipt.waitFor();
      await leaveReceipt();
      assert.equal(s.confirms, 3, "three receipts recorded, each once");

      // ───── What is left: a long name and a large amount with cents; then the finished list ─────
      await shot("21-list-after");
      if (v.full) {
        await take(33);
        await shot("22-review-long-name"); await fits("long name");
        await backToList();
      }
      await inv.getByTestId("invest-tab-done").click();
      await inv.getByTestId("invest-done-31").waitFor();
      await shot("23-done-list", 900); await fits("done list");
      await inv.getByTestId("invest-done-20").click();
      await page.getByTestId("invest-receipt-reversed").waitFor();
      await shot("25-receipt-reversed");
      await page.getByRole("button", { name: "رجوع إلى إيداعات المحفظة", exact: true }).last().click();
      await page.getByTestId("invest-receipt-reversed").waitFor({ state: "detached" });
      if (v.full) {
        await inv.getByTestId("invest-done-18").click();
        await one.waitFor();
        await shot("26-cancelled-details");
        await backToList();
        // A refresh that fails keeps the list and says so above it.
        s.down = true;
        await inv.getByTestId("invest-tab-open").click();
        await inv.getByTestId("invest-refresh-error").waitFor();
        await shot("27-refresh-failed");
        s.down = false;
        await inv.getByTestId("invest-refresh-error").getByRole("button", { name: /^أعد المحاولة/ }).click();
        await inv.getByTestId("invest-refresh-error").waitFor({ state: "detached" });

        // ───── The money views ─────
        await page.getByTestId("tab-account").click();
        await page.getByTestId("how-formed").click();
        await page.getByTestId("how-waterfall").waitFor();
        await shot("29-finance-how", 900); await fits("how it was counted");
        await page.getByRole("button", { name: "إغلاق", exact: true }).last().click();
        await page.getByTestId("how-waterfall").waitFor({ state: "detached" });
        await page.getByTestId("ledger-all").click();
        await page.getByTestId("ledger-row-14").scrollIntoViewIfNeeded();
        await shot("30-ledger"); await fits("ledger");
        await page.getByTestId("ledger-row-14").click();
        await page.getByTestId("entry-receipt").waitFor();
        await shot("31-ledger-entry");
        await page.getByRole("button", { name: "إغلاق", exact: true }).last().click();
        await page.getByRole("button", { name: "رجوع إلى حسابي", exact: true }).click();
        await page.getByTestId("close-round").click();
        await page.getByTestId("round-money").scrollIntoViewIfNeeded();
        await shot("32-round-money");
        await page.getByRole("button", { name: "رجوع إلى حسابي", exact: true }).click();

        // ───── Empty, no connection, and a server without the section ─────
        s.rows = s.rows.filter((d) => d.status !== "pending");
        await deposits();
        await inv.getByTestId("invest-empty").waitFor();
        await shot("33-empty");
        await page.getByRole("button", { name: "رجوع إلى حسابي", exact: true }).click();
        s.down = true;
        // The app keeps the last page; a fresh visit with no connection shows it with the failure above it.
        await deposits();
        await inv.getByTestId("invest-refresh-error").waitFor();
        await shot("34-offline-visit");
        await inv.getByTestId("invest-tab-done").click();
        await inv.getByTestId("invest-load-error").waitFor();
        await shot("35-load-error");
        s.down = false;
        await inv.getByTestId("invest-load-error").getByRole("button", { name: /^أعد المحاولة/ }).click();
        await inv.getByTestId("invest-done-31").waitFor();
        await page.getByRole("button", { name: "رجوع إلى حسابي", exact: true }).click();
        // Let the account's own re-read (asked for by the screen) finish before the server "loses" the section.
        await page.waitForTimeout(1200);
        await page.getByTestId("quick-invest-deposits").waitFor({ timeout: 8000 }).catch(() => { throw new Error("the way in is gone before the section went missing"); });
        s.missing = true;
        await deposits();
        await inv.getByTestId("invest-unavailable").waitFor();
        await shot("36-older-server");
        await page.getByRole("button", { name: "رجوع إلى حسابي", exact: true }).click();
        await refreshApp();
        await page.waitForTimeout(600);
        assert.equal(await page.getByTestId("quick-invest-deposits").count(), 0, "a server without the section shows no way in");
        await shot("37-account-without-section");
      }
      if (errors.length) failures.push(name + ": page errors: " + errors.join(" | "));
    } catch (e) {
      failures.push(name + ": " + String(e.message || e).split("\n")[0]);
      await page.screenshot({ path: path.join(out, name + "-FAILED.png") }).catch(() => {});
    }
    await context.close().catch(() => {});
  }
  await browser.close();
  server.close();
  if (failures.length) { console.log("FAILURES\n" + failures.join("\n")); process.exit(1); }
  console.log("DONE invest shots:", wanted.join(", "));
})();
