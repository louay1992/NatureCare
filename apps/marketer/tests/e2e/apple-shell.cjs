// The shell, the sign-in pages and navigation after the Apple / Expo Native UI pass (P1), in the production marketer web.
// Served like web.nature-care.net (every path the page, /marketer/* as files, the site's CSP from netlify.toml), against
// a fake NatureCare server: nothing reaches the real backend.
//
//   node tests/e2e/apple-shell.cjs <dist/marketer> <screenshots dir> <the site's netlify.toml>  (or NETLIFY_TOML=…)
//   It reads the matrix convention (tests/e2e/apple-matrix.cjs): BROWSER_ENGINE or ENGINE, VIEWPORT_WIDTH, VIEWPORT_HEIGHT,
//   IS_MOBILE, USER_AGENT; REDUCED_MOTION=1 runs it with reduced motion, DESIGN_TEXT_SIZE=larger with the largest text,
//   SCALE=2 captures at twice the pixels (the owner's screenshots).
//   e.g. from apps/marketer: NETLIFY_TOML=../../netlify.toml MATRIX_SCRIPT=tests/e2e/apple-shell.cjs node tests/e2e/apple-matrix.cjs ../../dist/marketer out/apple-shell
//
// Checks:
//   - sign-up: Return moves to the next field; a field's problem shows once she leaves it with something typed, never
//     while she types; Back to sign-in and forward again keeps what she typed; the new page takes touches as soon as it
//     starts turning in; under reduced motion the turn is a 160 ms cross-fade;
//   - a refused sign-in says so;
//   - the bottom bar's round marker («المؤشر الدائري»): no jump when the finger takes it, a light throw moves one tab and
//     the marker never swings back toward the old tab after the finger lifts, a finger held over the + cancels, a firm
//     throw to the end tab never carries the marker past the bar's edge, and a tap 150 ms after a drag (a throw or a
//     cancelled hold) selects the tab tapped. In the phone cells of Chromium the drags are real touches (CDP
//     Input.dispatchTouchEvent), the path iPhone Safari and Android Chrome take; WebKit has no touch driver for a drag in
//     Playwright, so its drags are a mouse there (its taps are touches);
//   - «انزلاق RTL»: an order enters from the left and the list returns from the right on Back; reduced motion stops both;
//   - an order address that is still loading is shaped like an order (a skeleton, not a spinner), then says it is not hers;
//   - a supervisor's home draws its frame (sign-out included) at once and loads in place.
const playwright = require(process.env.PLAYWRIGHT_PATH || "playwright");
const http = require("http");
const fs = require("fs");
const path = require("path");
const assert = require("node:assert/strict");

const root = path.resolve(process.argv[2] || "../../dist/marketer");
const out = path.resolve(process.argv[3] || "shots/apple-shell");
fs.mkdirSync(out, { recursive: true });
const tomlPath = process.argv[4] || process.env.NETLIFY_TOML;
if (!tomlPath) throw Error("usage: node tests/e2e/apple-shell.cjs <dist/marketer> <screenshots dir> <the site's netlify.toml> (or NETLIFY_TOML)");
const toml = fs.readFileSync(path.resolve(tomlPath), "utf8");
const csp = toml.match(/Content-Security-Policy = "([^"]+)"/)[1];
const engine = process.env.BROWSER_ENGINE || process.env.ENGINE || "chromium";
const width = Number(process.env.VIEWPORT_WIDTH || 390), height = Number(process.env.VIEWPORT_HEIGHT || 844);
const mobile = process.env.IS_MOBILE === "1";
const reduced = process.env.REDUCED_MOTION === "1";
const larger = process.env.DESIGN_TEXT_SIZE === "larger";

const ORDER = "6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b";
const MISSING = "0a0b0c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0d";
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const exp = Math.floor(Date.now() / 1000) + 3600;
const jwt = (sub) => `${b64({ alg: "HS256" })}.${b64({ sub, exp, role: "authenticated" })}.sig`;
const userOf = (id, phone) => ({ id, aud: "authenticated", role: "authenticated", email: `${phone}@sales.naturecare.local`, app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" });
const img = "https://img.test/p.png";
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAHnOcQAAAAABJRU5ErkJggg==", "base64");
const product = (i, name, price, cat) => ({ id: "p" + i, name, category_id: cat, description: "وصف " + name, price, max_profit: 5000, max_order_qty: 20, media: [{ kind: "image", url: img }] });
const catalog = { categories: [{ id: "c1", name: "العناية بالبشرة" }, { id: "c2", name: "العناية بالشعر" }], provinces: [{ id: "pr1", name: "دمشق" }], areas: [{ id: "a1", name: "المزة", province_id: "pr1" }],
  products: [product(1, "كريم مرطّب", 45000, "c1"), product(2, "شامبو بالأعشاب الطبيعية للشعر الجاف والمتضرر", 30000, "c2"), product(3, "سيروم فيتامين سي", 80000, "c1")] };
const orders = [{ id: ORDER, order_no: 101, status: "new", customer_name: "ريم أحمد", customer_phone: "0933111222", customer_address: "المزة", created_at: new Date().toISOString(), delivery_fee: 5000, total: 55000, assignment_reason: null, items: [{ name: "كريم مرطّب", qty: 1, unit_price: 50000, profit: 5000 }], adjustments: [] }];
const statement = { balance: 120000, held: 0, settings: { enabled: true, min: 100, note: "", fee: 5000 }, entries: [], withdrawals: [] };
const accounts = {
  marketer: { id: "u1", phone: "0912345678", profile: { name: "ليلى حسن", role: "marketer", team: "فريق دمشق", membership: "approved", province: "دمشق", must_change_password: false } },
  leader: { id: "u2", phone: "0944555666", profile: { name: "هدى الأحمد", role: "manager", team: "فريق الياسمين", membership: "approved", province: "دمشق", must_change_password: false } },
};
// What the fake server answers slowly, to see each waiting state: the orders read and the supervisor's first reads.
const slow = { orders: 0, leader: 0 };

function answer(account, u, body) {
  const name = u.pathname.split("/").pop();
  if (u.pathname.endsWith("/auth/v1/token")) return body.password === "good"
    ? { access_token: jwt(account.id), refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: exp, user: userOf(account.id, account.phone) }
    : [{ error_description: "Invalid login credentials", error: "invalid_grant" }, 400];
  if (u.pathname.endsWith("/auth/v1/settings")) return { external: { google: false }, disable_signup: true };
  if (u.pathname.endsWith("/auth/v1/user")) return { ...userOf(account.id, account.phone), identities: [] };
  if (u.pathname.endsWith("/auth/v1/logout")) return [null, 204];
  if (u.pathname.endsWith("/functions/v1/app-diagnostics")) return [{ accepted: true }, 202];
  const rpc = {
    staff_password_changed: { must_change_password: false }, staff_my_profile: account.profile,
    marketer_home_card_feed: [], app_brand_logo: null, marketer_live_orders: { as_of: new Date().toISOString(), orders: [] },
    marketer_home_preferences: { cards: [], goal: null }, marketer_order_edit_requests: [], marketer_read_notice: null,
    marketer_activity: { notices: [], unread: 0, followups: [] },
    marketer_profit_preferences: {}, marketer_account: { id: account.id, name: account.profile.name, phone: account.phone, avatar_path: null },
    commerce_catalog: catalog, commerce_my_orders: orders, marketer_order_history: orders, commerce_my_order_events: [],
    marketer_order_followup: null, marketer_order_revisions: null, earnings_my_statement: statement,
    goals_home: { enabled: false }, team_challenges: { enabled: false }, marketer_register_provinces: [{ id: "pr1", name: "دمشق" }],
    marketer_google_signup_status: { available: false, eligible: false },
    personal_order_context: { enabled: false, held: 0, role: account.profile.role, offers: [] }, personal_order_access: { enabled: false, held: 0, role: account.profile.role, offers: [] },
  };
  if (name in rpc) return rpc[name];
  return [{ message: "not in this fixture: " + u.pathname }, 404];
}
const delayOf = (name) => (["commerce_my_orders", "marketer_order_history"].includes(name) ? slow.orders
  : ["team_challenges", "personal_order_context", "personal_order_access"].includes(name) ? slow.leader : 0);

const server = http.createServer((q, r) => {
  const url = decodeURIComponent(q.url.split("?")[0]);
  const file = url.startsWith("/marketer/") ? path.join(root, url.slice("/marketer/".length)) : path.join(root, "index.html");
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { r.writeHead(404); return r.end(); }
  const type = { ".js": "text/javascript", ".html": "text/html; charset=utf-8", ".png": "image/png", ".ttf": "font/ttf", ".json": "application/json", ".webmanifest": "application/manifest+json" }[path.extname(file)] || "application/octet-stream";
  r.writeHead(200, { "content-type": type, "content-security-policy": csp });
  fs.createReadStream(file).pipe(r);
}).listen(Number(process.env.PORT || 0), async () => {
  const base = "http://localhost:" + server.address().port;
  // Nothing may reach the real backend: the worker is kept out (WebKit would send the page's requests through it past
  // every route), and the browser's proxy refuses every host but this machine.
  const browser = await playwright[engine].launch({ proxy: { server: "http://127.0.0.1:9", bypass: "localhost,127.0.0.1" } });
  const tag = `${engine}-${width}x${height}${reduced ? "-reduced" : ""}${larger ? "-larger" : ""}`;
  const errors = [];
  async function open(account) {
    const ctx = await browser.newContext({
      viewport: { width, height }, deviceScaleFactor: Number(process.env.SCALE || 1), locale: "ar", serviceWorkers: "block",
      ...(mobile ? { isMobile: engine === "chromium" || engine === "webkit", hasTouch: true } : {}),
      ...(process.env.USER_AGENT ? { userAgent: process.env.USER_AGENT } : {}),
      reducedMotion: reduced ? "reduce" : "no-preference",
    });
    // The install invitation opens by itself on a first visit; these journeys are about other things (web-pwa.cjs).
    await ctx.addInitScript(() => { try { localStorage.setItem("naturecare-install-invite", JSON.stringify({ installed: true })); } catch { /* storage refused */ } });
    const page = await ctx.newPage();
    page.on("pageerror", (e) => { if (!(engine === "webkit" && /due to access control checks/.test(e.message))) errors.push(e.message); });
    await page.route("https://img.test/**", (r) => r.fulfill({ body: png, contentType: "image/png" }));
    await page.route("https://kppfaheorfkpifihjcpw.supabase.co/**", async (r) => {
      const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
      if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers });
      const u = new URL(r.request().url());
      let body = {};
      try { body = JSON.parse(r.request().postData() || "{}"); } catch { /* not JSON */ }
      const wait = delayOf(u.pathname.split("/").pop());
      if (wait) await new Promise((done) => setTimeout(done, wait));
      const result = answer(account, u, body);
      const [data, status] = Array.isArray(result) && result.length === 2 && typeof result[1] === "number" ? result : [result, 200];
      return r.fulfill({ status, contentType: "application/json", body: status === 204 ? "" : JSON.stringify(data), headers }).catch(() => {});
    });
    return { ctx, page };
  }
  const shots = [];
  const capture = async (page, name, scale = 1) => {
    const file = path.join(out, `${tag}-${name}.png`);
    await page.screenshot({ path: file, scale: scale === 2 ? "device" : "css" });
    shots.push(file);
    console.log("capture:", name);
  };
  try {
    const { ctx, page } = await open(accounts.marketer);
    const tap = (locator) => (mobile ? locator.tap() : locator.click());
    // A finger on the glass: real touch events in Chromium's phone cells, a mouse elsewhere (see the header).
    const cdp = mobile && engine === "chromium" ? await ctx.newCDPSession(page) : null;
    const finger = {
      touch: !!cdp,
      down: async (x, y) => { if (cdp) await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] }); else { await page.mouse.move(x, y); await page.mouse.down(); } },
      move: async (x, y) => { if (cdp) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y }] }); else await page.mouse.move(x, y); },
      up: async () => { if (cdp) await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); else await page.mouse.up(); },
      // A quick tap at a point: a touch on the phones, a click on the computer.
      tap: async (x, y) => { if (mobile) await page.touchscreen.tap(x, y); else await page.mouse.click(x, y); },
    };
    const back = async () => { await page.goBack({ waitUntil: "commit" }).catch(() => {}); await page.waitForTimeout(350); };
    const field = (label) => page.locator(`input[aria-label="${label}"]`);
    const focused = () => page.evaluate(() => document.activeElement?.getAttribute("aria-label"));
    await page.goto(base + "/");
    await field("رقم الموبايل").waitFor();

    // ---- Sign-up: the page turn, touch, Return, a field's problem on leaving it, the draft kept across Back ----
    // Sample the page's touchability and turn on every frame while it turns (the old turn locked touch for all 580 ms).
    await page.evaluate(() => {
      window.__turn = [];
      const started = performance.now();
      const step = () => {
        const page = document.querySelector('[data-testid="auth-page"]');
        const turning = page?.parentElement;
        if (turning) window.__turn.push({ t: performance.now() - started, touch: getComputedStyle(turning).pointerEvents,
          transform: getComputedStyle(turning).transform, register: !!page.querySelector('input[aria-label="الاسم الكامل"]') });
        if (performance.now() - started < 1500) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
    await tap(page.getByRole("button", { name: "إنشاء حساب جديد", exact: true }));
    await page.getByRole("heading", { name: "إنشاء حساب مسوّقة", exact: true }).waitFor();
    if (reduced) {
      // No turn: the new page cross-fades in 160 ms (it used to swap in one frame).
      const fade = await page.waitForFunction(() => {
        const target = document.querySelector('[data-testid="auth-page"]');
        const run = document.getAnimations().find((a) => a.effect?.target === target);
        return run ? { duration: run.effect.getTiming().duration, from: String((run.effect.getKeyframes()[0] || {}).opacity) } : null;
      }, null, { timeout: 1500 }).then((h) => h.jsonValue()).catch(() => null);
      assert.ok(fade && Number(fade.duration) === 160 && Number(fade.from) === 0, "reduced motion: the page cross-fades in 160 ms: " + JSON.stringify(fade));
    } else {
      await page.waitForTimeout(900);
      const turn = await page.evaluate(() => window.__turn);
      const turningIn = turn.filter((s) => s.register && s.transform !== "none" && !/^matrix\(1, 0, 0, 1, 0, 0\)$/.test(s.transform));
      assert.ok(turningIn.length > 2, "the new page turns in over several frames");
      assert.ok(turningIn.some((s) => s.touch !== "none"), "the new page takes touches while it is still turning in");
    }
    await capture(page, "01-register");
    // Return moves on: name → phone. The name she left with one letter speaks; the phone she is typing stays quiet.
    await field("الاسم الكامل").fill("س");
    assert.equal(await page.getByText("اكتبي الاسم الكامل.", { exact: true }).count(), 0, "no problem while she types");
    await field("الاسم الكامل").press("Enter");
    assert.equal(await focused(), "رقم الموبايل", "Return moves to the phone");
    await page.getByText("اكتبي الاسم الكامل.", { exact: true }).waitFor();
    await field("رقم الموبايل").pressSequentially("0912");
    assert.equal(await page.getByText("اكتبي رقماً سورياً من 10 خانات يبدأ بـ 09.", { exact: true }).count(), 0, "the phone she is typing says nothing yet");
    await capture(page, "02-register-left-name", 2);
    await field("الاسم الكامل").fill("سلمى محمد");
    await page.getByText("اكتبي الاسم الكامل.", { exact: true }).waitFor({ state: "hidden" });
    // Back to sign-in and forward again: what she typed is still there.
    await page.waitForTimeout(400);
    await back();
    await page.getByRole("heading", { name: "تسجيل الدخول", exact: true }).waitFor();
    await page.waitForTimeout(700);
    await tap(page.getByRole("button", { name: "إنشاء حساب جديد", exact: true }));
    await page.getByRole("heading", { name: "إنشاء حساب مسوّقة", exact: true }).waitFor();
    assert.equal(await field("الاسم الكامل").inputValue(), "سلمى محمد", "the name survives Back and forward");
    assert.equal(await field("رقم الموبايل").inputValue(), "0912", "the phone survives Back and forward");
    await page.waitForTimeout(700);
    await capture(page, "03-register-draft-kept");
    await tap(page.getByRole("button", { name: "لديّ حساب — تسجيل الدخول", exact: true }));
    await page.getByRole("heading", { name: "تسجيل الدخول", exact: true }).waitFor();
    await page.waitForTimeout(700);

    // ---- A refused sign-in, then in ----
    await field("رقم الموبايل").fill("0912345678");
    await field("كلمة المرور").fill("wrong");
    await tap(page.locator('[aria-label="تسجيل الدخول"]'));
    await page.getByText("رقم الموبايل أو كلمة المرور غير صحيحة.", { exact: true }).waitFor();
    await capture(page, "04-sign-in-refused", 2);
    await field("كلمة المرور").fill("good");
    await tap(page.locator('[aria-label="تسجيل الدخول"]'));
    await page.waitForSelector("text=أهلاً ليلى");

    const button = (name) => page.getByRole("button", { name, exact: true });
    const tab = (name) => page.getByRole("tab", { name, exact: true }).first();
    if (larger) {
      await tap(tab("حسابي"));
      await button("مظهر التطبيق").click();
      await page.getByRole("radio", { name: "أكبر", exact: true }).click();
      await button("مراجعة التغييرات").click();
      await button("اعتماد المظهر").click();
      await page.getByRole("heading", { name: "مظهر التطبيق", exact: true }).waitFor({ state: "hidden" });
    }
    // «المؤشر الدائري» and «انزلاق RTL», applied.
    await tap(tab("حسابي"));
    await button("تفضيلات العرض").click();
    await page.getByRole("radio", { name: "التنقل والحركة", exact: true }).click();
    await page.getByRole("radio", { name: "المؤشر الدائري", exact: true }).click();
    await page.getByRole("radio", { name: "انزلاق RTL", exact: true }).click();
    await button("مراجعة التغييرات").click();
    await button("اعتماد التفضيلات").click();
    await page.getByRole("heading", { name: "تفضيلات العرض", exact: true }).waitFor({ state: "hidden" });
    await tap(tab("الرئيسية"));
    await page.waitForSelector("text=أهلاً ليلى");
    await page.waitForTimeout(600);

    // ---- The bottom bar's round marker ----
    const nav = page.getByTestId("bottom-navigation").first();
    await nav.getByTestId("bottom-navigation-outline").waitFor();
    // Both designs: track the marker centre on each frame, and the moves as
    // the page received them (event time, x).
    const sample = () => page.evaluate(() => {
      window.__marker = [];
      window.__moves = [];
      window.__mark = "";
      const dock = document.querySelector('[data-testid="bottom-navigation"]');
      // Jasmine moves a cell-wide gold marker inside the plate. Original moves a 44 dp circle directly in the dock.
      const gold = dock?.querySelector('[data-testid="jasmine-nav-marker"]');
      const marker = gold || dock && [...dock.children].find((el) => getComputedStyle(el).transform !== "none" && getComputedStyle(el).pointerEvents === "none");
      if (!marker) throw Error("the selected navigation marker is missing");
      const half = marker.getBoundingClientRect().width / 2;
      if (!window.__movesHooked) {
        window.__movesHooked = true;
        for (const type of ["mousemove", "mouseup"]) window.addEventListener(type, (e) => window.__moves.push({ up: type === "mouseup", t: e.timeStamp, x: e.clientX }), true);
        for (const type of ["touchmove", "touchend"]) window.addEventListener(type, (e) => { const t = e.changedTouches[0]; if (t) window.__moves.push({ up: type === "touchend", t: e.timeStamp, x: t.clientX }); }, true);
      }
      const started = performance.now();
      const step = () => {
        const m = marker && new DOMMatrixReadOnly(getComputedStyle(marker).transform);
        if (m) window.__marker.push({ t: performance.now() - started, x: m.m41 + half, mark: window.__mark || "" });
        if (performance.now() - started < 3000) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
    const mark = (name) => page.evaluate((n) => { window.__mark = n; }, name);
    const box = await nav.boundingBox();
    const home = await tab("الرئيسية").boundingBox();
    const y = box.y + box.height / 2;
    const startX = home.x + home.width / 2;
    // From «الرئيسية»: 20 px slowly (the responder takes over past 14 px), then a light throw to the left, lifted at once.
    // A light throw is 0.3-1 px/ms (past a flick, short of a firm throw that would carry the marker past the next tab).
    // The page reads a throw's speed from the last two moves as it received them, and this driver cannot time them
    // exactly (the browser hands moves over once a frame, a busy page later still), so each try measures the speed the
    // page saw, and a try outside that band is played again with a step scaled to land inside it.
    let step = 20, attempt = null;
    for (let tries = 0; tries < 4 && !attempt; tries++) {
      if (tries) { await tap(tab("الرئيسية")); await page.waitForTimeout(700); }
      await sample();
      await page.waitForTimeout(120);
      await finger.down(startX, y);
      await mark("grab");
      for (let i = 1; i <= 5; i++) { await finger.move(startX - i * 4, y); await page.waitForTimeout(20); }
      await mark("throw");
      for (let i = 1; i <= 2; i++) { await finger.move(startX - 20 - i * step, y); await page.waitForTimeout(30); }
      await mark("release");
      await finger.up();
      await page.waitForTimeout(900);
      const { run, moves } = await page.evaluate(() => ({ run: window.__marker, moves: window.__moves }));
      const travel = moves.filter((m) => !m.up);
      const [a, b] = travel.slice(-2);
      const speed = a && b && b.t > a.t ? Math.abs(b.x - a.x) / (b.t - a.t) : 0;
      if (speed >= 0.35 && speed <= 0.9) attempt = { run, speed };
      else step = Math.max(8, Math.min(40, Math.round(step * 0.6 / Math.max(speed, 0.05))));
    }
    assert.ok(attempt, "a light throw could be played within four tries");
    const { run } = attempt;
    const rest = run.filter((s) => s.mark === "").map((s) => s.x);
    const before = rest.length ? rest[rest.length - 1] : run[0].x;
    const grabbed = run.filter((s) => s.mark === "grab").map((s) => s.x);
    for (let i = 1; i < grabbed.length; i++) assert.ok(Math.abs(grabbed[i] - grabbed[i - 1]) <= 12, `no jump when the finger takes the marker: ${grabbed.join(",")}`);
    assert.ok(grabbed.every((x) => Math.abs(x - before) <= 24), `the marker moves with the finger (≤ 20 px), not to it: from ${before}, ${grabbed.join(",")}`);
    const afterRelease = run.filter((s) => s.mark === "release").map((s) => s.x);
    assert.equal(await tab("المنتجات").getAttribute("aria-selected"), "true",
      `a light throw (${attempt.speed.toFixed(2)} px/ms) moves one tab: ${afterRelease.slice(0, 12).map(Math.round).join(",")}`);
    const lifted = afterRelease[0];
    assert.ok(afterRelease.every((x) => x <= lifted + 2), `no swing back toward «الرئيسية» after the finger lifts: ${afterRelease.slice(0, 30).map(Math.round).join(",")}`);
    await capture(page, "05-nav-throw-one-tab");
    // A finger held over the + before it lifts cancels: the bar stays on «المنتجات».
    const products = await tab("المنتجات").boundingBox();
    const centerOf = (b) => b.x + b.width / 2;
    await finger.down(centerOf(products), y);
    for (let i = 1; i <= 10; i++) { await finger.move(centerOf(products) + ((box.x + box.width / 2) - centerOf(products)) * i / 10, y); await page.waitForTimeout(16); }
    await page.waitForTimeout(160);
    await finger.up();
    await page.waitForTimeout(120);
    assert.equal(await tab("المنتجات").getAttribute("aria-selected"), "true", "a hold over the + cancels");
    // A tap right after a cancelled drag is a tap: it used to be dropped for 300 ms after any drag.
    const account = await tab("حسابي").boundingBox();
    await finger.tap(centerOf(account), y);
    await page.waitForTimeout(250);
    assert.equal(await tab("حسابي").getAttribute("aria-selected"), "true", "a tap 120 ms after a cancelled hold selects «حسابي»");
    await capture(page, "06-nav-hold-cancels-then-tap");

    // A firm throw to the end tab: from «طلباتي» to «حسابي», the bar's left end. The marker settles without passing the
    // spot where it rests there (it used to swing about 15 px past it, out past the bar's edge).
    await tap(tab("طلباتي"));
    await page.waitForTimeout(800);
    const orders = await tab("طلباتي").boundingBox();
    await sample();
    await page.waitForTimeout(120);
    await finger.down(centerOf(orders), y);
    for (let i = 1; i <= 5; i++) { await finger.move(centerOf(orders) - i * 4, y); await page.waitForTimeout(16); }
    for (let i = 1; i <= 3; i++) { await finger.move(centerOf(orders) - 20 - i * 15, y); await page.waitForTimeout(8); }
    await mark("release");
    await finger.up();
    await page.waitForTimeout(900);
    assert.equal(await tab("حسابي").getAttribute("aria-selected"), "true", "a firm throw left from «طلباتي» lands on «حسابي»");
    const settleRun = (await page.evaluate(() => window.__marker)).filter((s) => s.mark === "release").map((s) => s.x);
    const restAt = centerOf(account) - box.x;
    assert.ok(Math.abs(settleRun[settleRun.length - 1] - restAt) <= 2, `the marker rests on «حسابي»: ${settleRun[settleRun.length - 1]} vs ${restAt}`);
    // Lifted short of the end, it never passes the resting spot; lifted past it (the finger took it there), it only
    // comes back.
    const lift = settleRun[0];
    const passed = lift >= restAt ? settleRun.every((x) => x >= restAt - 1.5) : settleRun.every((x, i) => !i || x >= settleRun[i - 1] - 1.5) && settleRun.every((x) => x <= restAt + 1.5);
    assert.ok(passed, `no swing past the end tab: rest ${restAt.toFixed(1)}, ${settleRun.slice(0, 30).map(Math.round).join(",")}`);
    await capture(page, "06b-nav-firm-throw-end-tab");
    // A light throw back to the right, then a quick tap on «المنتجات» 150 ms after the finger lifts: the tap wins.
    await finger.down(centerOf(account), y);
    for (let i = 1; i <= 5; i++) { await finger.move(centerOf(account) + i * 4, y); await page.waitForTimeout(20); }
    for (let i = 1; i <= 2; i++) { await finger.move(centerOf(account) + 20 + i * 12, y); await page.waitForTimeout(30); }
    await finger.up();
    await page.waitForTimeout(150);
    await finger.tap(centerOf(products), y);
    await page.waitForTimeout(250);
    assert.equal(await tab("المنتجات").getAttribute("aria-selected"), "true", "a tap 150 ms after a throw selects «المنتجات»");
    await capture(page, "06c-nav-throw-then-tap");

    // ---- «انزلاق RTL»: forward from the left, Back from the right ----
    await tap(tab("طلباتي"));
    await page.getByRole("button", { name: /^طلب 101،/ }).waitFor();
    await page.waitForTimeout(500);
    const entranceOf = (selector, wait = 1500) => page.waitForFunction((sel) => {
      const run = document.getAnimations().find((a) => a.effect?.target?.matches?.(sel) && String((a.effect.getKeyframes()[0] || {}).transform || "").includes("translate"));
      if (!run) return null;
      const from = String(run.effect.getKeyframes()[0].transform);
      const m = /translateX\((-?[\d.]+)px\)/.exec(from) || /matrix\([^,]+,[^,]+,[^,]+,[^,]+,\s*(-?[\d.]+)/.exec(from);
      return m ? Number(m[1]) : null;
    }, selector, { timeout: wait }).then((h) => h.jsonValue()).catch(() => null);
    const opening = entranceOf("[data-testid=shell-layer], [data-testid=shell-layer] > *");
    await tap(page.getByRole("button", { name: /^طلب 101،/ }));
    const forward = await opening;
    await page.getByRole("heading", { name: "طلب 101", exact: true }).waitFor();
    if (reduced) assert.equal(forward, null, "reduced motion: the order appears without moving");
    else assert.ok(forward !== null && forward < 0, "forward enters from the left: " + forward);
    await page.waitForTimeout(500);
    await capture(page, "07-order-forward");
    // Back: the orders list returns from the right (the tab's own entrance, ScreenTransition «back»).
    await page.evaluate(() => {
      window.__entrances = [];
      const seen = new Set();
      const started = performance.now();
      const step = () => {
        for (const a of document.getAnimations()) {
          if (seen.has(a)) continue;
          seen.add(a);
          window.__entrances.push(String((a.effect?.getKeyframes?.()[0] || {}).transform || "-"));
        }
        if (performance.now() - started < 1500) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
    await back();
    await page.getByRole("button", { name: /^طلب 101،/ }).waitFor();
    await page.waitForTimeout(600);
    const entrances = await page.evaluate(() => window.__entrances);
    if (reduced) assert.ok(!entrances.some((from) => /translateX\(28px\)/.test(from)), "reduced motion: the list returns without moving: " + entrances.join(" | "));
    else assert.ok(entrances.some((from) => /translateX\(28px\)/.test(from)), "Back: the list enters from the right: " + entrances.join(" | "));
    await capture(page, "08-back-from-right");

    // ---- An order address that is still loading: shaped like an order, then not hers ----
    slow.orders = 1800;
    await page.goto(base + "/?s=orders/order:" + MISSING);
    await page.getByRole("progressbar", { name: "جارٍ تحميل الطلب", exact: true }).waitFor({ timeout: 15000 });
    await capture(page, "09-order-loading-skeleton", 2);
    await page.getByText("هذا الطلب غير موجود في طلباتك", { exact: true }).waitFor({ timeout: 15000 });
    slow.orders = 0;
    await capture(page, "10-order-missing", 2);
    await tap(button("العودة إلى طلباتي"));
    await page.getByRole("button", { name: /^طلب 101،/ }).waitFor();
    await ctx.close();

    // ---- A supervisor: the frame and sign-out at once, the region loading in place ----
    const leader = await open(accounts.leader);
    await leader.page.goto(base + "/");
    await leader.page.locator('input[aria-label="رقم الموبايل"]').fill(accounts.leader.phone);
    await leader.page.locator('input[aria-label="كلمة المرور"]').fill("good");
    slow.leader = 2500;
    await (mobile ? leader.page.locator('[aria-label="تسجيل الدخول"]').tap() : leader.page.locator('[aria-label="تسجيل الدخول"]').click());
    const signOut = leader.page.getByRole("button", { name: "تسجيل الخروج", exact: true });
    await signOut.waitFor({ timeout: 15000 });
    await leader.page.getByRole("progressbar", { name: "جارٍ تحميل التصنيفات", exact: true }).first().waitFor({ timeout: 2000 });
    await capture(leader.page, "11-leader-loading-in-place", 2);
    await leader.page.getByTestId("leader-shop-closed").waitFor({ timeout: 15000 });
    slow.leader = 0;
    assert.ok(await signOut.isVisible(), "sign-out stays in place once the region has loaded");
    await capture(leader.page, "12-leader-loaded", 2);
    await leader.ctx.close();

    assert.deepEqual(errors, [], "no page errors");
    console.log(JSON.stringify({ ok: true, tag, shots }));
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  } finally {
    await browser.close();
    server.close();
  }
});
