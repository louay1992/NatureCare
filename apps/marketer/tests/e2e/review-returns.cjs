// Partial returns in «طلباتي» (server 20261205194500, from the console's return receipts of 20261205140000), against
// synthetic server answers only: the list tag on a delivered order, the order's returned pieces (kept and back), the
// receipts newest first with her own reversed profit and points, each line's returned pieces, the refunded value and
// net products, her profit after the returns, the timeline step that is not a second delivery, a whole order returned
// in receipts, an untouched delivered order, hidden amounts, and the way back to the list.
// REVIEW_RETURNS=1 node tests/e2e/web-journey.cjs <web export> <evidence directory>
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

function createReturnsFixture() {
  const ago = (h) => new Date(Date.now() - h * 3600000).toISOString();
  const base = { customer_phone: "0933111222", customer_address: "المزة - شارع الجلاء", customer_note: null, assignment_reason: null,
    province: "دمشق", area: "المزة", area_id: "a1", adjustments: [], created_at: ago(96), delivery_fee: 5000,
    payment: { delivery_mode: "street", door_fee: 0, area_fee: 5000, method: "cash", status: "due", method_label: "نقداً عند الاستلام" } };
  const order = (o) => { o.items_total = o.items.reduce((a, i) => a + i.unit_price * i.qty, 0); o.total = o.items_total + o.delivery_fee; return o; };
  const rose = (qty, returned) => ({ product_id: "p1", name: "سيروم ماء الورد للبشرة الحساسة والجافة", qty, returned_qty: returned, unit_price: 30000, profit: 4000, points_per_unit: 3 });
  const oil = (qty, returned) => ({ product_id: "p2", name: "زيت الأرغان", qty, returned_qty: returned, unit_price: 20000, profit: 3000, points_per_unit: 2 });
  const state = {
    orders: [
      order({ ...base, id: "r1", order_no: 401, status: "delivered", customer_name: "لمى الشامي", delivered_at: ago(72), status_at: ago(72),
        items: [rose(3, 2), oil(2, 1)], refunded_total: 80000, returns: [
          { id: "rc1", at: ago(48), pieces: 1, items: [{ name: "سيروم ماء الورد للبشرة الحساسة والجافة", qty: 1 }], profit: 4000, points: 3 },
          { id: "rc2", at: ago(20), pieces: 2, items: [{ name: "سيروم ماء الورد للبشرة الحساسة والجافة", qty: 1 }, { name: "زيت الأرغان", qty: 1 }], profit: 7000, points: 5 },
        ] }),
      order({ ...base, id: "r2", order_no: 402, status: "delivered", customer_name: "هالة العلي", delivered_at: ago(60), status_at: ago(60),
        items: [rose(1, 0)], refunded_total: 0, returns: [] }),
      order({ ...base, id: "r3", order_no: 403, status: "returned", customer_name: "سوسن حداد", delivered_at: ago(90), status_at: ago(10),
        items: [oil(2, 2)], refunded_total: 40000, returns: [
          { id: "rc3", at: ago(30), pieces: 1, items: [{ name: "زيت الأرغان", qty: 1 }], profit: 3000, points: 2 },
          { id: "rc4", at: ago(10), pieces: 1, items: [{ name: "زيت الأرغان", qty: 1 }], profit: 3000, points: 2 },
        ] }),
    ],
  };
  const events = {
    r1: [{ status: "new", at: ago(96), kind: "created" }, { status: "delivered", at: ago(72), kind: "status" },
      { status: "delivered", at: ago(48), kind: "partial_return" }, { status: "delivered", at: ago(20), kind: "partial_return" }],
    r3: [{ status: "new", at: ago(96), kind: "created" }, { status: "delivered", at: ago(90), kind: "status" },
      { status: "delivered", at: ago(30), kind: "partial_return" }, { status: "returned", at: ago(10), kind: "status" }],
  };
  state.route = (r, u, j) => {
    const name = u.pathname.split("/").pop();
    const body = () => JSON.parse(r.request().postData() || "{}");
    if (name === "marketer_order_history" || name === "commerce_my_orders") { j(state.orders); return true; }
    if (name === "commerce_my_order_events") { j(events[body().p_order] ?? [{ status: "delivered", at: ago(60), kind: "status" }]); return true; }
    return false;
  };
  return state;
}

async function runReturnsReview({ page, shot, out }) {
  const button = (name) => page.getByRole("button", { name, exact: true });
  const heading = (name) => page.getByRole("heading", { name, exact: true });
  const visible = (text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();
  const id = (testId) => page.getByTestId(testId).filter({ visible: true }).first();
  const report = { scope: "React Native Web; synthetic RPC responses; no production calls", viewport: page.viewportSize(),
    reducedMotion: process.env.REDUCED_MOTION === "1", theme: process.env.DESIGN_THEME || "nature", text: process.env.DESIGN_TEXT_SIZE || "normal", checks: [] };
  const mark = (check) => { report.checks.push(check); console.log("returns-review:", check); };
  // Bring an element to the middle of the screen before a capture (scrollIntoViewIfNeeded leaves it at an edge).
  const centre = async (locator) => { await locator.evaluate((el) => el.scrollIntoView({ block: "center" })); await page.waitForTimeout(300); };
  const noHorizontalScroll = async (where) => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
    `${where}: no horizontal scroll`);

  await page.getByRole("textbox", { name: "رقم الموبايل", exact: true }).fill("0912345678");
  await page.getByRole("textbox", { name: "كلمة المرور", exact: true }).fill("good");
  await button("تسجيل الدخول").click();
  await heading("أهلاً ليلى").waitFor();
  if (report.theme === "night" || report.text === "larger") {
    await page.getByRole("tab", { name: "حسابي", exact: true }).click();
    await button("مظهر التطبيق").click();
    if (report.theme === "night") await page.getByRole("radio", { name: "ليلي", exact: true }).click();
    if (report.text === "larger") await page.getByRole("radio", { name: "أكبر", exact: true }).click();
    await button("مراجعة التغييرات").click();
    await button("اعتماد المظهر").click();
    await heading("مظهر التطبيق").waitFor({ state: "hidden" });
  }

  // 1) The list: the delivered order with returns carries its tag and her kept profit; the untouched one has no tag.
  await page.getByRole("tab", { name: "طلباتي", exact: true }).click();
  const card = page.getByRole("button", { name: /^طلب 401، لمى الشامي، تم التسليم، مرتجع جزئي · 3 قطع/ }).first();
  await card.waitFor();
  await id("order-return-tag-r1").waitFor();
  assert.equal(await page.getByTestId("order-return-tag-r2").count(), 0, "an untouched delivered order has no return tag");
  assert.equal(await page.getByTestId("order-return-tag-r3").count(), 0, "a whole return says so in its status, not as a partial tag");
  assert.match(await card.innerText(), /7,000/, "the card's delivery profit is what she keeps after the returns");
  await centre(card);
  await noHorizontalScroll("orders list");
  await shot("returns-01-list-tag");
  mark("list: «مرتجع جزئي · 3 قطع» on the delivered order, read out with the card; kept profit 7,000; no tag on the untouched or the fully returned order");

  // 2) The order: what stayed with the customer, what came back, and the receipts newest first.
  await card.click();
  await id("order-returns-card").waitFor();
  await visible("قطع عادت من الطلب").waitFor();
  await visible("بقي الطلب مسلّماً. عُكست حصة القطع المرتجعة فقط من ربحك ونقاطك، وبقي ربح القطع التي احتفظ بها الزبون.").waitFor();
  const parts = await id("order-returns-parts").innerText();
  assert.match(parts, /بقيت مع الزبون[\s\S]*2 قطع/); assert.match(parts, /عادت[\s\S]*3 قطع/);
  const receipts = await id("order-returns-receipts").innerText();
  assert.ok(receipts.indexOf("مرتجع 2 قطع") < receipts.indexOf("مرتجع 1 قطعة"), "the newest receipt comes first");
  assert.match(receipts, /زيت الأرغان × 1/); assert.match(receipts, /عُكس من ربحك 7,000 ل\.س · ومن نقاطك 5 نقاط/); assert.match(receipts, /عُكس من ربحك 4,000 ل\.س · ومن نقاطك 3 نقاط/);
  assert.doesNotMatch(receipts, /ملاحظة|note/i, "no console note");
  await centre(id("order-returns-card"));
  await noHorizontalScroll("order detail");
  await shot("returns-02-detail-card");
  mark("detail: kept 2 and back 3 in the shared parts bar; two receipts newest first with pieces, «عُكس من ربحك 7,000 ل.س · ومن نقاطك 5 نقاط»; no console note");

  // 3) The lines and the money: returned pieces per line, the refunded value, net products, then her profit.
  await visible("عاد منه").waitFor();
  await visible("قيمة القطع المعادة للزبون").waitFor();
  await visible("صافي المنتجات بعد المرتجع").waitFor();
  await visible("2 من 3 · 60,000 ل.س").waitFor();
  await visible("50,000 ل.س").waitFor();
  await centre(visible("صافي المنتجات بعد المرتجع"));
  await shot("returns-03-lines");
  const profit = id("order-returns-profit");
  await centre(profit);
  const steps = await profit.innerText();
  assert.match(steps, /ربح البنود قبل المرتجع[\s\S]*18,000/); assert.match(steps, /حصة القطع المرتجعة[\s\S]*\u200e−11,000 ل\.س/); assert.match(steps, /ربحك بعد المرتجع[\s\S]*7,000/);
  await visible("عُكست 8 نقاط للقطع المرتجعة، وبقيت نقاط ما احتفظ به الزبون.").waitFor();
  await visible("\u200e−80,000 ل.س").waitFor();
  await visible("النقاط المحصّلة بعد التسليم").waitFor();
  await page.waitForTimeout(700);
  await shot("returns-04-profit");
  mark("lines: «عاد منه 2 من 3» with its value; refunded 80,000 and net products 50,000; profit 18,000 − 11,000 = 7,000 in the shared waterfall; 5 points kept");

  // 4) The timeline names each receipt as its own step, never a second delivery.
  const steps2 = page.getByText("مرتجع جزئي · بقي الطلب مسلّماً", { exact: true }).filter({ visible: true });
  await button(/عرض كل المراحل/).click().catch(() => {});
  await page.getByRole("button", { name: /^عرض كل المراحل/ }).first().click().catch(() => {});
  await steps2.first().waitFor();
  assert.equal(await steps2.count(), 2);
  await centre(steps2.first());
  await shot("returns-05-timeline");
  mark("timeline: two «مرتجع جزئي · بقي الطلب مسلّماً» steps after one delivery");

  // 5) Back to the list, then the whole order returned in receipts.
  await button("رجوع").first().click();
  await card.waitFor();
  await page.getByRole("button", { name: /^طلب 403، سوسن حداد/ }).first().click();
  await id("order-returns-card").waitFor();
  await visible("عاد الطلب كاملاً").waitFor();
  await visible("عادت كل القطع على دفعات، فعُكست حصتها كلها من ربحك ونقاطك.").waitFor();
  assert.equal(await page.getByTestId("order-returns-profit").count(), 0, "a whole return shows no kept profit");
  await centre(id("order-returns-card"));
  await shot("returns-06-whole-return");
  mark("a whole order returned in two receipts: «عاد الطلب كاملاً», its receipts, and no kept-profit waterfall");

  // 6) The untouched delivered order shows nothing of returns.
  await button("رجوع").first().click();
  await page.getByRole("button", { name: /^طلب 402، هالة العلي/ }).first().click();
  await visible("ربح التسليم").waitFor();
  assert.equal(await page.getByTestId("order-returns-card").count(), 0);
  assert.equal(await page.getByText("عاد منه", { exact: true }).count(), 0);
  mark("an untouched delivered order shows no returns card or returned line");

  // 7) Hidden amounts: no amount and no proportional bar for her profit.
  await button("رجوع").first().click();
  await page.getByRole("tab", { name: "حسابي", exact: true }).click();
  await page.getByRole("switch", { name: "إخفاء المبالغ والأرباح", exact: true }).click();
  await page.getByRole("tab", { name: "طلباتي", exact: true }).click();
  await card.click();
  await id("order-returns-card").waitFor();
  assert.equal(await page.getByTestId("order-returns-profit").count(), 0, "hidden amounts hide the waterfall's bars too");
  const hidden = await id("order-returns-receipts").innerText();
  assert.doesNotMatch(hidden, /\d,\d{3}/, "no amount in the receipts");
  await centre(id("order-returns-card"));
  await shot("returns-07-hidden-amounts");
  mark("hidden amounts: receipts and the refunded value show ••••, and the profit waterfall gives way to masked rows");

  fs.writeFileSync(path.join(out, "returns-review.json"), JSON.stringify(report, null, 2));
}

module.exports = { createReturnsFixture, runReturnsReview };
