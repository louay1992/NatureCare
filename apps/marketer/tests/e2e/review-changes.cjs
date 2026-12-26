// Owner batch of 2 December 2026, marketer items 1-4, against synthetic server answers only:
// four-meaning badges, edit and cancel before delivery (with an order that moved on meanwhile), the appearance
// changes bar, offline browsing from the saved copy, and an order kept offline then sent once (price review included).
// REVIEW_CHANGES=1 node tests/e2e/web-journey.cjs <web export> <evidence directory>
const { openAllProducts, openDirectory } = require("./products-entry.cjs");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

function createChangesFixture() {
  const now = () => new Date().toISOString();
  const line = (product_id, name, qty, unit_price, profit) => ({ product_id, name, qty, unit_price, profit });
  const base = { customer_phone: "0933111222", customer_address: "المزة - شارع الجلاء", customer_note: null, delivery_fee: 5000,
    assignment_reason: null, province: "دمشق", area: "المزة", area_id: "a1", adjustments: [] };
  const total = (o) => { o.items_total = o.items.reduce((a, i) => a + i.unit_price * i.qty, 0); o.total = o.items_total + o.delivery_fee; return o; };
  const state = {
    offline: false, priceBump: 0, edits: [], cancels: [], quotes: 0, submits: [], movedOn: true,
    catalog: { categories: [{ id: "c1", name: "العناية بالبشرة" }], provinces: [{ id: "pr1", name: "دمشق" }],
      areas: [{ id: "a1", name: "المزة", province_id: "pr1", delivery_fee: 5000 }],
      products: [
        { id: "p1", name: "كريم مرطّب", category_id: "c1", description: "كريم يومي", price: 45000, max_profit: 5000, max_order_qty: 6, media: [] },
        { id: "p2", name: "شامبو بالأعشاب", category_id: "c1", description: "شامبو", price: 30000, max_profit: 3000, max_order_qty: null, media: [] },
      ] },
    orders: [
      total({ ...base, id: "c1", order_no: 201, status: "new", customer_name: "سلمى الحلبي", created_at: now(), assignment_reason: "بانتظار ربط كابتن للمنطقة",
        items: [line("p1", "كريم مرطّب", 2, 50000, 5000), line("p2", "شامبو بالأعشاب", 1, 31000, 1000)] }),
      total({ ...base, id: "c2", order_no: 202, status: "assigned", customer_name: "ريم الخطيب", created_at: now(), items: [line("p1", "كريم مرطّب", 1, 50000, 5000)] }),
      total({ ...base, id: "c3", order_no: 203, status: "assigned", customer_name: "هبة يوسف", created_at: now(), items: [line("p2", "شامبو بالأعشاب", 2, 30000, 0)] }),
      total({ ...base, id: "c4", order_no: 204, status: "no_answer", customer_name: "منى سليمان", created_at: now(), items: [line("p2", "شامبو بالأعشاب", 1, 30000, 0)] }),
      total({ ...base, id: "c5", order_no: 205, status: "delivered", customer_name: "لينا حداد", created_at: now(), delivered_at: now(), status_at: now(), items: [line("p1", "كريم مرطّب", 1, 50000, 5000)] }),
      total({ ...base, id: "c6", order_no: 206, status: "returned", customer_name: "دانة عيسى", created_at: now(), items: [line("p1", "كريم مرطّب", 1, 50000, 5000)] }),
    ],
    events: {},
  };
  const find = (id) => state.orders.find((o) => o.id === id);
  state.route = (r, u, j) => {
    const name = u.pathname.split("/").pop();
    if (state.offline && !u.pathname.includes("/auth/v1/")) { r.abort("failed"); return true; }
    const body = () => JSON.parse(r.request().postData() || "{}");
    if (name === "commerce_catalog") { j(state.catalog); return true; }
    if (name === "marketer_order_history" || name === "commerce_my_orders") { j(state.orders); return true; }
    if (name === "commerce_my_order_events") {
      const o = find(body().p_order);
      j([{ status: "new", at: o.created_at, kind: "created" }, ...(state.events[o.id] ?? [])]);
      return true;
    }
    if (name === "marketer_edit_order") {
      const input = body(); state.edits.push(input);
      const o = find(input.p_order);
      assert.equal(input.p_expected_status, o.status);
      if (state.edits.filter((e) => e.p_request === input.p_request).length > 1) { j({ order_id: o.id, status: o.status, changed: true }); return true; }
      o.items = input.p_items.map((it) => ({ ...o.items.find((i) => i.product_id === it.product_id), qty: it.qty }));
      Object.assign(o, { customer_name: input.p_customer.name, customer_phone: input.p_customer.phone, customer_address: input.p_customer.address, customer_note: input.p_customer.note || null });
      total(o);
      (state.events[o.id] ??= []).push({ status: o.status, at: now(), kind: "edit" });
      j({ order_id: o.id, status: o.status, changed: true, total: o.total });
      return true;
    }
    if (name === "marketer_cancel_order") {
      const input = body(); state.cancels.push(input);
      const o = find(input.p_order);
      if (o.id === "c2" && state.movedOn) {
        state.movedOn = false;
        o.status = "in_delivery";
        j({ code: "NC409", message: "لم يعد التعديل متاحاً: الطلب الآن «قيد التوصيل»", details: "in_delivery", hint: null }, 400);
        return true;
      }
      o.status = "cancelled"; o.status_at = now();
      (state.events[o.id] ??= []).push({ status: "cancelled", at: now(), kind: "marketer_cancel" });
      j({ order_id: o.id, status: "cancelled", cancelled_by: "marketer" });
      return true;
    }
    if (name === "commerce_quote_order") {
      state.quotes++;
      const items = body().p_items.map((i) => {
        const p = state.catalog.products.find((x) => x.id === i.product_id);
        return { name: p.name, qty: i.qty, unit_price: p.price + state.priceBump + i.profit, profit: i.profit };
      });
      const itemsTotal = items.reduce((a, i) => a + i.unit_price * i.qty, 0);
      j({ revision: "rev-" + state.priceBump, items_total: itemsTotal, delivery_fee: 5000, total: itemsTotal + 5000, items });
      return true;
    }
    if (name === "commerce_submit_order") {
      const packet = body(); state.submits.push(packet);
      if (!state.orders.some((o) => o.id === "q-" + packet.p_request)) {
        state.orders.unshift(total({ ...base, id: "q-" + packet.p_request, order_no: 207, status: "new", customer_name: packet.p_customer.name,
          customer_phone: packet.p_customer.phone, customer_address: packet.p_customer.address, created_at: now(),
          items: packet.p_items.map((i) => line(i.product_id, "كريم مرطّب", i.qty, 45000 + state.priceBump + i.profit, i.profit)) }));
      }
      j("q-" + packet.p_request);
      return true;
    }
    return false;
  };
  return state;
}

async function runChangesReview({ page, shot, out, fixture }) {
  const button = (name) => page.getByRole("button", { name, exact: true });
  const heading = (name) => page.getByRole("heading", { name, exact: true });
  const visible = (text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();
  const report = { scope: "React Native Web; synthetic RPC responses; no production calls", viewport: page.viewportSize(),
    reducedMotion: process.env.REDUCED_MOTION === "1", theme: process.env.DESIGN_THEME || "nature", checks: [] };
  const mark = (check) => { report.checks.push(check); console.log("changes-review:", check); };

  await page.getByRole("textbox", { name: "رقم الموبايل", exact: true }).fill("0912345678");
  await page.getByRole("textbox", { name: "كلمة المرور", exact: true }).fill("good");
  await button("تسجيل الدخول").click();
  await heading("أهلاً ليلى").waitFor();
  if (process.env.DESIGN_THEME === "night") {
    await page.getByRole("tab", { name: "حسابي", exact: true }).click();
    await button("مظهر التطبيق").click();
    await page.getByRole("radio", { name: "ليلي", exact: true }).click();
    await page.getByTestId("changes-bar").getByText("تغيير واحد", { exact: true }).waitFor();
    await shot("changes-00-appearance-bar");
    await button("مراجعة التغييرات").click();
    await shot("changes-00b-appearance-review");
    await button("اعتماد المظهر").click();
    await heading("مظهر التطبيق").waitFor({ state: "hidden" });
    mark("appearance: the bar counts one change, the review lists it, and nothing applies before «اعتماد المظهر»");
  }

  if (process.env.CHANGES_OFFLINE_ONLY !== "1") {
  // 3) Badges: one meaning per status, with its word and its state icon.
  await page.getByRole("tab", { name: "طلباتي", exact: true }).click();
  await button("طلب 201، سلمى الحلبي، بانتظار الإسناد").waitFor();
  for (const word of ["بانتظار الإسناد", "أُسند للكابتن", "لم يردّ الزبون", "تم التسليم", "مرتجع"]) await visible(word).waitFor();
  const glyphs = await page.locator('[aria-label="تم التسليم"] svg').count();
  assert.ok(glyphs >= 1, "a badge carries its state icon");
  await shot("changes-01-badges");
  mark("order badges use the four meanings with words and icons");

  // 2) Edit an order waiting for a captain.
  await button("طلب 201، سلمى الحلبي، بانتظار الإسناد").click();
  await heading("تعديل الطلب أو إلغاؤه").waitFor();
  await shot("changes-02-order-manage");
  await button("تعديل الطلب").click();
  await heading("تعديل الطلب 201").waitFor();
  assert.equal(await page.getByTestId("changes-bar").count(), 0, "no bar before a change");
  await button("زيادة كمية كريم مرطّب").click();
  await button("إزالة شامبو بالأعشاب").click();
  assert.ok(await button("إزالة كريم مرطّب").isDisabled(), "the last product cannot be removed");
  await page.getByRole("textbox", { name: "العنوان التفصيلي", exact: true }).fill("المزة - شارع الجلاء - بناء 12");
  await page.getByTestId("changes-bar").getByText("3 تغييرات", { exact: true }).waitFor();
  await shot("changes-03-edit-sheet");
  // Closing with changes asks first; «متابعة التعديل» keeps them.
  await button("إغلاق").click();
  await page.getByTestId("changes-leave").getByText("لم تُعتمد تغييراتك بعد (3 تغييرات). مراجعتها وحفظها قبل الخروج؟", { exact: true }).waitFor();
  await shot("changes-03b-edit-leave");
  await button("متابعة التعديل").click();
  await button("مراجعة التغييرات").click();
  await heading("مراجعة التعديل").waitFor();
  await visible("أُزيل").waitFor();
  await shot("changes-04-edit-review");
  // Each reviewed change has its own undo; taking one back leaves the others.
  await button("التراجع عن تغيير العنوان").click();
  await page.getByLabel(/^العنوان: من/).waitFor({ state: "hidden" });
  await button("رجوع للتعديل").click();
  await page.getByRole("textbox", { name: "العنوان التفصيلي", exact: true }).fill("المزة - شارع الجلاء - بناء 12");
  await button("مراجعة التغييرات").click();
  await heading("مراجعة التعديل").waitFor();
  await button("حفظ التعديل").click();
  await visible("حُفظ تعديل الطلب 201").waitFor();
  const edit = fixture.edits.at(-1);
  assert.deepEqual([edit.p_order, edit.p_expected_status, edit.p_items], ["c1", "new", [{ product_id: "p1", qty: 3 }]]);
  assert.match(edit.p_request, /^[0-9a-f-]{36}$/);
  await visible("عدّلتِ الطلب").waitFor();
  await shot("changes-05-edit-saved");
  mark("edit: quantities, removal and address, reviewed before → after, saved once with a request id and the expected status");

  // Cancel an assigned order that moved on meanwhile: the real status comes back and the card disappears.
  await button("رجوع").click();
  await button("طلب 202، ريم الخطيب، أُسند للكابتن").click();
  await button("إلغاء الطلب").click();
  await heading("إلغاء الطلب 202").waitFor();
  assert.ok(await button("تأكيد إلغاء الطلب 202").isDisabled(), "a reason is required");
  await page.getByRole("radio", { name: "طلب مكرر", exact: true }).click();
  await shot("changes-06-cancel-sheet");
  await button("تأكيد إلغاء الطلب 202").click();
  await heading("تغيّر الطلب قبل الحفظ").waitFor();
  await visible("لم يعد التعديل متاحاً: الطلب الآن «قيد التوصيل»").waitFor();
  await shot("changes-07-moved-on");
  await button("تحديث الطلب").click();
  await page.getByLabel("قيد التوصيل", { exact: true }).filter({ visible: true }).first().waitFor();
  assert.equal(await heading("تعديل الطلب أو إلغاؤه").count(), 0, "no edit once the order is out for delivery");
  mark("cancel: an order that moved on shows its real status and the actions disappear");

  // Cancel another assigned order with a written reason.
  await button("رجوع").click();
  await button("طلب 203، هبة يوسف، أُسند للكابتن").click();
  await button("إلغاء الطلب").click();
  await page.getByRole("radio", { name: "سبب آخر", exact: true }).click();
  await page.getByRole("textbox", { name: "اكتبي السبب", exact: true }).fill("الزبونة سافرت");
  await button("تأكيد إلغاء الطلب 203").click();
  await visible("أُلغي الطلب 203").waitFor();
  await visible("ألغيتِ الطلب").waitFor();
  assert.deepEqual([fixture.cancels.at(-1).p_reason, fixture.cancels.at(-1).p_expected_status], ["الزبونة سافرت", "assigned"]);
  await shot("changes-08-cancelled");
  mark("cancel with a reason; the timeline names her cancellation");

  }
  // 1) Offline: the saved copy, its age, and an order kept on the phone.
  fixture.offline = true;
  await page.reload();
  await page.getByTestId("offline-banner").waitFor();
  await visible("دون اتصال · نسخة محفوظة").waitFor();
  await page.getByRole("tab", { name: "المنتجات", exact: true }).click();
  await openAllProducts(page);
  await button("كريم مرطّب").first().waitFor();
  await shot("changes-09-offline-catalogue");
  mark("offline: the catalogue opens from the saved copy with a clear banner and its time");
  await button("كريم مرطّب").first().click();
  await page.getByRole("textbox", { name: "ربحك لكل قطعة (ل.س)" }).fill("1000");
  await button("أضيفي إلى السلة").click();
  await button("عرض السلة").click();
  await page.getByTestId("profit-discard").click();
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
  await button("مراجعة السعر وأجرة التوصيل").click();
  await heading("مراجعة الطلب دون اتصال").waitFor().catch(async () => visible("مراجعة الطلب دون اتصال").waitFor());
  await visible("51,000 ل.س").waitFor();
  await shot("changes-10-offline-review");
  await button("حفظ الطلب وإرساله عند الاتصال").click();
  // The web build names «هذا الجهاز» (it may run on a computer); the phone apps keep «هذا الهاتف».
  await visible("حُفظ الطلب على هذا الجهاز").waitFor();
  await visible("بانتظار الاتصال").waitFor();
  assert.equal(fixture.submits.length, 0, "nothing left the phone while offline");
  await shot("changes-11-queued");
  await button("العودة إلى طلباتي").click();
  await page.getByTestId("outbox-panel").waitFor();
  await shot("changes-12-outbox-offline");
  mark("offline order: priced from the saved catalogue, kept with its request id, shown as waiting");

  // Back online with a changed price: the order waits for her decision, then is sent exactly once.
  fixture.offline = false;
  fixture.priceBump = 500;
  await page.getByTestId("offline-banner").getByRole("button", { name: "إعادة المحاولة", exact: true }).click();
  await page.getByTestId("offline-banner").waitFor({ state: "hidden" });
  await visible("تحتاج مراجعتك").waitFor();
  await visible("تغيّر سعر المنتجات منذ حفظ الطلب.").waitFor();
  assert.equal(fixture.submits.length, 0, "a changed price is never sent without her");
  await shot("changes-13-needs-review");
  await button("اعتماد السعر الجديد وإرسال").click();
  await visible("تم الإرسال").waitFor();
  assert.equal(fixture.submits.length, 1);
  assert.equal(fixture.submits[0].p_revision, "rev-500");
  await shot("changes-14-sent");
  mark("reconnect: a price change asks her first; the accepted order is sent once with the new revision");

  fs.writeFileSync(path.join(out, "changes-review.json"), JSON.stringify(report, null, 2));
}

module.exports = { createChangesFixture, runChangesReview };
