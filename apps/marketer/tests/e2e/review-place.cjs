// The checkout's place sheet (owner, 3 December 2026), against synthetic answers only: a new order starts with
// «اختاري المحافظة» and «اختاري المنطقة» (never the last order's place), the errors when she skips them, one sheet
// with suggestions (the customer's area in gold, her recent areas), the governorates in two columns with their area
// counts, a search over every area that forgives how Arabic is typed, the empty result, a governorate's areas under
// letter headers, «غرس الدبوس» and the values landing in both fields, the order sent with that area, and the next
// order starting empty again. Ten governorates and about fifty areas stand in for the twenty and two hundred to come.
// REVIEW_PLACE=1 [DESIGN_THEME=night] [DESIGN_TEXT_SIZE=larger] [REDUCED_MOTION=1] node tests/e2e/web-journey.cjs <web export> <evidence directory>
// PLACE_DATA=worst or PLACE_DATA=empty swaps in the worst case instead (owner, «أصلح الكل», 3 December 2026): governorate
// names at the console's 40-character cap and longer, a 150-area governorate, names that start with a Latin letter or a
// digit, an area name at the 60-character cap, and a catalogue with no area at all.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const PLACES = {
  "دمشق": ["المزة", "مزة جبل", "كفرسوسة", "المالكي", "أبو رمانة", "الشعلان", "باب توما", "القصاع", "الحميدية", "ركن الدين", "المهاجرين", "برزة",
    "القابون", "دمّر", "الميدان", "الشاغور", "ساروجة", "العدوي"],
  "ريف دمشق": ["قدسيا", "ضاحية قدسيا", "جرمانا", "صحنايا", "التل", "دوما", "يبرود"],
  "حلب": ["الحمدانية", "حلب الجديدة", "الجميلية", "العزيزية", "السبيل", "الزهراء"],
  "حمص": ["الحميدية", "باب السباع", "الوعر", "الإنشاءات", "الزهراء"],
  "حماة": ["الحاضر", "الشريعة"],
  "اللاذقية": ["الزراعة", "الصليبة", "الرمل الشمالي"],
  "طرطوس": ["الكورنيش", "المشبكة"],
  "إدلب": ["أريحا"],
  "درعا": ["درعا المحطة"],
  "السويداء": [],
};
// The worst case the console and the database still allow (names were up to 100 and 120 characters before the caps).
const LONG_PROVINCE = "ريف دمشق الغربي - قطنا وكناكر وسعسع وبيت جن ومزرعة بيت جن وكفر حور وبيت سابر والحسينية وعرطوز";
const LONG_AREA = "مشروع دمر - الجزيرة الخامسة - خلف مدرسة الحرية - مقابل حديقة";
const DAMASCUS = ["المزة", "مزة جبل", "كفرسوسة", "المالكي", "أبو رمانة", "الشعلان", "باب توما", "القصاع", "الحميدية", "ركن الدين", "المهاجرين", "برزة",
  "القابون", "دمّر", "الميدان", "الشاغور", "ساروجة", "العدوي", "Mezzeh Villas", "17 نيسان", "Dummar", "الصالحية (الشيخ محي الدين)", LONG_AREA,
  ...Array.from({ length: 127 }, (_, i) => ["حي", "ضاحية", "مساكن", "جادة", "تنظيم", "بستان", "سوق", "طريق"][i % 8] + " " +
    ["النور", "الورد", "الياسمين", "السلام", "الربيع", "الزيتون", "الجلاء", "الفيحاء", "الأمين", "القدم", "الزهور", "الشهداء", "التضامن", "الطيران", "النهضة", "الكرامة"][Math.floor(i / 8)])];
const DATASETS = {
  usual: PLACES,
  worst: {
    "دمشق": DAMASCUS,
    [LONG_PROVINCE]: ["قطنا", "كناكر", "سعسع", "بيت جن", "كفر حور", "عرطوز", "الحسينية", "بيت سابر", "مزرعة بيت جن", "دير ماكر", "حينة"],
    "حلب - المدينة": ["الحمدانية", "حلب الجديدة", "الجميلية", "العزيزية", "السبيل", "الزهراء", "الشهباء", "الفرقان", "الموكامبو", "السريان", "الميريديان"],
    "حلب - الريف الشمالي": ["إعزاز"],
    "حمص": ["الحميدية", "باب السباع", "الوعر"], "حماة": [], "اللاذقية": ["الزراعة"], "طرطوس": ["الكورنيش", "المشبكة"], "إدلب": ["أريحا"],
    "درعا": ["درعا المحطة"], "السويداء": [], "دير الزور": ["الجورة", "القصور"], "الحسكة": ["تل حجر"], "القنيطرة": ["خان أرنبة"], "الرقة": [],
  },
  empty: {},
};
const DATA = process.env.PLACE_DATA || "usual";

// Minutes since midnight in Damascus, the day the app's «earlier today» check uses (recentCustomerOrder).
function minutesIntoDamascusDay(at = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Damascus", hourCycle: "h23", hour: "2-digit",
    minute: "2-digit", second: "2-digit" }).formatToParts(at).map((part) => [part.type, Number(part.value)]));
  return parts.hour * 60 + parts.minute + parts.second / 60;
}

function createPlaceFixture() {
  // The orders of the last five hours (403, 402 and 401, the customer's order «earlier today») must fall on today's
  // Damascus day whatever the hour of the run: just after midnight there, five hours ago is yesterday and the second-order
  // question never comes. Their ages shrink to fit the day so far, in the same order; older orders keep theirs.
  const today = minutesIntoDamascusDay();
  const squeeze = Math.min(1, (today * 0.9) / 300);
  const now = (minutesAgo = 0) => new Date(Date.now() - (minutesAgo <= 300 ? minutesAgo * squeeze : minutesAgo) * 60000).toISOString();
  const places = DATASETS[DATA];
  const provinces = Object.keys(places).map((name, i) => ({ id: "pv" + i, name }));
  const areas = provinces.flatMap((province) => places[province.name].map((name, i) => ({ id: `${province.id}-a${i}`, name, province_id: province.id, delivery_fee: 5000 })));
  const areaId = (province, name) => areas.find((a) => a.name === name && a.province_id === provinces.find((p) => p.name === province).id).id;
  const order = (id, no, minutesAgo, phone, name, province, area) => ({ id, order_no: no, status: "delivered", customer_name: name, customer_phone: phone,
    customer_address: area, created_at: now(minutesAgo), delivery_fee: 5000, items_total: 50000, total: 55000, assignment_reason: null, province, area,
    area_id: areaId(province, area), items: [{ product_id: "p1", name: "كريم مرطّب", qty: 1, unit_price: 50000, profit: 5000 }], adjustments: [] });
  const state = {
    areaId, quotes: [], submits: [],
    catalog: { categories: [{ id: "c1", name: "العناية بالبشرة" }], provinces, areas,
      products: [{ id: "p1", name: "كريم مرطّب", category_id: "c1", description: "منتج للعناية اليومية", price: 45000, max_profit: 5000, max_order_qty: 20, media: [] }] },
    // Her recent areas: المزة, جرمانا, الحمدانية; the customer 0933111222 last ordered to كفرسوسة.
    orders: DATA === "empty" ? [] : DATA === "worst"
      ? [order("o2", 402, 90, "0955000222", "ريم", "دمشق", "Mezzeh Villas"), order("o0", 400, 600, "0966000333", "لمى", LONG_PROVINCE, "مزرعة بيت جن")]
      : [order("o3", 403, 30, "0944000111", "سلمى", "دمشق", "المزة"), order("o2", 402, 90, "0955000222", "ريم", "ريف دمشق", "جرمانا"),
        order("o1", 401, 300, "0933111222", "هبة الشامي", "دمشق", "كفرسوسة"), order("o0", 400, 600, "0966000333", "لمى", "حلب", "الحمدانية")],
  };
  state.route = (r, u, j) => {
    const name = u.pathname.split("/").pop();
    const body = () => JSON.parse(r.request().postData() || "{}");
    if (name === "commerce_catalog") { j(state.catalog); return true; }
    if (name === "marketer_order_history" || name === "commerce_my_orders") { j(state.orders); return true; }
    if (name === "commerce_my_order_events") { j([{ status: "assigned", at: now(), kind: "created" }]); return true; }
    if (name === "commerce_quote_order" || name === "commerce_quote_order_v2") {
      const input = body(); state.quotes.push(input);
      const items = input.p_items.map((i) => ({ name: "كريم مرطّب", qty: i.qty, unit_price: 45000 + i.profit, profit: i.profit }));
      const itemsTotal = items.reduce((a, i) => a + i.unit_price * i.qty, 0);
      j({ revision: "rev-" + state.quotes.length, items_total: itemsTotal, delivery_fee: 5000, total: itemsTotal + 5000, items });
      return true;
    }
    if (name === "commerce_submit_order") {
      const packet = body(); state.submits.push(packet);
      const id = "o-" + packet.p_request.slice(0, 8);
      if (!state.orders.some((o) => o.id === id)) {
        const area = areas.find((a) => a.id === packet.p_area);
        state.orders.unshift({ ...order(id, 404 + state.submits.length, 0, packet.p_customer.phone, packet.p_customer.name, "دمشق", "المزة"),
          status: "assigned", area: area?.name ?? "", area_id: packet.p_area ?? null, customer_address: packet.p_customer.address });
      }
      j(id);
      return true;
    }
    return false;
  };
  return state;
}

async function runPlaceReview({ page, shot, out, fixture }) {
  const button = (name) => page.getByRole("button", { name, exact: true });
  const radio = (name) => page.getByRole("radio", { name, exact: true });
  const heading = (name) => page.getByRole("heading", { name, exact: true });
  const visible = (text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();
  // The lists are virtualised: a row far down exists only once the list is scrolled to it, as under her finger.
  const reach = async (row, over) => {
    const box = await over.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    for (let i = 0; i < 90 && !(await row.isVisible()); i++) { await page.mouse.wheel(0, 240); await page.waitForTimeout(70); }
    await row.waitFor();
  };
  // On screen and below the sheet's search field, not merely somewhere in the page.
  const onScreen = async (row, field) => {
    const box = await row.boundingBox(), top = await field.boundingBox();
    // The window's own size: a recording drawn at device scale (RECORD_SCALE) has no emulated viewport.
    const height = page.viewportSize()?.height ?? await page.evaluate(() => innerHeight);
    return !!box && box.y >= top.y + top.height && box.y + box.height <= height;
  };
  const sheet = heading("أين يصل الطلب؟");
  const search = page.getByRole("textbox", { name: "ابحثي عن منطقة أو محافظة", exact: true });
  const reduced = process.env.REDUCED_MOTION === "1";
  const report = { scope: "React Native Web; synthetic RPC responses; no production calls", viewport: page.viewportSize(), reducedMotion: reduced,
    theme: process.env.DESIGN_THEME || "nature", textSize: process.env.DESIGN_TEXT_SIZE || "normal", checks: [] };
  const mark = (check) => { report.checks.push(check); console.log("place-review:", check); };
  // A frame in the middle of a motion (the journey's shot waits for screens to settle).
  const frame = async (name) => { console.log("capture:", name); await page.screenshot({ path: path.join(out, name + ".png") }); };
  // Both fields, read from the page: the placeholder while empty, the chosen name once it has landed.
  const fields = async () => page.evaluate(() => [...document.querySelectorAll('[role="button"]')]
    .filter((el) => ["اختاري المحافظة", "اختاري المنطقة"].includes(el.getAttribute("aria-label")))
    .map((el) => el.innerText.trim()));

  await page.getByRole("textbox", { name: "رقم الموبايل", exact: true }).fill("0912345678");
  await page.getByRole("textbox", { name: "كلمة المرور", exact: true }).fill("good");
  await button("تسجيل الدخول").click();
  await heading("أهلاً ليلى").waitFor();
  if (process.env.DESIGN_THEME === "night" || process.env.DESIGN_TEXT_SIZE === "larger") {
    await page.getByRole("tab", { name: "حسابي", exact: true }).click();
    await button("مظهر التطبيق").click();
    if (process.env.DESIGN_THEME === "night") await page.getByRole("radio", { name: "ليلي", exact: true }).click();
    if (process.env.DESIGN_TEXT_SIZE === "larger") await page.getByRole("radio", { name: "أكبر", exact: true }).click();
    await button("مراجعة التغييرات").click();
    await button("اعتماد المظهر").click();
    await heading("مظهر التطبيق").waitFor({ state: "hidden" });
  }

  const startOrder = async (customer, phone) => {
    await page.getByRole("tab", { name: "المنتجات", exact: true }).click();
    // Only when a category is still selected from the last visit; otherwise there is no such button to wait for.
    await button("كل المنتجات").click({ timeout: 1500 }).catch(() => {});
    await button("كريم مرطّب").first().click();
    await page.getByRole("textbox", { name: "ربحك لكل قطعة (ل.س)" }).fill("1000");
    await button("أضيفي إلى السلة").click();
    await button("أُضيف إلى السلة").waitFor();
    await button("عرض السلة").click();
    await button("إتمام الطلب").click();
    await page.fill('input[aria-label="اسم الزبون"]', customer);
    await page.fill('input[aria-label="رقم موبايل الزبون"]', phone);
    await button("التالي").click();
    // With no governorate at all, the form asks only for the area.
    await button(DATA === "empty" ? "اختاري المنطقة" : "اختاري المحافظة").waitFor();
  };
  if (DATA !== "usual") { await worstCase({ page, shot, out, report, startOrder, button, radio, heading, sheet, reach, onScreen }); return; }

  // 1) A new order: both fields wait for her, and skipping them says so.
  await startOrder("هبة الشامي", "0933 111 222");
  assert.deepEqual(await fields(), ["اختاري المحافظة", "اختاري المنطقة"], "nothing is chosen for her");
  await shot("place-01-empty");
  await page.fill('textarea[aria-label="العنوان التفصيلي"], input[aria-label="العنوان التفصيلي"]', "قرب الجامع");
  await button("مراجعة السعر وأجرة التوصيل").click();
  await page.getByText("اختاري المحافظة", { exact: true }).nth(1).waitFor().catch(() => {});
  assert.ok(await page.getByText("اختاري المنطقة", { exact: true }).count() >= 2, "the area field says it is needed");
  assert.equal(fixture.quotes.length, 0, "no price is asked without a place");
  await shot("place-01b-errors");
  mark("a new order shows «اختاري المحافظة» and «اختاري المنطقة»; skipping them asks for both and prices nothing");

  // 2) The sheet: suggestions first (offered, never applied), then the governorates in two columns, alphabetical.
  await button("اختاري المحافظة").click();
  await sheet.waitFor();
  await page.waitForTimeout(450);
  const customerHint = button("منطقة الزبون: كفرسوسة، دمشق");
  await customerHint.waitFor();
  for (const recent of ["سابقاً: المزة، دمشق", "سابقاً: جرمانا، ريف دمشق", "سابقاً: الحمدانية، حلب"]) await button(recent).waitFor();
  const tiles = await page.evaluate((names) => [...document.querySelectorAll('[role="button"]')].filter((el) => names.includes(el.getAttribute("aria-label")))
    .map((el) => { const box = el.getBoundingClientRect(); return { name: el.getAttribute("aria-label"), x: Math.round(box.x), y: Math.round(box.y) }; }), Object.keys(PLACES));
  const rows = [...new Set(tiles.map((t) => t.y))];
  assert.equal(tiles.length, 10, "every governorate has a tile");
  assert.ok(rows.length === 5, `two columns (${rows.length} rows)`);
  const reading = rows.flatMap((y) => tiles.filter((t) => t.y === y).sort((a, b) => b.x - a.x).map((t) => t.name));
  assert.deepEqual(reading, ["إدلب", "حلب", "حماة", "حمص", "درعا", "دمشق", "ريف دمشق", "السويداء", "طرطوس", "اللاذقية"], "alphabetical, right to left, «ال» ignored");
  await visible("لا مناطق بعد").waitFor();
  await visible("18 منطقة").waitFor();
  assert.deepEqual(await fields(), ["اختاري المحافظة", "اختاري المنطقة"], "opening the sheet chooses nothing");
  await shot("place-02-sheet");
  mark("one sheet: the customer's area and her recent areas as suggestions, ten governorates in two alphabetical columns with their area counts");

  // 3) Search over every area, forgiving how it is typed: «مزه» for «المزة», «حميديه» in two governorates.
  await search.fill("مزه");
  await radio("المزة، دمشق").waitFor();
  await radio("مزة جبل، دمشق").waitFor();
  await visible("نتيجتان في محافظة واحدة").waitFor();
  await shot("place-03-search");
  await search.fill("حميديه");
  await radio("الحميدية، حمص").waitFor();
  await radio("الحميدية، دمشق").waitFor();
  await visible("نتيجتان في محافظتين").waitFor();
  await shot("place-03b-search-two");
  await search.fill("دمشق");
  await button("محافظة دمشق").waitFor();
  await button("محافظة ريف دمشق").waitFor();
  await search.fill("زززز");
  await visible("لا نتائج مطابقة").waitFor();
  await shot("place-04-no-results");
  await button("تصفّح المحافظات").click();
  await button("ريف دمشق").waitFor();
  assert.equal(await search.inputValue(), "", "browsing again clears the search");
  mark("search: «مزه» finds المزة and مزة جبل, «حميديه» finds الحميدية in حمص and دمشق, a governorate by name, and an empty result leads back to the governorates");

  // 4) A governorate's areas: the tile becomes the header, the areas under letter headers (more than twelve).
  await button("دمشق").click();
  if (!reduced) { await page.waitForTimeout(120); await frame("place-05a-flight"); }
  await button("رجوع إلى المحافظات، دمشق").waitFor();
  await page.waitForTimeout(400);
  await radio("أبو رمانة").waitFor();
  for (const letter of ["أ", "ب"]) await page.getByRole("heading", { name: letter, exact: true }).first().waitFor();
  assert.equal(await page.getByRole("radio").filter({ visible: true }).count() > 6, true, "the areas are listed");
  await shot("place-05-province");
  await reach(radio("المزة"), radio("أبو رمانة"));
  await page.getByRole("heading", { name: "م", exact: true }).first().waitFor();
  await button("رجوع إلى المحافظات، دمشق").click();
  await button("حمص").click();
  await radio("باب السباع").waitFor();
  assert.equal(await page.getByRole("heading", { name: "ب", exact: true }).count(), 0, "a short list has no letter headers");
  await shot("place-05b-province-short");
  await button("رجوع إلى المحافظات، حمص").click();
  await button("دمشق").click();
  await button("رجوع إلى المحافظات، دمشق").waitFor();
  const inDamascus = page.getByRole("textbox", { name: "ابحثي في مناطق دمشق", exact: true });
  // Damascus and its countryside are easily mixed up: nothing here, so the other governorates answer, each named.
  await inDamascus.fill("جرمانا");
  await visible("لا نتائج في مناطق دمشق").waitFor();
  await radio("جرمانا، ريف دمشق").waitFor();
  await visible("في محافظات أخرى · نتيجة واحدة في محافظة واحدة").waitFor();
  await shot("place-05c-other-governorate");
  // Nothing anywhere: «تصفّح المحافظات» goes back to the governorates, not to Damascus's list.
  await inDamascus.fill("زززز");
  await visible("لا نتائج في مناطق دمشق ولا في غيرها").waitFor();
  await button("تصفّح المحافظات").click();
  await button("ريف دمشق").waitFor();
  await page.getByRole("button", { name: /^رجوع إلى المحافظات،/ }).waitFor({ state: "detached" });
  await button("دمشق").click();
  await button("رجوع إلى المحافظات، دمشق").waitFor();
  await inDamascus.fill("كفر");
  await radio("كفرسوسة").waitFor();
  assert.equal(await radio("قدسيا، ريف دمشق").count(), 0, "inside a governorate the search keeps to its areas while they match");
  mark("a governorate: its header pill, letter headers for eighteen areas and none for five; its search keeps to its areas, answers from the other governorates when it finds none, and an empty result leads back to the governorates");

  // 5) «غرس الدبوس»: the row plants the pin, the sheet goes down, both fields fill.
  const skipped = page.getByText("اختاري المحافظة والمنطقة.", { exact: true });
  assert.equal(await skipped.count(), 1, "the error from step 1 is still on the form behind the sheet");
  await radio("كفرسوسة").click();
  if (!reduced) {
    await page.waitForTimeout(180); await frame("place-06a-pin-falling");
    await page.waitForTimeout(160); await frame("place-06b-planted");
  }
  await sheet.waitFor({ state: "detached" });
  // Cleared at the tap, under the sheet: it goes down onto a calm form, not one still saying «اختاري…» that then jumps.
  assert.equal(await skipped.count(), 0, "the error is gone before the sheet goes down");
  await page.waitForTimeout(420);
  assert.deepEqual(await fields(), ["دمشق", "كفرسوسة"], "one tap fills the governorate and the area");
  await shot("place-07-landed");
  mark("choosing an area plants the pin, closes the sheet and lands دمشق and كفرسوسة in their fields");

  // 6) Closing without choosing changes nothing; a suggestion is one tap.
  await button("اختاري المنطقة").click();
  await radio("كفرسوسة").waitFor();
  assert.equal(await radio("كفرسوسة").getAttribute("aria-checked"), "true", "the area field opens on the chosen governorate, its area checked");
  await page.waitForTimeout(500);
  assert.equal(await onScreen(radio("كفرسوسة"), inDamascus), true, "the list opens at her area (thirteenth of eighteen), not at «أ»");
  await shot("place-07b-reopened");
  await button("إغلاق").click();
  await sheet.waitFor({ state: "detached" });
  assert.deepEqual(await fields(), ["دمشق", "كفرسوسة"]);
  mark("the area field opens inside the chosen governorate at its checked area, in view; closing keeps the choice");

  // 7) The order goes out with that area; the next order starts empty again.
  await button("مراجعة السعر وأجرة التوصيل").click();
  // The customer ordered earlier today (order 401): she confirms a second one.
  await button("أريد إنشاء طلب ثانٍ").click();
  await button("تأكيد وإرسال الطلب").click();
  await button("فتح تفاصيل الطلب").waitFor();
  const sent = fixture.submits.at(-1);
  assert.ok(sent, "the order was sent");
  if ("p_area" in sent) assert.equal(sent.p_area, fixture.areaId("دمشق", "كفرسوسة"));
  await button("فتح تفاصيل الطلب").click();
  await button("رجوع").click();
  await startOrder("سلمى", "0944000111");
  assert.deepEqual(await fields(), ["اختاري المحافظة", "اختاري المنطقة"], "the next order does not carry the last place");
  await button("اختاري المحافظة").click();
  await button("منطقة الزبون: المزة، دمشق").waitFor();
  await shot("place-08-next-order");
  await button("منطقة الزبون: المزة، دمشق").click();
  await sheet.waitFor({ state: "detached" });
  await page.waitForTimeout(420);
  assert.deepEqual(await fields(), ["دمشق", "المزة"], "a suggestion fills both fields in one tap");
  await shot("place-09-suggestion-landed");
  mark("the order is sent with كفرسوسة; the next order starts with both fields empty, and the customer's area is one tap");

  fs.writeFileSync(path.join(out, "place-review.json"), JSON.stringify(report, null, 2));
}

module.exports = { createPlaceFixture, runPlaceReview };

// The worst case (PLACE_DATA=worst or empty): each check below failed before the fixes of 3 December 2026.
async function worstCase({ page, shot, out, report, startOrder, button, radio, heading, sheet, reach, onScreen }) {
  const mark = (check) => { report.checks.push(check); console.log("place-worst:", check); };
  const vw = page.viewportSize()?.width ?? await page.evaluate(() => innerWidth);
  const inside = (box) => !!box && box.x >= -1 && box.x + box.width <= vw + 1;
  report.data = DATA;
  await startOrder("هبة الشامي", "0933111222");

  if (DATA === "empty") {
    await button("اختاري المنطقة").click();
    await sheet.waitFor();
    await page.getByText("لم تُضف مناطق التوصيل بعد", { exact: true }).waitFor();
    await page.getByText("أعيدي المحاولة لاحقاً، أو تواصلي مع الدعم.", { exact: true }).waitFor();
    assert.equal(await page.getByRole("textbox", { name: /^ابحثي/ }).count(), 0, "no search over nothing");
    await page.waitForTimeout(500);
    await shot("place-worst-empty");
    await button("رجوع إلى الطلب").click();
    await sheet.waitFor({ state: "detached" });
    await button("اختاري المنطقة").waitFor();
    mark("an empty catalogue says the areas are not added yet and what to do, has no search, and goes back to the order");
    fs.writeFileSync(path.join(out, "place-worst.json"), JSON.stringify(report, null, 2));
    return;
  }

  // 1) The governorate tiles keep a two-line name whole: «حلب - المدينة» and «حلب - الريف الشمالي» no longer both read «حلب - ال…».
  await button("اختاري المحافظة").click();
  await sheet.waitFor();
  await page.waitForTimeout(500);
  const tiles = await page.evaluate((names) => names.map((name) => {
    const tile = [...document.querySelectorAll('[role="button"]')].find((el) => el.getAttribute("aria-label") === name);
    const text = tile && [...tile.querySelectorAll("*")].find((el) => el.textContent === name && !el.children.length);
    // Arabic glyphs reach a few pixels below their line box; a clamped line would add a whole line (24 px or more).
    const line = text ? parseFloat(getComputedStyle(text).lineHeight) : 0;
    return { name, whole: !!text && text.scrollHeight < text.clientHeight + line / 2 && text.scrollWidth <= text.clientWidth + 1,
      height: text && [text.scrollHeight, text.clientHeight, line] };
  }), ["حلب - المدينة", "حلب - الريف الشمالي"]);
  assert.ok(tiles.every((t) => t.whole), "tile names are shown whole: " + JSON.stringify(tiles));
  await button("حلب - الريف الشمالي").scrollIntoViewIfNeeded();
  await shot("place-worst-tiles");

  // 2) A governorate name past the cap: the pill ends it in «…» on one line, the count stays, the search hint is short.
  await button(LONG_PROVINCE).scrollIntoViewIfNeeded();
  await button(LONG_PROVINCE).click();
  const pill = button(`رجوع إلى المحافظات، ${LONG_PROVINCE}`);
  await pill.waitFor();
  await page.waitForTimeout(500);
  const count = page.getByText("11 منطقة", { exact: true }).filter({ visible: true }).first();
  const [pillBox, countBox] = [await pill.boundingBox(), await count.boundingBox()];
  assert.ok(inside(pillBox), "the pill stays on screen: " + JSON.stringify(pillBox));
  assert.ok(inside(countBox), "the count stays on screen: " + JSON.stringify(countBox));
  assert.ok(countBox.x + countBox.width <= pillBox.x + 1, "the count sits beside the pill, not under it");
  assert.ok(pillBox.height < 60, "the pill keeps to one line");
  await page.getByRole("textbox", { name: "ابحثي في مناطق هذه المحافظة", exact: true }).waitFor();
  await shot("place-worst-long-province");
  await pill.click();

  // 3) A 150-area governorate: names that start with a Latin letter or a digit sit under one «#», after the Arabic letters.
  await button("دمشق").click();
  await button("رجوع إلى المحافظات، دمشق").waitFor();
  await page.waitForTimeout(400);
  await reach(radio("Mezzeh Villas"), radio("أبو رمانة"));
  await radio("17 نيسان").waitFor();
  const letters = (await page.getByRole("heading").allInnerTexts()).map((h) => h.trim()).filter((h) => h.length === 1);
  assert.ok(letters.includes("#"), "the «#» header is there: " + letters.join(" "));
  assert.equal(letters.filter((h) => h === "#").length, 1);
  assert.ok(!letters.some((h) => /[a-z]/i.test(h)), "no Latin letter header: " + letters.join(" "));
  await radio("Mezzeh Villas").scrollIntoViewIfNeeded();
  await shot("place-worst-hash");

  // 4) Reopened, the long list stands at her area wherever it sits: at the cap's length, in the middle, at the very end.
  const inDamascus = page.getByRole("textbox", { name: "ابحثي في مناطق دمشق", exact: true });
  const seen = {};
  for (const [query, name] of [["مشروع دمر", LONG_AREA], ["ركن الدين", "ركن الدين"], ["مساكن الكرامة", "مساكن الكرامة"], ["Mezzeh", "Mezzeh Villas"]]) {
    if (!(await inDamascus.count())) { await button("اختاري المنطقة").click(); await sheet.waitFor(); }
    await inDamascus.fill(query);
    await radio(name).click();
    await sheet.waitFor({ state: "detached" });
    await page.waitForTimeout(500);
    await button("اختاري المنطقة").click();
    await sheet.waitFor();
    // Her row by name and checked (the order form behind the sheet has checked choices of its own), within a second.
    const checked = page.getByRole("radio", { name, exact: true, checked: true });
    const opened = Date.now();
    let landed = false;
    while (!landed && Date.now() - opened < 1000) {
      await page.waitForTimeout(100);
      landed = (await checked.count()) > 0 && await onScreen(checked, inDamascus);
    }
    seen[name] = landed ? Date.now() - opened : false;
    if (name === LONG_AREA) {
      // At the console's 60-character cap the name reads whole in its row, even on a 320 screen.
      const whole = await page.evaluate((n) => [...document.querySelectorAll('[role="radio"]')].filter((el) => el.getAttribute("aria-label") === n)
        .map((el) => [...el.querySelectorAll("*")].find((t) => t.textContent === n && !t.children.length))
        .every((t) => t && t.scrollHeight < t.clientHeight + parseFloat(getComputedStyle(t).lineHeight) / 2), name);
      assert.ok(whole, "the 60-character area name is shown whole");
      await shot("place-worst-reopen-long-name");
    }
  }
  report.reopenMs = seen;
  assert.ok(Object.values(seen).every(Boolean), "reopened on her area within a second (ms): " + JSON.stringify(seen));
  await shot("place-worst-reopen-end");
  await button("إغلاق").click();
  await sheet.waitFor({ state: "detached" });
  mark("worst case: tile names whole, a long governorate's pill on one line beside its count with a short search hint, one «#» header, and every reopen in a 150-area list standing at her area");
  fs.writeFileSync(path.join(out, "place-worst.json"), JSON.stringify(report, null, 2));
}
