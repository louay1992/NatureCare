// The marketer web's journeys beside the phone app (owner, 7 December 2026: every interface works and looks as good as the
// native app). Served like web.nature-care.net (every path the page, /marketer/* as files, the site's CSP from
// netlify.toml), against a fake NatureCare server: nothing reaches the real backend.
//
//   node tests/e2e/web-journeys.cjs <dist/marketer> <screenshots dir> <the site's netlify.toml>
//   ENGINE=webkit DEVICE=iphone | DEVICE=android (default) | DEVICE=narrow (320 px) | DEVICE=desktop (1280 px)
//   | DEVICE=landscape (an Android phone turned sideways, 915 x 412)
//   WALK=1 also captures every main screen for the design review (no extra checks).
//
// Checks: the home carousel turns by itself in the browser (react-native-web reports a screen reader as always on, which
// used to stop it on its first card) and offers its pause control; on a wide window the header and the screens read in
// one centred 760 px column (design/webColumn); «الأمان» explains device protection on the web and offers
// «إخفاء المبالغ والأرباح» there, which hides the balance on «حسابي»; «تفضيلات العرض ← متابعة التوصيل» says where
// lock-screen tracking lives instead of switches that control nothing, and names Android only on Android; the pickup
// composer's card turn shows its corner radius in one or two values (not a new one every frame); a supervisor's
// team switch, separate earnings and gifts, wallet purchase history, challenges and support in Plus
// through a failed read, none, a request and «تمّ التواصل»; «إعلاناتي» in the browser: adding by link leads, the other
// entries and the sheet say they explain it («كيف أضيف صفحتي؟», never a browser OAuth), its four steps are the journey
// that runs, Android is named only on Android, «إضافة بالرابط» opens the link form; the ad wizard through its three
// quick steps to the server's price, the cap she approves and the send; nothing runs past the screen edge.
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
// «إعلاناتي» for the supervisor: one verified Facebook page, the server's instant pricing, and an in-memory request
// (save_draft, then submit with her approval of the cap) so the wizard runs through to its funding and its send.
const adsPage = { id: "ap1", platform: "facebook", url: "https://www.facebook.com/naturecare.jasmine", label: "ياسمين NatureCare", owner_id: "u1",
  meta_page_id: "1001", status: "verified", updated_at: new Date().toISOString(), verified_at: new Date().toISOString() };
const adsWorkspace = { enabled: true, wallet: { available: 150000, reserved: 0 }, pages: [adsPage], campaigns: [],
  settings: { min_budget: 10000, max_budget: 500000, max_duration_days: 30, currency: "ل.س", objectives: ["messages", "traffic", "reach"],
    pricing: { available: true, reason: null, fee_rate: 0.1, tax_rate: 0, fx_rate: 2000, provider_currency: "USD", wallet_currency: "ل.س",
      min_daily_budget: 1, quote_minutes: 10, version: "p1" } } };
const adsActions = [];
function adsAction(body) {
  adsActions.push(body.p_action);
  const now = new Date().toISOString();
  if (body.p_action === "save_draft") {
    const id = body.p_id || body.p_request_id;
    const before = adsWorkspace.campaigns.find((c) => c.id === id);
    const draft = { ...before, ...body.p_payload, id, owner_id: "u1", status: before?.status || "draft", created_at: before?.created_at || now, updated_at: now };
    adsWorkspace.campaigns = [draft, ...adsWorkspace.campaigns.filter((c) => c.id !== id)];
    return { ...adsWorkspace, selected_id: id };
  }
  if (body.p_action === "submit") {
    const total = Number(body.p_payload?.approved_total) || 0;
    adsWorkspace.campaigns = adsWorkspace.campaigns.map((c) => (c.id === body.p_id ? { ...c, status: "submitted", submitted_at: now, updated_at: now,
      approval: total ? { approved_total: total, approved_at: now, pricing_version: "p1" } : null } : c));
    adsWorkspace.wallet = { available: adsWorkspace.wallet.available - total, reserved: adsWorkspace.wallet.reserved + total };
    return { ...adsWorkspace, selected_id: body.p_id };
  }
  return adsWorkspace;
}
function adsPrice(payload) {
  const days = payload.budget_type === "daily" ? Number(payload.duration_days) || 1 : 1;
  const provider = Number(payload.wallet_budget) / 2000 || 1;
  const media = Math.round(provider * days * 2000);
  const fee = Math.round(media * 0.1);
  const total = media + fee;
  return { available: true, budget_type: payload.budget_type, daily_budget: payload.budget_type === "daily" ? provider : null, duration_days: Number(payload.duration_days) || 1,
    provider_budget: provider, provider_currency: "USD", fx_rate: 2000, media_budget: media, fee_rate: 0.1, fee, tax_rate: 0, tax: 0, total, wallet_currency: "ل.س",
    balance: adsWorkspace.wallet.available, after_hold: adsWorkspace.wallet.available - total, shortfall: Math.max(0, total - adsWorkspace.wallet.available),
    pricing_version: "p1", account_id: null, expires_at: new Date(Date.now() + 600000).toISOString() };
}
// «أهدافي ← طلبات دعم من فريقكِ» (goals/SupportInbox): a first read that fails, then none, then one open request.
const support = { mode: "fail", closes: [], items: [{ id: "s1", name: "رنا العلي", team: "فريق الياسمين", reason: "customers", note: "بدي مساعدة بأول طلبين لزبونات جداد.",
  shared: { percent: 40, remaining_days: 9 }, created_at: new Date(Date.now() - 2 * 3600000).toISOString(), closed_at: null }] };

const teams = [
  { id: "team", primary: true, name: "فريق الياسمين", join_code: "001234", margin: 7, pending_members: 2, active_members: 18, capacity: 50, capacity_warn: 80, manager_name: "نور الحسن" },
  { id: "two", primary: false, name: "فريق اللوتس", join_code: "032105", margin: 6, pending_members: 0, active_members: 12, capacity: 50, capacity_warn: 80, manager_name: "نور الحسن" },
  { id: "third", primary: false, name: "فريق الورود للعناية بالبشرة والشعر في دمشق وريفها", join_code: "002288", margin: 8, pending_members: 1, active_members: 5, capacity: 45, capacity_warn: 80 },
];
const club = require("./review-plus.cjs").createPlusFixture(statement).club;
const historyReads = [];
function teamAnswer(name, body) {
  const team = teams.find(t => t.id === body.p_team) ?? teams[0];
  const seller = team.primary ? "ريم" : "سارة";
  const net = { credited: team.primary ? 124500 : 86300, reversed: 3500, expected: 19200 };
  const deputy = { credited: 2500, reversed: 0, expected: 400 };
  const gross = { credited: net.credited + 2500, reversed: 3500, expected: 19600 };
  const now = new Date().toISOString();
  if (name === "supervisor_personal_order_context" || name === "personal_order_context" || name === "personal_order_access") return {
    enabled: true, role: "supervisor", team_id: team.id, name: "هدى", phone: "", available: 20000, held: process.env.SALES_SURFACES === "1" ? 4250 : 0,
    teams: teams.map(({ id, name }) => ({ id, name })), areas: [], products: [], offers: [] };
  if (name === "personal_order_list") return [];
  if (name === "supervisor_statement") return { balance: 20000, held: { total: 0 }, entries: [], withdrawals: [], next_before: null };
  if (name === "supervisor_profit_change") return { days: body.p_days, change: 0, reasons: [] };
  if (name === "supervisor_earnings_orders") return { since: now, state: body.p_state, total: 0, rows: [] };
  if (name === "supervisor_earnings") return { team_id: team.id, days: body.p_days, totals: { net, deputy, gross }, by_team: [], by_marketer: [],
    teams: teams.map(t => ({ team_id: t.id, name: t.name, active: true })) };
  if (name === "supervisor_members") return { team_id: team.id, filter: body.p_filter, counts: { all: 1, top: 1, pending: 0, suspended: 0, recent: 1, idle: 0 },
    rows: [{ id: team.id + "-1", name: seller, status: "approved", last_order: now, period_count: 7, period_value: 185000, deputy: false }] };
  if (name === "supervisor_reward_history") {
    historyReads.push(body.p_team);
    return { count: 1, cash: 5000, vouchers: 0, recovered: 0,
      rows: [{ id: team.id + "-gift", kind: "cash", name: seller, amount: 5000, at: now, before: 15000, after: 10000 }] };
  }
  if (name === "supervisor_home") return { team, period_days: 30, since: now, inbox: [], deputy: { team_id: team.id, current: null, pending: null, history: [] },
    figures: { created_count: 27, created_value: 263000, delivered_count: 21, delivered_value: 201000, open_count: 6,
      my_share: net.credited - net.reversed, deputy_share: 2500, returned: 3500, expected: 19200, deputy_expected: 400, held: 0 } };
}

function answer(u, body) {
  const name = u.pathname.split("/").pop();
  if (u.pathname.endsWith("/auth/v1/token")) return body.password === "good" ? { access_token: jwt, refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: exp, user } : [{ error_description: "Invalid login credentials", error: "invalid_grant" }, 400];
  if (u.pathname.endsWith("/auth/v1/settings")) return { external: { google: false }, disable_signup: true };
  if (u.pathname.endsWith("/auth/v1/user")) return { ...user, identities: [] };
  if (u.pathname.endsWith("/auth/v1/logout")) return [null, 204];
  if (u.pathname.endsWith("/functions/v1/app-diagnostics")) return [{ accepted: true }, 202];
  if (u.pathname.endsWith("/functions/v1/ads-meta-connect")) return { available: true, app: true };
  if (name === "ads_member_action") return adsAction(body);
  if (name === "ads_member_price") return adsPrice(body.p_payload || {});
  if (name === "ads_member_posts") return { posts: [], next_offset: null, synced_at: null };
  if (name === "goal_support_inbox") return support.mode === "fail" ? [{ message: "تعذّر تحميل طلبات الدعم الآن." }, 500] : support.mode === "empty" ? [] : support.items;
  if (name === "goal_support_close") {
    support.closes.push(body.p_id);
    support.items = support.items.map((item) => (item.id === body.p_id ? { ...item, closed_at: new Date().toISOString() } : item));
    return null;
  }
  if (role === "supervisor") {
    const data = teamAnswer(name, body);
    if (data) return data;
    if (name === "marketer_club_refresh" || name === "marketer_programme") return club;
  }
  const rpc = {
    staff_password_changed: { must_change_password: false },
    supervisor_session: { state: "active", name: "هدى الأحمد", teams },
    supervisor_storefront_catalog: catalog,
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
    personal_order_context: { enabled: false, held: 0, role, offers: [] }, personal_order_access: { enabled: false, held: 0, role, offers: [] },
    ads_member_workspace: adsWorkspace,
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
  const browser = await playwright[engine].launch({ executablePath: process.env.BROWSER_BINARY || undefined, proxy: { server: "http://127.0.0.1:9", bypass: "localhost,127.0.0.1" } });
  const sizes = {
    android: { viewport: { width: 412, height: 915 }, isMobile: engine === "chromium", hasTouch: true, userAgent: "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0 Mobile Safari/537.36" },
    iphone: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: engine !== "firefox", userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1" },
    narrow: { viewport: { width: 320, height: 640 }, hasTouch: true },
    desktop: { viewport: { width: 1280, height: 800 } },
    landscape: { viewport: { width: 915, height: 412 }, isMobile: engine === "chromium", hasTouch: true, userAgent: "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0 Mobile Safari/537.36" },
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
      if (role === "supervisor" && !/\/personal_order_(context|access)$/.test(u.pathname) && challenges.route(r, u, (data, status = 200) => r.fulfill({ status, contentType: "application/json", body: JSON.stringify(data), headers }))) return;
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
  // A wide window (desktop): the element reads in the centred 760 px column (design/webColumn), not edge to edge.
  // On a phone it simply fits the screen.
  // `{ inside: true }`: a small element (the Plus flower) need only sit within the column, not at its middle.
  const inColumn = async (locator, where, { inside = false } = {}) => {
    const box = await locator.boundingBox();
    assert.ok(box, `${where}: on screen`);
    const width = sizes[device].viewport.width;
    assert.ok(box.x >= -1 && box.x + box.width <= width + 1, `${where}: inside the screen (${Math.round(box.x)}..${Math.round(box.x + box.width)})`);
    if (width > 760) {
      const left = (width - 760) / 2;
      if (inside) {
        assert.ok(box.x >= left - 1 && box.x + box.width <= left + 761, `${where}: within the column (${Math.round(box.x)}..${Math.round(box.x + box.width)}, column ${left}..${left + 760})`);
        return;
      }
      assert.ok(box.width <= 761, `${where}: ${Math.round(box.width)}px wide, not more than the 760 px column`);
      const middle = box.x + box.width / 2;
      assert.ok(Math.abs(middle - width / 2) <= 40, `${where}: centred in the window (middle at ${Math.round(middle)} of ${width})`);
    }
  };
  // Scrolls the element's own scrolling list to it, as a finger would (Playwright's scrollIntoView also moves the
  // app's overflow-hidden frame, which no person can do).
  const reveal = (locator) => locator.evaluate((el) => {
    let n = el.parentElement;
    while (n && !(/(auto|scroll)/.test(getComputedStyle(n).overflowY) && n.scrollHeight > n.clientHeight)) n = n.parentElement;
    if (n) n.scrollTop += el.getBoundingClientRect().top - n.getBoundingClientRect().top - 72;
  });
  // A kit field by its testID, whether the id sits on the input itself or on its frame.
  const fillField = async (id, value) => {
    const el = page.getByTestId(id).first();
    await reveal(el);
    const tag = await el.evaluate((node) => node.tagName);
    await (tag === "INPUT" || tag === "TEXTAREA" ? el : el.locator("input, textarea").first()).fill(value);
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
    if(process.env.MOTION_PARITY==="1"){
      const supervisor=process.env.ROLE==="supervisor"
      if(supervisor){role="supervisor";Object.assign(challenges,{role,enabled:true,challenges:[]})}
      await signIn(supervisor?"فريقي":"أهلاً ليلى")
      await require("./motion-parity.cjs")({page,tap,tab,out,supervisor,original:process.env.SALES_ORIGINAL==="1",errors})
      return
    }
    // Optional isolated suite, including keyboard entry from a scrolled home page.
    if (process.env.SALES_SURFACES === "1") {
      role = "supervisor";
      Object.assign(challenges, { role, enabled: true, challenges: [] });
      const id = key => page.getByTestId(key);
      const hub = id("supervisor-team-entry");
      page.setDefaultTimeout(12000);
      await signIn("فريقي");
      const palette = process.env.SALES_PALETTE || "ناتشر كير";
      const large = process.env.TEXT_SIZE === "larger";
      const original = process.env.SALES_ORIGINAL === "1";
      if (original || large || palette !== "ناتشر كير") {
        await tap(tab("حسابي"));
        await tap(button("مظهر التطبيق"));
        const choice = name => tap(page.getByRole("radio", { name, exact: true }));
        if (original) await choice("الأصلي");
        if (large) await choice("أكبر");
        if (palette !== "ناتشر كير") await choice(palette);
        await tap(button("مراجعة التغييرات"));
        await tap(button("اعتماد المظهر"));
        await page.getByRole("heading", {name:"مظهر التطبيق",exact:true}).waitFor({ state: "hidden" });
        await tap(tab("الرئيسية"));
      }
      await hub.waitFor();
      if (!original) await id("home-shortcuts").evaluate(el => el.scrollIntoView({block:"center"}));
      await shot("sale-home");
      assert.ok(await page.locator("body").evaluate((n, opts) =>
        n.classList.contains(opts.original ? "o102" : "j102") &&
        n.classList.contains("night107") === opts.night &&
        n.classList.contains("large107") === opts.large,
        { original, night: palette === "ليلي", large }));
      await page.waitForFunction(() => !document.querySelector('[data-testid=portal-intro]'));
      await hub.focus();
      await page.keyboard.press("ArrowUp");
      await page.locator(".tm103-option").first().waitFor();
      await page.locator(".tm103-option:focus").waitFor({timeout: 2500});
      await page.keyboard.press("Enter");
      await id("supervisor-app").waitFor();
      await page.locator('[data-testid=supervisor-team-close]:focus').waitFor();
      await page.keyboard.press("Enter");
      await id("supervisor-app").waitFor({state:"hidden"});
      await page.locator('[data-testid=supervisor-team-entry]:focus').waitFor();
      console.log("PASS keyboard return");
      await page.waitForTimeout(430);
      await page.keyboard.press("Enter");
      await id("supervisor-app").waitFor();
      await tap(id("tab-account"));
      await id("team-card").waitFor();
      await shot("sale-team");
      const meter = page.locator('[data-testid=pane-team-card] .ratio102');
      const ratio = await meter.evaluate(n => n.firstElementChild.offsetWidth / n.offsetWidth);
      assert.ok(Math.abs(ratio - 18/50) < .01, "18 of 50 on the team card");
      await tap(id("team-switch"));
      await tap(id("team-switch-third"));
      await id("team-switch-third").waitFor({state:"hidden"});
      await shot("sale-long");
      const noOverlap = await id("team-identity").evaluate(el => {
        const r = document.createRange();
        r.selectNodeContents(el);
        const art = el.parentElement.querySelector(".canopy102 img").getBoundingClientRect();
        return Array.from(r.getClientRects()).filter(x => x.height && x.width).every(x => x.left >= art.right || x.top >= art.bottom || x.bottom <= art.top);
      });
      assert.ok(noOverlap, "team name clears artwork");
      await tap(id("tab-team"));
      await tap(id("members-rewards"));
      await id("team-new-reward").waitFor();
      await shot("sale-rewards");
      assert.ok(await id("team-new-reward").evaluate(el => {
        const reference = document.createElement("i");
        reference.style.backgroundImage = "var(--hero102)";
        el.appendChild(reference);
        const expected = getComputedStyle(reference).backgroundImage;
        reference.remove();
        return expected.includes("linear-gradient") && getComputedStyle(el).backgroundImage === expected;
      }), "the button keeps the opaque gradient beneath its white text");
      const heights = await page.locator(".rail102 button:visible").evaluateAll(ns => ns.map(n => [n.offsetHeight,Number.parseFloat(getComputedStyle(n).fontSize)]));
      assert.ok(heights.length >= 8 && heights.every(([h,size]) => h >= 44 && size >= (large ? 14 : 12)), "reward target size and type");
      console.log("PASS ratio, long team name, rewards",ratio, heights[0]);
      await sideways("rewards");
      await tap(id("supervisor-team-close"));
      await tap(tab("طلباتي"));
      await tap(button("طلباتي من رصيدي"));
      await id("personal-funds").waitFor();
      await shot("sale-wallet");
      assert.ok(await id("personal-funds").evaluate(el => {
        const art = el.querySelector(".canopy102 img").getBoundingClientRect();
        const held = el.querySelector('[data-testid="funds-value"]').nextElementSibling;
        return held.textContent.includes("محجوز") && held.getBoundingClientRect().top >= art.bottom;
      }), "the held amount clears the wallet");
      await sideways("personal funds");
      assert.deepEqual(errors, []);
      console.log("PASS isolated sales surfaces", tag, palette, large, original);
      return;
    }
    if (process.env.JASMINE_TEAM === "1") {
      role = "supervisor";
      Object.assign(challenges,{role, enabled:true, challenges:[]});
      await page.addInitScript(() => localStorage.setItem("naturecare-install-invite", JSON.stringify({ installed: true })));
      await signIn("فريقي");
      await page.getByTestId("bottom-navigation").getByTestId("jasmine-icon-home").waitFor();
      await shot("jasmine-supervisor");
      const dock=page.getByTestId("supervisor-team-entry");
      await tap(tab("حسابي"));
      await page.waitForTimeout(650);
      await shot("jasmine-account");
      const header=await page.getByTestId("shell-header").boundingBox();
      for (const locator of [dock,page.getByTestId("portal-logo")]) {
        const box=await locator.boundingBox();
        assert.ok(box && box.y<header.y+header.height,"both shortcuts stay in the header");
      }
      const teamBox=await dock.boundingBox();
      await page.mouse.move(teamBox.x+teamBox.width/2,teamBox.y+teamBox.height/2);
      await page.mouse.down();
      await page.waitForTimeout(700);
      await page.mouse.up();
      await page.getByTestId("orbit-dismiss").waitFor();
      await shot("jasmine-orbit");
      assert.equal(await page.locator('[data-testid^=orbit-][role=button]').count(),4);
      assert.ok(await page.getByTestId("portal-logo").isVisible());
      await page.getByTestId("orbit-dismiss").click({position:{x:8,y:8}});
      await tap(dock);
      await page.getByTestId("supervisor-app").waitFor();
      await shot("jasmine-team");
      await sideways("فريقي");
      await page.getByTestId("portal-intro").waitFor({ state: "detached" });
      const picker = page.getByTestId("team-switch");
      const box = await picker.boundingBox();
      assert.ok(box && box.width >= 44 && box.height >= 44, "the team selector keeps a real touch target");
      await tap(picker);
      await tap(page.getByTestId("team-switch-third"));
      await page.getByTestId("team-switch-third").waitFor({state:"hidden"});
      await page.getByRole("button", { name: /الفريق الحالي.*فريق الورود/ }).waitFor();
      await sideways("فريقي");
      await tap(picker);
      await tap(page.getByTestId("team-switch-team"));
      await page.getByTestId("team-switch-team").waitFor({state:"hidden"});
      await page.getByRole("button", { name: /الفريق الحالي.*فريق الياسمين/ }).waitFor();
      await tap(page.getByTestId("tab-team"));
      await shot("jasmine-team-members");
      await tap(page.getByTestId("team-store"));
      await page.getByTestId("supervisor-app").waitFor({state:"hidden"});
      await page.getByTestId("bottom-navigation").getByRole("tab",{name:"الرئيسية",exact:true,selected:true}).waitFor();
      await shot("jasmine-return");
      assert.deepEqual(errors, []);
      console.log("Jasmine supervisor passed",tag);
      return;
    }
    // TEAM_ACCESS=1 runs the isolated gesture journey on a phone viewport without replaying unrelated checkout flows.
    if (process.env.TEAM_ACCESS === "1") {
      role = "supervisor";
      Object.assign(challenges, { role, enabled: true, challenges: [] });
      await signIn("فريقي");
      await require("./choose-original.cjs")(page);
      await require("./team-access.cjs")({ page, tap, tab, button, reveal, shot });
      assert.deepEqual(errors, [], "no runtime errors");
      console.log("team gestures passed:", tag);
      return;
    }
    await signIn("أهلاً ليلى");
    // This walk checks the original welcome and catalogue actions. New
    // accounts start on Jasmine's daily summary, so use the real switch.
    await require("./choose-original.cjs")(page);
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
    // The header and the home's cards read in the column on a wide window.
    await inColumn(page.getByTestId("shell-header").filter({ visible: true }).first(), "home header");

    if (walk) {
      await tap(tab("المنتجات")); await shot("03-products", false);
      await tap(tab("طلباتي")); await page.getByRole("button", { name: /^طلب 101،/ }).waitFor(); await shot("04-orders", false);
      await tap(page.getByRole("button", { name: /^طلب 102،/ })); await page.getByRole("heading", { name: "طلب 102", exact: true }).waitFor(); await shot("05-order", false);
      await sideways("order");
      await back();
      // The notification centre, the cart and a product on every size (the design review's walk).
      await tap(tab("الرئيسية"));
      await tap(page.getByRole("button", { name: /^الإشعارات/ }).filter({ visible: true }).first());
      await page.waitForTimeout(700); await shot("05b-notifications", false); await sideways("notifications");
      await back();
      await tap(page.getByRole("button", { name: /السلة/ }).filter({ visible: true }).first());
      await page.waitForTimeout(500); await shot("05c-cart", false); await sideways("cart");
      await back();
      await tap(tab("المنتجات"));
      await tap(page.getByText("كريم مرطّب", { exact: true }).filter({ visible: true }).last());
      await page.waitForTimeout(700); await shot("05d-product", false); await sideways("product");
      await back();
      // NatureCare Plus from the flower and back into it: on a wide window the flight starts and ends in the column.
      await tap(tab("الرئيسية"));
      const flower = page.getByTestId("portal-logo").filter({ visible: true }).first();
      await flower.waitFor({ timeout: 10000 });
      await inColumn(flower, "the Plus flower", { inside: true });
      await tap(flower);
      await page.waitForTimeout(160); await page.screenshot({ path: path.join(out, `${tag}-05e-plus-flight-in.png`) });
      await page.waitForTimeout(1400); await shot("05f-plus", false); await sideways("plus");
      await back();
      await page.waitForTimeout(160); await page.screenshot({ path: path.join(out, `${tag}-05g-plus-flight-out.png`) });
      await page.waitForTimeout(1400);
      await flower.waitFor({ timeout: 10000 });
      await inColumn(flower, "the Plus flower, back home", { inside: true });
      await shot("05h-plus-home-again", false);
    }

    // «الأمان»: device protection is explained on the web, with «إخفاء المبالغ والأرباح» right there.
    await tap(tab("حسابي"));
    await button("الأمان").waitFor();
    await shot("06-account", false);
    await tap(button("الأمان"));
    const note = page.getByTestId("protection-web");
    await note.waitFor();
    await note.scrollIntoViewIfNeeded();
    assert.ok(await note.getByText("حماية هذا الجهاز", { exact: true }).isVisible());
    // On a wide window the card, its label and its switch sit together in the column (they were 1,100 px apart).
    await inColumn(note, "device protection card");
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
    const trackingAndroid = await page.getByTestId("tracking-elsewhere").getByText(/أندرويد/).count();
    assert.equal(trackingAndroid > 0, /Android/.test(sizes[device].userAgent || ""), "the tracking note names Android only to an Android visitor");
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
        // Every corner radius the composer's face (testID composer-face) shows during the turn: each style write on it,
        // and a sample every frame, so a radius interpolated frame by frame cannot slip through.
        window.__radii = new Set();
        window.__writes = 0;
        const face = () => document.querySelector('[data-testid="composer-face"]');
        const note = (el) => { if (el && el.style.borderBottomLeftRadius) window.__radii.add(el.style.borderBottomLeftRadius); };
        const seen = new MutationObserver((list) => {
          for (const m of list) if (m.target.getAttribute && m.target.getAttribute("data-testid") === "composer-face") { window.__writes += 1; note(m.target); }
        });
        seen.observe(document.body, { subtree: true, attributes: true, attributeFilter: ["style"] });
        let sampling = true;
        const sample = () => { note(face()); if (sampling) requestAnimationFrame(sample); };
        requestAnimationFrame(sample);
        window.__stopRadii = () => { sampling = false; seen.disconnect(); };
      });
      await tap(request);
      await page.getByTestId("composer-body").waitFor();
      await page.waitForTimeout(900);
      const { radii, writes } = await page.evaluate(() => { window.__stopRadii(); return { radii: [...window.__radii], writes: window.__writes }; });
      assert.ok(radii.length >= 1, "the composer's face was seen during the turn");
      assert.ok(writes >= 1, "the turn was seen writing the face's style");
      assert.ok(radii.length <= 2, `the turn shows the corner radius in one or two values, not a new one every frame (${radii.join(", ")})`);
      await shot("11-pickup-composer");
      await tap(button("إغلاق"));
      await page.getByTestId("composer-body").waitFor({ state: "detached" });
    }

    // A supervisor: «إعلاناتي ← اربطي فيسبوك» in the browser leads with adding by link.
    role = "supervisor";
    Object.assign(challenges, { role: "supervisor", enabled: true, challenges: [] });
    await page.context().close();
    page = await open();
    await signIn("فريقي");
    await tap(page.getByTestId("supervisor-team-entry"));
    await tap(page.getByTestId("tab-account"));
    const id = key => page.getByTestId(key);
    const switchTeam = async key => {
      await tap(id("team-switch"));
      await id("team-switch-" + key).waitFor();
      await tap(id("team-switch-" + key));
      await id("team-switch-" + key).waitFor({ state: "hidden" });
    };
    await id("team-card").waitFor();
    assert.equal(await id("leader-entry").count(), 0);
    assert.equal(await id("team-code-share-value").innerText(), "001234");
    await shot("11a-team-card");
    await sideways("team identity");
    await inColumn(id("team-card"), "team identity");
    await tap(id("team-switch"));
    await id("team-switch-third").waitFor();
    await shot("11b-team-switch");
    await tap(id("team-switch-two"));
    await id("team-switch-two").waitFor({ state: "hidden" });
    await id("team-code-share-value").filter({ hasText: "032105" }).waitFor();
    await tap(id("manage-finance"));
    await id("earnings").filter({ hasText: "82,800" }).waitFor();
    assert.equal(await id("reward-search").count(), 0);
    await shot("11c-finance");
    await sideways("finance");
    await inColumn(id("earnings"), "team finance");
    await tap(id("toggle-amounts"));
    await id("earnings-net").filter({ hasText: "••••" }).waitFor();
    assert.doesNotMatch(await id("earnings").innerText(), /82,800|86,300|19,200|3,500/);
    await tap(id("toggle-amounts"));
    await switchTeam("team");
    await id("earnings-net").filter({ hasText: "121,000" }).waitFor();
    await tap(id("earnings-open"));
    await tap(id("earnings-team"));
    await tap(id("earnings-team-two"));
    await id("earnings-totals").filter({ hasText: "82,800" }).waitFor();
    await tap(id("supervisor-back"));
    await id("earnings-net").filter({ hasText: "121,000" }).waitFor();
    await tap(id("statement-open"));
    await id("statement-balance").waitFor();
    await tap(id("supervisor-back"));
    assert.deepEqual(historyReads, []);
    await tap(id("tab-team"));
    await tap(id("members-rewards"));
    await id("cash-row").filter({ hasText: "ريم" }).waitFor();
    await shot("11d-rewards");
    await sideways("member rewards");
    await switchTeam("two");
    await id("cash-row").filter({ hasText: "سارة" }).waitFor();
    assert.deepEqual(historyReads, ["team", "two"]);
    await tap(id("team-new-reward"));
    await id("member-سارة").waitFor();
    await tap(button("إلغاء"));
    await id("cash-row").waitFor();
    await tap(id("supervisor-team-close"));
    await tap(tab("طلباتي"));
    await tap(button("طلباتي من رصيدي"));
    await page.getByText("لا طلبات شخصية بعد", { exact: true }).waitFor();
    await back();
    await tap(id("portal-logo").filter({ visible: true }).first());
    await tap(tab("الأهداف"));
    await tap(tab("أهداف الفريق التعاونية"));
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
    }
    // «أهدافي ← طلبات دعم من فريقكِ»: a read that fails (with retry), none, then one request she marks as contacted.
    await tap(tab("أهدافي الخاصة"));
    const inbox = page.getByTestId("support-inbox-problem");
    await inbox.waitFor({ timeout: 15000 });
    await shot("12e-support-inbox-problem");
    support.mode = "empty";
    await tap(inbox.getByRole("button", { name: "إعادة المحاولة", exact: true }));
    await page.getByTestId("support-inbox-empty").waitFor();
    await shot("12f-support-inbox-empty", false);
    support.mode = "items";
    await tap(tab("أهداف الفريق التعاونية"));
    await tap(tab("أهدافي الخاصة"));
    const contacted = page.getByTestId("support-inbox").getByRole("button", { name: "تمّ التواصل", exact: true });
    await contacted.waitFor({ timeout: 15000 });
    assert.ok(await page.getByText("تحتاج الدعم في: الوصول إلى عملاء", { exact: true }).isVisible());
    await inColumn(page.getByTestId("support-inbox"), "support inbox");
    await shot("12g-support-inbox-request");
    await tap(contacted);
    await page.getByText("سُجّل أنكِ تواصلتِ معها", { exact: true }).first().waitFor();
    await contacted.waitFor({ state: "detached" });
    assert.deepEqual(support.closes, ["s1"]);
    await shot("12h-support-inbox-contacted");
    await sideways("support inbox");
    await tap(tab("أهداف الفريق التعاونية"));

    await tap(page.getByTestId("plus-nav-ads"));
    await page.getByTestId("ads-tab-pages").waitFor();
    await shot("13-ads-home", false);
    await tap(page.getByTestId("ads-tab-pages"));
    await page.getByTestId("ads-connect-facebook").waitFor({ timeout: 15000 });
    // The browser's entries say what they open: adding by link leads, and the two others explain it.
    assert.equal((await page.getByTestId("ads-connect-facebook").innerText()).trim(), "فيسبوك: كيف أضيفها؟");
    assert.equal((await page.getByTestId("ads-connect-instagram").innerText()).trim(), "إنستغرام: كيف أضيفه؟");
    await shot("13b-ads-pages");
    await tap(page.getByTestId("ads-connect-facebook"));
    const web = page.getByTestId("ads-connect-web");
    await web.waitFor();
    assert.equal(await page.getByTestId("ads-connect-begin").count(), 0, "no «المتابعة مع فيسبوك» in the browser");
    await page.getByRole("heading", { name: "كيف أضيف صفحتي؟", exact: true }).waitFor();
    assert.equal(await page.getByRole("heading", { name: "اربطي فيسبوك", exact: true }).count(), 0, "the sheet promises no connection");
    // The four steps as the journey runs: the request, her approval in Meta when the card asks, the team's check.
    await web.getByText(/«اطلبي التفويض»/).waitFor();
    await web.getByText(/«وافقتُ في Meta»/).waitFor();
    await web.getByText(/«جاهز للإعلان»/).waitFor();
    assert.equal(await web.getByText(/متل الربط تماماً/).count(), 0);
    const android = await web.getByText(/أندرويد/).count();
    assert.equal(android > 0, /Android/.test(sizes[device].userAgent || ""), "Android is named only to an Android visitor");
    await shot("14-ads-connect-web");
    await tap(page.getByTestId("ads-connect-manual"));
    await page.getByTestId("ads-connect-web").waitFor({ state: "detached" });
    await page.getByTestId("ads-page-label").waitFor();
    await page.waitForTimeout(500);
    await shot("15-ads-add-by-link");
    await sideways("ads");
    await tap(button("إغلاق"));
    await page.getByTestId("ads-page-label").waitFor({ state: "detached" });

    // The ad wizard in the browser, through its three quick steps to the funding (the server's price and the cap she
    // approves) and the send.
    await tap(page.getByTestId("ads-tab-home"));
    await tap(page.getByTestId("ads-create"));
    await page.getByTestId("ads-creative-post").waitFor({ timeout: 15000 });
    assert.equal((await page.getByTestId("ads-wizard-connect-facebook").innerText()).trim(), "كيف أضيف صفحة فيسبوك؟");
    await tap(page.getByTestId("ads-creative-post"));
    await fillField("ads-creative-url", "https://www.facebook.com/naturecare.jasmine/posts/1234567890");
    await shot("16-ads-wizard-1", false);
    await sideways("ads wizard step 1");
    await tap(page.getByTestId("ads-next"));
    await page.waitForTimeout(500);
    await shot("16-ads-wizard-2", false);
    await sideways("ads wizard step 2");
    await tap(page.getByTestId("ads-next"));
    await page.getByTestId("ads-region").waitFor();
    await fillField("ads-region", "دمشق");
    await fillField("ads-budget", "4000");
    await page.getByTestId("ads-cap").waitFor({ timeout: 15000 });
    await reveal(page.getByTestId("ads-money"));
    await inColumn(page.getByTestId("ads-money"), "ads funding");
    assert.doesNotMatch(await page.locator("body").innerText(), /USD|AED|دولار|درهم|سعر الصرف/);
    await shot("16-ads-wizard-funding");
    await sideways("ads wizard funding");
    await reveal(page.getByTestId("ads-cap"));
    await tap(page.getByTestId("ads-submit"));
    await page.getByText(/أُرسل الطلب/).first().waitFor({ timeout: 15000 });
    assert.ok(adsActions.includes("submit"), "the request was sent with her approval");
    assert.ok(adsWorkspace.campaigns[0]?.approval?.approved_total > 0, "the cap she approved was sent");
    await shot("16-ads-wizard-sent");
    await sideways("ads sent");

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
