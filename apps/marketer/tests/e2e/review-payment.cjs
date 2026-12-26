// Door delivery and Sham Cash payments (owner batch, 2 December 2026; server 20261202150000), against synthetic
// server answers only: order tags, the door choice and its fee confirmation, the home address, each payment method,
// the review, the prepaid code with copy and WhatsApp, and «تم الدفع» after the captain confirms. Then a shipping area
// (servers 20261202200000 and 20261202210000): the company in place of the delivery choice, no street address, a payment
// step with cash to the company (its collection fee on products and shipping) or Sham Cash in advance to the
// administration's code, never Sham Cash on delivery; and a shipping order's amounts in its detail.
// REVIEW_PAYMENT=1 node tests/e2e/web-journey.cjs <web export> <evidence directory>
const { openAllProducts, openDirectory } = require("./products-entry.cjs");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

function createPaymentFixture() {
  const now = () => new Date().toISOString();
  const line = (product_id, name, qty, unit_price, profit) => ({ product_id, name, qty, unit_price, profit });
  const pay = (delivery_mode, method, status, door_fee = 0) => ({ delivery_mode, door_fee, area_fee: 5000, method, status,
    method_label: { cash: "نقداً عند الاستلام", shamcash_cod: "شام كاش عند الاستلام", shamcash_prepaid: "شام كاش مسبقاً" }[method] });
  const base = { customer_phone: "0933111222", customer_address: "المزة - شارع الجلاء", customer_note: null, assignment_reason: null,
    province: "دمشق", area: "المزة", area_id: "a1", adjustments: [], created_at: now() };
  const order = (o) => { o.items_total = o.items.reduce((a, i) => a + i.unit_price * i.qty, 0); o.total = o.items_total + o.delivery_fee; return o; };
  // The company's collection fee bands, on products and shipping together (as shipping_fee_for).
  const collect = (amount) => (amount > 50000 ? 1500 : 1000);
  const shipPay = (method, status, collection) => ({ delivery_mode: "street", door_fee: 0, area_fee: 7000, method, status, fulfillment: "shipping",
    collection_fee: collection, method_label: method === "cash" ? "نقداً لشركة الشحن عند الاستلام" : "شام كاش مسبقاً" });
  const state = {
    quotes: [], submits: [], codeReads: 0, paidAfterSubmit: false,
    options: { door_enabled: true, door_fee: 1500, shamcash_enabled: true },
    catalog: { categories: [{ id: "c1", name: "العناية بالبشرة" }], provinces: [{ id: "pr1", name: "دمشق" }],
      areas: [{ id: "a1", name: "المزة", province_id: "pr1", delivery_fee: 5000 }, { id: "a2", name: "دمّر", province_id: "pr1", delivery_fee: 6000 },
        { id: "a3", name: "قدسيا", province_id: "pr1", delivery_fee: 7000 }],
      products: [{ id: "p1", name: "كريم مرطّب", category_id: "c1", description: "كريم يومي", price: 45000, max_profit: 5000, max_order_qty: 6, media: [] }] },
    orders: [
      order({ ...base, id: "d1", order_no: 301, status: "assigned", customer_name: "سلمى الحلبي", delivery_fee: 6500, items: [line("p1", "كريم مرطّب", 1, 50000, 5000)],
        payment: pay("door", "shamcash_prepaid", "awaiting", 1500) }),
      order({ ...base, id: "d2", order_no: 302, status: "in_delivery", customer_name: "ريم الخطيب", delivery_fee: 6500, items: [line("p1", "كريم مرطّب", 2, 50000, 5000)],
        payment: pay("door", "shamcash_cod", "due", 1500) }),
      order({ ...base, id: "d3", order_no: 303, status: "assigned", customer_name: "هبة يوسف", delivery_fee: 5000, items: [line("p1", "كريم مرطّب", 1, 45000, 0)],
        payment: pay("street", "shamcash_prepaid", "paid") }),
      ((o) => { o.total += 1500; return o; })(order({ ...base, id: "d4", order_no: 304, status: "assigned", customer_name: "سامر الحمصي", customer_address: "", area: "قدسيا", area_id: "a3",
        delivery_fee: 7000, items: [line("p1", "كريم مرطّب", 1, 46000, 1000)], payment: shipPay("cash", "due", 1500) })),
    ],
  };
  const find = (id) => state.orders.find((o) => o.id === id);
  state.route = (r, u, j) => {
    const name = u.pathname.split("/").pop();
    const body = () => JSON.parse(r.request().postData() || "{}");
    if (name === "commerce_catalog") { j(state.catalog); return true; }
    if (name === "marketer_order_history" || name === "commerce_my_orders") { j(state.orders); return true; }
    if (name === "commerce_my_order_events") { j([{ status: "assigned", at: now(), kind: "created" }]); return true; }
    if (name === "marketer_shipping_orders") { j(state.orders.filter((o) => o.payment?.fulfillment === "shipping").map((o) => ({ order_id: o.id, stage: "awaiting_handoff",
      company: "زاجل", waybill_no: null, has_notice: false, update_pending: false, returned_unclaimed: false, reassigned: false }))); return true; }
    if (name === "commerce_checkout_options") {
      const area = body().p_area;
      if (area === "a3") j({ door_enabled: false, door_fee: 0, shamcash_enabled: true, prepaid_ready: true, methods: ["cash", "shamcash_prepaid"], fulfillment: "shipping",
        shipping_company: "زاجل" });
      else j({ ...state.options, prepaid_ready: area ? area === "a1" : null });
      return true;
    }
    if (name === "commerce_quote_order_v2") {
      // One review the server turns down for the moment (a conflict while the settings change), to try again from the
      // same step. (A lost connection prices the order from the phone's copy instead: the offline review.)
      if (state.failQuoteOnce) { state.failQuoteOnce = false; r.fulfill({ status: 409, contentType: "application/json",
        body: JSON.stringify({ code: "40001", message: "تتغيّر إعدادات التوصيل الآن، أعيدي المحاولة بعد لحظة." }) }); return true; }
      const input = body(); state.quotes.push(input);
      const items = input.p_items.map((i) => ({ name: "كريم مرطّب", qty: i.qty, unit_price: 45000 + i.profit, profit: i.profit }));
      const itemsTotal = items.reduce((a, i) => a + i.unit_price * i.qty, 0);
      if (input.p_area === "a3") {
        // As the server: a shipping area takes the street only, cash to the company or Sham Cash in advance, and names its company.
        const method = input.p_options.payment_method;
        if (input.p_options.delivery_mode !== "street" || !["cash", "shamcash_prepaid"].includes(method)) { r.fulfill({ status: 400, contentType: "application/json",
          body: JSON.stringify({ code: "P0001", message: "طلب الشحن لا يُدفع بشام كاش عند الاستلام؛ اختاري الدفع نقداً لشركة الشحن أو شام كاش مسبقاً" }) }); return true; }
        const collection = method === "cash" ? collect(itemsTotal + 7000) : 0;
        j({ revision: "v2-shipping-" + method, items_total: itemsTotal, area_fee: 7000, door_fee: 0, delivery_fee: 7000, total: itemsTotal + 7000 + collection, delivery_mode: "street",
          payment_method: method, payment_status: method === "cash" ? "due" : "awaiting", fulfillment: "shipping", shipping_company: "زاجل", collection_fee: collection, items });
        return true;
      }
      const door = input.p_options.delivery_mode === "door" ? 1500 : 0;
      j({ revision: "v2-" + input.p_options.delivery_mode + "-" + input.p_options.payment_method, items_total: itemsTotal, area_fee: 5000, door_fee: door,
        delivery_fee: 5000 + door, total: itemsTotal + 5000 + door, delivery_mode: input.p_options.delivery_mode, payment_method: input.p_options.payment_method, items });
      return true;
    }
    if (name === "commerce_submit_order_v2") {
      const packet = body(); state.submits.push(packet);
      const id = "n-" + packet.p_request.slice(0, 8);
      if (!find(id)) {
        const door = packet.p_options.delivery_mode === "door" ? 1500 : 0, ship = packet.p_area === "a3", fee = ship ? 7000 : 5000 + door;
        const method = packet.p_options.payment_method, status = method === "shamcash_prepaid" ? "awaiting" : "due";
        const placed = order({ ...base, id, order_no: 310 + state.submits.length - 1, status: "assigned", customer_name: packet.p_customer.name, customer_phone: packet.p_customer.phone,
          customer_address: packet.p_customer.address, delivery_fee: fee,
          items: packet.p_items.map((i) => line(i.product_id, "كريم مرطّب", i.qty, 45000 + i.profit, i.profit)),
          payment: ship ? shipPay(method, status, 0) : pay(packet.p_options.delivery_mode, method, status, door) });
        if (ship && method === "cash") { placed.payment.collection_fee = collect(placed.total); placed.total += placed.payment.collection_fee; }
        state.orders.unshift(placed);
      }
      j(id);
      return true;
    }
    if (name === "commerce_order_payment_code") {
      state.codeReads++;
      const o = find(body().p_order);
      const open = o.payment.status === "awaiting";
      // A shipping order is paid to the administration's code; a delivery order to its captain's.
      const admin = o.payment.fulfillment === "shipping";
      j({ order_id: o.id, order_no: o.order_no, total: o.total, customer_name: o.customer_name, customer_phone: o.customer_phone, status: o.payment.status,
        paid_at: o.payment.status === "paid" ? now() : null, order_status: o.status, available: open, payee: admin ? "administration" : "captain",
        code: open ? (admin ? "SC-SHIP-9001" : "SC-7781-4410") : null, account_name: open ? (admin ? "NatureCare" : "سامي الكابتن") : null });
      return true;
    }
    return false;
  };
  return state;
}

async function runPaymentReview({ page, shot, out, fixture }) {
  const button = (name) => page.getByRole("button", { name, exact: true });
  const heading = (name) => page.getByRole("heading", { name, exact: true });
  const visible = (text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();
  const report = { scope: "React Native Web; synthetic RPC responses; no production calls", viewport: page.viewportSize(),
    reducedMotion: process.env.REDUCED_MOTION === "1", theme: process.env.DESIGN_THEME || "nature", checks: [] };
  const mark = (check) => { report.checks.push(check); console.log("payment-review:", check); };

  await page.getByRole("textbox", { name: "رقم الموبايل", exact: true }).fill("0912345678");
  await page.getByRole("textbox", { name: "كلمة المرور", exact: true }).fill("good");
  await button("تسجيل الدخول").click();
  await heading("أهلاً ليلى").waitFor();
  if (process.env.DESIGN_THEME === "night") {
    await page.getByRole("tab", { name: "حسابي", exact: true }).click();
    await button("مظهر التطبيق").click();
    await page.getByRole("radio", { name: "ليلي", exact: true }).click();
    await button("اعتماد المظهر").click().catch(async () => { await button("مراجعة التغييرات").click(); await button("اعتماد المظهر").click(); });
    await heading("مظهر التطبيق").waitFor({ state: "hidden" }).catch(() => {});
  }

  // 1) Tags on the order cards: door delivery, Sham Cash on delivery, prepaid waiting and paid.
  await page.getByRole("tab", { name: "طلباتي", exact: true }).click();
  await button("طلب 301، سلمى الحلبي، أُسند للكابتن").waitFor();
  for (const id of ["payment-tag-door", "payment-tag-awaiting", "payment-tag-cod", "payment-tag-paid"]) await page.getByTestId(id).first().waitFor();
  await shot("payment-01-order-tags");
  mark("order cards carry door, Sham Cash on delivery, waiting and paid tags with their words and icons");

  // 2) Order detail of a waiting prepaid order: the code with WhatsApp, copy and share.
  await page.evaluate(() => {
    window.__opened = []; window.__copied = [];
    window.open = (url) => { window.__opened.push(String(url)); return null; };
    if (navigator.clipboard) navigator.clipboard.writeText = async (t) => { window.__copied.push(t); };
    else Object.defineProperty(navigator, "clipboard", { value: { writeText: async (t) => { window.__copied.push(t); } } });
  });
  await button("طلب 301، سلمى الحلبي، أُسند للكابتن").click();
  await page.getByTestId("prepaid-code").waitFor();
  assert.equal(await page.getByTestId("prepaid-code").innerText(), "SC-7781-4410");
  await visible("توصيل لباب المنزل").waitFor();
  await shot("payment-02-prepaid-detail");
  await button("نسخ الرمز").click();
  await button("نُسخ الرمز").waitFor();
  assert.deepEqual(await page.evaluate(() => window.__copied), ["SC-7781-4410"]);
  await button("إرسال الرمز للزبون عبر واتساب").click();
  await page.waitForFunction(() => window.__opened.length > 0);
  const wa = await page.evaluate(() => window.__opened[0]);
  assert.ok(wa.startsWith("https://wa.me/963933111222?text="), wa);
  const text = decodeURIComponent(wa.split("text=")[1]);
  assert.match(text, /طلبك رقم 301/); assert.match(text, /SC-7781-4410/); assert.match(text, /56,500/);
  await shot("payment-03-copied");
  mark("prepaid detail: the captain's code, copied once, and a WhatsApp message with the amount, order and code");
  await button("رجوع").click();

  // 3) A new order: door delivery with the fee confirmation, the home address, then each payment method.
  await page.getByRole("tab", { name: "المنتجات", exact: true }).click();
  await openAllProducts(page);
  await button("كريم مرطّب").first().click();
  await page.getByRole("textbox", { name: "ربحك لكل قطعة (ل.س)" }).fill("2000");
  await button("أضيفي إلى السلة").click();
  await button("عرض السلة").click();
  await page.getByTestId("profit-discard").click();
  await button("إتمام الطلب").click();
  // The steps of order creation (reference 2.50 «Steps»): named from the journey, the first one current.
  const track = page.getByTestId("step-track");
  const where = () => track.getAttribute("aria-valuetext");
  const focusedField = () => page.evaluate(() => document.activeElement?.getAttribute("aria-label"));
  await track.waitFor();
  assert.match(await where(), /^الخطوة ١ من [٣٤]: الزبون$/);
  // «التالي» with nothing filled: the first field that needs a fix takes the focus; then the phone.
  await button("التالي").click();
  await page.waitForFunction(() => document.activeElement?.getAttribute("aria-label") === "اسم الزبون");
  assert.match(await where(), /^الخطوة ١ من/, "the progress moves only once the step is valid");
  await page.fill('input[aria-label="اسم الزبون"]', "نور الهدى");
  await button("التالي").click();
  await page.waitForFunction(() => document.activeElement?.getAttribute("aria-label") === "رقم موبايل الزبون");
  assert.equal(await focusedField(), "رقم موبايل الزبون", "then the phone");
  await shot("payment-03b-steps-focus");
  await page.fill('input[aria-label="رقم موبايل الزبون"]', "0944555666");
  await button("التالي").click();
  await page.waitForFunction(() => document.querySelector('[data-testid="step-track"]')?.getAttribute("aria-valuetext")?.startsWith("الخطوة ٢"));
  assert.match(await track.getByRole("button", { name: /^الزبون، مكتملة$/ }).getAttribute("aria-label"), /مكتملة$/, "the finished step shows its check");
  // Back to the customer from the track: what she typed is there; forward again.
  await track.getByRole("button", { name: /^الزبون، مكتملة$/ }).click();
  assert.equal(await page.inputValue('input[aria-label="اسم الزبون"]'), "نور الهدى", "going back keeps the inputs");
  assert.equal(await page.inputValue('input[aria-label="رقم موبايل الزبون"]'), "0944555666");
  await button("التالي").click();
  mark("steps: named from the journey, progress only after validation, focus on the first field to fix, back keeps the inputs");
  // The place sheet (owner, 3 December 2026): the governorate tile, then the area; the sheet goes down after «غرس الدبوس».
  await button("اختاري المحافظة").click();
  await button("دمشق").click();
  await page.getByRole("radio", { name: "المزة", exact: true }).click();
  await page.getByRole("heading", { name: "أين يصل الطلب؟", exact: true }).waitFor({ state: "detached" });
  await page.getByTestId("delivery-mode").waitFor();
  await visible("عنوان نقطة الاستلام في الشارع").waitFor();
  await shot("payment-04-delivery-choice");
  await page.getByRole("radio", { name: /^التوصيل لباب المنزل/ }).click();
  await page.getByTestId("door-confirm-message").waitFor();
  assert.equal(await page.getByTestId("door-confirm-message").innerText(),
    "سيتم إضافة أجور توصيل إضافية بقيمة 1,500 ل.س بسبب اختيارك التوصيل لباب المنزل، هل تريد المتابعة؟");
  await shot("payment-05-door-confirm");
  await button("إبقاء التوصيل إلى الشارع").click();
  await page.getByTestId("door-confirm-message").waitFor({ state: "hidden" });
  assert.equal(await page.getByTestId("door-fields").count(), 0, "keeping the street changes nothing");
  await page.getByRole("radio", { name: /^التوصيل لباب المنزل/ }).click();
  await button("متابعة وإضافة 1,500 ل.س").click();
  await page.getByTestId("door-fields").waitFor();
  await button("التالي: طريقة الدفع").click();
  await visible("أكملي عنوان باب المنزل: الشارع والبناء والطابق.").waitFor();
  await visible("اكتبي الحي والشارع").waitFor();
  await shot("payment-06-door-errors");
  await page.getByRole("textbox", { name: "الحي والشارع", exact: true }).fill("المزة، شارع الفيلات الغربية");
  await page.getByRole("textbox", { name: "البناء", exact: true }).fill("12");
  await page.getByRole("textbox", { name: "الطابق", exact: true }).fill("3");
  await page.getByRole("textbox", { name: "علامة مميزة (اختياري)", exact: true }).fill("قرب الفرن");
  await shot("payment-07-door-address");
  await button("التالي: طريقة الدفع").click();
  await page.getByTestId("payment-method").waitFor();
  await shot("payment-08-payment-cash");
  mark("door delivery: the exact fee sentence, «keep the street» changes nothing, the address is required before payment");

  await page.getByRole("radio", { name: /^شام كاش/ }).click();
  await page.getByTestId("shamcash-timing").waitFor();
  // Four steps now (the payment step joined once the area allowed choices); on a 320 px screen they fold into one line.
  assert.match(await where(), /^الخطوة ٣ من ٤: الدفع$/);
  const wide = page.viewportSize();
  await page.setViewportSize({ width: 320, height: wide.height });
  await visible("الخطوة ٣ من ٤").waitFor();
  await page.mouse.wheel(0, -4000);
  await shot("payment-08b-steps-compact-320");
  await page.setViewportSize(wide);
  await track.getByRole("button", { name: /^الزبون، مكتملة$/ }).waitFor();
  await shot("payment-09-shamcash-cod");
  // A review that does not go through: the server's message where she acts, with «إعادة المحاولة» on the same step.
  fixture.failQuoteOnce = true;
  await button("مراجعة السعر وأجرة التوصيل").click();
  await button("إعادة المحاولة").waitFor();
  await visible("تتغيّر إعدادات التوصيل الآن، أعيدي المحاولة بعد لحظة.").waitFor();
  assert.match(await where(), /^الخطوة ٣ من ٤/, "a failed review stays on its step");
  await shot("payment-09b-review-failed");
  await button("إعادة المحاولة").click();
  await visible("شام كاش عند الاستلام").waitFor();
  assert.deepEqual(fixture.quotes.at(-1).p_options, { delivery_mode: "door", payment_method: "shamcash_cod",
    door_address: { street: "المزة، شارع الفيلات الغربية", building: "12", floor: "3", landmark: "قرب الفرن" } });
  await shot("payment-10-review-cod");
  await button("تعديل البيانات").click();
  await page.getByRole("radio", { name: /^دفع مسبق/ }).click();
  await visible("بعد إرسال الطلب يظهر رمز الدفع لترسليه للزبون عبر واتساب. لا يُحصّل الكابتن شيئاً عند الباب بعد تأكيد الدفع.").waitFor();
  await shot("payment-11-prepaid-choice");
  await button("مراجعة السعر وأجرة التوصيل").click();
  await visible("أجرة المنطقة").waitFor();
  await visible("إضافة 1,500 ل.س").waitFor();
  await visible("53,500 ل.س").waitFor();
  await page.getByTestId("payment-tag-awaiting").filter({ visible: true }).first().waitFor();
  await shot("payment-12-review-prepaid");
  mark("payment: cash, Sham Cash on delivery and prepaid; the review shows the area fee, the door fee and the method");

  await button("تأكيد وإرسال الطلب").click();
  await page.getByTestId("prepaid-code").waitFor();
  const packet = fixture.submits.at(-1);
  assert.equal(fixture.submits.length, 1);
  assert.equal(packet.p_revision, "v2-door-shamcash_prepaid");
  assert.equal(packet.p_options.payment_method, "shamcash_prepaid");
  assert.equal(packet.p_customer.address, "المزة، شارع الفيلات الغربية، بناء 12، الطابق 3 — قرب الفرن");
  await shot("payment-13-sent-prepaid-code");
  mark("submit v2 once with the same options; the receipt shows the captain's code to send");

  // 4) The captain confirms: «تحديث حالة الدفع» turns the card into «تم الدفع».
  fixture.orders[0].payment.status = "paid";
  await button("تحديث حالة الدفع").click();
  await visible("أكّد الكابتن استلام الدفع").waitFor();
  await page.getByTestId("prepaid-status").getByText("تم الدفع").waitFor();
  assert.equal(await page.getByTestId("prepaid-code").count(), 0, "the code is hidden once paid");
  await shot("payment-14-paid");
  mark("after the captain's confirmation the card shows «تم الدفع» and hides the code");

  // 5) A shipping area: the company in place of the delivery choice and the street address, then its own payment step.
  await button("العودة إلى طلباتي").click();
  await page.getByRole("tab", { name: "المنتجات", exact: true }).click();
  await openAllProducts(page);
  await button("كريم مرطّب").first().click();
  await page.getByRole("textbox", { name: "ربحك لكل قطعة (ل.س)" }).fill("1000");
  await button("أضيفي إلى السلة").click();
  await button("عرض السلة").click();
  await page.getByTestId("profit-discard").click();
  await button("إتمام الطلب").click();
  await page.fill('input[aria-label="اسم الزبون"]', "عادل المصري");
  await page.fill('input[aria-label="رقم موبايل الزبون"]', "0955777888");
  await button("التالي").click();
  // The place sheet (owner, 3 December 2026): the governorate tile, then the area; the sheet goes down after «غرس الدبوس».
  await button("اختاري المحافظة").click();
  await button("دمشق").click();
  await page.getByRole("radio", { name: "قدسيا", exact: true }).click();
  await page.getByRole("heading", { name: "أين يصل الطلب؟", exact: true }).waitFor({ state: "detached" });
  await page.getByTestId("shipping-notice").waitFor();
  await visible("شحن عبر زاجل").waitFor();
  await visible("تحمل شركة الشحن الطلب إلى فرعها، ويستلمه الزبون من هناك ويدفع نقداً للشركة أو بشام كاش مسبقاً. لا حاجة لعنوان في الشارع.").waitFor();
  assert.equal(await page.getByTestId("delivery-mode").count(), 0, "no street or door choice in a shipping area");
  assert.equal(await page.getByText("عنوان نقطة الاستلام في الشارع", { exact: true }).filter({ visible: true }).count(), 0, "no street address");
  await visible("الشحن").waitFor();
  await shot("payment-15-shipping-place");
  await button("التالي: طريقة الدفع").click();
  await page.getByTestId("payment-method").waitFor();
  await page.getByRole("radio", { name: /^نقداً لشركة الشحن/ }).waitFor();
  await page.getByRole("radio", { name: /^شام كاش مسبقاً/ }).waitFor();
  assert.equal(await page.getByRole("radio", { name: /عند الاستلام،/ }).filter({ visible: true }).count(), 0, "no Sham Cash on delivery for shipping");
  assert.equal(await page.getByTestId("shamcash-timing").count(), 0);
  // Each card carries a lit note on the collection fee that glows again and again (still under reduced motion).
  assert.equal(await page.getByTestId("ship-pay-cash-glow").innerText(), "تُضاف رسوم تحصيل للطلب");
  assert.equal(await page.getByTestId("ship-pay-prepaid-glow").innerText(), "لا تُحسب رسوم تحصيل للطلب");
  const halo = () => page.getByTestId("ship-pay-cash-glow-halo").evaluate((el) => Number(getComputedStyle(el).opacity));
  const glows = [await halo()];
  for (let i = 0; i < 4; i++) { await page.waitForTimeout(450); glows.push(await halo()); }
  if (report.reducedMotion) assert.ok(glows.every((g) => Math.abs(g - glows[0]) < 0.01 && g > 0.1), "reduced motion: lit and still " + glows);
  else assert.ok(Math.max(...glows) - Math.min(...glows) > 0.08, "the note glows again and again " + glows);
  await shot("payment-16-shipping-payment");
  await button("مراجعة السعر وأجرة الشحن").click();
  await visible("يدفعه الزبون لشركة الشحن").waitFor();
  await visible("أجرة الشحن").waitFor();
  await visible("رسوم التحصيل").waitFor();
  await visible("تحسبها شركة الشحن على قيمة المنتجات وأجرة الشحن معاً (53,000 ل.س).").waitFor();
  await visible("54,500 ل.س").waitFor();
  await visible("نقداً لشركة الشحن عند الاستلام").waitFor();
  await visible("قدسيا · شحن عبر زاجل").waitFor();
  assert.equal(await page.getByText("أجرة التوصيل", { exact: true }).filter({ visible: true }).count(), 0, "no delivery wording");
  assert.equal(fixture.quotes.at(-1).p_area, "a3");
  assert.deepEqual(fixture.quotes.at(-1).p_options, { delivery_mode: "street", payment_method: "cash" }, "cash to the company is chosen first, without a tap");
  await shot("payment-17-shipping-review-cash");
  mark("shipping cash: the collection fee is computed on products and shipping (53,000) and added to what the customer pays the company (54,500)");

  await button("تعديل البيانات").click();
  await page.getByRole("radio", { name: /^شام كاش مسبقاً/ }).click();
  await visible("بعد إرسال الطلب يظهر رمز شام كاش الإدارة لترسليه للزبون عبر واتساب. تُشحن الطلبية بعد التحقّق من وصول الحوالة. إذا تغيّرت طريقة الدفع لاحقاً إلى نقداً لشركة الشحن تُضاف رسوم التحصيل على الطلب.").waitFor();
  await button("مراجعة السعر وأجرة الشحن").click();
  await visible("يحوّله الزبون مسبقاً بشام كاش").waitFor();
  await visible("53,000 ل.س").waitFor();
  // Paid in advance: the collection fee is shown as 0, with why and what a later change to cash would do.
  assert.match(await page.getByTestId("collection-row").innerText(), /رسوم التحصيل\s*0\s*ل\.س/);
  await visible("لا تُحسب رسوم التحصيل مع الدفع المسبق بشام كاش. إذا تغيّرت طريقة الدفع لاحقاً إلى نقداً لشركة الشحن تُضاف رسوم التحصيل على الطلب.").waitFor();
  assert.deepEqual(fixture.quotes.at(-1).p_options, { delivery_mode: "street", payment_method: "shamcash_prepaid" });
  await shot("payment-18-shipping-review-prepaid");
  await button("تأكيد وإرسال الطلب").click();
  await visible("شحن عبر زاجل · من فرع الشركة").waitFor();
  await page.getByTestId("prepaid-code").waitFor();
  assert.equal(await page.getByTestId("prepaid-code").innerText(), "SC-SHIP-9001");
  await visible("رمز شام كاش للإدارة (طلبات الشحن)").waitFor();
  const shipped = fixture.submits.at(-1);
  assert.equal(fixture.submits.length, 2);
  assert.equal(shipped.p_revision, "v2-shipping-shamcash_prepaid");
  assert.deepEqual(shipped.p_options, { delivery_mode: "street", payment_method: "shamcash_prepaid" });
  assert.equal(shipped.p_customer.address, "", "a shipping order goes without a street address");
  await button("إرسال الرمز للزبون عبر واتساب").click();
  await page.waitForFunction(() => window.__opened.length > 1);
  const shipText = decodeURIComponent((await page.evaluate(() => window.__opened.at(-1))).split("text=")[1]);
  assert.match(shipText, /SC-SHIP-9001/); assert.match(shipText, /تؤكد الإدارة الدفع وتُشحن طلبيتك/); assert.match(shipText, /53,000/);
  await shot("payment-19-shipping-sent-prepaid");
  await visible("0 ل.س · لا تُحسب مع الدفع المسبق").waitFor();
  mark("shipping prepaid: collection fee 0 with its reason, v2 with street and prepaid, the administration's code on the receipt and in the customer's message");

  // 6) A shipping order's detail: products, shipping fee, collection fee and the total the company collects.
  await button("العودة إلى طلباتي").click();
  await button("طلب 304، سامر الحمصي، شحن، بانتظار التسليم لشركة الشحن").click().catch(async () => { await page.getByRole("button", { name: /^طلب 304،/ }).first().click(); });
  await visible("رسوم التحصيل").waitFor();
  await visible("يدفعه الزبون لشركة الشحن").waitFor();
  await visible("54,500 ل.س").waitFor();
  await visible("نقداً لشركة الشحن عند الاستلام").waitFor();
  await shot("payment-20-shipping-detail");
  mark("shipping order detail: products, shipping fee, collection fee 1,500 and the total 54,500 the company collects");

  fs.writeFileSync(path.join(out, "payment-review.json"), JSON.stringify(report, null, 2));
}

module.exports = { createPaymentFixture, runPaymentReview };
