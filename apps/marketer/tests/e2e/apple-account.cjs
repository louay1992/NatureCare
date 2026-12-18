// «حسابي» and «الملف الشخصي» after the Apple pass (P6 of the native/Apple plan, 8 December 2026), in the production
// marketer web: served like web.nature-care.net (every path the page, /marketer/* as files, the site's CSP from
// netlify.toml), against a fake NatureCare server. Nothing reaches the real backend: the browser's proxy refuses every
// host but this machine and page.route answers the NatureCare server.
//
//   node tests/e2e/apple-account.cjs <dist/marketer> <screenshots dir> <the site's netlify.toml>
//   DEVICE=iphone (WebKit 390 × 844) | iphone-se (WebKit 375 × 667) | android (Chromium 412 × 915, default) |
//          android-small (360 × 800) | narrow (320 × 568) | desktop (1280 × 800)
//   REDUCED_MOTION=1 (the system setting), TEXT_SIZE=larger (the app's «أكبر»), THEME=night (the app's «ليلي»),
//   SCALE=2 (screenshots at 2×),
//   LATENCY=1200 (every server answer that many ms late: a slow network),
//   GOOGLE=1 (the build was made with NATURECARE_MARKETER_GOOGLE_WEB=1: the «حساب Google» row is checked too)
//
// Checks, in one visit:
// - «حسابي»: «تحديث بيانات الحساب والكتالوج» waits on its own row only (the sign-out row is dimmed, never a spinner), and
//   the version line can be selected and copied.
// - «الملف الشخصي» that cannot be read says so right under the hero with «تحديث الحساب»; while it loads, the kit's
//   placeholders hold the rows' places.
// - «تعديل الاسم»: a problem shows under the field once she leaves it; a failed save keeps her draft and says why inside
//   the sheet; a save slides the sheet out (sampled frame by frame) as the top toast «حُفظ الاسم.» comes down.
// - «تغيير كلمة المرور»: a wrong current password is said on that field and keeps the new one typed; the save leaves with
//   the sheet's exit and the toast «تغيّرت كلمة المرور.».
// - «ضبط الصورة الشخصية»: past the photo's edge the drag resists (rubber band) and settles back on release; caught
//   mid-spring the photo stays where it is shown (no jump on grab); a slow drag lands where she let go, a flick carries on
//   along the throw; two fingers (Chromium touch) zoom past ×3 with resistance and settle on ×3; a trackpad pinch
//   (ctrl + wheel, computer) zooms and a plain wheel does not; the save leaves with the sheet's exit and its toast.
// - «حساب Google» (GOOGLE=1): a check that fails says «تعذّر التحقق من ربط Google» with a retry that brings the row back;
//   a refused unlink keeps its sheet open with the reason, and «إبقاء الربط» leaves with the sheet's exit taking it along;
//   a done unlink leaves with the sheet's exit and says so even when the read after it fails, and the sheet never comes
//   back; without the owner's switch the row never shows.
// PLAYWRIGHT_PATH: a Playwright install whose browsers are present (default: require("playwright")).
/* global Buffer */
const playwright = require(process.env.PLAYWRIGHT_PATH || "playwright");
const http = require("http");
const fs = require("fs");
const path = require("path");
const assert = require("node:assert/strict");

const root = path.resolve(process.argv[2] || "../../dist/marketer");
const out = path.resolve(process.argv[3] || "shots/apple-account");
fs.mkdirSync(out, { recursive: true });
if (!process.argv[4]) throw Error("usage: node tests/e2e/apple-account.cjs <dist/marketer> <screenshots dir> <the site's netlify.toml>");
const csp = fs.readFileSync(path.resolve(process.argv[4]), "utf8").match(/Content-Security-Policy = "([^"]+)"/)[1];
const device = process.env.DEVICE || "android";
const reduced = process.env.REDUCED_MOTION === "1";
const larger = process.env.TEXT_SIZE === "larger";
const night = process.env.THEME === "night";
const latency = Number(process.env.LATENCY || 0);
const google = process.env.GOOGLE === "1";

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const exp = Math.floor(Date.now() / 1000) + 3600;
const jwt = `${b64({ alg: "HS256" })}.${b64({ sub: "u1", exp, role: "authenticated" })}.sig`;
const user = { id: "u1", aud: "authenticated", role: "authenticated", email: "0912345678@sales.naturecare.local", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" };
const session = { access_token: jwt, refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: exp, user };
// A 1×1 PNG for the signed avatar before any upload.
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
// What the journey turns on and off: a profile that cannot be read or is slow, a save the server refuses, Google's
// identities that cannot be read, and a refresh that takes its time.
const state = { accountFail: false, accountHold: false, nameFail: false, identityFail: false, linked: false, unlinkFail: false, failAfterUnlink: false, slow: 0, name: "ليلى حسن", avatar: null, uploads: 0, passwords: [] };
const calls = {};
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const account = () => ({ id: "u1", name: state.name, phone: "0912345678", avatar_path: state.avatar ? "u1/avatar.jpg" : null });

async function answer(u, method, body) {
  const name = u.pathname.split("/").pop();
  calls[name] = (calls[name] || 0) + 1;
  if (state.slow) await wait(state.slow);
  if (u.pathname.endsWith("/auth/v1/token")) {
    if (body.password) state.passwords.push(body.password);
    return body.password === "good" || body.refresh_token ? session : [{ error_description: "Invalid login credentials", error: "invalid_grant" }, 400];
  }
  if (u.pathname.endsWith("/auth/v1/settings")) return { external: { google }, disable_signup: true };
  // Unlinking Google: refused (the server's switch is off), or done, with the read that follows failing once.
  if (u.pathname.includes("/auth/v1/user/identities/") && method === "DELETE") {
    if (state.unlinkFail) return [{ code: 422, error_code: "manual_linking_disabled", msg: "Manual linking is disabled" }, 422];
    state.linked = false;
    if (state.failAfterUnlink) { state.failAfterUnlink = false; state.identityFail = true; }
    return {};
  }
  if (u.pathname.endsWith("/auth/v1/user")) {
    const identities = state.linked ? [
      { id: "g1", identity_id: "gi1", user_id: "u1", provider: "google", identity_data: { email: "layla@example.com" }, created_at: "2026-01-01T00:00:00Z" },
      { id: "e1", identity_id: "ei1", user_id: "u1", provider: "email", identity_data: {}, created_at: "2026-01-01T00:00:00Z" }] : [];
    if (method === "PUT") return { ...user, identities };
    if (state.identityFail) return [{ code: 500, error_code: "unexpected_failure", msg: "upstream unavailable" }, 500];
    return { ...user, identities };
  }
  if (u.pathname.endsWith("/auth/v1/logout")) return [null, 204];
  if (u.pathname.endsWith("/functions/v1/app-diagnostics")) return [{ accepted: true }, 202];
  if (name === "marketer_account") {
    if (state.accountFail) return [{ message: "upstream unavailable" }, 503];
    while (state.accountHold) await wait(100);
    return account();
  }
  if (name === "marketer_update_profile") {
    if (state.nameFail) return [{ message: "upstream unavailable" }, 503];
    if (body.p_name) state.name = body.p_name;
    return account();
  }
  const rpc = {
    staff_password_changed: { must_change_password: false },
    staff_my_profile: { name: state.name, role: "marketer", team: "فريق دمشق", membership: "approved", province: "دمشق", must_change_password: false },
    marketer_home_card_feed: [], app_brand_logo: null, marketer_live_orders: { as_of: new Date().toISOString(), orders: [] },
    marketer_home_preferences: { cards: [], goal: null }, marketer_order_edit_requests: [], marketer_order_history: [], commerce_my_orders: [],
    marketer_activity: { notices: [], unread: 0, followups: [] }, marketer_read_notice: null, marketer_notice_history: [],
    marketer_profit_preferences: {}, marketer_save_profit_preference: null,
    commerce_catalog: { categories: [{ id: "c1", name: "العناية بالبشرة" }], provinces: [{ id: "pr1", name: "دمشق" }], areas: [{ id: "a1", name: "المزة", province_id: "pr1", delivery_fee: 5000 }],
      products: [{ id: "p1", name: "كريم مرطّب", category_id: "c1", description: "كريم يومي", price: 45000, max_profit: 5000, max_order_qty: 6, media: [] }] },
    commerce_my_order_events: [], marketer_shipping_orders: [],
    commerce_checkout_options: { door_enabled: false, door_fee: 0, shamcash_enabled: false, methods: ["cash"] },
    goals_home: { enabled: false }, team_challenges: { enabled: false },
    marketer_google_signup_status: { available: false, eligible: false },
    earnings_my_statement: { balance: 120000, held: 0, settings: { enabled: true, min: 100, note: "", fee: null }, entries: [], withdrawals: [] },
  };
  if (name in rpc) return rpc[name];
  return [{ message: "not in this fixture: " + u.pathname }, 404];
}

const IPHONE_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1";
const ANDROID_UA = "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0 Mobile Safari/537.36";
const devices = {
  iphone: { engine: "webkit", viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, userAgent: IPHONE_UA },
  "iphone-se": { engine: "webkit", viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true, userAgent: IPHONE_UA },
  android: { engine: "chromium", viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true, userAgent: ANDROID_UA },
  "android-small": { engine: "chromium", viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true, userAgent: ANDROID_UA },
  narrow: { engine: "chromium", viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true, userAgent: ANDROID_UA },
  desktop: { engine: "chromium", viewport: { width: 1280, height: 800 } },
};
const size = devices[device];
if (!size) throw Error("unknown DEVICE " + device);
const desktop = device === "desktop";

/** A large photo file (as a phone camera makes them, 2400 × 1800) with a face-like disc off centre, written to disk. */
async function makePhoto(page, file) {
  const data = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 2400; canvas.height = 1800;
    const g = canvas.getContext("2d");
    const sky = g.createLinearGradient(0, 0, 2400, 1800);
    sky.addColorStop(0, "#d9c7a0"); sky.addColorStop(1, "#4f6b52");
    g.fillStyle = sky; g.fillRect(0, 0, 2400, 1800);
    for (let i = 0; i < 3000; i++) { g.fillStyle = `hsla(${(i * 37) % 360},40%,50%,0.25)`; g.fillRect((i * 97) % 2400, (i * 53) % 1800, 14, 14); }
    g.fillStyle = "#f2d2b6"; g.beginPath(); g.arc(1500, 820, 420, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#3b2a20"; g.beginPath(); g.arc(1360, 760, 46, 0, Math.PI * 2); g.arc(1640, 760, 46, 0, Math.PI * 2); g.fill();
    return canvas.toDataURL("image/png");
  });
  fs.writeFileSync(file, Buffer.from(data.split(",")[1], "base64"));
}

const server = http.createServer((q, r) => {
  const url = decodeURIComponent(q.url.split("?")[0]);
  const file = url.startsWith("/marketer/") ? path.join(root, url.slice("/marketer/".length)) : path.join(root, "index.html");
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { r.writeHead(404); return r.end(); }
  const type = { ".js": "text/javascript", ".html": "text/html; charset=utf-8", ".png": "image/png", ".ttf": "font/ttf", ".json": "application/json", ".webmanifest": "application/manifest+json" }[path.extname(file)] || "application/octet-stream";
  r.writeHead(200, { "content-type": type, "content-security-policy": csp });
  fs.createReadStream(file).pipe(r);
}).listen(Number(process.env.PORT || 0), async () => {
  const site = "http://localhost:" + server.address().port;
  const browser = await playwright[size.engine].launch({ proxy: { server: "http://127.0.0.1:9", bypass: "localhost,127.0.0.1" } });
  const { engine: _engine, ...options } = size;
  const ctx = await browser.newContext({ ...options, deviceScaleFactor: Number(process.env.SCALE || 1), locale: "ar", serviceWorkers: "block",
    reducedMotion: reduced ? "reduce" : "no-preference" });
  await ctx.addInitScript(() => { try { localStorage.setItem("naturecare-install-invite", JSON.stringify({ installed: true })); } catch { /* storage refused */ } });
  const page = await ctx.newPage();
  const errors = [];
  const refused = [];
  page.on("pageerror", (e) => { if (!(size.engine === "webkit" && /due to access control checks/.test(e.message))) errors.push(e.message); });
  page.on("console", (m) => { if (/Content Security Policy|Refused to/.test(m.text())) refused.push(m.text()); });
  const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
  await page.route("https://kppfaheorfkpifihjcpw.supabase.co/**", async (r) => {
    const request = r.request();
    if (request.method() === "OPTIONS") return r.fulfill({ status: 204, headers });
    const u = new URL(request.url());
    if (latency) await wait(latency);
    // The profile photo: its upload, its signed address, and the picture itself.
    if (u.pathname.includes("/storage/v1/object/sign/marketer-avatars/") && request.method() === "POST")
      return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ signedURL: "/object/sign/marketer-avatars/u1/avatar.jpg?token=t" }), headers });
    if (u.pathname.includes("/storage/v1/object/sign/marketer-avatars/"))
      return r.fulfill({ status: 200, body: state.avatar ?? png, contentType: "image/jpeg", headers });
    if (u.pathname.includes("/storage/v1/object/marketer-avatars/") && request.method() === "POST") {
      state.avatar = request.postDataBuffer();
      state.uploads++;
      return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ Key: "marketer-avatars/u1/avatar.jpg" }), headers });
    }
    let body = {};
    try { body = JSON.parse(request.postData() || "{}"); } catch { /* not JSON */ }
    const result = await answer(u, request.method(), body);
    const [data, status] = Array.isArray(result) && result.length === 2 && typeof result[1] === "number" ? result : [result, 200];
    return r.fulfill({ status, contentType: "application/json", body: status === 204 ? "" : JSON.stringify(data), headers }).catch(() => {});
  });
  const tag = `${device}${night ? "-night" : ""}${larger ? "-larger" : ""}${reduced ? "-reduced" : ""}${latency ? "-slow" : ""}${google ? "-google" : ""}`;
  const shot = async (name, pause = 350) => { await page.waitForTimeout(pause); await page.screenshot({ path: path.join(out, `${tag}-${name}.png`) }); console.log("capture:", name); };
  const tap = async (locator) => { await locator.scrollIntoViewIfNeeded().catch(() => {}); return desktop ? locator.click() : locator.tap(); };
  const button = (name, exact = true) => page.getByRole("button", { name, exact }).filter({ visible: true });
  const textOnPage = (text) => page.getByText(text, { exact: true }).filter({ visible: true });
  const viewport = size.viewport;
  const report = { device, engine: size.engine, larger, night, reduced, latency, google };
  // Follows a sheet's title from now until it is gone (at most 3 s, more on a slow network): an exit that animates gives
  // frames between where it rested and gone.
  const sampleExit = (title) => page.evaluate(({ title, limit }) => new Promise((done) => {
    const frames = [];
    const started = performance.now();
    const look = () => {
      const el = [...document.querySelectorAll('[data-testid="sheet-title"]')].find((node) => node.textContent.includes(title));
      let opacity = 1;
      for (let node = el; node; node = node.parentElement) opacity *= Number(getComputedStyle(node).opacity);
      const t = Math.round(performance.now() - started);
      frames.push(el ? { t, top: Math.round(el.getBoundingClientRect().top), opacity: Math.round(opacity * 100) / 100 } : { t, gone: true });
      if (!el || t > limit) done(frames); else requestAnimationFrame(look);
    };
    look();
  }), { title, limit: 3000 + 6 * latency });
  const assertExit = (frames, what) => {
    const shown = frames.filter((f) => !f.gone);
    assert.ok(frames.at(-1).gone, `${what}: the sheet is gone after its exit`);
    if (reduced) return;
    const top = Math.min(...shown.map((f) => f.top));
    let restAt = -1;
    shown.forEach((f, i) => { if (f.opacity >= 0.99 && f.top <= top + 1) restAt = i; });
    const between = restAt >= 0 ? shown.slice(restAt + 1) : [];
    report.exits = { ...report.exits, [what]: between.length ? frames.at(-1).t - shown[restAt].t : 0 };
    assert.ok(between.length >= 1, `${what}: the sheet slides and fades out instead of vanishing (${JSON.stringify(frames.slice(0, 12))})`);
  };
  // A toast comes down from the top of the window, clear of the bottom bar and the keyboard.
  const assertTopToast = async (title) => {
    const toast = textOnPage(title).first();
    await toast.waitFor({ timeout: 6000 });
    const box = await toast.boundingBox();
    assert.ok(box && box.y < viewport.height * 0.4, `«${title}» comes down at the top (${box && Math.round(box.y)})`);
  };
  // The photo inside the crop frame: its centre from the frame's centre (the pan), its drawn width, and the frame's side.
  const photoNow = () => page.evaluate(() => {
    const frame = document.querySelector('[data-testid="photo-crop-frame"]');
    const f = frame.getBoundingClientRect(), b = frame.firstElementChild.getBoundingClientRect();
    return { x: b.left + b.width / 2 - (f.left + f.width / 2), y: b.top + b.height / 2 - (f.top + f.height / 2), w: b.width, h: b.height, side: f.width,
      cx: f.left + f.width / 2, cy: f.top + f.height / 2 };
  });
  // Samples the photo for `ms`, with when the pointer last went down and up (page time).
  const samplePhoto = (ms) => page.evaluate((ms) => new Promise((done) => {
    const frame = document.querySelector('[data-testid="photo-crop-frame"]');
    const marks = { down: [], up: [] };
    const down = () => marks.down.push(performance.now()), up = () => marks.up.push(performance.now());
    for (const type of ["mousedown", "touchstart"]) document.addEventListener(type, down, true);
    for (const type of ["mouseup", "touchend"]) document.addEventListener(type, up, true);
    const frames = [];
    const started = performance.now();
    const look = () => {
      const f = frame.getBoundingClientRect(), b = frame.firstElementChild.getBoundingClientRect();
      frames.push({ t: performance.now(), x: b.left + b.width / 2 - (f.left + f.width / 2), w: b.width });
      if (performance.now() - started < ms) return requestAnimationFrame(look);
      for (const type of ["mousedown", "touchstart"]) document.removeEventListener(type, down, true);
      for (const type of ["mouseup", "touchend"]) document.removeEventListener(type, up, true);
      done({ frames, ...marks });
    };
    look();
  }), ms);
  // A drag with the mouse, a step every `every` ms (a finger's pace), from the frame's centre.
  const drag = async (from, dx, dy, steps, every) => {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    for (let i = 1; i <= steps; i++) { await page.mouse.move(from.x + (dx * i) / steps, from.y + (dy * i) / steps); if (every) await page.waitForTimeout(every); }
  };

  try {
    await page.goto(site + "/");
    await page.waitForSelector('input[aria-label="رقم الموبايل"]');
    await page.fill('input[aria-label="رقم الموبايل"]', "0912345678");
    await page.fill('input[aria-label="كلمة المرور"]', "good");
    await tap(page.locator('[aria-label="تسجيل الدخول"]').last());
    const accountTab = page.getByRole("tab", { name: "حسابي", exact: true });
    await accountTab.waitFor({ timeout: 30000 });
    state.passwords.length = 0;

    // Her text size (the largest) and theme (night), as a marketer sets them in «مظهر التطبيق».
    if (larger || night) {
      await tap(accountTab);
      await tap(button("مظهر التطبيق").first());
      if (night) await tap(page.getByRole("radio", { name: "ليلي", exact: true }));
      if (larger) await tap(page.getByRole("radio", { name: "أكبر", exact: true }));
      await tap(button("مراجعة التغييرات").last());
      await tap(button("اعتماد المظهر").last());
      await page.getByRole("heading", { name: "مظهر التطبيق", exact: true }).waitFor({ state: "hidden" });
      await textOnPage("اعتُمدت التغييرات").waitFor({ state: "hidden", timeout: 15000 });
    }

    // 1. «حسابي»: the refresh waits on its own row; the sign-out row is only dimmed. The version can be selected.
    await tap(accountTab);
    const refreshRow = button("تحديث بيانات الحساب والكتالوج").first();
    const logoutRow = button("تسجيل الخروج").first();
    await refreshRow.waitFor({ timeout: 15000 });
    await page.waitForTimeout(600);
    state.slow = 1800;
    await tap(refreshRow);
    await page.waitForFunction(() => [...document.querySelectorAll('[aria-label="تحديث بيانات الحساب والكتالوج"]')].some((el) => el.getAttribute("aria-busy") === "true"), null, { timeout: 4000 });
    assert.notEqual(await logoutRow.getAttribute("aria-busy"), "true", "the sign-out row is not the one working");
    assert.equal(await logoutRow.getAttribute("aria-disabled"), "true", "the sign-out row cannot be pressed meanwhile");
    assert.equal(await logoutRow.locator('[role="progressbar"]').count(), 0, "and shows no spinner of its own");
    await logoutRow.scrollIntoViewIfNeeded();
    await shot("01-account-refreshing", 150);
    state.slow = 0;
    await page.waitForFunction(() => [...document.querySelectorAll('[aria-label="تحديث بيانات الحساب والكتالوج"]')].every((el) => el.getAttribute("aria-busy") !== "true"), null, { timeout: 15000 });
    const version = page.getByText(/^الإصدار /).filter({ visible: true }).first();
    await version.scrollIntoViewIfNeeded();
    const selectable = await version.evaluate((el) => getComputedStyle(el).userSelect || getComputedStyle(el).webkitUserSelect);
    assert.notEqual(selectable, "none", `the version line can be selected (${selectable})`);
    if (desktop) {
      await version.click({ clickCount: 3 });
      const picked = await page.evaluate(() => String(window.getSelection()));
      assert.match(picked, /الإصدار/, "a triple click selects the version");
      await page.mouse.click(5, 5);
    }

    // 2. «الملف الشخصي» that cannot be read: said right under the hero, with «تحديث الحساب».
    state.accountFail = true;
    await tap(button("الملف الشخصي").first());
    const loadFailure = textOnPage("تعذّر تحميل بيانات الملف الشخصي.");
    await loadFailure.waitFor({ timeout: 15000 });
    const geometry = await page.evaluate(() => {
      const banner = [...document.querySelectorAll("div")].find((el) => el.childElementCount === 0 && el.textContent === "تعذّر تحميل بيانات الملف الشخصي.");
      const names = [...document.querySelectorAll("div")].filter((el) => el.childElementCount === 0 && el.textContent === "ليلى حسن" && el.getBoundingClientRect().height > 0);
      const name = names.find((el) => el.getBoundingClientRect().top < banner.getBoundingClientRect().top);
      return { bannerTop: banner.getBoundingClientRect().top, bannerBottom: banner.getBoundingClientRect().bottom, nameBottom: name ? name.getBoundingClientRect().bottom : null };
    });
    assert.ok(geometry.nameBottom != null && geometry.bannerTop > geometry.nameBottom && geometry.bannerTop - geometry.nameBottom < 140,
      `the failure sits right under the hero (${JSON.stringify(geometry)})`);
    assert.ok(geometry.bannerBottom <= viewport.height, "and in view without scrolling");
    assert.equal(await button("تعديل الاسم").count(), 0, "no dead rows under a failure");
    await shot("02-settings-load-failed");
    // Her retry: the placeholders hold the rows' places until the profile arrives.
    state.accountFail = false;
    state.accountHold = true;
    await tap(button("تحديث الحساب").first());
    await page.getByTestId("account-settings-loading").filter({ visible: true }).first().waitFor({ timeout: 5000 });
    await loadFailure.waitFor({ state: "hidden" });
    await shot("03-settings-loading", 200);
    state.accountHold = false;
    const nameRow = button("تعديل الاسم").first();
    await nameRow.waitFor({ timeout: 15000 });
    await shot("04-settings-loaded");

    // 3. «حساب Google»: a check that fails says so on the row, and its retry brings the row back.
    if (google) {
      // The row reads Google's identities as the screen opens: leave and come back with them failing.
      await page.goBack();
      await button("الأمان").first().waitFor();
      state.identityFail = true;
      await tap(button("الأمان").first());
      const googleRow = page.getByTestId("google-account").filter({ visible: true }).first();
      await googleRow.getByText("تعذّر التحقق من ربط Google. اضغطي لإعادة المحاولة.", { exact: true }).waitFor({ timeout: 15000 });
      await googleRow.scrollIntoViewIfNeeded();
      await shot("05-google-check-failed");
      state.identityFail = false;
      await tap(button("تعذّر التحقق من ربط Google، إعادة المحاولة").first());
      await button("ربط حساب Google").first().waitFor({ timeout: 15000 });
      await shot("06-google-check-retried");

      // A linked account: the row shows its email; «فك الربط» asks first in a sheet.
      state.linked = true;
      await page.goBack();
      await button("الأمان").first().waitFor();
      await tap(button("الأمان").first());
      const linkedRow = button("حساب Google مربوط، فك الربط").first();
      await linkedRow.waitFor({ timeout: 15000 });
      await linkedRow.scrollIntoViewIfNeeded();
      const sheetOpen = () => page.locator('[data-testid="sheet-title"]').filter({ hasText: "فك ربط حساب Google" }).filter({ visible: true }).count();
      const unlinkButton = () => button("فك الربط").last();
      // a. Refused: the sheet stays, the reason inside it; «إبقاء الربط» leaves with its exit and takes the reason along.
      state.unlinkFail = true;
      await tap(linkedRow);
      await unlinkButton().waitFor();
      await shot("06a-google-unlink-sheet", 500);
      await tap(unlinkButton());
      await textOnPage("ربط Google غير مفعّل على الخادم بعد. أبلغي الإدارة.").first().waitFor({ timeout: 8000 });
      assert.equal(await sheetOpen(), 1, "a refused unlink keeps the sheet open with its reason");
      await shot("06b-google-unlink-refused");
      state.unlinkFail = false;
      const keepExit = sampleExit("فك ربط حساب Google");
      await tap(button("إبقاء الربط").last());
      assertExit(await keepExit, "google keep");
      await page.waitForTimeout(300);
      assert.equal(await textOnPage("ربط Google غير مفعّل على الخادم بعد. أبلغي الإدارة.").count(), 0, "the refusal does not stay behind on the row");
      // b. Done, then the read that follows fails: the sheet still leaves with its own exit, the success is said, the
      //    row says «not linked» (never «تعذّر التحقق»), and nothing brings the sheet back.
      state.failAfterUnlink = true;
      await tap(linkedRow);
      await unlinkButton().waitFor();
      await page.waitForTimeout(500);
      const unlinkExit = sampleExit("فك ربط حساب Google");
      await tap(unlinkButton());
      assertExit(await unlinkExit, "google unlink");
      await textOnPage("فُكّ ربط حساب Google. الدخول برقمك وكلمة المرور كما هو.").first().waitFor({ timeout: 6000 });
      assert.equal(await textOnPage("تعذّر التحقق من ربط Google. اضغطي لإعادة المحاولة.").count(), 0, "a failed re-read never takes the row over");
      await button("ربط حساب Google").first().waitFor({ timeout: 6000 });
      await shot("06c-google-unlinked-reread-failed");
      state.identityFail = false;
      await page.waitForTimeout(2500);
      assert.equal(await sheetOpen(), 0, "the unlink sheet never comes back");
      await page.goBack();
      await tap(button("الملف الشخصي").first());
      report.googleUnlink = { exitMs: report.exits && report.exits["google unlink"] };
    } else {
      await page.waitForTimeout(1500);
      assert.equal(await page.getByTestId("google-account").count() + await page.getByTestId("google-account-loading").count(), 0, "no «حساب Google» row before the owner's switch");
    }

    // 4. «تعديل الاسم»: the problem under the field once she leaves it; a refused save keeps her draft; a save slides out.
    await tap(button("تعديل الاسم").first());
    await page.getByRole("heading", { name: "تعديل الاسم", exact: true }).waitFor();
    const nameInput = page.locator('input[aria-label="الاسم الكامل"]').filter({ visible: true }).first();
    await nameInput.fill("ل");
    await nameInput.blur();
    await textOnPage("اكتبي الاسم الكامل.").waitFor({ timeout: 3000 });
    const saveName = button("حفظ التغيير").last();
    // Once the sheet has risen and made room for the error line.
    await page.waitForTimeout(700);
    const saveBox = await saveName.boundingBox();
    assert.ok(saveBox && saveBox.y + saveBox.height <= viewport.height + 1, `«حفظ التغيير» is in reach (${saveBox && Math.round(saveBox.y + saveBox.height)})`);
    await shot("07-name-problem-on-leave");
    await nameInput.fill("ليلى حسن الشامي");
    await textOnPage("اكتبي الاسم الكامل.").waitFor({ state: "hidden" });
    state.nameFail = true;
    await tap(saveName);
    const offline = textOnPage("تعذّر الاتصال بالنظام. تحققي من الإنترنت وأعيدي المحاولة.");
    await offline.waitFor({ timeout: 15000 });
    assert.equal(await nameInput.inputValue(), "ليلى حسن الشامي", "a refused save keeps her draft");
    const offlineBox = await offline.boundingBox();
    assert.ok(offlineBox && offlineBox.y + offlineBox.height <= viewport.height, "the reason is in view");
    await shot("08-name-save-refused");
    state.nameFail = false;
    const nameExit = sampleExit("تعديل الاسم");
    await tap(saveName);
    assertExit(await nameExit, "name saved");
    await assertTopToast("حُفظ الاسم.");
    await shot("09-name-saved-toast", 100);
    await page.getByText("ليلى حسن الشامي", { exact: true }).filter({ visible: true }).first().waitFor();
    await textOnPage("حُفظ الاسم.").waitFor({ state: "hidden", timeout: 8000 });

    // 5. «تغيير كلمة المرور»: a wrong current password on its own field, the new one kept; then the save leaves.
    await page.goBack();
    await tap(button("الأمان").first());
    await tap(button("تغيير كلمة المرور").first());
    await page.getByRole("heading", { name: "تغيير كلمة المرور", exact: true }).waitFor();
    const current = page.locator('input[aria-label="كلمة المرور الحالية"]').filter({ visible: true }).first();
    const fresh = page.locator('input[aria-label="كلمة المرور الجديدة"]').filter({ visible: true }).first();
    const again = page.locator('input[aria-label="تأكيد كلمة المرور"]').filter({ visible: true }).first();
    await current.fill("wrong");
    await fresh.fill("short");
    await fresh.blur();
    await textOnPage("اكتبي كلمة جديدة من 8 أحرف على الأقل.").waitFor({ timeout: 3000 });
    await fresh.fill("newpassword1");
    await again.fill("newpassword2");
    await again.blur();
    await textOnPage("كلمتا المرور غير متطابقتين.").waitFor({ timeout: 3000 });
    await again.fill("newpassword1");
    await tap(button("حفظ التغيير").last());
    await textOnPage("تعذّر التحقق من كلمة المرور الحالية.").waitFor({ timeout: 15000 });
    assert.equal(await fresh.inputValue(), "newpassword1", "the new password is kept after a wrong current one");
    await shot("10-password-wrong-current");
    await current.fill("good");
    const passwordExit = sampleExit("تغيير كلمة المرور");
    await tap(button("حفظ التغيير").last());
    assertExit(await passwordExit, "password saved");
    await assertTopToast("تغيّرت كلمة المرور.");
    assert.deepEqual(state.passwords, ["wrong", "good"], "the current password was checked each time");
    await textOnPage("تغيّرت كلمة المرور.").waitFor({ state: "hidden", timeout: 8000 });

    await page.goBack();
    await tap(button("الملف الشخصي").first());

    // 6. «ضبط الصورة الشخصية».
    const photoFile = path.join(out, `${tag}-camera-photo.png`);
    await makePhoto(page, photoFile);
    const chooser = page.waitForEvent("filechooser");
    await tap(button("اختيار صورة شخصية").first());
    await (await chooser).setFiles(photoFile);
    await page.getByTestId("photo-crop-frame").waitFor({ timeout: 15000 });
    await page.waitForTimeout(700);
    await shot("11-crop-open");
    const zoomLabel = page.getByTestId("photo-crop-zoom").filter({ visible: true }).first();
    const gestures = {};
    let at = await photoNow();
    const centre = { x: at.cx, y: at.cy };

    // a. A trackpad pinch (ctrl + wheel) on a computer zooms around the pointer; a plain wheel does not.
    if (desktop) {
      await page.mouse.move(centre.x, centre.y);
      await page.keyboard.down("Control");
      await page.mouse.wheel(0, -60);
      await page.keyboard.up("Control");
      await page.waitForTimeout(250);
      const zoomed = await zoomLabel.textContent();
      assert.notEqual(zoomed, "تكبير ×1", "ctrl + wheel zooms the photo");
      gestures.trackpad = zoomed;
      assert.equal(await page.evaluate(() => window.visualViewport ? window.visualViewport.scale : 1), 1, "the page itself does not zoom");
      await page.mouse.wheel(0, 120);
      await page.waitForTimeout(250);
      assert.equal(await zoomLabel.textContent(), zoomed, "a plain wheel leaves the zoom alone");
      await shot("12-crop-trackpad-pinch", 100);
      // Back to ×1 with «تصغير الصورة».
      for (let i = 0; i < 6 && (await zoomLabel.textContent()) !== "تكبير ×1"; i++) { await tap(button("تصغير الصورة").first()); await page.waitForTimeout(250); }
      await page.waitForTimeout(400);
      at = await photoNow();
    }

    // b. Past the edge the drag resists, and the release settles back on the edge.
    const edge = (at.w - at.side) / 2;
    await drag(centre, 150, 0, 10, 16);
    const held = await photoNow();
    gestures.rubber = { edge: Math.round(edge), held: Math.round(held.x), finger: 150 };
    assert.ok(held.x > edge + 4 && held.x < at.x + 150 - 20, `past the edge the photo resists (${JSON.stringify(gestures.rubber)})`);
    await shot("13-crop-rubber-band", 0);
    await page.waitForTimeout(150);
    await page.mouse.up();
    await page.waitForTimeout(700);
    const settled = await photoNow();
    assert.ok(Math.abs(settled.x - edge) < 1.5, `the release settles on the edge (${Math.round(settled.x)} vs ${Math.round(edge)})`);

    // c. Caught mid-spring, the photo stays where it is shown: no jump on grab. The finger lets go past the edge (still
    // inside the frame) and comes back down where it lifted while the photo springs back.
    if (!reduced) {
      const sampled = samplePhoto(1300);
      await drag(centre, 100, 0, 8, 16);
      await page.waitForTimeout(150);
      await page.mouse.up();
      await page.waitForTimeout(60);
      await page.mouse.down();
      await page.waitForTimeout(350);
      const caught = await photoNow();
      // Then she moves 20 px back: the photo follows from where it was caught (resisting, past the edge), never jumps.
      await page.mouse.move(centre.x + 80, centre.y, { steps: 4 });
      await page.waitForTimeout(120);
      const moved = await photoNow();
      const { frames, down, up } = await sampled;
      const grabbed = down.at(-1), letGo = up.at(-1);
      const afterUp = frames.filter((f) => f.t > letGo && f.t < grabbed);
      const afterGrab = frames.filter((f) => f.t > grabbed + 34 && f.t < grabbed + 330);
      const xs = afterGrab.map((f) => f.x);
      gestures.grab = { gliding: afterUp.length ? Math.round(afterUp[0].x - afterUp.at(-1).x) : 0, caughtAt: Math.round(xs[0]), spread: Math.round((Math.max(...xs) - Math.min(...xs)) * 10) / 10,
        edge: Math.round(edge), afterMove: Math.round(moved.x) };
      assert.ok(afterUp.length >= 2 && Math.abs(afterUp[0].x - afterUp.at(-1).x) > 2, `the photo was gliding when caught (${JSON.stringify(gestures.grab)})`);
      assert.ok(xs[0] > edge + 2, `caught past the edge, where it was shown, not snapped to the edge (${JSON.stringify(gestures.grab)})`);
      assert.ok(Math.max(...xs) - Math.min(...xs) < 1.5, `held still where it was caught (${JSON.stringify(gestures.grab)})`);
      assert.ok(moved.x < caught.x - 1 && moved.x > caught.x - 21, `the drag resumes from where it was caught (${JSON.stringify(gestures.grab)})`);
      await page.mouse.up();
      await page.waitForTimeout(700);
    }

    // d. At ×2: a slow drag lands where she let go; a flick carries on along the throw, inside the frame.
    for (let i = 0; i < 6 && (await zoomLabel.textContent()) !== "تكبير ×2"; i++) { await tap(button("تكبير الصورة").first()); await page.waitForTimeout(250); }
    assert.equal(await zoomLabel.textContent(), "تكبير ×2");
    await page.waitForTimeout(500);
    const before = await photoNow();
    await drag(centre, -60, 0, 12, 30);
    await page.waitForTimeout(220);
    await page.mouse.up();
    await page.waitForTimeout(700);
    const slow = await photoNow();
    gestures.slowDrag = { from: Math.round(before.x), to: Math.round(slow.x) };
    assert.ok(Math.abs(slow.x - (before.x - 60)) < 8, `a drag that stopped lands where she let go (${JSON.stringify(gestures.slowDrag)})`);
    const range = (slow.w - slow.side) / 2;
    const flickSample = samplePhoto(900);
    await drag(centre, -60, 0, 4, 8);
    await page.mouse.up();
    const flick = await flickSample;
    const flung = await photoNow();
    const lastUp = flick.up.at(-1);
    const glide = flick.frames.filter((f) => f.t > lastUp);
    gestures.flick = { from: Math.round(slow.x), finger: Math.round(slow.x - 60), landed: Math.round(flung.x), range: Math.round(range) };
    if (reduced) assert.ok(Math.abs(flung.x - (slow.x - 60)) < 8, `reduced motion: no fling, the photo stays where she let go (${JSON.stringify(gestures.flick)})`);
    else {
      assert.ok(flung.x < slow.x - 60 - 30, `a flick carries on past where the finger let go (${JSON.stringify(gestures.flick)})`);
      assert.ok(glide.length > 3 && glide[0].x > glide.at(-1).x + 20, "the photo glides on after the release, the way it was thrown");
    }
    assert.ok(flung.x >= -range - 1, `and lands inside the frame (${JSON.stringify(gestures.flick)})`);

    // e. Two fingers (Chromium's touch): past ×3 the zoom resists, and settles on ×3; pinching in zooms out.
    if (size.engine === "chromium" && !desktop) {
      const cdp = await ctx.newCDPSession(page);
      const touch = (type, spread) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [
        { x: centre.x - spread, y: centre.y, id: 1, radiusX: 4, radiusY: 4, force: 1 }, { x: centre.x + spread, y: centre.y, id: 2, radiusX: 4, radiusY: 4, force: 1 }] });
      await touch("touchStart", 30);
      for (let i = 1; i <= 12; i++) { await touch("touchMove", 30 + i * 5); await page.waitForTimeout(16); }
      const pinched = await photoNow();
      await touch("touchEnd", 0);
      await page.waitForTimeout(700);
      const landed = await photoNow();
      // The photo's width at ×1: the frame's side across its short edge (2400 × 1800).
      const baseWidth = at.side * 4 / 3;
      gestures.pinch = { held: Math.round((pinched.w / baseWidth) * 100) / 100, landed: Math.round((landed.w / baseWidth) * 100) / 100, label: await zoomLabel.textContent() };
      assert.ok(pinched.w / baseWidth > 3.02 && pinched.w / baseWidth < 2 * 3, `two fingers zoom past ×3 with resistance (${JSON.stringify(gestures.pinch)})`);
      assert.equal(gestures.pinch.label, "تكبير ×3", "and settle on ×3");
      assert.ok(Math.abs(landed.w / baseWidth - 3) < 0.02, `the photo lands at ×3 (${JSON.stringify(gestures.pinch)})`);
      await touch("touchStart", 80);
      for (let i = 1; i <= 8; i++) { await touch("touchMove", 80 - i * 5); await page.waitForTimeout(16); }
      await touch("touchEnd", 0);
      await page.waitForTimeout(700);
      gestures.pinchIn = await zoomLabel.textContent();
      assert.equal(gestures.pinchIn, "تكبير ×1.5", "pinching in from 160 to 80 apart halves the zoom");
      await cdp.detach();
    } else gestures.pinch = size.engine === "webkit" ? "not tried: WebKit's touch cannot be driven with two fingers here" : "not tried on a computer (trackpad above)";
    report.gestures = gestures;
    console.log("gestures:", JSON.stringify(gestures));
    await shot("14-crop-before-save");

    // f. The save: the sheet leaves with its exit, then the toast.
    const cropExit = sampleExit("ضبط الصورة الشخصية");
    await tap(page.getByTestId("photo-crop-save"));
    assertExit(await cropExit, "photo saved");
    await assertTopToast("حُفظت الصورة الشخصية.");
    assert.equal(state.uploads, 1, "one JPEG reached the server");
    assert.ok(state.avatar[0] === 0xff && state.avatar[1] === 0xd8, "it is a JPEG");
    await shot("15-photo-saved", 150);

    assert.deepEqual(errors, [], "no browser runtime errors");
    assert.deepEqual(refused, [], "nothing refused by the production CSP");
    console.log(JSON.stringify({ ...report, ok: true, calls: Object.keys(calls).length }));
  } catch (error) {
    await page.screenshot({ path: path.join(out, `${tag}-failure.png`) }).catch(() => {});
    console.error(errors.join("\n"));
    throw error;
  } finally {
    await browser.close();
    server.close();
  }
});
