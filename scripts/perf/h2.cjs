// Sync harness for the marketer web export: how many calls, bytes, catalogue reads and vault writes the app makes
// while it sits idle, comes back from the background, or keeps its snapshot. Local and synthetic only:
// Chromium resolves the Supabase host to a fake HTTPS server on 127.0.0.1 and every other host to NOTFOUND
// (each refused request is listed in `blocked`). No real account, database or network is ever touched.
//
// usage: node scripts/perf/h2.cjs <config.json>
// config: {
//   build:   folder of `npx expo export --platform web` for apps/marketer,
//   label, out: name and folder of the JSON result,
//   catalog: commerce_catalog JSON from a seeded synthetic database (5,200 SKUs in docs/marketer-sync-performance.ar.md),
//   labels:  marketer_availability_catalogue JSON of the same database (optional),
//   orders:  how many synthetic orders the fake server holds (650 in the doc),
//   mode:    "idle" | "visibility" | "reconnect" | "storage" | "slow",  idleTab: "home" | "orders",  seconds,
//   away:    seconds of each background trip in "visibility" mode, e.g. [5, 5, 90],
//   offlineSeconds, afterSeconds: in "reconnect" mode, how long the connection is lost (60) and watched after (20),
//   open:    "plus" opens NatureCare Plus (its floating mark) before an idle run (optional),
//   offerEndsIn: seconds; the first product gets a 10% offer ending that long after the fake server starts (optional;
//            an idle run then lists the catalogue reads after that boundary in `offerBoundary`),
//   images:  folder with original.jpg, render480.webp, render1080.webp, thumb480.webp (optional; a 1x1 image otherwise),
//   network: {kbps, rtt}, cpu, serverDelay: {rpcName: ms}  (optional throttling) }
// It writes a self-signed certificate for the fake server into the out folder on first use (openssl).
const http = require("node:http"), https = require("node:https"), fs = require("node:fs"), path = require("node:path"), zlib = require("node:zlib");
const { execFileSync } = require("node:child_process");
const { chromium } = require(path.resolve(__dirname, "../../node_modules/playwright"));
const cfg = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
fs.mkdirSync(cfg.out, { recursive: true });
const HOSTNAME = "kppfaheorfkpifihjcpw.supabase.co", HOST = "https://" + HOSTNAME;
// A 1x1 transparent WebP stands in for catalogue images when no image folder is given.
const PIXEL = Buffer.from("UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==", "base64");
const image = (file) => (cfg.images ? fs.readFileSync(path.join(cfg.images, file)) : PIXEL);
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const exp = Math.floor(Date.now() / 1000) + 3600 * 6;
const jwt = `${b64({ alg: "HS256" })}.${b64({ sub: "u1", exp, role: "authenticated", session_id: "80000000-0000-4000-8000-000000000001" })}.sig`;
const user = { id: "u1", aud: "authenticated", role: "authenticated", email: "0912345678@sales.naturecare.local", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" };
let catalogRaw = fs.readFileSync(cfg.catalog);
const labelsRaw = cfg.labels ? fs.readFileSync(cfg.labels) : null;
const catalog = JSON.parse(catalogRaw);
const offerEndsAt = cfg.offerEndsIn ? Date.now() + cfg.offerEndsIn * 1000 : null;
if (offerEndsAt) {
  catalog.products[0].offer = { id: "90000000-0000-4000-8000-000000000001", kind: "discount", title: "عرض تجريبي", description: "",
    discount_type: "percent", discount_value: 10, ends_at: new Date(offerEndsAt).toISOString(), max_per_order: null, remaining: null };
  catalogRaw = Buffer.from(JSON.stringify(catalog));
}
const pid = (i) => catalog.products[i % catalog.products.length].id;
const uuid = (i, k) => `${String(k).padStart(8, "0")}-0000-4000-8000-${String(i).padStart(12, "0")}`;
// Synthetic orders shaped like marketer_order_history rows (~1.4 KB each, close to db-volume's 431 KB / 300 rows).
const N = cfg.orders ?? 60;
const statuses = ["delivered", "delivered", "delivered", "cancelled", "out_for_delivery", "assigned", "pending"];
const orders = Array.from({ length: N }, (_, i) => ({ id: uuid(i, 3), order_no: 100000 + i, status: statuses[i % statuses.length], customer_name: "زبونة رقم " + i, customer_phone: "0933" + String(100000 + i),
  customer_address: "دمشق، المزة، شارع الجلاء، بناء " + i, province_id: "p1", area_id: "a1", province: "دمشق", area: "المزة", notes: i % 3 ? null : "الاتصال قبل الوصول بنصف ساعة",
  created_at: new Date(Date.now() - i * 36e5 * 7).toISOString(), status_at: new Date(Date.now() - i * 36e5 * 6).toISOString(), delivery_fee: 5000, total: 90000, items_total: 85000, profit_total: 9000, points: 12,
  adjustments: [], payment: { method: "cash", state: "due" }, returns: [], price_requests: [],
  items: [0, 1].map((k) => ({ product_id: pid(i * 2 + k), name: catalog.products[(i * 2 + k) % catalog.products.length].name, qty: 1 + k, unit_price: 42500, profit: 4500, points_per_unit: 3, capital: 30000 })) }));
const PAGE = 300;
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor((s.length - 1) / 2)] : null; };

let state = { log: null };
const gzCache = new Map();
function handle(req, res, postData) {
  const log = state.log;
  const u = new URL(req.url, HOST);
  const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*", "access-control-expose-headers": "*" };
  const t0 = Date.now();
  const name = u.pathname.replace("/rest/v1/rpc/", "").replace(/^\/(auth|functions|storage)\/v1\//, "$1:");
  const j = async (body, status = 200, raw) => {
    const buf = raw || Buffer.from(body === undefined ? "" : JSON.stringify(body));
    let gz = gzCache.get(buf); if (!gz) { gz = zlib.gzipSync(buf, { level: 6 }); if (buf.length > 10000) gzCache.set(buf, gz); }
    const delay = cfg.serverDelay?.[name];
    if (delay) await new Promise((d) => setTimeout(d, delay));
    const entry = { name, status, bytes: buf.length, gzip: gz.length, t: t0, body: (postData || "").slice(0, 120) };
    log?.rpc.push(entry);
    const headers = { ...cors, "content-type": "application/json; charset=utf-8", "cache-control": "no-store" };
    const zipped = /gzip/.test(req.headers["accept-encoding"] || "") && buf.length > 512;
    if (zipped) headers["content-encoding"] = "gzip";
    res.writeHead(status, headers);
    res.on("close", () => { entry.closedAt = Date.now(); entry.complete = res.writableFinished; });
    res.end(zipped ? gz : buf);
  };
  if (req.method === "OPTIONS") { res.writeHead(204, cors); return res.end(); }
  if (u.pathname.startsWith("/storage/v1/")) {
    const file = u.pathname.includes("/render/") ? (u.search.includes("width=480") ? "render480.webp" : "render1080.webp") : u.pathname.endsWith(".webp") ? "thumb480.webp" : "original.jpg";
    const buf = image(file);
    log?.images.push({ variant: file, bytes: buf.length, t: Date.now() });
    res.writeHead(200, { ...cors, "content-type": file.endsWith("webp") ? "image/webp" : "image/jpeg", "cache-control": "public, max-age=3600" });
    return res.end(buf);
  }
  const p = u.pathname;
  if (p.endsWith("/auth/v1/token")) return j({ access_token: jwt, refresh_token: "r", token_type: "bearer", expires_in: 3600 * 6, expires_at: exp, user });
  if (p.endsWith("/auth/v1/logout")) { res.writeHead(204, cors); return res.end(); }
  if (p.endsWith("/auth/v1/settings")) return j({ external: { google: true }, disable_signup: true });
  if (p.endsWith("/auth/v1/user")) return j({ ...user, identities: [] });
  if (p.includes("/functions/v1/")) return j({ ok: true });
  const body = (() => { try { return JSON.parse(postData || "{}"); } catch { return {}; } })();
  switch (name) {
    case "marketer_session_check": return j({ otp_required: false, phone: "09•• ••• 678" });
    case "staff_password_changed": return j({ must_change_password: false });
    case "staff_my_profile": return j({ name: "ليلى حسن", role: "marketer", team: "فريق اختبار", membership: "approved", province: "دمشق", must_change_password: false });
    case "marketer_account": return j({ id: "u1", name: "ليلى حسن", phone: "0912345678", avatar_path: null });
    case "commerce_catalog": case "supervisor_storefront_catalog": return j(null, 200, catalogRaw);
    case "marketer_availability_catalogue": return labelsRaw ? j(null, 200, labelsRaw) : j({ code: "PGRST202", message: "missing" }, 404);
    case "marketer_order_window": {
      let start = 0;
      if (body.p_before) start = orders.findIndex((o) => o.id === body.p_id) + 1;
      const rows = orders.slice(start, start + PAGE);
      return j({ rows, has_more: start + PAGE < orders.length });
    }
    case "marketer_live_orders": return j({ as_of: new Date().toISOString(), orders: [] });
    case "marketer_activity": return j({ notices: Array.from({ length: 20 }, (_, i) => ({ id: uuid(i, 7), kind: "order", title: "تحديث طلب", body: "وصل طلب الزبونة رقم " + i, order_id: orders[i % Math.max(1, N)]?.id ?? null, created_at: new Date(Date.now() - i * 36e5).toISOString(), read_at: i > 3 ? new Date().toISOString() : null })), unread: 4, followups: [] });
    case "earnings_my_statement": return j({ balance: 120000, held: 20000, settings: { enabled: true, min: 100, note: "" }, entries: [], withdrawals: [] });
    case "marketer_order_edit_requests": case "marketer_shipping_orders": case "marketer_home_card_feed": case "marketer_scheduled_cards": return j([]);
    case "marketer_order_stock_holds": return j({});
    case "marketer_profit_preferences": return j({});
    case "marketer_home_preferences": return j({ cards: [], goal: null });
    case "marketer_report_installation": return j(null);
    case "app_brand_logo": return j(null);
    case "sales_login_mode": return j({ mode: "password" });
    case "seller_catalogue_version": return cfg.noVersion ? j({ code: "PGRST202", message: "missing" }, 404) : j({ version: "v1-" + (cfg.catalogueVersion || "a"), revision: 1, checked_at: new Date().toISOString() });
    default: return j({ code: "PGRST202", message: "Could not find the function " + name, details: null, hint: null }, 404);
  }
}
function fakeServer() {
  const key = path.join(cfg.out, "fake-key.pem"), cert = path.join(cfg.out, "fake-cert.pem");
  if (!fs.existsSync(key) || !fs.existsSync(cert))
    execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", key, "-out", cert, "-days", "2", "-subj", "/CN=" + HOSTNAME], { stdio: "ignore" });
  return new Promise((done) => {
    const srv = https.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(cert) }, (req, res) => {
      const chunks = []; req.on("data", (c) => chunks.push(c));
      req.on("end", () => Promise.resolve(handle(req, res, Buffer.concat(chunks).toString())).catch((e) => { try { res.writeHead(500); res.end(String(e)); } catch {} }));
    }).listen(0, "127.0.0.1", () => done(srv));
  });
}
const served = [];
function staticServer(root) {
  return new Promise((done) => {
    const types = { ".js": "text/javascript", ".html": "text/html", ".png": "image/png", ".ttf": "font/ttf", ".webp": "image/webp", ".m4a": "audio/mp4", ".json": "application/json" };
    const s = http.createServer((q, r) => {
      let f = path.join(root, decodeURIComponent(q.url.split("?")[0]));
      if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(root, "index.html");
      const ext = path.extname(f), body = fs.readFileSync(f);
      const headers = { "content-type": types[ext] || "application/octet-stream", "cache-control": /_expo\/static|assets\//.test(q.url) ? "public, max-age=31536000, immutable" : "no-cache" };
      if (/\.(js|html|json|ttf)$/.test(ext) && /gzip/.test(q.headers["accept-encoding"] || "")) { const z = zlib.gzipSync(body, { level: 6 }); served.push(z.length); headers["content-encoding"] = "gzip"; r.writeHead(200, headers); return r.end(z); }
      served.push(body.length); r.writeHead(200, headers); r.end(body);
    }).listen(0, "127.0.0.1", () => done(s));
  });
}
const sum = (a, k) => a.reduce((s, x) => s + (x[k] || 0), 0);
function window_(rpc, from, to) {
  const calls = rpc.filter((r) => r.t >= from && r.t < to);
  const by = {}; for (const r of calls) { by[r.name] = by[r.name] || { n: 0, bytes: 0, gzip: 0 }; by[r.name].n++; by[r.name].bytes += r.bytes; by[r.name].gzip += r.gzip; }
  return { seconds: Math.round((to - from) / 1000), calls: calls.length, bytes: sum(calls, "bytes"), gzip: sum(calls, "gzip"), catalogue: calls.filter((r) => r.name === "commerce_catalog").length,
    writes: calls.filter((r) => /report_installation|club_refresh/.test(r.name)).length, byName: by,
    pulses: [...new Set(calls.filter((r) => r.name === "staff_my_profile").map((r) => Math.round((r.t - from) / 1000)))] };
}
async function signIn(page) {
  await page.getByRole("textbox", { name: "رقم الموبايل", exact: true }).waitFor({ timeout: cfg.maxWait || 600000 });
  await page.getByRole("textbox", { name: "رقم الموبايل", exact: true }).fill("0912345678");
  await page.getByRole("textbox", { name: "كلمة المرور", exact: true }).fill("good");
  await page.getByRole("button", { name: "تسجيل الدخول", exact: true }).click();
  await page.getByRole("heading", { name: "أهلاً ليلى", exact: true }).waitFor({ timeout: cfg.maxWait || 600000 });
}
async function setVisibility(page, hidden) {
  await page.evaluate((hidden) => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (hidden ? "hidden" : "visible") });
    Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
    document.dispatchEvent(new Event("visibilitychange"));
  }, hidden);
}
(async () => {
  const fake = await fakeServer(), site = await staticServer(path.resolve(cfg.build));
  const origin = `http://127.0.0.1:${site.address().port}`;
  const browser = await chromium.launch({ args: [`--host-resolver-rules=MAP ${HOSTNAME} 127.0.0.1:${fake.address().port}, MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost`, "--ignore-certificate-errors"],
    env: { ...process.env, HTTPS_PROXY: "", HTTP_PROXY: "", https_proxy: "", http_proxy: "" } });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: "ar", serviceWorkers: "block" });
  const log = (state.log = { rpc: [], images: [], failed: [], blocked: [] });
  // Count every IndexedDB write the app makes (the web vault seals records into IndexedDB): key, size and time.
  await ctx.addInitScript(() => {
    const writes = (window.__idbWrites = []);
    const size = (value) => value?.data?.byteLength ?? value?.byteLength ?? (typeof value === "string" ? value.length : 0);
    const put = IDBObjectStore.prototype.put, add = IDBObjectStore.prototype.add, del = IDBObjectStore.prototype.delete;
    IDBObjectStore.prototype.put = function (value, key) { writes.push({ store: this.name, key: String(key ?? ""), bytes: size(value), t: Date.now(), op: "put" }); return put.apply(this, arguments); };
    IDBObjectStore.prototype.add = function (value, key) { writes.push({ store: this.name, key: String(key ?? ""), bytes: size(value), t: Date.now(), op: "add" }); return add.apply(this, arguments); };
    IDBObjectStore.prototype.delete = function (key) { writes.push({ store: this.name, key: String(key ?? ""), bytes: 0, t: Date.now(), op: "delete" }); return del.apply(this, arguments); };
  });
  const page = await ctx.newPage();
  const idbWrites = async (from, to) => {
    const all = await page.evaluate(() => window.__idbWrites || []).catch(() => []);
    const inWindow = all.filter((w) => w.t >= from && w.t < to && w.store !== "keys");
    const byKey = {};
    for (const w of inWindow) { const k = `${w.op}:${w.store}:${w.key.replace(/[0-9a-f-]{36}/g, "<id>")}`; byKey[k] = byKey[k] || { n: 0, bytes: 0 }; byKey[k].n++; byKey[k].bytes += w.bytes; }
    return { writes: inWindow.length, bytes: inWindow.reduce((s, w) => s + w.bytes, 0), byKey };
  };
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Network.enable");
  if (cfg.cpu) await cdp.send("Emulation.setCPUThrottlingRate", { rate: cfg.cpu });
  page.on("requestfailed", (r) => { const u = r.url(); if (u.startsWith(HOST)) log.failed.push({ name: u.replace(HOST, "").replace("/rest/v1/rpc/", "").replace(/\?.*$/, ""), t: Date.now(), err: (r.failure() || {}).errorText }); else if (!/^(data|blob):|^https?:\/\/127\.0\.0\.1/.test(u)) log.blocked.push(u.slice(0, 100)); });
  const errors = []; page.on("pageerror", (e) => errors.push(e.message.slice(0, 160)));
  const out = { label: cfg.label, mode: cfg.mode, orders: N, catalogBytes: catalogRaw.length, catalogGzip: zlib.gzipSync(catalogRaw, { level: 6 }).length };
  const tNav = Date.now();
  await page.goto(origin + "/", { waitUntil: "commit" });
  if (cfg.mode === "slow") {
    // Sign in on a fast link (the bundle is cached in real use), then slow the link and open «المنتجات».
    await signIn(page);
    out.homeAfterNavMs = Date.now() - tNav;
    // Let the sign-in load finish on the fast link, then reload the page on the slow link (warm bundle, cold catalogue).
    await page.waitForTimeout(8000);
    await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: cfg.network.rtt, downloadThroughput: cfg.network.kbps * 125, uploadThroughput: cfg.network.kbps * 125 });
    const tR = Date.now(); const rpcR = log.rpc.length;
    await page.reload({ waitUntil: "commit" });
    await page.getByRole("tab", { name: "المنتجات", exact: true }).waitFor({ timeout: 600000 });
    out.shellAfterReloadMs = Date.now() - tR;
    await page.getByRole("tab", { name: "المنتجات", exact: true }).click();
    const card = await page.waitForFunction(() => [...document.querySelectorAll('[data-testid^="shop-card-"]')].some((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.top < innerHeight; }), null, { timeout: (cfg.seconds || 300) * 1000, polling: 250 }).then(() => Date.now(), () => null);
    out.firstCardFromReloadMs = card ? card - tR : null;
    out.catalogueAttempts = log.rpc.slice(rpcR).filter((r) => r.name === "commerce_catalog").map((r) => ({ at: r.t - tR, closedAfter: r.closedAt ? r.closedAt - r.t : null, complete: r.complete }));
    out.failedAfterReload = log.failed.filter((f) => f.t >= tR).map((f) => `${f.name}@${f.t - tR} ${f.err}`);
    out.text = await page.evaluate(() => document.body.innerText.slice(0, 300)).catch(() => null);
    await page.screenshot({ path: path.join(cfg.out, cfg.label + ".png") }).catch(() => {});
    out.windowAfterReload = window_(log.rpc, tR, Date.now());
  } else {
    await signIn(page);
    out.homeAfterNavMs = Date.now() - tNav;
    const tLogin = Date.now();
    await page.waitForTimeout(10000);
    out.signInBurst = window_(log.rpc, tNav, Date.now());
    if (cfg.open === "plus") { await page.getByRole("button", { name: "NatureCare Plus — المكافآت والنمو", exact: true }).first().click(); await page.waitForTimeout(5000); out.opened = "plus"; }
    if (cfg.idleTab === "orders") { await page.getByRole("tab", { name: "طلباتي", exact: true }).click().catch(async () => { await page.getByRole("tab", { name: /طلبات/ }).first().click(); }); await page.waitForTimeout(3000); }
    if (cfg.mode === "idle") {
      const tI = Date.now();
      await page.waitForTimeout((cfg.seconds || 100) * 1000);
      out.idle = window_(log.rpc, tI, Date.now());
      out.idle.catalogueAt = log.rpc.filter((r) => r.t >= tI && r.name === "commerce_catalog").map((r) => Math.round((r.t - tI) / 1000));
      out.idle.vault = await idbWrites(tI, Date.now());
      if (offerEndsAt) out.offerBoundary = { endsAfterIdleStart: Math.round((offerEndsAt - tI) / 1000),
        catalogueAfterBoundary: log.rpc.filter((r) => r.t >= offerEndsAt && r.name === "commerce_catalog").map((r) => +((r.t - offerEndsAt) / 1000).toFixed(1)) };
    }
    if (cfg.mode === "visibility") {
      // Short trips away (5 s) and a long one (90 s), as AppState sees them on the web (document.visibilityState).
      out.trips = [];
      for (const away of cfg.away || [5, 5, 90]) {
        await page.waitForTimeout(2000);
        const tA = Date.now(); await setVisibility(page, true);
        await page.waitForTimeout(away * 1000);
        const hiddenWindow = window_(log.rpc, tA, Date.now());
        const tB = Date.now(); await setVisibility(page, false);
        await page.waitForTimeout(6000);
        out.trips.push({ away, whileHidden: hiddenWindow.calls, afterReturn: window_(log.rpc, tB, Date.now()), vaultAfterReturn: await idbWrites(tB, Date.now()) });
      }
    }
    if (cfg.mode === "reconnect") {
      // The connection lost for `offlineSeconds` (60 by default; the browser fires `offline`), then back (`online`):
      // the requests the app tries while offline (each one fails before reaching the fake server: `attempts`), and
      // what it reads in the `afterSeconds` (20) after the connection returns.
      await page.waitForTimeout(2000);
      const tOff = Date.now(); await ctx.setOffline(true);
      await page.waitForTimeout((cfg.offlineSeconds || 60) * 1000);
      const tOn = Date.now(); await ctx.setOffline(false);
      await page.waitForTimeout((cfg.afterSeconds || 20) * 1000);
      const attempts = log.failed.filter((f) => f.t >= tOff && f.t < tOn);
      out.reconnect = { offlineSeconds: Math.round((tOn - tOff) / 1000), attemptsWhileOffline: attempts.length,
        attemptsAt: [...new Set(attempts.map((f) => Math.round((f.t - tOff) / 1000)))],
        afterReturn: window_(log.rpc, tOn, Date.now()), vaultAfterReturn: await idbWrites(tOn, Date.now()),
        banner: await page.evaluate(() => document.body.innerText.includes("غير متصل") || document.body.innerText.includes("دون اتصال")).catch(() => null) };
    }
    if (cfg.mode === "storage") {
      await page.waitForTimeout(15000);
      out.storage = await page.evaluate(async () => {
        const dbs = await indexedDB.databases(); const res = [];
        for (const d of dbs) await new Promise((ok) => { const q = indexedDB.open(d.name); q.onsuccess = async () => { const db = q.result; for (const s of db.objectStoreNames) { const st = db.transaction(s).objectStore(s); const keys = await new Promise((r) => { const k = st.getAllKeys(); k.onsuccess = () => r(k.result); }); const vals = await new Promise((r) => { const k = st.getAll(); k.onsuccess = () => r(k.result); }); res.push({ db: d.name, store: s, keys: keys.map((k, i) => String(k) + "=" + (vals[i]?.data?.byteLength ?? 0)) }); } db.close(); ok(); }; q.onerror = ok; });
        return res;
      });
      // Offline reload: what opens without the server.
      await ctx.setOffline(true);
      await page.reload({ waitUntil: "commit" }).catch(() => {});
      await page.waitForTimeout(5000);
      out.offlineReload = { url: page.url().slice(0, 40), cards: await page.evaluate(() => document.querySelectorAll('[data-testid^="shop-card-"]').length).catch(() => null) };
      await ctx.setOffline(false);
    }
    out.sinceLogin = window_(log.rpc, tLogin, Date.now());
    out.sinceLogin.vault = await idbWrites(tLogin, Date.now());
  }
  out.failed = log.failed.slice(0, 40).map((f) => `${f.name}@${f.t - tNav} ${f.err}`);
  out.blocked = log.blocked; out.errors = errors.slice(0, 5);
  out.heapMB = await page.evaluate(() => performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null).catch(() => null);
  fs.writeFileSync(path.join(cfg.out, cfg.label + ".json"), JSON.stringify(out, null, 1));
  console.log(JSON.stringify({ label: cfg.label, idle: out.idle && { calls: out.idle.calls, catalogue: out.idle.catalogue, gzip: out.idle.gzip, bytes: out.idle.bytes, pulses: out.idle.pulses, vault: out.idle.vault?.writes }, slow: out.firstCardFromReloadMs, attempts: out.catalogueAttempts, blocked: out.blocked.length, errors: out.errors.length }));
  await browser.close(); site.close(); fake.close();
})().catch((e) => { console.error(e); process.exit(1); });
