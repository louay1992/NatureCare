// Free-piece offers (phase 5: 1+1, 2+1, a gift; server 20261207050000) and basket-value gifts (phase 6; 20261207060000),
// against synthetic server answers only. On top of the products entry's fixture (review-products-home.cjs):
//   h4 «كريم الترطيب العميق»: 1+1, 3 free pieces per order, 4 left; the paid piece sells normally, at her price.
//   h2 «زيت الأرغان المغربي النقي»: 2+1, ends in two days; the paid piece sells normally, at her price.
//   h7 «معجون أسنان بالأعشاب»: a gift, «تونر ماء الورد» with every two, ends in 6 hours; reaching it opens the gift window
//   (owner, 7 December 2026: «إضافة للسلة» or «تجاهل العرض»).
//   Phase 6 adds two basket tiers: 100,000 (a gift of her choice, «تونر ماء الورد» or «قناع الطين الأخضر») and 250,000 (two
//   «زبدة الشيا للجسم»), counted on the console prices (here 90% of her price) of the lines without an offer, as the
//   server's basket_apply does; an order with an offer is offered no gift and names it (20261208130000). Reaching a tier adds nothing by itself (owner, 7 December 2026; 20261207130000): the
//   quote offers the gifts of every tier reached, and only the gift she picks ({"basket_gift": id}) joins at 0.
// The quote answers like the server: the paid pieces of a bundle at her normal price with her profit (owner, 7 December
// 2026), the product that brings a gift at its own price, the free pieces as their own lines at zero, `offer: false` leaving every offer, and
// (phase 6) `basket` {counted_total, reached, next, gifts, chosen, dropped}, and once she picks a gift the counted lines
// stamped «basket» and the gift last.
//   REVIEW_FREE_OFFERS=1 FREE_OFFERS_PHASE=5|6 node tests/e2e/web-journey.cjs <web export> <evidence directory>
// Optional: VIEWPORT_WIDTH/HEIGHT, DESIGN_THEME=night, DESIGN_TEXT_SIZE=larger, REDUCED_MOTION=1.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const pack = (print, body, cap) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><rect width="200" height="200" fill="#fff"/>
<rect x="80" y="22" width="40" height="30" rx="6" fill="${cap}"/><path d="M52 70q0-22 48-22q48 0 48 22v100q0 14-14 14h-68q-14 0-14-14z" fill="${body}"/>
<rect x="66" y="100" width="68" height="42" rx="6" fill="#fffaf0"/><text x="100" y="128" font-size="17" font-family="sans-serif" font-weight="700" text-anchor="middle" fill="#1d3b29">${print}</text></svg>`;

function createFreeOffersFixture(catalog, orders) {
  const phase = process.env.FREE_OFFERS_PHASE === "6" ? 6 : 5;
  const home = require("./review-products-home.cjs").createProductsHomeFixture(catalog);
  const at = (minutes) => new Date(Date.now() + minutes * 60000).toISOString();
  const products = home.full.products;
  const byId = (id) => products.find((p) => p.id === id);
  const consolePrice = (p) => Math.round((p.price * 0.9) / 100) * 100;
  const free = {
    h4: { id: "fo-cream", kind: "bundle", title: "1+1 كريم الترطيب", description: "قطعة ثانية مجاناً مع كل قطعة طوال أسبوع البرد.", buy_qty: 1, get_qty: 1,
      gift_product_id: null, gift_name: "", starts_at: at(-60), ends_at: null, max_per_order: 3, remaining: 4 },
    h2: { id: "fo-argan", kind: "bundle", title: "عرض الأرغان 2+1", description: "", buy_qty: 2, get_qty: 1, gift_product_id: null, gift_name: "",
      starts_at: at(-60), ends_at: at(2 * 24 * 60), max_per_order: null, remaining: null },
    h7: { id: "fo-paste", kind: "gift", title: "هدية مع المعجون", description: "", buy_qty: 2, get_qty: 1, gift_product_id: "h12", gift_name: "تونر ماء الورد",
      starts_at: at(-60), ends_at: at(6 * 60), max_per_order: null, remaining: null },
  };
  const tiers = phase === 6 ? [
    { id: "bt-100", kind: "basket", title: "هدية 100 ألف", description: "", min_total: 100000, get_qty: 1, gift_product_id: "h12", gift_name: "تونر ماء الورد",
      gift_image: "https://img.test/gift/rose.svg", starts_at: at(-120), ends_at: at(5 * 24 * 60), remaining: 40,
      gifts: [{ product_id: "h12", name: "تونر ماء الورد", image: "https://img.test/gift/rose.svg" },
        { product_id: "h13", name: "قناع الطين الأخضر", image: "https://img.test/gift/clay.svg" }] },
    { id: "bt-250", kind: "basket", title: "هدية 250 ألف", description: "", min_total: 250000, get_qty: 2, gift_product_id: "h15", gift_name: "زبدة الشيا للجسم",
      gift_image: "https://img.test/gift/shea.svg", starts_at: at(-120), ends_at: null, remaining: null,
      gifts: [{ product_id: "h15", name: "زبدة الشيا للجسم", image: "https://img.test/gift/shea.svg" }] },
  ] : [];
  const terms = (o, role, extra = {}) => ({ id: o.id, kind: o.kind, role, title: o.title, buy_qty: o.buy_qty, get_qty: o.get_qty, gift_product_id: o.gift_product_id,
    gift_name: o.gift_name, ends_at: o.ends_at, ...extra });
  const tierLine = (t, role, unit, extra = {}) => ({ id: t.id, kind: "basket", role, title: t.title, min_total: t.min_total, regular_unit_price: unit, ...extra });
  const step = (t) => ({ id: t.id, title: t.title, min_total: t.min_total, get_qty: t.get_qty, gift_product_id: t.gift_product_id, gift_name: t.gift_name });
  const pieces = (o, qty) => Math.min(qty >= o.buy_qty ? Math.floor(qty / o.buy_qty) * o.get_qty : 0, o.max_per_order ?? Infinity, o.remaining ?? Infinity);
  // An order sold with them (marketer_order_history): phase 5 the 2+1 and the gift; phase 6 a basket tier reached.
  const line = (product_id, name, qty, unit_price, profit, offer) => ({ product_id, name, qty, unit_price, profit, points_per_unit: offer?.role === "free" ? 0 : 3, offer });
  if (phase === 5) {
    orders.unshift({ ...orders[0], id: "o-free", order_no: 211, status: "new", customer_name: "ميرا الحسن", created_at: at(-40), assignment_reason: null,
      items: [line("h2", "زيت الأرغان المغربي النقي", 2, 48500, 1500, terms(free.h2, "paid", { regular_unit_price: 48500 })),
        line("h7", "معجون أسنان بالأعشاب", 2, 19000, 1000, terms(free.h7, "trigger", { regular_unit_price: 19000 })),
        line("h5", "شامبو الأعشاب للشعر الجاف", 1, 32000, 2000, null),
        line("h2", "زيت الأرغان المغربي النقي", 1, 0, 0, terms(free.h2, "free", { regular_unit_price: 0, for_product: "h2" })),
        line("h12", "تونر ماء الورد", 1, 0, 0, terms(free.h7, "free", { regular_unit_price: 0, for_product: "h7" }))],
      items_total: 167000, delivery_fee: 5000, total: 172000 });
  } else {
    orders.unshift({ ...orders[0], id: "o-basket", order_no: 212, status: "new", customer_name: "سلمى يوسف", created_at: at(-30), assignment_reason: null,
      items: [line("h1", "كبسولات التنحيف الطبيعية 60 كبسولة", 1, 165700, 4000, tierLine(tiers[0], "basket", 165700)),
        line("h5", "شامبو الأعشاب للشعر الجاف", 2, 32000, 2000, tierLine(tiers[0], "basket", 32000)),
        line("h4", "كريم الترطيب العميق", 1, 54000, 0, terms(free.h4, "paid", { regular_unit_price: 54000 })),
        line("h4", "كريم الترطيب العميق", 1, 0, 0, terms(free.h4, "free", { regular_unit_price: 0, for_product: "h4" })),
        line("h12", "تونر ماء الورد", 1, 0, 0, tierLine(tiers[0], "free", 0, { get_qty: 1, gift_product_id: "h12" }))],
      items_total: 283700, delivery_fee: 5000, total: 288700 });
  }
  const quotes = [], edits = [], personal = [], totals = [];
  /** The server's lines for a cart: offers as basket_apply and quote_order apply them. `personalPrices`: the balance order
   *  sells at the console price with no profit. The basket gift she picked comes as an item {"basket_gift": id}. */
  function price(sent, personalPrices = false) {
    const lines = [], frees = [];
    const pick = sent.find((i) => i.basket_gift)?.basket_gift ?? null;
    const items = sent.filter((i) => i.product_id);
    for (const item of items) {
      const p = byId(item.product_id);
      const base = personalPrices ? consolePrice(p) : p.price;
      const profit = personalPrices ? 0 : Number(item.profit) || 0;
      const o = item.offer === false ? null : free[p.id];
      const n = o ? pieces(o, item.qty) : 0;
      if (o && n > 0 && o.kind === "bundle") {
        lines.push({ product_id: p.id, name: p.name, qty: item.qty, price: base, unit_price: base + profit, profit,
          offer: terms(o, "paid", { regular_unit_price: base + profit }) });
        frees.push({ product_id: p.id, name: p.name, qty: n, price: 0, unit_price: 0, profit: 0, offer: terms(o, "free", { regular_unit_price: 0, for_product: p.id }) });
      } else if (o && n > 0) {
        lines.push({ product_id: p.id, name: p.name, qty: item.qty, price: base, unit_price: base + profit, profit, offer: terms(o, "trigger", { regular_unit_price: base + profit }) });
        frees.push({ product_id: o.gift_product_id, name: o.gift_name, qty: n, price: 0, unit_price: 0, profit: 0, offer: terms(o, "free", { regular_unit_price: 0, for_product: p.id }) });
      } else lines.push({ product_id: p.id, name: p.name, qty: item.qty, price: base, unit_price: base + profit, profit, offer: null });
    }
    let basket;
    // The gift is for baskets of products without offers (owner, 8 December 2026; 20261208130000's gift_blockers): a line
    // with an offer keeps it away, and so does a product with a live offer below its condition or sold without it.
    const blocked = [...new Map([...lines.filter((l) => l.offer).map((l) => l.offer), ...items.map((i) => free[i.product_id]).filter(Boolean)]
      .map((o) => [o.id, { id: o.id, title: o.title }])).values()];
    if (tiers.length && blocked.length) {
      const counted = lines.reduce((sum, l) => sum + consolePrice(byId(l.product_id)) * l.qty, 0);
      basket = { counted_total: counted, reached: null, next: null, gifts: [], chosen: null, dropped: !!pick, blocked };
    } else if (tiers.length) {
      const counted = lines.filter((l) => !l.offer).reduce((sum, l) => sum + consolePrice(byId(l.product_id)) * l.qty, 0);
      const reached = [...tiers].reverse().find((t) => t.min_total <= counted);
      const next = tiers.find((t) => t.min_total > counted);
      // basket_progress: the gifts of every tier reached, each from the highest tier listing it, the highest tier first.
      const seen = new Set();
      const gifts = tiers.filter((t) => t.min_total <= counted).reverse().flatMap((t) => t.gifts.filter((g) => !seen.has(g.product_id) && seen.add(g.product_id))
        .map((g) => ({ tier_id: t.id, title: t.title, min_total: t.min_total, get_qty: t.get_qty, ...g })));
      const chosen = pick ? gifts.find((g) => g.product_id === pick) ?? null : null;
      basket = { counted_total: counted, reached: reached ? step(reached) : null, next: next ? { ...step(next), missing: next.min_total - counted } : null,
        gifts, chosen: chosen?.product_id ?? null, dropped: !!pick && !chosen, blocked: [] };
      if (chosen) {
        const tier = tiers.find((t) => t.id === chosen.tier_id);
        for (const l of lines) if (!l.offer) l.offer = tierLine(tier, "basket", l.unit_price);
        frees.push({ product_id: chosen.product_id, name: chosen.name, qty: tier.get_qty, price: 0, unit_price: 0, profit: 0,
          offer: tierLine(tier, "free", 0, { get_qty: tier.get_qty, gift_product_id: chosen.product_id }) });
      }
    }
    const all = [...lines, ...frees];
    const total = all.reduce((sum, l) => sum + l.unit_price * l.qty, 0);
    return { items: all, items_total: total, ...(basket ? { basket } : {}) };
  }
  return {
    ...home, phase, free, tiers, quotes, edits, personal, totals,
    install(target) {
      home.install(target);
      for (const p of products) if (free[p.id]) p.free_offer = free[p.id];
      if (tiers.length) target.basket_offers = tiers;
    },
    async images(page) {
      await home.images(page);
      await page.route("https://img.test/gift/**", (route) => route.fulfill({ contentType: "image/svg+xml",
        body: route.request().url().includes("shea") ? pack("SHEA", "#e9d8b4", "#2f6b45") : route.request().url().includes("clay") ? pack("CLAY", "#9fc9a8", "#1d3b29")
          : pack("ROSE", "#f2b8c6", "#2f6b45") }));
    },
    route(route, url, json) {
      const body = () => JSON.parse(route.request().postData() || "{}");
      if (/\/commerce_quote_order(_v2)?$/.test(url.pathname)) {
        const input = body();
        quotes.push(input.p_items);
        const q = price(input.p_items);
        totals.push(q.items_total + 5000);
        json({ revision: "rev-free-" + quotes.length, delivery_fee: 5000, total: q.items_total + 5000, ...q });
        return true;
      }
      if (url.pathname.endsWith("/marketer_edit_order")) {
        edits.push(body());
        json({ code: "P0001", message: phase === 5 ? "عرض «عرض الأرغان 2+1» يحتاج قطعه المدفوعة والمجانية معاً؛ أبقِ قطع العرض كاملة أو أزل المنتج كله"
          : "لا تنزل قيمة المنتجات المحسوبة في هدية السلة «هدية 100 ألف» عن حدها (100000.00 بأسعار اللوحة)؛ لإزالة الهدية أزل منتجاتها كلها", details: null, hint: null }, 400);
        return true;
      }
      if (phase === 6 && /\/personal_order_(context|access)$/.test(url.pathname)) {
        json({ enabled: true, role: "marketer", name: "ليلى حسن", phone: "963912345678", available: 2000000, held: 0, offers: [], team_id: "team-1",
          teams: [{ id: "team-1", name: "فريق المزة" }], areas: [{ id: "a1", name: "المزة", province_id: "pr1", delivery_fee: 5000 }],
          products: products.map((p) => ({ id: p.id, name: p.name, description: "", price: consolePrice(p), image: null, max_order_qty: 10 })), basket_offers: tiers });
        return true;
      }
      if (phase === 6 && url.pathname.endsWith("/personal_order_quote")) {
        const input = body();
        personal.push(input.p_items);
        const q = price(input.p_items, true);
        totals.push(q.items_total + 5000);
        json({ revision: "rev-personal-" + personal.length, delivery_fee: 5000, discount: 0, delivery_discount: 0, offer: null, offers_applied: [],
          total: q.items_total + 5000, available: 2000000, remaining: 2000000 - q.items_total - 5000, ...q });
        return true;
      }
      return false;
    },
  };
}

async function runFreeOffersReview({ page, shot, out, fixture }) {
  const reduced = process.env.REDUCED_MOTION === "1";
  const night = process.env.DESIGN_THEME === "night";
  const larger = process.env.DESIGN_TEXT_SIZE === "larger";
  const viewport = page.viewportSize() ?? { width: 390, height: 800 };
  const tag = [`${viewport.width}x${viewport.height}`, night ? "night" : "", larger ? "larger" : "", reduced ? "still" : ""].filter(Boolean).join("-");
  const name = (n) => `free-${fixture.phase}-${tag}-${n}`;
  const report = { scope: "React Native Web export, synthetic server answers", phase: fixture.phase, viewport, theme: night ? "night" : "nature",
    textSize: larger ? "larger" : "default", reducedMotion: reduced, checks: [] };
  const mark = (check) => { report.checks.push(check); console.log(`free-${fixture.phase}:`, check); };
  const button = (label) => page.getByRole("button", { name: label, exact: true });
  const heading = (label) => page.getByRole("heading", { name: label, exact: true });
  const testId = (id) => page.getByTestId(id);
  const visible = (locator) => locator.filter({ visible: true }).first();
  const text = (value) => visible(page.getByText(value, { exact: true }));
  const fits = async (where) => {
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert.ok(wide <= 1, `${where}: the page is ${wide}px wider than the screen`);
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
  // A moment caught mid-motion (the shared shot waits 800ms, past most of it): the arrival or the tier reached.
  const moment = async (n, wait) => {
    await page.waitForTimeout(wait);
    console.log("capture:", n);
    await page.screenshot({ path: path.join(out, n + ".png") });
  };
  const settle = async () => {
    const intro = testId("portal-intro");
    if (await intro.count()) { await intro.getByRole("button", { name: "لاحقاً", exact: true }).click(); await intro.waitFor({ state: "detached" }); }
    await page.getByText("اعتُمدت التغييرات", { exact: true }).waitFor({ state: "hidden", timeout: 8000 }).catch(() => {});
  };
  const products = async () => {
    await page.getByRole("tab", { name: "المنتجات", exact: true }).click();
    await visible(testId("rail-offers")).waitFor();
    await settle();
  };
  const quickAdd = async (rail, id, more = 0) => {
    const card = page.locator(`[data-testid="rail-${rail}"] [data-testid="shop-card-${id}"]`);
    await visible(card).scrollIntoViewIfNeeded();
    await visible(card.getByTestId("shop-add")).click();
    await heading("الكمية والربح").waitFor();
    for (let i = 0; i < more; i++) await visible(button("زيادة الكمية")).click();
    return async () => {
      await visible(button("أضيفي إلى السلة")).click();
      await heading("الكمية والربح").waitFor({ state: "hidden" });
      await page.waitForTimeout(reduced ? 200 : 700);
    };
  };
  const openCart = async () => {
    await visible(page.getByRole("button", { name: /^السلة، \d+ قطعة$/ })).click();
  };
  const checkout = async (first = true) => {
    await visible(button("إتمام الطلب")).click();
    if (first) {
      await page.fill('input[aria-label="اسم الزبون"]', "نور الهدى");
      await page.fill('input[aria-label="رقم موبايل الزبون"]', "0944555666");
    }
    await button("التالي").click();
    if (first) {
      await button("اختاري المحافظة").click();
      await button("دمشق").click();
      await page.getByRole("radio", { name: "المزة", exact: true }).click();
      await page.getByRole("heading", { name: "أين يصل الطلب؟", exact: true }).waitFor({ state: "detached" });
      await page.fill('textarea[aria-label="العنوان التفصيلي"], input[aria-label="العنوان التفصيلي"]', "المزة فيلات غربية");
    }
    await button("مراجعة السعر وأجرة التوصيل").click();
  };

  if (fixture.phase === 5) {
    // 1. The entry: the free offers join «عروض محدودة», each card with «1+1», «2+1» or «هدية».
    await products();
    const rail = page.locator('[data-testid="rail-offers"]');
    for (const id of ["h4", "h2", "h7"]) await rail.locator(`[data-testid="shop-card-${id}"] [data-testid="free-offer-tag"]`).first().waitFor();
    await visible(testId("rail-offers")).scrollIntoViewIfNeeded();
    await shot(name("01-entry-rail")); await fits("entry");
    mark("the free offers join «عروض محدودة» (the gift ending soonest first); each card carries its gold tag «1+1», «2+1» or «هدية»");

    // 2. The product page (2+1): the offer's panel, the hint below the condition, then the free piece arriving.
    await visible(rail.locator('[data-testid="shop-card-h2"]').getByRole("button").first()).click();
    await visible(testId("free-offer-panel")).waitFor();
    await shot(name("02-product-panel")); await fits("product");
    await visible(testId("product-free-hint")).scrollIntoViewIfNeeded();
    await text("أضيفي قطعة لتحصل الزبونة على قطعة مجانية بعرض ⁦2+1⁩").waitFor();
    await shot(name("03-product-hint"));
    await visible(button("زيادة الكمية")).click();
    await visible(testId("product-free-line")).waitFor();
    await moment(name("04a-product-free-arrives"), 140);
    await visible(testId("product-free-line")).scrollIntoViewIfNeeded();
    await shot(name("04b-product-free-settled"));
    await visible(testId("free-normal-sale")).waitFor();
    mark("the product page explains the 2+1 (terms, the end, the paid pieces sold normally with her profit and points, the free piece without), hints below the condition and brings in the free piece with «أُضيفت قطعة مجانية بعرض 2+1»");
    await visible(button("أضيفي إلى السلة")).click();
    await visible(button("أُضيف إلى السلة")).waitFor();
    await button("رجوع").first().click();

    // 3. Quick adds: the 1+1 (one piece brings one free) and the gift (two pieces).
    await visible(testId("rail-offers")).waitFor();
    let add = await quickAdd("offers", "h4");
    await visible(testId("product-free-line")).waitFor();
    await shot(name("05-quick-sheet"));
    await add();
    add = await quickAdd("offers", "h7", 1);
    await add();
    // The gift asks once the card has landed (owner, 7 December 2026): the box opens and the present rises out of it.
    await visible(testId("gift-prompt")).waitFor();
    await moment(name("05b-gift-opening"), reduced ? 0 : 120);
    await text("منتج «معجون أسنان بالأعشاب» الذي أضفتِه للسلة مؤهل للحصول على منتج «تونر ماء الورد» بشكل مجاني.").waitFor();
    await shot(name("05c-gift-prompt")); await fits("gift window");
    await visible(testId("gift-prompt-add")).click();
    await testId("gift-prompt").waitFor({ state: "detached" });
    await text("أُضيفت «تونر ماء الورد» هدية إلى السلة").waitFor();
    mark("adding the product that brings a gift opens the gift window once it has landed: «منتج «…» الذي أضفتِه للسلة مؤهل للحصول على منتج «…» بشكل مجاني», the box opening and the gift's picture rising; «إضافة للسلة» keeps the gift and says so; a 1+1 or 2+1 adds itself without asking");

    // 4. The cart: each line's free pieces, «إزالة العرض» then «إعادة العرض».
    await openCart();
    await visible(testId("cart-free-h4")).waitFor();
    await shot(name("06-cart")); await fits("cart");
    await visible(testId("cart-free-h4-remove")).click();
    await visible(testId("cart-free-h4-removed")).waitFor();
    await visible(testId("cart-free-h4")).scrollIntoViewIfNeeded();
    await shot(name("07-cart-removed"));
    await visible(testId("cart-free-h4-restore")).click();
    await visible(testId("cart-free-h4-line")).waitFor();
    await moment(name("08a-cart-restoring"), 140);
    await shot(name("08b-cart-restored"));
    mark("the cart shows every line's free pieces as their own line tagged «هدية» with its value 0; «إزالة العرض» sells the line at its regular price with her profit and says so; «إعادة العرض» brings the free pieces back with their arrival");
    // The gift asks in the cart too, when a line reaches it again by her hand; «تجاهل العرض», then «تراجع» in the toast.
    await visible(button("إنقاص معجون أسنان بالأعشاب")).click();
    await visible(testId("cart-free-h7-hint")).waitFor();
    assert.equal(await testId("gift-prompt").count(), 0, "below the condition the hint speaks, not the window");
    await visible(button("زيادة معجون أسنان بالأعشاب")).click();
    await visible(testId("gift-prompt")).waitFor();
    await shot(name("08c-cart-gift-prompt"));
    await visible(testId("gift-prompt-ignore")).click();
    await testId("gift-prompt").waitFor({ state: "detached" });
    await visible(testId("cart-free-h7-removed")).waitFor();
    await text("تجاهلتِ عرض الهدية").waitFor();
    await text("يبقى «معجون أسنان بالأعشاب» في السلة بسعره العادي، بلا هدية.").waitFor();
    await visible(testId("cart-free-h7")).scrollIntoViewIfNeeded();
    await shot(name("08d-cart-gift-ignored"));
    await visible(button("تراجع")).click();
    await visible(testId("cart-free-h7-line")).waitFor();
    await page.waitForTimeout(reduced ? 200 : 700);
    assert.equal(await testId("gift-prompt").count(), 0, "bringing the gift back is her choice already: no window");
    mark("in the cart the gift window opens when the line reaches its gift again; «تجاهل العرض» sells the line at its regular price without the gift (the cart says so) and the toast's «تراجع» brings it back without asking again");

    // «توفير الزبونة بالعروض» (owner, 8 December 2026): every free piece at its usual price, once, the same in both screens.
    const figure = async (id) => (await visible(testId(id)).innerText()).replace(/[^0-9٠-٩]/g, "");
    await visible(testId("cart-savings")).scrollIntoViewIfNeeded();
    const estimated = await figure("cart-savings");
    assert.ok(estimated.length > 0 && !/^[0٠]+$/.test(estimated), "the free pieces count in the cart's saving");
    await shot(name("08e-cart-savings"));

    // 5. The review: the server's free lines, the paid pieces at the console price, nothing free sent.
    await checkout();
    await visible(testId("quote-free-lines")).waitFor();
    await visible(testId("quote-savings")).scrollIntoViewIfNeeded();
    assert.equal(await figure("quote-savings"), estimated, "the review's saving is the cart's: the same pieces at the same usual prices");
    await shot(name("09a-review-savings"));
    mark("«توفير الزبونة بالعروض» counts the 1+1 and 2+1 free pieces and the gift at their usual prices, once each, and reads the same in the cart and the review");
    const sent = fixture.quotes.at(-1);
    assert.deepEqual(sent.map((i) => [i.product_id, i.qty, i.offer ?? null]), [["h2", 2, null], ["h4", 1, null], ["h7", 2, null]], "free lines are never sent; the restored offer is sent plain");
    await visible(testId("quote-free-lines")).scrollIntoViewIfNeeded();
    await shot(name("09-review")); await fits("review");
    mark("the review lists the server's lines (the 2+1 and 1+1 paid pieces at the console price, no profit; the product bringing a gift) and the free lines with their messages; the request carries the sold lines only");

    // 6. The order's details, then its edit: the free lines read-only, the condition kept, the server's refusal as is.
    await button("رجوع").first().click().catch(() => {});
    await page.getByRole("tab", { name: "طلباتي", exact: true }).click();
    await visible(page.getByRole("button", { name: /^طلب 211،/ })).click();
    await visible(testId("order-free-line")).waitFor();
    await visible(testId("order-free-line")).scrollIntoViewIfNeeded();
    assert.equal(await page.getByTestId("order-free-line").count(), 2);
    await shot(name("10-order-details")); await fits("order details");
    await button("تعديل الطلب").click();
    await visible(testId("edit-free-lines")).waitFor();
    assert.ok(await button("إنقاص كمية زيت الأرغان المغربي النقي").isDisabled(), "the paid pieces rest at the offer's condition");
    await visible(testId("edit-free-lines")).scrollIntoViewIfNeeded();
    await shot(name("11-edit-free-lines"));
    await button("زيادة كمية شامبو الأعشاب للشعر الجاف").click();
    await button("مراجعة التغييرات").click();
    await button("حفظ التعديل").click();
    await text("عرض «عرض الأرغان 2+1» يحتاج قطعه المدفوعة والمجانية معاً؛ أبقِ قطع العرض كاملة أو أزل المنتج كله").waitFor();
    await shot(name("12-edit-refused"));
    assert.deepEqual(fixture.edits.at(-1).p_items.map((i) => i.product_id), ["h2", "h7", "h5"], "the edit names the sold lines only");
    mark("an order's details show each free line tagged «هدية» with its value 0 and what brought it; the edit keeps them read-only, holds the paid pieces at the condition, sends the sold lines only and shows the server's refusal in its own words");
  } else {
    // 1. The cart before any quote: the tiers from the catalogue, each gift with its picture.
    await products();
    let add = await quickAdd("popular", "h5", 1);
    await add();
    add = await quickAdd("offers", "h4");
    await add();
    await openCart();
    await visible(testId("cart-basket-tiers")).waitFor();
    await visible(testId("cart-basket-tiers")).scrollIntoViewIfNeeded();
    await shot(name("01-cart-tiers")); await fits("cart");
    mark("the cart names the live gift tiers from the catalogue (picture, gift, threshold at the console prices) and that the gift is for orders without offers; the progress waits for the review's quote");

    // 2. The review with the 1+1 cream: an order with an offer is offered no basket gift (owner, 8 December 2026), and the
    //    card says which offer keeps it away.
    await checkout();
    await visible(testId("quote-basket-blocked")).waitFor();
    assert.equal(await visible(testId("quote-basket-blocked-title")).textContent(), "لا هدية سلة مع العروض");
    assert.equal(await visible(testId("quote-basket-blocked-line")).textContent(), "هدية السلة لا تُجمع مع أي عرض آخر، وفي هذا الطلب عرض «1+1 كريم الترطيب».");
    assert.equal(await testId("quote-basket").count(), 0, "no bar toward a gift the order cannot take");
    assert.equal(await testId("basket-gift-offer").count(), 0, "and nothing to pick");
    await visible(testId("quote-basket-blocked")).scrollIntoViewIfNeeded();
    await shot(name("02a-review-blocked")); await fits("review");
    mark("with the 1+1 cream in the order the review shows no gift bar and no gift, only «لا هدية سلة مع العروض» naming «1+1 كريم الترطيب»");

    // Without the cream the review's bar grows to the server's share and says what is missing.
    await button("تعديل البيانات").click();
    await button("رجوع").first().click();
    await button("رجوع").first().click().catch(() => {});
    await openCart().catch(() => {});
    await visible(button("إزالة كريم الترطيب العميق من السلة")).click();
    await page.waitForTimeout(reduced ? 200 : 600);
    await checkout(false);
    await visible(testId("quote-basket")).waitFor();
    assert.equal(await testId("quote-basket-blocked").count(), 0);
    assert.equal((await visible(testId("quote-basket-headline")).textContent()), "بقي 46,000 ل.س للحصول على هدية مجانية مميزة");
    assert.equal(await testId("basket-gift-offer").count(), 0, "below the first tier there is nothing to pick");
    await visible(testId("quote-basket")).scrollIntoViewIfNeeded();
    await shot(name("02b-review-progress")); await fits("review");
    mark("once the cream leaves, the review's bar grows to the counted share (54,000 of 100,000 at the console prices) and says «بقي 46,000 ل.س للحصول على هدية مجانية مميزة»");

    // 3. One more product: the tier reached and celebrated, the suggestion (no gift joins by itself), her pick from the
    //    eligible gifts at 0 with the total unchanged, then «إزالة الهدية» leaving the order as it was.
    await button("تعديل البيانات").click();
    await button("رجوع").first().click();
    await button("رجوع").first().click().catch(() => {});
    await products();
    add = await quickAdd("popular", "h1");
    await add();
    await openCart();
    await checkout(false);
    await visible(testId("quote-basket")).waitFor();
    await visible(testId("quote-basket")).evaluate((el) => el.scrollIntoView({ block: "end" }));
    // While the fill holds at the end, the card says the basket is eligible; then the words toward the next gift.
    if (!reduced) await testId("quote-basket-headline").filter({ hasText: "قيمة السلة مؤهلة للحصول على هدية مجانية مميزة" }).first().waitFor({ timeout: 1500 });
    await moment(name("03a-review-reached-moment"), 260);
    await visible(testId("basket-gift-offer")).waitFor();
    // The words toward the next tier come once the fill sets out again (680ms after it lands).
    await testId("quote-basket-headline").filter({ hasText: "بقي 50,500 ل.س لهدية مجانية أكبر" }).first().waitFor({ timeout: 3000 });
    assert.equal(await testId("quote-basket-gift").count(), 0, "reaching a tier adds no gift by itself");
    assert.ok(fixture.quotes.at(-1).every((i) => !i.basket_gift), "nothing picked yet");
    const total = fixture.totals.at(-1);
    const money = (n) => `${n.toLocaleString("en-US")} ل.س`;
    assert.equal(await visible(testId("basket-gift-offer-title")).textContent(), "قيمة السلة مؤهلة للحصول على هدية مجانية مميزة");
    assert.equal(await visible(testId("basket-gift-offer-line")).textContent(), "اختاري هدية من هديتين، بقيمة 0 ل.س");
    await visible(testId("basket-gift-offer")).scrollIntoViewIfNeeded();
    await shot(name("03b-review-suggestion")); await fits("suggestion");
    mark("reaching the 100,000 tier fills the bar to its gold end and celebrates once, then «قيمة السلة مؤهلة للحصول على هدية مجانية مميزة» suggests «أضيفي هدية» before she confirms; no gift joins by itself");
    await visible(testId("basket-gift-offer-add")).click();
    await heading("اختاري هدية").waitFor();
    await visible(testId("basket-gift-list")).waitFor();
    for (const id of ["h12", "h13"]) await visible(testId(`basket-gift-list-${id}`)).waitFor();
    await shot(name("03c-gift-list")); await fits("gift list");
    await visible(testId("basket-gift-list-h13")).click();
    await heading("اختاري هدية").waitFor({ state: "hidden" });
    await visible(testId("quote-basket-gift")).waitFor();
    assert.deepEqual(fixture.quotes.at(-1).at(-1), { basket_gift: "h13" }, "her pick travels as an item");
    assert.equal(fixture.totals.at(-1), total, "the gift adds nothing to the order's total");
    await text(money(total)).waitFor();
    assert.equal(await visible(testId("basket-gift-offer-line")).textContent(), "هديتك: قناع الطين الأخضر بقيمة 0 ل.س");
    await moment(name("03d-gift-arrives"), reduced ? 0 : 140);
    await visible(testId("basket-gift-offer")).scrollIntoViewIfNeeded();
    await shot(name("03e-gift-added"));
    mark("«أضيفي هدية» opens «اختاري هدية» with the eligible gifts (picture, name, 0 ل.س); her pick closes the sheet, joins the order as its own line tagged «هدية» with its value 0, and the total stays as it was");
    await visible(testId("basket-gift-offer-remove")).click();
    await testId("quote-basket-gift").waitFor({ state: "detached" });
    assert.ok(fixture.quotes.at(-1).every((i) => !i.basket_gift), "removing the gift sends the order without it");
    assert.equal(fixture.totals.at(-1), total, "removing the gift changes no price");
    await visible(testId("basket-gift-offer-add")).waitFor();
    await shot(name("03f-gift-removed"));
    mark("«إزالة الهدية» takes the gift out and leaves the order's price and lines as they were; the suggestion stays");

    // 4. The balance order: the same bar and suggestion from the personal quote, and her pick there.
    await button("تعديل البيانات").click();
    await button("رجوع").first().click();
    await openCart().catch(() => {});
    await visible(button("إتمام الطلب")).click();
    await page.getByRole("switch", { name: "اطلب وادفع من رصيدي" }).click();
    await button("التالي").click();
    await button("مراجعة السعر وأجرة التوصيل").click();
    await visible(testId("balance-basket")).waitFor();
    await visible(testId("balance-basket-gift")).waitFor();
    assert.equal(await testId("quote-basket-gift").count(), 0, "the balance order adds no gift by itself either");
    await visible(testId("balance-basket-gift-add")).click();
    await visible(testId("basket-gift-list-h12")).click();
    await visible(testId("quote-basket-gift")).waitFor();
    assert.deepEqual(fixture.personal.at(-1).at(-1), { basket_gift: "h12" }, "the personal quote carries her pick");
    await visible(testId("balance-basket-gift")).scrollIntoViewIfNeeded();
    await shot(name("04-balance-review"));
    mark("the balance order shows the same bar and suggestion from personal_order_quote, and her pick joins at 0");

    // 5. An order with the basket gift, then its edit.
    await button("تعديل البيانات").click().catch(() => {});
    await button("رجوع").first().click().catch(() => {});
    await page.getByRole("tab", { name: "طلباتي", exact: true }).click();
    await visible(page.getByRole("button", { name: /^طلب 212،/ })).click();
    await visible(testId("order-free-line")).waitFor();
    await visible(page.getByTestId("order-free-line").last()).scrollIntoViewIfNeeded();
    assert.ok(await page.getByTestId("order-free-line").last().getByText("هدية", { exact: true }).count(), "the gift carries the «هدية» tag");
    assert.ok(await page.getByTestId("order-free-line").last().getByText(/^هدية السلة «/).count(), "its note names the basket gift");
    await shot(name("05-order-details")); await fits("order details");
    await button("تعديل الطلب").click();
    await visible(testId("edit-basket-note")).waitFor();
    assert.ok(await testId("edit-free-lines").locator('img[src*="rose.svg"]').count(), "the gift shows its picture from the catalogue's tier");
    await visible(testId("edit-free-lines")).scrollIntoViewIfNeeded();
    await shot(name("06-edit-basket"));
    await button("إنقاص كمية شامبو الأعشاب للشعر الجاف").click();
    await button("مراجعة التغييرات").click();
    await button("حفظ التعديل").click();
    await text("لا تنزل قيمة المنتجات المحسوبة في هدية السلة «هدية 100 ألف» عن حدها (100000.00 بأسعار اللوحة)؛ لإزالة الهدية أزل منتجاتها كلها").waitFor();
    await shot(name("07-edit-refused"));
    assert.ok(fixture.edits.at(-1).p_items.every((i) => i.product_id !== "h12"), "the gift is never named");
    mark("an order's details show the counted lines «ضمن هدية السلة» and the gift tagged «هدية» at 0 with «هدية السلة» under it; the edit keeps the gift read-only with the tier's rule and shows the server's refusal in its own words");
  }
  fs.writeFileSync(path.join(out, name("report") + ".json"), JSON.stringify(report, null, 2));
}

module.exports = { createFreeOffersFixture, runFreeOffersReview };
