// The NatureCare club with the admin controls of 2 December 2026, against synthetic server answers only: store tags
// (featured, new, limited with its real stock), manual vouchers with reason and minimum order, cancelled and expired
// vouchers retired, a new voucher arriving, admin point adjustments in the history grouped by day, and the loading,
// error (with retry) and empty states of every tab. Since 3 December 2026 the club is NatureCare Plus: the store,
// «قسائمي», «استبدالاتي» and the history are sections of «مكافآتي»; «أهدافي» keeps one row that opens «قسائمي».
// REVIEW_CLUB=1 node tests/e2e/web-journey.cjs <web export> <evidence directory>
// Optional: VIEWPORT_WIDTH=360, DESIGN_THEME=night, DESIGN_TEXT_SIZE=larger, REDUCED_MOTION=1.
const assert = require("node:assert/strict");

const hoursAgo = (h) => new Date(Date.now() - h * 3600000).toISOString();
const days = (d) => hoursAgo(-d * 24);

function fullClub() {
  return {
    club_schema: 1, club_admin_schema: 1, voucher_schema: 1, available: 130, expected: 40, reserved: 0, expiring: 0, debt: 0, level_days: 30, level_points: 640,
    preferences: { target_reward: null, account_target: false, garden: "show", expiry_reminders: true, remind_days: 7 }, favourites: ["kit-featured"], target: null,
    tiers: [{ id: 1, title: "بداية", threshold: 0, benefits: "" }, { id: 2, title: "متألقة", threshold: 500, benefits: "" }, { id: 3, title: "متميزة", threshold: 1500, benefits: "" }],
    rewards: [
      { id: "kit-featured", sort_order: 10, badge: "featured", name: "مجموعة العناية الفاخرة بزيت الأرغان والورد الدمشقي للبشرة الجافة والحساسة", description: "هدية للعناية اليومية",
        kind: "product", category: "product", points: 120, cash: 0, quantity: 8, delivery_method: "توصيل مع الكابتن دون أجرة إضافية" },
      { id: "serum-limited", sort_order: 20, badge: "limited", name: "سيروم فيتامين سي", description: "إصدار محدود", kind: "product", category: "product", points: 90, cash: 0, quantity: 3 },
      { id: "bag-new", sort_order: 30, badge: "new", name: "حقيبة عرض المنتجات", description: "لتنظيم العينات", kind: "gift", category: "sales", points: 200, cash: 0, quantity: 12 },
      { id: "cash", sort_order: 40, badge: null, name: "رصيد 25,000 ل.س", description: "يضاف إلى محفظتك", kind: "cash", category: "cash", points: 300, cash: 25000, quantity: 50 },
      { id: "mask-gone", sort_order: 50, badge: "limited", name: "قناع الطين المغربي", description: "نفد", kind: "product", category: "product", points: 60, cash: 0, quantity: 0 },
    ],
    goals: [{ id: "goal-1", title: "هدف العناية", progress: 3, target: 5, reward: "منتج هدية", ends_at: days(10), voucher_kind: "percent", voucher_value: "10.00", voucher_cap: "20000.00", voucher_days: 14 }],
    vouchers: [
      { id: "v-new", source: "manual", goal_id: null, code: "NC-M4N1-77QA", title: "تعويض من الإدارة", kind: "fixed", value: "15000.00", cap: null, min_order: null,
        reason: "تعويض عن تأخر توصيل طلب 104 بسبب ظروف الطقس في المنطقة الجنوبية خلال الأسبوع الماضي", issued_at: hoursAgo(2), expires_at: days(30), state: "active", status: "active" },
      { id: "v-soon", source: "manual", goal_id: null, code: "NC-P9C2-41MB", title: "مكافأة الالتزام", kind: "percent", value: "15.00", cap: null, min_order: "50000.00",
        reason: "مكافأة الالتزام الشهري", issued_at: hoursAgo(12 * 24), expires_at: days(2), state: "active", status: "active" },
      { id: "v-goal", source: "goal", goal_id: "goal-old", code: "NC-0B3D-88E1", title: "هدف تشرين", kind: "percent", value: "10.00", cap: "20000.00",
        issued_at: hoursAgo(5 * 24), expires_at: days(9), state: "active", status: "active" },
      { id: "v-used", source: "goal", goal_id: "goal-old2", code: "NC-5C1E-0D7A", title: "أسبوع العناية", kind: "fixed", value: "15000.00", cap: null,
        issued_at: hoursAgo(20 * 24), expires_at: hoursAgo(6 * 24), state: "used", status: "used", used_at: hoursAgo(12 * 24), amount: "15000.00" },
      { id: "v-expired", source: "goal", goal_id: "goal-old3", code: "NC-91AB-44F2", title: "تحدي الخريف", kind: "percent", value: "5.00", cap: "10000.00",
        issued_at: hoursAgo(40 * 24), expires_at: hoursAgo(26 * 24), state: "active", status: "expired" },
      { id: "v-cancelled", source: "manual", goal_id: null, code: "NC-X0C7-12ZZ", title: "قسيمة ترحيب", kind: "fixed", value: "10000.00", cap: null,
        reason: "ترحيب بالانضمام", issued_at: hoursAgo(9 * 24), expires_at: days(20), state: "cancelled", status: "cancelled", cancelled_at: hoursAgo(3 * 24),
        cancel_reason: "أُصدرت بالخطأ وستصدر قسيمة بديلة" },
    ],
    voucher_orders: [
      { id: "vo-1", order_no: 104, created_at: hoursAgo(72), delivered_at: hoursAgo(50), base: "86000.00" },
      { id: "vo-2", order_no: 105, created_at: hoursAgo(30), delivered_at: hoursAgo(10), base: "240000.00" },
    ],
    point_adjustments: [
      { id: "adj-add", points: 100, reason: "تعويض نقاط طلب 98 الذي سُلّم دون تسجيل نقاطه بسبب خلل في المزامنة", created_at: hoursAgo(1), expires_at: days(180), remaining: 100, applied: 0, debt_added: 0 },
      { id: "adj-cut", points: -25, reason: "تصحيح نقاط مكررة لطلب 101", created_at: hoursAgo(26), expires_at: null, applied: 25, debt_added: 0 },
    ],
    lots: [
      { order_id: "o-103", order_no: 103, earned: 45, remaining: 45, earned_at: hoursAgo(3), expires_at: days(200) },
      { order_id: "o-99", order_no: 99, earned: 30, remaining: 10, earned_at: hoursAgo(80), expires_at: days(120) },
    ],
    claims: [{ id: "claim-1", request_no: 41, reward_name: "مشط خشبي", cost: 20, state: "fulfilled", stage: "fulfilled", kind: "gift", created_at: hoursAgo(75), decided_at: hoursAgo(60), events: [] }],
  };
}
function emptyClub() {
  return { ...fullClub(), available: 0, expected: 0, level_points: 0, favourites: [], rewards: [], goals: [], vouchers: [], voucher_orders: [], point_adjustments: [], lots: [], claims: [] };
}

function createClubFixture() {
  const state = { mode: "slow", club: fullClub(), reads: 0 };
  state.route = (r, u, j) => {
    const name = u.pathname.split("/").pop();
    if (name !== "marketer_club_refresh" && name !== "marketer_programme") return false;
    state.reads++;
    if (state.mode === "error") { j({ message: "boom" }, 500); return true; }
    const body = state.mode === "empty" ? emptyClub() : state.club;
    if (state.mode === "slow") setTimeout(() => void j(body).catch(() => {}), 6000);
    else j(body);
    return true;
  };
  return state;
}

async function runClubReview({ page, shot, fixture, out }) {
  const w = page.viewportSize().width;
  const tag = [w, process.env.DESIGN_THEME === "night" ? "night" : "", process.env.DESIGN_TEXT_SIZE === "larger" ? "large" : ""].filter(Boolean).join("-");
  const snap = (n) => shot(`club-${tag}-${n}`);
  const button = (name) => page.getByRole("button", { name, exact: true });
  const heading = (name) => page.getByRole("heading", { name, exact: true });
  const tab = (name) => page.getByRole("tab", { name, exact: true });
  await page.getByRole("textbox", { name: "رقم الموبايل", exact: true }).fill("0912345678");
  await page.getByRole("textbox", { name: "كلمة المرور", exact: true }).fill("good");
  await button("تسجيل الدخول").click();
  await heading("أهلاً ليلى").waitFor();
  if (process.env.DESIGN_THEME === "night" || process.env.DESIGN_TEXT_SIZE === "larger") {
    await tab("حسابي").click();
    await button("مظهر التطبيق").click();
    if (process.env.DESIGN_THEME === "night") await page.getByRole("radio", { name: "ليلي", exact: true }).click();
    if (process.env.DESIGN_TEXT_SIZE === "larger") await page.getByRole("radio", { name: "أكبر", exact: true }).click();
    await button("مراجعة التغييرات").click();
    await button("اعتماد المظهر").click();
    await heading("مظهر التطبيق").waitFor({ state: "hidden" });
  }
  const openClub = async () => {
    await tab("حسابي").click();
    await button("NatureCare Plus").click();
  };
  // The sections of «مكافآتي» (the store, «استبدالاتي», the history) sit under the «مكافآتي» tab.
  const section = async (name) => {
    if (!(await tab(name).count())) await tab("مكافآتي").click();
    await tab(name).click();
  };
  const back = () => button("رجوع").click();
  const noHorizontalOverflow = async (where) => {
    const offenders = await page.evaluate(() => {
      const width = document.documentElement.clientWidth;
      const clipped = (e) => { for (let p = e.parentElement; p; p = p.parentElement) { const o = getComputedStyle(p).overflowX; if (o !== "visible") return true; } return false; };
      return [...document.querySelectorAll("div,span")].filter((e) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0 && (b.right > width + 1 || b.left < -1); })
        .filter((e) => !clipped(e)).map((e) => (e.getAttribute("aria-label") || e.textContent || "").slice(0, 40));
    });
    assert.deepEqual(offenders, [], `${where}: nothing runs past the ${w}px screen edge`);
  };

  // Loading: the store skeleton, never the empty state.
  await openClub();
  await page.getByLabel("جارٍ تحميل NatureCare Plus", { exact: true }).waitFor();
  assert.equal(await heading("مكافآتكِ القادمة تبدأ هنا").count(), 0, "no empty state while the first load resolves");
  await snap("01-loading");
  fixture.mode = "ok";
  await page.getByRole("button", { name: /^مجموعة العناية الفاخرة/ }).waitFor({ timeout: 15000 });
  await page.waitForTimeout(400);

  // Store: tags above the name, featured hairline, honest stock.
  for (const label of ["عرض مميّز", "عرض جديد", "عرض كمية محدودة"]) assert.equal(await page.getByLabel(label, { exact: true }).count(), 1, label);
  await page.getByText("بقيت 3 قطع فقط", { exact: true }).waitFor();
  assert.equal(await page.getByLabel("نفدت الكمية", { exact: true }).count(), 1, "a sold-out offer says «نفدت», never «كمية محدودة»");
  // Compact rows: at least three rewards on the first screen.
  const visible = await page.evaluate(() => [...document.querySelectorAll('[role="button"][aria-label*="، "]')]
    .filter((e) => /نقطة|نقاط/.test(e.getAttribute("aria-label") || "")).filter((e) => { const b = e.getBoundingClientRect(); return b.top >= 0 && b.bottom <= window.innerHeight - 110; }).length);
  // NatureCare Plus puts its membership card, its three tabs and the points card above the store (owner's decision, 3
  // December 2026): two whole rewards at 390 with normal text; on a short 360×640 screen or with the larger text the
  // first reward starts on the first screen and the list follows on scroll.
  if (w >= 390 && process.env.DESIGN_TEXT_SIZE !== "larger") assert.ok(visible >= 2, `at least 2 rewards fit the first screen (saw ${visible})`);
  else {
    const firstTop = await page.getByRole("button", { name: /^مجموعة العناية الفاخرة/ }).evaluate((e) => e.getBoundingClientRect().top);
    assert.ok(firstTop < (await page.evaluate(() => window.innerHeight)) - 110, `the first reward starts on the first screen (top ${Math.round(firstTop)})`);
  }
  await page.getByLabel("رصيدكِ 130 نقطة متاحة", { exact: true }).waitFor();
  await snap("02-store");
  await noHorizontalOverflow("store");
  await page.getByText("بقيت 3 قطع فقط", { exact: true }).scrollIntoViewIfNeeded();
  await snap("03-store-limited");
  await page.getByText("قناع الطين المغربي", { exact: true }).scrollIntoViewIfNeeded();
  await snap("04-store-new-soldout");
  await page.getByRole("button", { name: /^سيروم فيتامين سي،/ }).click();
  await page.getByText("مكافأتكِ", { exact: true }).waitFor();
  assert.equal(await page.getByText("بقيت 3 قطع فقط", { exact: true }).count(), 2, "the sheet repeats the honest stock line");
  await snap("05-offer-limited");
  await button("إغلاق").click();
  await page.getByText("مكافأتكِ", { exact: true }).waitFor({ state: "hidden" });
  // Sold out: the tag, a dimmed row and a disabled action with its reason.
  await page.getByRole("button", { name: /^قناع الطين المغربي،/ }).click();
  await page.getByText("نفدت الكمية حالياً، فلا يمكن استبدالها الآن", { exact: false }).waitFor();
  // The main action is to aim for it; there is no redeem action and no repeated subtitle.
  await button("هذه مكافأتي القادمة").waitFor();
  assert.equal(await button("تأكيد الاستبدال").count(), 0, "a sold-out reward cannot be redeemed");
  assert.equal(await page.getByText("نفد", { exact: true }).count(), 0, "the status is not repeated as a subtitle");
  await snap("05b-offer-soldout");
  await button("إغلاق").click();
  await page.getByText("مكافأتكِ", { exact: true }).waitFor({ state: "hidden" });

  // Vouchers: «أهدافي» says how many are ready and opens «قسائمي»; there the new manual voucher arrives once; reason,
  // minimum order and validity read clearly.
  await tab("أهدافي").click();
  await page.getByTestId("goals-vouchers-row").getByText("3 قسائم جاهزة · الأقرب تنتهي خلال يومين", { exact: true }).waitFor();
  await page.getByTestId("goals-vouchers-row").getByLabel("جديدة", { exact: true }).waitFor();
  await page.getByTestId("goals-vouchers-row").click();
  assert.ok(await tab("قسائمي").getAttribute("aria-selected") === "true", "the vouchers row opens «مكافآتي» › «قسائمي»");
  assert.equal(await heading("قسائمي").count(), 0, "no second «قسائمي» heading under the tab of that name");
  await page.waitForTimeout(240);
  await page.getByText("تعويض من الإدارة", { exact: false }).first().scrollIntoViewIfNeeded();
  await page.screenshot({ path: require("node:path").join(out, `club-${tag}-06a-voucher-arriving.png`) });
  await page.getByLabel("قسيمة جديدة", { exact: true }).waitFor();
  await page.getByText("3 قسائم جاهزة للاستخدام", { exact: true }).waitFor();
  await page.getByText(/^على طلب مسلَّم واحد، لطلب من 50,000.ل\.س$/).waitFor();
  assert.equal(await page.getByLabel("فعّالة", { exact: true }).count(), 0, "active is implied: no pill");
  await snap("06-vouchers");
  // Reason and code sit behind «التفاصيل»; the content below glides open.
  await button("تفاصيل القسيمة تعويض من الإدارة").click();
  await page.getByText("السبب: تعويض عن تأخر توصيل طلب 104", { exact: false }).waitFor();
  await page.waitForTimeout(300);
  await page.getByText("تنتهي خلال يومين", { exact: true }).waitFor();
  await snap("06b-voucher-details");
  await noHorizontalOverflow("vouchers");
  await page.getByText("مكافأة الالتزام", { exact: false }).first().scrollIntoViewIfNeeded();
  await snap("07-vouchers-manual-percent");
  // Retired vouchers are folded under «القسائم السابقة», and never offer a use button.
  assert.equal(await page.getByLabel("ملغاة", { exact: true }).count(), 0, "past vouchers are folded while usable ones exist");
  await page.getByRole("button", { name: "القسائم السابقة، 3", exact: true }).click();
  await page.getByLabel("ملغاة", { exact: true }).waitFor();
  for (const label of ["مستخدمة", "منتهية", "ملغاة"]) assert.equal(await page.getByLabel(label, { exact: true }).count(), 1, label);
  assert.equal(await button("أضيفي إلى رصيدي").count(), 1, "only the usable fixed voucher can be used");
  assert.equal(await button("اختاري طلباً").count(), 2, "only the two usable percent vouchers can be used");
  await button("تفاصيل القسيمة قسيمة ترحيب").click();
  await page.getByText("سبب الإلغاء: أُصدرت بالخطأ وستصدر قسيمة بديلة", { exact: true }).waitFor();
  await page.waitForTimeout(300);
  await page.getByText("سبب الإلغاء: أُصدرت بالخطأ وستصدر قسيمة بديلة", { exact: true }).scrollIntoViewIfNeeded();
  await snap("08-vouchers-retired");
  // The minimum order filters the orders offered.
  await page.getByText("مكافأة الالتزام", { exact: false }).first().scrollIntoViewIfNeeded();
  await button("اختاري طلباً").first().click();
  await page.getByRole("radio", { name: /^طلب 105/ }).waitFor();
  await page.getByText("الحد الأدنى للطلب", { exact: true }).waitFor();
  assert.equal(await page.getByRole("radio", { name: /^طلب 104/ }).count(), 1);
  await snap("09-voucher-sheet");
  await button("إغلاق").click();
  await page.getByRole("radio", { name: /^طلب 105/ }).waitFor({ state: "hidden" });
  // A tab switch does not replay the arrival, and «جديدة» stays for this visit.
  await tab("أهدافي").click();
  await section("قسائمي");
  await page.getByLabel("قسيمة جديدة", { exact: true }).waitFor();
  await tab("أهدافي").click();
  // The goals tab: one tier header (name, bar, what is left) with the garden scene under it, and the help accordion.
  await page.getByText("كيف يُحسب مستواي؟", { exact: true }).scrollIntoViewIfNeeded();
  await page.getByText("كيف يُحسب مستواي؟", { exact: true }).click();
  await page.getByText(/مع تعديلات الإدارة إضافةً وخصماً/).waitFor();
  await page.waitForTimeout(1600);
  await page.getByText(/مستواكِ خلال آخر/).scrollIntoViewIfNeeded();
  await snap("06c-goals-garden");
  assert.equal(await page.getByText("حديقة إنجازك", { exact: true }).count(), 0, "the garden does not repeat the tier header");

  // History: adjustments signed and coloured, reason as a muted line, grouped by day.
  await section("السجل");
  await page.getByText("نقاط مضافة من الإدارة", { exact: true }).waitFor();
  await page.getByLabel("أُضيفت 100 نقطة", { exact: true }).waitFor();
  await page.getByLabel("خُصمت 25 نقطة", { exact: true }).waitFor();
  await page.getByText("السبب: تصحيح نقاط مكررة لطلب 101", { exact: true }).waitFor();
  assert.equal(await page.getByRole("heading", { name: "اليوم", exact: true }).count(), 1);
  await snap("10-history");
  await noHorizontalOverflow("history");
  await button("تعديلات الإدارة").click();
  await page.getByText("نقاط مخصومة من الإدارة", { exact: true }).waitFor();
  assert.equal(await page.getByText("نقاط طلب 103", { exact: true }).count(), 0);
  await snap("11-history-adjustments");
  await button("المنتهية").click();
  await heading("لا حركات في «المنتهية»").waitFor();
  await snap("12-history-filter-empty");
  await button("عرض كل الحركات").click();
  await page.getByText("نقاط طلب 103", { exact: true }).waitFor();

  // The server unreachable on a new visit: the copy read earlier in this session stays, marked as not current (never an
  // empty state), with a working retry.
  await section("المتجر");
  await back();
  fixture.mode = "error";
  await openClub();
  await page.getByText(/تُعرض آخر نسخة وصلت في هذه الجلسة/).waitFor({ timeout: 15000 });
  assert.equal(await heading("مكافآتكِ القادمة تبدأ هنا").count(), 0);
  await page.getByRole("button", { name: /^مجموعة العناية الفاخرة/ }).waitFor();
  await snap("13-error");
  fixture.mode = "ok";
  await button("إعادة المحاولة").click();
  await page.getByText(/تُعرض آخر نسخة وصلت في هذه الجلسة/).waitFor({ state: "hidden" });
  await section("قسائمي");
  await page.getByText("3 قسائم جاهزة للاستخدام", { exact: true }).waitFor();
  assert.equal(await page.getByLabel("قسيمة جديدة", { exact: true }).count(), 0, "seen vouchers are no longer new on the next visit");
  await section("المتجر");

  // Empty: every tab offers one useful next action.
  await back();
  fixture.mode = "empty";
  await openClub();
  await heading("مكافآتكِ القادمة تبدأ هنا").waitFor();
  await snap("14-empty-store");
  await section("قسائمي");
  await heading("قسيمتكِ الأولى في الطريق").waitFor();
  await tab("أهدافي").click();
  assert.equal(await page.getByTestId("goals-vouchers-row").count(), 0, "no vouchers row without vouchers");
  await heading("بانتظار تحديك القادم").waitFor();
  await heading("بانتظار تحديك القادم").scrollIntoViewIfNeeded();
  await snap("15-empty-goals");
  await section("استبدالاتي");
  await heading("أول مكافأة بانتظاركِ").waitFor();
  await snap("16-empty-claims");
  await section("السجل");
  await heading("سجل نقاطكِ يبدأ مع أول طلب مسلَّم").waitFor();
  await snap("17-empty-history");
  await button("تصفّحي متجر النقاط").click();
  await heading("مكافآتكِ القادمة تبدأ هنا").waitFor();

  // A new voucher issued while she is in the club arrives once after a refresh.
  fixture.mode = "ok";
  fixture.club.vouchers.unshift({ id: "v-fresh", source: "manual", goal_id: null, code: "NC-FR35-H001", title: "هدية الإدارة", kind: "fixed", value: "5000.00",
    cap: null, reason: "شكراً لمشاركتكِ في حملة كانون الأول", issued_at: new Date().toISOString(), expires_at: days(14), state: "active", status: "active" });
  await back();
  await openClub();
  // The empty state had dropped her to «بداية»; back at «متألقة», the regained tier is celebrated once (on «أهدافي»).
  await page.getByTestId("tier-celebration").waitFor({ timeout: 15000 });
  await button("متابعة").click();
  await page.getByTestId("tier-celebration").waitFor({ state: "detached" });
  await page.getByTestId("goals-vouchers-row").getByLabel("جديدة", { exact: true }).waitFor();
  await page.getByTestId("goals-vouchers-row").click();
  await page.getByLabel("قسيمة جديدة", { exact: true }).waitFor();
  assert.equal(await page.getByLabel("قسيمة جديدة", { exact: true }).count(), 1, "only the voucher issued since the last visit is new");
  await snap("18-voucher-new-after-visit");
  console.log("club-review: passed at", tag);
}

module.exports = { createClubFixture, runClubReview };
