// The marketer web with 5,200 products, in headless Chromium sized like an Android phone, against the disposable
// acceptance server only (the web-catalogue job of .github/workflows/marketer-acceptance.yml).
//
//   API_URL=http://127.0.0.1:54321 DB_URL=postgresql://…@127.0.0.1:25432/postgres \
//     node tests/acceptance/web_catalogue_5200.mjs http://127.0.0.1:4790 acceptance-report/device-fixture.json acceptance-report/catalogue-5200-web
//
// The workflow seeds the products (catalogue_5200_seed.sql), serves their images (catalogue_media_server.py), records
// every catalogue answer (catalogue_5200_probe.sql) and serves the web export built for this server. Measured:
// - the first open (sign-in, then the complete catalogue downloaded once into IndexedDB);
// - the second open (a new browser on the same profile: the saved copy, then a delta only);
// - five more cold opens (new browser, same profile) and five warm opens (a reload in the same browser);
// - after each: the time until the catalogue is usable, the server's answers, the JS heap after a garbage collection
//   (CDP Performance.getMetrics) and the main thread's long tasks (PerformanceObserver, over 200 ms counted);
// - a live change (a product hidden, a price changed, a family's options run out) while the page is open: the page goes
//   hidden for 65 s and comes back (the app's return-from-background sync trigger) and must show the three changes from a
//   delta, with no full download.
// Writes report.json and report.md into the output directory. Correctness fails; timings and memory are reported.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import pg from "pg";
import { chromium } from "playwright";
import { classifyCalls, longTaskSummary, markdown, memoryGrowth, numbersIn, productsCount, summarize, syncEnded, verdicts } from "./catalogue_web_metrics.mjs";

const [WEB, FIXTURE, OUT] = process.argv.slice(2);
const { API_URL, DB_URL } = process.env;
if (!WEB || !FIXTURE || !OUT) throw Error("usage: web_catalogue_5200.mjs <web url> <fixture.json> <out dir>");
// The disposable server on this runner only: never a shared database or a hosted project.
const local = (url) => ["127.0.0.1", "localhost"].includes(new URL(url).hostname);
if (!API_URL || new URL(API_URL).port !== "54321" || !local(API_URL) || !DB_URL || !local(DB_URL.replace(/^postgres(ql)?:/, "http:")) || !local(WEB))
  throw Error("The web catalogue check needs the local acceptance server (API_URL on 127.0.0.1:54321, DB_URL on this runner) and a local web URL");
fs.mkdirSync(OUT, { recursive: true });
const fx = JSON.parse(fs.readFileSync(FIXTURE, "utf8"));
const HIDE = "NCX00011", PRICE = "NCX00022", FAMILY = "NCF0007", NEW_PRICE = 987000, PRICE_MARK = 900000, OUT_OF_STOCK = "نفد حالياً";
const REPEATS = 5, AWAY_MS = 65_000;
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
    locale: "ar", serviceWorkers: "block", proxy: { server: "http://127.0.0.1:9", bypass: "localhost,127.0.0.1" } });
  await context.addInitScript(observeLongTasks);
  await context.addInitScript(skipInstallInvite);
  page = context.pages()[0] ?? await context.newPage();
  page.setDefaultTimeout(30_000);
  page.on("crash", () => { health.crashes++; });
  page.on("pageerror", (e) => { if (health.page_errors.length < 20) health.page_errors.push(String(e.message).slice(0, 200)); });
  cdp = await context.newCDPSession(page);
  await cdp.send("Performance.enable");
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
const texts = () => page.evaluate(() => [...document.querySelectorAll("[aria-label]")].map((e) => e.getAttribute("aria-label"))
  .concat(document.body.innerText.split("\n")).filter(Boolean));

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
async function openList() {
  if (await page.locator('input[aria-label="بحث"]').isVisible().catch(() => false)) return;
  await usable(Date.now(), 60_000);
  await page.getByTestId("see-all").first().click();
  await page.locator('input[aria-label="بحث"]').waitFor();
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
  await page.goto(WEB, { waitUntil: "domcontentloaded" });
  const started = await signIn();
  const usableMs = await usable(started, 420_000);
  const rows = await waitSync(after, 300_000);
  const listed = await listCount(180_000);
  await shot("first-open-list");
  const server = classifyCalls(rows);
  return { usable_ms: usableMs, listed, expected_cards: expected, server, heap: await heap(), long: await longTasks(),
    sync_done_after_ms: server.last_at_ms == null ? null : server.last_at_ms - started };
}
async function coldOpen(label, syncTimeout = 45_000) {
  await close();
  const after = await watermark();
  const started = Date.now();
  await launch();
  await page.goto(WEB, { waitUntil: "domcontentloaded" });
  const usableMs = await usable(started, 180_000);
  const rows = await waitSync(after, syncTimeout);
  if (usableMs == null) await shot(label + "-not-usable");
  return { usable_ms: usableMs, server: classifyCalls(rows), heap: await heap(), long: await longTasks() };
}
async function warmOpen(label) {
  const after = await watermark();
  const started = Date.now();
  await page.reload({ waitUntil: "domcontentloaded" });
  const usableMs = await usable(started, 120_000);
  const rows = await waitSync(after, 45_000);
  if (usableMs == null) await shot(label + "-not-usable");
  return { usable_ms: usableMs, server: classifyCalls(rows), heap: await heap(), long: await longTasks() };
}

async function search(code) {
  await openList();
  await page.locator('input[aria-label="بحث"]').fill(code);
  await sleep(1500);
  const all = await texts();
  return { texts: all, count: productsCount(all) };
}
async function states() {
  const hidden = await search(HIDE), price = await search(PRICE), family = await search(FAMILY);
  const prices = numbersIn(price.texts).filter((n) => n >= 1000);
  return {
    hidden: { count: hidden.count, listed: ![null, 0].includes(hidden.count) && hidden.texts.some((t) => t.includes(HIDE)),
      empty: hidden.count === 0 || hidden.texts.some((t) => t.includes("لا توجد منتجات مطابقة")) },
    price: { count: price.count, max: prices.length ? Math.max(...prices) : null, listed: price.texts.some((t) => t.includes(PRICE)) },
    availability: { count: family.count, listed: family.texts.some((t) => t.includes(FAMILY)), out: family.texts.some((t) => t.includes(OUT_OF_STOCK)) },
  };
}
async function live() {
  const before = await states();
  await shot("live-before");
  if (!(before.hidden.listed && before.price.listed && before.availability.listed) || (before.price.max ?? 0) >= PRICE_MARK || before.availability.out)
    throw Error("The live-change targets do not start from their seeded state: " + JSON.stringify(before));
  await page.locator('input[aria-label="بحث"]').fill("");
  const after = await watermark();
  await db.query(`begin; update public.products set app_published = false where name like '${HIDE} %';
    update public.products set price = ${NEW_PRICE} where name like '${PRICE} %';
    update public.stock set qty = 0 where product_id in (select id from public.products where name like '${FAMILY} %'); commit`);
  // Her sync trigger on the web: the page hidden for more than a minute, then shown again (react-native-web's AppState
  // reads document.visibilityState on visibilitychange).
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await sleep(AWAY_MS);
  const back = Date.now();
  await page.evaluate(() => {
    delete document.visibilityState;
    delete document.hidden;
    document.dispatchEvent(new Event("visibilitychange"));
  });
  const rows = await waitSync(after, 120_000);
  let seen = null, visibleMs = null;
  const end = Date.now() + 90_000;
  while (Date.now() < end) {
    seen = await states();
    if (!seen.hidden.listed && seen.hidden.empty && (seen.price.max ?? 0) >= PRICE_MARK && seen.availability.out) { visibleMs = Date.now() - back; break; }
    await sleep(3000);
  }
  await shot("live-after");
  await page.locator('input[aria-label="بحث"]').fill("").catch(() => {});
  return { before, after: seen, away_s: AWAY_MS / 1000, visible_ms: visibleMs, server: classifyCalls(await calls(after)), answers: rows,
    hidden: { ok: Boolean(seen) && !seen.hidden.listed && seen.hidden.empty, detail: `count ${seen?.hidden.count}` },
    price: { ok: Boolean(seen) && (seen.price.max ?? 0) >= PRICE_MARK, detail: `largest amount on the card ${seen?.price.max} (was ${before.price.max})` },
    availability: { ok: Boolean(seen?.availability.out), detail: `«${OUT_OF_STOCK}» ${seen?.availability.out ? "shown" : "missing"}` } };
}

const report = { browser: `Chromium ${chromium.name()} (headless, 412×915 phone)`, seed: (await db.query(
  `select (select count(*) from public.products where name like 'NCX%' or name like 'NCF%')::int as products,
     (select count(distinct coalesce(family_id, id)) from public.products where name like 'NCX%' or name like 'NCF%')::int as cards,
     (select count(*) from public.product_media m join public.products p on p.id = m.product_id where p.name like 'NCX%' or p.name like 'NCF%')::int as media,
     (select count(*) from public.product_offers where title like '%تجريبي%' or title like '%تجريبية%')::int as offers`)).rows[0], health };
let failure = null;
try {
  const opens = { first: await firstOpen() };
  opens.second = await coldOpen("second", 90_000);
  opens.cold = [];
  for (let i = 1; i <= REPEATS; i++) opens.cold.push(await coldOpen("cold-" + i));
  opens.warm = [];
  for (let i = 1; i <= REPEATS; i++) opens.warm.push(await warmOpen("warm-" + i));
  opens.summary = Object.fromEntries(["cold", "warm"].map((kind) => [kind, { usable: summarize(opens[kind].map((r) => r.usable_ms)),
    heap: summarize(opens[kind].map((r) => r.heap?.used_after_gc)), growth: memoryGrowth(opens[kind].map((r) => r.heap?.used_after_gc)) }]));
  report.opens = opens;
  report.live = await live();
} catch (problem) {
  failure = problem;
  await shot("FAILED");
} finally {
  await close();
  await db.end();
}
report.verdicts = verdicts(report).map(([check, ok, detail]) => ({ check, ok, detail }));
fs.writeFileSync(path.join(OUT, "report.json"), JSON.stringify(report, null, 2));
fs.writeFileSync(path.join(OUT, "report.md"), markdown(report) + (failure ? `\n❌ The check stopped early: ${String(failure?.message ?? failure).slice(0, 400)}\n` : ""));
const failed = report.verdicts.filter((v) => !v.ok);
if (failure) { console.error(failure); process.exit(1); }
if (failed.length) { console.error("Failed:", failed.map((v) => `${v.check}: ${v.detail}`).join("; ")); process.exit(1); }
console.log(markdown(report));
