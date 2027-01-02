// Back, the address and screen motion in the production marketer web (owner, 7 December 2026: the web app works like the
// phone app). Served like web.nature-care.net (every path the page, /marketer/* as files, the site's CSP from
// netlify.toml), against a fake NatureCare server: nothing reaches the real backend.
//
//   node tests/e2e/web-navigation.cjs <dist/marketer> <screenshots dir> <the site's netlify.toml>
//   ENGINE=webkit DEVICE=iphone | DEVICE=android (default) | DEVICE=narrow (320 px) | DEVICE=desktop (1280 px)
//   e.g. from apps/marketer: node tests/e2e/web-navigation.cjs ../../dist/marketer out/shots/navigation ../../netlify.toml
//
// Checks: the browser's Back (the Android gesture and the iOS swipe go through the same history) closes the topmost
// layer (registration, an order, the notification centre, a sheet, the products' full list), tab by tab back to home,
// and only then leaves; a sheet over a tab closes alone (the screen under it stays), a sheet with unsaved changes asks
// first (as Android's Back does), a pickup opened by its push link closes to the pickups list; the address names the
// screen, so a reload restores it, and a hand-made address keeps the app's entry gates; push links open their screen
// once and leave the address; shared entrances rise from the card, brake into the header and stop at once when reduced motion is turned on while the app is open.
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
// The site's headers file is an argument, like the build: the workflow that runs this journey names it and lists it in
// its paths filter (.github/workflows/marketer-web-navigation.yml), and the checks that never run it do not read it.
if (!process.argv[4]) throw Error("usage: node tests/e2e/web-navigation.cjs <dist/marketer> <screenshots dir> <the site's netlify.toml>");
const toml = fs.readFileSync(path.resolve(process.argv[4]), "utf8");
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
const orders = [{ id: ORDER, order_no: 101, status: "new", customer_name: "ريم أحمد", customer_phone: "0933111222", customer_address: "المزة", created_at: new Date().toISOString(), delivery_fee: 5000, total: 55000, assignment_reason: null, items: [{ name: "كريم مرطّب", qty: 1, unit_price: 50000, profit: 5000 }], adjustments: [] },
  // Older delivered orders, so the list scrolls (Back keeps its offset, below).
  ...Array.from({ length: 24 }, (_, k) => ({ id: `00000000-0000-4000-8000-0000000000${String(k + 10)}`, order_no: 80 - k, status: "delivered", customer_name: "سلمى الحسن",
    customer_phone: "0933111" + String(300 + k), customer_address: "المالكي", created_at: new Date(Date.now() - (k + 1) * 86400000).toISOString(), delivered_at: new Date(Date.now() - (k + 1) * 86400000).toISOString(),
    delivery_fee: 5000, total: 55000, assignment_reason: null, items: [{ name: "كريم مرطّب", qty: 1, unit_price: 50000, profit: 5000 }], adjustments: [] }))];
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
    // The personal shop is closed for this account: a restored personal-shop screen must not come back.
    personal_order_context: { enabled: false, held: 0, role: "marketer", offers: [] }, personal_order_access: { enabled: false, held: 0, role: "marketer", offers: [] },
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
  // Nothing may reach the real backend: the worker (web/sw.js, tests/e2e/web-pwa.cjs) is kept out, because once it
  // controls the page WebKit sends the page's requests through it past every route, and the browser's proxy refuses
  // every host but this machine.
  const browser = await playwright[engine].launch({ proxy: { server: "http://127.0.0.1:9", bypass: "localhost,127.0.0.1" } });
  const sizes = {
    android: { viewport: { width: 412, height: 915 }, isMobile: engine === "chromium", hasTouch: true, userAgent: "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0 Mobile Safari/537.36" },
    iphone: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: engine !== "firefox", userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1" },
    narrow: { viewport: { width: 320, height: 640 }, hasTouch: true },
    desktop: { viewport: { width: 1280, height: 800 } },
  };
  const ctx = await browser.newContext({ ...sizes[device], deviceScaleFactor: 1, locale: "ar", serviceWorkers: "block" });
  // The install invitation (src/live/web/InstallInvite.tsx) opens by itself on a first visit; these journeys are about
  // other things, so it is marked as already installed (tests/e2e/web-pwa.cjs covers it).
  await ctx.addInitScript(() => { try { localStorage.setItem("naturecare-install-invite", JSON.stringify({ installed: true })); } catch { /* storage refused */ } });
  const page = await ctx.newPage();
  const errors = [];
  // WebKit reports the requests a navigation (page.goto) cuts short as "… due to access control checks"; the fake server
  // answers every request with CORS headers, so that message only ever means a request cut short by a navigation.
  page.on("pageerror", (e) => { if (!(engine === "webkit" && /due to access control checks/.test(e.message))) errors.push(e.message); });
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
  // Home with nothing open (the welcome carousel's slides make the greeting text an unreliable marker on its own).
  const atHome = () => page.getByRole("tab", { name: "الرئيسية", exact: true, selected: true }).waitFor()
    .then(() => page.waitForFunction(() => !location.search && !document.querySelector('[role="dialog"]')));
  const back = async () => { await page.goBack({ waitUntil: "commit" }).catch(() => {}); await page.waitForTimeout(350); };
  try {
    await page.goto(base + "/");
    await page.waitForSelector('input[aria-label="رقم الموبايل"]');

    // Registration: Back returns to sign-in, with the app still loaded (it used to leave the site and lose the form).
    await tap(page.getByRole("button", { name: "إنشاء حساب جديد", exact: true }));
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
    assert.equal(await page.title(), "طلباتي · NatureCare");
    // An order: forward, and the address names it. WebKit can finish the entrance before tap() returns.
    // Sample the live animation when the layer is inserted, before the first paint. This also checks
    // that the order really animates, as a control for the reduced-motion check below.
    await page.evaluate(() => {
      const observer = new MutationObserver(() => {
        const run = document.getAnimations().find(a => a.effect.target.matches("[data-testid=shell-layer]") && a.effect.getKeyframes().length > 10);
        if (!run) return;
        const positions = run.effect.getKeyframes().map(frame => {
          const m = new DOMMatrix(frame.transform);
          return [m.m41,m.m42,Number(frame.opacity)];
        });
        window.orderEntrance = {positions, shared:!!document.querySelector("[data-nc-hero=order]"), delay: run.effect.getTiming().delay};
        observer.disconnect();
      });
      observer.observe(document.body, { childList: true, subtree: true });
    });
    await tap(page.getByRole("button", { name: /^طلب 101،/ }));
    const entrance = await page.waitForFunction(() => window.orderEntrance, null, { timeout: 2000 });
    const { positions, shared, delay } = await entrance.jsonValue();
    const [[x,y]] = positions;
    const [endX,endY,opacity] = positions.at(-1);
    assert.ok(shared && x < 0 && y > 0, "order must rise with its shared number and keep RTL direction");
    assert.ok(Math.abs(endX)+Math.abs(endY)<0.01 && opacity===1, "settled at the actual detail location");
    // The timing curve is carried by the sample positions. A linear substitute fails this test.
    assert.ok(positions[Math.ceil(positions.length/2)][1] < y * 0.45, "brakes into the heading");
    assert.equal(delay, 0, "opened over a tab, the entrance starts at once");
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
    // Back keeps her place in the list: the tab hides with display:none while an order is open, and the browser forgot the
    // offset (QA on WebKit, 8 December 2026: 1400 px came back as 253).
    const scroller = () => [...document.querySelectorAll("div")].filter((d) => d.scrollHeight > d.clientHeight + 40 && /auto|scroll/.test(getComputedStyle(d).overflowY)
      && d.getBoundingClientRect().height > 200 && d.getBoundingClientRect().width > 0).sort((a, b) => b.scrollHeight - a.scrollHeight)[0];
    const offset = () => page.evaluate(`(${scroller})()?.scrollTop ?? -1`);
    for (let step = 0; step < 8; step++) { await page.evaluate(`(${scroller})().scrollBy(0, 100)`); await page.waitForTimeout(40); }
    await page.waitForTimeout(500);
    const scrolled = await offset();
    assert.ok(scrolled >= 400, "the orders list scrolls: " + scrolled);
    const deeper = page.getByRole("button", { name: /^طلب 7\d،/ }).filter({ visible: true });
    let opened = null;
    for (const button of await deeper.all()) {
      const box = await button.boundingBox();
      if (box && box.y > 160 && box.y + box.height < (await page.viewportSize()).height - 120) { opened = button; break; }
    }
    assert.ok(opened, "an order is on screen to open");
    await tap(opened);
    await page.waitForFunction(() => location.search.includes("order:"));
    await page.waitForTimeout(500);
    await back();
    await page.waitForFunction(() => location.search === "?s=orders");
    await page.waitForTimeout(600);
    const returned = await offset();
    assert.ok(Math.abs(returned - scrolled) <= 4, `Back returns to the same place in the list: ${scrolled} → ${returned}`);
    await shot("05b-back-keeps-list-offset");
    for (let step = 0; step < 10; step++) { await page.evaluate(`(${scroller})().scrollBy(0, -100)`); await page.waitForTimeout(30); }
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

    // A sheet over a tab (the orders filters): Back closes the sheet and nothing under it, and a second Back then moves
    // the screen (it used to switch to home under the open sheet, then leave the page with the sheet still up).
    await tap(page.getByRole("tab", { name: "طلباتي", exact: true }));
    await page.getByRole("button", { name: /^طلب 101،/ }).waitFor();
    await tap(page.getByRole("button", { name: /تصفية/ }).first());
    await page.getByText("تصفية وترتيب الطلبات").first().waitFor();
    await page.waitForTimeout(500);
    await shot("10-orders-filters-open");
    await back();
    await page.getByText("تصفية وترتيب الطلبات").first().waitFor({ state: "hidden" });
    assert.equal(address(), "/?s=orders", "Back closed the filters and stayed on «طلباتي»");
    assert.ok(await page.getByRole("button", { name: /^طلب 101،/ }).isVisible(), "the orders list is still on screen");
    await shot("11-filters-closed-on-orders");
    await back();
    await atHome();
    assert.equal(address(), "/", "the second Back returns home");

    // Unsaved preferences: Back asks «لم تُعتمد تغييراتك بعد» with the sheet still open, exactly like Android's Back.
    await tap(page.getByRole("tab", { name: "حسابي", exact: true }));
    await tap(page.getByRole("button", { name: /تفضيلات العرض/ }).first());
    await page.getByRole("dialog", { name: "تفضيلات العرض" }).waitFor();
    await page.waitForTimeout(500);
    await tap(page.getByText("التنقل", { exact: true }).first());
    const slide = page.getByRole("radio", { name: "انزلاق RTL" }).first();
    await slide.scrollIntoViewIfNeeded();
    await tap(slide);
    await page.waitForTimeout(300);
    await back();
    await page.getByTestId("changes-leave").waitFor();
    assert.ok(await page.getByRole("dialog", { name: "تفضيلات العرض" }).isVisible(), "the sheet stays open while it asks");
    assert.equal(await slide.getAttribute("aria-checked"), "true", "her choice is still there");
    assert.equal(address(), "/?s=account");
    await shot("12-draft-back-asks");
    // A second Back while it asks is answered by the sheet again (it stays), never by the screen under it.
    await back();
    assert.ok(await page.getByRole("dialog", { name: "تفضيلات العرض" }).isVisible(), "a second Back keeps the question");
    assert.equal(address(), "/?s=account");
    await tap(page.getByRole("button", { name: "الخروج دون حفظ", exact: true }));
    // Gone, not only closing: a Back during the sheet's 180 ms exit is the sheet's (it is still on top), as on Android.
    await page.waitForFunction(() => !document.querySelector('[role="dialog"]'));
    await back();
    await atHome();

    // Drop the connection between down and up, with a real mouse or a held touchscreen contact.
    // The row must stay under the pointer and still open its own sheet. Never retry a missed click.
    if (engine === "chromium") {
      await tap(page.getByRole("tab", { name: "حسابي", exact: true }));
      const row = page.getByRole("button", { name: /تفضيلات العرض/ }).first();
      await row.evaluate((el) => el.scrollIntoView({ block: "center" }));
      await row.click({ trial: true });
      const box = await row.boundingBox();
      const x = box.x + box.width / 2, y = box.y + box.height / 2;
      const touch = sizes[device].hasTouch ? await ctx.newCDPSession(page) : null;
      if (touch) await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
      else { await page.mouse.move(x, y); await page.mouse.down(); }
      await page.evaluate(async () => {
        window.dispatchEvent(new Event("offline"));
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      });
      const shift = (await row.boundingBox()).y - box.y;
      if (touch) await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      else await page.mouse.up();
      assert.ok(Math.abs(shift) < 1, "account row moved during press by " + shift + " px");
      await page.getByRole("dialog", { name: "تفضيلات العرض" }).waitFor();
      await page.getByTestId("offline-banner").waitFor();
      console.log("offline during press:", tag, shift, "px");
    }

    // A hand-made or stale address keeps the app's own entry gates: no «إعلاناتي» outside Plus, no personal shop this
    // account does not have, the same screen twice is one.
    await page.goto(base + "/?s=home/ads");
    await atHome();
    assert.equal(address(), "/", "«إعلاناتي» is restored only above Plus");
    await page.goto(base + "/?s=orders/order:" + ORDER + "/order:" + ORDER);
    await page.getByRole("heading", { name: "طلب 101", exact: true }).waitFor();
    assert.equal(address(), "/?s=orders/order:" + ORDER, "one order screen, not two");
    await page.goto(base + "/?s=orders/personalShop:history");
    await page.waitForFunction(() => !location.search.includes("personalShop"), null, { timeout: 8000 });
    assert.equal(address(), "/?s=orders", "the closed personal shop is dropped once the account's context is known");
    await shot("13-crafted-personal-shop-dropped");
    await page.goto(base + "/");
    await atHome();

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
    // Back closes the pickup's details only: the pickups list stays (one Back used to close both).
    await back();
    await page.getByText("تفاصيل طلب القبض").waitFor({ state: "hidden" });
    assert.ok(address().includes("wallet:pickups"), "the pickups list stays after one Back: " + address());
    await shot("08b-pickup-back-to-list");
    await page.goto(base + "/marketer.html?invest=1");
    await page.waitForFunction(() => location.search.includes("invest:hub"));
    assert.ok(!address().includes("invest=1"));
    assert.equal(await page.title(), "استثماري · NatureCare", "the window is named after the investment section");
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
    const animated = await page.evaluate(() => document.getAnimations().filter((a) => a.effect.target.matches("[data-testid=shell-layer], [data-testid=shell-layer] > *")).map((a) => a.animationName));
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
