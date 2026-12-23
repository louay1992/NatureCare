// The marketer web as an installable app (web.nature-care.net, owner, 7 December 2026): the designed boot splash and its
// hand-over, the manifest and installability, the service worker (offline shell, the designed offline page, updates), the
// browser colour that follows the screen, and the install invitation on the first visit on every kind of browser.
// Served like web.nature-care.net (every path the page, /marketer/* as files, the site's [[headers]] from netlify.toml:
// the CSP for "/*" and the /marketer caching and Service-Worker-Allowed headers), against a fake NatureCare server:
// nothing reaches the real backend (the browser's proxy refuses every host but this machine, see run()).
//
//   node tests/e2e/web-pwa.cjs <dist/marketer> <screenshots dir> <the site's netlify.toml>
//   DEVICE=android (default, Chromium 412 px) | DEVICE=iphone (WebKit: iPhone 375/390/430, iOS 26, iPad, the home-screen
//   launch) | DEVICE=inapp (Instagram, Facebook, TikTok and Android Firefox by user agent) | DEVICE=narrow (320 px,
//   reduced motion, largest text) | DEVICE=desktop (1280 px)
//   DEVICE=capture writes the manifest's screenshots (web/screenshots/, 412x915 at 2x and 1280x800) from this build;
//   run it from apps/marketer with ../../dist/marketer web/screenshots ../../netlify.toml, then rebuild.
// PLAYWRIGHT_PATH: a Playwright install whose browsers are present (default: this app's).
const playwright = require(process.env.PLAYWRIGHT_PATH || "playwright");
const http = require("http");
const fs = require("fs");
const os = require("os");
const path = require("path");
const assert = require("node:assert/strict");

const root = path.resolve(process.argv[2] || "../../dist/marketer");
const out = path.resolve(process.argv[3] || "shots/pwa");
fs.mkdirSync(out, { recursive: true });
const device = process.env.DEVICE || "android";
const engine = process.env.ENGINE || (device === "iphone" ? "webkit" : "chromium");
if (!process.argv[4]) throw Error("usage: node tests/e2e/web-pwa.cjs <dist/marketer> <screenshots dir> <the site's netlify.toml>");
const toml = fs.readFileSync(path.resolve(process.argv[4]), "utf8");
// Every [[headers]] block of the site: "/*" (the CSP, ...) and the /marketer ones (caching, the worker's scope).
const blocks = [...toml.matchAll(/\[\[headers\]\]\s*\n\s*for = "([^"]+)"\s*\n\s*\[headers\.values\]\s*\n((?:\s*[A-Za-z-]+ = "(?:[^"\\]|\\.)*"\s*\n?)+)/g)]
  .map(([, pattern, body]) => ({ pattern, values: Object.fromEntries([...body.matchAll(/^\s*([A-Za-z-]+) = "((?:[^"\\]|\\.)*)"/gm)].map(([, k, v]) => [k, v.replace(/\\"/g, '"')])) }));
const matches = (pattern, url) => new RegExp("^" + pattern.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*") + "$").test(url);
assert.ok(blocks.some((b) => b.pattern === "/*" && b.values["Content-Security-Policy"]), "the site's CSP is read from netlify.toml");
assert.equal(blocks.find((b) => b.pattern === "/marketer/sw.js")?.values["Service-Worker-Allowed"], "/", "the worker may control the whole site");

const THEME = "#063B1D";
const KEY = "naturecare-install-invite";
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const exp = Math.floor(Date.now() / 1000) + 3600;
const jwt = `${b64({ alg: "HS256" })}.${b64({ sub: "u1", exp, role: "authenticated" })}.sig`;
const user = { id: "u1", aud: "authenticated", role: "authenticated", email: "0912345678@sales.naturecare.local", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" };
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAHnOcQAAAAABJRU5ErkJggg==", "base64");
const product = (i, name, price, cat) => ({ id: "p" + i, name, category_id: cat, description: "وصف " + name, price, max_profit: 5000, max_order_qty: 20, media: [{ kind: "image", url: "https://img.test/p" + i + ".png" }] });
const catalog = { categories: [{ id: "c1", name: "العناية بالبشرة" }, { id: "c2", name: "العناية بالشعر" }, { id: "c3", name: "الزيوت الطبيعية" }], provinces: [{ id: "pr1", name: "دمشق" }], areas: [{ id: "a1", name: "المزة", province_id: "pr1" }],
  products: [product(1, "كريم مرطّب بزبدة الشيا", 45000, "c1"), product(2, "شامبو بالأعشاب الطبيعية", 30000, "c2"), product(3, "سيروم فيتامين سي", 80000, "c1"), product(4, "زيت الأرغان النقي", 65000, "c3"), product(5, "غسول الوجه بالصبار", 38000, "c1"), product(6, "بلسم الشعر بالعسل", 34000, "c2")] };
const orders = [{ id: "6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b", order_no: 101, status: "new", customer_name: "ريم أحمد", customer_phone: "0933111222", customer_address: "المزة", created_at: new Date().toISOString(), delivery_fee: 5000, total: 55000, assignment_reason: null, items: [{ name: "كريم مرطّب بزبدة الشيا", qty: 1, unit_price: 50000, profit: 5000 }], adjustments: [] }];

function answer(u, body) {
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
    marketer_home_preferences: { cards: [], goal: null }, marketer_order_edit_requests: [], marketer_activity: { notices: [], unread: 0, followups: [] }, marketer_read_notice: null,
    marketer_profit_preferences: {}, marketer_account: { id: "u1", name: "ليلى حسن", phone: "0912345678", avatar_path: null },
    commerce_catalog: catalog, commerce_my_orders: orders, marketer_order_history: orders, commerce_my_order_events: [],
    marketer_order_followup: null, marketer_order_revisions: null,
    earnings_my_statement: { balance: 120000, held: 20000, settings: { enabled: true, min: 100, note: "", fee: 5000 }, entries: [], withdrawals: [] },
    goals_home: { enabled: false }, team_challenges: { enabled: false }, marketer_register_provinces: [{ id: "pr1", name: "دمشق" }],
    marketer_google_signup_status: { available: false, eligible: false },
    personal_order_context: { enabled: false, held: 0, role: "marketer", offers: [] }, personal_order_access: { enabled: false, held: 0, role: "marketer", offers: [] },
  };
  if (name in rpc) return rpc[name];
  return [{ message: "not in this fixture: " + u.pathname }, 404];
}

// The manifest's screenshots show products, not blank squares: each fake product photo is drawn here (a jar or a bottle
// in NatureCare's greens and golds on a cream ground), only when capturing.
const drawn = new Map();
async function art(url) {
  const i = Number((url.match(/p(\d+)\.png/) || [0, 1])[1]);
  if (drawn.has(i)) return drawn.get(i);
  const tones = [["#E9F2E1", "#2F6B3A", "#C9A24B"], ["#F5EBD6", "#7A5A1E", "#2F6B3A"], ["#FBE9D8", "#D9822B", "#2F6B3A"], ["#EFE6D2", "#9A6B1F", "#4F7F3A"], ["#E4F0EA", "#3E8A6B", "#C9A24B"], ["#F6EAD9", "#B07A2A", "#2F6B3A"]][(i - 1) % 6];
  const [ground, body, accent] = tones;
  const bottle = i % 2 === 0;
  const shape = bottle
    ? `<rect x="215" y="120" width="70" height="60" rx="10" fill="${accent}"/><rect x="170" y="170" width="160" height="250" rx="44" fill="${body}"/>`
    : `<rect x="150" y="170" width="200" height="48" rx="16" fill="${accent}"/><rect x="140" y="210" width="220" height="190" rx="40" fill="${body}"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512"><defs><radialGradient id="g" cx="50%" cy="40%" r="70%"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="${ground}"/></radialGradient></defs>
    <rect width="512" height="512" fill="url(#g)"/><ellipse cx="250" cy="430" rx="130" ry="18" fill="#000" opacity=".08"/>${shape}
    <rect x="${bottle ? 195 : 175}" y="${bottle ? 260 : 270}" width="${bottle ? 110 : 150}" height="70" rx="12" fill="#FFFDF7" opacity=".92"/>
    <path d="M250 282c18 0 30 12 30 30-18 0-30-12-30-30z M250 282c-18 0-30 12-30 30 18 0 30-12 30-30z" fill="${body}"/>
    <path d="M360 120c40 0 70 30 70 70-40 0-70-30-70-70z" fill="#4F8F3A" opacity=".85"/><path d="M110 330c30 0 52 22 52 52-30 0-52-22-52-52z" fill="#6FA34A" opacity=".7"/></svg>`;
  const image = await require("sharp")(Buffer.from(svg)).png().toBuffer();
  drawn.set(i, image);
  return image;
}

const types = { ".js": "text/javascript", ".html": "text/html; charset=utf-8", ".png": "image/png", ".ttf": "font/ttf", ".json": "application/json", ".webmanifest": "application/manifest+json" };
// What the server holds (a second build stands for a deploy), how slow its pages are, and every request it answered
// (to count downloads of the bundle).
const serving = { root, navDelay: 0, hits: new Map() };
const server = http.createServer((q, r) => {
  const url = decodeURIComponent(q.url.split("?")[0]);
  const base = serving.root;
  const file = url.startsWith("/marketer/") ? path.join(base, url.slice("/marketer/".length)) : path.join(base, "index.html");
  if (!file.startsWith(base) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { r.writeHead(404); return r.end(); }
  serving.hits.set(url, (serving.hits.get(url) || 0) + 1);
  const served = url.startsWith("/marketer/") ? url : "/marketer/index.html";
  const headers = { "content-type": types[path.extname(file)] || "application/octet-stream" };
  for (const b of blocks) if (matches(b.pattern, url) || matches(b.pattern, served)) Object.assign(headers, b.values);
  const send = () => { r.writeHead(200, headers); fs.createReadStream(file).pipe(r); };
  if (serving.navDelay && !url.startsWith("/marketer/")) setTimeout(send, serving.navDelay); else send();
}).listen(Number(process.env.PORT || 0), () => run().then(() => { server.close(); }, (problem) => { console.error(problem); server.close(); process.exitCode = 1; }));

const UA = {
  android: "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0 Mobile Safari/537.36",
  iphone18: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1",
  iphone26: "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1",
  iphoneChrome: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/143.0 Mobile/15E148 Safari/604.1",
  ipad: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15",
  instagramAndroid: "Mozilla/5.0 (Linux; Android 15; Pixel 9 Build/AP3A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/143.0 Mobile Safari/537.36 Instagram 360.0.0.30.109 Android",
  facebookIos: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/480.0.0;FBBV/1;FBDV/iPhone16,2;FBMD/iPhone;FBSN/iOS;FBSV/18.5;FBSS/3;FBID/phone;FBLC/ar_AR;FBOP/5]",
  tiktokIos: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 musical_ly_37.0.0 JsSdk/2.0 NetType/WIFI Channel/App Store ByteLocale/ar Region/SY",
  firefoxAndroid: "Mozilla/5.0 (Android 15; Mobile; rv:146.0) Gecko/146.0 Firefox/146.0",
  desktop: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0 Safari/537.36",
};

async function run() {
  const base = "http://localhost:" + server.address().port;
  // Nothing may reach the real backend. Once the worker controls the page, WebKit sends the page's requests through it
  // and neither page.route nor context.route sees them, so every browser runs behind a proxy that refuses all but this
  // machine: a request the fake server below does not answer fails instead of reaching production.
  const browser = await playwright[engine].launch({ proxy: { server: "http://127.0.0.1:9", bypass: "localhost,127.0.0.1" } });
  const problems = [];
  // pageRoutes: the fake server is routed on the page rather than the context. Context routing turns the browser's HTTP
  // cache off for the service worker too, which would hide whether the worker reuses the files the page downloaded.
  const open = async (name, options = {}, { record, before, pageRoutes = false } = {}) => {
    const ctx = await browser.newContext({ deviceScaleFactor: 1, locale: "ar", ...options });
    if (record !== undefined) await ctx.addInitScript(([key, value]) => { if (!sessionStorage.getItem("nc-test-seeded")) { sessionStorage.setItem("nc-test-seeded", "1"); localStorage.setItem(key, value); } }, [KEY, JSON.stringify(record)]);
    // Every CSP refusal on the page is a failure (the site allows scripts from its own origin only).
    await ctx.addInitScript(() => { window.__csp = []; document.addEventListener("securitypolicyviolation", (e) => window.__csp.push(`${e.violatedDirective} ${e.blockedURI}`)); });
    if (before) await before(ctx);
    const page0 = pageRoutes ? await ctx.newPage() : null;
    const target = page0 || ctx;
    await target.route("https://img.test/**", async (r) => r.fulfill({ body: device === "capture" ? await art(r.request().url()) : png, contentType: "image/png" }));
    await target.route("https://kppfaheorfkpifihjcpw.supabase.co/**", async (r) => {
      const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
      if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers });
      let body = {};
      try { body = JSON.parse(r.request().postData() || "{}"); } catch { /* not JSON */ }
      const result = answer(new URL(r.request().url()), body);
      const [data, status] = Array.isArray(result) && result.length === 2 && typeof result[1] === "number" ? result : [result, 200];
      return r.fulfill({ status, contentType: "application/json", body: status === 204 ? "" : JSON.stringify(data), headers });
    });
    const page = page0 || await ctx.newPage();
    page.on("pageerror", (e) => { if (!(engine === "webkit" && /due to access control checks/.test(e.message))) problems.push(`${name}: ${e.message}`); });
    const shot = async (label) => { await page.waitForTimeout(500); await page.screenshot({ path: path.join(out, `${device}-${label}.png`) }); console.log("capture:", label); };
    const tap = (locator) => (options.hasTouch ? locator.tap() : locator.click());
    const csp = async () => assert.deepEqual(await page.evaluate(() => window.__csp), [], `${name}: no CSP refusal`);
    return { ctx, page, shot, tap, csp };
  };
  const signIn = (page) => page.waitForSelector('input[aria-label="رقم الموبايل"]', { timeout: 30000 });
  const booted = (page) => page.waitForFunction(() => !document.getElementById("nc-boot"), null, { timeout: 30000 });
  const sheetTitle = (page, title) => page.getByText(title, { exact: true });
  const record = (page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) || "null"), KEY);
  // The sheet never comes by itself: a few seconds past the longest wait (the boot, the settle, Chromium's offer).
  const noSheet = async (page, why) => { await page.waitForTimeout(4500); assert.equal(await page.getByTestId("install-hero").count(), 0, why); };
  const fits = async (page, where) => {
    // Past the sheet's rise (and a layout change when Chromium's offer arrives while it is open).
    await page.waitForTimeout(700);
    const { width, scroll } = await page.evaluate(() => ({ width: innerWidth, scroll: document.scrollingElement.scrollWidth }));
    assert.ok(scroll <= width, `${where}: nothing wider than the screen (${scroll} > ${width})`);
    for (const id of ["install-now", "install-understood", "install-copy", "install-later"]) {
      const button = page.getByTestId(id);
      if (!(await button.count())) continue;
      const box = await button.boundingBox();
      const view = page.viewportSize();
      assert.ok(box && box.y >= 0 && box.y + box.height <= view.height + 1 && box.x >= 0 && box.x + box.width <= view.width + 1, `${where}: «${id}» is on the screen`);
    }
  };

  try {
    if (device === "android") await android(base, open, { signIn, booted, sheetTitle, record, noSheet, fits });
    else if (device === "iphone") await iphone(base, open, { signIn, booted, sheetTitle, record, noSheet, fits });
    else if (device === "inapp") await inapp(base, open, { signIn, booted, sheetTitle, record, noSheet, fits });
    else if (device === "narrow") await narrow(base, open, { signIn, booted, sheetTitle, record, noSheet, fits });
    else if (device === "desktop") await desktop(base, open, { signIn, booted, sheetTitle, record, noSheet, fits });
    else if (device === "capture") await capture(base, open, { signIn, booted });
    else throw Error("unknown DEVICE " + device);
    assert.deepEqual(problems, [], "no page errors");
    console.log(`web-pwa ${device}: all checks passed`);
  } finally {
    await browser.close();
  }
}

/** A deploy: a copy of this build with a new commit in the page and in build.json, and a new worker version. */
function nextBuild() {
  const commit = "e".repeat(40);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nc-marketer-v2-"));
  fs.cpSync(root, dir, { recursive: true });
  const page = path.join(dir, "index.html");
  const html = fs.readFileSync(page, "utf8");
  assert.match(html, /<meta name="source-commit" content="[0-9a-f]+">/, "the page carries its commit");
  fs.writeFileSync(page, html.replace(/(<meta name="source-commit" content=")[0-9a-f]+/, `$1${commit}`));
  const stamp = JSON.parse(fs.readFileSync(path.join(dir, "build.json"), "utf8"));
  fs.writeFileSync(path.join(dir, "build.json"), JSON.stringify({ ...stamp, sourceCommit: commit }));
  // The worker, found by its version line (its name is the one the build gives it).
  const workerFile = fs.readdirSync(dir).map((f) => path.join(dir, f)).find((f) => f.endsWith(".js") && /const VERSION = "/.test(fs.readFileSync(f, "utf8")));
  const worker = fs.readFileSync(workerFile, "utf8");
  assert.match(worker, /const VERSION = "[^"]+";/);
  fs.writeFileSync(workerFile, worker.replace(/const VERSION = "([^"]+)";/, 'const VERSION = "$1-next";'));
  return { dir, commit };
}

/** A synthetic install offer, as Chromium makes it: prompt() notes whether it ran inside her tap, and counts. */
const makeOffer = (page, outcome = "accepted") => page.evaluate((choice) => {
  const offer = new Event("beforeinstallprompt", { cancelable: true });
  offer.prompt = () => { window.__prompts = (window.__prompts || 0) + 1; window.__prompted = { activation: navigator.userActivation ? navigator.userActivation.isActive : null }; return Promise.resolve(); };
  offer.userChoice = Promise.resolve({ outcome: choice, platform: "web" });
  window.dispatchEvent(offer);
  return offer.defaultPrevented;
}, outcome);

async function android(base, open, h) {
  const phone = { viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true, userAgent: UA.android };
  // 1. The first visit: the splash, the hand-over, installability, the worker, the colour, the offer and the install.
  {
    const { ctx, page, shot, tap, csp } = await open("first visit", phone, { pageRoutes: true });
    const response = await page.goto(base + "/");
    const html = await response.text();
    assert.match(html, /<html lang="ar">/, "html keeps lang=ar without dir");
    assert.match(html, /id="nc-boot"/, "the splash is in the page from the first paint");
    assert.match(html, /<link rel="preload" href="\/marketer\/[^"]+\.ttf" as="font" type="font\/ttf" crossorigin>/, "the Arabic fonts are preloaded");
    assert.match(html, /interactive-widget=resizes-content/, "the keyboard resizes the page");
    assert.equal(await page.evaluate(() => document.querySelector('meta[name="theme-color"]').content), THEME, "the browser bar is forest green during the splash");
    // The offer comes before the app has started; boot.js keeps it (its own bar is not shown).
    assert.equal(await makeOffer(page), true, "boot.js keeps the offer (preventDefault)");
    await h.booted(page);
    await h.signIn(page);
    assert.notEqual(await page.evaluate(() => document.querySelector('meta[name="theme-color"]').content), THEME, "the browser bar takes the screen's colour after the hand-over");
    await page.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 20000 });
    const scope = await page.evaluate(async () => (await navigator.serviceWorker.getRegistration("/")).scope);
    assert.equal(scope, base + "/", "the worker controls the whole site");
    // The worker keeps the bundle the page has just downloaded from the HTTP cache: a phone downloads it once.
    const bundles = [...serving.hits].filter(([url]) => /^\/marketer\/_expo\/static\/js\/web\/index-[0-9a-f]+\.js$/.test(url));
    assert.equal(bundles.length, 1, "one main bundle");
    assert.equal(bundles[0][1], 1, `the main bundle is downloaded once on the first visit (${bundles[0][1]} times)`);
    const cdp = await ctx.newCDPSession(page);
    const manifest = await cdp.send("Page.getAppManifest");
    assert.deepEqual(manifest.errors, [], "the manifest parses without errors");
    const data = JSON.parse(manifest.data);
    for (const field of ["id", "name", "short_name", "description", "start_url", "scope", "display", "orientation", "theme_color", "background_color"]) assert.ok(data[field], `manifest ${field}`);
    assert.ok(data.icons.some((i) => i.purpose === "maskable") && data.icons.some((i) => (i.purpose || "any") === "any"), "any and maskable icons");
    assert.ok(data.screenshots.some((s) => s.form_factor === "narrow") && data.screenshots.some((s) => s.form_factor === "wide"), "narrow and wide screenshots");
    for (const s of data.screenshots) assert.equal((await page.request.get(base + s.src)).status(), 200, `${s.src} is served`);
    assert.deepEqual((await cdp.send("Page.getInstallabilityErrors")).installabilityErrors, [], "Chromium can install it");
    // The invitation opens with «تثبيت»: one tap opens the browser's own dialog, from her tap.
    await page.getByTestId("install-now").waitFor({ timeout: 8000 });
    await h.sheetTitle(page, "ثبّتي NatureCare كتطبيق").waitFor();
    assert.equal(await page.getByTestId("install-later").count(), 1, "«لاحقًا» beside it");
    assert.equal((await h.record(page)).shown, 1, "the invitation is counted");
    const label = await page.getByTestId("install-hero").getByText("NatureCare", { exact: true }).evaluate((el) => ({ scroll: el.scrollWidth, width: el.clientWidth }));
    assert.ok(label.scroll <= label.width, `the icon's name is not cut (${label.scroll} > ${label.width})`);
    await shot("02-invite-chromium");
    await tap(page.getByTestId("install-now"));
    await page.getByTestId("install-done").waitFor();
    assert.deepEqual(await page.evaluate(() => window.__prompted), { activation: true }, "prompt() ran inside her tap");
    await page.evaluate(() => window.dispatchEvent(new Event("appinstalled")));
    assert.equal((await h.record(page)).installed, true, "the install is remembered");
    await shot("03-installed");
    await tap(page.getByTestId("install-finish"));
    await page.reload();
    await h.signIn(page);
    await h.noSheet(page, "never again after an install");
    assert.equal(await page.getByTestId("install-entry").count(), 0, "no «تثبيت التطبيق» once installed");
    // Offline: the shell comes from the worker; without it, the designed offline page.
    await ctx.setOffline(true);
    await page.reload();
    await h.signIn(page);
    await shot("04-offline-shell");
    await page.evaluate(async () => { for (const name of await caches.keys()) { const cache = await caches.open(name); await cache.delete("/marketer/index.html"); } });
    await page.reload();
    await page.getByText("لا يوجد اتصال بالإنترنت").waitFor();
    assert.equal(await page.getByRole("link", { name: "إعادة المحاولة" }).count(), 1, "the offline page offers to try again");
    await shot("05-offline-page");
    await ctx.setOffline(false);
    await page.goto(base + "/");
    await h.signIn(page);
    await csp();
    await ctx.close();
  }
  // 1b. The boot splash, seen on a slow connection (the bundle held back): the mark on forest green, then the slow-network
  //     line after 12 s.
  {
    const { ctx, page, shot } = await open("boot splash", { ...phone, serviceWorkers: "block" }, { record: { installed: true } });
    let release;
    const held = new Promise((resolve) => { release = resolve; });
    await ctx.route(/\/marketer\/_expo\/static\/js\/web\/index-[0-9a-f]+\.js$/, async (r) => { await held; await r.continue(); });
    // The bundle is a deferred script, so the page never reaches DOMContentLoaded while it is held back.
    await page.goto(base + "/", { waitUntil: "commit" });
    await page.locator("#nc-boot").waitFor({ state: "visible" });
    await page.waitForTimeout(900);
    await shot("01-boot");
    await page.waitForTimeout(12500);
    assert.ok(await page.locator("#nc-boot").isVisible(), "the splash stays while the bundle is on its way");
    await shot("01b-boot-slow");
    release();
    await h.booted(page);
    await h.signIn(page);
    await ctx.close();
  }
  // 1c. Chromium's dialog dismissed: the offer is spent, so the sheet turns to the browser menu's steps (no dead «تثبيت»);
  //     a new offer from the browser brings «تثبيت» back.
  {
    const { ctx, page, shot, tap } = await open("declined", phone);
    await page.goto(base + "/");
    await h.signIn(page);
    await makeOffer(page, "dismissed");
    await page.getByTestId("install-now").waitFor({ timeout: 8000 });
    await tap(page.getByTestId("install-now"));
    await page.getByTestId("install-declined").waitFor();
    assert.equal(await page.getByTestId("install-now").count(), 0, "no «تثبيت» that cannot open anything");
    assert.equal(await page.getByText("اضغطي ⋮ في أعلى المتصفح").count(), 1, "the ⋮ menu guide after a dismissal");
    await page.getByTestId("install-understood").waitFor();
    assert.equal(await page.evaluate(() => window.__prompts), 1);
    await h.fits(page, "declined");
    await shot("02b-declined");
    await makeOffer(page, "accepted");
    await page.getByTestId("install-now").waitFor();
    await tap(page.getByTestId("install-now"));
    await page.getByTestId("install-done").waitFor();
    assert.equal(await page.evaluate(() => window.__prompts), 2, "the new offer opens from her second tap");
    await ctx.close();
  }
  // 1d. An install noted earlier, then removed (or only a shortcut): Chromium offers again, so the entry comes back.
  {
    const { ctx, page } = await open("reinstall", phone, { record: { shown: 1, at: Date.now(), installed: true } });
    await page.goto(base + "/");
    await h.signIn(page);
    await page.waitForTimeout(1500);
    assert.equal(await page.getByTestId("install-entry").count(), 0, "installed: no entry");
    await makeOffer(page);
    await page.getByTestId("install-entry").waitFor({ timeout: 5000 });
    assert.equal((await h.record(page)).installed, false, "the old install note is cleared");
    await ctx.close();
  }
  // 2. «لاحقًا»: remembered, «تثبيت التطبيق» stays, again after three days, three invitations at most.
  {
    const { ctx, page, shot, tap } = await open("later", phone);
    await page.goto(base + "/");
    await h.signIn(page);
    // No offer from the browser (the engagement rules): after its wait, the sheet guides by the menu.
    await page.getByTestId("install-understood").waitFor({ timeout: 10000 });
    assert.equal(await page.getByText("اضغطي ⋮ في أعلى المتصفح").count(), 1, "the ⋮ menu guide");
    await shot("06-invite-menu");
    await tap(page.getByTestId("install-later"));
    await page.getByTestId("install-hero").waitFor({ state: "detached" });
    const first = await h.record(page);
    assert.equal(first.shown, 1);
    await page.reload();
    await h.signIn(page);
    await h.noSheet(page, "«لاحقًا» is remembered");
    await page.getByTestId("install-entry").waitFor();
    await shot("07-sign-in-entry");
    await tap(page.getByTestId("install-entry"));
    await page.getByTestId("install-hero").waitFor();
    await tap(page.getByTestId("install-later"));
    await page.getByTestId("install-hero").waitFor({ state: "detached" });
    assert.equal((await h.record(page)).shown, 1, "opening it by hand is not an invitation");
    const threeDays = 3 * 24 * 60 * 60 * 1000;
    await page.evaluate(([key, at]) => localStorage.setItem(key, JSON.stringify({ shown: 1, at })), [KEY, Date.now() - threeDays - 60000]);
    await page.reload();
    await page.getByTestId("install-hero").waitFor({ timeout: 10000 });
    assert.equal((await h.record(page)).shown, 2, "invited again after three days");
    // A history Back (Safari's Back and the iOS swipe; here a script's) closes the invitation that opened by itself before
    // any touch, like «لاحقًا», instead of leaving the site. Chrome's own Back before a user gesture may skip the entry:
    // that is checked on a real Android phone (docs/marketer-web-back-device-checks.ar.md).
    await page.waitForTimeout(600);
    await page.evaluate(() => history.back());
    await page.getByTestId("install-hero").waitFor({ state: "detached", timeout: 5000 });
    assert.equal(new URL(page.url()).origin, base, "Back closed the invitation and stayed in the app");
    await page.evaluate(([key, at]) => localStorage.setItem(key, JSON.stringify({ shown: 3, at })), [KEY, Date.now() - threeDays * 2]);
    await page.reload();
    await h.signIn(page);
    await h.noSheet(page, "three invitations at most");
    assert.equal(await page.getByTestId("install-entry").count(), 1, "«تثبيت التطبيق» stays after the last invitation");
    await ctx.close();
  }
  // 3. A deploy with the real worker on a slow network: the new worker is still installing when the update is offered;
  //    one tap on «تحديث الآن» waits for it, lets it take over and reloads into the new build, past the kept page.
  {
    const { ctx, page, tap, shot } = await open("update with worker", phone, { record: { installed: true } });
    await page.goto(base + "/");
    await page.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 20000 });
    await h.signIn(page);
    const running = () => page.evaluate(() => document.querySelector('meta[name="source-commit"]').content);
    const before = await running();
    const previousChunk = "/marketer/_expo/static/js/web/previous-deadbeef.js";
    const previousCache = await page.evaluate(async (url) => {
      const name = (await caches.keys()).find((key) => key.startsWith("naturecare-marketer-"));
      const cache = await caches.open(name);
      await cache.put(url, new Response("previous release chunk", { headers: { "content-type": "text/javascript" } }));
      return name;
    }, previousChunk);
    const next = nextBuild();
    try {
      serving.root = next.dir;
      serving.navDelay = 5000;
      await page.evaluate(() => navigator.serviceWorker.getRegistration("/").then((r) => r.update()));
      await page.getByTestId("update-notice").waitFor({ timeout: 20000 });
      await tap(page.getByTestId("update-notice"));
      await page.getByTestId("web-update-now").waitFor();
      await Promise.all([page.waitForURL(/nc-update=|\/$/, { timeout: 60000, waitUntil: "load" }).catch(() => undefined), tap(page.getByTestId("web-update-now"))]);
      await page.waitForFunction((commit) => document.querySelector('meta[name="source-commit"]')?.content === commit, next.commit, { timeout: 60000 });
      await h.signIn(page);
      assert.notEqual(before, next.commit);
      assert.doesNotMatch(page.url(), /nc-update/, "the update mark leaves the address bar");
      const state = await page.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration("/"); return { waiting: !!r.waiting, caches: await caches.keys() }; });
      assert.equal(state.waiting, false, "the new worker took over");
      assert.deepEqual(state.caches.filter((n) => n.startsWith("naturecare-marketer-")).sort(), [previousCache, previousCache + "-next"].sort(),
        "the worker keeps the current and previous releases");
      const retained = await page.evaluate((url) => fetch(url).then((response) => response.text()), previousChunk);
      assert.equal(retained, "previous release chunk", "the active worker still serves a file absent from the new deployment");
      await page.waitForTimeout(6000);
      assert.equal(await page.getByTestId("update-notice").count(), 0, "no update offered once on the new build");
      await shot("08b-updated");
    } finally {
      serving.root = root;
      serving.navDelay = 0;
      fs.rmSync(next.dir, { recursive: true, force: true });
    }
    await ctx.close();
  }
  // 3b. The update sheet's design, from a newer build.json (the worker is set aside here, so the stamp comes straight
  //     from the fake server).
  {
    const { ctx, page, tap, shot } = await open("update", { ...phone, serviceWorkers: "block" }, { record: { installed: true } });
    await ctx.route("**/marketer/build.json", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ schema: 1, sourceCommit: "f".repeat(40) }) }));
    await page.goto(base + "/");
    await h.signIn(page);
    await page.getByTestId("update-notice").waitFor({ timeout: 15000 });
    await tap(page.getByTestId("update-notice"));
    await page.getByTestId("web-update-now").waitFor();
    await shot("08-update");
    await page.evaluate(() => { window.__before = true; });
    await Promise.all([page.waitForEvent("load", { timeout: 15000 }), tap(page.getByTestId("web-update-now"))]);
    assert.equal(await page.evaluate(() => window.__before), undefined, "«تحديث الآن» reloads the page");
    await ctx.close();
  }
  // 4. The same build stamp: no update offered.
  {
    const { ctx, page } = await open("current", { ...phone, serviceWorkers: "block" }, { record: { installed: true } });
    await page.goto(base + "/");
    await h.signIn(page);
    await page.waitForTimeout(6000);
    assert.equal(await page.getByTestId("update-notice").count(), 0, "no update offered for the running build");
    await ctx.close();
  }
}

async function iphone(base, open, h) {
  const sizes = [[375, 667, UA.iphone18], [390, 844, UA.iphone18], [430, 932, UA.iphone26]];
  for (const [width, height, userAgent] of sizes) {
    const { ctx, page, shot, tap, csp } = await open(`iphone ${width}`, { viewport: { width, height }, isMobile: true, hasTouch: true, userAgent });
    await page.goto(base + "/");
    await h.booted(page);
    await page.getByTestId("install-hero").waitFor({ timeout: 10000 });
    await h.sheetTitle(page, "أضيفي NatureCare إلى الشاشة الرئيسية").waitFor();
    const share = await page.getByTestId("install-step-share").innerText();
    if (userAgent === UA.iphone26) assert.match(share, /•••/, "iOS 26: Share sits behind •••");
    else assert.match(share, /بالأسفل/, "Share in Safari's bottom bar");
    assert.match(await page.getByTestId("install-step-add").innerText(), /إضافة إلى الشاشة الرئيسية/);
    assert.match(await page.getByTestId("install-step-confirm").innerText(), /إضافة/);
    const pointer = await page.getByTestId("install-pointer").boundingBox();
    const steps = await page.getByTestId("install-steps").boundingBox();
    assert.ok(pointer.y > steps.y, "the arrow points down to the bottom bar");
    assert.equal(await page.getByTestId("install-now").count(), 0, "no install button Safari would ignore");
    await h.fits(page, `iPhone ${width}`);
    await shot(`01-guide-${width}`);
    await tap(page.getByTestId("install-understood"));
    await page.getByTestId("install-coach").waitFor();
    await shot(`02-coach-${width}`);
    await page.getByTestId("install-entry").waitFor();
    await csp();
    await ctx.close();
  }
  // Safari's visible height (its bars take the rest): the steps come before the footer, at every size and on iOS 26.
  for (const [width, height, userAgent] of [[375, 548, UA.iphone18], [390, 664, UA.iphone18], [320, 460, UA.iphone18], [402, 760, UA.iphone26]]) {
    const { ctx, page, shot } = await open(`safari ${width}x${height}`, { viewport: { width, height }, isMobile: true, hasTouch: true, userAgent });
    await page.goto(base + "/");
    await page.getByTestId("install-hero").waitFor({ timeout: 10000 });
    await page.waitForTimeout(900);
    const share = await page.getByTestId("install-step-share").boundingBox();
    const footer = await page.getByTestId("install-understood").boundingBox();
    assert.ok(share.y >= 0 && share.y + share.height <= footer.y, `${width}x${height}: the Share step is above the footer (${share.y + share.height} > ${footer.y})`);
    if (height >= 664) {
      const confirm = await page.getByTestId("install-step-confirm").boundingBox();
      assert.ok(confirm.y + confirm.height <= footer.y, `${width}x${height}: all three steps are seen without scrolling`);
    }
    await shot(`04-safari-${width}x${height}`);
    await ctx.close();
  }
  // iPad: Share is at the top.
  {
    // iPadOS Safari presents itself as a Mac; only its touch points tell (a real iPad reports 5).
    const { ctx, page, shot } = await open("ipad", { viewport: { width: 820, height: 1180 }, hasTouch: true, userAgent: UA.ipad },
      { before: (c) => c.addInitScript(() => Object.defineProperty(Navigator.prototype, "maxTouchPoints", { get: () => 5 })) });
    await page.goto(base + "/");
    await page.getByTestId("install-hero").waitFor({ timeout: 10000 });
    assert.match(await page.getByTestId("install-step-share").innerText(), /أعلى/, "iPad: Share at the top");
    const pointer = await page.getByTestId("install-pointer").boundingBox();
    const steps = await page.getByTestId("install-steps").boundingBox();
    assert.ok(pointer.y < steps.y, "the arrow points up");
    await shot("03-ipad");
    await ctx.close();
  }
  // Chrome on the iPhone adds to the home screen through the same Share sheet.
  {
    const { ctx, page } = await open("iphone chrome", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, userAgent: UA.iphoneChrome });
    await page.goto(base + "/");
    await page.getByTestId("install-hero").waitFor({ timeout: 10000 });
    assert.equal(await page.getByTestId("install-step-add").count(), 1, "iOS Chrome: the home-screen guide");
    await ctx.close();
  }
  // Opened from the home screen: no invitation, no entry.
  {
    const { ctx, page } = await open("standalone", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, userAgent: UA.iphone18 },
      { before: (c) => c.addInitScript(() => Object.defineProperty(navigator, "standalone", { value: true })) });
    await page.goto(base + "/");
    await h.signIn(page);
    await h.noSheet(page, "no invitation in the home-screen app");
    assert.equal(await page.getByTestId("install-entry").count(), 0, "no «تثبيت التطبيق» in the home-screen app");
    await ctx.close();
  }
}

async function inapp(base, open, h) {
  const phone = (userAgent, ios) => ({ viewport: ios ? { width: 390, height: 844 } : { width: 412, height: 915 }, isMobile: true, hasTouch: true, userAgent });
  for (const [label, userAgent, ios, app] of [["instagram-android", UA.instagramAndroid, false, "Instagram"], ["facebook-ios", UA.facebookIos, true, "Facebook"], ["tiktok-ios", UA.tiktokIos, true, "TikTok"]]) {
    const { ctx, page, shot, tap } = await open(label, phone(userAgent, ios), { before: (c) => c.grantPermissions(["clipboard-read", "clipboard-write"], { origin: base }) });
    await page.goto(base + "/");
    await page.getByTestId("install-copy").waitFor({ timeout: 10000 });
    await h.sheetTitle(page, "افتحي NatureCare في المتصفح").waitFor();
    assert.match(await page.getByTestId("install-inapp-reason").innerText(), new RegExp(`${app}[\\s\\S]*${ios ? "Safari" : "Chrome"}`), `${label}: names the app and the browser`);
    assert.equal(await page.getByTestId("install-open-chrome").count(), ios ? 0 : 1, `${label}: «فتح في Chrome» on Android only`);
    await h.fits(page, label);
    await shot(`01-${label}`);
    await tap(page.getByTestId("install-copy"));
    await page.getByText("نُسخ الرابط", { exact: true }).waitFor();
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), base + "/", `${label}: the app's link is copied`);
    await ctx.close();
  }
  // Firefox on Android: ⋮ then install.
  {
    const { ctx, page, shot } = await open("firefox", phone(UA.firefoxAndroid, false));
    await page.goto(base + "/");
    await page.getByTestId("install-understood").waitFor({ timeout: 10000 });
    assert.equal(await page.getByText("اضغطي ⋮ في أعلى المتصفح").count(), 1, "the ⋮ menu guide");
    await shot("02-firefox-android");
    await ctx.close();
  }
}

async function narrow(base, open, h) {
  // 320 px, reduced motion: the splash leaves at once, the sheet and its actions fit.
  {
    const { ctx, page, shot, tap } = await open("320 reduced", { viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true, userAgent: UA.iphone18, reducedMotion: "reduce" });
    await page.goto(base + "/");
    await h.booted(page);
    await page.getByTestId("install-hero").waitFor({ timeout: 10000 });
    await page.waitForTimeout(300);
    await h.fits(page, "320 px");
    const animating = await page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running" && a.effect && a.effect.getTiming().iterations === Infinity).length);
    assert.equal(animating, 0, "reduced motion: nothing loops");
    await shot("01-320-reduced");
    await tap(page.getByTestId("install-later"));
    await page.getByTestId("install-entry").waitFor();
    await shot("02-320-entry");
    await ctx.close();
  }
  // The largest text: Android Chrome scales text by zooming the page, so a 412 px phone at 150% lays out 275 CSS px.
  {
    const { ctx, page, shot } = await open("largest text", { viewport: { width: 275, height: 610 }, isMobile: true, hasTouch: true, userAgent: UA.android });
    await page.goto(base + "/");
    await page.getByTestId("install-understood").waitFor({ timeout: 10000 });
    await page.waitForTimeout(900);
    await h.fits(page, "largest text");
    const first = await page.getByTestId("install-steps").locator("[data-testid], div").first().boundingBox();
    const footer = await page.getByTestId("install-understood").boundingBox();
    assert.ok(first.y + first.height <= footer.y, "largest text: the first step is above the footer");
    await shot("03-largest-text");
    // Chromium makes its offer: the home-screen hero's tiles fit the 275 px column.
    await makeOffer(page);
    await page.getByTestId("install-now").waitFor();
    await h.fits(page, "largest text with the offer");
    const hero = await page.getByTestId("install-hero").evaluate((el) => { const row = el.firstElementChild; const kids = [...row.children].map((c) => c.getBoundingClientRect()); return { overlap: kids.some((a, i) => kids.some((b, j) => i < j && a.left < b.right - 1 && b.left < a.right - 1)), inside: kids.every((k) => k.left >= el.getBoundingClientRect().left && k.right <= el.getBoundingClientRect().right + 1) }; });
    assert.deepEqual(hero, { overlap: false, inside: true }, "the hero's tiles never overlap");
    await shot("03b-largest-text-offer");
    await ctx.close();
  }
  // A 320x568 phone that was invited already: «تثبيت التطبيق» sits under the card's links, «تسجيل الدخول» in the first view.
  {
    const { ctx, page, shot } = await open("320 sign-in", { viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true, userAgent: UA.android },
      { record: { shown: 1, at: Date.now() } });
    await page.goto(base + "/");
    await h.signIn(page);
    await page.getByTestId("install-entry").waitFor({ timeout: 8000 });
    const action = await page.locator('[aria-label="تسجيل الدخول"]').last().boundingBox();
    assert.ok(action.y + action.height <= 568, `«تسجيل الدخول» is in the first view (${action.y + action.height} > 568)`);
    const entry = await page.getByTestId("install-entry").boundingBox();
    assert.ok(entry.y > action.y, "the entry sits under the sign-in action");
    await shot("04-320-sign-in");
    await page.getByTestId("install-entry").scrollIntoViewIfNeeded();
    await shot("05-320-sign-in-entry");
    await ctx.close();
  }
}

async function desktop(base, open, h) {
  const { ctx, page, shot, csp } = await open("desktop", { viewport: { width: 1280, height: 800 }, userAgent: UA.desktop });
  await page.goto(base + "/");
  await h.signIn(page);
  await makeOffer(page);
  await page.getByTestId("install-now").waitFor({ timeout: 10000 });
  await page.waitForTimeout(900);
  await h.fits(page, "desktop");
  await shot("01-invite-desktop");
  await csp();
  await ctx.close();
}

/** The manifest's screenshots, from this build with the fake server. */
async function capture(base, open, h) {
  const shots = [["narrow-home", { width: 412, height: 915 }, 2, "home"], ["narrow-catalog", { width: 412, height: 915 }, 2, "products"], ["wide-home", { width: 1280, height: 800 }, 1, "home"]];
  for (const [name, viewport, scale, tab] of shots) {
    const touch = viewport.width < 600;
    const { ctx, page } = await open(name, { viewport, deviceScaleFactor: scale, isMobile: touch, hasTouch: touch, userAgent: touch ? UA.android : UA.desktop }, { record: { installed: true } });
    await page.goto(base + "/");
    await h.signIn(page);
    await page.fill('input[aria-label="رقم الموبايل"]', "0912345678");
    await page.fill('input[aria-label="كلمة المرور"]', "good");
    await page.locator('[aria-label="تسجيل الدخول"]').click();
    await page.getByRole("tab", { name: "الرئيسية", exact: true }).waitFor({ timeout: 30000 });
    // The Plus introduction is answered «لاحقاً»: the screenshot shows the screen, not a first-time hint.
    const later = page.getByRole("button", { name: "لاحقاً", exact: true });
    await later.first().waitFor({ timeout: 6000 }).then(() => later.first().click(), () => {});
    if (tab === "products") await page.getByRole("tab", { name: "المنتجات", exact: true }).click();
    await page.waitForTimeout(2500);
    await page.screenshot({ path: path.join(out, `${name}.png`) });
    console.log("capture:", name);
    await ctx.close();
  }
}
