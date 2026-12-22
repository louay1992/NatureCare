// The marketer web with 5,200 products, in headless Chromium sized like an Android phone, against the disposable
// acceptance server only (the web-catalogue jobs of .github/workflows/marketer-acceptance.yml).
//
//   API_URL=http://127.0.0.1:54321 DB_URL=postgresql://…@127.0.0.1:25432/postgres WEB_FLOW=live WEB_PROFILE=cpu6-3g \
//     node tests/acceptance/web_catalogue_5200.mjs apps/marketer/dist acceptance-report/device-fixture.json acceptance-report/catalogue-5200-web
//
// The workflow seeds the products (catalogue_5200_seed.sql), serves their images (catalogue_media_server.py) and records
// every catalogue answer (catalogue_5200_probe.sql). This script serves the web export built for this server itself
// (web_site.mjs), at the production site's origin, the only one of the marketer web that sign-in's Edge Functions answer,
// and with its cache headers (netlify.toml: hashed bundles immutable, index.html no-cache), so a reopen reads the bundle
// from the browser's cache as a phone does. WEB_FLOW picks what runs (default all):
// - opens: the first open (sign-in, then the complete catalogue downloaded once into IndexedDB), the second open (a new
//   browser on the same profile: the saved copy, then a delta only), five more cold opens and five warm opens (reloads);
//   after each the time until the catalogue is usable, the server's answers, the JS heap after a garbage collection (CDP
//   Performance.getMetrics) and the main thread's long tasks (PerformanceObserver, over 200 ms counted);
// - live: the first open, then a product hidden, a price changed and a family's options run out while the page is open,
//   in the same transaction as a store-wide offer (a wide event: every card's price changes); the page goes hidden for
//   65 s and comes back (the app's return-from-background sync trigger) and must show the three changes and the offer on
//   an untouched card from a delta (time to fresh: the first delta answer, the hidden product leaving the open search, all
//   confirmed); then the browser is closed (a kill), the changes undone and the offer ended, and the reopen must bring
//   them back from a delta;
// - idle: the first open, then the page left visible and untouched for five minutes: no catalogue call.
// WEB_PROFILE throttles through the Chrome DevTools Protocol: normal (none), cpu4-3g or cpu6-3g (CPU 4× or 6× slower,
// and a 3G network: 300 ms latency, 1.6 Mbps down, 750 kbps up).
// Writes report.json and report.md into the output directory. Correctness fails; timings and memory are reported.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import pg from "pg";
import { chromium } from "playwright";
import { openAllProducts } from "../../apps/marketer/tests/e2e/products-entry.cjs";
import { classifyCalls, longTaskSummary, markdown, memoryGrowth, numbersIn, productsCount, summarize, syncEnded, verdicts } from "./catalogue_web_metrics.mjs";
import { serveWebSite } from "./web_site.mjs";

const [DIST, FIXTURE, OUT] = process.argv.slice(2);
const { API_URL, DB_URL } = process.env;
if (!DIST || !FIXTURE || !OUT) throw Error("usage: web_catalogue_5200.mjs <web export dir> <fixture.json> <out dir>");
if (!fs.existsSync(path.join(DIST, "index.html"))) throw Error(`No web export in ${DIST}: run npm run export:web in apps/marketer`);
// The disposable server on this runner only: never a shared database or a hosted project.
const local = (url) => ["127.0.0.1", "localhost"].includes(new URL(url).hostname);
if (!API_URL || new URL(API_URL).port !== "54321" || !local(API_URL) || !DB_URL || !local(DB_URL.replace(/^postgres(ql)?:/, "http:")))
  throw Error("The web catalogue check needs the local acceptance server (API_URL on 127.0.0.1:54321, DB_URL on this runner)");
const FLOW = process.env.WEB_FLOW || "all";
const PROFILES = {
  normal: { name: "normal", cpu: 1, network: null },
  "cpu4-3g": { name: "cpu4-3g", cpu: 4, network: { latency_ms: 300, down_kbps: 1600, up_kbps: 750 } },
  "cpu6-3g": { name: "cpu6-3g", cpu: 6, network: { latency_ms: 300, down_kbps: 1600, up_kbps: 750 } },
};
const PROFILE = PROFILES[process.env.WEB_PROFILE || "normal"];
if (!PROFILE || !["all", "opens", "live", "idle"].includes(FLOW)) throw Error("WEB_PROFILE is normal, cpu4-3g or cpu6-3g; WEB_FLOW is all, opens, live or idle");

const site = await serveWebSite(DIST);
fs.mkdirSync(OUT, { recursive: true });
const fx = JSON.parse(fs.readFileSync(FIXTURE, "utf8"));
const HIDE = "NCX00011", PRICE = "NCX00022", FAMILY = "NCF0007", NEW_PRICE = 987000, PRICE_MARK = 900000, OUT_OF_STOCK = "نفد حالياً";
// The wide event of the live change, as android_catalogue_5200.py starts it (WIDE_TITLE, WIDE_OFFER, WIDE_PROBE there).
const WIDE_TITLE = "عرض المتجر الشامل NCW", WIDE_OFFER = "md5('acceptance-5200:wide-offer')::uuid", WIDE_PROBE = "NCX00033";
const REPEATS = 5, AWAY_MS = 65_000;
// Under the app's earliest safety sync (12 minutes: EARLIEST_SAFETY_SYNC_S) with room to spare.
const IDLE_MS = 300_000;
const db = new pg.Client({ connectionString: DB_URL });
await db.connect();
const one = async (sql) => Object.values((await db.query(sql)).rows[0])[0];
const expected = Number(await one("select count(distinct coalesce(family_id, id)) from public.products where name like 'NCX%' or name like 'NCF%'"));
if (expected < 4600) throw Error(`The 5,200-product seed is missing (${expected} cards): run catalogue_5200_seed.sql first`);
if (!(await one("select to_regclass('naturecare_private.acceptance_catalogue_calls') is not null"))) throw Error("Run catalogue_5200_probe.sql first");

const watermark = async () => Number(await one("select coalesce(max(id), 0) from naturecare_private.acceptance_catalogue_calls"));
const calls = async (after) => (await db.query("select *, (extract(epoch from at) * 1000)::bigint as at_ms from naturecare_private.acceptance_catalogue_calls where id > $1 order by id", [after]))
  .rows.map((r) => ({ ...r, at_ms: Number(r.at_ms), ms: Number(r.ms ?? 0) }));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
// Waits stretch with the throttling (a 6× slower CPU and a 3G network): they bound a stuck page, they judge nothing.
const SLOW = PROFILE.cpu > 1 || PROFILE.network ? 2 : 1;
async function waitSync(after, timeout = 120_000, quiet = 4000) {
  const end = Date.now() + timeout;
  let seen = -1, changed = Date.now(), rows = [];
  while (Date.now() < end) {
    rows = await calls(after);
    if (rows.length !== seen) { seen = rows.length; changed = Date.now(); }
    if (syncEnded(rows) && Date.now() - changed >= quiet) return rows;
    await sleep(500);
  }
  return rows;
}

const profile = fs.mkdtempSync(path.join(os.tmpdir(), "nc-catalogue-5200-"));
const health = { crashes: 0, page_errors: [], longest_task_ms: 0 };
const observeLongTasks = () => {
  window.__ncLong = [];
  try {
    new PerformanceObserver((list) => { for (const e of list.getEntries()) window.__ncLong.push([Math.round(e.startTime), Math.round(e.duration)]); })
      .observe({ type: "longtask", buffered: true });
  } catch { /* no long-task timing in this browser: reported as none */ }
};
// The install invitation of a first visit stays closed (as in apps/marketer/tests/e2e/web-session.cjs).
const skipInstallInvite = () => { try { localStorage.setItem("naturecare-install-invite", JSON.stringify({ installed: true })); } catch { /* storage refused */ } };
let context, page, cdp;
async function launch() {
  // A phone-sized Chromium (Android Chrome), the service worker kept out, and a proxy that refuses every host but this
  // machine: the page reaches the local server, the web export and the image server, nothing else.
  context = await chromium.launchPersistentContext(profile, { viewport: { width: 412, height: 915 }, deviceScaleFactor: 2.625, isMobile: true, hasTouch: true,
    locale: "ar", serviceWorkers: "block", args: site.args, proxy: { server: "http://127.0.0.1:9", bypass: `localhost,127.0.0.1,${site.bypass}` } });
  await context.addInitScript(observeLongTasks);
  await context.addInitScript(skipInstallInvite);
  page = context.pages()[0] ?? await context.newPage();
  page.setDefaultTimeout(30_000);
  page.on("crash", () => { health.crashes++; });
  page.on("pageerror", (e) => { if (health.page_errors.length < 20) health.page_errors.push(String(e.message).slice(0, 200)); });
  cdp = await context.newCDPSession(page);
  await cdp.send("Performance.enable");
  // The profile's throttling, on this page for as long as it lives (reloads included); every launch applies it again.
  if (PROFILE.cpu > 1) await cdp.send("Emulation.setCPUThrottlingRate", { rate: PROFILE.cpu });
  if (PROFILE.network) {
    await cdp.send("Network.enable");
    await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: PROFILE.network.latency_ms,
      downloadThroughput: (PROFILE.network.down_kbps * 1000) / 8, uploadThroughput: (PROFILE.network.up_kbps * 1000) / 8 });
  }
}
async function close() { await context?.close().catch(() => {}); context = page = cdp = undefined; }
const shot = (name) => page.screenshot({ path: path.join(OUT, name + ".png") }).catch(() => {});

async function heap() {
  const before = Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value]));
  await cdp.send("HeapProfiler.collectGarbage").catch(() => {});
  const after = Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value]));
  return { used: before.JSHeapUsedSize, used_after_gc: after.JSHeapUsedSize, total_after_gc: after.JSHeapTotalSize, nodes: after.Nodes };
}
async function longTasks() {
  const entries = await page.evaluate(() => window.__ncLong ?? []).catch(() => []);
  const summary = longTaskSummary(entries);
  health.longest_task_ms = Math.max(health.longest_task_ms, summary.longest_ms);
  return summary;
}
// What the page shows. The screens under it stay mounted (TabPane: display:none, or visibility:hidden for the products entry),
// and their labels carry other products' prices and offers, which are not on the card under check.
const texts = () => page.evaluate(() => [...document.querySelectorAll("[aria-label]")].filter((e) => e.checkVisibility({ visibilityProperty: true }))
  .map((e) => e.getAttribute("aria-label")).concat(document.body.innerText.split("\n")).filter(Boolean));

/** Milliseconds from `started` until the products tab shows the catalogue («عرض الكل» of its first section). */
async function usable(started, timeout) {
  const end = Date.now() + timeout;
  let tapped = 0;
  while (Date.now() < end) {
    if (await page.getByTestId("see-all").first().isVisible().catch(() => false)) return Date.now() - started;
    if (Date.now() - tapped > 3000) {
      const tab = page.getByRole("tab", { name: "المنتجات", exact: true });
      if (await tab.isVisible().catch(() => false) && (await tab.getAttribute("aria-selected").catch(() => null)) !== "true") {
        await tab.click().catch(() => {});
        tapped = Date.now();
      }
    }
    await sleep(200);
  }
  return null;
}
/** The search on screen: the orders tab, once visited, stays mounted out of sight with a search of the same name. */
const listSearch = () => page.locator('input[aria-label="بحث"]').filter({ visible: true });
/** The full list, opened as the browser journeys do: «كل المنتجات» in the entry's options. «عرض الكل» opens the section
 *  shown, which here is the journey's collection of one product («اختيارات الإدارة»). */
async function openList() {
  if (await listSearch().count()) return;
  await usable(Date.now(), 60_000);
  await openAllProducts(page);
}
async function listCount(timeout = 120_000) {
  await openList();
  const end = Date.now() + timeout;
  let count = null;
  while (Date.now() < end) {
    count = productsCount(await texts());
    if (count != null && count >= 0.9 * expected) return count;
    await sleep(500);
  }
  return count;
}

async function signIn() {
  await page.getByRole("textbox", { name: "رقم الموبايل", exact: true }).fill(fx.phone);
  await page.getByRole("textbox", { name: "كلمة المرور", exact: true }).fill(fx.password);
  await page.getByRole("button", { name: "تسجيل الدخول", exact: true }).click();
  await page.getByTestId("otp-screen").or(page.getByTestId("otp-delivery")).first().waitFor({ timeout: 40_000 });
  if (await page.getByTestId("otp-delivery").isVisible().catch(() => false)) await page.getByTestId("otp-sms").click();
  // The server answers 123456 until an SMS provider is linked: its demo message offers «تعبئة الرمز».
  const fill = page.getByTestId("otp-fill");
  if (await fill.waitFor({ timeout: 10_000 }).then(() => true, () => false)) await fill.click();
  else await page.getByTestId("otp-field").locator("input").first().fill("123456");
  const skip = page.getByTestId("otp-field-skip");
  if (await skip.waitFor({ timeout: 4000 }).then(() => true, () => false)) await skip.click().catch(() => {});
  await page.getByTestId("otp-continue").click();
  return Date.now();
}

async function firstOpen() {
  const after = await watermark();
  await launch();
  await site.open(page);
  const started = await signIn();
  const usableMs = await usable(started, 420_000 * SLOW);
  const rows = await waitSync(after, 300_000 * SLOW);
  const listed = await listCount(180_000 * SLOW);
  await shot("first-open-list");
  const server = classifyCalls(rows);
  return { usable_ms: usableMs, listed, expected_cards: expected, server, heap: await heap(), long: await longTasks(),
    sync_done_after_ms: server.last_at_ms == null ? null : server.last_at_ms - started };
}
// A cold open measures the saved copy. On a slow CPU the last encrypted page can
// still be in flight when the list is visible. Check only the manifest key in
// this test's fresh profile, after timing the first open. Never read its content.
async function requireSavedCopy() {
  const started = Date.now();
  const committed = () => page.evaluate(() => new Promise((resolve, reject) => {
    const open = indexedDB.open("naturecare-marketer");
    open.onerror = () => reject(open.error);
    open.onupgradeneeded = () => open.transaction.abort();
    open.onsuccess = () => {
      const storage = open.result;
      try {
        const keys = storage.transaction("sealed", "readonly").objectStore("sealed")
          .getAllKeys(IDBKeyRange.bound("snap:workspace.", "snap:workspace.\uffff"));
        keys.onsuccess = () => resolve(keys.result.some((key) => key.endsWith(":manifest")));
        keys.onerror = () => reject(keys.error);
      } catch (error) { reject(error); } finally { storage.close(); }
    };
  }));
  while (!await committed()) {
    if (Date.now() - started > 60_000) throw Error("Catalogue snapshot was not committed");
    await sleep(250);
  }
  console.log("Saved copy committed, extra wait (ms):", Date.now() - started);
}
async function coldOpen(label, syncTimeout = 45_000 * SLOW) {
  await close();
  const after = await watermark();
  const started = Date.now();
  await launch();
  await site.open(page);
  const usableMs = await usable(started, 180_000 * SLOW);
  const rows = await waitSync(after, syncTimeout);
  console.log(label, "usable ms", usableMs, "catalogue answers", rows.length);
  if (usableMs == null) {
    await shot(label + "-not-usable");
    throw Error(label + ": catalogue never became usable");
  }
  return { usable_ms: usableMs, server: classifyCalls(rows), heap: await heap(), long: await longTasks() };
}
async function warmOpen(label) {
  const after = await watermark();
  const started = Date.now();
  await page.reload({ waitUntil: "domcontentloaded" });
  const usableMs = await usable(started, 120_000 * SLOW);
  const rows = await waitSync(after, 45_000 * SLOW);
  console.log(label, "usable ms", usableMs, "catalogue answers", rows.length);
  if (usableMs == null) {
    await shot(label + "-not-usable");
    throw Error(label + ": catalogue never became usable");
  }
  return { usable_ms: usableMs, server: classifyCalls(rows), heap: await heap(), long: await longTasks() };
}

async function search(code) {
  await openList();
  await listSearch().fill(code);
  await sleep(1500);
  const all = await texts();
  return { texts: all, count: productsCount(all) };
}
async function states() {
  const hidden = await search(HIDE), price = await search(PRICE), family = await search(FAMILY), wide = await search(WIDE_PROBE);
  const prices = numbersIn(price.texts).filter((n) => n >= 1000);
  return {
    wide: { count: wide.count, listed: wide.texts.some((t) => t.includes(WIDE_PROBE)), offer: wide.texts.some((t) => t.includes(WIDE_TITLE)) },
    hidden: { count: hidden.count, listed: ![null, 0].includes(hidden.count) && hidden.texts.some((t) => t.includes(HIDE)),
      empty: hidden.count === 0 || hidden.texts.some((t) => t.includes("لا توجد منتجات مطابقة")) },
    price: { count: price.count, max: prices.length ? Math.max(...prices) : null, listed: price.texts.some((t) => t.includes(PRICE)) },
    availability: { count: family.count, listed: family.texts.some((t) => t.includes(FAMILY)), out: family.texts.some((t) => t.includes(OUT_OF_STOCK)) },
  };
}
const firstAnswerAfter = (rows, since) => {
  const at = rows.map((r) => r.at_ms).filter((t) => Number.isFinite(t) && t >= since);
  return at.length ? Math.min(...at) - since : null;
};
/** Milliseconds from `since` until the open search for `code` lists nothing, or null. */
async function waitGone(code, since, timeout) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const all = await texts().catch(() => []);
    if (!all.some((t) => t.includes(code)) && (productsCount(all) === 0 || all.some((t) => t.includes("لا توجد منتجات مطابقة")))) return Date.now() - since;
    await sleep(250);
  }
  return null;
}
const setHidden = (hidden) => page.evaluate((hide) => {
  if (hide) {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
  } else {
    delete document.visibilityState;
    delete document.hidden;
  }
  document.dispatchEvent(new Event("visibilitychange"));
}, hidden);

async function live() {
  const before = await states();
  await shot("live-before");
  if (!(before.hidden.listed && before.price.listed && before.availability.listed && before.wide.listed) || (before.price.max ?? 0) >= PRICE_MARK
    || before.availability.out || before.wide.offer)
    throw Error("The live-change targets do not start from their seeded state: " + JSON.stringify(before));
  // The search stays on the product to hide, so its leaving is seen within a quarter of a second of the delta.
  await search(HIDE);
  const seededPrice = Number(await one(`select price from public.products where name like '${PRICE} %'`));
  const after = await watermark();
  await db.query(`begin; update public.products set app_published = false where name like '${HIDE} %';
    update public.products set price = ${NEW_PRICE} where name like '${PRICE} %';
    update public.stock set qty = 0 where product_id in (select id from public.products where name like '${FAMILY} %');
    insert into public.product_offers(id, title, kind, scope, discount_type, discount_value, starts_at, active, position, channels)
      values (${WIDE_OFFER}, '${WIDE_TITLE}', 'discount', 'all', 'percent', 4, now(), true, 5, '{customer,personal}'); commit`);
  // Her sync trigger on the web: the page hidden for more than a minute, then shown again (react-native-web's AppState
  // reads document.visibilityState on visibilitychange).
  await setHidden(true);
  await sleep(AWAY_MS);
  const back = Date.now();
  await setHidden(false);
  const hiddenGoneMs = await waitGone(HIDE, back, 60_000 * SLOW);
  const rows = await waitSync(after, 120_000 * SLOW);
  let seen = null, visibleMs = null;
  const end = Date.now() + 90_000 * SLOW;
  while (Date.now() < end) {
    seen = await states();
    if (!seen.hidden.listed && seen.hidden.empty && (seen.price.max ?? 0) >= PRICE_MARK && seen.availability.out && seen.wide.listed && seen.wide.offer) {
      visibleMs = Date.now() - back;
      break;
    }
    await sleep(3000);
  }
  await shot("live-after");
  await listSearch().fill("").catch(() => {});
  const server = classifyCalls(await calls(after));
  const killed = await killedReopen(seededPrice);
  return { before, after: seen, away_s: AWAY_MS / 1000, visible_ms: visibleMs, hidden_gone_ms: hiddenGoneMs, back_to_delta_ms: firstAnswerAfter(rows, back),
    server, answers: rows, killed,
    hidden: { ok: Boolean(seen) && !seen.hidden.listed && seen.hidden.empty, detail: `count ${seen?.hidden.count}` },
    price: { ok: Boolean(seen) && (seen.price.max ?? 0) >= PRICE_MARK, detail: `largest amount on the card ${seen?.price.max} (was ${before.price.max})` },
    availability: { ok: Boolean(seen?.availability.out), detail: `«${OUT_OF_STOCK}» ${seen?.availability.out ? "shown" : "missing"}` },
    wide: { ok: Boolean(seen?.wide.listed && seen.wide.offer), detail: `«${WIDE_TITLE}» ${seen?.wide.offer ? "shown" : "missing"} on ${WIDE_PROBE}` } };
}

/** The browser closed (the web's kill), the live change undone and the store-wide offer ended on the server, then the page opened again: a cold start
 *  from IndexedDB that must bring the undone changes back from a delta. */
async function killedReopen(seededPrice) {
  await close();
  const after = await watermark();
  await db.query(`begin; update public.products set app_published = true where name like '${HIDE} %';
    update public.products set price = ${seededPrice} where name like '${PRICE} %';
    update public.stock set qty = 25 where product_id in (select id from public.products where name like '${FAMILY} %');
    update public.product_offers set active = false where id = ${WIDE_OFFER}; commit`);
  const started = Date.now();
  await launch();
  await site.open(page);
  const usableMs = await usable(started, 180_000 * SLOW);
  const rows = await waitSync(after, 90_000 * SLOW);
  let seen = null, visibleMs = null;
  const end = Date.now() + 90_000 * SLOW;
  while (Date.now() < end) {
    seen = await states();
    if (seen.hidden.listed && seen.price.listed && (seen.price.max ?? 0) < PRICE_MARK && seen.availability.listed && !seen.availability.out
      && seen.wide.listed && !seen.wide.offer) {
      visibleMs = Date.now() - started;
      break;
    }
    await sleep(3000);
  }
  await shot("killed-reopen");
  return { method: "browser closed", usable_ms: usableMs, server: classifyCalls(await calls(after)), answers: rows,
    reopen_to_delta_ms: firstAnswerAfter(rows, started), visible_ms: visibleMs, after: seen, heap: await heap(), long: await longTasks(),
    hidden: { ok: Boolean(seen?.hidden.listed), detail: `count ${seen?.hidden.count}` },
    price: { ok: Boolean(seen?.price.listed) && (seen.price.max ?? 0) < PRICE_MARK, detail: `largest amount on the card ${seen?.price.max} (seeded ${seededPrice})` },
    availability: { ok: Boolean(seen?.availability.listed) && !seen.availability.out, detail: `«${OUT_OF_STOCK}» ${seen && !seen.availability.out ? "gone" : "still shown"}` },
    wide: { ok: Boolean(seen?.wide.listed) && !seen.wide.offer, detail: `«${WIDE_TITLE}» ${seen && !seen.wide.offer ? "gone" : "still shown"} on ${WIDE_PROBE}` } };
}

/** The page left visible and untouched for IDLE_MS after the first open: the server must see no catalogue call. */
async function idle() {
  await sleep(5000);
  const start = await heap();
  const after = await watermark();
  const started = Date.now();
  let foreground = true, checks = 0;
  while (Date.now() - started < IDLE_MS) {
    await sleep(Math.min(30_000, Math.max(0, IDLE_MS - (Date.now() - started))));
    checks++;
    foreground = foreground && (await page.evaluate(() => document.visibilityState).catch(() => "unknown")) === "visible";
  }
  const rows = await calls(after);
  await shot("idle-end");
  return { seconds: Math.round((Date.now() - started) / 1000), checks, foreground, server: classifyCalls(rows), answers: rows,
    heap: { start, end: await heap() }, long: await longTasks() };
}

const report = { part: `web-${FLOW}-${PROFILE.name}`, profile: PROFILE, browser: `Chromium ${chromium.name()} (headless, 412×915 phone)`, seed: (await db.query(
  `select (select count(*) from public.products where name like 'NCX%' or name like 'NCF%')::int as products,
     (select count(distinct coalesce(family_id, id)) from public.products where name like 'NCX%' or name like 'NCF%')::int as cards,
     (select count(*) from public.product_media m join public.products p on p.id = m.product_id where p.name like 'NCX%' or p.name like 'NCF%')::int as media,
     (select count(*) from public.product_offers where title like '%تجريبي%' or title like '%تجريبية%')::int as offers`)).rows[0], health };
let failure = null;
try {
  const first = await firstOpen();
  if (FLOW === "all" || FLOW === "opens") {
    if (first.usable_ms == null || !(first.listed >= 0.9 * expected)) throw Error("First open: incomplete catalogue");
    await requireSavedCopy();
    const opens = { first };
    opens.second = await coldOpen("second", 90_000 * SLOW);
    opens.cold = [];
    for (let i = 1; i <= REPEATS; i++) opens.cold.push(await coldOpen("cold-" + i));
    opens.warm = [];
    for (let i = 1; i <= REPEATS; i++) opens.warm.push(await warmOpen("warm-" + i));
    opens.summary = Object.fromEntries(["cold", "warm"].map((kind) => [kind, { usable: summarize(opens[kind].map((r) => r.usable_ms)),
      heap: summarize(opens[kind].map((r) => r.heap?.used_after_gc)), growth: memoryGrowth(opens[kind].map((r) => r.heap?.used_after_gc)) }]));
    report.opens = opens;
  } else report.first = first;
  if (FLOW === "all" || FLOW === "idle") report.idle = await idle();
  if (FLOW === "all" || FLOW === "live") report.live = await live();
} catch (problem) {
  failure = problem;
  await shot("FAILED");
} finally {
  await close();
  await db.end();
  site.close();
}
report.verdicts = verdicts(report).map(([check, ok, detail]) => ({ check, ok, detail }));
fs.writeFileSync(path.join(OUT, "report.json"), JSON.stringify(report, null, 2));
fs.writeFileSync(path.join(OUT, "report.md"), markdown(report) + (failure ? `\n❌ The check stopped early: ${String(failure?.message ?? failure).slice(0, 400)}\n` : ""));
const failed = report.verdicts.filter((v) => !v.ok);
if (failure) { console.error(failure); process.exit(1); }
if (failed.length) { console.error("Failed:", failed.map((v) => `${v.check}: ${v.detail}`).join("; ")); process.exit(1); }
console.log(markdown(report));
