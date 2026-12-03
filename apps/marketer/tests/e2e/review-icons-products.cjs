// «نمط الأيقونات», phase 2 (owner's brief §9, §10): the products screen, the bottom tab bar and the preview tools, in
// both icon styles, against synthetic server answers only.
//   1. Classic first: captures of the products screen (grid and list), the tab bar and, in a preview export, the preview
//      tools. With ICONS_BASELINE_WRITE=<dir> it only saves them (run it against the phase-1 export: the classic baseline)
//      and stops; with ICONS_BASELINE=<dir> each capture must match that baseline (baselines are named by theme only).
//      At its end the review restores the same state (no favourite, an empty cart, no filter, the grid) and takes the
//      classic captures again: after the classic → animated → classic round trip not one pixel may differ.
//   2. «متحرّك وتفاعلي»: only the chosen tab moves and the active tab replays nothing; the new-order button opens at once;
//      the lens sweeps on entrance and focus and stays still while typing; the clear erases; the filters open, tune, stay
//      tuned and clear; grid ↔ list morphs and keeps the first product on screen; «الكل» reacts alone; the heart fills,
//      empties and rolls back on a refused save; placeholders enter once, on screen, never again on scrolling back; the
//      quick add answers after the bag and shows the check only after a real add; the thumbnail lands inside the bag
//      drawing; the preview fetch follows its waiting and results (a preview export with a simulated driver) and the
//      sparkles glow on entrance and press.
//   REVIEW_ICONS_PRODUCTS=1 node tests/e2e/web-journey.cjs <web export> <evidence directory>
// Optional: DESIGN_THEME=night, REDUCED_MOTION=1 (still states), ICONS_SCREENCAST=1 (frames for a motion recording).
// A preview export (EXPO_PUBLIC_MARKETER_PREVIEW=1, with TEST_SERVER_URL set to its server) adds the preview tools.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

/** More products (half without a photo, so the placeholder shows) and a marketing collection, for a list that scrolls. */
function createIconsProductsFixture(catalog) {
  const img = "https://img.test/p.png";
  const names = ["زيت الأرغان", "مقشر القهوة", "صابون الغار", "كريم اليدين بالشيا", "بلسم الشعر", "ماء الورد", "قناع الطين", "مرطب الشفاه",
    "زبدة الشيا", "سيروم الشعر", "غسول الوجه", "واقي الشمس"];
  names.forEach((name, index) => {
    const id = "pp" + (index + 1);
    if (catalog.products.some((product) => product.id === id)) return;
    catalog.products.push({ id, name, category_id: index % 2 ? "c2" : "c1", description: "وصف " + name, price: 20000 + index * 3500,
      max_profit: 4000, max_order_qty: 10, media: index % 2 ? [{ kind: "image", url: img }] : [] });
  });
  catalog.collections = [{ id: "col-winter", name: "مختارات الشتاء", kind: "curated", product_ids: ["pp1", "pp2", "pp3"] }];
  return { route: () => false };
}

async function runIconsProductsReview({ page, shot, out }) {
  const reduced = process.env.REDUCED_MOTION === "1";
  const night = process.env.DESIGN_THEME === "night";
  const writeBaseline = process.env.ICONS_BASELINE_WRITE;
  const baseline = process.env.ICONS_BASELINE;
  const theme = night ? "night" : "nature";
  const tag = [theme, reduced ? "still" : ""].filter(Boolean).join("-");
  const name = (n) => `products-${tag}-${n}`;
  const report = { scope: "React Native Web export, synthetic server answers", viewport: page.viewportSize(), theme: night ? "night" : "nature", reducedMotion: reduced, checks: [] };
  const mark = (check) => { report.checks.push(check); console.log("icons-products:", check); };
  const button = (label) => page.getByRole("button", { name: label, exact: true });
  const heading = (label) => page.getByRole("heading", { name: label, exact: true });
  const tab = (label) => page.getByRole("tab", { name: label, exact: true });
  const testId = (id) => page.getByTestId(id);
  const brandCount = () => page.locator('[data-testid^="brand-icon-"]').count();
  const sharp = require("sharp");
  const view = page.viewportSize();

  const union = async (locators, pad = 6) => {
    const boxes = (await Promise.all(locators.map((l) => l.boundingBox()))).filter(Boolean);
    const x = Math.max(0, Math.min(...boxes.map((b) => b.x)) - pad), y = Math.max(0, Math.min(...boxes.map((b) => b.y)) - pad);
    const right = Math.max(...boxes.map((b) => b.x + b.width)) + pad, bottom = Math.max(...boxes.map((b) => b.y + b.height)) + pad;
    return { x, y, width: Math.min(view.width - x, right - x), height: Math.min(view.height - y, bottom - y) };
  };
  const clip = async (n, box) => { const file = path.join(out, n + ".png"); await page.screenshot({ path: file, clip: box }); return file; };
  // Frames of a motion at real size (deviceScaleFactor 2), side by side, each labelled with its time since the first.
  const strip = async (n, box, count = 8, every = 60) => {
    const frames = [], times = [];
    const start = Date.now();
    for (let i = 0; i < count; i++) {
      times.push(Date.now() - start);
      frames.push(await page.screenshot({ clip: box }));
      if (i < count - 1) await page.waitForTimeout(every);
    }
    const meta = await sharp(frames[0]).metadata();
    const gap = 8, label = 34;
    const ink = night ? "#e8f0ea" : "#14301f";
    const text = (t) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${meta.width}" height="${label}"><text x="50%" y="24" font-family="sans-serif" font-size="20" text-anchor="middle" fill="${ink}">+${t} ms</text></svg>`);
    await sharp({ create: { width: frames.length * (meta.width + gap) - gap, height: meta.height + label, channels: 4, background: night ? "#0f1611" : "#ffffff" } })
      .composite([...frames.map((input, i) => ({ input, left: i * (meta.width + gap), top: 0 })),
        ...times.map((t, i) => ({ input: text(t), left: i * (meta.width + gap), top: meta.height }))]).png().toFile(path.join(out, n + ".png"));
    console.log("capture:", n);
    return frames;
  };
  const difference = async (a, b) => {
    const [x, y] = await Promise.all([sharp(a).raw().toBuffer({ resolveWithObject: true }), sharp(b).raw().toBuffer({ resolveWithObject: true })]);
    if (x.info.width !== y.info.width || x.info.height !== y.info.height) return 1;
    let changed = 0;
    for (let i = 0; i < x.data.length; i += x.info.channels) {
      if (Math.abs(x.data[i] - y.data[i]) + Math.abs(x.data[i + 1] - y.data[i + 1]) + Math.abs(x.data[i + 2] - y.data[i + 2]) > 24) changed += 1;
    }
    return changed / (x.info.width * x.info.height);
  };
  // The classic proof: pixels where any colour channel differs at all (no tolerance).
  const differing = async (a, b) => {
    const [x, y] = await Promise.all([sharp(a).raw().toBuffer({ resolveWithObject: true }), sharp(b).raw().toBuffer({ resolveWithObject: true })]);
    if (x.info.width !== y.info.width || x.info.height !== y.info.height) return Infinity;
    let changed = 0;
    for (let i = 0; i < x.data.length; i += x.info.channels) {
      if (x.data[i] !== y.data[i] || x.data[i + 1] !== y.data[i + 1] || x.data[i + 2] !== y.data[i + 2]) changed += 1;
    }
    return changed;
  };
  const moved = async (box, wait = 90) => { const a = await page.screenshot({ clip: box }); await page.waitForTimeout(wait); const b = await page.screenshot({ clip: box }); return difference(a, b); };
  // The phone's encrypted storage on the web uses WebCrypto: a review switch makes the next writes refused.
  const patchStorage = () => page.evaluate(() => {
    const original = crypto.subtle.encrypt.bind(crypto.subtle);
    window.__iconSave = { mode: "ok" };
    crypto.subtle.encrypt = async (...args) => {
      if (window.__iconSave.mode === "fail") throw new Error("review: storage refused");
      return original(...args);
    };
  });
  const savePlan = (mode) => page.evaluate((m) => { window.__iconSave = { mode: m }; }, mode);
  // A simulated preview driver (web reviews only, PreviewTools reads it once): each check follows window.__previewPlan.
  await page.addInitScript(() => {
    window.__previewPlan = { result: "none", delay: 900 };
    const wait = () => new Promise((done) => setTimeout(done, window.__previewPlan.delay));
    window.__naturecarePreviewDriver = {
      async check() { await wait(); if (window.__previewPlan.result === "fail") throw new Error("review: offline"); return { isAvailable: window.__previewPlan.result === "ready" }; },
      async fetch() { await wait(); return { isNew: true }; },
      async reload() {},
    };
  });
  // The page was already open: load it again so the driver is there before PreviewTools reads it.
  await page.reload();
  await page.waitForSelector('input[aria-label="رقم الموبايل"]');
  const previewPlan = (result, delay = 900) => page.evaluate(([r, d]) => { window.__previewPlan = { result: r, delay: d }; }, [result, delay]);
  let stopScreencast = async () => {};
  if (process.env.ICONS_SCREENCAST === "1") {
    const dir = path.join(out, `screencast-products-${tag}`);
    fs.mkdirSync(dir, { recursive: true });
    const cdp = await page.context().newCDPSession(page);
    const frames = [];
    cdp.on("Page.screencastFrame", (frame) => {
      const file = `f${String(frames.length).padStart(5, "0")}.jpg`;
      fs.writeFileSync(path.join(dir, file), Buffer.from(frame.data, "base64"));
      frames.push({ file, at: frame.metadata.timestamp });
      void cdp.send("Page.screencastFrameAck", { sessionId: frame.sessionId }).catch(() => {});
    });
    await cdp.send("Page.startScreencast", { format: "jpeg", quality: 82, everyNthFrame: 1, maxWidth: view.width * 2, maxHeight: view.height * 2 });
    stopScreencast = async () => { await cdp.send("Page.stopScreencast").catch(() => {}); fs.writeFileSync(path.join(dir, "frames.json"), JSON.stringify(frames)); };
  }
  const openAppearance = async () => {
    await tab("حسابي").click();
    await button("مظهر التطبيق").click();
    await heading("مظهر التطبيق").waitFor();
  };
  const applyAppearance = async () => {
    await button("مراجعة التغييرات").click();
    await heading("مراجعة التغييرات").waitFor();
    await button("اعتماد المظهر").click();
    await heading("مظهر التطبيق").waitFor({ state: "hidden" });
    await page.getByText("اعتُمدت التغييرات", { exact: true }).waitFor({ state: "hidden", timeout: 8000 }).catch(() => {});
  };
  const chooseStyle = async (style) => {
    await openAppearance();
    await heading("نمط الأيقونات").scrollIntoViewIfNeeded();
    await testId(`icon-style-${style}`).click();
    await applyAppearance();
  };

  // Sign in.
  await page.getByRole("textbox", { name: "رقم الموبايل", exact: true }).fill("٠٩١٢٣٤٥٦٧٨");
  await page.getByRole("textbox", { name: "كلمة المرور", exact: true }).fill("good");
  await button("تسجيل الدخول").click();
  await heading("أهلاً ليلى").waitFor();
  await patchStorage();
  if (night) {
    await openAppearance();
    await page.getByRole("radio", { name: "ليلي", exact: true }).click();
    await applyAppearance();
    await tab("الرئيسية").click();
  }
  const preview = (await button("جلب آخر تعديل").count()) > 0;
  report.previewTools = preview;

  // ---- 1) Classic: the captures the animated family must leave untouched ----------------------------------------
  const nav = testId("bottom-navigation");
  const toolsArea = async () => union([button("جلب آخر تعديل"), button("معرض اللقب الحي")], 4);
  const openCatalogue = async () => {
    await tab("المنتجات").click();
    await button("كل المنتجات").click();
    await page.getByRole("button", { name: "كريم مرطّب", exact: true }).waitFor();
  };
  const catalogueArea = async () => {
    const top = (await page.getByRole("textbox", { name: "بحث", exact: true }).boundingBox()).y - 10;
    const bottom = (await nav.boundingBox()).y - 4;
    return { x: 0, y: top, width: view.width, height: bottom - top };
  };
  const classicCaptures = async (label) => {
    const files = {};
    await tab("الرئيسية").click();
    await page.waitForTimeout(900);
    files.tabs = await clip(name(`${label}-tabbar`), await union([nav], 2));
    if (preview) files.tools = await clip(name(`${label}-preview-tools`), await toolsArea());
    await openCatalogue();
    await page.mouse.move(2, 2);
    await page.waitForTimeout(1300);
    files.grid = await clip(name(`${label}-products-grid`), await catalogueArea());
    await button("عرض القائمة").click();
    await page.waitForTimeout(1300);
    files.list = await clip(name(`${label}-products-list`), await catalogueArea());
    await button("عرض الشبكة").click();
    await page.waitForTimeout(900);
    return files;
  };
  assert.equal(await brandCount(), 0, "classic draws no icon of the animated family");
  const classic = await classicCaptures("01-classic");
  assert.equal(await brandCount(), 0, "still none on the products screen and the tab bar");
  if (writeBaseline) {
    fs.mkdirSync(writeBaseline, { recursive: true });
    for (const [key, file] of Object.entries(classic)) fs.copyFileSync(file, path.join(writeBaseline, `${theme}-${key}.png`));
    mark(`classic baseline written to ${writeBaseline}: ${Object.keys(classic).join(", ")}`);
    await stopScreencast();
    fs.writeFileSync(path.join(out, `products-${tag}-baseline.json`), JSON.stringify(report, null, 2));
    return;
  }
  if (baseline) {
    report.baseline = {};
    for (const [key, file] of Object.entries(classic)) {
      const reference = path.join(baseline, `${theme}-${key}.png`);
      if (!fs.existsSync(reference)) { report.baseline[key] = "no baseline"; continue; }
      const diff = await differing(reference, file);
      report.baseline[key] = diff;
      assert.equal(diff, 0, `classic ${key} identical to the phase-1 baseline (${diff} pixels differ)`);
    }
    mark(`classic identical to the phase-1 build: ${Object.entries(report.baseline).map(([k, v]) => `${k} ${typeof v === "number" ? `${v} px` : v}`).join(", ")}`);
  }

  // ---- 2) «متحرّك وتفاعلي» --------------------------------------------------------------------------------------
  await chooseStyle("animated");
  await testId("brand-icon-tab-account").first().waitFor();
  mark("the animated style is chosen: the tab bar draws the family's tabs");

  // The tab bar: only the chosen tab moves; tapping the active tab replays nothing.
  const tabNames = { home: "الرئيسية", products: "المنتجات", orders: "طلباتي", account: "حسابي" };
  const tabBox = async (key) => union([tab(tabNames[key])], 0);
  await tab("الرئيسية").click();
  await page.waitForTimeout(800);
  let previous = "home";
  for (const key of ["products", "orders", "account", "home"]) {
    const boxes = Object.fromEntries(await Promise.all(Object.keys(tabNames).map(async (k) => [k, await tabBox(k)])));
    const before = Object.fromEntries(await Promise.all(Object.keys(boxes).map(async (k) => [k, await page.screenshot({ clip: boxes[k] })])));
    await tab(tabNames[key]).click();
    const frames = await strip(name(`10-tab-${key}`), await union([nav], 2), reduced ? 2 : 7, 45);
    await page.waitForTimeout(500);
    for (const other of Object.keys(boxes)) {
      if (other === key || other === previous) continue;
      const diff = await difference(before[other], await page.screenshot({ clip: boxes[other] }));
      assert.ok(diff < 0.001, `choosing ${key}: the ${other} tab does not move (${(diff * 100).toFixed(3)}%)`);
    }
    assert.ok(frames.length >= 2);
    previous = key;
  }
  // Tapping the active tab: nothing in the bar moves, the screen keeps its place.
  await page.waitForTimeout(600);
  const navBox = await union([nav], 2);
  const still = await page.screenshot({ clip: navBox });
  await tab("الرئيسية").click();
  await page.waitForTimeout(60);
  const again = await page.screenshot({ clip: navBox });
  const replay = await difference(still, again);
  assert.ok(replay < 0.001, `tapping the active tab replays nothing (${(replay * 100).toFixed(3)}%)`);
  mark("tabs: only the chosen tab moves (the others identical before and after); tapping the active tab replays nothing");

  // The new-order button: presses, rebounds, its plus turns; the route opens at once.
  const newOrder = button("إنشاء طلب جديد");
  const actionBox = await union([newOrder], 6);
  await newOrder.hover();
  await page.mouse.down();
  await page.waitForTimeout(90);
  const pressedFrame = await page.screenshot({ clip: actionBox });
  const opened = Date.now();
  await page.mouse.up();
  // An empty cart: the new order starts at the categories (Shell.newOrder).
  await button("كل المنتجات").waitFor({ timeout: 2000 });
  report.newOrderOpensIn = Date.now() - opened;
  fs.writeFileSync(path.join(out, name("11-new-order-pressed.png")), pressedFrame);
  assert.ok(report.newOrderOpensIn < 1500, `the route opens without waiting for the motion (${report.newOrderOpensIn} ms)`);
  mark(`new order: pressed, rebound and turning plus; the catalogue opened in ${report.newOrderOpensIn} ms`);

  // ---- The products screen --------------------------------------------------------------------------------------
  // From the categories into the catalogue: the lens sweeps, the placeholders on screen enter.
  await button("كل المنتجات").click();
  const search = page.getByRole("textbox", { name: "بحث", exact: true });
  await search.waitFor();
  await strip(name("19-products-entrance"), await catalogueArea(), reduced ? 2 : 6, 70);
  // Every rendered frame, in the page: each placeholder's lid position and whether it is on screen.
  const watchLids = () => page.evaluate(() => {
    window.__lids = new Map();
    window.__lidsRun = true;
    // Until it is read (screenshots pause the page's frames, so a fixed span could end before a late entrance).
    const until = performance.now() + 8000;
    const tick = () => {
      document.querySelectorAll('[data-testid="brand-icon-box"]').forEach((el) => {
        const lid = el.querySelector('rect[x="3.7"]');
        const r = el.getBoundingClientRect();
        if (!lid || !r.width) return;
        const key = el.closest('[aria-label]')?.getAttribute("aria-label") ?? String(r.top);
        const lift = 6.4 - Number(lid.getAttribute("y"));
        const seen = window.__lids.get(key) ?? { lift: 0, offScreen: 0 };
        const onScreen = r.bottom > 0 && r.top < window.innerHeight;
        window.__lids.set(key, { lift: Math.max(seen.lift, lift), offScreen: Math.max(seen.offScreen, onScreen ? 0 : lift) });
      });
      if (window.__lidsRun && performance.now() < until) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  const readLids = async () => { await page.waitForTimeout(1500); return page.evaluate(() => { window.__lidsRun = false; return Object.fromEntries(window.__lids); }); };
  // Scrolling placeholders into view: frames of the newest one (the lowest the scroll revealed), every lid recorded;
  // then back up, where nothing may move again. `fresh`: a new visit, so a placeholder the scroll reveals must enter.
  const placeholders = async (label, fresh) => {
    await page.mouse.move(view.width / 2, view.height * 0.6);
    await watchLids();
    await page.mouse.wheel(0, 330);
    await page.waitForTimeout(30);
    const shownBox = await page.evaluate(() => {
      const boxes = [...document.querySelectorAll('[data-testid="brand-icon-box"]')].map((el) => el.getBoundingClientRect())
        .filter((r) => r.width > 0 && r.top > 0 && r.bottom < window.innerHeight - 90).sort((a, b) => b.top - a.top);
      return boxes[0] ? { x: boxes[0].x - 10, y: boxes[0].y - 10, width: boxes[0].width + 20, height: boxes[0].height + 20 } : null;
    });
    if (shownBox) await strip(name(label), shownBox, reduced ? 2 : 9, 45);
    const lids = await readLids();
    const lifted = Object.values(lids).filter((l) => l.lift > 0.5);
    if (reduced) assert.equal(lifted.length, 0, "reduced motion: no lid moves");
    else if (fresh) assert.ok(lifted.length > 0, `a placeholder the scroll revealed lifts its lid (${JSON.stringify(lids)})`);
    assert.ok(Object.values(lids).every((l) => l.offScreen === 0), `no lid moves off screen (${JSON.stringify(lids)})`);
    assert.ok(Object.values(lids).every((l) => l.lift <= 2.65), "the lid stays within its lift (inside the box)");
    await page.waitForTimeout(200);
    await watchLids();
    await page.mouse.wheel(0, -330);
    const back = await readLids();
    assert.ok(Object.values(back).every((l) => l.lift < 0.05), `scrolling back: no lid moves again (${JSON.stringify(back)})`);
    return lids;
  };
  // This visit began earlier (the products tab during the tab checks): whatever already entered stays still.
  report.placeholderLids = await placeholders("19a-placeholder-scroll", false);
  const searchRow = async () => union([search, button(/^الفلاتر والترتيب/), button("عرض القائمة")], 6);
  await testId("brand-icon-search").waitFor();
  await page.waitForTimeout(900);
  await clip(name("20-products-rest"), await catalogueArea());
  await shot(name("20b-products-screen"));
  // Leave for the home tab and come back after a moment: the same visit, nothing replays.
  await tab("الرئيسية").click();
  await page.waitForTimeout(400);
  await tab("المنتجات").click();
  const back = await moved(await catalogueArea(), 120);
  assert.ok(back < 0.002, `coming back within the visit replays no entrance (${(back * 100).toFixed(3)}%)`);
  mark("products: entrance once per real visit; coming back within it replays nothing");

  // Search: a sweep on focus, still while typing; the field never moves.
  const fieldBefore = await search.boundingBox();
  await search.click();
  await strip(name("21-search-focus-sweep"), await union([testId("brand-icon-search")], 8), reduced ? 2 : 9, 50);
  await page.waitForTimeout(400);
  const lens = await union([testId("brand-icon-search")], 4);
  await page.keyboard.type("كري", { delay: 70 });
  const typing = await moved(lens, 100);
  assert.ok(typing < 0.002, `typing never moves the lens (${(typing * 100).toFixed(3)}%)`);
  // The field's frame and its reading-start edge stay put (the × appearing at its far end is the classic behaviour).
  const fieldAfter = await search.boundingBox();
  assert.deepEqual([fieldAfter.y, fieldAfter.height, fieldAfter.x + fieldAfter.width], [fieldBefore.y, fieldBefore.height, fieldBefore.x + fieldBefore.width], "the field never moves");
  const clearButton = button("مسح البحث");
  await clearButton.hover();
  await page.mouse.down();
  const clearFrames = [];
  for (let i = 0; i < 3; i++) { clearFrames.push(await page.screenshot({ clip: await searchRow() })); await page.waitForTimeout(40); }
  await page.mouse.up();
  for (let i = 0; i < 4; i++) { clearFrames.push(await page.screenshot({ clip: await searchRow() })); await page.waitForTimeout(40); }
  const meta = await sharp(clearFrames[0]).metadata();
  await sharp({ create: { width: clearFrames.length * (meta.width + 8) - 8, height: meta.height, channels: 4, background: night ? "#0f1611" : "#ffffff" } })
    .composite(clearFrames.map((input, i) => ({ input, left: i * (meta.width + 8), top: 0 }))).png().toFile(path.join(out, name("23-clear-erase.png")));
  await clearButton.waitFor({ state: "detached" });
  assert.equal(await search.inputValue(), "", "the real clear emptied the field");
  mark("search: the lens sweeps on focus, stays still while typing, the field never moves; the clear erases, then the field is empty");

  // Filters: the sheet opening, filters applied (tuned pose, steady), cleared.
  const filters = () => page.getByRole("button", { name: /^الفلاتر والترتيب/ }).first();
  const filterBox = async () => union([filters()], 4);
  const filterArea = await filterBox();
  await filters().click();
  await strip(name("24-filters-open"), filterArea, reduced ? 2 : 6, 50);
  await heading("تصفية وترتيب المنتجات").waitFor();
  await page.getByRole("textbox", { name: "من", exact: true }).fill("25000");
  await page.getByRole("button", { name: /^عرض النتائج/ }).click();
  await heading("تصفية وترتيب المنتجات").waitFor({ state: "hidden" });
  await strip(name("25-filters-applied"), filterArea, reduced ? 2 : 9, 50);
  await page.getByRole("button", { name: "الفلاتر والترتيب، 1 مفعّلة", exact: true }).waitFor();
  await page.waitForTimeout(500);
  const tuned = await clip(name("26-filters-active-steady"), filterArea);
  const steady = await moved(filterArea, 120);
  assert.ok(steady < 0.002, "the active indicator is steady (no loop)");
  await button("مسح الفلاتر").click();
  await strip(name("27-filters-cleared"), filterArea, reduced ? 2 : 8, 50);
  await page.getByRole("button", { name: "الفلاتر والترتيب", exact: true }).waitFor();
  await page.waitForTimeout(400);
  const free = await clip(name("27b-filters-free"), filterArea);
  assert.ok(await difference(tuned, free) > 0.01, "the tuned pose (filters on) differs from the free pose");
  mark("filters: knobs answer the sheet opening, travel to a steady tuned pose when applied, glide back when cleared");

  // Grid ↔ list: the morph, and the first product on screen stays first.
  const firstOnScreen = () => page.evaluate(() => {
    const top = document.querySelector('[aria-label="بحث"]').getBoundingClientRect().bottom + 60;
    const tiles = [...document.querySelectorAll('[aria-label^="إضافة سريعة: "], [aria-label^="تعديل السلة: "]')]
      .map((el) => ({ name: el.getAttribute("aria-label").split(": ")[1], y: el.getBoundingClientRect().top }))
      .filter((t) => t.y > top && t.y < window.innerHeight - 120).sort((a, b) => a.y - b.y);
    return tiles[0]?.name;
  });
  await page.mouse.move(view.width / 2, view.height * 0.6);
  await page.mouse.wheel(0, 900);
  await page.waitForTimeout(700);
  const firstGrid = await firstOnScreen();
  const toggle = button("عرض القائمة");
  const toggleBox = await union([toggle], 4);
  await toggle.click();
  await strip(name("28-view-grid-to-list"), toggleBox, reduced ? 2 : 9, 50);
  await page.waitForTimeout(700);
  const firstList = await firstOnScreen();
  report.viewPlace = { grid: firstGrid, list: firstList };
  await shot(name("28b-list-kept-place"));
  await button("عرض الشبكة").click();
  await strip(name("29-view-list-to-grid"), toggleBox, reduced ? 2 : 9, 50);
  await page.waitForTimeout(700);
  report.viewPlace.gridAgain = await firstOnScreen();
  assert.ok(firstGrid && firstList, "products on screen in both views");
  assert.notEqual(firstGrid, "كريم مرطّب", "the list had been scrolled");
  const order = await page.evaluate(() => [...document.querySelectorAll('[aria-label^="إضافة سريعة: "], [aria-label^="تعديل السلة: "]')].map((el) => el.getAttribute("aria-label").split(": ")[1]));
  const gap = Math.abs(order.indexOf(firstList) - order.indexOf(firstGrid));
  assert.ok(gap <= 2, `the browsing place is kept across the change (first ${firstGrid} → ${firstList})`);
  mark(`grid ↔ list: the cards morph into rows and back; the place is kept (first on screen: ${firstGrid} → ${firstList} → ${report.viewPlace.gridAgain})`);

  // Placeholders: entered once on first visibility; scrolling away and back replays nothing.
  await page.mouse.wheel(0, -2000);
  await page.waitForTimeout(500);
  await page.mouse.wheel(0, 1400);
  await strip(name("30-placeholders-first-visible"), await catalogueArea(), reduced ? 2 : 6, 70);
  await page.waitForTimeout(700);
  await page.mouse.wheel(0, -1400);
  await page.waitForTimeout(500);
  await page.mouse.wheel(0, 1400);
  await page.waitForTimeout(250);
  const scrollBack = await moved(await catalogueArea(), 120);
  assert.ok(scrollBack < 0.002, `scrolling back replays no placeholder (${(scrollBack * 100).toFixed(3)}%)`);
  const placeholder = testId("brand-icon-box").first();
  await placeholder.waitFor();
  await clip(name("31-placeholder-rest"), await union([placeholder], 14));
  mark("placeholders: the lid lifts once on first visibility (staggered), never off screen, never again on scrolling back");
  await page.mouse.wheel(0, -3000);
  await page.waitForTimeout(600);

  // «الكل»: only the chosen chip reacts.
  const allChip = page.getByRole("button", { name: "الكل", exact: true }).first();
  await page.getByRole("button", { name: "العناية بالبشرة", exact: true }).first().click();
  await page.waitForTimeout(500);
  const chipRow = await union([allChip, page.getByRole("button", { name: "العناية بالبشرة", exact: true }).first()], 6);
  await allChip.click();
  await strip(name("32-all-chip"), chipRow, reduced ? 2 : 8, 50);
  await page.waitForTimeout(400);
  const chipStill = await moved(chipRow, 100);
  assert.ok(chipStill < 0.002, "the chips rest after the choice");
  const collection = page.getByRole("button", { name: "مجموعة مختارات الشتاء", exact: true });
  await collection.click();
  await strip(name("33-collection-sparkles"), await union([collection], 6), reduced ? 2 : 8, 50);
  await collection.click();
  await page.waitForTimeout(500);
  mark("«الكل»: its layers spread and gather when chosen, alone; a collection's sparkles glow once when chosen");

  // The heart: fill, empty, and a refused save that rolls back.
  const firstHeart = () => page.getByRole("button", { name: /^(إضافة إلى المفضلة|إزالة من المفضلة)$/ }).first();
  const heartBox = await union([firstHeart()], 4);
  await firstHeart().click();
  await strip(name("34-heart-fill"), heartBox, reduced ? 2 : 8, 50);
  await page.getByRole("button", { name: "إزالة من المفضلة", exact: true }).first().waitFor();
  await page.waitForTimeout(600);
  await firstHeart().click();
  await strip(name("35-heart-empty"), heartBox, reduced ? 2 : 6, 50);
  await page.waitForTimeout(600);
  await savePlan("fail");
  await firstHeart().click();
  await strip(name("36-heart-refused-rollback"), heartBox, reduced ? 3 : 12, 60);
  await page.getByText("تعذّر حفظ المفضلة", { exact: true }).first().waitFor();
  await shot(name("36b-heart-refused-toast"));
  await savePlan("ok");
  assert.equal(await firstHeart().getAttribute("aria-label"), "إضافة إلى المفضلة", "the refused favourite rolled back");
  mark("heart: draws and fills on add, empties on remove; a refused save rolls back with a refusal and the reason");

  // Quick add: the check only after a real add, after the bag, and on screen.
  const product = "زيت الأرغان";
  const quick = button(`إضافة سريعة: ${product}`);
  await quick.scrollIntoViewIfNeeded();
  const quickBox = await union([quick], 4);
  await quick.click();
  await button("أضيفي إلى السلة").click();
  await page.getByRole("button", { name: "السلة، 1 قطعة", exact: true }).waitFor();
  await page.waitForTimeout(250);
  assert.equal(await testId("brand-icon-boxAdd").count() > 0, true);
  await page.getByRole("button", { name: "إغلاق", exact: true }).first().click();
  await strip(name("37-quick-add-accepted"), quickBox, reduced ? 2 : 9, 50);
  await button(`تعديل السلة: ${product}`).waitFor();
  mark("quick add: the sheet adds for real; back on the card the lid closes and the check is drawn (the edit state)");

  // The flying thumbnail lands inside the bag drawing (the button also shows «السلة»).
  await button("كريم مرطّب").click();
  const add = button("أضيفي إلى السلة");
  await add.waitFor();
  await add.scrollIntoViewIfNeeded();
  const drawing = await testId("brand-icon-bag").boundingBox();
  const cartBox = await page.getByRole("button", { name: /^السلة/ }).first().boundingBox();
  // Every rendered frame of the flight, recorded in the page (a sampler from here misses frames when the machine is busy).
  if (!reduced) await page.evaluate(() => {
    window.__flight = [];
    let seen = false, frames = 0;
    const tick = () => {
      const el = document.querySelector('[data-testid="cart-flight"]');
      if (el) { seen = true; const r = el.getBoundingClientRect(); window.__flight.push({ x: r.x, y: r.y, width: r.width, height: r.height, opacity: Number(getComputedStyle(el).opacity) }); }
      else if (seen) return;
      if (++frames < 900) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await add.click();
  if (!reduced) {
    await page.waitForFunction(() => window.__flight.length > 0 && !document.querySelector('[data-testid="cart-flight"]'), null, { timeout: 4000 });
    const path_ = await page.evaluate(() => window.__flight);
    const centre = (r) => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 });
    const inside = (p, pad = 3) => p.x >= drawing.x - pad && p.x <= drawing.x + drawing.width + pad && p.y >= drawing.y - pad && p.y <= drawing.y + drawing.height + pad;
    const visible = path_.filter((r) => r.opacity > 0.05);
    const end = centre(path_[path_.length - 1]), last = visible.length ? centre(visible[visible.length - 1]) : null;
    report.flight = { drawing, cartButton: cartBox, frames: path_.length, end, lastVisible: last };
    assert.ok(last && path_.length >= 3, `the thumbnail flew (${path_.length} frames)`);
    // It ends in the drawing, and its last visible frames are already over it (not over the middle of the button).
    assert.ok(inside(end), `the flight ends inside the bag drawing (centre ${end.x.toFixed(0)},${end.y.toFixed(0)}; drawing ${JSON.stringify(drawing)})`);
    assert.ok(last.x >= drawing.x - 3 && last.x <= drawing.x + drawing.width + 3 && last.y <= drawing.y + drawing.height + 3,
      `the last visible thumbnail frame is over the bag drawing, dropping into it (centre ${last.x.toFixed(0)},${last.y.toFixed(0)})`);
  }
  await page.getByRole("button", { name: "السلة، 2 قطعة", exact: true }).waitFor();
  await page.waitForTimeout(500);
  await clip(name("38-bag-received"), await union([page.getByRole("button", { name: /^السلة/ }).first()], 10));
  // Empty the cart again, so the classic round trip at the end compares the same state as the first captures.
  await page.getByRole("button", { name: "السلة، 2 قطعة", exact: true }).click();
  for (const item of [product, "كريم مرطّب"]) await button(`إزالة ${item} من السلة`).click();
  await page.getByRole("button", { name: /^إزالة .* من السلة$/ }).first().waitFor({ state: "detached" });
  for (let i = 0; i < 3 && !(await search.isVisible()); i++) await button("رجوع").click();
  await search.waitFor();
  mark(reduced ? "flight: none under reduced motion; the bag count changes in place" : "flight: the thumbnail ends inside the bag drawing and its last visible frames are over it, not over the button's middle");

  // ---- The preview tools ----------------------------------------------------------------------------------------
  if (preview) {
    const fetchButton = () => page.getByRole("button", { name: /^(جلب آخر تعديل|تطبيق المعاينة)$/ }).first();
    const fetchBox = await union([fetchButton()], 4);
    await previewPlan("fail", 1000);
    await fetchButton().click();
    await strip(name("40-fetch-waiting"), fetchBox, reduced ? 2 : 8, 70);
    await page.getByText("تعذّر جلب المعاينة", { exact: false }).waitFor();
    await strip(name("41-fetch-failed"), fetchBox, reduced ? 2 : 8, 60);
    await page.waitForTimeout(1300);
    const idle = await moved(fetchBox, 150);
    assert.ok(idle < 0.002, `no loop once the fetch failed (${(idle * 100).toFixed(3)}%)`);
    await previewPlan("none", 900);
    await fetchButton().click();
    await page.waitForTimeout(500);
    const spinning = await moved(fetchBox, 120);
    if (!reduced) assert.ok(spinning > 0.002, "the arrows turn while the fetch runs");
    await page.getByText("هذه أحدث معاينة متوافقة مع نسختك", { exact: true }).waitFor();
    await strip(name("42-fetch-current-check"), fetchBox, reduced ? 2 : 9, 70);
    await page.waitForTimeout(1500);
    const rested = await moved(fetchBox, 150);
    assert.ok(rested < 0.002, "after the result the icon rests");
    await previewPlan("ready", 700);
    await fetchButton().click();
    await page.getByRole("button", { name: "تطبيق المعاينة", exact: true }).waitFor();
    await strip(name("43-fetch-ready"), await union([fetchButton()], 4), reduced ? 2 : 8, 70);
    mark("fetch: the arrows wait with the real fetch, end with a check (up to date, ready) or an objection (failed); no loop after the result");
    const sparkle = button("معرض اللقب الحي");
    const sparkleBox = await union([sparkle], 4);
    await sparkle.hover();
    await page.mouse.down();
    await strip(name("44-sparkles-press"), sparkleBox, reduced ? 2 : 8, 55);
    await page.mouse.up();
    await page.getByRole("heading", { name: "معرض اللقب الحي", exact: true }).first().waitFor();
    await page.keyboard.press("Escape").catch(() => {});
    await page.getByRole("button", { name: /^(إغلاق|رجوع)$/ }).first().click().catch(() => {});
    await page.waitForTimeout(600);
    mark("sparkles: the two glow in turn on the press; the gallery opens at once");
  }

  // A launch with the animated style saved: the current tab plays once, the sparkles glow once.
  await page.reload();
  await heading("أهلاً ليلى").waitFor();
  await strip(name("50-launch"), { x: 0, y: 0, width: view.width, height: view.height }, reduced ? 2 : 6, 80);
  await patchStorage();
  mark("launch: only the current tab plays its entrance; the preview sparkles glow once");
  // A new visit of the catalogue (after the launch): a placeholder the scroll reveals enters once, on screen, and
  // nothing moves when scrolling back.
  await openCatalogue();
  await page.waitForTimeout(900);
  report.placeholderLidsFresh = await placeholders("51-placeholder-first-visible", true);
  mark(reduced ? "placeholders (new visit): no lid moves under reduced motion" : `placeholders (new visit): the lid of a placeholder the scroll revealed lifts once on screen (${Object.entries(report.placeholderLidsFresh).filter(([, l]) => l.lift > 0.5).map(([k]) => k).join("، ")}), never off screen, never on scrolling back`);
  // Start again from the launch state (the products tab back at its categories) for the classic captures.
  await page.reload();
  await heading("أهلاً ليلى").waitFor();
  await patchStorage();

  // ---- 3) Back to classic: identical to the first captures --------------------------------------------------------
  await chooseStyle("classic");
  assert.equal(await brandCount(), 0, "back to classic everywhere");
  const again2 = await classicCaptures("90-classic-again");
  report.roundTrip = {};
  for (const [key, file] of Object.entries(again2)) report.roundTrip[key] = await differing(classic[key], file);
  for (const [key, diff] of Object.entries(report.roundTrip)) assert.equal(diff, 0, `classic ${key} identical after the round trip (${diff} pixels differ)`);
  mark(`classic after classic → animated → classic, same state: ${Object.entries(report.roundTrip).map(([k, v]) => `${k} ${v} px`).join(", ")} differ`);
  await stopScreencast();
  fs.writeFileSync(path.join(out, `products-${tag}-report.json`), JSON.stringify(report, null, 2));
}

module.exports = { createIconsProductsFixture, runIconsProductsReview };
