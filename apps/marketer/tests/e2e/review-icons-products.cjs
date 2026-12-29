// «نمط الأيقونات», phase 2 (owner's brief §9, §10): the products screen, the bottom tab bar and the preview tools, in
// both icon styles, against synthetic server answers only.
//   1. Classic first: captures of the tab bar, the categories (grid, cards, list), the products screen (grid and list),
//      a product's page (heart off and on) and, in a preview export, the preview tools. With ICONS_BASELINE_WRITE=<dir> it only saves them (run it against the phase-1 export: the classic baseline)
//      and stops; with ICONS_BASELINE=<dir> each capture must match that baseline (baselines are named by theme only).
//      At its end the review restores the same state (no favourite, an empty cart, no filter, the grid) and takes the
//      classic captures again: after the classic → animated → classic round trip not one pixel may differ.
//   2. «متحرّك وتفاعلي»: after the switch (during a visit) no placeholder lid enters behind the tab bar or the toolbar;
//      only the chosen tab moves, its icon keeps at least 60% of its resting strokes in every frame (while the marker
//      travels and while it draws on), and the active tab replays nothing; the new-order button opens at once; the lens sweeps on entrance and focus and stays still while
//      typing; the clear empties the field, then the × erases; the filters open, tune, stay tuned and clear; grid ↔ list
//      morphs and keeps the first product on screen; «الكل» reacts alone; gold marks a state only; the heart fills at
//      once and celebrates only after the save's own write (timed on the frames' clock), empties, and rolls back on a
//      refused save; placeholders enter
//      once, on screen, soon after the scroll settles, never again on scrolling back; the quick add draws its check the
//      moment the card is back, its words changing with it; the thumbnail lands inside the bag drawing; the preview
//      fetch follows its waiting and results (a preview export with a simulated driver) and the sparkles glow on
//      entrance and press. Under reduced motion the same states show, still, and the report says so.
//   REVIEW_ICONS_PRODUCTS=1 node tests/e2e/web-journey.cjs <web export> <evidence directory>
// Optional: DESIGN_THEME=night, REDUCED_MOTION=1 (still states), ICONS_SCREENCAST=1 (frames for a motion recording).
// Strips record each frame's time (report `frames`); `<strip>-icon-4x` files are the same frames cropped to the icon.
// A preview export (EXPO_PUBLIC_MARKETER_PREVIEW=1, with TEST_SERVER_URL set to its server) adds the preview tools.
const { openAllProducts, openDirectory } = require("./products-entry.cjs");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { restingGold } = require("./resting-gold.cjs");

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
  const report = { scope: "React Native Web export, synthetic server answers", viewport: page.viewportSize(), theme: night ? "night" : "nature", reducedMotion: reduced, checks: [],
    /** Each strip's capture times, in ms after its first frame. */ frames: {} };
  /** The report's wording for each mode: under reduced motion no motion is claimed. */
  const says = (moving, still) => (reduced ? still : moving);
  const mark = (check) => { report.checks.push(check); console.log("icons-products:", check); };
  const button = (label) => page.getByRole("button", { name: label, exact: true });
  const heading = (label) => page.getByRole("heading", { name: label, exact: true });
  const tab = (label) => page.getByRole("tab", { name: label, exact: true });
  const testId = (id) => page.getByTestId(id);
  // The catalogue's lens: the orders screen (kept mounted in its hidden tab) draws the same animated search icon.
  const catalogueLens = () => testId("brand-icon-search").filter({ visible: true });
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
  // Frames side by side, each labelled with its time since the first; `zoom` enlarges them pixel for pixel.
  const writeStrip = async (n, frames, times, zoom = 1) => {
    const shown = zoom === 1 ? frames : await Promise.all(frames.map(async (frame) => {
      const size = await sharp(frame).metadata();
      return sharp(frame).resize(size.width * zoom, size.height * zoom, { kernel: "nearest" }).png().toBuffer();
    }));
    const meta = await sharp(shown[0]).metadata();
    const gap = 8, label = 34;
    const ink = night ? "#e8f0ea" : "#14301f";
    // A time (ms since the first frame) or a word naming the frame.
    const fontSize = Math.min(20, Math.max(9, Math.floor(meta.width / 4)));
    const text = (t) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${meta.width}" height="${label}"><text x="50%" y="24" font-family="sans-serif" font-size="${fontSize}" text-anchor="middle" fill="${ink}">${typeof t === "number" ? `+${t} ms` : t}</text></svg>`);
    await sharp({ create: { width: shown.length * (meta.width + gap) - gap, height: meta.height + label, channels: 4, background: night ? "#0f1611" : "#ffffff" } })
      .composite([...shown.map((input, i) => ({ input, left: i * (meta.width + gap), top: 0 })),
        ...times.map((t, i) => ({ input: text(t), left: i * (meta.width + gap), top: meta.height }))]).png().toFile(path.join(out, n + ".png"));
    console.log("capture:", n);
  };
  // A part of a frame taken of `frameBox` (both in page coordinates).
  const cropOf = async (frame, region, frameBox) => {
    const meta = await sharp(frame).metadata();
    const k = meta.width / frameBox.width;
    const left = Math.max(0, Math.round((region.x - frameBox.x) * k)), top = Math.max(0, Math.round((region.y - frameBox.y) * k));
    const width = Math.min(meta.width - left, Math.round(region.width * k)), height = Math.min(meta.height - top, Math.round(region.height * k));
    return sharp(frame).extract({ left, top, width, height }).png().toBuffer();
  };
  // Frames of a motion at real size (deviceScaleFactor 2), side by side, with their times (also kept in the report).
  // `icon`: the same frames cropped to the icon, written as a separate file (`<name>-icon-4x`) at 4× (2 × the device
  // scale, pixel for pixel).
  const strip = async (n, box, count = 8, every = 60, { zoom = 1, icon = null } = {}) => {
    const frames = [], times = [];
    const start = Date.now();
    for (let i = 0; i < count; i++) {
      times.push(Date.now() - start);
      frames.push(await page.screenshot({ clip: box }));
      if (i < count - 1) await page.waitForTimeout(every);
    }
    report.frames[n] = times;
    await writeStrip(n, frames, times, zoom);
    if (icon) await writeStrip(`${n}-icon-4x`, await Promise.all(frames.map((frame) => cropOf(frame, icon, box))), times, 2);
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
  // Strokes against their background in a part of a frame: an icon drawn in its background's own colour has almost none.
  const inkEdges = async (frame, region, frameBox) => {
    const meta = await sharp(frame).metadata();
    const k = meta.width / frameBox.width;
    const left = Math.max(0, Math.round((region.x - frameBox.x) * k)), top = Math.max(0, Math.round((region.y - frameBox.y) * k));
    const width = Math.min(meta.width - left, Math.round(region.width * k)), height = Math.min(meta.height - top, Math.round(region.height * k));
    const { data, info } = await sharp(frame).extract({ left, top, width, height }).removeAlpha().greyscale().raw().toBuffer({ resolveWithObject: true });
    const c = info.channels, at = (x, y) => data[(y * info.width + x) * c];
    let edges = 0;
    for (let y = 0; y < info.height - 1; y++) for (let x = 0; x < info.width - 1; x++) {
      if (Math.abs(at(x, y) - at(x + 1, y)) > 50 || Math.abs(at(x, y) - at(x, y + 1)) > 50) edges += 1;
    }
    return edges;
  };
  // Gold in an icon of the family at rest: the strongest visible gold of its parts (resting-gold.cjs). «الكل» chosen
  // must read as gold below, so the theme's gold the helper reads off the new-order button is the icons' own gold.
  const restingGoldOf = (selector) => restingGold(page, selector);
  const restingGoldId = (id) => restingGoldOf(`[data-testid="${id}"]`);
  // Every rendered frame, in the page: each placeholder's lid, and the share of it seen in the list (below the list's
  // top, above the tab bar's top) when its lid first lifts. Runs until `__sightRun` is cleared.
  // Parked galleries retain their geometry, including boxes belonging to the other, hidden list.
  // Only watch and scroll the list the person can see, even when both lists have the same item.
  // The card's accessible name belongs to its title, a sibling of the photo.
  // The outer test ID follows its product even when FlashList reuses a cell.
  const watchSight = () => page.evaluate(() => {
    window.__sight = new Map();
    window.__sightRun = true;
    const start = performance.now();
    const scrollerOf = (el) => { let node = el.parentElement; while (node && !(node.scrollHeight > node.clientHeight + 1 && /(auto|scroll)/.test(getComputedStyle(node).overflowY))) node = node.parentElement; return node; };
    const tick = () => {
      const bar = document.querySelector('[data-testid="bottom-navigation"]')?.getBoundingClientRect();
      document.querySelectorAll('[data-testid="brand-icon-box"]').forEach((el) => {
        const lid = el.querySelector('rect[x="3.7"]');
        const r = el.getBoundingClientRect();
        if (!lid || !r.width || getComputedStyle(el).visibility !== "visible") return;
        const list = scrollerOf(el)?.getBoundingClientRect() ?? { top: 0, bottom: innerHeight };
        const top = Math.max(0, list.top), bottom = Math.min(list.bottom, bar && bar.height ? bar.top : Infinity, innerHeight);
        const seen = Math.round(Math.max(0, Math.min(bottom, r.bottom) - Math.max(top, r.top)) / r.height * 100) / 100;
        const lift = 6.4 - Number(lid.getAttribute("y"));
        const key = el.closest('[data-testid^="catalog-card-"],[data-testid^="shop-card-"]').dataset.testid;
        const was = window.__sight.get(key) ?? { lift: 0, atLift: null, at: null, seen };
        const first = was.atLift === null && lift > 0.2;
        window.__sight.set(key, { lift: Math.max(was.lift, Math.round(lift * 100) / 100), atLift: first ? seen : was.atLift, at: first ? Math.round(performance.now() - start) : was.at, seen });
      });
      if (window.__sightRun) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  const readSight = () => page.evaluate(() => Object.fromEntries(window.__sight));
  // Scrolls the catalogue's list so the first placeholder below the visible list shows `share` of its height above the
  // tab bar (`key` names it on later calls); returns where it is.
  const placeBehindBar = (share, key = null) => page.evaluate(({ share, key }) => {
    const scrollerOf = (el) => { let node = el.parentElement; while (node && !(node.scrollHeight > node.clientHeight + 1 && /(auto|scroll)/.test(getComputedStyle(node).overflowY))) node = node.parentElement; return node; };
    const icons = [...document.querySelectorAll('[data-testid="brand-icon-box"]')].filter((el) => el.getBoundingClientRect().width > 0 && getComputedStyle(el).visibility === "visible");
    const scroller = icons.length ? scrollerOf(icons[0]) : null;
    if (!scroller) return null;
    const bar = document.querySelector('[data-testid="bottom-navigation"]').getBoundingClientRect();
    const bottom = Math.min(scroller.getBoundingClientRect().bottom, bar.top, innerHeight);
    const named = (el) => el.closest('[data-testid^="catalog-card-"],[data-testid^="shop-card-"]').dataset.testid;
    if (new Set(icons.map(named)).size !== icons.length) throw Error("Every visible card must have a distinct placeholder key");
    const target = key ? icons.find((el) => named(el) === key) : icons.filter((el) => el.getBoundingClientRect().top >= bottom).sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)[0];
    if (!target) return null;
    const r = target.getBoundingClientRect();
    scroller.scrollBy({ top: Math.round(r.top - (bottom - share * r.height)), behavior: "instant" });
    const after = target.getBoundingClientRect();
    return { key: named(target), seen: Math.round(Math.max(0, Math.min(bottom, after.bottom) - after.top) / after.height * 100) / 100, box: { x: after.x - 12, y: after.y - 12, width: after.width + 24, height: after.height + 24 }, bar: bar.top };
  }, { share, key });
  const moved = async (box, wait = 90) => { const a = await page.screenshot({ clip: box }); await page.waitForTimeout(wait); const b = await page.screenshot({ clip: box }); return difference(a, b); };
  // The phone's encrypted storage on the web uses WebCrypto: a review switch makes the next writes refused.
  const patchStorage = () => page.evaluate(() => {
    const original = crypto.subtle.encrypt.bind(crypto.subtle);
    window.__iconSave = { mode: "ok", delay: 0 };
    crypto.subtle.encrypt = async (...args) => {
      if (window.__iconSave.mode === "fail") throw new Error("review: storage refused");
      if (window.__iconSave.mode === "slow") await new Promise((done) => setTimeout(done, window.__iconSave.delay));
      return original(...args);
    };
  });
  const savePlan = (mode, delay = 0) => page.evaluate(([m, d]) => { window.__iconSave = { mode: m, delay: d }; }, [mode, delay]);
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
  await require("./choose-original.cjs")(page);
  // The floating NatureCare Plus mark rests over the catalogue and lives on its own (a first-time introduction beside
  // it, scenes between gaps). The classic proof compares pixels across the round trip, so the mark is set still through
  // her own preference first (in «تفضيلات NatureCare Plus»), which also answers the introduction for good.
  await tab("حسابي").click();
  const later = page.getByTestId("portal-intro").getByRole("button", { name: "لاحقاً", exact: true });
  if (await later.isVisible().catch(() => false)) await later.click();
  await button("NatureCare Plus").click();
  await tab("مستواي").click();
  await button("تفضيلات NatureCare Plus").click();
  await page.getByRole("radio", { name: "ثابتة", exact: true }).click();
  await button("مراجعة التغييرات").click();
  await button("اعتماد التفضيلات").click();
  await heading("تفضيلات NatureCare Plus").waitFor({ state: "hidden" });
  await button("رجوع").click();
  await page.getByTestId("plus-mark").waitFor({ state: "detached" });
  await page.getByTestId("portal-intro").waitFor({ state: "detached" });
  // Then a fresh launch, as before the round trip's captures below: Plus opening and closing over the tab bar leaves its
  // layers composited differently, which moves the edge pixels of the order button by a shade.
  await page.reload();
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
    await openAllProducts(page);
    await page.getByRole("button", { name: "كريم مرطّب", exact: true }).waitFor();
  };
  const catalogueArea = async () => {
    const top = (await page.getByRole("textbox", { name: "بحث", exact: true }).boundingBox()).y - 10;
    const bottom = (await nav.boundingBox()).y - 4;
    return { x: 0, y: top, width: view.width, height: bottom - top };
  };
  const categoriesArea = async () => {
    const top = Math.max(0, (await page.getByRole("textbox", { name: "البحث في التصنيفات", exact: true }).boundingBox()).y - 44);
    const bottom = (await nav.boundingBox()).y - 4;
    return { x: 0, y: top, width: view.width, height: bottom - top };
  };
  const productHeart = () => page.getByRole("button", { name: /^(إضافة إلى المفضلة|إزالة من المفضلة)$/ }).first();
  const classicCaptures = async (label) => {
    const files = {};
    await tab("الرئيسية").click();
    await page.waitForTimeout(900);
    files.tabs = await clip(name(`${label}-tabbar`), await union([nav], 2));
    if (preview) files.tools = await clip(name(`${label}-preview-tools`), await toolsArea());
    // The categories in each layout (then back to the grid, the saved default).
    await tab("المنتجات").click();
    await openDirectory(page);
    for (const [key, option] of [["grid", "شبكة"], ["rail", "بطاقات"], ["list", "قائمة"]]) {
      await page.getByRole("radio", { name: option, exact: true }).click();
      await page.mouse.move(2, 2);
      await page.waitForTimeout(1300);
      files[`categories-${key}`] = await clip(name(`${label}-categories-${key}`), await categoriesArea());
    }
    await page.getByRole("radio", { name: "شبكة", exact: true }).click();
    await page.waitForTimeout(700);
    await openCatalogue();
    await page.mouse.move(2, 2);
    await page.waitForTimeout(1300);
    files.grid = await clip(name(`${label}-products-grid`), await catalogueArea());
    await button("عرض القائمة").click();
    await page.waitForTimeout(1300);
    files.list = await clip(name(`${label}-products-list`), await catalogueArea());
    await button("عرض الشبكة").click();
    await page.waitForTimeout(900);
    // A product's page, its heart off and on (then off again: the same state for the round trip).
    await button("كريم مرطّب").click();
    await productHeart().waitFor();
    const productArea = async () => {
      const box = await union([page.getByRole("heading", { name: "كريم مرطّب", exact: true }).first(), productHeart()], 12);
      return { x: 0, y: box.y, width: view.width, height: box.height };
    };
    await page.mouse.move(2, 2);
    await page.waitForTimeout(1300);
    files["product-heart-off"] = await clip(name(`${label}-product-heart-off`), await productArea());
    await productHeart().click();
    await page.getByRole("button", { name: "إزالة من المفضلة", exact: true }).first().waitFor();
    await page.mouse.move(2, 2);
    await page.waitForTimeout(1300);
    files["product-heart-on"] = await clip(name(`${label}-product-heart-on`), await productArea());
    await productHeart().click();
    await page.getByRole("button", { name: "إضافة إلى المفضلة", exact: true }).first().waitFor();
    await page.waitForTimeout(500);
    await button("رجوع").click();
    await page.getByRole("textbox", { name: "بحث", exact: true }).waitFor();
    await page.waitForTimeout(500);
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
  // A switch during a visit: the catalogue stayed mounted from the classic captures. From here every lid is recorded
  // with the share of it seen in the list when it first lifts.
  await watchSight();
  // Gold marks a state only: the lens at rest has no glint, the view toggle is one ink, the filter knob is not gold
  // without filters, a quick add not in the cart wears the box's tint, the placeholder box's leaf is its own ink (the
  // «الكل» chip is checked below, when another chip is chosen; the quick add in the cart after a real add).
  await tab("المنتجات").click();
  await catalogueLens().waitFor();
  await page.waitForTimeout(1200);
  report.restingGold = { lens: await restingGoldId("brand-icon-search"), view: await restingGoldId("brand-icon-view"), filters: await restingGoldId("brand-icon-filters"),
    quickAdd: await restingGoldOf('[aria-label^="إضافة سريعة: "] [data-testid="brand-icon-boxAdd"]'), box: await restingGoldId("brand-icon-box") };
  for (const [part, weight] of Object.entries(report.restingGold)) assert.ok(weight !== null && weight <= 0.01, `no gold at rest on the ${part} (${weight})`);
  mark("gold marks a state only: none at rest on the lens, the view toggle, the filters without a filter, a quick add not in the cart or a placeholder box");

  // The list area and the tab bar's top were measured at the switch: a placeholder resting mostly behind the tab bar
  // keeps its lid closed, and enters only once at least 60% of it is seen; no lid enters behind the toolbar or the bar.
  {
    const partial = await placeBehindBar(0.3);
    assert.ok(partial, "a placeholder below the visible list to place behind the tab bar");
    assert.ok(partial.seen >= 0.1 && partial.seen <= 0.5, `the placeholder rests mostly behind the tab bar (${partial.seen} of it seen)`);
    await page.waitForTimeout(900);
    const whileBehind = (await readSight())[partial.key];
    await clip(name("18-switch-placeholder-behind-bar"), { x: 0, y: Math.max(0, partial.box.y - 40), width: view.width, height: Math.min(view.height, partial.bar + 90) - Math.max(0, partial.box.y - 40) });
    assert.ok(whileBehind && whileBehind.lift < 0.05, `behind the tab bar its lid stays closed (${JSON.stringify(whileBehind)})`);
    const shown = await placeBehindBar(1.15, partial.key);
    await strip(name("18b-switch-placeholder-enters"), shown.box, reduced ? 2 : 9, 45, { zoom: 2 });
    await page.waitForTimeout(900);
    const sight = await readSight();
    await page.evaluate(() => { window.__sightRun = false; });
    const lifted = Object.entries(sight).filter(([, l]) => l.lift > 0.5);
    report.switchLids = { behindBar: { key: partial.key, seen: partial.seen, lift: whileBehind.lift }, shown: { seen: shown.seen }, lids: sight };
    if (reduced) assert.equal(lifted.length, 0, "reduced motion: no lid moves after the switch");
    else assert.ok(sight[partial.key]?.lift > 0.5, `once seen (${shown.seen}), it enters (${JSON.stringify(sight[partial.key])})`);
    for (const [key, l] of lifted) assert.ok(l.atLift >= 0.58, `${key}: its lid first lifted with ${l.atLift} of it seen in the list (at least 0.6)`);
    await page.evaluate(() => {
      const icon = [...document.querySelectorAll('[data-testid="brand-icon-box"]')].find((el) => getComputedStyle(el).visibility === "visible" && el.getBoundingClientRect().width > 0);
      let node = icon?.parentElement; while (node && !(node.scrollHeight > node.clientHeight + 1 && /(auto|scroll)/.test(getComputedStyle(node).overflowY))) node = node.parentElement;
      node?.scrollTo({ top: 0, behavior: "instant" });
    });
    await page.waitForTimeout(700);
    mark(says(`after a switch during a visit: a placeholder ${Math.round(partial.seen * 100)}% above the tab bar keeps its lid closed, and enters once seen; every lid first lifted with at least 60% of it in the list (${lifted.map(([k, l]) => `${k} ${l.atLift}`).join("، ")})`,
      `after a switch during a visit (reduced): no lid moves, behind the tab bar or in view`));
  }

  // The tab bar: only the chosen tab moves; tapping the active tab replays nothing.
  const tabNames = { home: "الرئيسية", products: "المنتجات", orders: "طلباتي", account: "حسابي" };
  const tabBox = async (key) => union([tab(tabNames[key])], 0);
  // The Products dock is full bleed, with a different tray, palette and tab cells.
  // Even the other docks show the current page through their rounded corners.
  // Compare each inactive tab with its own resting pixels on an earlier visit
  // to the same page. Capture geometry in advance to include frame zero.
  const restingBar = async (key) => {
    const boxes = Object.fromEntries(await Promise.all(Object.keys(tabNames).map(async (k) => [k, await tabBox(k)])));
    const images = Object.fromEntries(await Promise.all(Object.keys(boxes).map(async (k) => [k, await page.screenshot({ clip: boxes[k] })])));
    // The full-bleed dock draws the icon once. Other docks also draw the
    // resting layer underneath the traveller; both layers share its bounds.
    const glyph = testId(key === "products" ? "brand-icon-tab-products" : `brand-icon-tab-${key}-rest`);
    return { boxes, images, barBox: await union([nav], 2), icon: await union([glyph], 3) };
  };
  const sequence = ["products", "orders", "account", "home"];
  const resting = { products: await restingBar("products") };
  for (const key of sequence.slice(1)) {
    await tab(tabNames[key]).click();
    await page.waitForTimeout(800);
    resting[key] = await restingBar(key);
  }
  let previous = "home";
  report.tabInk = {};
  for (const key of sequence) {
    const { boxes, images: before, barBox, icon } = resting[key];
    await tab(tabNames[key]).click();
    const frames = await strip(name(`10-tab-${key}`), barBox, reduced ? 3 : 8, 40);
    await page.waitForTimeout(500);
    for (const other of Object.keys(boxes)) {
      if (other === key || other === previous) continue;
      assert.deepEqual(await tabBox(other), boxes[other], `choosing ${key}: the ${other} tab retains its position in that dock`);
      const diff = await difference(before[other], await page.screenshot({ clip: boxes[other] }));
      assert.ok(diff < 0.001, `choosing ${key}: the ${other} tab does not move (${(diff * 100).toFixed(3)}%)`);
    }
    // The chosen icon never goes blank: while the marker travels to it (its ink follows the marker) and while it draws
    // on (its whole shape shows faintly beneath), every frame keeps at least 60% of the strokes it shows at rest on the
    // marker. The motion's start is reported for reading the frames: it mirrors markerArrival (products.ts), the
    // marker's edge meeting the icon's on its 330 ms ease-out cubic glide, plus selectDelay.
    const from = boxes[previous], to = boxes[key];
    const distance = Math.abs((from.x + from.width / 2) - (to.x + to.width / 2)), reach = 44 / 2 + 21 / 2;
    const arrival = reduced || distance <= reach ? 0 : Math.round(330 * (1 - Math.cbrt(reach / distance)));
    const wait = reduced ? 0 : arrival + 90;
    const rest = await inkEdges(await page.screenshot({ clip: barBox }), icon, barBox);
    const during = await Promise.all(frames.map((frame) => inkEdges(frame, icon, barBox)));
    const times = report.frames[name(`10-tab-${key}`)];
    const least = Math.min(...during);
    report.tabInk[`${previous}→${key}`] = { distance: Math.round(distance), arrival, motionStarts: wait, rest, frames: during, times, least: Math.round(least / rest * 100) / 100 };
    during.forEach((edges, i) => assert.ok(edges >= rest * 0.6,
      `choosing ${key} from ${previous}: the icon stays readable at +${times[i]} ms (${edges} of ${rest} stroke edges; its motion starts at ${wait} ms)`));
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
  await page.waitForTimeout(340);
  const again400 = await page.screenshot({ clip: navBox });
  fs.writeFileSync(path.join(out, name("10b-active-tab-again-400ms.png")), again400);
  const replay = await difference(still, again), replay400 = await difference(still, again400);
  report.activeTabAgain = { at60ms: replay, at400ms: replay400 };
  assert.ok(replay < 0.001, `tapping the active tab replays nothing at 60 ms (${(replay * 100).toFixed(3)}%)`);
  assert.ok(replay400 < 0.001, `tapping the active tab replays nothing at 400 ms (${(replay400 * 100).toFixed(3)}%)`);
  mark(says(`tabs: only the chosen tab moves (the others identical within each dock); its icon keeps at least 60% of its resting strokes in every frame, while the marker travels and while it draws on (least ${Math.min(...Object.values(report.tabInk).map((t) => t.least))}); tapping the active tab replays nothing (60 and 400 ms)`,
    "tabs (reduced): the chosen tab changes by colour and weight only, readable in every frame; the others stay identical; tapping the active tab changes nothing (60 and 400 ms)"));

  // The new-order button: presses, rebounds, its plus turns; the route opens at once.
  const newOrder = button("إنشاء طلب جديد");
  const actionBox = await union([newOrder], 6);
  await newOrder.hover();
  await page.mouse.down();
  await page.waitForTimeout(90);
  const pressedFrame = await page.screenshot({ clip: actionBox });
  const released = Date.now();
  await page.mouse.up();
  // An empty cart: the new order starts at the catalogue's entry (Shell.newOrder); the release frames are taken meanwhile.
  const opening = testId("see-all").filter({ visible: true }).first().waitFor({ timeout: 2000 }).then(() => Date.now());
  await strip(name("11b-new-order-release"), actionBox, reduced ? 3 : 9, 50);
  report.newOrderOpensIn = (await opening) - released;
  fs.writeFileSync(path.join(out, name("11-new-order-pressed.png")), pressedFrame);
  assert.ok(report.newOrderOpensIn < 1500, `the route opens without waiting for the motion (${report.newOrderOpensIn} ms)`);
  mark(says(`new order: pressed, then released with a small rebound while its plus turns a quarter (frames 0–400 ms); the catalogue opened in ${report.newOrderOpensIn} ms`,
    `new order (reduced): no press motion; the catalogue opened in ${report.newOrderOpensIn} ms`));

  // ---- The products screen --------------------------------------------------------------------------------------
  // From the entry into the full catalogue: the lens sweeps, the placeholders on screen enter.
  await testId("see-all").filter({ visible: true }).first().click();
  const search = page.getByRole("textbox", { name: "بحث", exact: true });
  await search.waitFor();
  await strip(name("19-products-entrance"), await catalogueArea(), reduced ? 2 : 6, 70);
  // Every rendered frame, in the page: each placeholder's lid position and whether it is on screen.
  const watchLids = () => page.evaluate(() => {
    window.__lids = new Map();
    window.__lidsRun = true;
    // The last scroll event (any scroller): how soon after the scroll settles a lid starts to lift.
    window.__scrollAt = 0;
    if (!window.__scrollWatch) { window.__scrollWatch = true; document.addEventListener("scroll", () => { window.__scrollAt = performance.now(); }, true); }
    // Until it is read (screenshots pause the page's frames, so a fixed span could end before a late entrance).
    const until = performance.now() + 8000;
    const tick = () => {
      document.querySelectorAll('[data-testid="brand-icon-box"]').forEach((el) => {
        const lid = el.querySelector('rect[x="3.7"]');
        const r = el.getBoundingClientRect();
        if (!lid || !r.width || getComputedStyle(el).visibility !== "visible") return;
        const key = el.closest('[data-testid^="catalog-card-"],[data-testid^="shop-card-"]').dataset.testid;
        const lift = 6.4 - Number(lid.getAttribute("y"));
        const seen = window.__lids.get(key) ?? { lift: 0, offScreen: 0, afterScroll: null };
        const onScreen = r.bottom > 0 && r.top < window.innerHeight;
        const afterScroll = seen.afterScroll ?? (lift > 0.2 && window.__scrollAt ? Math.round(performance.now() - window.__scrollAt) : null);
        window.__lids.set(key, { lift: Math.max(seen.lift, lift), offScreen: Math.max(seen.offScreen, onScreen ? 0 : lift), afterScroll });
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
      const boxes = [...document.querySelectorAll('[data-testid="brand-icon-box"]')].filter((el) => getComputedStyle(el).visibility === "visible").map((el) => el.getBoundingClientRect())
        .filter((r) => r.width > 0 && r.top > 0 && r.bottom < window.innerHeight - 90).sort((a, b) => b.top - a.top);
      return boxes[0] ? { x: boxes[0].x - 10, y: boxes[0].y - 10, width: boxes[0].width + 20, height: boxes[0].height + 20 } : null;
    });
    if (shownBox) await strip(name(label), shownBox, reduced ? 2 : 9, 45);
    const lids = await readLids();
    const lifted = Object.values(lids).filter((l) => l.lift > 0.5);
    if (reduced) assert.equal(lifted.length, 0, "reduced motion: no lid moves");
    else if (fresh) {
      assert.ok(lifted.length > 0, `a placeholder the scroll revealed lifts its lid (${JSON.stringify(lids)})`);
      // One look after a settled scroll: the first lid starts soon after the last scroll event (target 150–200 ms).
      const soonest = Math.min(...lifted.map((l) => l.afterScroll ?? Infinity));
      report.lidAfterScroll = soonest;
      assert.ok(soonest <= 300, `the first revealed lid starts ${soonest} ms after the scroll settled (≤ 300)`);
    }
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
  await catalogueLens().waitFor();
  await page.waitForTimeout(900);
  await clip(name("20-products-rest"), await catalogueArea());
  await shot(name("20b-products-screen"));
  // Leave for the home tab and come back after a moment: the same visit, nothing replays.
  await tab("الرئيسية").click();
  await page.waitForTimeout(400);
  await tab("المنتجات").click();
  // In the browser every tab fades in as it shows again (TabPane, 180 ms; none with reduced motion). Let that short fade
  // end first: the products' own entrance (placeholders, lids, staggered cards) runs far longer, so a replay still shows.
  if (!reduced) await page.waitForTimeout(240);
  const back = await moved(await catalogueArea(), 120);
  assert.ok(back < 0.002, `coming back within the visit replays no entrance (${(back * 100).toFixed(3)}%)`);
  mark(says("products: entrance once per real visit; coming back within it replays nothing", "products (reduced): no entrance; coming back changes nothing"));

  // Search: a sweep on focus, still while typing; the field never moves.
  const fieldBefore = await search.boundingBox();
  await search.click();
  await strip(name("21-search-focus-sweep"), await union([catalogueLens()], 8), reduced ? 2 : 9, 50);
  await page.waitForTimeout(400);
  const lens = await union([catalogueLens()], 4);
  await page.keyboard.type("كري", { delay: 70 });
  const typing = await moved(lens, 100);
  assert.ok(typing < 0.002, `typing never moves the lens (${(typing * 100).toFixed(3)}%)`);
  // The field's frame and its reading-start edge stay put (the × appearing at its far end is the classic behaviour).
  const fieldAfter = await search.boundingBox();
  assert.deepEqual([fieldAfter.y, fieldAfter.height, fieldAfter.x + fieldAfter.width], [fieldBefore.y, fieldBefore.height, fieldBefore.x + fieldBefore.width], "the field never moves");
  const clearButton = button("مسح البحث");
  await clearButton.hover();
  // Every frame until the × is gone: the field's text and the ×'s turn (the field must be empty before it moves).
  await page.evaluate(() => {
    window.__clear = [];
    const start = performance.now();
    const tick = () => {
      const field = document.querySelector('input[aria-label="بحث"]');
      const icon = document.querySelector('[data-testid="brand-icon-clear"]');
      const turned = icon ? [...icon.querySelectorAll("*")].map((el) => getComputedStyle(el).transform).find((t) => t && t !== "none") : null;
      const m = turned?.match(/matrix\(([^,]+), ([^,]+)/);
      const angle = m ? Math.round(Math.atan2(Number(m[2]), Number(m[1])) * 1800 / Math.PI) / 10 : 0;
      let opacity = icon ? 1 : 0;
      for (let el = icon; el && el !== document.body; el = el.parentElement) opacity *= Number(getComputedStyle(el).opacity);
      window.__clear.push({ t: Math.round(performance.now() - start), value: field?.value ?? null, icon: Boolean(icon), angle, opacity: Math.round(opacity * 100) / 100 });
      if (performance.now() - start < 2500 && (icon || window.__clear.length < 5)) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await page.mouse.down();
  const clearFrames = [];
  for (let i = 0; i < 3; i++) { clearFrames.push(await page.screenshot({ clip: await searchRow() })); await page.waitForTimeout(40); }
  await page.mouse.up();
  assert.equal(await search.inputValue(), "", "the tap emptied the field at once");
  for (let i = 0; i < 4; i++) { clearFrames.push(await page.screenshot({ clip: await searchRow() })); await page.waitForTimeout(40); }
  const meta = await sharp(clearFrames[0]).metadata();
  await sharp({ create: { width: clearFrames.length * (meta.width + 8) - 8, height: meta.height, channels: 4, background: night ? "#0f1611" : "#ffffff" } })
    .composite(clearFrames.map((input, i) => ({ input, left: i * (meta.width + 8), top: 0 }))).png().toFile(path.join(out, name("23-clear-erase.png")));
  await clearButton.waitFor({ state: "detached" });
  assert.equal(await search.inputValue(), "", "the real clear emptied the field");
  const clearLog = await page.evaluate(() => window.__clear);
  report.clearFrames = clearLog;
  const turnedWithText = clearLog.filter((f) => Math.abs(f.angle) > 0.5 && f.value);
  assert.equal(turnedWithText.length, 0, `the × never turns while the field still has text (${JSON.stringify(turnedWithText)})`);
  if (!reduced) assert.ok(clearLog.some((f) => Math.abs(f.angle) > 0.5 && f.value === ""), "the × erases over the empty field");
  // The turn can be seen: past half of it, the × still shows at least half its ink.
  if (!reduced) assert.ok(clearLog.some((f) => Math.abs(f.angle) >= 45 && f.opacity >= 0.5 && f.value === ""),
    `the ×'s turn reads over the empty field (${JSON.stringify(clearLog.filter((f) => Math.abs(f.angle) > 0.5))})`);
  mark(says("search: the lens sweeps on focus, stays still while typing, the field never moves; a tap empties the field at once, then the × erases over the empty field (turned past 45° while still at least half visible)",
    "search (reduced): the lens stays still, typing never moves it, the field never moves; a tap empties the field and the × goes with the text"));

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
  mark(says("filters: knobs answer the sheet opening, travel to a steady tuned pose when applied (one knob turns gold: filters on), glide back when cleared",
    "filters (reduced): the pose changes in place: tuned with a gold knob when applied, free when cleared"));

  // Grid ↔ list: the morph, and the first product on screen stays first.
  // FlashList reuses cells, so DOM insertion order can differ from the products' order.
  // Read only the active gallery, by row and from right to left within each row.
  const positions = () => page.evaluate(() => {
    const top = document.querySelector('[aria-label="بحث"]').getBoundingClientRect().bottom + 60;
    const tiles = [...document.querySelectorAll('[aria-label^="إضافة سريعة: "], [aria-label^="تعديل السلة: "]')]
      .filter((el) => el.getBoundingClientRect().width > 0 && getComputedStyle(el).visibility === "visible")
      .map((el) => ({ name: el.getAttribute("aria-label").split(": ")[1], box: el.getBoundingClientRect() }))
      .sort((a, b) => a.box.top - b.box.top || b.box.right - a.box.right);
    return { first: tiles.find((item) => item.box.top > top && item.box.top < window.innerHeight - 120)?.name,
      order: tiles.map((item) => item.name) };
  });
  await page.mouse.move(view.width / 2, view.height * 0.6);
  await page.mouse.wheel(0, 900);
  await page.waitForTimeout(700);
  const { first: firstGrid, order } = await positions();
  const toggle = button("عرض القائمة");
  const toggleBox = await union([toggle], 4);
  await toggle.click();
  await strip(name("28-view-grid-to-list"), toggleBox, reduced ? 2 : 9, 50);
  await page.waitForTimeout(700);
  const { first: firstList } = await positions();
  report.viewPlace = { grid: firstGrid, list: firstList };
  await shot(name("28b-list-kept-place"));
  await button("عرض الشبكة").click();
  await strip(name("29-view-list-to-grid"), toggleBox, reduced ? 2 : 9, 50);
  await page.waitForTimeout(700);
  report.viewPlace.gridAgain = (await positions()).first;
  assert.ok(firstGrid && firstList, "products on screen in both views");
  assert.notEqual(firstGrid, "كريم مرطّب", "the list had been scrolled");
  assert.ok(order.includes(firstGrid) && order.includes(firstList), "both anchors are in the measured product sequence");
  const gap = Math.abs(order.indexOf(firstList) - order.indexOf(firstGrid));
  assert.ok(gap <= 2, `the browsing place is kept across the change (first ${firstGrid} → ${firstList})`);
  mark(says(`grid ↔ list: the cards morph into rows and back; the place is kept (first on screen: ${firstGrid} → ${firstList} → ${report.viewPlace.gridAgain})`,
    `grid ↔ list (reduced): the other drawing at once; the place is kept (first on screen: ${firstGrid} → ${firstList} → ${report.viewPlace.gridAgain})`));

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
  const placeholder = testId("brand-icon-box").filter({ visible: true }).first();
  await placeholder.waitFor();
  await clip(name("31-placeholder-rest"), await union([placeholder], 14));
  mark("placeholders: scrolling away and back replays no lid (the screen identical); the first lift itself is checked on a new visit (51)");
  await page.mouse.wheel(0, -3000);
  await page.waitForTimeout(600);

  // «الكل»: only the chosen chip reacts.
  const allChip = page.getByRole("button", { name: "الكل", exact: true }).first();
  await page.getByRole("button", { name: "العناية بالبشرة", exact: true }).first().click();
  await page.waitForTimeout(500);
  const chipRow = await union([allChip, page.getByRole("button", { name: "العناية بالبشرة", exact: true }).first()], 6);
  report.restingGold.allChipNotChosen = await restingGoldId("brand-icon-layers");
  assert.ok(report.restingGold.allChipNotChosen <= 0.01, `«الكل» is not gold while another chip is chosen (${report.restingGold.allChipNotChosen})`);
  await allChip.click();
  await strip(name("32-all-chip"), chipRow, reduced ? 2 : 8, 50);
  await page.waitForTimeout(400);
  const chipStill = await moved(chipRow, 100);
  assert.ok(chipStill < 0.002, "the chips rest after the choice");
  report.restingGold.allChipChosen = await restingGoldId("brand-icon-layers");
  assert.ok(report.restingGold.allChipChosen >= 0.9, `«الكل» chosen: its top layer is gold (${report.restingGold.allChipChosen})`);
  const collection = page.getByRole("button", { name: "مجموعة مختارات الشتاء", exact: true });
  await collection.click();
  await strip(name("33-collection-sparkles"), await union([collection], 6), reduced ? 2 : 10, 40, { icon: await union([collection.locator('[data-testid="brand-icon-sparkles"]')], 3) });
  await collection.click();
  await page.waitForTimeout(500);
  mark(says("«الكل»: its layers spread and gather when chosen, alone, and its top layer turns gold (grey while another chip is chosen); a collection's sparkles glow once when chosen (icon frames at 4× in the -icon-4x file)",
    "«الكل» (reduced): chosen shows by its gold top layer, still (grey while another chip is chosen); a collection's sparkles stay still"));

  // The heart: fill, empty, and a refused save that rolls back.
  const firstHeart = () => page.getByRole("button", { name: /^(إضافة إلى المفضلة|إزالة من المفضلة)$/ }).first();
  const heartBox = await union([firstHeart()], 4);
  // A save that takes 600 ms: the heart fills at once, and celebrates (beat, gold shine) only once the save resolves.
  const saveDelay = 600;
  await savePlan("slow", saveDelay);
  await page.evaluate(() => {
    window.__heart = [];
    const start = performance.now();
    const button = [...document.querySelectorAll('[aria-label="إضافة إلى المفضلة"]')].find((el) => el.getBoundingClientRect().width > 0);
    const glyph = button?.querySelector('[data-testid="brand-icon-heart"]');
    // On the same clock as the frames: the tap, and the save's storage write (vault.set ends with it; the save's promise
    // resolves right after it, so nothing can answer the save before this time). The web vault seals its entries into
    // IndexedDB (vault.web.ts): the write ends when its put succeeds. A plain localStorage write is watched as well.
    window.__heartAt = { tap: null, saved: null };
    button?.addEventListener("pointerdown", () => { window.__heartAt.tap ??= Math.round(performance.now() - start); }, { capture: true, once: true });
    if (!window.__setItemWatch) {
      window.__setItemWatch = true;
      const seen = (key) => { if (window.__heartWatch && String(key).includes("prefs.") && window.__heartAt.saved === null) window.__heartAt.saved = Math.round(performance.now() - window.__heartWatch); };
      const original = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        const result = original.call(this, key, value);
        seen(key);
        return result;
      };
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (value, key) {
        const request = put.call(this, value, key);
        request.addEventListener("success", () => seen(key));
        return request;
      };
    }
    window.__heartWatch = start;
    const num = (el, name) => { const v = el?.getAttribute(name); return v == null ? null : Number(v); };
    const tick = () => {
      if (!glyph) return;
      const paths = glyph.querySelectorAll("path");
      window.__heart.push({ t: Math.round(performance.now() - start), fill: num(paths[0], "fill-opacity"), shine: num(paths[3], "opacity") });
      if (performance.now() - start < 1800) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await firstHeart().click();
  await strip(name("34-heart-fill"), heartBox, reduced ? 3 : 14, 60);
  await page.getByRole("button", { name: "إزالة من المفضلة", exact: true }).first().waitFor();
  await page.waitForTimeout(800);
  const { log: heartLog, at: heartAt } = await page.evaluate(() => { const at = window.__heartAt; window.__heartWatch = null; return { log: window.__heart, at }; });
  await savePlan("ok");
  report.heartFill = heartLog;
  // All on one clock (ms after the recorder started): the tap, the fill complete, the save written, the shine's start.
  const filledAt = heartLog.find((f) => f.fill !== null && f.fill >= 0.95)?.t;
  const shineStarts = heartLog.find((f) => f.shine !== null && f.shine > 0.02)?.t;
  report.heartTimes = { saveDelay, tap: heartAt.tap, filledAt, saved: heartAt.saved, shineStarts, fillsAfterTap: filledAt - heartAt.tap, savedAfterTap: heartAt.saved - heartAt.tap, shineAfterSaved: shineStarts - heartAt.saved };
  assert.ok(heartAt.tap !== null && heartAt.saved !== null && filledAt !== undefined && shineStarts !== undefined, `the tap, the fill, the save and the shine were all seen (${JSON.stringify(report.heartTimes)})`);
  assert.ok(heartAt.saved - heartAt.tap >= saveDelay - 20, `the save resolved after its delay (${heartAt.saved - heartAt.tap} ms after the tap)`);
  assert.ok(filledAt - heartAt.tap <= 300 && filledAt < heartAt.saved, `the heart fills at once: ${filledAt - heartAt.tap} ms after the tap, before the save (${heartAt.saved - heartAt.tap} ms)`);
  assert.ok(shineStarts >= heartAt.saved, `the gold shine starts only after the save resolved (${shineStarts - heartAt.saved} ms after it)`);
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
  const ht = report.heartTimes;
  mark(says(`heart: fills at once on add (full ${ht.fillsAfterTap} ms after the tap), the elastic beat and the gold shine only once the save resolves (saved ${ht.savedAfterTap} ms after the tap, the shine ${ht.shineAfterSaved} ms after that); empties on remove; a refused save rolls back with a refusal and the reason`,
    `heart (reduced): full at once on add (${ht.fillsAfterTap} ms after the tap), the gold shine only once the save resolves (saved ${ht.savedAfterTap} ms after the tap, the shine ${ht.shineAfterSaved} ms after that); outlined on remove; a refused save goes back with the warning tint and the reason, still`));

  // Quick add: the check only after a real add, after the bag, and on screen.
  const product = "زيت الأرغان";
  const quick = button(`إضافة سريعة: ${product}`);
  await quick.scrollIntoViewIfNeeded();
  const quickBox = await union([quick], 4);
  // The glyph itself at its drawn size (18 dp): the plus before the add, the check after (see «37b»).
  const quickGlyph = async () => union([page.getByRole("button", { name: new RegExp(`^(إضافة سريعة|تعديل السلة): ${product}$`) }).first().locator('[data-testid="brand-icon-boxAdd"]')], 0);
  const glyphBox = await quickGlyph();
  const plusFrame = await page.screenshot({ clip: glyphBox });
  await quick.click();
  await button("أضيفي إلى السلة").click();
  await page.getByRole("button", { name: "السلة، 1 قطعة", exact: true }).waitFor();
  await page.waitForTimeout(250);
  assert.equal(await testId("brand-icon-boxAdd").count() > 0, true);
  // Its accessible name changed at once (the sheet still open); its words wait for the check.
  report.quickNameAtOnce = await page.evaluate((p) => document.querySelectorAll(`[aria-label="تعديل السلة: ${p}"]`).length > 0, product);
  assert.ok(report.quickNameAtOnce, "the card's accessible name says «تعديل السلة» at once");
  // Every frame from closing the sheet: whether the sheet is there, the card's visible words, the check's drawing.
  await page.evaluate((p) => {
    window.__quick = [];
    const start = performance.now();
    const tick = () => {
      const card = [...document.querySelectorAll(`[aria-label="إضافة سريعة: ${p}"], [aria-label="تعديل السلة: ${p}"]`)].find((el) => el.getBoundingClientRect().width > 0);
      const check = card?.querySelector('[data-testid="brand-icon-boxAdd"]')?.querySelectorAll("path")[3];
      // The quick sheet, by its title (the screen's «أُضيف إلى السلة» banner also offers «عرض السلة»).
      const sheet = [...document.querySelectorAll('[role="heading"]')].some((el) => el.textContent === "تعديل المنتج في السلة" && el.getBoundingClientRect().width > 0);
      const offset = check?.getAttribute("stroke-dashoffset");
      window.__quick.push({ t: Math.round(performance.now() - start), sheet, words: card ? card.innerText.trim() : null, offset: offset == null ? null : Number(offset) });
      if (performance.now() - start < 2000) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, product);
  await page.getByRole("button", { name: "إغلاق", exact: true }).first().click();
  await strip(name("37-quick-add-accepted"), quickBox, reduced ? 3 : 10, 45);
  await button(`تعديل السلة: ${product}`).waitFor();
  await page.waitForTimeout(800);
  const quickLog = await page.evaluate(() => window.__quick);
  report.quickAdd = quickLog;
  // In the cart now, after a real add: the badge turned gold with the check (the state it marks).
  report.restingGold.quickAddInCart = await restingGoldOf(`[aria-label="تعديل السلة: ${product}"] [data-testid="brand-icon-boxAdd"]`);
  assert.ok(report.restingGold.quickAddInCart >= 0.9, `the quick add in the cart wears gold with its check (${report.restingGold.quickAddInCart})`);
  mark("quick add: the badge turns gold only with the check of a real add (in the cart)");
  {
    const checkBox = await quickGlyph();
    const checkFrame = await page.screenshot({ clip: checkBox });
    report.quickGlyph = { plus: { width: glyphBox.width, height: glyphBox.height }, check: { width: checkBox.width, height: checkBox.height } };
    assert.ok(Math.abs(glyphBox.width - 18) <= 0.5 && Math.abs(checkBox.width - 18) <= 0.5, `the quick-add glyph is drawn at 18 dp (${glyphBox.width}, ${checkBox.width})`);
    // Real size (2 px per dp) and 4× (pixel for pixel), the plus beside the check.
    for (const [file, zoom] of [["37b-quick-glyph-18dp", 1], ["37c-quick-glyph-18dp-4x", 2]]) await writeStrip(name(file), [plusFrame, checkFrame], ["plus", "check"], zoom);
  }
  const goneAt = quickLog.find((f) => !f.sheet)?.t;
  const wordsAt = quickLog.find((f) => f.words === "تعديل السلة")?.t;
  const drawn = quickLog.find((f) => f.offset !== null)?.offset;
  const checkAt = quickLog.find((f) => f.offset !== null && f.offset < drawn - 0.2)?.t ?? quickLog.find((f) => f.offset === 0)?.t;
  report.quickTimes = { sheetGone: goneAt, wordsChange: wordsAt, checkStarts: checkAt };
  assert.ok(quickLog[0]?.sheet, "the record starts with the sheet open");
  assert.ok(goneAt !== undefined && wordsAt !== undefined && checkAt !== undefined, `the sheet went, the words and the check changed (${JSON.stringify(report.quickTimes)})`);
  assert.ok(quickLog.filter((f) => f.t < goneAt).every((f) => f.words === "إضافة سريعة"), "the words wait under the sheet");
  assert.ok(Math.abs(wordsAt - checkAt) <= 34, `the words change with the check (words ${wordsAt} ms, check ${checkAt} ms)`);
  assert.ok(checkAt - goneAt <= 50, `the check starts as soon as the card is back (${checkAt - goneAt} ms after the sheet went)`);
  mark(says(`quick add: the sheet adds for real (the card's name says «تعديل السلة» at once); the check starts ${checkAt - goneAt} ms after the sheet goes, the words change with it (${Math.abs(wordsAt - checkAt)} ms apart), the lid closes`,
    `quick add (reduced): the sheet adds for real (the name changes at once); the check and the words appear together, without a motion, when the sheet goes`));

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
    const fetchIcon = async () => union([fetchButton().locator('[data-testid="brand-icon-fetch"]')], 3);
    // At rest the fetch icon has no gold (its dot rests in the family's tint; the check and the warning mark states).
    report.restingGold.fetch = await restingGoldId("brand-icon-fetch");
    assert.ok(report.restingGold.fetch !== null && report.restingGold.fetch <= 0.01, `no gold at rest on the fetch tool (${report.restingGold.fetch})`);
    const iconBox = await fetchIcon();
    const idleFrame = await page.screenshot({ clip: fetchBox }), idleIcon = await page.screenshot({ clip: iconBox });
    await previewPlan("fail", 1000);
    await fetchButton().click();
    await page.waitForTimeout(300);
    const waitingFrame = await page.screenshot({ clip: fetchBox }), waitingIcon = await page.screenshot({ clip: iconBox });
    // Idle and waiting side by side (under reduced motion: two still states that must read differently): the icon at
    // 4× (40b) and the whole button at real size (40c).
    await writeStrip(name("40b-fetch-idle-waiting"), [idleIcon, waitingIcon], ["idle", "waiting"], 2);
    await writeStrip(name("40c-fetch-idle-waiting-button"), [idleFrame, waitingFrame], ["idle", "waiting"]);
    report.fetchIdleVsWaiting = { icon: await difference(idleIcon, waitingIcon), button: await difference(idleFrame, waitingFrame) };
    assert.ok(report.fetchIdleVsWaiting.icon > 0.04, `waiting reads differently from idle (${(report.fetchIdleVsWaiting.icon * 100).toFixed(1)}% of the icon)`);
    await strip(name("40-fetch-waiting"), fetchBox, reduced ? 2 : 8, 70);
    await page.getByText("تعذّر جلب المعاينة", { exact: false }).waitFor();
    await strip(name("41-fetch-failed"), await union([fetchButton()], 4), reduced ? 2 : 10, 50, { icon: await fetchIcon() });
    await page.waitForTimeout(1300);
    const idle = await moved(fetchBox, 150);
    assert.ok(idle < 0.002, `no loop once the fetch failed (${(idle * 100).toFixed(3)}%)`);
    await previewPlan("none", 900);
    await fetchButton().click();
    await page.waitForTimeout(500);
    const spinning = await moved(fetchBox, 120);
    if (!reduced) assert.ok(spinning > 0.002, "the arrows turn while the fetch runs");
    await page.getByText("هذه أحدث معاينة متوافقة مع نسختك", { exact: true }).waitFor();
    await strip(name("42-fetch-current-check"), await union([fetchButton()], 4), reduced ? 2 : 10, 60, { icon: await fetchIcon() });
    await page.waitForTimeout(1500);
    const rested = await moved(fetchBox, 150);
    assert.ok(rested < 0.002, "after the result the icon rests");
    await previewPlan("ready", 700);
    await fetchButton().click();
    await page.getByRole("button", { name: "تطبيق المعاينة", exact: true }).waitFor();
    await strip(name("43-fetch-ready"), await union([fetchButton()], 4), reduced ? 2 : 8, 70);
    mark(says("fetch: no gold at rest; the arrows wait with the real fetch, end with a check (up to date, ready) or an objection (failed); no loop after the result (icon frames at 4× in the -icon-4x files)",
      "fetch (reduced): no gold at rest; no turning: while waiting the arrows fade and one arc stays in full ink (idle and waiting side by side at 4×), then the check or the objection, still"));
    const sparkle = button("معرض اللقب الحي");
    const sparkleBox = await union([sparkle], 4);
    await sparkle.hover();
    await page.mouse.down();
    await strip(name("44-sparkles-press"), sparkleBox, reduced ? 2 : 10, 45, { icon: await union([sparkle.locator('[data-testid="brand-icon-sparkles"]')], 3) });
    await page.mouse.up();
    await page.getByRole("heading", { name: "معرض اللقب الحي", exact: true }).first().waitFor();
    await page.keyboard.press("Escape").catch(() => {});
    await page.getByRole("button", { name: /^(إغلاق|رجوع)$/ }).first().click().catch(() => {});
    await page.waitForTimeout(600);
    mark(says("sparkles: the two glow in turn on the press (icon frames at 4× in the -icon-4x file); the gallery opens at once", "sparkles (reduced): still; the gallery opens at once"));
  }

  // A launch with the animated style saved: the current tab plays once, the sparkles glow once.
  await page.reload();
  await heading("أهلاً ليلى").waitFor();
  await strip(name("50-launch"), { x: 0, y: 0, width: view.width, height: view.height }, reduced ? 2 : 6, 80);
  await patchStorage();
  mark(says("launch: only the current tab plays its entrance; the preview sparkles glow once", "launch (reduced): no entrance; the current tab shows its state"));
  // A new visit of the catalogue (after the launch): a placeholder the scroll reveals enters once, on screen, and
  // nothing moves when scrolling back.
  await openCatalogue();
  await page.waitForTimeout(900);
  report.placeholderLidsFresh = await placeholders("51-placeholder-first-visible", true);
  mark(reduced ? "placeholders (new visit): no lid moves under reduced motion" : `placeholders (new visit): the lid of a placeholder the scroll revealed lifts once on screen, ${report.lidAfterScroll} ms after the scroll settled (${Object.entries(report.placeholderLidsFresh).filter(([, l]) => l.lift > 0.5).map(([k]) => k).join("، ")}), never off screen, never on scrolling back`);
  // Start again from the launch state (the products tab back at its entry) for the classic captures.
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
