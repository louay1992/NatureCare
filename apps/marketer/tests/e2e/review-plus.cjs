// NatureCare Plus, the whole journey against synthetic server answers only: entering from «حسابي», from a notice in the
// notification centre and from the tier push link; the three tabs and the four sections of «مكافآتي»; a reward and a
// reward request opened and closed with her context kept; the introduction pages of «أهدافي» and «استثماري»; the
// celebration landing on «أهدافي» once; the remembered place per account and an explicit destination winning over it;
// hidden amounts in the sheets; a failed first read that keeps the rest of Plus usable, then a working retry.
// REVIEW_PLUS=1 node tests/e2e/web-journey.cjs <web export> <evidence directory>
// Optional: VIEWPORT_WIDTH=360 VIEWPORT_HEIGHT=640, DESIGN_THEME=night, DESIGN_TEXT_SIZE=larger, REDUCED_MOTION=1,
// RECORD_MOTION=1 with PLUS_TOUR=1 for a paced motion video.
const assert = require("node:assert/strict");

const hoursAgo = (h) => new Date(Date.now() - h * 3600000).toISOString();
const days = (d) => hoursAgo(-d * 24);
const TIERS = [
  { id: 1, title: "بداية", threshold: 0, benefits: "" },
  { id: 2, title: "متألقة", threshold: 500, benefits: "" },
  { id: 3, title: "محترفة", threshold: 1500, benefits: "أولوية في تجهيز طلبات الجوائز" },
  { id: 4, title: "سفيرة NatureCare", threshold: 3000, benefits: "" },
];

function plusClub() {
  const serum = { id: "serum", sort_order: 20, badge: "limited", name: "سيروم فيتامين سي", description: "إصدار محدود", kind: "product", category: "product", points: 180, cash: 0, quantity: 3,
    terms: "للاستعمال الشخصي", delivery_method: "توصيل مع الكابتن دون أجرة إضافية" };
  return {
    club_schema: 1, voucher_schema: 1, available: 130, expected: 40, reserved: 20, expiring: 15, next_expiry: days(12), debt: 0, level_days: 30, level_points: 640, tier_up: null,
    preferences: { target_reward: "serum", account_target: false, garden: "show", expiry_reminders: true, remind_days: 7 }, favourites: ["kit"],
    target: { ...serum, available_now: true },
    tiers: TIERS,
    rewards: [
      { id: "kit", sort_order: 10, badge: "featured", name: "مجموعة العناية الفاخرة بزيت الأرغان والورد الدمشقي", description: "هدية للعناية اليومية", kind: "product", category: "product",
        points: 120, cash: 0, quantity: 8, delivery_method: "توصيل مع الكابتن دون أجرة إضافية" },
      serum,
      { id: "cash", sort_order: 30, badge: null, name: "رصيد 25,000 ل.س", description: "يضاف إلى محفظتك", kind: "cash", category: "cash", points: 300, cash: 25000, quantity: 50 },
      { id: "mask", sort_order: 40, badge: "limited", name: "قناع الطين المغربي", description: "نفد", kind: "product", category: "product", points: 60, cash: 0, quantity: 0 },
    ],
    goals: [{ id: "goal-1", title: "هدف العناية", progress: 3, target: 5, reward: "منتج هدية", ends_at: days(10), voucher_kind: "percent", voucher_value: "10.00", voucher_cap: "20000.00", voucher_days: 14 }],
    vouchers: [
      { id: "v-fixed", source: "manual", goal_id: null, code: "NC-M4N1-77QA", title: "تعويض من الإدارة", kind: "fixed", value: "15000.00", cap: null, reason: "تعويض عن تأخر توصيل طلب 104",
        issued_at: hoursAgo(30), expires_at: days(30), state: "active", status: "active" },
      { id: "v-percent", source: "goal", goal_id: "goal-old", code: "NC-0B3D-88E1", title: "هدف تشرين", kind: "percent", value: "10.00", cap: "20000.00",
        issued_at: hoursAgo(5 * 24), expires_at: days(9), state: "active", status: "active" },
      { id: "v-used", source: "goal", goal_id: "goal-old2", code: "NC-5C1E-0D7A", title: "أسبوع العناية", kind: "fixed", value: "15000.00", cap: null,
        issued_at: hoursAgo(20 * 24), expires_at: hoursAgo(6 * 24), state: "used", status: "used", used_at: hoursAgo(12 * 24), amount: "15000.00" },
    ],
    voucher_orders: [{ id: "vo-1", order_no: 105, created_at: hoursAgo(30), delivered_at: hoursAgo(10), base: "240000.00" }],
    point_adjustments: [{ id: "adj-add", points: 50, reason: "تعويض نقاط طلب 98", created_at: hoursAgo(3), expires_at: days(180), remaining: 50, applied: 0, debt_added: 0 }],
    lots: [
      { order_id: "o-103", order_no: 103, earned: 45, remaining: 45, earned_at: hoursAgo(5), expires_at: days(200) },
      { order_id: "o-99", order_no: 99, earned: 30, remaining: 15, earned_at: hoursAgo(80), expires_at: days(12) },
    ],
    claims: [
      { id: "claim-43", request_no: 43, reward_name: "حقيبة عرض المنتجات", cost: 200, state: "pending", stage: "pending", kind: "gift", created_at: hoursAgo(2), events: [{ stage: "pending", at: hoursAgo(2) }] },
      { id: "claim-42", request_no: 42, reward_name: "سيروم فيتامين سي", cost: 180, state: "pending", stage: "preparing", kind: "product", created_at: hoursAgo(28),
        recipient_name: "ليلى حسن", phone: "0933123456", address: "المزة، بجانب الحديقة، بناء 5",
        events: [{ stage: "pending", at: hoursAgo(28) }, { stage: "preparing", at: hoursAgo(6) }] },
      { id: "claim-41", request_no: 41, reward_name: "مشط خشبي", cost: 20, state: "fulfilled", stage: "fulfilled", kind: "gift", created_at: hoursAgo(75), decided_at: hoursAgo(60), events: [] },
      { id: "claim-40", request_no: 40, reward_name: "رصيد 10,000 ل.س", cost: 150, state: "fulfilled", stage: "fulfilled", kind: "cash", created_at: hoursAgo(120), decided_at: hoursAgo(120), events: [] },
    ],
  };
}

function createPlusFixture() {
  const state = { mode: "error", club: plusClub(), reads: 0, notices: [], read: [] };
  state.notices = [
    { id: "n-claim", kind: "points", title: "تحديث جائزتك #42", body: "سيروم فيتامين سي · قيد التجهيز", created_at: hoursAgo(1), read_at: null },
    { id: "n-voucher", kind: "points", title: "حصلتِ على قسيمة", body: "قسيمة جديدة في حسابك", created_at: hoursAgo(2), read_at: null },
  ];
  state.route = (r, u, j) => {
    const name = u.pathname.split("/").pop();
    if (name === "marketer_club_refresh" || name === "marketer_programme") {
      state.reads++;
      if (state.mode === "error") { j({ message: "boom" }, 500); return true; }
      j(state.club);
      return true;
    }
    if (name === "marketer_activity") {
      j({ notices: state.notices.map((n) => ({ ...n, read_at: state.read.includes(n.id) ? hoursAgo(0) : null })), unread: state.notices.filter((n) => !state.read.includes(n.id)).length, followups: [] });
      return true;
    }
    if (name === "marketer_read_notice") {
      const { p_notice } = JSON.parse(r.request().postData() || "{}");
      state.read.push(...(p_notice ? [p_notice] : state.notices.map((n) => n.id)));
      j(null);
      return true;
    }
    return false;
  };
  return state;
}

async function runPlusReview({ page, shot, fixture }) {
  const w = page.viewportSize().width, h = page.viewportSize().height;
  const tag = [w, process.env.DESIGN_THEME === "night" ? "night" : "", process.env.DESIGN_TEXT_SIZE === "larger" ? "large" : "", process.env.REDUCED_MOTION === "1" ? "reduced" : ""].filter(Boolean).join("-");
  const snap = (n) => shot(`plus-${tag}-${n}`);
  const tour = process.env.PLUS_TOUR === "1";
  const pause = (ms) => (tour ? page.waitForTimeout(ms) : Promise.resolve());
  const button = (name) => page.getByRole("button", { name, exact: true });
  const heading = (name) => page.getByRole("heading", { name, exact: true });
  const tab = (name) => page.getByRole("tab", { name, exact: true });
  const celebration = page.getByTestId("tier-celebration");
  const selected = async (name) => (await tab(name).getAttribute("aria-selected")) === "true";
  const selectedTabs = () => page.evaluate(() => [...document.querySelectorAll('[role="tab"][aria-selected="true"]')].map((e) => e.getAttribute("aria-label")));
  const base = new URL(page.url()).origin;
  const noHorizontalOverflow = async (where) => {
    const offenders = await page.evaluate(() => {
      const width = document.documentElement.clientWidth;
      const clipped = (e) => { for (let p = e.parentElement; p; p = p.parentElement) { const o = getComputedStyle(p).overflowX; if (o !== "visible") return true; } return false; };
      return [...document.querySelectorAll("div,span")].filter((e) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0 && (b.right > width + 1 || b.left < -1); })
        .filter((e) => !clipped(e)).map((e) => (e.getAttribute("aria-label") || e.textContent || "").slice(0, 40));
    });
    assert.deepEqual(offenders, [], `${where}: nothing runs past the ${w}px screen edge`);
  };
  const login = async () => {
    await page.getByRole("textbox", { name: "رقم الموبايل", exact: true }).fill("0912345678");
    await page.getByRole("textbox", { name: "كلمة المرور", exact: true }).fill("good");
    await button("تسجيل الدخول").click();
  };
  const arrive = async (where) => {
    const phone = page.getByRole("textbox", { name: "رقم الموبايل", exact: true });
    await Promise.race([phone.waitFor({ timeout: 20000 }), where.waitFor({ timeout: 20000 })]);
    if (await phone.isVisible().catch(() => false)) await login();
    await where.waitFor({ timeout: 20000 });
  };
  const openFromAccount = async () => {
    await tab("حسابي").click();
    await button("NatureCare Plus").click();
    await page.getByTestId("plus-mark").waitFor();
  };
  const back = async () => {
    await button("رجوع").click();
    await page.getByTestId("plus-mark").waitFor({ state: "detached" });
  };

  await login();
  await page.getByRole("heading", { name: "أهلاً ليلى", exact: true }).waitFor();
  if (process.env.DESIGN_THEME === "night" || process.env.DESIGN_TEXT_SIZE === "larger") {
    await tab("حسابي").click();
    await button("مظهر التطبيق").click();
    if (process.env.DESIGN_THEME === "night") await page.getByRole("radio", { name: "ليلي", exact: true }).click();
    if (process.env.DESIGN_TEXT_SIZE === "larger") await page.getByRole("radio", { name: "أكبر", exact: true }).click();
    await button("مراجعة التغييرات").click();
    await button("اعتماد المظهر").click();
    await heading("مظهر التطبيق").waitFor({ state: "hidden" });
  }

  // 1. The entry in «حسابي» is NatureCare Plus. The server is unreachable from the start (nothing cached in this session):
  //    the membership card keeps her name, «مكافآتي» offers a retry, «استثماري» and the goals introduction stay.
  await tab("حسابي").click();
  await button("NatureCare Plus").waitFor();
  assert.equal(await page.getByText("نادي NatureCare", { exact: false }).count(), 0, "no «نادي NatureCare» left in «حسابي»");
  await button("NatureCare Plus").click();
  await page.getByTestId("plus-mark").waitFor();
  assert.equal(await page.getByRole("heading", { name: "NatureCare Plus", exact: true }).count(), 1, "the Plus mark is the screen's one title");
  await heading("تعذّر تحميل NatureCare Plus").waitFor({ timeout: 15000 });
  await page.getByText("ليلى حسن", { exact: true }).filter({ visible: true }).waitFor();
  assert.ok(await selected("مكافآتي"), "a first visit opens «مكافآتي»");
  await snap("01-error-rewards");
  await tab("استثماري").click();
  await page.getByTestId("invest-intro").waitFor();
  assert.equal(await heading("تعذّر تحميل NatureCare Plus").count(), 0, "«استثماري» needs no programme: no error there");
  await tab("أهدافي").click();
  await heading("أهدافكِ الشخصية").waitFor();
  await heading("تعذّر تحميل NatureCare Plus").waitFor();
  await snap("02-error-goals");
  fixture.mode = "ok";
  await button("إعادة المحاولة").click();
  await page.getByTestId("rank-badge-level").waitFor({ timeout: 15000 });
  await back();

  // 2. Back in «حسابي», a new visit: the place she chose last («أهدافي», tapped above) is remembered.
  await openFromAccount();
  await page.getByTestId("rank-badge-level").waitFor({ timeout: 15000 });
  assert.ok(await selected("أهدافي"), "the remembered tab opens");
  // «أهدافي»: the introduction on top (no action, honest «قريباً»), then everything built there, unchanged.
  await page.getByLabel("قريباً، قسم قيد الإعداد", { exact: true }).first().waitFor();
  await button("ماذا ستقدّم أهدافي؟").click();
  await page.getByText("خطوتكِ الأقرب", { exact: true }).waitFor();
  await pause(500);
  await snap("03-goals-intro");
  for (const what of ["كيف يُحسب مستواي؟", "تحديات تصنع فرقاً"]) await page.getByText(what, { exact: true }).waitFor();
  await heading("قسائمي").waitFor();
  await page.getByText(/^قسيمة عند الإنجاز: 10%/).waitFor();
  await page.getByTestId("rank-badge-level").scrollIntoViewIfNeeded();
  await snap("04-goals-level-garden");
  await noHorizontalOverflow("goals");

  // 3. «استثماري»: its introduction only. No figure, no money, no action that moves anything.
  await tab("استثماري").click();
  const invest = page.getByTestId("invest-intro");
  await invest.waitFor();
  await page.getByText("القسم قيد الإعداد", { exact: false }).waitFor();
  assert.equal(await invest.getByRole("button").count(), 0, "no button in «استثماري»");
  assert.doesNotMatch(await invest.innerText(), /[0-9٠-٩]|ل\.س/, "no number or amount in «استثماري»");
  await pause(400);
  await snap("05-invest-intro");
  await noHorizontalOverflow("invest");

  // 4. «مكافآتي»: the points card (what she can spend, prominent; expiring, reserved and expected as details), the next
  //    reward, then the four sections under one quiet row.
  await tab("مكافآتي").click();
  await page.getByLabel("نقاطكِ المتاحة للاستبدال 130 نقطة", { exact: true }).waitFor();
  await page.getByLabel("رصيدك 130 نقطة متاحة", { exact: true }).waitFor(); // the membership card's summary
  await page.getByText(/^15.نقطة تنتهي خلال 30.يوماً/).waitFor();
  await page.getByLabel("محجوزة لاستبدال جارٍ: 20 نقطة", { exact: true }).waitFor();
  await page.getByLabel("متوقعة من طلبات جارية: 40 نقطة", { exact: true }).waitFor();
  await page.getByText("مكافأتي القادمة", { exact: true }).waitFor();
  assert.deepEqual(await selectedTabs(), ["مكافآتي", "المتجر"], "«مكافآتي» opens on the store");
  await snap("06-rewards-store");
  await noHorizontalOverflow("rewards");
  // A reward opened and closed: the filter she chose is still there.
  await button("برصيدي الآن").click();
  await page.getByRole("button", { name: /^مجموعة العناية الفاخرة/ }).click();
  await page.getByText("مكافأتك", { exact: true }).waitFor();
  await pause(400);
  await snap("07-reward-sheet");
  await button("إغلاق").click();
  await page.getByText("مكافأتك", { exact: true }).waitFor({ state: "hidden" });
  // The filter she chose is kept after the sheet: still only what her balance covers.
  await page.getByRole("button", { name: /^مجموعة العناية الفاخرة/ }).waitFor();
  assert.equal(await page.getByRole("button", { name: /^سيروم فيتامين سي،/ }).count(), 0, "the filter is kept after the sheet");
  assert.equal(await page.getByRole("button", { name: /^رصيد 25,000/ }).count(), 0, "and still filters the store");
  await button("الكل").click();

  // «قسائمي».
  await tab("قسائمي").click();
  await heading("قسائمي").waitFor();
  await page.getByText("2 قسائم جاهزة للاستخدام", { exact: true }).waitFor();
  await pause(300);
  await snap("08-rewards-vouchers");
  // «استبدالاتي»: the journey of a request in preparation, numbered, then back to the same list.
  await tab("استبدالاتي").click();
  await page.getByRole("button", { name: "تفاصيل الجائزة سيروم فيتامين سي", exact: true }).waitFor();
  await snap("09-rewards-claims");
  await page.getByRole("button", { name: "تفاصيل الجائزة سيروم فيتامين سي", exact: true }).click();
  await page.getByText("رحلة جائزتك #42", { exact: true }).waitFor();
  await page.getByLabel(/^2\. قيد التجهيز، تمّت/).waitFor();
  await page.getByLabel(/^3\. مع الكابتن$/).waitFor();
  await pause(400);
  await snap("10-claim-journey");
  await button("تم").click();
  await page.getByText("رحلة جائزتك #42", { exact: true }).waitFor({ state: "hidden" });
  assert.ok(await selected("استبدالاتي"), "closing the journey keeps «استبدالاتي»");
  // The history, by Damascus day; a redeemed row opens its journey and closes back to the history.
  await tab("السجل").click();
  await page.getByText("نقاط مضافة من الإدارة", { exact: true }).waitFor();
  await page.getByRole("heading", { name: "اليوم", exact: true }).waitFor();
  await snap("11-rewards-history");
  await page.getByRole("button", { name: /حقيبة عرض المنتجات/ }).first().click();
  await page.getByText("رحلة جائزتك #43", { exact: true }).waitFor();
  await button("تم").click();
  await page.getByText("رحلة جائزتك #43", { exact: true }).waitFor({ state: "hidden" });
  assert.ok(await selected("السجل"), "back on the history");
  await noHorizontalOverflow("history");

  // 5. Remembered: «مكافآتي» › «السجل», the last place she chose. Back lands where she came from («حسابي»).
  await back();
  assert.equal(await tab("حسابي").getAttribute("aria-selected"), "true", "Back returns to «حسابي»");
  await openFromAccount();
  await page.getByText("نقاط مضافة من الإدارة", { exact: true }).waitFor({ timeout: 15000 });
  assert.deepEqual(await selectedTabs(), ["مكافآتي", "السجل"], "the remembered section opens");
  await back();

  // 6. A notice in the notification centre wins over the remembered place: «استبدالاتي» with request #42 open.
  await tab("الرئيسية").click();
  await page.getByRole("button", { name: /^الإشعارات/ }).click();
  await page.getByRole("button", { name: /تحديث جائزتك #42.*فتح التفاصيل/ }).click();
  await page.getByText("رحلة جائزتك #42", { exact: true }).waitFor({ timeout: 15000 });
  assert.deepEqual(await selectedTabs(), ["مكافآتي", "استبدالاتي"], "the notice opens «استبدالاتي»");
  await pause(400);
  await snap("12-notice-claim");
  await button("تم").click();
  // Back returns to where she came from: the notification centre.
  await back();
  await page.getByRole("button", { name: /حصلتِ على قسيمة.*فتح التفاصيل/ }).waitFor();
  // A voucher notice: «قسائمي».
  await page.getByRole("button", { name: /حصلتِ على قسيمة.*فتح التفاصيل/ }).click();
  await heading("قسائمي").waitFor({ timeout: 15000 });
  assert.deepEqual(await selectedTabs(), ["مكافآتي", "قسائمي"]);
  await back();
  await button("إغلاق مركز الإشعارات").click();
  await page.getByRole("heading", { name: "الإشعارات", exact: true }).waitFor({ state: "hidden" });
  // A destination is shown, never remembered: «حسابي» still opens the history.
  await openFromAccount();
  await page.getByText("نقاط مضافة من الإدارة", { exact: true }).waitFor({ timeout: 15000 });
  assert.deepEqual(await selectedTabs(), ["مكافآتي", "السجل"], "a destination did not replace her own choice");
  await back();

  // 7. The tier push: «محترفة» reached. The link opens «أهدافي» and celebrates once; a new visit does not.
  fixture.club.level_points = 1600;
  fixture.club.tier_up = { id: 7, tier_id: 3, at: new Date().toISOString() };
  await page.goto(base + "/?club=goals&celebrate=3&notification=1");
  await arrive(tab("أهدافي"));
  await celebration.waitFor({ timeout: 15000 });
  assert.ok(await selected("أهدافي"), "the celebration lands on «أهدافي»");
  await celebration.getByRole("heading", { name: "محترفة", exact: true }).waitFor();
  await celebration.getByText("أزهر مستوى جديد", { exact: true }).waitFor();
  await snap("13-celebration");
  await celebration.getByRole("button", { name: "متابعة", exact: true }).click();
  await celebration.waitFor({ state: "detached", timeout: 5000 });
  assert.ok(await selected("أهدافي"), "she stays on «أهدافي»");
  await back();
  await openFromAccount();
  await page.waitForTimeout(3500);
  assert.equal(await celebration.count(), 0, "celebrated once: a new visit does not celebrate again");
  assert.deepEqual(await selectedTabs(), ["مكافآتي", "السجل"], "and the push did not replace her own choice");
  await back();

  // 8. Hidden amounts: masked in the sheets of Plus.
  await tab("حسابي").click();
  await page.getByRole("switch", { name: "إخفاء المبالغ والأرباح", exact: true }).click();
  await button("NatureCare Plus").click();
  await tab("المتجر").click();
  await page.getByRole("button", { name: /^رصيد 25,000 ل\.س،/ }).click();
  await page.getByText("المبلغ المضاف للمحفظة", { exact: true }).waitFor();
  assert.equal(await page.getByText("••••", { exact: true }).count() >= 1, true, "the cash amount is masked");
  assert.equal(await page.getByText("25,000 ل.س", { exact: true }).count(), 0, "never shown in full");
  await snap("14-hidden-amounts");
  await button("إغلاق").click();
  await back();
  await page.getByRole("switch", { name: "إخفاء المبالغ والأرباح", exact: true }).click();
  console.log("plus-review: passed at", tag, `(${w}×${h})`);
}

module.exports = { createPlusFixture, runPlusReview };
