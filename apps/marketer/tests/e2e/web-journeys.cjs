// The marketer web's journeys beside the phone app (owner, 7 December 2026: every interface works and looks as good as the
// native app). Served like web.nature-care.net (every path the page, /marketer/* as files, the site's CSP from
// netlify.toml), against a fake NatureCare server: nothing reaches the real backend.
//
//   node tests/e2e/web-journeys.cjs <dist/marketer> <screenshots dir> <the site's netlify.toml>
//   ENGINE=webkit DEVICE=iphone | DEVICE=android (default) | DEVICE=narrow (320 px) | DEVICE=desktop (1280 px)
//   WALK=1 also captures every main screen for the design review (no extra checks).
//
// Checks: the home carousel turns by itself in the browser (react-native-web reports a screen reader as always on, which
// used to stop it on its first card) and offers its pause control; «الملف والأمان» explains device protection on the web
// and offers «إخفاء المبالغ والأرباح» there, which hides the balance on «حسابي»; «تفضيلات العرض ← متابعة التوصيل» says
// where lock-screen tracking lives instead of switches that control nothing; a supervisor's «إعلاناتي ← اربطي فيسبوك»
// leads with adding by link (never a browser OAuth), names Android only on Android, and «إضافة بالرابط» opens the link
// form; the pickup composer's card turn moves only transform and opacity on the web; nothing runs past the screen edge.
// PLAYWRIGHT_PATH: a Playwright install whose browsers are present (default: this app's).
const playwright = require(process.env.PLAYWRIGHT_PATH || "playwright");
const http = require("http");
const fs = require("fs");
const path = require("path");
const assert = require("node:assert/strict");

const root = path.resolve(process.argv[2] || "../../dist/marketer");
const out = path.resolve(process.argv[3] || "shots/journeys");
fs.mkdirSync(out, { recursive: true });
const device = process.env.DEVICE || "android";
const engine = process.env.ENGINE || (device === "iphone" ? "webkit" : "chromium");
const walk = process.env.WALK === "1";
if (!process.argv[4]) throw Error("usage: node tests/e2e/web-journeys.cjs <dist/marketer> <screenshots dir> <the site's netlify.toml>");
const toml = fs.readFileSync(path.resolve(process.argv[4]), "utf8");
const csp = toml.match(/Content-Security-Policy = "([^"]+)"/)[1];

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const exp = Math.floor(Date.now() / 1000) + 3600;
const jwt = `${b64({ alg: "HS256" })}.${b64({ sub: "u1", exp, role: "authenticated" })}.sig`;
const user = { id: "u1", aud: "authenticated", role: "authenticated", email: "0912345678@sales.naturecare.local", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" };
const img = "https://img.test/p.png";
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAHnOcQAAAAABJRU5ErkJggg==", "base64");
const product = (i, name, price, cat) => ({ id: "p" + i, name, category_id: cat, description: ("وصف " + name + " يتجاوز سطراً واحداً ليختبر التفاف النص العربي. ").repeat(3), price, max_profit: 5000, max_order_qty: 20, media: [{ kind: "image", url: img }] });
const catalog = { categories: [{ id: "c1", name: "العناية بالبشرة" }, { id: "c2", name: "العناية بالشعر" }], provinces: [{ id: "pr1", name: "دمشق" }], areas: [{ id: "a1", name: "المزة", province_id: "pr1" }],
  products: [product(1, "كريم مرطّب", 45000, "c1"), product(2, "شامبو بالأعشاب الطبيعية للشعر الجاف والمتضرر", 30000, "c2"), product(3, "سيروم فيتامين سي", 80000, "c1")] };
const orders = [
  { id: "6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b", order_no: 101, status: "new", customer_name: "ريم أحمد", customer_phone: "0933111222", customer_address: "المزة", created_at: new Date().toISOString(), delivery_fee: 5000, total: 55000, assignment_reason: null, items: [{ name: "كريم مرطّب", qty: 1, unit_price: 50000, profit: 5000 }], adjustments: [] },
  { id: "7f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b", order_no: 102, status: "delivering", customer_name: "سلمى الخطيب", customer_phone: "0933111333", customer_address: "المالكي", created_at: new Date().toISOString(), delivery_fee: 5000, total: 85000, assignment_reason: null, items: [{ name: "سيروم فيتامين سي", qty: 1, unit_price: 80000, profit: 5000 }], adjustments: [] },
];
const statement = { balance: 120000, held: 20000, settings: { enabled: true, min: 100, note: "", fee: 5000 }, entries: [
  { id: 51, kind: "order_profit", amount: 50000, at: new Date().toISOString(), order_no: 103 },
  { id: 49, kind: "admin_deposit", amount: 60000, at: new Date().toISOString(), reason: "إيداع مسجل" }], withdrawals: [] };
const activity = { notices: [{ id: "n1", kind: "order", title: "طلب 101", body: "تحديث من الكابتن", order_id: orders[0].id, created_at: new Date().toISOString(), read_at: null }], unread: 1, followups: [] };
let role = "marketer";
// The supervisor's «تحدّي الفريق» (goals/LeaderHome, TeamChallenges, the studio): the challenges review's in-memory server.
const challenges = require("./review-challenges.cjs").createChallengesFixture();
const adsWorkspace = { enabled: true, wallet: { available: 150000, reserved: 0 }, pages: [], campaigns: [],
  settings: { min_budget: 10000, max_budget: 500000, max_duration_days: 30, currency: "ل.س" } };

function answer(u, body) {
  const name = u.pathname.split("/").pop();
  if (u.pathname.endsWith("/auth/v1/token")) return body.password === "good" ? { access_token: jwt, refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: exp, user } : [{ error_description: "Invalid login credentials", error: "invalid_grant" }, 400];
  if (u.pathname.endsWith("/auth/v1/settings")) return { external: { google: false }, disable_signup: true };
  if (u.pathname.endsWith("/auth/v1/user")) return { ...user, identities: [] };
  if (u.pathname.endsWith("/auth/v1/logout")) return [null, 204];
  if (u.pathname.endsWith("/functions/v1/app-diagnostics")) return [{ accepted: true }, 202];
  if (u.pathname.endsWith("/functions/v1/ads-meta-connect")) return { available: true, app: true };
  const rpc = {
    staff_password_changed: { must_change_password: false },
    staff_my_profile: role === "supervisor"
      ? { name: "هدى الأحمد", role: "supervisor", team: "فريق الياسمين", membership: "approved", province: "دمشق", must_change_password: false }
      : { name: "ليلى حسن", role: "marketer", team: "فريق دمشق", membership: "approved", province: "دمشق", must_change_password: false },
    marketer_home_card_feed: [], marketer_scheduled_cards: [], app_brand_logo: null, marketer_live_orders: { as_of: new Date().toISOString(), orders: [] },
    marketer_home_preferences: { cards: [], goal: null }, marketer_order_edit_requests: [], marketer_activity: activity, marketer_read_notice: null,
    marketer_profit_preferences: {}, marketer_account: { id: "u1", name: role === "supervisor" ? "هدى الأحمد" : "ليلى حسن", phone: "0912345678", avatar_path: null },
    commerce_catalog: catalog, commerce_my_orders: orders, marketer_order_history: orders, commerce_my_order_events: [],
    marketer_order_followup: null, marketer_order_revisions: null, earnings_my_statement: statement,
    goals_home: { enabled: false }, team_challenges: { enabled: false },
    marketer_google_signup_status: { available: false, eligible: false },
    personal_order_context: { enabled: false, held: 0, role, offers: [] },
    ads_member_workspace: adsWorkspace, ads_member_action: adsWorkspace,
  };
  if (name in rpc) return rpc[name];
  return [{ message: "not in this fixture: " + u.pathname }, 404];
}

const server = http.createServer((q, r) => {
  const url = decodeURIComponent(q.url.split("?")[0]);
  const file = url.startsWith("/marketer/") ? path.join(root, url.slice("/marketer/".length)) : path.join(root, "index.html");
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { r.writeHead(404); return r.end(); }
  const type = { ".js": "text/javascript", ".html": "text/html; charset=utf-8", ".png": "image/png", ".ttf": "font/ttf", ".json": "application/json", ".webmanifest": "application/manifest+json" }[path.extname(file)] || "application/octet-stream";
  r.writeHead(200, { "content-type": type, "content-security-policy": csp });
  fs.createReadStream(file).pipe(r);
}).listen(Number(process.env.PORT || 0), async () => {
  const base = "http://localhost:" + server.address().port;
  // Nothing may reach the real backend: the worker is kept out and the browser's proxy refuses every host but this machine.
  const browser = await playwright[engine].launch({ proxy: { server: "http://127.0.0.1:9", bypass: "localhost,127.0.0.1" } });
  const sizes = {
    android: { viewport: { width: 412, height: 915 }, isMobile: engine === "chromium", hasTouch: true, userAgent: "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0 Mobile Safari/537.36" },
    iphone: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: engine !== "firefox", userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1" },
    narrow: { viewport: { width: 320, height: 640 }, hasTouch: true },
    desktop: { viewport: { width: 1280, height: 800 } },
  };
  const errors = [];
  // Each account signs in in a browser of its own (a fresh context: no session, no saved vault).
  const open = async () => {
    const ctx = await browser.newContext({ ...sizes[device], deviceScaleFactor: 1, locale: "ar", serviceWorkers: "block" });
    await ctx.addInitScript(() => { try { localStorage.setItem("naturecare-install-invite", JSON.stringify({ installed: true })); } catch { /* storage refused */ } });
    const fresh = await ctx.newPage();
    fresh.on("pageerror", (e) => { if (!(engine === "webkit" && /due to access control checks/.test(e.message))) errors.push(e.message); });
    await fresh.route("https://img.test/**", (r) => r.fulfill({ body: png, contentType: "image/png" }));
    await fresh.route("https://kppfaheorfkpifihjcpw.supabase.co/**", async (r) => {
      const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
      if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers });
      const u = new URL(r.request().url());
      if (role === "supervisor" && challenges.route(r, u, (data, status = 200) => r.fulfill({ status, contentType: "application/json", body: JSON.stringify(data), headers }))) return;
      let body = {};
      try { body = JSON.parse(r.request().postData() || "{}"); } catch { /* not JSON */ }
      const result = answer(new URL(r.request().url()), body);
      const [data, status] = Array.isArray(result) && result.length === 2 && typeof result[1] === "number" ? result : [result, 200];
      return r.fulfill({ status, contentType: "application/json", body: status === 204 ? "" : JSON.stringify(data), headers });
    });
    return fresh;
  };
  let page = await open();
  const tag = `${device}-${engine}`;
  const shot = async (name, always = true) => {
    if (!always && !walk) return;
    await page.waitForTimeout(450);
    await page.screenshot({ path: path.join(out, `${tag}-${name}.png`) });
    console.log("capture:", name);
  };
  const tap = (locator) => (sizes[device].hasTouch ? locator.tap() : locator.click());
  const button = (name) => page.getByRole("button", { name, exact: true }).filter({ visible: true }).first();
  const tab = (name) => page.getByRole("tab", { name, exact: true });
  const back = async () => { await page.goBack({ waitUntil: "commit" }).catch(() => {}); await page.waitForTimeout(400); };
  const sideways = async (where) => {
    const extra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert.ok(extra <= 0, `${where}: the page is ${extra}px wider than the screen`);
  };
  const signIn = async (greeting) => {
    await page.goto(base + "/");
    await page.waitForSelector('input[aria-label="رقم الموبايل"]');
    await page.fill('input[aria-label="رقم الموبايل"]', "0912345678");
    await page.fill('input[aria-label="كلمة المرور"]', "good");
    await tap(page.locator('[aria-label="تسجيل الدخول"]'));
    await page.waitForSelector("text=" + greeting, { timeout: 30000 });
  };
  try {
    await signIn("أهلاً ليلى");
    await shot("01-home");

    // The home carousel turns by itself (every 6.8 s) and offers its pause control; it used to stand still on the web.
    const pause = page.getByRole("button", { name: "إيقاف التنقل التلقائي", exact: true });
    await pause.waitFor({ timeout: 5000 });
    // The welcome card's action, then a product card's in its place.
    const welcome = page.getByText("استكشفي المنتجات", { exact: true }).filter({ visible: true });
    assert.equal(await welcome.count(), 1, "the carousel starts on its welcome card");
    await welcome.first().waitFor({ state: "hidden", timeout: 12000 });
    await page.getByText("عرض المنتج", { exact: true }).filter({ visible: true }).first().waitFor();
    await shot("02-home-carousel-turned");
    await tap(pause);
    await page.getByRole("button", { name: "تشغيل التنقل التلقائي", exact: true }).waitFor();
    await sideways("home");

    if (walk) {
      await tap(tab("المنتجات")); await shot("03-products", false);
      await tap(tab("طلباتي")); await page.getByRole("button", { name: /^طلب 101،/ }).waitFor(); await shot("04-orders", false);
      await tap(page.getByRole("button", { name: /^طلب 102،/ })); await page.getByRole("heading", { name: "طلب 102", exact: true }).waitFor(); await shot("05-order", false);
      await back();
    }

    // «الملف والأمان»: device protection is explained on the web, with «إخفاء المبالغ والأرباح» right there.
    await tap(tab("حسابي"));
    await button("الملف والأمان").waitFor();
    await shot("06-account", false);
    await tap(button("الملف والأمان"));
    const note = page.getByTestId("protection-web");
    await note.waitFor();
    await note.scrollIntoViewIfNeeded();
    assert.ok(await note.getByText("حماية هذا الجهاز", { exact: true }).isVisible());
    const hide = note.getByRole("switch", { name: "إخفاء المبالغ والأرباح" });
    assert.equal(await hide.getAttribute("aria-checked"), "false");
    await shot("07-settings-protection-web");
    await tap(hide);
    await note.getByText("المبالغ مخفية في كل الشاشات.", { exact: true }).waitFor();
    assert.equal(await hide.getAttribute("aria-checked"), "true");
    await shot("08-settings-amounts-hidden");
    await sideways("settings");
    await back();
    // The same preference on «حسابي»: the balance is hidden there too.
    await page.getByRole("switch", { name: "إخفاء المبالغ والأرباح" }).first().waitFor();
    assert.equal(await page.getByRole("switch", { name: "إخفاء المبالغ والأرباح" }).first().getAttribute("aria-checked"), "true", "one preference, both places");
    await tap(page.getByRole("switch", { name: "إخفاء المبالغ والأرباح" }).first());

    // «تفضيلات العرض ← متابعة التوصيل»: where lock-screen tracking lives, and no switch that controls nothing.
    await tap(button("تفضيلات العرض"));
    await page.getByRole("radio", { name: /^متابعة التوصيل/ }).first().waitFor();
    await tap(page.getByRole("radio", { name: /^متابعة التوصيل/ }).first());
    await page.getByTestId("tracking-elsewhere").waitFor();
    for (const name of ["بطاقة مباشرة على شاشة القفل", "إظهار ربح الطلب خارج التطبيق", "إظهار ملاحظة التوصيل خارج التطبيق"]) {
      assert.equal(await page.getByRole("switch", { name }).count(), 0, `no «${name}» switch in the browser`);
    }
    await shot("09-preferences-tracking-web");
    await tap(button("إغلاق"));
    await page.getByTestId("tracking-elsewhere").waitFor({ state: "detached" });

    // The pickup composer: the card turn moves transform and opacity only (its corners square off once, as it lands).
    await tap(page.getByRole("button", { name: /^الرصيد وكشف الحركات/ }).filter({ visible: true }).first());
    await button("سجل طلبات القبض").waitFor({ timeout: 15000 });
    await shot("10-wallet", false);
    await tap(button("سجل طلبات القبض"));
    const request = page.getByRole("button", { name: "طلب قبض جديد", exact: true }).filter({ visible: true }).first();
    await request.waitFor({ timeout: 15000 });
    await page.waitForTimeout(600);
    {
      await page.evaluate(() => {
        // Every radius written to the composer's face during the turn.
        window.__radii = new Set();
        const seen = new MutationObserver((list) => { for (const m of list) { const t = m.target; if (t.getAttribute && t.getAttribute("aria-modal") !== null) window.__radii.add(t.style.borderBottomLeftRadius); } });
        seen.observe(document.body, { subtree: true, attributes: true, attributeFilter: ["style"] });
        window.__stopRadii = () => seen.disconnect();
      });
      await tap(request);
      await page.getByTestId("composer-body").waitFor();
      await page.waitForTimeout(900);
      const radii = await page.evaluate(() => { window.__stopRadii(); return [...window.__radii].filter(Boolean); });
      assert.ok(radii.length <= 2, `the turn writes the corner radius once or twice, not every frame (${radii.join(", ")})`);
      await shot("11-pickup-composer");
      await tap(button("إغلاق"));
      await page.getByTestId("composer-body").waitFor({ state: "detached" });
    }

    // A supervisor: «إعلاناتي ← اربطي فيسبوك» in the browser leads with adding by link.
    role = "supervisor";
    Object.assign(challenges, { role: "supervisor", enabled: true, challenges: [] });
    await page.context().close();
    page = await open();
    await signIn("إعلاناتي");
    await page.getByRole("tablist", { name: "أقسام حسابكِ", exact: true }).waitFor();
    await page.getByTestId("challenge-empty").waitFor();
    await shot("12-supervisor-home", false);
    await sideways("supervisor home");
    if (walk) {
      await tap(button("تحدٍّ جديد"));
      await page.getByRole("heading", { name: "تحدٍّ جديد لفريقكِ", exact: true }).waitFor();
      await shot("12b-challenge-editor", false);
      await tap(button("حفظ المسودة"));
      await page.getByText("اكتبي اسماً قصيراً للتحدّي", { exact: true }).first().waitFor();
      await shot("12c-challenge-editor-validation", false);
      await tap(button("إغلاق"));
      await page.getByRole("heading", { name: "تحدٍّ جديد لفريقكِ", exact: true }).waitFor({ state: "hidden" });
      await tap(tab("مشترياتي"));
      await page.getByTestId("leader-shop-closed").waitFor();
      await shot("12d-leader-shop-closed", false);
      await tap(tab("أهدافي"));
      await page.waitForTimeout(500);
      await shot("12e-leader-goals", false);
      await tap(tab("تحدّي الفريق"));
    }
    await tap(page.getByTestId("ads-entry"));
    await page.getByTestId("ads-section-title").waitFor();
    await shot("13-ads-home", false);
    await tap(page.getByTestId("ads-tab-pages"));
    await page.getByTestId("ads-connect-facebook").waitFor({ timeout: 15000 });
    await shot("13b-ads-pages", false);
    await tap(page.getByTestId("ads-connect-facebook"));
    const web = page.getByTestId("ads-connect-web");
    await web.waitFor();
    assert.equal(await page.getByTestId("ads-connect-begin").count(), 0, "no «المتابعة مع فيسبوك» in the browser");
    const android = await web.getByText(/أندرويد/).count();
    assert.equal(android > 0, device === "android", "Android is named only to an Android visitor");
    await shot("14-ads-connect-web");
    await tap(page.getByTestId("ads-connect-manual"));
    await page.getByTestId("ads-connect-web").waitFor({ state: "detached" });
    await page.waitForTimeout(500);
    await shot("15-ads-add-by-link");
    await sideways("ads");

    assert.deepEqual(errors, [], "no runtime errors");
    console.log("web journeys passed:", tag);
  } catch (problem) {
    await page.screenshot({ path: path.join(out, `${tag}-failure.png`) }).catch(() => {});
    throw problem;
  } finally {
    await browser.close();
    server.close();
  }
});
