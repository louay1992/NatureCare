/* Evidence screenshots of «تسجيل دفعة» on the web export, local fixtures only: never a real account. Every answer has
 * the shape of captain_payment_requests / captain_payment_request_submit / _cancel and the photo intent and confirm
 * (supabase/migrations/20261206150000_captain_payment_requests.sql).
 * Usage: npm run export:web && node tests/payment-shots.cjs [out-dir] [variant ...]
 * Variants (all when none is named): 390-cedar 320-large 390-night 390-reduced. Not part of CI. */
const { chromium } = require("playwright");
const fs = require("node:fs/promises");
const path = require("node:path");
const http = require("node:http");

const variants = {
  "390-cedar": { width: 390, theme: "cedar", full: true },
  "320-large": { width: 320, theme: "cedar", font: "large" },
  "390-night": { width: 390, theme: "night" },
  "390-reduced": { width: 390, theme: "cedar", reduced: true },
};
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

(async () => {
  const dist = path.resolve(__dirname, "../dist/web");
  const out = path.resolve(process.argv[2] || path.join(__dirname, "../test-results/payment-requests"));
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
  const browser = await chromium.launch({ headless: true, ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH } : {}) });
  const now = () => new Date().toISOString(), ago = (h) => new Date(Date.now() - h * 36e5).toISOString();
  const failures = [];

  for (const name of wanted) {
    const v = variants[name];
    if (!v) { console.log("unknown variant", name); continue; }
    const labels = { cash: "دفعة نقدية", postal: "حوالة بريدية", shamcash: "تحويل شام كاش" };
    const s = {
      total: 250000, proofs: {}, calls: [],
      rows: [
        { id: "q3", request_no: 3, kind: "expense", method: null, label: "مصاريف عمل", amount: 12000, scope: "delivery", note: "وقود للسيارة لجولة المزة", status: "pending", created_at: ago(2) },
        { id: "q2", request_no: 2, kind: "transfer", method: "postal", label: "حوالة بريدية", amount: 50000, scope: "delivery", note: null, status: "rejected", reason: "المبلغ في الإيصال لا يطابق المبلغ المسجّل", created_at: ago(30), decided_at: ago(26),
          proof: { id: "p2", bucket: "captain-payment-proofs", path: "c/p2", mime_type: "image/png" } },
        { id: "q1", request_no: 1, kind: "transfer", method: "cash", label: "دفعة نقدية", amount: 100000, scope: "delivery", note: "سلّمتها لموظف المستودع", status: "approved", created_at: ago(72), decided_at: ago(70) },
      ],
    };
    const pending = () => s.rows.filter((r) => r.status === "pending").reduce((n, r) => n + r.amount, 0);
    const context = await browser.newContext({ viewport: { width: v.width, height: 800 }, timezoneId: "Asia/Damascus", deviceScaleFactor: 2, serviceWorkers: "block", reducedMotion: v.reduced ? "reduce" : "no-preference" });
    await context.routeWebSocket("**/*", (ws) => ws.close());
    await context.route("**/*", async (route) => {
      const req = route.request(), u = new URL(req.url());
      if (u.origin === origin) return route.continue();
      if (!u.hostname.endsWith(".supabase.co")) return route.abort();
      const p = u.pathname; let body = {}; try { body = req.postDataJSON?.() || {}; } catch { body = {}; }
      const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
      if (req.method() === "OPTIONS") return route.fulfill({ status: 200, headers: cors });
      const json = (status, value) => route.fulfill({ status, contentType: "application/json", headers: cors, body: JSON.stringify(value) });
      const refuse = (message) => json(400, { code: "P0001", message, details: null, hint: null });
      const fn = p.split("/").pop();
      let result = [];
      if (p.startsWith("/storage/v1/object/")) return json(200, { Key: p, Id: "x" });
      if (p === "/functions/v1/app-diagnostics") return json(202, { accepted: true });
      if (p.endsWith("/token")) result = { access_token: "eyJhbGciOiJIUzI1NiJ9." + Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600, sub: "u1" })).toString("base64url") + ".s", token_type: "bearer",
        expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: "r", user: { id: "u1", aud: "authenticated", role: "authenticated", email: "u1@captain.local", app_metadata: {}, user_metadata: {}, created_at: now() } };
      else if (fn === "subscription_access") result = { schema: 1, allowed: true, configured: true, checked_at: now(), expires_at: new Date(Date.now() + 864e5).toISOString(), reason: "active" };
      else if (fn === "captains") result = { id: "captain1", auth_user_id: "u1", name: "محمد التجريبي", active: true, warehouse_id: "w1" };
      else if (fn === "settings") result = Object.entries({ currency: "ل.س", business_name: "NatureCare", phone_country: "963" }).map(([key, value]) => ({ key, value }));
      else if (fn === "captain_balances") result = { balance: s.total, delivered_count: 3, delivered_total: 350000, paid_total: 100000, fees_total: 0 };
      else if (fn === "captain_workbench") result = { incoming: [], outgoing: [], edits: [] };
      else if (fn === "captain_withdrawals") result = { custody: s.total, fees_total: 0, open: [], done: [] };
      else if (fn === "captain_operations") result = { now: now(), followups: [], revisions: [], decisions: [], settings: {}, areas: [], provinces: [] };
      else if (fn === "captain_pickups") result = { custody: s.total, currency: "ل.س", counts: {}, total: 0, rows: [] };
      else if (fn === "captain_account_overview") result = { currency: "ل.س", balance: s.total, peer_available: s.total, peer_reserved: 0, as_of: now(), from: "2026-12-06", to: "2026-12-06", opening: s.total, closing: s.total,
        flow: { count: 0, in: 0, out: 0, net: 0 }, orders: { count: 0, value: 0, collected: 0 }, pickups: { count: 0, deducted: 0, net: 0, fees: 0 }, payments: { count: 0, total: 0 },
        wages: { delivery: 0, pickup: 0, paid: null }, adjustments: { count: 0, total: 0 }, days: [], recent: [], backfilled_until: null };
      else if (fn === "captain_payment_requests") result = { balance: { total: s.total, shipping: 0, delivery: s.total, pending: pending() }, rows: s.rows };
      else if (fn === "captain_payment_proof_intent") { const id = "p-" + body.p_request; s.proofs[id] = body; result = { id, bucket: "captain-payment-proofs", path: "captain1/" + id, confirmed: false }; }
      else if (fn === "captain_payment_proof_confirm") result = { id: body.p_id, bucket: "captain-payment-proofs", path: "captain1/" + body.p_id, mime_type: "image/png", created_at: now() };
      else if (fn === "captain_payment_request_submit") {
        s.calls.push(body);
        const known = s.rows.find((r) => r.id === body.p_id);
        if (known) result = known;
        else {
          if (Number(body.p_amount) + pending() > s.total) return refuse("المبلغ يتجاوز ما بقي عليك بعد الطلبات قيد التأكيد");
          const no = Math.max(...s.rows.map((r) => r.request_no)) + 1;
          const row = { id: body.p_id, request_no: no, kind: body.p_kind, method: body.p_method, label: body.p_kind === "expense" ? "مصاريف عمل" : labels[body.p_method], amount: Number(body.p_amount), scope: body.p_scope,
            note: body.p_note, status: "pending", created_at: now(), proof: body.p_proof ? { id: body.p_proof, bucket: "captain-payment-proofs", path: "captain1/" + body.p_proof, mime_type: "image/png" } : null };
          s.rows.unshift(row); result = row;
        }
      } else if (fn === "captain_payment_request_cancel") { const r = s.rows.find((x) => x.id === body.p_id); r.status = "cancelled"; r.decided_at = now(); result = r; }
      else if (p.includes("/rpc/") && fn !== "working_orders" && fn !== "mark_notifications_read") return json(404, { code: "PGRST202", message: "Could not find the function" });
      return json(200, result);
    });

    const page = await context.newPage(), errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const shot = async (label, wait = 500) => { await page.waitForTimeout(wait); await page.screenshot({ path: path.join(out, name + "-" + label + ".png"), fullPage: false }); console.log("shot", name + "-" + label); };
    const fits = async (label) => {
      const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (wide > 1) failures.push(`${name} ${label}: the page is ${wide}px wider than the screen`);
    };
    const screen = page.getByTestId("payment-requests-screen");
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
      // Entry: «حسابي» → «سدّد للإدارة».
      await page.getByTestId("tab-account").click();
      await page.getByTestId("quick-payment-request").waitFor();
      if (v.full) await shot("01-account-entry", 800);
      await page.getByTestId("quick-payment-request").click();
      await screen.getByTestId("payment-request-form").waitFor();
      await shot("02-form"); await fits("form");
      // Sham Cash without a photo or an amount: the missing pieces are named.
      await screen.getByTestId("payment-method-shamcash").click();
      await screen.getByTestId("payment-request-send").click();
      await screen.getByText("ارفع صورة إشعار التحويل من شام كاش").waitFor();
      await shot("03-shamcash-missing"); await fits("errors");
      // The notice photo from the phone, then the amount: sent for confirmation.
      const chooser = page.waitForEvent("filechooser");
      await screen.getByTestId("payment-proof-pick").click();
      await (await chooser).setFiles({ name: "shamcash.png", mimeType: "image/png", buffer: PNG });
      await screen.getByTestId("payment-proof-done").waitFor();
      await screen.getByTestId("payment-amount").fill("40000");
      await shot("04-shamcash-ready");
      await screen.getByTestId("payment-request-send").click();
      await page.getByTestId("payment-review-confirm").waitFor();
      if (s.calls.length) failures.push(name + ": must review before submit");
      await shot("04b-payment-review");
      await page.getByTestId("payment-review-confirm").click();
      await screen.getByTestId("payment-request-done").waitFor();
      await shot("05-sent", 900); await fits("sent");
      const last = s.calls.at(-1);
      if (!(last.p_kind === "transfer" && last.p_method === "shamcash" && last.p_amount === 40000 && String(last.p_proof).startsWith("p-"))) failures.push(name + ": unexpected submit " + JSON.stringify(last));
      // Back to «حسابي», then all he settled: the new request waits, and a refused one opens on the administration's reason.
      await screen.getByRole("button", { name: /^رجوع إلى / }).last().click();
      await page.getByTestId("account-payment-requests").click();
      await screen.getByTestId("payment-list").waitFor();
      await screen.getByTestId("payment-request-4").waitFor();
      await shot("06-list-all"); await fits("list");
      await screen.getByTestId("payment-request-2").getByRole("button").first().click();
      await screen.getByText(/لا يطابق المبلغ المسجّل/).first().waitFor();
      await shot("06b-refused"); await fits("refused");
      await screen.getByRole("button", { name: "رجوع إلى ما سدّدته", exact: true }).click();
      // An expense needs its details.
      await screen.getByTestId("payment-start-expense").click();
      await screen.getByTestId("payment-amount").fill("5000");
      await screen.getByTestId("payment-request-send").click();
      await screen.getByText("اكتب تفاصيل المصروف: ماذا اشتريت أو دفعت ولماذا").waitFor();
      await shot("07-expense-missing");
      if (errors.length) failures.push(name + ": page errors " + errors.join(" | "));
    } catch (e) {
      failures.push(name + ": " + (e.message || e));
      await page.screenshot({ path: path.join(out, name + "-failure.png") }).catch(() => {});
    }
    await context.close();
  }
  await browser.close(); server.close();
  if (failures.length) { console.error(failures.join("\n")); process.exit(1); }
  console.log("payment request shots: ok");
})();
