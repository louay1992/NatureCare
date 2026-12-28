// Loading templates in the marketer app (skeleton loading brief, 7 December 2026): the shell opens with her profile and
// each region shows its template until its own part lands, then the data takes its place.
// Run: REVIEW_SKELETON=1 node tests/e2e/web-journey.cjs <exported web dir> <evidence dir>
// Optional: VIEWPORT_WIDTH/HEIGHT, DESIGN_THEME=night, DESIGN_TEXT_SIZE=larger, REDUCED_MOTION=1, RECORD_FRAMES=1 (an MP4 of
// the page's screencast in <evidence>/motion).
//
// The server's answers are held by gates (hold/release), not timers: each template is captured while its part is
// really waiting, then the part is released and the real data is checked in the same place.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { openAllProducts, openDirectory } = require("./products-entry.cjs");
const { startFrames } = require("./review-product-details.cjs");

// A product reached by a direct link (productLink.ts accepts product ids, which are UUIDs on the server).
const LINKED = "00000000-0000-4000-8000-000000000003";
const LINKED_NAME = "مصل الورد المرطّب";

// SLOW_NETWORK=1: every server answer and photo arrives as on a slow mobile connection (a fixed round trip each), for the
// real-time demo (SKELETON_DEMO=1 with RECORD_FRAMES=1, whose frames keep their own timestamps). The app's code is on the phone, so only data and photos slow.
const slow = process.env.SLOW_NETWORK === "1";
const API_MS = Number(process.env.SLOW_API_MS || 2200), PHOTO_MS = Number(process.env.SLOW_PHOTO_MS || 3200);
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
// The copy kept on the phone lives in the browser's vault (vault.web.ts): IndexedDB «naturecare-marketer», store «sealed»,
// as its manifest and pages «snap:workspace.<id>:…» (cataloguePages.ts recordPageIo) and, from an earlier version, one
// record under the entry's own name. Forgetting it removes them all, after a save in progress (the app's own lock for the
// copy, withTabLock), and never creates the database before the app does (the upgrade is aborted).
const forgetKept = (page, name = "workspace.u1") => page.evaluate((entry) => navigator.locks.request("naturecare-snapshot:" + entry, () => new Promise((resolve, reject) => {
  const open = indexedDB.open("naturecare-marketer");
  open.onupgradeneeded = () => open.transaction.abort();
  open.onerror = () => resolve();
  open.onsuccess = () => {
    const db = open.result;
    if (!db.objectStoreNames.contains("sealed")) { db.close(); resolve(); return; }
    const tx = db.transaction("sealed", "readwrite");
    tx.objectStore("sealed").delete(entry);
    tx.objectStore("sealed").delete(IDBKeyRange.bound("snap:" + entry + ":", "snap:" + entry + ":\uffff"));
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => { db.close(); reject(tx.error); };
  };
})), name);
// The copy is on the phone once its manifest is there: it is published after its last page.
const keptNow = (page, name) => page.evaluate((entry) => new Promise((resolve) => {
  const open = indexedDB.open("naturecare-marketer");
  open.onupgradeneeded = () => open.transaction.abort();
  open.onerror = () => resolve(false);
  open.onsuccess = () => {
    const db = open.result;
    const count = db.transaction("sealed", "readonly").objectStore("sealed").count("snap:" + entry + ":manifest");
    count.onsuccess = () => { db.close(); resolve(count.result === 1); };
    count.onerror = () => { db.close(); resolve(false); };
  };
}), name);
async function keptOnPhone(page, name = "workspace.u1") {
  for (const until = Date.now() + 8000; !(await keptNow(page, name));) {
    assert.ok(Date.now() < until, "her workspace is kept on the phone once the server answered both parts");
    await page.waitForTimeout(50);
  }
}

function createSkeletonFixture() {
  const gates = {};
  const failures = {};
  const counts = { catalog: 0, orders: 0 };
  let pictures = null;
  const gate = () => { let release; const promise = new Promise((done) => { release = done; }); return { promise, release }; };
  return {
    counts,
    install(catalog) {
      // The serum's photo is never cached by the browser, so its product page waits for it (holdPictures).
      const serum = catalog.products.find((item) => item.name === "سيروم فيتامين سي");
      serum.media = [{ kind: "image", url: "https://img.test/slow/serum.png" }];
      catalog.products.push({ ...catalog.products[0], id: LINKED, name: LINKED_NAME, price: 52000,
        media: [{ kind: "image", url: "https://img.test/slow/rose.png" }] });
    },
    /** Holds a part's next answers until the returned release is called. */
    hold(part) { const g = gate(); gates[part] = g; return () => { if (gates[part] === g) delete gates[part]; g.release(); }; },
    /** The part's next `times` answers fail as a lost connection. */
    fail(part, times = 1) { failures[part] = times; },
    /** Holds the product photos (the gallery's own wait). */
    holdPictures() { pictures = gate(); return () => { const g = pictures; pictures = null; g?.release(); }; },
    async images(page) {
      const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGO4++wGAAU/ApwRpWdwAAAAAElFTkSuQmCC", "base64");
      // Slow photos arrive late; the test stand-ins are a pale sage tone rather than the shared black pixel.
      if (slow) await page.route("https://img.test/**", async (r) => {
        await sleep(PHOTO_MS);
        if (r.request().url().endsWith("/occasion-logo.png")) return r.fallback();
        await r.fulfill({ body: png, contentType: "image/png", headers: { "cache-control": "no-store" } }).catch(() => {});
      });
      await page.route("https://img.test/slow/**", async (r) => {
        if (slow) await sleep(PHOTO_MS);
        if (pictures) await pictures.promise;
        await r.fulfill({ body: png, contentType: "image/png", headers: { "cache-control": "no-store" } }).catch(() => {});
      });
    },
    async route(r, u) {
      if (slow) await sleep(API_MS);
      const part = u.pathname.endsWith("/commerce_catalog") ? "catalog"
        : u.pathname.endsWith("/marketer_order_history") || u.pathname.endsWith("/commerce_my_orders") ? "orders" : null;
      if (!part) return false;
      counts[part] += 1;
      const held = gates[part];
      if (held) await held.promise;
      if (failures[part] > 0) { failures[part] -= 1; await r.abort("internetdisconnected"); return true; }
      return false;
    },
  };
}

async function runSkeletonReview({ page, shot, out, fixture }) {
  const reduced = process.env.REDUCED_MOTION === "1";
  const night = process.env.DESIGN_THEME === "night";
  const larger = process.env.DESIGN_TEXT_SIZE === "larger";
  const viewport = page.viewportSize() ?? await page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
  const tag = [viewport.width, night ? "night" : "", larger ? "larger" : "", reduced ? "still" : ""].filter(Boolean).join("-");
  const snap = (n) => shot(`skeleton-${tag}-${n}`);
  const report = { scope: "React Native Web export, synthetic server answers held by gates", viewport, theme: night ? "night" : "nature",
    textSize: larger ? "larger" : "default", reducedMotion: reduced, checks: [] };
  const mark = (check) => { report.checks.push(check); console.log("skeleton:", check); };
  const visible = (id) => page.getByTestId(id).filter({ visible: true }).first();
  const button = (name) => page.getByRole("button", { name, exact: true }).filter({ visible: true }).first();
  const tab = (name) => page.getByRole("tab", { name, exact: true });
  const gone = (id) => page.getByTestId(id).filter({ visible: true }).waitFor({ state: "detached", timeout: 8000 }).catch(async () => {
    assert.equal(await page.getByTestId(id).filter({ visible: true }).count(), 0, `${id} is gone once its data landed`);
  });
  // The shimmer moves while it waits for real (a sweep across the block) and is still with reduced motion.
  const sweeping = () => visible("home-catalog-template").evaluate(root => [...root.querySelectorAll("div")].some((node) => /translateX\(/.test(node.style.transform || "")
    && node.parentElement && getComputedStyle(node.parentElement).overflow === "hidden" && node.firstElementChild?.style?.backgroundImage?.includes("gradient")));
  const stopFrames = await startFrames(page, out, tag, "skeleton");

  // ---- First open: the shell with her profile, each region waiting on its own part --------------------------------
  const signIn = async () => {
    await page.getByRole("textbox", { name: "رقم الموبايل", exact: true }).fill("0912345678");
    await page.getByRole("textbox", { name: "كلمة المرور", exact: true }).fill("good");
    await page.getByRole("button", { name: "تسجيل الدخول", exact: true }).click();
    await page.getByRole("heading", { name: "أهلاً ليلى", exact: true }).waitFor();
  };
  if (night || larger) {
    // Her appearance is chosen in «حسابي» and kept on the phone; the first open is then a fresh one without kept data.
    await signIn();
    await tab("حسابي").click();
    await button("مظهر التطبيق").click();
    if (night) await page.getByRole("radio", { name: "ليلي", exact: true }).click();
    if (larger) await page.getByRole("radio", { name: "أكبر", exact: true }).click();
    await button("مراجعة التغييرات").click();
    await button("اعتماد المظهر").click();
    await page.getByRole("heading", { name: "مظهر التطبيق", exact: true }).waitFor({ state: "hidden" });
    await tab("الرئيسية").click();
    await forgetKept(page);
  }
  let releaseCatalog = fixture.hold("catalog");
  let releaseOrders = fixture.hold("orders");
  if (night || larger) {
    await page.reload();
    await page.getByRole("heading", { name: "أهلاً ليلى", exact: true }).waitFor();
  } else await signIn();
  await visible("home-catalog-template").waitFor();
  assert.equal(await page.getByRole("progressbar", { name: "جارٍ تحميل الكتالوج" }).count() > 0, true, "the catalogue's place says it is loading");
  if (!reduced) {
    // Wait for the template's own first layout, not a gradient elsewhere in the shell.
    for (let i = 0; i < 20 && !(await sweeping()); i++) await page.waitForTimeout(50);
    assert.equal(await sweeping(), true, "the templates shimmer while the catalogue is really on its way");
  }
  else assert.equal(await sweeping(), false, "reduced motion: the templates stay still");
  await page.waitForTimeout(700);
  if (reduced) assert.equal(await sweeping(), false, "the template remains still after layout");
  await snap("01-home-waiting");
  mark("home: the shell opened with her profile; the catalogue sections show templates with their real titles");

  // «طلباتي» while her orders are on their way: the cards' place, the counts waiting (not 0), search usable.
  await tab("طلباتي").click();
  await visible("orders-template").waitFor();
  assert.equal(await page.getByRole("button", { name: /^الكل \(\d+\)$/ }).count(), 0, "the status counts wait instead of reading 0");
  const ordersSearch = page.locator('input[aria-label="بحث"]').filter({ visible: true }).first();
  await ordersSearch.fill("ريم");
  await page.waitForTimeout(500);
  await snap("02-orders-waiting");
  mark("orders: card templates in her density; counts wait; the search takes text while waiting");
  releaseOrders();
  await gone("orders-template");
  await page.getByRole("button", { name: /طلب 101/ }).filter({ visible: true }).first().waitFor();
  assert.equal(await ordersSearch.inputValue(), "ريم", "her search is kept when the orders land");
  await page.getByRole("button", { name: /^الكل \(\d+\)$/ }).first().waitFor();
  await snap("03-orders-ready");
  mark("orders: the cards took the templates' place with the search kept; the counts read from the confirmed data");
  await ordersSearch.fill("");

  // «المنتجات» while the catalogue is still on its way: the entry's template, its brand bar and search in place.
  await tab("المنتجات").click();
  const intro = page.getByTestId("portal-intro");
  if (await intro.count()) { await intro.getByRole("button", { name: "لاحقاً", exact: true }).click(); await intro.waitFor({ state: "detached" }); }
  await visible("products-home-skeleton").waitFor();
  await snap("04-products-waiting");
  mark("products entry: banner, circles and shop cards wait in their places; the brand bar's search stays in place");
  // The directory in the chosen layout, then another layout, still waiting.
  await openDirectory(page);
  await visible("categories-template").waitFor();
  await snap("05-categories-grid-waiting");
  await page.getByRole("radio", { name: "قائمة", exact: true }).click();
  await visible("categories-template").waitFor();
  await snap("06-categories-list-waiting");
  mark("categories: tiles wait in the chosen layout (grid, then list); search and the layout switch stay usable");
  await page.getByRole("radio", { name: "شبكة", exact: true }).click();
  // The full list: search, filters, view and sort in their places, the results waiting.
  await openAllProducts(page);
  await visible("catalog-results-template").waitFor();
  const search = page.locator('input[aria-label="بحث"]').filter({ visible: true }).first();
  assert.equal(await button("الفلاتر والترتيب").isVisible(), true, "the filters keep their place while the products load");
  await search.fill("كريم");
  await page.waitForTimeout(400);
  await snap("07-catalog-waiting");
  mark("catalogue: only the results wait; search, filters and the view stay usable");
  releaseCatalog();
  await gone("catalog-results-template");
  await button("كريم مرطّب").waitFor();
  assert.equal(await search.inputValue(), "كريم", "the search typed while waiting applies to the results that land");
  assert.equal(await page.getByRole("button", { name: "شامبو بالأعشاب الطبيعية للشعر الجاف والمتضرر", exact: true }).filter({ visible: true }).count(), 0,
    "only the latest search's results are shown");
  await snap("08-catalog-ready");
  mark("catalogue: the products landed where the templates were, already filtered by the last search");
  await search.fill("");

  // ---- The product page: two products in a row, the photo loading inside the gallery, the price arithmetic --------
  const releasePictures = fixture.holdPictures();
  await button("سيروم فيتامين سي").click();
  await visible("picture-loading").waitFor();
  await page.getByTestId("product-name").filter({ visible: true }).first().waitFor();
  await snap("09-product-photo-waiting");
  mark("product: the name, price card and actions show at once; the photo waits inside its own place");
  releasePictures();
  await gone("picture-loading");
  const profit = page.getByRole("textbox", { name: "ربحك لكل قطعة (ل.س)" }).filter({ visible: true }).first();
  await profit.fill("4000");
  await page.waitForTimeout(900);
  // The odometer draws every digit of its columns; the bar's spoken summary carries the figure itself.
  const spoken = await page.getByTestId("action-summary").filter({ visible: true }).first().getAttribute("aria-label");
  const latin = (spoken ?? "").replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
  const total = Number((/للزبون\s*([\d,٬.]+)/.exec(latin)?.[1] ?? "").replace(/[^\d]/g, ""));
  assert.equal(total, 84000, "customer price = product price 80,000 + profit 4,000");
  await snap("10-product-ready");
  mark("product: product price 80,000 + profit 4,000 = 84,000 for the customer");
  await button("رجوع").click();
  await page.getByTestId("profit-discard").click();
  await button("كريم مرطّب").click();
  await page.getByTestId("product-name").filter({ hasText: "كريم مرطّب" }).first().waitFor();
  await button("أضيفي إلى السلة").click();
  await button("عرض السلة").waitFor();
  mark("product: a second product opened right after the first shows its own name; adding it to the cart works");
  await button("رجوع").click();

  // ---- A part that fails, its message in its own place, and the retry --------------------------------------------
  await forgetKept(page);
  releaseOrders = fixture.hold("orders");
  fixture.fail("orders", 1);
  await page.reload();
  await page.getByRole("heading", { name: "أهلاً ليلى", exact: true }).waitFor();
  await tab("طلباتي").click();
  await visible("orders-template").waitFor();
  releaseOrders();
  await visible("orders-problem").waitFor();
  await snap("11-orders-problem");
  mark("orders: a lost connection is said in the cards' place with a retry; the rest of the app stays usable");
  releaseOrders = fixture.hold("orders");
  await visible("orders-problem").getByRole("button", { name: "إعادة المحاولة", exact: true }).click();
  await visible("orders-template").waitFor();
  releaseOrders();
  await page.getByRole("button", { name: /طلب 101/ }).filter({ visible: true }).first().waitFor();
  mark("orders: the retry shows the templates again, then the cards");

  // ---- Opening with the copy kept on the phone: the data at once, a light refresh line, then confirmed -----------
  // The retry above brought both parts, so the app keeps a new copy (the earlier one was forgotten).
  await keptOnPhone(page);
  releaseCatalog = fixture.hold("catalog");
  releaseOrders = fixture.hold("orders");
  await page.reload();
  await page.getByRole("heading", { name: "أهلاً ليلى", exact: true }).waitFor();
  await visible("refresh-strip").waitFor();
  assert.equal(await page.getByTestId("home-catalog-template").filter({ visible: true }).count(), 0, "kept data is shown at once, no template");
  await page.getByRole("heading", { name: "من الكتالوج", exact: true }).first().waitFor();
  await snap("12-cached-refreshing");
  mark("cached open: the kept catalogue and orders show at once with a light refresh line over the content");
  releaseCatalog(); releaseOrders();
  await gone("refresh-strip");
  mark("cached open: the line goes once the server confirmed both parts");

  // ---- A direct link to a product before the catalogue has arrived ----------------------------------------------
  await forgetKept(page);
  releaseCatalog = fixture.hold("catalog");
  await page.goto(page.url().split("?")[0] + "?product=" + LINKED);
  await page.getByTestId("product-header-title").first().waitFor();
  await visible("product-template").waitFor();
  assert.equal(await button("أضيفي إلى السلة").isDisabled().catch(() => true), true, "the add waits until the product is known");
  await snap("13-link-product-waiting");
  mark("direct link: the product page's template (deck, name, price card, quantity, description, a held add)");
  releaseCatalog();
  await gone("product-template");
  await page.getByTestId("product-name").filter({ hasText: LINKED_NAME }).first().waitFor();
  await snap("14-link-product-ready");
  mark("direct link: the product took the template's place");

  await page.waitForTimeout(600);
  await stopFrames();
  fs.writeFileSync(path.join(out, `skeleton-${tag}-report.json`), JSON.stringify({ ...report, requests: fixture.counts }, null, 2));
}


// ---- The real-time demo: a slow connection, nothing held, the feature as it is ------------------------------------
// SKELETON_DEMO=1 SLOW_NETWORK=1 RECORD_FRAMES=1: one visit at a person's pace, recorded at real speed. Each scene starts
// the way it happens on a phone: a first sign-in, a reopen with the copy kept, a first open on a new phone, a link.
async function runSkeletonDemo({ page, out }) {
  const stopFrames = await startFrames(page, out, page.viewportSize()?.width ?? "phone", "skeleton-demo");
  const started = Date.now();
  const scenes = [];
  const scene = (name) => { scenes.push({ name, at: ((Date.now() - started) / 1000).toFixed(1) }); console.log("demo:", name); };
  const visible = (id) => page.getByTestId(id).filter({ visible: true }).first();
  const button = (name) => page.getByRole("button", { name, exact: true }).filter({ visible: true }).first();
  const tab = (name) => page.getByRole("tab", { name, exact: true });
  const pause = (ms) => page.waitForTimeout(ms);
  const freshOpen = async () => { await forgetKept(page); await page.reload(); };
  const dismissIntro = async () => {
    const intro = page.getByTestId("portal-intro");
    if (await intro.count()) { await intro.getByRole("button", { name: "لاحقاً", exact: true }).click(); await intro.waitFor({ state: "detached" }); }
  };

  scene("first sign-in: the home opens with her profile, the catalogue waits in its place");
  await pause(800);
  await page.getByRole("textbox", { name: "رقم الموبايل", exact: true }).pressSequentially("0912345678", { delay: 60 });
  await page.getByRole("textbox", { name: "كلمة المرور", exact: true }).pressSequentially("good", { delay: 90 });
  await pause(400);
  await page.getByRole("button", { name: "تسجيل الدخول", exact: true }).click();
  await page.getByRole("heading", { name: "أهلاً ليلى", exact: true }).waitFor({ timeout: 30000 });
  await pause(900);
  scene("«طلباتي» while her orders are on their way");
  await tab("طلباتي").click();
  await page.getByRole("button", { name: /طلب 101/ }).filter({ visible: true }).first().waitFor({ timeout: 30000 });
  await pause(1800);
  await tab("الرئيسية").click();
  await pause(1500);

  scene("a product from the catalogue: the details at once, the photo loading in its place");
  await tab("المنتجات").click();
  await dismissIntro();
  await pause(1200);
  await openAllProducts(page);
  await pause(1200);
  await button("سيروم فيتامين سي").click();
  await page.getByTestId("product-name").filter({ visible: true }).first().waitFor();
  await visible("picture-loading").waitFor({ state: "detached", timeout: 30000 }).catch(() => {});
  await pause(900);
  const profit = page.getByRole("textbox", { name: "ربحك لكل قطعة (ل.س)" }).filter({ visible: true }).first();
  await profit.click();
  await profit.press("ControlOrMeta+a");
  await profit.pressSequentially("4000", { delay: 140 });
  assert.equal(await profit.inputValue(), "4000", "her profit is typed as she means it");
  await pause(1400);
  await button("أضيفي إلى السلة").click();
  await button("عرض السلة").waitFor({ timeout: 30000 });
  await pause(1600);
  await button("رجوع").click();
  await pause(800);

  scene("reopening the app: her kept copy at once, a light refresh line until the server confirms it");
  await page.reload();
  await page.getByRole("heading", { name: "أهلاً ليلى", exact: true }).waitFor({ timeout: 30000 });
  await visible("refresh-strip").waitFor({ state: "detached", timeout: 30000 }).catch(() => {});
  await pause(1500);

  scene("first open on a new phone: the categories wait in her layout, then the products");
  await freshOpen();
  await page.getByRole("heading", { name: "أهلاً ليلى", exact: true }).waitFor({ timeout: 30000 });
  await tab("المنتجات").click();
  await dismissIntro();
  await openDirectory(page);
  await page.getByRole("radio", { name: "قائمة", exact: true }).waitFor();
  await visible("categories-template").waitFor({ state: "detached", timeout: 30000 }).catch(() => {});
  await pause(1800);

  scene("a product link opened before the catalogue: the page's template, then the product, then its photo");
  await forgetKept(page);
  await page.goto(page.url().split("?")[0] + "?product=" + LINKED);
  await page.getByTestId("product-name").filter({ hasText: LINKED_NAME }).first().waitFor({ timeout: 30000 });
  await visible("picture-loading").waitFor({ state: "detached", timeout: 30000 }).catch(() => {});
  await pause(2200);
  await stopFrames();
  fs.writeFileSync(path.join(out, "skeleton-demo.json"), JSON.stringify({ network: { apiMs: API_MS, photoMs: PHOTO_MS }, scenes }, null, 2));
}

module.exports = { createSkeletonFixture, runSkeletonReview, runSkeletonDemo };
