// Time-limited discounts (docs/offers-variants-plan.ar.md, phase 2; server 20261207020000), against synthetic server
// answers only. On top of the products entry's fixture (review-products-home.cjs) some products carry an offer as
// commerce_catalog sends it: `price` discounted, `regular_price`, the lower `max_profit`, no points, and `offer`.
//   h4  «كريم الترطيب العميق»: −20%, ends in 5 h 20 min (urgent), 3 pieces per order.
//   h2  «زيت الأرغان»: خصم 10,000, ends in four days («حتى …»), 7 pieces left.
//   h3  the long serum: −15% under a long offer title, no end date.
//   h6  «واقي الشمس»: −25%, ends in 20 days (a date), 2 pieces left.
//   h5  «شامبو الأعشاب»: −10%, ends in 2 hours on the catalogue, but the quote finds it ended (the re-quote's notice).
// The walk: the home's matching rail (navigation, favourite and quick add) → the entry's rails («عروض محدودة» first) → «عرض الكل» (active offers only, grid then list)
// → the product page (offer block, struck price, limits, the lower cap, no points; a saved profit above the cap starts at
// the cap) → the cart (struck prices, the estimated saving) → the review (the server's offer lines, «وفّرت للزبونة»,
// the ended offer explained) → an order's details with its offer lines.
//   REVIEW_OFFERS=1 node tests/e2e/web-journey.cjs <web export> <evidence directory>
// Optional: VIEWPORT_WIDTH/HEIGHT, DESIGN_THEME=night, DESIGN_TEXT_SIZE=larger, REDUCED_MOTION=1.
// OFFERS_HOME_STATE=expired|dual|reprice|additional.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

function createOffersFixture(catalog, orders, savedProfit) {
  const home = require("./review-products-home.cjs").createProductsHomeFixture(catalog);
  const at = (minutes) => new Date(Date.now() + minutes * 60000).toISOString();
  const deal = (id, title, type, value, ends, extra = {}) => ({ id, kind: "discount", title, description: "", discount_type: type, discount_value: value,
    starts_at: at(-24 * 60), ends_at: ends, max_per_order: null, remaining: null, ...extra });
  const offers = {
    h4: deal("of-winter", "عرض الشتاء", "percent", 20, at(5 * 60 + 20), { max_per_order: 3, description: "خصم على الترطيب العميق طوال أيام البرد." }),
    h2: deal("of-argan", "أسبوع الأرغان", "amount", 10000, at(4 * 24 * 60), { remaining: 7 }),
    h3: deal("of-season", "عرض نهاية الموسم على منتجات العناية بالبشرة الباهتة والبقع", "percent", 15, null),
    h6: deal("of-sun", "صيف مبكر", "percent", 25, at(20 * 24 * 60), { remaining: 2 }),
    h5: deal("of-hair", "عرض الشعر", "percent", 10, at(120)),
  };
  /** The server stops h5's offer between the catalogue and the quote. */
  const endedAtQuote = new Set(["h5"]);
  const regular = new Map();
  for (const product of home.full.products) {
    const offer = offers[product.id];
    if (!offer) continue;
    const base = product.price;
    const price = offer.discount_type === "percent" ? Math.round(base * (1 - offer.discount_value / 100)) : base - offer.discount_value;
    regular.set(product.id, { price: base, max_profit: product.max_profit });
    Object.assign(product, { regular_price: base, price, max_profit: Math.trunc(price * 0.2), marketer_points: 0, point_campaigns: [], offer });
  }
  // A saved profit above the offer's lower cap (h4: cap 8,320 at 41,600): the field starts at the cap and says why.
  savedProfit.h4 = 12000;
  // An order sold with two offer lines and one without (marketer_order_history).
  const line = (name, qty, unit, profit, offer, regularUnit) => ({ product_id: name, name, qty, unit_price: unit, profit, points_per_unit: offer ? 0 : 3,
    offer: offer ? { id: offer.id, kind: "discount", role: "discount", title: offer.title, discount_type: offer.discount_type, discount_value: offer.discount_value,
      ends_at: offer.ends_at, regular_unit_price: regularUnit, regular_price: regularUnit - profit } : null });
  orders.unshift({ ...orders[0], id: "o-offer", order_no: 210, status: "assigned", customer_name: "ريما", created_at: at(-90),
    items: [line("كريم الترطيب العميق", 2, 43600, 2000, offers.h4, 54000), line("زيت الأرغان المغربي النقي", 1, 37000, 2000, offers.h2, 47000),
      line("معجون أسنان بالأعشاب", 1, 20000, 2000, null)],
    items_total: 144200, delivery_fee: 5000, total: 149200 });
  const limitedState = process.env.OFFERS_HOME_STATE || "";
  let repriceGate;
  if (limitedState === "expired") for (const offer of Object.values(offers)) offer.ends_at = at(-1);
  if (limitedState === "dual") {
    for (const [id, offer] of Object.entries(offers)) offer.ends_at = at(id === "h4" ? 2 : -1);
    home.full.products.find((product) => product.id === "h4").free_offer = {
      id: "home-dual-bundle", kind: "bundle", title: "قطعة وقطعة هدية", description: "", buy_qty: 1, get_qty: 1,
      gift_product_id: null, gift_name: "", starts_at: at(-5), ends_at: at(1), max_per_order: null, remaining: null, unit_price: 52000,
    };
  }
  const gift = (id, ends) => ({ id, kind: "bundle", title: "قطعة وقطعة هدية", buy_qty: 1, get_qty: 1, ends_at: ends, unit_price: 52000 });
  if (limitedState === "reprice" || limitedState === "additional") {
    for (const product of home.full.products) {
      if (!product.offer) continue;
      if (limitedState === "reprice" && ["h4", "h5"].includes(product.id)) {
        product.offer.ends_at = at(product.id === "h4" ? 2 : 4);
        continue;
      }
      Object.assign(product, regular.get(product.id));
      delete product.offer;
      delete product.regular_price;
    }
  }
  if (limitedState === "reprice") {
    savedProfit.h4 = 0;
    home.full.products.find((product) => product.id === "h4").free_offer = gift("reprice-gift", at(6));
  }
  if (limitedState === "additional") {
    const half = home.full.products.find((product) => product.id === "h6");
    const delivery = home.full.products.find((product) => product.id === "h8");
    const family = home.full.products.find((product) => product.id === "h4");
    half.deal_offer = { id: "half", kind: "multibuy", title: "نصف السعر", buy_qty: 1, get_qty: 1, discount_value: 50, ends_at: at(2) };
    delivery.delivery_offer = { id: "delivery", title: "توصيل مجاني", ends_at: at(3) };
    family.options = [{ ...family, id: "family-option", option_value: "كبير", available: true, free_offer: gift("option-gift", at(4)) }];
    family.family = { id: "family", name: family.name, option_name: "الحجم" };
  }
  const quotes = [];
  return {
    ...home,
    limitedState,
    quotes,
    offers,
    holdPrice() {
      let release;
      repriceGate = new Promise((resolve) => { release = resolve; });
      return () => {
        const product = home.full.products.find((item) => item.id === "h4");
        Object.assign(product, regular.get(product.id));
        delete product.offer;
        delete product.regular_price;
        release();
      };
    },
    /** commerce_quote_order(_v2): the server's own lines, offers applied, h5's offer gone. */
    route(route, url, json) {
      if (repriceGate && url.pathname.endsWith("/commerce_catalog")) {
        void repriceGate.then(() => json(catalog));
        return true;
      }
      if (!/\/commerce_quote_order(_v2)?$/.test(url.pathname)) return false;
      const body = JSON.parse(route.request().postData());
      const items = body.p_items.map((item) => {
        const product = home.full.products.find((entry) => entry.id === item.product_id);
        const base = regular.get(product.id);
        const ended = endedAtQuote.has(product.id);
        const price = ended ? base.price : product.price;
        const offer = !ended && product.offer;
        return { product_id: product.id, name: product.name, qty: item.qty, price, unit_price: price + item.profit, profit: item.profit,
          offer: offer ? { id: offer.id, kind: "discount", role: "discount", title: offer.title, discount_type: offer.discount_type, discount_value: offer.discount_value,
            ends_at: offer.ends_at, regular_unit_price: base.price + item.profit, regular_price: base.price } : null };
      });
      const total = items.reduce((sum, item) => sum + item.unit_price * item.qty, 0);
      quotes.push(items);
      json({ revision: "rev-offers-" + quotes.length, items_total: total, delivery_fee: 5000, total: total + 5000, items });
      return true;
    },
  };
}

async function runOffersReview({ page, shot, out, fixture }) {
  const reduced = process.env.REDUCED_MOTION === "1";
  const night = process.env.DESIGN_THEME === "night";
  const larger = process.env.DESIGN_TEXT_SIZE === "larger";
  const viewport = page.viewportSize() ?? { width: 390, height: 800 };
  const tag = [`${viewport.width}x${viewport.height}`, night ? "night" : "", larger ? "larger" : "", reduced ? "still" : "", fixture.limitedState].filter(Boolean).join("-");
  const name = (n) => `offers-${tag}-${n}`;
  const report = { scope: "React Native Web export, synthetic server answers", viewport, theme: night ? "night" : "nature", textSize: larger ? "larger" : "default",
    reducedMotion: reduced, checks: [] };
  const mark = (check) => { report.checks.push(check); console.log("offers:", check); };
  const button = (label) => page.getByRole("button", { name: label, exact: true });
  const heading = (label) => page.getByRole("heading", { name: label, exact: true });
  const testId = (id) => page.getByTestId(id);
  const visible = (locator) => locator.filter({ visible: true }).first();
  const text = (value) => visible(page.getByText(value, { exact: true }));
  const showActiveList = async (control) => {
    await control.click();
    await heading("العروض السارية").waitFor();
    await page.waitForURL((url) => url.searchParams.get("s") === "products:offers");
    await text("العروض أولاً").waitFor();
  };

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

  // The page in the shots, not what floats over it: the Plus mark's one-time introduction is answered, and the toast
  // «اعتُمدت التغييرات» after a preference is let go.
  const settle = async () => {
    const intro = testId("portal-intro");
    if (await intro.count()) { await intro.getByRole("button", { name: "لاحقاً", exact: true }).click(); await intro.waitFor({ state: "detached" }); }
    await page.getByText("اعتُمدت التغييرات", { exact: true }).waitFor({ state: "hidden", timeout: 8000 }).catch(() => {});
  };

  // 0. The main home shows the same offers after the work cards and before categories. Its actions reuse the same
  // product, favourites and cart; both tabs stay mounted, so scope selectors to this new entry point.
  await page.getByRole("tab", { name: "الرئيسية", exact: true }).click();
  await heading("تسوّقي حسب الصنف").waitFor();
  await settle();
  if (fixture.limitedState === "expired") {
    assert.equal(await testId("home-limited-offers").count(), 0, "no empty section when every offer has ended");
    await shot(name("00-home-no-live-offers"));
    await page.getByRole("tab", { name: "المنتجات", exact: true }).click();
    await testId("products-band").waitFor();
    assert.equal(await testId("rail-offers").count(), 0, "the products entry applies the same live-offer rule");
    mark("both home and products hide the limited-offers rail when every offer has ended; categories and products remain available");
    fs.writeFileSync(path.join(out, name("report") + ".json"), JSON.stringify(report, null, 2));
    return;
  }
  const homeRail = testId("home-rail-offers");
  if (fixture.limitedState === "additional") {
    const cards = [["h6", "deal-tag"], ["h8", "delivery-tag"], ["h4", "free-offer-tag"]];
    for (const [id, tag] of cards) await homeRail.getByTestId(`shop-card-${id}`).getByTestId(tag).waitFor();
    await page.getByRole("tab", { name: "المنتجات", exact: true }).click();
    const productsRail = testId("rail-offers");
    for (const [id, tag] of cards) await productsRail.getByTestId(`shop-card-${id}`).getByTestId(tag).waitFor();
    await page.clock.fastForward(140_000);
    await productsRail.getByTestId("shop-card-h6").waitFor({ state: "detached" });
    await productsRail.getByTestId("shop-card-h8").waitFor();
    await productsRail.getByTestId("shop-card-h4").waitFor();
    mark("half-price, free delivery and the gift of an available option appear in both rails and the half-price offer expires independently");
    return;
  }
  if (fixture.limitedState === "reprice") {
    const card = homeRail.getByTestId("shop-card-h4");
    await card.getByTestId("discount-tag").waitFor();
    await showActiveList(testId("home-see-all-offers"));
    const search = visible(page.getByRole("textbox", { name: "بحث", exact: true }));
    await search.fill("معجون أسنان بالأعشاب");
    await text("لا توجد عروض مطابقة").waitFor();
    await button("مسح فلاتر البحث").click();
    await text("2 منتج").waitFor();
    const creamTile = visible(testId("catalog-card-h4"));
    const cream = creamTile.getByRole("button", { name: /^كريم الترطيب العميق،/ }).first();
    const shampoo = visible(page.getByRole("button", { name: /^شامبو الأعشاب للشعر الجاف،/ }));
    const creamBeforeShampoo = async () => cream.evaluate((node) => {
      const other = [...document.querySelectorAll('[role="button"]')].find((item) =>
        item.getClientRects().length && item.getAttribute("aria-label")?.startsWith("شامبو الأعشاب للشعر الجاف،"));
      return Boolean(other && (node.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING));
    });
    assert.ok(await creamBeforeShampoo(), "the sooner offer is initially first");
    const release = fixture.holdPrice();
    try {
      const request = page.waitForRequest((req) => req.url().endsWith("/commerce_catalog"));
      await page.clock.fastForward(150_000);
      await request;
      await cream.getByTestId("offer-price-refresh").waitFor();
      await creamTile.getByTestId("free-offer-tag").waitFor();
      assert.equal(await creamTile.getByTestId("discount-tag").count(), 0);
      assert.doesNotMatch(await creamTile.innerText(), /41,600|49,920/);
      assert.equal(await creamBeforeShampoo(), false, "the still-valid gift ends later than the shampoo discount");
      await cream.click();
      await heading("كريم الترطيب العميق").waitFor();
      await button("تحديث السعر").waitFor();
    } finally { release(); }
    await button("تحديث السعر").waitFor({ state: "detached" });
    await visible(testId("product-name")).waitFor();
    await visible(page.getByText(/52,000/)).waitFor();
    await button("رجوع").first().click();
    await creamTile.getByTestId("free-offer-tag").waitFor();
    assert.match(await creamTile.innerText(), /52,000/);
    assert.doesNotMatch(await creamTile.innerText(), /41,600|49,920/);
    await page.clock.fastForward(105_000);
    await shampoo.waitFor({ state: "hidden" });
    await creamTile.getByTestId("free-offer-tag").waitFor();
    await text("1 منتج").waitFor();
    await page.clock.fastForward(120_000);
    await text("لا توجد عروض سارية حالياً").waitFor();
    await button("تحديث العروض").waitFor();
    await heading("العروض السارية").waitFor();
    await text("0 منتج").waitFor();
    await shot(name("active-offers-empty"));
    mark("the active list stays scoped after clearing search, keeps a live gift while its price refreshes, removes ended offers and explains an empty list");
    return;
  }
  if (fixture.limitedState === "dual") {
    const dualCard = homeRail.getByTestId("shop-card-h4");
    await dualCard.getByTestId("free-offer-tag").waitFor();
    await dualCard.getByTestId("discount-tag").waitFor();
    // Both tabs keep their cards mounted. Let the gift end while products is visible and home has no expiry timer:
    // the visible rail refreshes on its timer, and revisiting home must also re-evaluate the memoized card's badges.
    await page.getByRole("tab", { name: "المنتجات", exact: true }).click();
    const productsDualCard = testId("rail-offers").getByTestId("shop-card-h4");
    await productsDualCard.getByTestId("free-offer-tag").waitFor();
    await productsDualCard.getByTestId("discount-tag").waitFor();
    await page.clock.fastForward(90_000);
    await productsDualCard.getByTestId("free-offer-tag").waitFor({ state: "detached" });
    await productsDualCard.getByTestId("discount-tag").waitFor();
    await page.getByRole("tab", { name: "الرئيسية", exact: true }).click();
    await dualCard.getByTestId("free-offer-tag").waitFor({ state: "detached" });
    await dualCard.getByTestId("discount-tag").waitFor();
    assert.equal(await homeRail.getByTestId("shop-card-h4").count(), 1, "the revisited home keeps the product while its discount remains live");
    await page.clock.fastForward(60_000);
    await testId("home-limited-offers").waitFor({ state: "detached" });
    await page.getByRole("tab", { name: "المنتجات", exact: true }).click();
    await testId("products-band").waitFor();
    assert.equal(await testId("rail-offers").count(), 0, "a hidden tab also drops expired offers when revisited");
    mark("the visible products rail drops an expired gift badge; revisiting the mounted home also drops it while keeping the live discount; the last offer removes the rail in both tabs");
    fs.writeFileSync(path.join(out, name("report") + ".json"), JSON.stringify(report, null, 2));
    return;
  }
  // Visit products first to leave its cards mounted; they must never become the home card's cart-flight source.
  await page.getByRole("tab", { name: "المنتجات", exact: true }).click();
  await visible(testId("rail-offers")).waitFor();
  await page.getByRole("tab", { name: "الرئيسية", exact: true }).click();
  const expectedOffers = ["shop-card-h5", "shop-card-h4", "shop-card-h2", "shop-card-h6", "shop-card-h3"];
  await homeRail.waitFor();
  assert.deepEqual(await homeRail.locator('[data-testid^="shop-card-"]').evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-testid"))), expectedOffers);
  const beforeCategories = await homeRail.evaluate((node) => {
    const heading = [...document.querySelectorAll('[role="heading"]')].find((item) => item.textContent === "تسوّقي حسب الصنف");
    return !!heading && !!(node.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING);
  });
  assert.equal(beforeCategories, true, "offers are before category browsing, after the home stage");
  await homeRail.scrollIntoViewIfNeeded();
  if (viewport.width === 320 && larger) {
    await page.waitForFunction(() => {
      const rail = document.querySelector('[data-testid="home-rail-offers"]');
      const portal = document.querySelector('[data-testid="portal-logo"]');
      if (!rail || !portal?.getClientRects().length) return false;
      const mark = portal.getBoundingClientRect();
      return [...rail.querySelectorAll('[data-testid="shop-add"]')].every((add) => {
        const box = add.getBoundingClientRect();
        return box.right <= 0 || box.left >= innerWidth || box.bottom <= mark.top || box.top >= mark.bottom
          || box.right <= mark.left || box.left >= mark.right;
      });
    });
    mark("the floating Plus logo leaves the visible offer add buttons clear on a narrow screen");
  }
  await shot(name("00-home-offers"));
  const homeCard = homeRail.getByTestId("shop-card-h4");
  await homeCard.getByRole("button").first().click();
  await visible(testId("offer-panel")).waitFor();
  await text("عرض الشتاء").waitFor();
  await button("رجوع").first().click();
  await homeRail.waitFor();
  await homeCard.getByRole("button", { name: "إضافة كريم الترطيب العميق إلى المفضلة", exact: true }).click();
  await homeCard.getByRole("button", { name: "إزالة كريم الترطيب العميق من المفضلة", exact: true }).waitFor();
  const homeAddCard = homeRail.getByTestId("shop-card-h5");
  await homeAddCard.scrollIntoViewIfNeeded();
  await homeAddCard.getByTestId("shop-add").click();
  await heading("الكمية والربح").waitFor();
  await visible(page.getByRole("textbox", { name: "ربحك لكل قطعة (ل.س)" })).fill("1000");
  // Clicking the add button can scroll a tall card's picture out of a landscape viewport. Measure after that scroll,
  // against the home ScrollView (not its horizontal rail), using landFromCard's half-picture visibility threshold.
  const shownPart = await homeAddCard.evaluate((node) => {
    const picture = node.firstElementChild.firstElementChild.getBoundingClientRect();
    let scroll = node.parentElement;
    while (scroll && !/^(auto|scroll)$/.test(getComputedStyle(scroll).overflowY)) scroll = scroll.parentElement;
    if (!scroll || picture.width <= 0 || picture.height <= 0) throw new Error("home card picture or vertical viewport is missing");
    const viewport = scroll.getBoundingClientRect();
    if (picture.right < viewport.left || picture.left > viewport.right) return 0;
    return Math.max(0, Math.min(picture.bottom, viewport.bottom) - Math.max(picture.top, viewport.top)) / picture.height;
  });
  report.homeQuickAddShownPart = shownPart;
  if (!reduced && viewport.width === 375 && viewport.height === 812) {
    assert.ok(shownPart >= 0.5, "the portrait journey keeps the home picture visible and must exercise the flight");
  }
  await button("أضيفي إلى السلة").click();
  await page.getByTestId("profit-discard").click();
  await heading("الكمية والربح").waitFor({ state: "hidden" });
  if (!reduced && shownPart >= 0.5) {
    await testId("cart-flight").waitFor({ timeout: 2000 });
    mark("quick add flies from the visible home card even after the products cards were mounted");
  } else {
    await page.waitForTimeout(150);
    assert.equal(await testId("cart-flight").count(), 0, reduced ? "reduced motion: no flight" : `a home picture ${Math.round(shownPart * 100)}% on screen: the pulse alone`);
  }
  await homeAddCard.getByRole("button", { name: "تعديل في السلة: شامبو الأعشاب للشعر الجاف", exact: true }).waitFor();
  assert.equal(Number(await visible(testId("cart-count")).textContent()), 1, "home quick add enters the shared cart once");
  await showActiveList(testId("home-see-all-offers"));
  await text("5 منتج").waitFor();
  await shot(name("00b-home-see-all"));
  mark("home shows the same limited offers, opens the product and returns, shares favourites and quick add with the existing cart, and «عرض الكل» shows only the five live products");

  // 1. The entry: «عروض محدودة» follows «الأكثر طلباً», the soonest ending first, each card with its tag and struck price.
  await page.getByRole("tab", { name: "المنتجات", exact: true }).click();
  await visible(testId("rail-offers")).waitFor();
  await settle();
  const railOrder = await page.locator('[data-testid="rail-offers"] [data-testid^="shop-card-"]').evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-testid")));
  assert.deepEqual(railOrder, ["shop-card-h5", "shop-card-h4", "shop-card-h2", "shop-card-h6", "shop-card-h3"], "the soonest ending first, the offer without an end last");
  const rails = await page.locator('[data-testid^="rail-title-"]').evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-testid")));
  assert.deepEqual(rails.slice(0, 2), ["rail-title-popular", "rail-title-offers"], "the approved gallery opens with best sellers, immediately followed by offers");
  await visible(testId("rail-offers")).scrollIntoViewIfNeeded();
  await shot(name("01-entry-rail"));
  const card = page.locator('[data-testid="rail-offers"] [data-testid="shop-card-h4"]');
  await card.getByRole("button", { name: "إزالة كريم الترطيب العميق من المفضلة", exact: true }).waitFor();
  await page.locator('[data-testid="rail-offers"] [data-testid="shop-card-h5"]').getByTestId("shop-add").filter({ hasText: "تعديل" }).waitFor();
  await card.getByText("−20%").first().waitFor();
  await card.getByText(/^5 س (19|20) د$/).first().waitFor();
  assert.equal(await card.getByText(/نقطة إضافية/).count(), 0, "no points on an offer card");
  mark("the entry shows «عروض محدودة» after best sellers, the soonest ending first; each card shows its discount tag and how long is left, and no points (the customer's range strikes nothing)");

  // The piece price («سعر القطعة + ربحك حتى»): the regular price struck beside every offer's price.
  await page.getByRole("tab", { name: "حسابي", exact: true }).click();
  await button("تفضيلات العرض").click();
  await page.getByRole("radio", { name: "سعر القطعة +\u00A0ربحك\u00A0حتى", exact: true }).click();
  await button("مراجعة التغييرات").click();
  await button("اعتماد التفضيلات").click();
  await heading("تفضيلات العرض").waitFor({ state: "hidden" });
  await page.getByRole("tab", { name: "المنتجات", exact: true }).click();
  await visible(testId("rail-offers")).waitFor();
  await visible(testId("rail-offers")).scrollIntoViewIfNeeded();
  await card.getByTestId("offer-price").first().waitFor();
  await settle();
  await shot(name("01b-entry-rail-piece"));
  mark("with the piece price each offer card strikes its regular price beside the offer's price");

  // 2. «عرض الكل»: open the same active list from Products, in grid and list layouts.
  await showActiveList(visible(testId("see-all-offers")));
  await text("5 منتج").waitFor();
  await shot(name("02-catalogue-offers-grid"));
  await visible(button("عرض القائمة")).click();
  await page.waitForTimeout(400);
  await shot(name("03-catalogue-offers-list"));
  const rowHeights = await page.locator('[data-testid="discount-tag"]').evaluateAll((nodes) => nodes.length);
  assert.ok(rowHeights >= 4, "the list rows carry the discount tag");
  await visible(button("عرض الشبكة")).click();
  mark("«عرض الكل» opens only live offers; the grid and compact list keep the tag and struck price");

  // 3. The product page: the offer block, the struck price, the limit, the lower cap, no points; the saved profit clamped.
  await button("رجوع").first().click();
  await visible(testId("rail-offers")).waitFor();
  await visible(page.locator('[data-testid="rail-offers"] [data-testid="shop-card-h4"]').getByRole("button").first()).click();
  await visible(testId("offer-panel")).waitFor();
  await text("عرض الشتاء").waitFor();
  await visible(testId("product-offer-price")).waitFor();
  await shot(name("04-product-offer"));
  await text("حد العرض: حتى 3 قطع في الطلب الواحد").waitFor();
  await page.mouse.move(viewport.width / 2, viewport.height / 2);
  await page.mouse.wheel(0, Math.round(viewport.height * 0.55));
  await text("لا نقاط على منتجات العروض.").waitFor();
  await visible(testId("profit-clamped")).waitFor();
  assert.equal(await page.getByRole("textbox", { name: "ربحك لكل قطعة (ل.س)" }).first().inputValue(), "8320", "the saved 12,000 starts at the offer's cap");
  await shot(name("05-product-terms"));
  mark("the product page shows the offer's block, the struck price, its per-order limit, the cap at the offer's price and no points; a saved profit above that cap starts at the cap with the reason");
  for (let i = 0; i < 2; i++) await visible(button("زيادة الكمية")).click().catch(() => {});
  await visible(page.getByRole("slider", { name: "الكمية", exact: true })).getByText("3", { exact: true }).waitFor();
  await visible(button("أضيفي إلى السلة")).click();
  await visible(button("أُضيف إلى السلة")).waitFor();
  await button("رجوع").first().click();

  // 4. The cart: h5 was added from home; editing it through the products rail preserves its one piece and profit.
  // The card updates the shared line rather than adding a second copy, while h4 keeps its three pieces.
  await visible(testId("rail-offers")).waitFor();
  await visible(page.locator('[data-testid="rail-offers"] [data-testid="shop-card-h5"]').getByTestId("shop-add")).click();
  await heading("تعديل المنتج في السلة").waitFor();
  await visible(page.getByRole("slider", { name: "الكمية", exact: true })).getByText("1", { exact: true }).waitFor();
  assert.equal(await visible(page.getByRole("textbox", { name: "ربحك لكل قطعة (ل.س)" })).inputValue(), "1000", "the products sheet preserves the home profit");
  await page.waitForTimeout(200);
  await shot(name("05b-quick-sheet"));
  await visible(button("تحديث السلة")).click();
  await heading("تعديل المنتج في السلة").waitFor({ state: "hidden" });
  await page.waitForTimeout(700);
  assert.equal(Number(await visible(testId("cart-count")).textContent()), 4, "updating h5 retains one piece alongside h4 quantity three");
  await visible(page.getByRole("button", { name: /^السلة، \d+ قطعة$/ })).click();
  await visible(testId("cart-savings")).waitFor();
  await shot(name("06-cart"));
  mark("the cart strikes each offer's regular piece price beside its tag and estimates what the customer saves");

  // 5. The review: the server's lines with their offers, «وفّرت للزبونة», and h5's ended offer explained.
  await visible(button("إتمام الطلب")).click();
  await page.fill('input[aria-label="اسم الزبون"]', "نور الهدى");
  await page.fill('input[aria-label="رقم موبايل الزبون"]', "0944555666");
  await button("التالي").click();
  await button("اختاري المحافظة").click();
  await button("دمشق").click();
  await page.getByRole("radio", { name: "المزة", exact: true }).click();
  await page.getByRole("heading", { name: "أين يصل الطلب؟", exact: true }).waitFor({ state: "detached" });
  await page.fill('textarea[aria-label="العنوان التفصيلي"], input[aria-label="العنوان التفصيلي"]', "المزة فيلات غربية");
  await button("مراجعة السعر وأجرة التوصيل").click();
  await visible(testId("quote-savings")).waitFor();
  await text("انتهى عرض «عرض الشعر»؛ عاد السعر العادي.").waitFor();
  assert.equal(await page.getByTestId("quote-offer-line").count(), 1, "one line keeps its offer, the ended one does not");
  const quoted = fixture.quotes.at(-1);
  assert.equal(quoted.find((line) => line.product_id === "h4").qty, 3, "h4 keeps its three pieces through checkout");
  assert.equal(quoted.find((line) => line.product_id === "h5").qty, 1, "h5 is not duplicated between home and products");
  assert.equal(quoted.find((line) => line.product_id === "h5").profit, 1000, "h5 keeps its chosen profit");
  await shot(name("07-review"));
  mark("the review lists the server's lines with each offer's tag and struck unit price, «وفّرت للزبونة» from the quote, and names the offer that ended since the catalogue");

  // 6. An order's details: each offer line with its tag by title and the regular unit price struck.
  await button("رجوع").first().click().catch(() => {});
  await page.getByRole("tab", { name: "طلباتي", exact: true }).click();
  await visible(page.getByRole("button", { name: /^طلب 210،/ })).click();
  await visible(testId("order-offer-line")).waitFor();
  await visible(testId("order-offer-line")).scrollIntoViewIfNeeded();
  assert.equal(await page.getByTestId("order-offer-line").count(), 2, "two offer lines, the third without");
  await shot(name("08-order-details"));
  mark("an order's details show each offer line's tag with its title and the regular unit price struck; a line without an offer shows its usual price");

  fs.writeFileSync(path.join(out, name("report") + ".json"), JSON.stringify(report, null, 2));
}

module.exports = { createOffersFixture, runOffersReview };
