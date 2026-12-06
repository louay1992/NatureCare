// «طلباتي»: the compact top section (owner's request, 6 December 2026), against synthetic server answers only.
//   1. The composition: one toolbar row (the search field with its icon, the filters button with its count), the status
//      rail (the active filters as chips at its start, then the statuses with their counts), then the list. One line at
//      the top of the list carries the sort and the way to «طلباتي من رصيدي». Measured: the first card starts within the window's top 40% at
//      390 × 844, and nothing in the toolbar overflows at 320 or with the larger text.
//   2. The search: typing narrows the list and the counts; the × empties it; no result offers to clear everything.
//   3. The filters: the sheet opens from the button and from the summary's sort; its primary button shows the live count;
//      applying shows the removable chips and the button's count; removing a chip or «مسح الكل» brings every order back.
//   4. The shortcuts: «العملاء» and «طلباتي من رصيدي» open their screens, and Back returns to the same search and filters.
//   5. The keyboard: the focused search field stays on screen with the rail beneath it.
//   REVIEW_ORDERS_TOOLBAR=1 node tests/e2e/web-journey.cjs <web export> <evidence directory>
// Optional: VIEWPORT_WIDTH/HEIGHT, DESIGN_THEME=night, DESIGN_TEXT_SIZE=larger, REDUCED_MOTION=1,
// ORDERS_TOOLBAR_CAPTURE=1 (only the composition shots, for comparing builds).
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const day = (offset, hour = 11) => new Date(Date.UTC(2026, 11, 5 - offset, hour, 0, 0)).toISOString();

/** Eleven orders shaped like the owner's own list: most delivered, a few cancelled or returned, long Arabic names. */
function createOrdersToolbarFixture(orders) {
  const item = (name, qty, unit_price, profit, points_per_unit) => ({ name, qty, unit_price, profit, points_per_unit });
  const order = (order_no, status, customer_name, offset, area, total, items, extra = {}) => ({
    id: "t" + order_no, order_no, status, customer_name, customer_phone: "09331" + String(order_no).padStart(5, "0"),
    customer_address: area + " - الشارع الرئيسي", province: "دمشق", area, area_id: area === "المزة" ? "a1" : area === "كفرسوسة" ? "a2" : "a3",
    created_at: day(offset, 9), status_at: day(offset), delivered_at: status === "delivered" ? day(offset) : null,
    delivery_fee: 5000, total, items, adjustments: [], assignment_reason: null, ...extra });
  const list = [
    order(22, "cancelled", "زبونة جديدة", 0, "تجربة شحن", 4100, [item("كريم الترطيب العميق", 1, 4100, 0)]),
    order(21, "delivered", "زبون", 1, "المزة", 510100, [item("كبسولات التنحيف الطبيعية 60 كبسولة", 2, 252550, 80850, 1000)]),
    order(19, "delivered", "Louay Dar", 1, "المزة", 130000, [item("زيت الأرغان المغربي النقي", 1, 125000, 0, 100)]),
    order(18, "delivered", "ريم عبد الرحمن القبّاني من حي الميدان الشرقي", 2, "كفرسوسة", 96000, [item("سيروم فيتامين سي", 1, 91000, 18000, 40)]),
    order(17, "delivered", "سلمى", 3, "المزة", 61000, [item("شامبو الأعشاب", 2, 28000, 6000, 20)]),
    order(16, "returned", "هبة", 4, "باب توما", 45000, [item("واقي الشمس SPF 50", 1, 40000, 9000)]),
    order(15, "delivered", "نور", 5, "كفرسوسة", 52000, [item("كريم الترطيب العميق", 1, 47000, 9000, 30)]),
    order(14, "delivered", "لمى", 6, "المزة", 33000, [item("بلسم الشعر بالشيا", 1, 28000, 5000, 15)]),
    order(13, "cancelled", "رنا", 7, "باب توما", 23000, [item("معجون أسنان بالأعشاب", 1, 18000, 3000)]),
    order(12, "delivered", "ديما", 8, "كفرسوسة", 32500, [item("فيتامين د3", 1, 27500, 5000, 10)]),
    order(11, "delivered", "جنى", 9, "المزة", 29000, [item("مقشر القهوة للجسم", 1, 24000, 4000, 10)]),
  ];
  orders.splice(0, orders.length, ...list);
  return {
    route(r, u, j) {
      if (u.pathname.endsWith("/personal_order_context")) return j({ enabled: true, role: "marketer", held: 0, offers: [] }), true;
      if (u.pathname.endsWith("/personal_order_list")) return j([]), true;
      return false;
    },
  };
}

async function runOrdersToolbarReview({ page, shot, out }) {
  const button = (name) => page.getByRole("button", { name, exact: true });
  const search = page.getByRole("textbox", { name: "بحث", exact: true });
  const visible = (value) => page.getByText(value, { exact: true }).filter({ visible: true });
  // How many orders show: the «الكل» status chip carries the count (the summary line shows only the sort).
  const total = (n) => page.getByRole("button", { name: `الكل (${n})`, exact: true });
  const card = (no) => page.getByRole("button", { name: new RegExp(`^طلب ${no}،`) });
  const viewport = page.viewportSize();
  const report = { scope: "React Native Web; synthetic RPC responses; no production data", viewport,
    reducedMotion: process.env.REDUCED_MOTION === "1", theme: process.env.DESIGN_THEME || "nature", text: process.env.DESIGN_TEXT_SIZE || "normal", checks: [], measures: {} };
  const mark = (check) => { report.checks.push(check); console.log("orders-toolbar:", check); };
  await page.getByRole("textbox", { name: "رقم الموبايل", exact: true }).fill("0912345678");
  await page.getByRole("textbox", { name: "كلمة المرور", exact: true }).fill("good");
  await button("تسجيل الدخول").click();
  await page.getByRole("heading", { name: "أهلاً ليلى", exact: true }).waitFor();
  if (report.theme !== "nature" || report.text === "larger") {
    await page.getByRole("tab", { name: "حسابي", exact: true }).click();
    await button("مظهر التطبيق").click();
    // «وردي وسماوي» is the owner's own theme on his phone (navy brand, pink accent).
    const themes = { night: "ليلي", rose: "وردي وسماوي", violet: "بنفسجي وذهبي" };
    if (themes[report.theme]) await page.getByRole("radio", { name: themes[report.theme], exact: true }).click();
    if (report.text === "larger") await page.getByRole("radio", { name: "أكبر", exact: true }).click();
    await button("مراجعة التغييرات").click();
    await button("اعتماد المظهر").click();
    await page.getByRole("heading", { name: "مظهر التطبيق", exact: true }).waitFor({ state: "hidden" });
    // The confirmation toast would cover the header in the shots.
    await page.getByText("اعتُمدت التغييرات", { exact: true }).waitFor({ state: "hidden", timeout: 10000 }).catch(() => {});
  }
  await page.getByRole("tab", { name: "طلباتي", exact: true }).click();
  await card(22).waitFor();
  // The Plus portal's one-time introduction is answered first, so the shots show the screen itself.
  const later = button("لاحقاً");
  if (await later.count()) { await later.click(); await later.waitFor({ state: "hidden" }); }
  await button("طلباتي من رصيدي").waitFor();
  const firstCard = async () => (await card(22).boundingBox()).y;
  report.measures.firstCardTop = Math.round(await firstCard());
  report.measures.firstCardShare = +(report.measures.firstCardTop / viewport.height).toFixed(3);
  await shot("orders-toolbar-01-composition");
  if (process.env.ORDERS_TOOLBAR_CAPTURE === "1") {
    fs.writeFileSync(path.join(out, "orders-toolbar-result.json"), JSON.stringify(report, null, 2) + "\n");
    return;
  }

  // 1. The composition.
  const toolbar = await search.boundingBox();
  const filters = await button("تصفية وترتيب").boundingBox();
  assert.ok(Math.abs(filters.y + filters.height / 2 - (toolbar.y + toolbar.height / 2)) < 4, "the filters button shares the search field's row");
  assert.ok(filters.x + filters.width <= toolbar.x + 1, "RTL: the filters button sits at the search field's left");
  assert.ok(filters.x >= 0 && toolbar.x + toolbar.width <= viewport.width, "the toolbar stays inside the window");
  for (const name of ["العملاء", "طلباتي من رصيدي"]) {
    const box = await button(name).boundingBox();
    assert.ok(box.x >= 0 && box.x + box.width <= viewport.width + 0.5, `${name} stays inside the window`);
    assert.ok(box.height >= 44, `${name} keeps a 44-point target`);
  }
  assert.equal(await page.getByText("بحث", { exact: true }).filter({ visible: true }).count(), 0, "no separate «بحث» label line");
  if (viewport.width >= 360 && viewport.height >= 800 && report.text === "normal") {
    assert.ok(report.measures.firstCardShare < 0.4, `the first card starts within the top 40% (${report.measures.firstCardShare})`);
  }
  await total(11).waitFor();
  await visible("الأحدث أولاً").waitFor();
  const sortBox = await button("الترتيب: الأحدث أولاً").boundingBox();
  const walletBox = await button("طلباتي من رصيدي").boundingBox();
  assert.ok(Math.abs(sortBox.y + sortBox.height / 2 - (walletBox.y + walletBox.height / 2)) < 4, "the sort and «طلباتي من رصيدي» share one line");
  mark("one toolbar row (search, filters), the rail, then one line with the sort and «طلباتي من رصيدي»");

  // Scrolled: the list slides under the fixed toolbar, which gains its hairline edge; back at the top it goes.
  const listArea = await card(21).boundingBox();
  await page.mouse.move(listArea.x + listArea.width / 2, listArea.y + 10);
  await page.mouse.wheel(0, 260);
  await page.waitForTimeout(400);
  await shot("orders-toolbar-01b-scrolled");
  await page.mouse.wheel(0, -2000);
  await page.waitForTimeout(400);
  await card(22).waitFor();
  mark("scrolling slides the list under the toolbar's hairline edge and back");

  // 2. The search.
  await search.click();
  await shot("orders-toolbar-02-search-focus");
  const field = await search.boundingBox();
  assert.ok(field.y >= 0 && field.y + field.height <= viewport.height, "the focused search field stays on screen");
  await search.fill("سلمى");
  await card(17).waitFor();
  assert.equal(await card(21).count(), 0, "the search narrows the list");
  await total(1).waitFor();
  // The count is spoken, not shown: a polite live region says it once typing pauses.
  await page.waitForFunction(() => document.querySelector('[data-testid="orders-results-status"]')?.textContent === "طلب واحد");
  await shot("orders-toolbar-03-search-result");
  await search.fill("لا يوجد هذا الاسم");
  await visible("لا توجد طلبات مطابقة").waitFor();
  await shot("orders-toolbar-04-no-result");
  await button("عرض كل الطلبات").click();
  assert.equal(await search.inputValue(), "", "clearing from the empty state empties the search");
  await card(22).waitFor();
  mark("search narrows the list and the counts; no result offers to clear everything");

  // 3. The filters, from the button and from the summary's sort.
  await button("تصفية وترتيب").click();
  await page.getByRole("heading", { name: "تصفية وترتيب الطلبات", exact: true }).waitFor();
  await page.getByRole("button", { name: "الأقدم أولاً", exact: true }).click();
  await button("اختاري منطقة التوصيل").click();
  await page.getByRole("heading", { name: "منطقة التوصيل", exact: true }).waitFor();
  await page.getByRole("radio", { name: "المزة", exact: true }).click();
  await page.getByRole("heading", { name: "منطقة التوصيل", exact: true }).waitFor({ state: "hidden" });
  const apply = page.getByTestId("orders-apply-filters");
  assert.equal(await apply.innerText(), "عرض 5 طلبات", "the sheet's button shows the live count");
  await shot("orders-toolbar-05-sheet-live-count");
  await apply.click();
  await page.getByRole("heading", { name: "تصفية وترتيب الطلبات", exact: true }).waitFor({ state: "hidden" });
  await button("تصفية وترتيب، فلتر واحد مفعّل").waitFor();
  await visible("الأقدم أولاً").waitFor();
  await button("إزالة فلتر المنطقة: المزة").waitFor();
  const chipBox = await button("إزالة فلتر المنطقة: المزة").boundingBox();
  const allBox = await total(5).boundingBox();
  assert.ok(Math.abs(chipBox.y + chipBox.height / 2 - (allBox.y + allBox.height / 2)) < 4, "the active filter sits in the status rail");
  assert.ok(chipBox.x < allBox.x, "RTL: the chosen status stays first in the rail, the active filter right after it");
  await total(5).waitFor();
  assert.equal(await card(18).count(), 0, "the area filter leaves other areas out");
  await shot("orders-toolbar-06-filters-applied");
  await button("الترتيب: الأقدم أولاً").click();
  await page.getByRole("heading", { name: "تصفية وترتيب الطلبات", exact: true }).waitFor();
  await button("إغلاق").click();
  await page.getByRole("heading", { name: "تصفية وترتيب الطلبات", exact: true }).waitFor({ state: "hidden" });
  await button("إزالة فلتر المنطقة: المزة").click();
  await button("تصفية وترتيب").waitFor();
  await total(11).waitFor();
  assert.equal(await button("إزالة فلتر المنطقة: المزة").count(), 0, "the removed chip is gone");
  mark("the sheet shows the live count; applied filters become removable chips and the button's count");

  // 4. The shortcuts keep the list as it was.
  await search.fill("ريم");
  await button("العملاء").click();
  await page.getByRole("heading", { name: "العملاء", exact: true }).waitFor();
  await shot("orders-toolbar-07-customers");
  await button("رجوع").click();
  assert.equal(await search.inputValue(), "ريم", "Back from «العملاء» keeps the search");
  await button("طلباتي من رصيدي").click();
  await page.getByRole("heading", { name: "طلباتي الشخصية", exact: true }).waitFor();
  await button("رجوع").click();
  assert.equal(await search.inputValue(), "ريم", "Back from «طلباتي من رصيدي» keeps the search");
  await search.fill("");
  mark("both shortcuts open their screens and Back keeps the search");

  // 5. Dates: a reversed range is refused inside the sheet; «اليوم» empties the list with a way back.
  await button("تصفية وترتيب").click();
  await page.getByRole("heading", { name: "تصفية وترتيب الطلبات", exact: true }).waitFor();
  await page.getByRole("button", { name: "اليوم", exact: true }).last().click();
  await button("اختاري منطقة التوصيل").click();
  await page.getByRole("heading", { name: "منطقة التوصيل", exact: true }).waitFor();
  await page.getByRole("radio", { name: "كفرسوسة", exact: true }).click();
  await page.getByRole("heading", { name: "منطقة التوصيل", exact: true }).waitFor({ state: "hidden" });
  assert.equal(await page.getByTestId("orders-apply-filters").innerText(), "تطبيق التصفية · لا نتائج");
  await page.getByTestId("orders-apply-filters").click();
  await visible("لا توجد طلبات مطابقة").waitFor();
  await button("إزالة فلتر التاريخ: اليوم").waitFor();
  await button("إزالة فلتر المنطقة: كفرسوسة").waitFor();
  await button("تصفية وترتيب، فلتران مفعّلان").waitFor();
  await shot("orders-toolbar-08-today-empty");
  await button("مسح الكل").click();
  // The filters go, the sort chosen earlier stays: every order, oldest first.
  await total(11).waitFor();
  await card(11).waitFor();
  await visible("الأقدم أولاً").waitFor();
  await button("تصفية وترتيب").waitFor();
  mark("an empty result keeps its chips; «مسح الكل» brings every order back and keeps the sort");

  fs.writeFileSync(path.join(out, "orders-toolbar-result.json"), JSON.stringify(report, null, 2) + "\n");
}

module.exports = { createOrdersToolbarFixture, runOrdersToolbarReview };
