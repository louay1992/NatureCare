// Back, the address and screen motion in the production marketer web (owner, 7 December 2026: the web app works like the
// phone app). Served like web.nature-care.net (every path the page, /marketer/* as files, the site's CSP from
// netlify.toml), against a fake NatureCare server: nothing reaches the real backend.
//
//   node tests/e2e/web-navigation.cjs <dist/marketer> <screenshots dir>
//   ENGINE=webkit DEVICE=iphone | DEVICE=android (default) | DEVICE=narrow (320 px) | DEVICE=desktop (1280 px)
//
// Checks: the browser's Back (the Android gesture and the iOS swipe go through the same history) closes the topmost
// layer (registration, an order, the notification centre, a sheet, the products' full list), tab by tab back to home,
// and only then leaves; the address names the screen, so a reload restores it; push links open their screen once and
// leave the address; entrances follow the move (forward from the left, Back from the right, a tab fades) and stop at
// once when reduced motion is turned on while the app is open.
// PLAYWRIGHT_PATH: a Playwright install whose browsers are present (default: this app's).
const playwright = require(process.env.PLAYWRIGHT_PATH || "playwright");
const http = require("http");
const fs = require("fs");
const path = require("path");
const assert = require("node:assert/strict");

const root = path.resolve(process.argv[2] || "../../dist/marketer");
const out = path.resolve(process.argv[3] || "shots/navigation");
fs.mkdirSync(out, { recursive: true });
const device = process.env.DEVICE || "android";
const engine = process.env.ENGINE || (device === "iphone" ? "webkit" : "chromium");
const toml = fs.readFileSync(path.join(__dirname, "../../../../netlify.toml"), "utf8");
const csp = toml.match(/Content-Security-Policy = "([^"]+)"/)[1];

const ORDER = "6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b";
const PICKUP = "11111111-2222-4333-8444-555555555555";
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const exp = Math.floor(Date.now() / 1000) + 3600;
const jwt = `${b64({ alg: "HS256" })}.${b64({ sub: "u1", exp, role: "authenticated" })}.sig`;
const user = { id: "u1", aud: "authenticated", role: "authenticated", email: "0912345678@sales.naturecare.local", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" };
const img = "https://img.test/p.png";
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAHnOcQAAAAABJRU5ErkJggg==", "base64");
const product = (i, name, price, cat) => ({ id: "p" + i, name, category_id: cat, description: "وصف " + name, price, max_profit: 5000, max_order_qty: 20, media: [{ kind: "image", url: img }] });
const catalog = { categories: [{ id: "c1", name: "العناية بالبشرة" }, { id: "c2", name: "العناية بالشعر" }], provinces: [{ id: "pr1", name: "دمشق" }], areas: [{ id: "a1", name: "المزة", province_id: "pr1" }],
  products: [product(1, "كريم مرطّب", 45000, "c1"), product(2, "شامبو بالأعشاب الطبيعية للشعر الجاف والمتضرر", 30000, "c2"), product(3, "سيروم فيتامين سي", 80000, "c1")] };
const orders = [{ id: ORDER, order_no: 101, status: "new", customer_name: "ريم أحمد", customer_phone: "0933111222", customer_address: "المزة", created_at: new Date().toISOString(), delivery_fee: 5000, total: 55000, assignment_reason: null, items: [{ name: "كريم مرطّب", qty: 1, unit_price: 50000, profit: 5000 }], adjustments: [] }];
const statement = { balance: 120000, held: 20000, settings: { enabled: true, min: 100, note: "", fee: 5000 }, entries: [], withdrawals: [
  { id: PICKUP, request_no: 44, status: "pending", amount: 20000, fee: 5000, net: 15000, captain: "سامي", area: "المزة", area_id: "a1", recipient_name: "ريم", recipient_phone: "0933123456", revision: 0, requested_at: new Date().toISOString(), decided_at: null }] };
const activity = { notices: [{ id: "n1", kind: "order", title: "طلب 101", body: "تحديث من الكابتن", order_id: ORDER, created_at: new Date().toISOString(), read_at: null }], unread: 1, followups: [] };

function answer(u, method, body) {
  const name = u.pathname.split("/").pop();
  if (u.pathname.endsWith("/auth/v1/token")) return body.password === "good" ? { access_token: jwt, refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: exp, user } : [{ error_description: "Invalid login credentials", error: "invalid_grant" }, 400];
  if (u.pathname.endsWith("/auth/v1/settings")) return { external: { google: false }, disable_signup: true };
  if (u.pathname.endsWith("/auth/v1/user")) return { ...user, identities: [] };
  if (u.pathname.endsWith("/auth/v1/logout")) return [null, 204];
  if (u.pathname.endsWith("/functions/v1/app-diagnostics")) return [{ accepted: true }, 202];
  const rpc = {
    staff_password_changed: { must_change_password: false },
    staff_my_profile: { name: "ليلى حسن", role: "marketer", team: "فريق دمشق", membership: "approved", province: "دمشق", must_change_password: false },
    marketer_home_card_feed: [], app_brand_logo: null, marketer_live_orders: { as_of: new Date().toISOString(), orders: [] },
    marketer_home_preferences: { cards: [], goal: null }, marketer_order_edit_requests: [], marketer_activity: activity, marketer_read_notice: null,
    marketer_profit_preferences: {}, marketer_account: { id: "u1", name: "ليلى حسن", phone: "0912345678", avatar_path: null },
    commerce_catalog: catalog, commerce_my_orders: orders, marketer_order_history: orders, commerce_my_order_events: [],
    marketer_order_followup: null, marketer_order_revisions: null, earnings_my_statement: statement,
    goals_home: { enabled: false }, team_challenges: { enabled: false }, marketer_register_provinces: [{ id: "pr1", name: "دمشق" }],
    marketer_google_signup_status: { available: false, eligible: false },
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
  const browser = await playwright[engine].launch();
  const sizes = {
    android: { viewport: { width: 412, height: 915 }, isMobile: engine === "chromium", hasTouch: true, userAgent: "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0 Mobile Safari/537.36" },
    iphone: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: engine !== "firefox", userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1" },
    narrow: { viewport: { width: 320, height: 640 }, hasTouch: true },
    desktop: { viewport: { width: 1280, height: 800 } },
  };
  const ctx = await browser.newContext({ ...sizes[device], deviceScaleFactor: 1, locale: "ar" });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error" && /BackHandler is not supported/.test(m.text())) errors.push(m.text()); });
  await page.route("https://img.test/**", (r) => r.fulfill({ body: png, contentType: "image/png" }));
  await page.route("https://kppfaheorfkpifihjcpw.supabase.co/**", async (r) => {
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
    if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers });
    const u = new URL(r.request().url());
    let body = {};
    try { body = JSON.parse(r.request().postData() || "{}"); } catch { /* not JSON */ }
    const result = answer(u, r.request().method(), body);
    const [data, status] = Array.isArray(result) && result.length === 2 && typeof result[1] === "number" ? result : [result, 200];
    return r.fulfill({ status, contentType: "application/json", body: status === 204 ? "" : JSON.stringify(data), headers });
  });
  const tag = `${device}-${engine}`;
  const shot = async (name) => { await page.waitForTimeout(450); await page.screenshot({ path: path.join(out, `${tag}-${name}.png`) }); console.log("capture:", name); };
  const address = () => { const u = new URL(page.url()); return u.pathname + decodeURIComponent(u.search); };
  const historyState = () => page.evaluate(() => ({ length: history.length, nc: history.state && history.state.nc }));
  const tap = (locator) => (sizes[device].hasTouch ? locator.tap() : locator.click());
  const back = async () => { await page.goBack({ waitUntil: "commit" }).catch(() => {}); await page.waitForTimeout(350); };
  try {
    await page.goto(base + "/");
    await page.waitForSelector('input[aria-label="رقم الموبايل"]');

    // Registration: Back returns to sign-in, with the app still loaded (it used to leave the site and lose the form).
    await tap(page.getByRole("button", { name: "مسوّقة جديدة؟ أنشئي حساباً", exact: true }));
    await page.getByRole("heading", { name: "إنشاء حساب مسوّقة", exact: true }).waitFor();
    await page.fill('input[aria-label="الاسم الكامل"]', "سلمى محمد");
    // The page turn ends first (a Back during the turn is ignored, as on the phone).
    await page.waitForTimeout(700);
    await back();
    await page.getByRole("heading", { name: "تسجيل الدخول", exact: true }).waitFor();
    assert.equal(new URL(page.url()).origin, base, "Back from registration stays in the app");
    await shot("01-register-back-to-sign-in");

    await page.fill('input[aria-label="رقم الموبايل"]', "0912345678");
    await page.fill('input[aria-label="كلمة المرور"]', "good");
    await tap(page.locator('[aria-label="تسجيل الدخول"]'));
    await page.waitForSelector("text=أهلاً ليلى");
    assert.equal(address(), "/", "home with nothing open writes no screen");
    await shot("02-home");

    // A tab: the address names it, the screen fades in, Back returns home.
    await tap(page.getByRole("tab", { name: "طلباتي", exact: true }));
    await page.getByRole("button", { name: /^طلب 101،/ }).waitFor();
    assert.equal(address(), "/?s=orders");
    assert.equal(await page.title(), "طلباتي · مسوّقة NatureCare");
    // An order: forward, and the address names it.
    await tap(page.getByRole("button", { name: /^طلب 101،/ }));
    // The order enters with an animation of its own (the default «تلاشي»): the control for the reduced-motion check below.
    const entrance = await page.waitForFunction(() => document.getAnimations().map((a) => a.effect.target.matches("[data-testid=shell-layer]") ? a.animationName : "").find(Boolean), null, { timeout: 2000 });
    assert.equal(await entrance.jsonValue(), "FadeIn");
    await page.getByRole("heading", { name: "طلب 101", exact: true }).waitFor();
    await page.waitForFunction(() => location.search.includes("order:"));
    assert.equal(address(), "/?s=orders/order:" + ORDER);
    assert.equal((await historyState()).nc, "guard", "one entry of the app's own while something can close");
    await shot("03-order");

    // Reload: the same order comes back, and Back still closes it.
    await page.reload();
    await page.waitForFunction(() => location.search.includes("order:"));
    await page.getByRole("heading", { name: "طلب 101", exact: true }).waitFor();
    await shot("04-order-after-reload");
    const sideways = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert.ok(sideways <= 0, `the restored screen leaves the page ${sideways}px wider than the screen`);
    await back();
    await page.getByRole("button", { name: /^طلب 101،/ }).waitFor();
    assert.equal(address(), "/?s=orders", "Back closed the restored order");
    await shot("05-back-to-orders");
    await back();
    await page.waitForSelector("text=أهلاً ليلى");
    assert.equal(address(), "/", "Back from a tab returns home");

    // The notification centre (its own BackHandler listener, now on the web too).
    await tap(page.getByRole("button", { name: /الإشعارات/ }).first());
    await page.getByText("تحديث من الكابتن").first().waitFor();
    await shot("06-notification-centre");
    await back();
    await page.getByText("تحديث من الكابتن").first().waitFor({ state: "hidden" });
    await page.waitForSelector("text=أهلاً ليلى");

    // Push links open their screen once and leave the address.
    await page.goto(base + "/marketer.html?order=" + ORDER);
    await page.waitForFunction(() => location.search.includes("order:"));
    assert.equal(address(), "/marketer.html?s=orders/order:" + ORDER, "the link's parameters are gone, the screen it opened is named");
    await page.getByRole("heading", { name: "طلب 101", exact: true }).waitFor();
    await shot("07-push-link-order");
    await page.goto(base + "/marketer.html?notification=1");
    await page.getByText("تحديث من الكابتن").first().waitFor();
    assert.ok(!address().includes("notification="), "the notification link is cleaned");
    await page.goto(base + "/marketer.html?pickup=" + PICKUP);
    await page.waitForFunction(() => location.search.includes("wallet:pickups"));
    await page.getByText("تفاصيل طلب القبض").waitFor();
    await page.waitForTimeout(700); // the sheet's rise has settled
    await shot("08-push-link-pickup");
    await page.goto(base + "/marketer.html?invest=1");
    await page.waitForFunction(() => location.search.includes("invest:hub"));
    assert.ok(!address().includes("invest=1"));
    await page.waitForTimeout(400);
    await shot("09-push-link-invest");

    // Reduced motion turned on while the app is open: the next screen enters at once.
    await page.goto(base + "/");
    await page.waitForSelector("text=أهلاً ليلى");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await tap(page.getByRole("tab", { name: "طلباتي", exact: true }));
    await tap(page.getByRole("button", { name: /^طلب 101،/ }));
    await page.waitForFunction(() => location.search.includes("order:"));
    // The screen's entrance is a CSS animation on its own element (FadeIn…, or a keyframe Reanimated generated); none runs.
    const animated = await page.evaluate(() => document.getAnimations().filter((a) => a.effect.target.matches("[data-testid=shell-layer]")).map((a) => a.animationName));
    assert.deepEqual(animated, [], "no screen animation runs under reduced motion");
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await back(); await back();
    await page.waitForSelector("text=أهلاً ليلى");

    // From home with nothing open, Back leaves the app (no dead press, no trap).
    const before = page.url();
    await back();
    await page.waitForTimeout(400);
    assert.notEqual(page.url(), before, "Back from home leaves");
    assert.deepEqual(errors, [], "no runtime errors and no 'BackHandler is not supported' noise");
    console.log("web navigation journey passed:", tag);
  } finally {
    await browser.close();
    server.close();
  }
});
