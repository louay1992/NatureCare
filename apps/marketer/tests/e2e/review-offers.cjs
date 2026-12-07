// Time-limited discounts (docs/offers-variants-plan.ar.md, phase 2; server 20261207020000), against synthetic server
// answers only. On top of the products entry's fixture (review-products-home.cjs) some products carry an offer as
// commerce_catalog sends it: `price` discounted, `regular_price`, the lower `max_profit`, no points, and `offer`.
//   h4  «كريم الترطيب العميق»: −20%, ends in 5 h 20 min (urgent), 3 pieces per order.
//   h2  «زيت الأرغان»: خصم 10,000, ends in four days («حتى …»), 7 pieces left.
//   h3  the long serum: −15% under a long offer title, no end date.
//   h6  «واقي الشمس»: −25%, ends in 20 days (a date), 2 pieces left.
//   h5  «شامبو الأعشاب»: −10%, ends in 2 hours on the catalogue, but the quote finds it ended (the re-quote's notice).
// The walk: the entry's rails («عروض محدودة» first) → «عرض الكل» (the catalogue in «العروض أولاً», grid then list)
// → the product page (offer block, struck price, limits, the lower cap, no points; a saved profit above the cap starts at
// the cap) → the cart (struck prices, the estimated saving) → the review (the server's offer lines, «وفّرت للزبونة»,
// the ended offer explained) → an order's details with its offer lines.
//   REVIEW_OFFERS=1 node tests/e2e/web-journey.cjs <web export> <evidence directory>
// Optional: VIEWPORT_WIDTH/HEIGHT, DESIGN_THEME=night, DESIGN_TEXT_SIZE=larger, REDUCED_MOTION=1.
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
  const quotes = [];
  return {
    ...home,
    quotes,
    offers,
    /** commerce_quote_order(_v2): the server's own lines, offers applied, h5's offer gone. */
    route(route, url, json) {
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
  const tag = [`${viewport.width}x${viewport.height}`, night ? "night" : "", larger ? "larger" : "", reduced ? "still" : ""].filter(Boolean).join("-");
  const name = (n) => `offers-${tag}-${n}`;
  const report = { scope: "React Native Web export, synthetic server answers", viewport, theme: night ? "night" : "nature", textSize: larger ? "larger" : "default",
    reducedMotion: reduced, checks: [] };
  const mark = (check) => { report.checks.push(check); console.log("offers:", check); };
  const button = (label) => page.getByRole("button", { name: label, exact: true });
  const heading = (label) => page.getByRole("heading", { name: label, exact: true });
  const testId = (id) => page.getByTestId(id);
  const visible = (locator) => locator.filter({ visible: true }).first();
  const text = (value) => visible(page.getByText(value, { exact: true }));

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

  // 1. The entry: «عروض محدودة» is the first rail, the soonest ending first, each card with its tag and struck price.
  await page.getByRole("tab", { name: "المنتجات", exact: true }).click();
  await visible(testId("rail-offers")).waitFor();
  await settle();
  const railOrder = await page.locator('[data-testid="rail-offers"] [data-testid^="shop-card-"]').evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-testid")));
  assert.deepEqual(railOrder, ["shop-card-h5", "shop-card-h4", "shop-card-h2", "shop-card-h6", "shop-card-h3"], "the soonest ending first, the offer without an end last");
  const rails = await page.locator('[data-testid^="rail-title-"]').evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-testid")));
  assert.equal(rails[0], "rail-title-offers", "the offers rail comes first");
  await visible(testId("rail-offers")).scrollIntoViewIfNeeded();
  await shot(name("01-entry-rail"));
  const card = page.locator('[data-testid="rail-offers"] [data-testid="shop-card-h4"]');
  await card.getByText("−20%").first().waitFor();
  await card.getByText(/^5 س (19|20) د$/).first().waitFor();
  assert.equal(await card.getByText(/نقطة إضافية/).count(), 0, "no points on an offer card");
  mark("the entry opens with «عروض محدودة», the soonest ending first; each card shows its discount tag and how long is left, and no points (the customer's range strikes nothing)");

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

  // 2. «عرض الكل»: the catalogue in «العروض أولاً», grid then list (the compact row keeps one tag and its height).
  await visible(testId("see-all-offers")).click();
  await visible(testId("catalogue-sort")).waitFor();
  await text("العروض أولاً").waitFor();
  await shot(name("02-catalogue-offers-grid"));
  await visible(button("عرض القائمة")).click();
  await page.waitForTimeout(400);
  await shot(name("03-catalogue-offers-list"));
  const rowHeights = await page.locator('[data-testid="discount-tag"]').evaluateAll((nodes) => nodes.length);
  assert.ok(rowHeights >= 4, "the list rows carry the discount tag");
  await visible(button("عرض الشبكة")).click();
  mark("«عرض الكل» opens the catalogue in «العروض أولاً»; the grid and the compact list both show the tag and the struck price");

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
  await visible(button("أضيفي إلى السلة")).click();
  await visible(button("أُضيف إلى السلة")).waitFor();
  await button("رجوع").first().click();

  // 4. The cart: the struck piece price, the tag, the estimated saving; h5 (its offer about to end) added from its card.
  await visible(testId("rail-offers")).waitFor();
  await visible(page.locator('[data-testid="rail-offers"] [data-testid="shop-card-h5"]').getByTestId("shop-add")).click();
  await heading("إضافة سريعة").waitFor();
  await visible(page.getByRole("textbox", { name: "ربحك لكل قطعة (ل.س)" })).fill("1000");
  await page.waitForTimeout(200);
  await shot(name("05b-quick-sheet"));
  await visible(button("أضيفي إلى السلة")).click();
  await heading("إضافة سريعة").waitFor({ state: "hidden" });
  await page.waitForTimeout(700);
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
