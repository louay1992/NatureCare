// «المنتجات», the tab's entry (owner's catalogue brief, 5 December 2026), against synthetic server answers only.
//   1. The composition: brand bar with the search pill on its edge, one banner, one row of category circles, a named
//      section with «عرض الكل», two columns of shop cards, the bottom bar. Its places are measured as fractions of the
//      window height (the brief's markers: banner 18%→43%, first row's pictures 62%, bottom bar 92%), and at 390 × 844
//      with normal text the pricing tools and the first pictures are above the tab bar.
//   2. Choosing a category: the row stays where it is, the chosen circle takes the ring and aria-selected, the grid
//      holds only that category; a fast run of three choices settles on the last; the chosen one again clears it.
//   3. The search: at the entry it finds categories (and offers every product); inside a category it narrows the grid;
//      no result offers to clear; Back (the clear) empties it.
//   4. The catalogue menu opens the directory; «عرض الكل» opens the full list on the same category; the banner opens what it shows.
//   5. Adding: quantity 3 and a profit in the quick sheet; the sheet closes, the card's picture flies into the cart
//      (cart-flight), the count reads 3 at once, the card reads «تعديل في السلة». A second confirm adds nothing; a
//      cancelled sheet keeps the count; a card scrolled away gets the pulse alone (no flight).
//   6. Going to a product and back keeps the category and the place in the list. The heart changes the favourite only.
//   7. States (PRODUCTS_HOME_STATE): empty → «الكتالوج فارغ حالياً», its refresh fails → «تعذّر تحميل الكتالوج», retry
//      shows the skeleton then the entry.
//   R. The automatic rankings (docs/offers-variants-plan.ar.md, phase 1): the rails «وصل حديثاً» and «الأكثر طلباً» above
//      the grid, right to left, each card leaving out its rail's own tag; their «عرض الكل» opens the full list in its sort;
//      a category steps them aside; the product page shows both tags; a compact list row shows one and is no taller.
//   REVIEW_PRODUCTS_HOME=1 node tests/e2e/web-journey.cjs <web export> <evidence directory>
// Optional: VIEWPORT_WIDTH/HEIGHT, DESIGN_THEME=night, DESIGN_TEXT_SIZE=larger, REDUCED_MOTION=1, PRODUCTS_HOME_STATE=empty,
// PRODUCTS_HOME_TOUR=1 (a paced walk for the recording, RECORD_MOTION=1), PRODUCTS_HOME_CATALOG=<dir> (a catalog.json and
// its pictures kept outside the repository, for a preview with real products; never committed).
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const img = (name) => `https://img.test/home/${name}.svg`;
/** A plain drawn pack (bottle, jar, box, tube) with Latin print, so the picture never depends on the machine's fonts. */
function pack(kind, print, body, cap, wide = false) {
  const w = wide ? 960 : 600, h = wide ? 600 : 800, cx = w / 2;
  const shapes = {
    bottle: `<rect x="${cx - 26}" y="70" width="52" height="70" rx="10" fill="${cap}"/><path d="M${cx - 95} 200 q0 -60 95 -60 q95 0 95 60 v470 q0 40 -40 40 h-110 q-40 0 -40 -40z" fill="${body}"/>`,
    jar: `<rect x="${cx - 150}" y="210" width="300" height="70" rx="18" fill="${cap}"/><rect x="${cx - 170}" y="270" width="340" height="390" rx="40" fill="${body}"/>`,
    box: `<rect x="${cx - 150}" y="120" width="300" height="560" rx="16" fill="${body}"/><path d="M${cx - 150} 120 l40 -40 h300 l-40 40z" fill="${cap}"/>`,
    tube: `<path d="M${cx - 110} 120 h220 l-40 520 h-140z" fill="${body}"/><rect x="${cx - 40}" y="640" width="80" height="70" rx="8" fill="${cap}"/>`,
    set: `<rect x="120" y="170" width="250" height="360" rx="22" fill="${body}"/><rect x="400" y="120" width="190" height="410" rx="22" fill="${cap}"/><rect x="620" y="210" width="220" height="320" rx="22" fill="${body}" opacity="0.8"/>`,
  };
  const label = wide ? `<text x="${cx}" y="470" font-size="48" font-family="sans-serif" font-weight="700" text-anchor="middle" fill="#fff">${print}</text>`
    : `<rect x="${cx - 80}" y="360" width="160" height="150" rx="12" fill="#fffaf0" opacity="0.92"/><text x="${cx}" y="430" font-size="30" font-family="sans-serif" font-weight="700" text-anchor="middle" fill="#1d3b29">${print}</text><text x="${cx}" y="470" font-size="18" font-family="sans-serif" text-anchor="middle" fill="#6b5b2e">NatureCare</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" fill="#ffffff"/>${shapes[kind]}${label}</svg>`;
}
const art = {
  argan: pack("bottle", "ARGAN", "#c58b2b", "#3a2a12"), serum: pack("bottle", "SERUM C", "#e7a33c", "#ffffff"), cream: pack("jar", "HYDRA", "#9fc9a8", "#2f6b45"),
  slim: pack("box", "SLIM 60", "#2f6b45", "#d9b25f"), shampoo: pack("bottle", "HERBAL", "#6d9a5b", "#e8e2c8"), sun: pack("tube", "SPF 50", "#f0c94f", "#1d3b29"),
  paste: pack("tube", "FRESH", "#7fb7d9", "#ffffff"), vit: pack("jar", "VIT D3", "#e9784d", "#fff3dc"), set: pack("set", "Winter care", "#2f6b45", "#d9b25f", true),
};

function createProductsHomeFixture(catalog) {
  const state = process.env.PRODUCTS_HOME_STATE || "";
  const real = process.env.PRODUCTS_HOME_CATALOG;
  // The rankings as commerce_catalog sends them (20261207010000): a place among the most ordered and a «new» flag. h6 and h8
  // carry both; h4, the product the journey opens by its exact name, carries neither.
  const ranks = { h1: 1, h3: 2, h5: 3, h6: 4, h8: 5, h12: 6 };
  const fresh = new Set(["h6", "h8", "h9", "h11", "h13", "h14"]);
  const product = (id, name, category, picture, price, extra = {}) => ({ id, name, category_id: category, description: `وصف ${name}`,
    price, max_profit: Math.round(price * 0.25 / 100) * 100, max_order_qty: 10, media: picture ? [{ kind: "image", url: img(picture), width: 600, height: 800 }] : [],
    popular_rank: ranks[id] ?? null, fresh: fresh.has(id), ...extra });
  const full = real ? JSON.parse(fs.readFileSync(path.join(real, "catalog.json"), "utf8")) : {
    categories: [{ id: "slim", name: "التنحيف" }, { id: "skin", name: "العناية بالبشرة" }, { id: "hair", name: "العناية بالشعر" },
      { id: "teeth", name: "العناية بصحة الفم والأسنان" }, { id: "sun", name: "الواقي الشمسي" }, { id: "food", name: "المتممات الغذائية" }],
    products: [
      product("h1", "كبسولات التنحيف الطبيعية 60 كبسولة", "slim", "slim", 161700, { summary: "خلاصة الشاي الأخضر والقرفة" }),
      product("h2", "زيت الأرغان المغربي النقي", "hair", "argan", 45000),
      product("h3", "سيروم فيتامين سي المركّز للبشرة الباهتة والبقع الداكنة مع حمض الهيالورونيك", "skin", "serum", 80000),
      product("h4", "كريم الترطيب العميق", "skin", "cream", 52000),
      product("h5", "شامبو الأعشاب للشعر الجاف", "hair", "shampoo", 30000),
      product("h6", "واقي الشمس SPF 50", "sun", "sun", 68000),
      product("h7", "معجون أسنان بالأعشاب", "teeth", "paste", 18000),
      product("h8", "فيتامين د3 بجرعة يومية", "food", "vit", 27500),
      product("h9", "مقشر القهوة للجسم", "skin", null, 24000),
      product("h10", "بلسم الشعر بالشيا", "hair", "broken", 33000),
      ...["غسول الوجه اللطيف", "تونر ماء الورد", "قناع الطين الأخضر", "كريم العين الليلي", "زبدة الشيا للجسم", "مرطب الشفاه"].map((title, index) =>
        product(`h${11 + index}`, title, "skin", index % 2 ? "cream" : "serum", 21000 + index * 4500)),
    ],
    collections: [{ id: "winter", name: "مختارات الشتاء", description: "عناية دافئة للبشرة والشعر في البرد", kind: "campaign", cover: img("set"), product_ids: ["h4", "h2", "h5", "h3"] }],
    rankings: { new_days: 30, popular_days: 30, popular_count: 12 },
  };
  if (state === "large") {
    full.collections = [];
    full.products.forEach((item, i) => { item.name = "عناية " + i; });
    for (let i = full.products.length; i < 638; i++) full.products.push(product("stress" + i, "عناية " + i, "skin", "cream", i * 10));
  }
  let refreshes = 0;
  let labelReads = 0;
  // REVIEW_PRODUCTS_HOME=1 PRODUCTS_HOME_STATE=scale uses no remote catalogue.
  if (state === "scale") {
    full.collections = [];
    full.products = Array.from({ length: 5200 }, (_, i) => product("scale" + i, "اختبار رقم " + i,
      "skin", "cream", 45000, { fresh: i < 20, fresh_rank: i < 20 ? i + 1 : null, summary: "عناية ".repeat(30) }));
  }
  return {
    state,
    real: Boolean(real),
    full,
    labels(json) {
      if (++labelReads === 1) return json({ message: "temporarily unavailable" }, 503);
      return json({ checked_at: new Date().toISOString(), multi_provinces: [],
        products: Object.fromEntries(full.products.map(({ id }) => [id, { state: "available", mode: "auto" }])) });
    },
    install(target) {
      Object.assign(target, { categories: full.categories, products: state === "empty" ? [] : full.products, collections: state === "empty" ? [] : full.collections ?? [],
        ...(full.rankings ? { rankings: full.rankings } : {}) });
    },
    async images(page) {
      await page.route("https://img.test/home/**", (route) => {
        const name = route.request().url().split("/").pop().replace(/\.svg$/, "");
        if (art[name]) return route.fulfill({ body: art[name], contentType: "image/svg+xml" });
        return route.fulfill({ status: 404, body: "" });
      });
      if (real) await page.route("https://real.test/**", (route) => route.fulfill({ path: path.join(real, route.request().url().split("/").pop()) }));
    },
    /** The empty state's refresh fails once, then the catalogue arrives (slowly, so the skeleton shows). */
    async catalog(route, json) {
      if (state !== "empty") return false;
      refreshes++;
      if (refreshes === 2) { json({ message: "unavailable" }, 503); return true; }
      if (refreshes >= 3) { await new Promise((done) => setTimeout(done, 900)); json({ ...full, provinces: [{ id: "pr1", name: "دمشق" }], areas: [{ id: "a1", name: "المزة", province_id: "pr1" }] }); return true; }
      return false;
    },
  };
}

async function runProductsHomeReview({ page, shot, out, fixture }) {
  const reduced = process.env.REDUCED_MOTION === "1";
  const night = process.env.DESIGN_THEME === "night";
  const larger = process.env.DESIGN_TEXT_SIZE === "larger";
  // A recording at the device scale (RECORD_SCALE) runs without an emulated viewport: the window has the asked size.
  const viewport = page.viewportSize() ?? { width: Number(process.env.VIEWPORT_WIDTH || 390), height: Number(process.env.VIEWPORT_HEIGHT || 800) };
  const tag = [`${viewport.width}x${viewport.height}`, night ? "night" : "", larger ? "larger" : "", reduced ? "still" : "", fixture.state].filter(Boolean).join("-");
  const name = (n) => `products-home-${tag}-${n}`;
  const report = { scope: "React Native Web export, synthetic server answers", viewport, theme: night ? "night" : "nature", textSize: larger ? "larger" : "default",
    reducedMotion: reduced, checks: [], geometry: {} };
  const mark = (check) => { report.checks.push(check); console.log("products-home:", check); };
  const button = (label) => page.getByRole("button", { name: label, exact: true });
  const heading = (label) => page.getByRole("heading", { name: label, exact: true });
  const testId = (id) => page.getByTestId(id);
  const visible = (locator) => locator.filter({ visible: true }).first();
  const box = async (locator) => (await visible(locator).boundingBox());

  await page.getByRole("textbox", { name: "رقم الموبايل", exact: true }).fill("0912345678");
  await page.getByRole("textbox", { name: "كلمة المرور", exact: true }).fill("good");
  await button("تسجيل الدخول").click();
  await heading("أهلاً ليلى").waitFor();
  if (night || larger) {
    await page.getByRole("tab", { name: "حسابي", exact: true }).click();
    await button("مظهر التطبيق").click();
    if (night) await page.getByRole("radio", { name: "ليلي", exact: true }).click();
    if (larger) await page.getByRole("radio", { name: "أكبر", exact: true }).click();
    await button("مراجعة التغييرات").click();
    await button("اعتماد المظهر").click();
    await heading("مظهر التطبيق").waitFor({ state: "hidden" });
  }
  await page.getByRole("tab", { name: "المنتجات", exact: true }).click();
  await visible(testId("products-band")).waitFor();
  if (fixture.state === "scale") {
    mark("scale catalogue opened");
    const warning = page.getByText(/تعذّر تحديث التوفّر/).filter({ visible: true }).first();
    await warning.waitFor();
    await visible(button("إعادة المحاولة")).click();
    await warning.waitFor({ state: "hidden" });
    const field = visible(testId("products-search"));
    await visible(testId("shop-card-scale0")).waitFor();
    const mounted = await page.locator('[data-testid^="shop-card-scale"]').count();
    mark("mounted at entry: " + mounted);
    assert.ok(mounted > 0 && mounted <= 72, "only the first batch can mount initially");
    await field.fill("5199");
    await visible(testId("shop-card-scale5199")).waitFor();
    mark("found product 5199");
    await field.fill("");
    await visible(testId("shop-card-scale0")).waitFor();
    await visible(testId("see-all-new")).click();
    const query = visible(page.locator('input[aria-label="بحث"]'));
    await query.fill("5199");
    await page.getByText("لا توجد منتجات مطابقة", { exact: true }).filter({ visible: true }).first().waitFor();
    await visible(button("رجوع")).click();
    await visible(testId("products-band")).waitFor();
    mark("5,200 products, retry after a failed label read, bounded grid, last-item search and arrivals-only search");
    return;
  }
  // The rails' first wave plays the first time the entry is on screen: one frame of it, and with reduced motion none at all.
  if (fixture.state !== "empty" && !fixture.real) {
    const railCard = () => page.locator('[data-testid="rail-new"] [data-testid^="shop-card-"]').first();
    await railCard().waitFor({ state: "attached" });
    if (!reduced) await page.screenshot({ path: path.join(out, name("00-rails-wave") + ".png") });
    else {
      const opacity = await railCard().evaluate((node) => getComputedStyle(node.parentElement).opacity);
      assert.equal(opacity, "1", "reduced motion: the rails are in place at once");
    }
  }

  if (fixture.state === "empty") {
    await visible(page.getByText("الكتالوج فارغ حالياً", { exact: true })).waitFor();
    await shot(name("01-empty"));
    await visible(button("تحديث الكتالوج")).click();
    await visible(page.getByText("تعذّر تحميل الكتالوج", { exact: true })).waitFor();
    await shot(name("02-failed"));
    // The notice's own button (the offline banner above it has an icon button with the same name, which checks quietly).
    await visible(button("إعادة المحاولة").filter({ hasText: "إعادة المحاولة" })).click();
    await visible(testId("products-home-skeleton")).waitFor();
    await page.screenshot({ path: path.join(out, name("03-skeleton") + ".png") });
    await visible(testId("products-banner")).waitFor();
    mark("an empty catalogue says so with a refresh; a failed refresh says it failed with a retry; the retry shows the skeleton, then the entry");
    fs.writeFileSync(path.join(out, name("report") + ".json"), JSON.stringify(report, null, 2));
    return;
  }

  if (fixture.state === "pricing") {
    await visible(testId("category-hair")).click();
    await visible(testId("customer-pricing")).click();
    await visible(testId("customer-help")).click();
    await visible(testId("pricing-plan-1")).waitFor();
    assert.equal(await page.locator('[data-testid^="pricing-plan-"]').count(), 3);
    assert.equal(await visible(testId("pricing-plan-1")).getAttribute("aria-checked"), "true");
    await shot(name("help"));
    // The rates roll to the chosen plan's like a fuel pump's counter: read in the page itself, a frame at a time.
    await page.waitForTimeout(900);
    const rate = () => visible(testId("pricing-rate-0")).inputValue(), before = await rate();
    await page.evaluate(() => {
      const box = document.querySelector('[data-testid="pricing-rate-0"]').parentElement;
      const read = () => [...box.querySelectorAll('[aria-hidden="true"] div')].map((one) => one.style.transform).filter(Boolean).join(" ");
      window.pumpFrames = [read()];
      const started = performance.now();
      const next = () => { window.pumpFrames.push(read()); if (performance.now() - started < 4000) requestAnimationFrame(next); };
      requestAnimationFrame(next);
    });
    await visible(testId("pricing-plan-2")).click();
    await page.waitForTimeout(1200);
    const seen = [...new Set(await page.evaluate(() => window.pumpFrames))];
    assert.notEqual(await rate(), before, "another plan, another rate");
    assert.ok(seen[0].includes("translateY"), "the counter stands in the field");
    if (reduced) assert.ok(seen.length <= 3, `reduced motion changes it at once: ${seen.length} positions`);
    else assert.ok(seen.length > 3, `the wheels pass through positions between: ${seen.length}`);
    const shown = await visible(testId("pricing-rate-0")).evaluate((field) => {
      const frame = field.parentElement.getBoundingClientRect(), middle = frame.top + frame.height / 2;
      return [...field.parentElement.querySelectorAll('[aria-hidden="true"] div')].filter((one) => !one.children.length && /^[0-9]$/.test(one.textContent))
        .filter((one) => { const at = one.getBoundingClientRect(); return at.top < middle && at.bottom > middle; }).map((one) => one.textContent).join("");
    });
    assert.equal(shown, await rate(), "and land on the field's own figure");
    await visible(testId("pricing-save")).waitFor();
    assert.match(await visible(testId("pricing-summary")).innerText(), /سيتغيّر سعر/);
    const input=visible(testId("pricing-rate-0"));
    const original=await rate();
    await input.fill("13");
    await input.blur();
    const custom=visible(testId("pricing-plan-custom"));
    assert.equal(await custom.getAttribute("aria-checked"),"true");
    await visible(testId("pricing-plan-2")).click();
    assert.equal(await rate(),original);
    await custom.click();
    assert.equal(await rate(),"13");
    await shot(name("custom"));
    await visible(testId("pricing-apply")).click();
    await visible(testId("pin-inspect")).waitFor();
    await shot(name("pinned"));
    await visible(testId("pin-inspect")).click();
    await visible(testId("pin-item-h5")).click();
    assert.equal(await visible(testId("pin-item-h5")).getAttribute("aria-checked"),"true");
    await shot(name("review"));
    await visible(testId("pin-review")).click();
    await visible(testId("pin-release")).click();
    await visible(testId("pin-done")).waitFor();
    await shot(name("receipt"));
    await visible(testId("pin-done")).click();
    await visible(testId("customer-pricing")).click();
    await visible(testId("customer-undo")).waitFor();
    await shot(name("applied"));
    await visible(testId("customer-undo-now")).click();
    await visible(testId("customer-prices")).waitFor();
    await visible(testId("customer-prices")).click();
    await visible(testId("pricing-list")).waitFor();
    await shot(name("prices"));
    mark("one screen of three plans, one apply, an undo from the row, and the list of what waits for a price");
    return;
  }

  // 1. The composition and its markers (the Plus mark's one-time introduction is answered first: it is not this screen).
  await visible(testId("products-banner")).waitFor();
  const intro = testId("portal-intro");
  if (await intro.count()) { await intro.getByRole("button", { name: "لاحقاً", exact: true }).click(); await intro.waitFor({ state: "detached" }); }
  await page.waitForTimeout(reduced ? 300 : 900);
  await shot(name("01-entry"));
  if (fixture.state === "large") {
    const mounted = page.locator('[role="button"][aria-label^="عناية "]');
    const bound = async () => {
      await page.waitForTimeout(550);
      // Deliberately include the hidden gallery. A zero-height list mounts all 638.
      const n = await mounted.count();
      assert.ok(n > 0 && n < 120, `expected only nearby cards, found ${n}`);
      return n;
    };
    await mounted.first().waitFor({ state: "attached" });
    const start = await bound();
    await require("./products-entry.cjs").openAllProducts(page);
    const list = await bound();
    await visible(button("رجوع")).click();
    await visible(testId("category-strip")).waitFor();
    mark(`638 products, mounted cards at entry/list/return: ${start}/${list}/${await bound()}`);
    return;
  }
  const nav = await box(testId("bottom-navigation"));
  const band = await box(testId("products-band"));
  const pill = await box(testId("products-search"));
  const banner = await box(testId("products-banner"));
  const circles = await box(testId("category-circles"));
  const title = await box(testId("section-title"));
  const cards = await page.locator('[data-testid^="shop-card-"]').filter({ visible: true }).evaluateAll((nodes) => nodes.slice(0, 2).map((node) => {
    const rect = node.getBoundingClientRect();
    const picture = node.firstElementChild.firstElementChild.getBoundingClientRect();
    const add = node.querySelector('[data-testid="shop-add"]').getBoundingClientRect();
    return { card: { y: rect.top, bottom: rect.bottom, x: rect.left, width: rect.width }, picture: { y: picture.top, height: picture.height, width: picture.width }, add: { y: add.top, bottom: add.bottom } };
  }));
  const pct = (y) => Math.round((y / viewport.height) * 1000) / 10;
  report.geometry = {
    bandBottom: pct(band.y + band.height), pill: [pct(pill.y), pct(pill.y + pill.height)], banner: [pct(banner.y), pct(banner.y + banner.height)],
    bannerRatio: Math.round((banner.width / banner.height) * 100) / 100, bannerMargin: Math.round(banner.x), circles: [pct(circles.y), pct(circles.y + circles.height)],
    sectionTitle: pct(title.y + title.height / 2), firstPictures: pct(cards[0].picture.y), pictureRatio: Math.round((cards[0].picture.width / cards[0].picture.height) * 100) / 100,
    cardBottom: pct(cards[0].card.bottom), addButtons: cards.map((card) => [pct(card.add.y), pct(card.add.bottom)]), bottomBar: pct(nav.y),
    pixels: { band, pill, banner, circles, title, cards, nav },
  };
  console.log("products-home geometry:", JSON.stringify(report.geometry, (key, value) => (key === "pixels" ? undefined : value)));
  assert.equal(cards.length >= (viewport.width < 340 || larger ? 1 : 2), true, "the grid's first row is drawn");
  if (viewport.width === 390 && viewport.height === 844 && !larger) {
    assert.ok(banner.y >= band.y && banner.y + banner.height < circles.y, "the banner sits between the bar and the circles");
    assert.ok(circles.y + circles.height <= nav.y, "the circles are on screen before scrolling");
    const tools = await box(testId("customer-pricing"));
    assert.ok(tools.y >= band.y + band.height - 1 && tools.y + tools.height <= banner.y + 1);
    assert.ok(banner.height <= 130, "the campaign leaves room for prices");
    assert.equal(await visible(testId("sale-gallery")).getAttribute("aria-selected"), "true");
    assert.equal(await visible(testId("sale-fast")).getAttribute("aria-selected"), "false");
    for (const card of cards) assert.ok(card.picture.y < nav.y && card.add.bottom <= card.card.bottom + 1);
    mark(`390 × 844: banner ${report.geometry.banner.join("→")}%, pictures ${report.geometry.firstPictures}%, bottom bar ${report.geometry.bottomBar}%; customer tools and first product pictures above the bar`);
  }

  if (!fixture.real) await reviewRails({ page, shot, name, fixture, visible, button, heading, testId, box, mark });

  if (fixture.real || process.env.PRODUCTS_HOME_TOUR === "1") {
    await walkthrough({ page, shot, name, fixture, reduced, visible, button, heading, testId });
    fs.writeFileSync(path.join(out, name("report") + ".json"), JSON.stringify(report, null, 2));
    return;
  }

  // 2. Choosing a category: the row stays, the ring moves, the grid follows; a fast run settles on the last.
  const circle = (id) => visible(testId(`category-${id}`));
  const shown = () => page.locator('[data-testid^="shop-card-"]').filter({ visible: true }).evaluateAll((nodes) => nodes.map((node) => node.dataset.testid.replace("shop-card-", "")));
  // On a short window the row is below the fold: it is brought on screen first (the click would scroll it otherwise).
  await circle("hair").scrollIntoViewIfNeeded();

  await circle("hair").click();
  if (!reduced) {
    for (const at of [40, 110, 200]) { await page.waitForTimeout(at === 40 ? 40 : at - (at === 110 ? 40 : 110)); await page.screenshot({ path: path.join(out, name(`02-choose-${at}ms`) + ".png") }); }
  }
  await page.waitForTimeout(260);
  assert.equal(await circle("hair").getAttribute("aria-selected"), "true");
  const afterCategory = await box(testId("category-circles"));
  assert.ok(afterCategory.y >= band.y + band.height - 1 && afterCategory.y < nav.y, "the selected circle remains within reach");
  assert.equal(await visible(testId("products-banner")).count(), 0, "the campaign yields to a chosen category");
  assert.equal(await visible(testId("section-title")).textContent(), "العناية بالشعر");
  for (const id of await shown()) assert.ok(fixture.full.products.find((item) => item.id === id).category_id === "hair");
  await shot(name("03-category"));
  await circle("skin").click(); await circle("slim").click(); await circle("teeth").click();
  await page.waitForTimeout(400);
  assert.equal(await circle("teeth").getAttribute("aria-selected"), "true");
  assert.equal(await circle("hair").getAttribute("aria-selected"), "false");
  assert.deepEqual(await shown(), ["h7"], "a fast run of choices settles on the last one");
  await circle("teeth").click();
  await page.waitForTimeout(300);
  assert.equal(await visible(testId("section-title")).textContent(), "مختارات الشتاء", "the chosen one again shows the whole entry (the administration's collection)");
  mark("a category takes the ring and aria-selected without moving the row; the grid holds it alone; three fast choices settle on the last; the chosen one again clears it");

  // 3. The search: products in the whole catalogue at the entry, with the matching categories as chips above them.
  const field = visible(testId("products-search"));
  assert.equal(await field.getAttribute("placeholder"), "ابحثي عن منتج أو علامة تجارية");
  // The field is inside the brand bar, right under its logo row (owner, 6 December 2026).
  const barBox = await box(testId("products-band"));
  const fieldBox = await box(field);
  assert.ok(fieldBox.y > barBox.y && fieldBox.y + fieldBox.height <= barBox.y + barBox.height, "the search sits inside the brand bar");
  await field.fill("فيتامين");
  await page.waitForTimeout(300);
  // «فيتامين د3» is outside the winter collection the entry shows: the search looks past it.
  // (The list may draw its cells out of order in the page; what matters is which products are found.)
  assert.deepEqual((await shown()).sort(), ["h3", "h8"], "the entry's search finds products in the whole catalogue");
  assert.equal(await visible(testId("section-title")).textContent(), "نتائج البحث");
  assert.equal(await visible(testId("products-banner")).count(), 0, "the banner steps aside for the results");
  assert.equal(await visible(testId("category-circles")).count(), 0, "the circles step aside for the results");
  // Focus is drawn by the pill's own border (the gold accent), never by the browser's square outline inside it, and it
  // shows against the band round the pill (3:1 at least against the band's lower colour).
  const focus = await field.evaluate((input) => {
    let pill = input.parentElement; while (pill && parseFloat(getComputedStyle(pill).borderTopWidth) === 0) pill = pill.parentElement;
    let band = pill?.parentElement;
    while (band && getComputedStyle(band).backgroundColor === "rgba(0, 0, 0, 0)") band = band.parentElement;
    const stops = band ? getComputedStyle(band).backgroundImage.match(/rgba?\([^)]*\)/g) : null;
    return { outline: getComputedStyle(input).outlineWidth, border: pill && getComputedStyle(pill).borderTopColor, band: stops ? stops[stops.length - 1] : band && getComputedStyle(band).backgroundColor };
  });
  assert.equal(focus.outline, "0px", "no browser outline inside the search pill");
  assert.ok(focus.border && focus.border !== "rgba(0, 0, 0, 0)", `the focused pill draws its border (${focus.border})`);
  const luminance = (css) => {
    const [r, g, b] = css.match(/[\d.]+/g).slice(0, 3).map((v) => { const c = Number(v) / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  assert.ok(focus.band, "the band's colours are found");
  const [light, dark] = [luminance(focus.border), luminance(focus.band)].sort((a, b) => b - a);
  const ratio = (light + 0.05) / (dark + 0.05);
  assert.ok(ratio >= 3, `the focus edge shows on the band (${ratio.toFixed(1)}:1, ${focus.border} on ${focus.band})`);
  await shot(name("04-search-products"));
  await field.fill("لا يوجد مثله");
  await page.getByText("لا منتج يطابق «لا يوجد مثله»", { exact: true }).waitFor();
  await field.fill("العنايه");
  await visible(testId("category-matches")).waitFor();
  const careShown = await shown();
  assert.ok(careShown.length > 0 && careShown.every((id) => ["skin", "hair", "teeth"].includes(fixture.full.products.find((item) => item.id === id).category_id)),
    "a category's name finds its products");
  await shot(name("04b-search-categories"));
  const skin = fixture.full.products.filter((item) => item.category_id === "skin").length;
  // The count agrees with its number («منتج واحد»، «منتجان»، «4 منتجات»، «11 منتجاً»).
  const counted = skin === 1 ? "منتج واحد" : skin === 2 ? "منتجان" : `${skin} ${skin % 100 >= 3 && skin % 100 <= 10 ? "منتجات" : "منتجاً"}`;
  await visible(button(`العناية بالبشرة، ${counted}`)).click();
  assert.equal(await field.inputValue(), "", "choosing a found category empties the field");
  assert.equal(await circle("skin").getAttribute("aria-selected"), "true");
  assert.equal(await field.getAttribute("placeholder"), "ابحثي في العناية بالبشرة");
  await field.fill("الترطيب");
  await page.waitForTimeout(300);
  assert.deepEqual(await shown(), ["h4"], "inside a category the search narrows its products");
  await field.fill("لا شيء هنا");
  await page.getByText("لا نتائج لـ«لا شيء هنا» في العناية بالبشرة", { exact: true }).waitFor();
  await shot(name("05-search-none"));
  await visible(button("مسح البحث")).click();
  await page.waitForTimeout(300);
  assert.equal(await field.inputValue(), "");
  mark("the search, inside the brand bar, finds products in the whole catalogue at the entry (matching categories as chips), narrows a category's products inside it, and an empty result offers to clear");

  // 4. The rail, directory, «عرض الكل», the banner.
  await page.waitForTimeout(250);
  assert.equal(await testId("category-more").count(), 0);
  const strip = visible(testId("category-strip"));
  const last = circle("food");
  await strip.evaluate(node => { node.scrollLeft = 0; });
  await page.waitForTimeout(120);
  assert.equal(await circle("skin").getAttribute("aria-selected"), "true", "swiping alone does not change products");
  await last.click();
  await page.waitForTimeout(300);
  assert.equal(await last.getAttribute("aria-selected"), "true");
  assert.equal(await testId("category-gold-halo").filter({ visible: true }).count(), 1);
  assert.equal(await last.getByTestId("category-gold-halo").count(), 1);
  await last.click();
  await require("./products-entry.cjs").openDirectory(page);
  await page.getByRole("radiogroup", { name: "طريقة عرض التصنيفات", exact: true }).waitFor();
  await shot(name("06-directory"));
  await visible(button("رجوع")).click();
  await visible(testId("see-all")).click();
  await page.locator('input[aria-label="بحث"]').filter({ visible: true }).first().waitFor();
  assert.equal(await visible(page.getByRole("button", { name: "مختارات الشتاء" })).count(), 1);
  await shot(name("07-see-all"));
  await visible(button("رجوع")).click();
  await visible(testId("products-banner")).click();
  await page.getByText("عناية دافئة للبشرة والشعر في البرد").filter({ visible: true }).first().waitFor();
  await visible(button("رجوع")).click();
  mark("The catalogue menu opens the directory, «عرض الكل» the full list with its filters, the banner exactly its collection");

  // 5. Adding with a quantity and a profit; the flight; the count; a second confirm; a cancel; a card scrolled away.
  const count = async () => { const node = visible(testId("cart-count")); return (await node.count()) ? Number(await node.textContent()) : 0; };
  const addOn = (id) => visible(page.locator(`[data-testid="shop-card-${id}"] [data-testid="shop-add"]`));
  await addOn("h4").click();
  // How much of the card's picture is on screen (between the bar and the bottom navigation) when it was pressed: under
  // half, as on a phone turned sideways where a card is taller than the list, the cart pulses without a flight.
  const inSight = (card) => page.evaluate((id) => {
    const visibleNode = (selector) => [...document.querySelectorAll(selector)].find((node) => getComputedStyle(node).visibility !== "hidden" && node.getBoundingClientRect().height > 0);
    const drawn = visibleNode(`[data-testid="${id}"]`);
    if (!drawn) return 0;
    const picture = drawn.firstElementChild.firstElementChild.getBoundingClientRect();
    const top = visibleNode('[data-testid="products-band"]').getBoundingClientRect().bottom;
    const bottom = visibleNode('[data-testid="bottom-navigation"]').getBoundingClientRect().top;
    return Math.max(0, Math.min(picture.bottom, bottom) - Math.max(picture.top, top)) / picture.height;
  }, card);
  const shownPart = await inSight("shop-card-h4");
  await heading("الكمية والربح").waitFor();
  await button("زيادة الكمية").click(); await button("زيادة الكمية").click();
  await page.getByRole("textbox", { name: "ربحك لكل قطعة (ل.س)" }).fill("5000");
  await page.waitForTimeout(200);
  await shot(name("08-quick-sheet"));
  const confirm = button("أضيفي إلى السلة");
  await confirm.click();
  await confirm.click({ timeout: 300 }).catch(() => undefined);
  await page.getByTestId("profit-discard").click();
  await heading("الكمية والربح").waitFor({ state: "hidden" });
  if (!reduced && shownPart >= 0.5) {
    await testId("cart-flight").waitFor({ timeout: 2000 });
    await page.screenshot({ path: path.join(out, name("09-flight") + ".png") });
    mark("after the save the sheet closes and the card's picture flies into the cart");
  } else {
    await page.waitForTimeout(150);
    assert.equal(await testId("cart-flight").count(), 0, reduced ? "reduced motion: no flight" : `a picture ${Math.round(shownPart * 100)}% on screen: the pulse alone`);
  }
  await page.waitForTimeout(600);
  assert.equal(await count(), 3, "the count is the saved quantity (3), once");
  await visible(button("تعديل في السلة: كريم الترطيب العميق")).waitFor();
  await shot(name("10-added"));
  await addOn("h2").click();
  await heading("الكمية والربح").waitFor();
  await visible(button("إغلاق")).click();
  await heading("الكمية والربح").waitFor({ state: "hidden" });
  assert.equal(await count(), 3, "a cancelled sheet keeps the count");
  mark("quantity 3 with a profit: the count reads 3 after one save even when confirmed twice, the card reads «تعديل في السلة»; a cancel keeps it");
  // A card scrolled away while the sheet is open: the cart pulses, nothing flies from off screen.
  const list = 'const list = [...document.querySelectorAll("div")].find((node) => node.scrollHeight > node.clientHeight + 40 && getComputedStyle(node).overflowY !== "visible" && node.offsetParent && node.querySelector(\'[data-testid^="shop-card-"]\'));';
  await circle("skin").click();
  await page.waitForTimeout(300);
  // The highest card of the category not yet in the cart. The list reuses its rows, so the first one in the page may stand in the
  // second row, which the end of a short list leaves on screen.
  const fresh = await page.evaluate(() => [...document.querySelectorAll('[data-testid^="shop-card-"]')]
    .filter((card) => getComputedStyle(card).visibility !== "hidden" && card.getBoundingClientRect().height > 0 && card.querySelector('[aria-label^="أضيفي للسلة: "]'))
    .sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)[0].dataset.testid);
  await addOn(fresh.replace("shop-card-", "")).click();
  await heading("الكمية والربح").waitFor();
  // The list draws its last rows while it is scrolled, so one jump may stop with the card still in sight, and then it does fly.
  let left = 1;
  for (const until = Date.now() + 5000; left >= 0.5 && Date.now() < until;) {
    await page.evaluate(`(() => { ${list} if (list) list.scrollTop = list.scrollHeight; })()`);
    await page.waitForTimeout(200);
    left = await inSight(fresh);
  }
  assert.ok(left < 0.5, `the card is scrolled away before it is added (${Math.round(left * 100)}% on screen)`);
  await confirm.click();
  await heading("الكمية والربح").waitFor({ state: "hidden" });
  await page.waitForTimeout(150);
  report.offscreenFlight = await testId("cart-flight").count();
  await page.waitForTimeout(500);
  assert.equal(await count(), 4);
  assert.equal(report.offscreenFlight, 0, "a card scrolled away gets the pulse alone");
  mark("a card scrolled away while the sheet was open: the count follows (4) and only the cart pulses");
  await page.evaluate(`(() => { ${list} if (list) list.scrollTop = 0; })()`);

  // 6. A product and back: the category and the place stay. The heart changes the favourite only.
  const scroller = () => page.evaluate(`(() => { ${list} return list ? Math.round(list.scrollTop) : -1; })()`);
  await page.evaluate(`(() => { ${list} if (list) list.scrollTop = 220; })()`);
  // Playwright scrolls a control into view before it clicks; when the card sits partly below the fold (card heights
  // follow when the font and pictures arrive) that scroll moves the list after the place was read (220 → 415 on CI).
  // Bring the product into view first, let the list report that scroll, then read the place she leaves.
  const product = visible(page.getByRole("button", { name: "كريم الترطيب العميق", exact: true }));
  await product.scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  const before = await scroller();
  await product.click();
  await heading("تفاصيل المنتج").waitFor();
  await visible(button("رجوع")).click();
  await visible(testId("products-band")).waitFor();
  await page.waitForTimeout(400);
  assert.equal(await circle("skin").getAttribute("aria-selected"), "true", "the category is kept after a product");
  report.place = { before, after: await scroller() };
  assert.ok(Math.abs(report.place.after - report.place.before) <= 2, `the list is where she left it (${report.place.before} → ${report.place.after})`);
  const heart = visible(page.locator('[data-testid="shop-card-h4"] [data-testid="shop-heart"]'));
  await heart.click();
  await page.waitForTimeout(300);
  assert.equal(await heading("تفاصيل المنتج").count(), 0, "the heart does not open the product");
  assert.equal(await heart.getAttribute("aria-selected"), "true");
  await heart.click();
  mark("a product and back keeps the category and the list's place; the heart only changes the favourite");
  await shot(name("11-back"));

  fs.writeFileSync(path.join(out, name("report") + ".json"), JSON.stringify(report, null, 2));
}

/** R. The automatic rankings: the two rails, their tags and «عرض الكل», the product page, a compact row. */
async function reviewRails({ page, shot, name, fixture, visible, button, heading, testId, box, mark }) {
  const ranked = fixture.full.products.filter((item) => item.popular_rank).sort((a, b) => a.popular_rank - b.popular_rank).map((item) => item.id);
  const newest = fixture.full.products.filter((item) => item.fresh).map((item) => item.id);
  const railIds = (key) => page.locator(`[data-testid="rail-${key}"] [data-testid^="shop-card-"]`).evaluateAll((nodes) => nodes.map((node) => node.dataset.testid.replace("shop-card-", "")));
  // The far cards are mounted as she scrolls, not on entry.
  for (const [key, ids] of [["new", newest], ["popular", ranked]]) {
    const rail = visible(testId("rail-" + key));
    const edge = end => rail.evaluate((node, end) => {
      const scroller = [...node.querySelectorAll("div")].find(el => el.scrollWidth > el.clientWidth && /scroll|auto/.test(getComputedStyle(el).overflowX));
      if (scroller) scroller.scrollLeft = end ? 0 : scroller.scrollWidth;
    }, end);
    await edge(true);
    await rail.getByTestId("shop-card-" + ids.at(-1)).waitFor();
    await edge(false);
  }
  assert.deepEqual(await railIds("new"), newest.slice(0, 10), "«وصل حديثاً» holds the new products in catalogue order");
  assert.deepEqual(await railIds("popular"), ranked.slice(0, 10), "«الأكثر طلباً» holds the ranked products by place");
  assert.equal(await visible(testId("rail-title-new")).textContent(), "وصل حديثاً");
  assert.equal(await visible(testId("rail-title-popular")).textContent(), "الأكثر طلباً");
  // Right to left: the first product of a rail is at its right edge.
  const [first, second] = await page.locator('[data-testid="rail-popular"] [data-testid^="shop-card-"]').evaluateAll((nodes) => nodes.slice(0, 2).map((node) => node.getBoundingClientRect().left));
  assert.ok(first > second, `the rail starts at the right (${first} > ${second})`);
  // Above the grid, under the circles.
  const circles = await box(testId("category-circles"));
  const rail = await box(testId("rail-new"));
  const section = await box(testId("section-title"));
  assert.ok(rail.y >= circles.y + circles.height - 1 && rail.y < section.y, "the rails sit between the circles and the grid's title");
  // A rail's card leaves out the tag its title already says; the other ranking still shows.
  const tagsOf = (scope, id) => page.locator(`${scope} [data-testid="shop-card-${id}"] [data-testid^="tag-"]`).evaluateAll((nodes) => nodes.map((node) => node.dataset.testid));
  assert.deepEqual(await tagsOf('[data-testid="rail-new"]', "h6"), ["tag-popular"], "in «وصل حديثاً» a best seller keeps its gold tag only");
  assert.deepEqual(await tagsOf('[data-testid="rail-popular"]', "h6"), ["tag-new"], "in «الأكثر طلباً» a new product keeps «جديد» only");
  assert.deepEqual(await tagsOf('[data-testid="rail-popular"]', "h1"), [], "the first best seller needs no tag in its own rail");
  // In the grid the third best seller shows its place, and its name for a screen reader says it.
  assert.deepEqual(await tagsOf("", "h5").then((tags) => [...new Set(tags)]), ["tag-popular"]);
  await visible(page.getByRole("button", { name: "شامبو الأعشاب للشعر الجاف، الأكثر طلباً، المرتبة الثالثة", exact: true })).waitFor();
  // Both rails in view for the record.
  await visible(testId("rail-popular")).evaluate((node) => node.scrollIntoView({ block: "end" }));
  await page.waitForTimeout(250);
  await shot(name("01b-rails"));
  const windowShown = await page.locator('[data-testid="rail-new"]').getByText("آخر 30 يوماً", { exact: true }).filter({ visible: true }).count();
  mark(`both rails above the grid, right to left, each card without its rail's tag; the window ${windowShown ? "named" : "in the title's label (one column)"}`);

  // «عرض الكل» of each rail opens the full list in its sort, first the rail's first product.
  for (const [key, label, top] of [["popular", "الأكثر طلباً", ranked[0]], ["new", "الأحدث", newest[0]]]) {
    await visible(testId(`see-all-${key}`)).click();
    await page.locator('input[aria-label="بحث"]').filter({ visible: true }).first().waitFor();
    await visible(testId("catalogue-sort")).waitFor();
    assert.equal(await visible(testId("catalogue-sort")).textContent(), label, `the list opens sorted by «${label}»`);
    const order = await page.evaluate(() => [...document.querySelectorAll('[role="button"][aria-label]')].filter((node) => getComputedStyle(node).visibility !== "hidden" && node.getBoundingClientRect().height > 0)
      .map((node) => node.getAttribute("aria-label")));
    const topName = fixture.full.products.find((item) => item.id === top).name;
    const firstProduct = order.find((labelText) => fixture.full.products.some((item) => labelText.startsWith(item.name)));
    assert.ok(firstProduct?.startsWith(topName), `the first product listed is the rail's first (${firstProduct})`);
    if (key === "popular") await shot(name("01c-see-all-popular"));
    await visible(button("رجوع")).click();
    await visible(testId("rail-popular")).waitFor();
  }
  mark("«عرض الكل» of «الأكثر طلباً» and «وصل حديثاً» opens the full list in its sort, the rail's first product first");

  // The product page shows both tags.
  const both = fixture.full.products.find((item) => item.id === "h6");
  await visible(page.locator('[data-testid="rail-new"] [data-testid="shop-card-h6"]').getByRole("button", { name: new RegExp(`^${both.name}`) })).click();
  await heading("تفاصيل المنتج").waitFor().catch(() => undefined);
  await visible(page.getByText(both.name, { exact: true })).waitFor();
  assert.equal(await page.locator('[data-testid="tag-popular"]').filter({ visible: true }).count(), 1, "the page shows the gold tag");
  assert.equal(await page.locator('[data-testid="tag-new"]').filter({ visible: true }).count(), 1, "and «جديد»");
  await shot(name("01d-product-tags"));
  await visible(button("رجوع")).click();
  await visible(testId("rail-popular")).waitFor();
  mark("the product page shows both tags of a new best seller");

  // A category steps the rails aside; clearing it brings them back.
  const firstCategory = fixture.full.categories[0].id;
  await visible(testId(`category-${firstCategory}`)).click();
  await page.waitForTimeout(300);
  assert.equal(await page.locator('[data-testid="rail-new"]').filter({ visible: true }).count(), 0, "a category steps the rails aside");
  await visible(testId(`category-${firstCategory}`)).click();
  await visible(testId("rail-new")).waitFor();
  mark("a category steps the rails aside and clearing it brings them back");

  // A compact list row (the full list in «قائمة»): one tag, the best seller's, and the row is no taller than an untagged one.
  await visible(testId("see-all-popular")).click();
  await page.locator('input[aria-label="بحث"]').filter({ visible: true }).first().waitFor();
  await visible(button("عرض القائمة")).click();
  await page.waitForTimeout(300);
  // Each row is brought into view before it is read (the list draws only the rows near the screen).
  // A larger type size can push the untagged product outside FlashList's
  // mounted window. Scroll the actual viewport until its row exists.
  const seekRow = async (productName, direction) => {
    const item = visible(page.getByRole("button", { name: new RegExp(`^${productName}`) }));
    for (let i = 0; i < 16 && !await item.count(); i++) {
      const moved = await page.evaluate(direction => {
        const viewport = [...document.querySelectorAll("div")].find(el => el.clientHeight > 0 &&
          getComputedStyle(el).visibility !== "hidden" && /auto|scroll/.test(getComputedStyle(el).overflowY) &&
          el.scrollHeight > el.clientHeight + 20 && el.querySelector('[role="button"][aria-label^="إضافة سريعة"]'));
        if (!viewport) return false;
        const previous = viewport.scrollTop;
        viewport.scrollTop += direction * viewport.clientHeight * 0.7;
        return previous !== viewport.scrollTop;
      }, direction);
      await page.waitForTimeout(180);
      if (!moved) break;
    }
    await item.scrollIntoViewIfNeeded();
  };
  const rowFacts = async (productName) => {
    await seekRow(productName, 1);
    await page.waitForTimeout(150);
    return page.evaluate((wanted) => {
      const open = [...document.querySelectorAll('[role="button"][aria-label]')].find((node) => getComputedStyle(node).visibility !== "hidden" && node.getBoundingClientRect().height > 0 && node.getAttribute("aria-label").startsWith(wanted));
      if (!open) return null;
      const row = open.parentElement;
      return { height: Math.round(row.getBoundingClientRect().height), tags: [...row.querySelectorAll('[data-testid^="tag-"]')].map((node) => node.dataset.testid) };
    }, productName);
  };
  const rows = [await rowFacts("واقي الشمس SPF 50"), await rowFacts("زيت الأرغان المغربي النقي")];
  await seekRow("واقي الشمس SPF 50", -1);
  assert.ok(rows[0] && rows[1], "both rows are drawn");
  assert.deepEqual(rows[0].tags, ["tag-popular"], "a compact row shows one tag, the best seller's");
  assert.ok(rows[0].height <= rows[1].height + 1, `a tagged row is no taller (${rows[0].height} vs ${rows[1].height})`);
  await shot(name("01e-list-tags"));
  await visible(button("عرض الشبكة")).click();
  await visible(button("رجوع")).click();
  await visible(testId("rail-popular")).waitFor();
  mark(`a compact row shows the best seller's tag alone and stays ${rows[0].height}px high, as an untagged row`);
  // Back to the top of the entry, where the steps after this one start. (On the web export any scroll of the list, even
  // the browser clamping it when a search makes the content shorter, blurs the search field: keyboardDismissMode.)
  await page.evaluate(() => {
    const list = [...document.querySelectorAll("div")].find((node) => node.scrollHeight > node.clientHeight + 40 && getComputedStyle(node).overflowY !== "visible"
      && node.offsetParent && node.querySelector('[data-testid^="shop-card-"]'));
    if (list) list.scrollTop = 0;
  });
  await page.waitForTimeout(200);
}

/** The paced walk for the recording (PRODUCTS_HOME_TOUR=1) and the pass over a real catalogue (PRODUCTS_HOME_CATALOG): open
 *  «المنتجات», choose a category, add a product with a quantity and a profit, watch it fly to the cart and the count change,
 *  open a product and come back to the same place. It asserts only what holds for any catalogue. */
async function walkthrough({ page, shot, name, fixture, reduced, visible, button, heading, testId }) {
  const tour = process.env.PRODUCTS_HOME_TOUR === "1";
  const pause = (ms) => page.waitForTimeout(tour ? ms : Math.min(ms, 400));
  const counts = new Map();
  for (const item of fixture.full.products) counts.set(item.category_id, (counts.get(item.category_id) ?? 0) + 1);
  const shownCategories = fixture.full.categories.slice(0, 4);
  const filled = shownCategories.filter((category) => counts.get(category.id)).sort((a, b) => counts.get(b.id) - counts.get(a.id));
  const first = filled[0];
  assert.ok(first, "one of the first four categories holds products");
  const other = shownCategories.find((category) => category.id !== first.id);
  // In the tour the entry is entered again from the home tab, so the recording opens on «المنتجات» being pressed.
  if (tour) {
    await page.getByRole("tab", { name: "الرئيسية", exact: true }).click();
    await pause(1200);
    await page.getByRole("tab", { name: "المنتجات", exact: true }).click();
    await visible(testId("products-banner")).waitFor();
    await pause(1600);
  }
  const circle = (id) => visible(testId(`category-${id}`));
  if (other) {
    await circle(other.id).click();
    await pause(1100);
  }
  await circle(first.id).click();
  await pause(1300);
  assert.equal(await circle(first.id).getAttribute("aria-selected"), "true");
  await shot(name("w1-category"));
  const card = visible(page.locator('[data-testid^="shop-card-"]'));
  const id = (await card.getAttribute("data-testid")).replace("shop-card-", "");
  const product = fixture.full.products.find((item) => item.id === id);
  const count = async () => { const node = visible(testId("cart-count")); return (await node.count()) ? Number(await node.textContent()) : 0; };
  const before = await count();
  await visible(page.locator(`[data-testid="shop-card-${id}"] [data-testid="shop-add"]`)).click();
  await heading("الكمية والربح").waitFor();
  await pause(900);
  const more = button("زيادة الكمية");
  const quantity = Math.min(3, product.max_order_qty ?? 10);
  for (let i = 1; i < quantity; i++) { await more.click(); await pause(450); }
  const profit = page.getByRole("textbox", { name: "ربحك لكل قطعة (ل.س)" });
  const cap = Number(product.max_profit) || 0;
  const amount = String(Math.max(0, Math.min(cap > 1000 ? 5000 : cap, cap)) || 0);
  if (tour) { await profit.click(); await profit.fill(""); await profit.pressSequentially(amount, { delay: 160 }); } else await profit.fill(amount);
  await pause(1000);
  await shot(name("w2-quick-sheet"));
  await button("أضيفي إلى السلة").click();
  await page.getByTestId("profit-discard").click();
  await heading("الكمية والربح").waitFor({ state: "hidden" });
  if (!reduced) await testId("cart-flight").waitFor({ timeout: 2000 });
  await pause(1600);
  assert.equal(await count(), before + quantity, `the count grows by the saved quantity (${quantity})`);
  await visible(button(`تعديل في السلة: ${product.name}`)).waitFor();
  await shot(name("w3-added"));
  // A product and back: the same category and the same place.
  await visible(page.getByRole("button", { name: product.name, exact: true })).click();
  await heading("تفاصيل المنتج").waitFor();
  await pause(1500);
  await visible(button("رجوع")).click();
  await visible(testId("products-band")).waitFor();
  await pause(1400);
  assert.equal(await circle(first.id).getAttribute("aria-selected"), "true", "the category is kept after a product");
  await shot(name("w4-back"));
  console.log("products-home:", `walkthrough on ${fixture.real ? "the real catalogue" : "the fixture"}: ${first.name} → ${product.name} × ${quantity}, profit ${amount}; the count ${before} → ${before + quantity}; back on the same category`);
}

module.exports = { createProductsHomeFixture, runProductsHomeReview };
