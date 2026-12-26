// Stock holds on the marketer's side (server 20261202140000_order_stock_holds.sql), against synthetic answers only:
// a held order's tag and details, the shortage message for an out and a low product before sending, the
// alternatives gallery (requested product on top, alternatives with availability), replacing a line (re-priced),
// waiting for the other (the order goes out with «بانتظار توفر المخزون») and the same note under a cart line.
// REVIEW_STOCK=1 node tests/e2e/web-journey.cjs <web export> <evidence directory>
const { openAllProducts, openDirectory } = require("./products-entry.cjs");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const commitments = process.env.REVIEW_COMMITMENTS === "1";

function createStockFixture() {
  const now = () => new Date().toISOString();
  // Noon in Damascus, d calendar days ahead: the app counts Damascus days, so "now + 25 h" read «خلال يومين» between
  // 23:00 and 24:00 there (20:00-21:00 UTC). Noon keeps every run on the same words.
  const inDays = (d) => new Date(Math.floor((Date.now() + 3 * 3600000) / 86400000) * 86400000 - 3 * 3600000 + d * 86400000 + 12 * 3600000).toISOString();
  const product = (id, name, price, alternatives = []) => ({ id, name, category_id: "c1", description: "منتج للعناية اليومية", price, max_profit: 5000,
    max_order_qty: 20, media: [], alternatives });
  const state = {
    quotes: [], submits: [], checks: [], alternatives: [],
    catalog: { categories: [{ id: "c1", name: "العناية بالبشرة" }], provinces: [{ id: "pr1", name: "دمشق" }],
      areas: [{ id: "a1", name: "المزة", province_id: "pr1", delivery_fee: 5000 }],
      products: [product("p1", "كريم مرطّب", 45000, ["p3", "p4"]), product("p2", "شامبو بالأعشاب", 30000), product("p3", "سيروم الورد", 52000), product("p4", "مرطّب الصبار", 38000)] },
    // Warehouse of the area's captain: free = available − pieces promised to earlier waiting orders.
    stock: { p1: { available: 0, pending: 0, incoming: 6, eta: inDays(1), basis: "transit" }, p2: { available: 3, pending: 2, incoming: 0, eta: inDays(3), basis: "lead" },
      p3: { available: 20, pending: 0 }, p4: { available: 2, pending: 1, incoming: 0, eta: inDays(3), basis: "lead" } },
    orders: [
      { id: "o-held", order_no: 301, status: "assigned", customer_name: "سلمى الحلبي", customer_phone: "0933111222", customer_address: "المزة - الجلاء", created_at: now(),
        delivery_fee: 5000, items_total: 90000, total: 95000, assignment_reason: null, province: "دمشق", area: "المزة", area_id: "a1",
        items: [{ product_id: "p1", name: "كريم مرطّب", qty: 2, unit_price: 45000, profit: 0 }], adjustments: [] },
      { id: "o-ok", order_no: 300, status: "assigned", customer_name: "ريم الخطيب", customer_phone: "0933111223", customer_address: "المزة", created_at: now(),
        delivery_fee: 5000, items_total: 52000, total: 57000, assignment_reason: null, province: "دمشق", area: "المزة", area_id: "a1",
        items: [{ product_id: "p3", name: "سيروم الورد", qty: 1, unit_price: 52000, profit: 0 }], adjustments: [] },
    ],
    holds: {},
  };
  const line = (product_id, needed, short, state_) => ({ product_id, name: state.catalog.products.find((p) => p.id === product_id).name, needed, short, state: state_,
    eta: state.stock[product_id].eta, eta_basis: state.stock[product_id].basis, incoming: state.stock[product_id].incoming || 0 });
  state.holds["o-held"] = { order_id: "o-held", order_no: 301, since: now(), eta: state.stock.p1.eta, lines: [line("p1", 2, 2, "out")] };
  const availability = (product_id, qty) => {
    const s = state.stock[product_id];
    const free = Math.max(0, s.available - s.pending), short = Math.max(0, qty - free);
    return { product_id, name: state.catalog.products.find((p) => p.id === product_id).name, requested: qty, available: s.available, pending: s.pending,
      pending_orders: s.pending ? 1 : 0, free, short, state: short ? (s.available ? "low" : "out") : free - qty > 3 ? "ok" : "tight",
      incoming: s.incoming || 0, eta: short ? s.eta : null, eta_basis: short ? s.basis : null };
  };
  const priceFor = (lines) => {
    const items = lines.map((i) => { const p = state.catalog.products.find((x) => x.id === i.product_id); return { product_id: p.id, name: p.name, qty: i.qty, unit_price: p.price + i.profit, profit: i.profit }; });
    const itemsTotal = items.reduce((a, i) => a + i.unit_price * i.qty, 0);
    const delivery = commitments && items.some((i) => i.product_id === "p3") ? 2000 : 5000;
    return { items_total: itemsTotal, delivery_fee: delivery, total: itemsTotal + delivery, items };
  };
  state.route = (r, u, j) => {
    const name = u.pathname.split("/").pop();
    const body = () => JSON.parse(r.request().postData() || "{}");
    if (name === "commerce_catalog") { j(state.catalog); return true; }
    if (name === "marketer_order_history" || name === "commerce_my_orders") { j(state.orders); return true; }
    if (name === "commerce_my_order_events") { j([{ status: "assigned", at: now(), kind: "created" }]); return true; }
    if (name === "marketer_order_stock_holds") { j(state.holds); return true; }
    if (name === "marketer_availability_check" && commitments) {
      const input = body(); state.checks.push(input);
      if (state.offline) { j({ message: "offline" }, 503); return true; }
      const items = input.p_items.map((i) => ({
        ...i, ...(i.product_id === "p1" ? { state: "unavailable" } : i.product_id === "p2"
          ? { state: "on_request", route: "shipping", short: state.short || 1, lead_days: 3 } : { state: "immediate" }),
      }));
      j({ items, province_id: input.p_province, area_id: input.p_area, province_name: "دمشق" });
      return true;
    }
    if (name === "marketer_stock_check") {
      const input = body(); state.checks.push(input);
      assert.equal(input.p_area, "a1");
      const items = input.p_items.map((i) => availability(i.product_id, i.qty));
      j({ covered: true, items, any_short: items.some((i) => i.short > 0), lead_days: 3, transit_hours: 24, checked_at: now() });
      return true;
    }
    if (name === "marketer_product_alternatives") {
      const input = body(); state.alternatives.push(input);
      const p = state.catalog.products.find((x) => x.id === input.p_product);
      j({ covered: true, items: [{ ...availability(p.id, input.p_qty), role: "requested" }, ...(p.alternatives || []).map((id) => ({ ...availability(id, input.p_qty), role: "alternative" }))] });
      return true;
    }
    if (name === "commerce_quote_order") {
      const input = body(); state.quotes.push(input);
      const price = priceFor(input.p_items);
      j({ revision: commitments ? JSON.stringify(price) : "rev-" + state.quotes.length, ...price });
      return true;
    }
    if (name === "commerce_submit_order") {
      const packet = body(); state.submits.push(packet);
      const id = "o-" + packet.p_request.slice(0, 8);
      if (!state.orders.some((o) => o.id === id)) {
        const price = priceFor(packet.p_items);
        state.orders.unshift({ id, order_no: 302, status: "assigned", customer_name: packet.p_customer.name, customer_phone: packet.p_customer.phone,
          customer_address: packet.p_customer.address, created_at: now(), ...price,
          assignment_reason: null, province: "دمشق", area: "المزة", area_id: "a1", adjustments: [] });
        // The receipt and hold must reflect the last confirmed price and shortage.
        const shampoo = packet.p_items.find((i) => i.product_id === "p2");
        if (shampoo) state.holds[id] = { order_id: id, order_no: 302, since: now(), eta: state.stock.p2.eta, lines: [line("p2", shampoo.qty, state.short || 1, state.short === shampoo.qty ? "out" : "low")] };
      }
      j(id);
      return true;
    }
    return false;
  };
  return state;
}

async function runStockReview({ page, shot, out, fixture }) {
  const button = (name) => page.getByRole("button", { name, exact: true });
  const heading = (name) => page.getByRole("heading", { name, exact: true });
  const visible = (text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();
  const report = { scope: "React Native Web; synthetic RPC responses; no production calls", viewport: page.viewportSize(),
    reducedMotion: process.env.REDUCED_MOTION === "1", theme: process.env.DESIGN_THEME || "nature", checks: [] };
  const mark = (check) => { report.checks.push(check); console.log("stock-review:", check); };

  await page.getByRole("textbox", { name: "رقم الموبايل", exact: true }).fill("0912345678");
  await page.getByRole("textbox", { name: "كلمة المرور", exact: true }).fill("good");
  await button("تسجيل الدخول").click();
  await heading("أهلاً ليلى").waitFor();
  if (process.env.DESIGN_THEME === "night") {
    await page.getByRole("tab", { name: "حسابي", exact: true }).click();
    await button("مظهر التطبيق").click();
    await page.getByRole("radio", { name: "ليلي", exact: true }).click();
    await button("مراجعة التغييرات").click();
    await button("اعتماد المظهر").click();
    await heading("مظهر التطبيق").waitFor({ state: "hidden" });
  }

  if (!commitments) {
    // 1) A held order: the tag on its card, its own filter and the details.
    await page.getByRole("tab", { name: "طلباتي", exact: true }).click();
    const held = button("طلب 301، سلمى الحلبي، أُسند للكابتن، بانتظار توفر المخزون");
    await held.waitFor();
    await page.getByTestId("order-hold-o-held").filter({ visible: true }).first().waitFor();
    assert.equal(await page.getByTestId("order-hold-o-ok").count(), 0, "an order with stock carries no tag");
    await button("بانتظار المخزون (1)").waitFor();
    await shot("stock-01-order-tag");
    await button("بانتظار المخزون (1)").click();
    await button("طلب 300، ريم الخطيب، أُسند للكابتن").waitFor({ state: "hidden" });
    await held.click();
    await page.getByTestId("order-hold-card").waitFor();
    await visible("كريم مرطّب · ينقص 2").waitFor();
    await shot("stock-02-order-detail");
    mark("a held order carries «بانتظار توفر المخزون» on its card, in its own filter and in its details with the expected time");
    await button("رجوع").click();
  }

  // 2) Cart with an out and a low product, then checkout to the review.
  await page.getByRole("tab", { name: "المنتجات", exact: true }).click();
  await openAllProducts(page);
  for (const [n, name] of ["كريم مرطّب", "شامبو بالأعشاب"].entries()) {
    await button(name).first().click();
    await page.getByRole("textbox", { name: "ربحك لكل قطعة (ل.س)" }).fill("1000");
    await button("أضيفي إلى السلة").click();
    await button("أُضيف إلى السلة").waitFor();
    if (n === 0) await button("رجوع").click();
    if (n === 0) await page.getByTestId("profit-discard").click();
  }
  await button("عرض السلة").click();
  await page.getByTestId("profit-discard").click();
  await button("زيادة شامبو بالأعشاب").click();
  await button("إتمام الطلب").click();
  await page.fill('input[aria-label="اسم الزبون"]', "نور الهدى");
  await page.fill('input[aria-label="رقم موبايل الزبون"]', "0944555666");
  await button("التالي").click();
  // The place sheet (owner, 3 December 2026): the governorate tile, then the area; the sheet goes down after «غرس الدبوس».
  await button("اختاري المحافظة").click();
  await button("دمشق").click();
  await page.getByRole("radio", { name: "المزة", exact: true }).click();
  await page.getByRole("heading", { name: "أين يصل الطلب؟", exact: true }).waitFor({ state: "detached" });
  await page.fill('textarea[aria-label="العنوان التفصيلي"], input[aria-label="العنوان التفصيلي"]', "المزة فيلات غربية");
  if (commitments) {
    const wait = page.getByTestId("availability-line-p2").getByTestId("line-confirm_wait");
    const review = button("مراجعة السعر وأجرة التوصيل");
    const send = button("تأكيد وإرسال الطلب");
    await page.getByTestId("availability-line-p1").getByTestId("line-alternatives").click();
    await page.getByTestId("alternative-p3").click();
    const compare = page.getByTestId("alternative-compare");
    await compare.getByText("إجمالي الزبون", { exact: true }).waitFor();
    const preview = (await compare.innerText()).replace(/[^0-9]/g, "");
    for (const amount of ["113000", "117000", "4000", "3000"]) assert.ok(preview.includes(amount), "missing amount " + amount);
    assert.equal(fixture.quotes.length, 2);
    assert.deepEqual(fixture.quotes[1].p_items.map((i) => i.product_id).sort(), ["p2", "p3"]);
    await shot("availability-comparison");
    await page.getByTestId("alternative-confirm").click();
    await compare.waitFor({ state: "detached" });
    await wait.click();
    await review.click();
    await page.getByTestId("waiting-summary").waitFor();
    fixture.short = 2;
    await send.click();
    await wait.waitFor();
    assert.equal(fixture.submits.length, 0);
    await shot("availability-shortage-changed");
    await wait.click();
    await review.click();
    await page.getByTestId("waiting-summary").waitFor();
    fixture.offline = true;
    await send.click();
    await page.getByTestId("place-availability").getByText("تعذّر التحقق من التوفّر", { exact: true }).first().waitFor();
    assert.equal(fixture.submits.length, 0);
    fixture.offline = false;
    await page.getByTestId("line-retry").first().click();
    await page.getByTestId("availability-line-p2").getByText("تغيير", { exact: true }).waitFor();
    await review.click();
    await send.click();
    await button("فتح تفاصيل الطلب").waitFor();
    assert.equal(fixture.submits.length, 1);
    const packet = fixture.submits[0];
    const placed = fixture.orders[0];
    const profit = placed.items.reduce((sum, i) => sum + i.profit * i.qty, 0);
    assert.deepEqual([placed.total, placed.delivery_fee, profit], [117000, 2000, 3000]);
    assert.deepEqual(JSON.parse(packet.p_revision), {
      items_total: placed.items_total, delivery_fee: placed.delivery_fee, total: placed.total, items: placed.items,
    });
    assert.equal(fixture.holds[placed.id].lines[0].short, 2);
    await visible("117,000 ل.س").waitFor();
    await visible("2,000 ل.س").waitFor();
    assert.equal(packet.p_customer.name, "نور الهدى");
    assert.deepEqual(packet.p_items.find((i) => i.product_id === "p2").wait, { province_id: "pr1", area_id: "a1", qty: 2, short: 2, hours: 72 });
    mark("server-priced replacement, renewed consent and recovery after failed final check");
    return;
  }
  await button("مراجعة السعر وأجرة التوصيل").click();
  await page.getByTestId("stock-review").waitFor();
  await visible("2 منتجات غير متوفرة الآن").waitFor();
  await page.getByTestId("stock-note-p1").getByText(/نفد من مستودع كابتن المنطقة\. متوقع توفره غداً \(شحنة في الطريق\)\./).waitFor();
  await page.getByTestId("stock-note-p2").getByText(/المتوفر 3 قطع، و2 منها لطلبات أسبق تنتظر التوصيل، فيبقى لطلبك 1\. ينقص 1 من 2\./).waitFor();
  await shot("stock-03-review-shortage");
  mark("before sending: an out product says when it is expected; a low one says earlier orders hold what remains");

  // 3) Replace the out product from the gallery: requested on top, alternatives with availability, re-priced.
  await page.getByTestId("stock-replace-p1").click();
  await page.getByTestId("alternatives-gallery").waitFor();
  await page.getByTestId("gallery-requested-p1").getByText("المنتج المطلوب", { exact: true }).waitFor();
  await page.getByTestId("gallery-alt-p3").getByText("متوفر · 20", { exact: true }).waitFor();
  await page.getByTestId("gallery-alt-p4").getByText("متوفر · 1 فقط", { exact: true }).waitFor();
  const order = await page.locator('[data-testid^="gallery-alt-"]').evaluateAll((els) => els.map((e) => e.getAttribute("data-testid")));
  assert.deepEqual(order, ["gallery-alt-p3", "gallery-alt-p4"], "alternatives in the administration's order, short ones last");
  await shot("stock-04-alternatives");
  const quotesBefore = fixture.quotes.length;
  await page.getByTestId("gallery-alt-p3").getByRole("button", { name: "استبدال به", exact: true }).click();
  await page.getByTestId("alternatives-gallery").waitFor({ state: "detached" });
  await visible("استبدلتِ المنتج بـسيروم الورد. حُدّث السعر.").waitFor();
  for (let i = 0; i < 40 && fixture.quotes.length === quotesBefore; i++) await page.waitForTimeout(100);
  assert.ok(fixture.quotes.length > quotesBefore, "replacing re-prices the order");
  assert.deepEqual(fixture.quotes.at(-1).p_items.map((i) => i.product_id).sort(), ["p2", "p3"]);
  await visible("سيروم الورد × 1").waitFor();
  mark("replace: the gallery puts the requested product first and available alternatives before short ones; the line is replaced and re-priced");

  // 4) Wait for the low product: the order goes out with the tag.
  await page.getByTestId("stock-wait-p2").click();
  await visible("سينتظر الطلب توفر شامبو بالأعشاب").waitFor();
  await page.getByTestId("stock-review").getByLabel("بانتظار توفر المخزون", { exact: true }).waitFor();
  await shot("stock-05-wait-chosen");
  await button("تأكيد وإرسال الطلب").click();
  await button("فتح تفاصيل الطلب").click();
  await page.getByTestId("order-hold-card").waitFor();
  await visible("شامبو بالأعشاب · ينقص 1 من 2").waitFor();
  const sent = fixture.submits.at(-1);
  assert.deepEqual(sent.p_items.map((i) => [i.product_id, i.qty]).sort(), [["p2", 2], ["p3", 1]]);
  await shot("stock-06-sent-held");
  mark("wait: the order is sent as is and its details show «بانتظار توفر المخزون» with the line and its expected time");

  // 5) The note under a cart line once the area is known. The next order no longer starts in the last one's place
  // (owner, 3 December 2026), so the cart has no area to check until she chooses one in the checkout and comes back.
  await button("رجوع").click();
  await page.getByRole("tab", { name: "المنتجات", exact: true }).click();
  await openAllProducts(page);
  await button("مرطّب الصبار").first().click();
  await page.getByRole("textbox", { name: "ربحك لكل قطعة (ل.س)" }).fill("500");
  await button("أضيفي إلى السلة").click();
  await button("أُضيف إلى السلة").waitFor();
  await button("عرض السلة").click();
  await page.getByTestId("profit-discard").click();
  await button("زيادة مرطّب الصبار").click();
  await page.waitForTimeout(600);
  assert.equal(await page.getByTestId("stock-area-note").count(), 0, "a new order has no place yet");
  await button("إتمام الطلب").click();
  await page.fill('input[aria-label="اسم الزبون"]', "هبة");
  await page.fill('input[aria-label="رقم موبايل الزبون"]', "0944555777");
  await button("التالي").click();
  await page.getByText("اختاري المحافظة", { exact: true }).filter({ visible: true }).first().waitFor();
  await page.getByText("اختاري المنطقة", { exact: true }).filter({ visible: true }).first().waitFor();
  await button("اختاري المنطقة").click();
  await button("دمشق").click();
  await page.getByRole("radio", { name: "المزة", exact: true }).click();
  await page.getByRole("heading", { name: "أين يصل الطلب؟", exact: true }).waitFor({ state: "detached" });
  // The header's «رجوع» (the place step has its own, back to the customer).
  await button("رجوع").first().click();
  await heading("السلة").or(page.getByText("السلة", { exact: true })).first().waitFor();
  await page.getByTestId("stock-note-p4").waitFor();
  await page.getByTestId("stock-note-p4").getByText("الكمية غير كافية الآن", { exact: true }).waitFor();
  await page.getByTestId("stock-area-note").waitFor();
  await shot("stock-07-cart-note");
  await page.getByTestId("stock-replace-p4").click();
  await page.getByTestId("alternatives-gallery").waitFor();
  await visible("لا بدائل مسجّلة").waitFor();
  await shot("stock-08-no-alternatives");
  await button("أنتظر توفر المنتج المطلوب").click();
  await page.getByTestId("alternatives-gallery").waitFor({ state: "detached" });
  await visible("سينتظر الطلب توفر مرطّب الصبار").waitFor();
  mark("cart: a short line shows its note with the two choices; a product without alternatives offers to wait");

  fs.writeFileSync(path.join(out, "stock-review.json"), JSON.stringify(report, null, 2));
}

module.exports = { createStockFixture, runStockReview };
