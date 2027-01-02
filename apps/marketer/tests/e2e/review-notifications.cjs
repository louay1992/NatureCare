// The marketer's notification centre after the owner's video audit (6 December 2026), against synthetic server answers
// only. The sample mirrors the recording: 74 notices, all read, with «عرض إعلانكِ جاهز» under «النظام», «صُرف/أُسند طلب
// القبض 11» and «مرتجع جزئي للطلب 20». The journey proves:
//   1. the window grows out of the bell with its content inside the surface on every frame, opening and closing;
//   2. the read tabs and the type stay on screen and the list starts at its first whole row after each of ten quick
//      «المقروء ← النظام ← كل الأنواع» rounds, and every tap lands on the control it started on;
//   3. «مراجعة العرض» opens that campaign of hers (a replaced offer says so; a second campaign of hers opens its own; an
//      older ad notice opens «إعلاناتي»; another account's campaign is refused), and Back returns to the same filter and row;
//   4. a row that leaves «غير المقروء» after it is opened hands its place to the nearest remaining row;
//   5. «قراءة الجميع» marks what she saw: a notice arriving meanwhile stays unread;
//   6. the empty states say why («قرأتِ كل إشعاراتك», «لا توجد عروض ضمن هذا الفلتر»), and a failed refresh keeps the
//      list with «إعادة المحاولة», its indicator clear of the filters;
// Hidden amounts (masked on screen and in what TalkBack reads) are covered by tests/notice-presentation.test.ts.
//   REVIEW_NOTIFICATIONS=1 node tests/e2e/web-journey.cjs <web export> <evidence directory>
// Optional: DESIGN_THEME=night, DESIGN_TEXT_SIZE=larger, REDUCED_MOTION=1, VIEWPORT_WIDTH=360, NOTICE_BEFORE=1 (the
// screens only, for a build without the redesign), RECORD_MOTION=1 (a video of the run; NOTICE_CLIP=1 keeps it short).
// The video needs the ffmpeg build the project's Playwright expects; where only another one is installed, a browsers
// folder whose ffmpeg-<build>/ffmpeg-linux links to the system ffmpeg, passed as PLAYWRIGHT_BROWSERS_PATH, records it.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const C1 = "c1111111-1111-4111-8111-111111111111", C2 = "c2222222-2222-4222-8222-222222222222", FOREIGN = "c9999999-9999-4999-8999-999999999999";
const Q1 = "q1111111-1111-4111-8111-111111111111", Q2 = "q2222222-2222-4222-8222-222222222222", Q3 = "q3333333-3333-4333-8333-333333333333";

function createNotificationsFixture() {
  const at = (day, hm) => new Date(`2026-12-0${day}T${hm}:00+03:00`).toISOString();
  const read = at(5, "23:00");
  const notices = [
    { id: "n-delivered-22", kind: "order", order_id: "o22", title: "طلب 22", body: "تم التسليم", created_at: at(5, "15:41") },
    { id: "n-return-20", kind: "order", order_id: "o20", title: "طلب 20", body: "مرتجع جزئي: سيروم الورد × 1. عُكست حصة هذه القطع فقط من ربحك، وبقي الطلب مسلّماً.", created_at: at(5, "15:13") },
    { id: "n-delivered-20", kind: "order", order_id: "o20", title: "طلب 20", body: "تم التسليم", created_at: at(5, "11:02") },
    { id: "n-paid-11", kind: "pickup", pickup_id: "p11", title: "طلب قبض 11", body: "تم صرف الطلب", created_at: at(5, "10:20") },
    { id: "n-assigned-11", kind: "pickup", pickup_id: "p11", title: "طلب قبض 11", body: "أُسند للكابتن", created_at: at(5, "09:05") },
    { id: "n-running", kind: "system", title: "تم تشغيل إعلانكِ", body: "أكّدت الإدارة ظهور حملتكِ في Meta.", created_at: at(4, "21:53") },
    { id: "n-offer-1", kind: "system", title: "عرض إعلانكِ جاهز", body: "راجعي الميزانية وهوية الصفحة قبل تأكيد الحجز.", created_at: at(4, "21:46"),
      target: "ads_campaign", ads_campaign_id: C1, ads_quote_id: Q1, ads_quote_version: 1 },
    { id: "n-offer-2", kind: "system", title: "عرض إعلانكِ جاهز", body: "راجعي الميزانية وهوية الصفحة قبل تأكيد الحجز.", created_at: at(4, "20:10"),
      target: "ads_campaign", ads_campaign_id: C2, ads_quote_id: Q3, ads_quote_version: 1 },
    { id: "n-foreign", kind: "system", title: "تعديل مطلوب لإعلانكِ", body: "عدّلي نص الإعلان.", created_at: at(4, "19:30"), target: "ads_campaign", ads_campaign_id: FOREIGN },
    { id: "n-page", kind: "system", title: "صفحتكِ جاهزة للإعلان", body: "تستطيعين اختيارها عند إعداد حملة جديدة.", created_at: at(4, "18:00") },
    { id: "n-claim", kind: "points", title: "تحديث جائزتك #42", body: "مجموعة العناية · مع الكابتن", created_at: at(4, "16:00") },
    { id: "n-offer-kind", kind: "offer", title: "عرض الأسبوع", body: "خصم على سيروم الورد حتى الجمعة.", created_at: at(4, "12:00") },
  ];
  for (let i = 0; notices.length < 74; i++) {
    const day = 3 - Math.floor(i / 25);
    const hour = String(20 - (i % 12)).padStart(2, "0");
    notices.push(i % 3 === 0 ? { id: "n-sys-" + i, kind: "system", title: "تحديث النظام", body: "تحسينات على التطبيق.", created_at: at(day, hour + ":15") }
      : { id: "n-order-" + i, kind: "order", order_id: "o-" + i, title: "طلب " + (300 + i), body: i % 2 ? "قيد التوصيل" : "أُسند للكابتن", created_at: at(day, hour + ":" + String(10 + (i % 40)).padStart(2, "0")) });
  }
  const state = { notices: notices.map((n) => ({ ...n, read_at: read })), activityUnavailable: false, delay: 0, reads: [], arriveOnReadAll: false, adsReads: 0 };
  const page = { id: "page-1", platform: "facebook", url: "https://www.facebook.com/nc.mira", label: "صفحة ميرا", owner_id: "u1", meta_page_id: "182837291", status: "verified", updated_at: at(4, "10:00") };
  const base = { page_id: "page-1", owner_id: "u1", creative_url: "https://www.facebook.com/nc.mira/posts/1", creative_type: "post", body: "", headline: "",
    objective: "messages", destination: "رسائل الصفحة", region: "دمشق", budget: 100000, duration_days: 4, mode: "quick", placements: [], events: [], created_at: at(4, "09:00") };
  const quote = (id, version) => ({ id, version, media_budget: 100000, fee: 1000, tax: 500, total: 101500, currency: "USD", wallet_currency: "ل.س", fx_rate: 10000,
    expires_at: new Date(Date.now() + 2 * 86400000).toISOString() });
  const workspace = { enabled: true, wallet: { available: 250000, reserved: 0 }, pages: [page],
    settings: { min_budget: 10000, max_budget: 1000000, max_duration_days: 30, currency: "ل.س" },
    campaigns: [
      { ...base, id: C1, title: "حملة عبوة الورد", status: "quoted", quote: quote(Q2, 2), updated_at: at(5, "08:00") },
      { ...base, id: C2, title: "حملة شامبو الأعشاب", status: "quoted", quote: quote(Q3, 1), updated_at: at(4, "20:10") },
    ] };
  const orders = [
    { id: "o20", order_no: 20, status: "delivered", customer_name: "لمى الشامي", customer_phone: "0933111222", customer_address: "المزة", province: "دمشق", area: "المزة",
      created_at: at(3, "10:00"), delivered_at: at(5, "11:02"), status_at: at(5, "11:02"), delivery_fee: 5000, total: 95000, items_total: 90000, adjustments: [],
      items: [{ product_id: "p1", name: "سيروم الورد", qty: 3, returned_qty: 1, unit_price: 30000, profit: 4000 }], refunded_total: 30000,
      returns: [{ id: "rc1", at: at(5, "15:13"), pieces: 1, items: [{ name: "سيروم الورد", qty: 1 }], profit: 4000, points: 0 }] },
    { id: "o22", order_no: 22, status: "delivered", customer_name: "هالة العلي", customer_phone: "0933100199", customer_address: "المزة", province: "دمشق", area: "المزة",
      created_at: at(4, "10:00"), delivered_at: at(5, "15:41"), status_at: at(5, "15:41"), delivery_fee: 5000, total: 35000, items_total: 30000, adjustments: [],
      items: [{ product_id: "p1", name: "سيروم الورد", qty: 1, returned_qty: 0, unit_price: 30000, profit: 4000 }], refunded_total: 0, returns: [] },
  ];
  state.unread = () => state.notices.filter((n) => !n.read_at).length;
  state.markUnread = (...ids) => { for (const n of state.notices) if (ids.includes(n.id)) n.read_at = null; };
  state.route = async (r, u, j) => {
    const name = u.pathname.split("/").pop();
    const body = () => JSON.parse(r.request().postData() || "{}");
    if (name === "marketer_activity") {
      if (state.delay) await new Promise((done) => setTimeout(done, state.delay));
      if (state.activityUnavailable) { j({ message: "unavailable" }, 503); return true; }
      j({ notices: state.notices, unread: state.unread(), followups: [] });
      return true;
    }
    if (name === "marketer_read_notice") {
      const { p_notice, p_until } = body();
      state.reads.push({ p_notice, p_until });
      if (!p_notice && state.arriveOnReadAll) {
        state.arriveOnReadAll = false;
        state.notices.unshift({ id: "n-arrived", kind: "order", order_id: "o22", title: "طلب 23", body: "أُسند للكابتن", created_at: new Date().toISOString(), read_at: null });
      }
      const stamp = new Date().toISOString();
      for (const n of state.notices) {
        if (n.read_at) continue;
        if (p_notice ? n.id === p_notice : !p_until || Date.parse(n.created_at) <= Date.parse(p_until)) n.read_at = stamp;
      }
      j(null);
      return true;
    }
    if (name === "marketer_notice_history") { j([]); return true; }
    if (name === "ads_member_workspace") { state.adsReads++; j(workspace); return true; }
    if (name === "marketer_order_history" || name === "commerce_my_orders") { j(orders); return true; }
    if (name === "commerce_my_order_events") { j([{ status: "delivered", at: at(5, "11:02"), kind: "status" }]); return true; }
    return false;
  };
  return state;
}

async function runNotificationsReview({ page, shot, out, fixture }) {
  const before = process.env.NOTICE_BEFORE === "1";
  // NOTICE_CLIP=1 (with RECORD_MOTION=1): a short recording for a person, with time to read each step, ending once Back
  // has returned to the row.
  const clip = process.env.NOTICE_CLIP === "1";
  const button = (name) => page.getByRole("button", { name, exact: true });
  // Inside the centre only: the home screen behind it has its own «عرض الكل».
  const inboxButton = (name) => page.getByTestId("notice-content").getByRole("button", { name, exact: true });
  const heading = (name) => page.getByRole("heading", { name, exact: true });
  const radio = (name) => page.getByRole("radio", { name, exact: true }).filter({ visible: true }).first();
  const row = (pattern) => page.getByRole("button", { name: pattern }).filter({ visible: true }).first();
  // The list draws only the rows near the screen: scroll it (up first, then down) until the row is drawn.
  const reveal = async (pattern) => {
    const box = await page.getByTestId("notice-content").boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height * 0.7);
    for (let i = 0; i < 24; i++) {
      if (await row(pattern).isVisible().catch(() => false)) { await row(pattern).scrollIntoViewIfNeeded(); return row(pattern); }
      await page.mouse.wheel(0, i < 8 ? -500 : 500);
      await pause(120);
    }
    return row(pattern);
  };
  const report = { scope: "React Native Web; synthetic RPC responses; no production calls", build: before ? "main (before)" : "branch (after)",
    viewport: page.viewportSize() ?? { width: Number(process.env.VIEWPORT_WIDTH), height: Number(process.env.VIEWPORT_HEIGHT) }, reducedMotion: process.env.REDUCED_MOTION === "1", theme: process.env.DESIGN_THEME || "nature",
    text: process.env.DESIGN_TEXT_SIZE || "normal", checks: [] };
  const mark = (check, detail) => { report.checks.push(detail ? { check, ...detail } : { check }); console.log("notifications-review:", check, detail ? JSON.stringify(detail) : ""); };
  const save = () => fs.writeFileSync(path.join(out, `notifications-${before ? "before" : "after"}.json`), JSON.stringify(report, null, 2));
  const pause = (ms) => page.waitForTimeout(ms);
  const linger = (ms) => (clip ? pause(ms) : Promise.resolve());
  // A scaled recording (RECORD_SCALE) sizes the window itself, so the page has no emulated viewport.
  const viewport = page.viewportSize() ?? await page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
  const name = (n) => `${before ? "before" : "after"}-${n}`;

  // The inbox's first answer (the rows the bell opens on) arrives before the centre opens, so its refresh below runs with
  // rows on screen. The web app reads its sealed session (vault.web.ts) before each request, so the greeting can be drawn
  // a moment before the home's first loads have answered.
  const inboxLoaded = page.waitForResponse((r) => new URL(r.url()).pathname.endsWith("/marketer_activity"), { timeout: 15000 });
  await page.getByRole("textbox", { name: "رقم الموبايل", exact: true }).fill("0912345678");
  await page.getByRole("textbox", { name: "كلمة المرور", exact: true }).fill("good");
  await button("تسجيل الدخول").click();
  await heading("أهلاً ليلى").waitFor();
  await inboxLoaded;
  await pause(150);
  if (report.theme === "night" || report.text === "larger") {
    await page.getByRole("tab", { name: "حسابي", exact: true }).click();
    await button("مظهر التطبيق").click();
    if (report.theme === "night") await page.getByRole("radio", { name: "ليلي", exact: true }).click();
    if (report.text === "larger") await page.getByRole("radio", { name: "أكبر", exact: true }).click();
    await button("مراجعة التغييرات").click();
    await button("اعتماد المظهر").click();
    await heading("مظهر التطبيق").waitFor({ state: "hidden" });
    await page.getByRole("tab", { name: "الرئيسية", exact: true }).click();
  }
  const bell = () => page.getByRole("button", { name: /^الإشعارات/ }).first();
  const bellFocused = (why) => page.waitForFunction(() => /^الإشعارات/.test(document.activeElement?.getAttribute("aria-label") || ""), null, { timeout: 3000 })
    .catch(async () => assert.fail(`${why} (focus is on: ${await page.evaluate(() => document.activeElement?.getAttribute("aria-label") || document.activeElement?.tagName)})`));

  // 1. Opening: the content never shows outside the surface growing out of the bell. The inbox answers slowly (2.5s),
  // so the rows already loaded for the bell stay while the refresh runs.
  fixture.delay = 2500;
  if (!before) {
    await page.evaluate(() => {
      const frames = [];
      window.__noticeFrames = frames;
      // Sampled from the first frame the surface exists, for 900ms: the tap itself may wait for the bell to settle.
      const armed = performance.now();
      let start;
      const tick = () => {
        const surface = document.querySelector('[data-testid="notice-surface"]'), content = document.querySelector('[data-testid="notice-content"]');
        const title = content && [...content.querySelectorAll('[role="heading"]')].find((el) => el.textContent === "الإشعارات");
        if (surface && content && title) {
          start ??= performance.now();
          const s = surface.getBoundingClientRect(), t = title.getBoundingClientRect();
          frames.push({ t: Math.round(performance.now() - start), opacity: Number(getComputedStyle(content).opacity), clipped: getComputedStyle(surface).overflow === "hidden"
            && surface.contains(content), surface: [s.left, s.top, s.width, s.height], title: [t.left, t.top, t.right, t.bottom] });
        }
        if (start === undefined ? performance.now() - armed < 8000 : performance.now() - start < 900) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
  }
  await bell().click();
  await pause(40);
  await shot(name("01-opening-40ms"));
  await heading("الإشعارات").waitFor();
  if (!before) {
    await pause(500);
    const frames = await page.evaluate(() => window.__noticeFrames);
    // The content is drawn inside the surface's clip on every frame (whatever lies beyond its edge is not drawn), and it
    // stays transparent until the surface is more than half its final width (the text never rides on a bell-sized patch).
    const full = Math.min(viewport.width - 16, 560); // the panel's final width (a tablet keeps 560dp)
    assert.ok(frames.length >= 5, "the opening was sampled");
    assert.deepEqual(frames.filter((f) => !f.clipped), [], "the content is inside the surface's clip on every frame");
    assert.deepEqual(frames.filter((f) => f.opacity > 0.05 && f.surface[2] < full * 0.5), [], "no text before the surface is half open");
    fs.writeFileSync(path.join(out, "notifications-opening-frames.json"), JSON.stringify(frames, null, 1));
    mark("opening keeps the content inside the surface", { frames: frames.length, firstVisible: frames.find((f) => f.opacity > 0.05) });
    // Refresh with rows on screen: the list stays, the indicator is clear of the filters.
    const indicator = page.getByTestId("notice-refreshing");
    await indicator.waitFor({ timeout: 1500 });
    {
      const box = await indicator.boundingBox(), tabs = await page.getByTestId("notice-read-filter").boundingBox();
      assert.ok(box.y >= tabs.y + tabs.height - 1, "the refresh indicator sits below the read tabs, never over them");
      const kindButton = await page.getByTestId("notice-kind").boundingBox(), surface = await page.getByTestId("notice-surface").boundingBox();
      assert.ok(box.x + box.width <= kindButton.x + 1, "the refresh indicator stays clear of the type button");
      assert.ok(box.x >= surface.x, "the refresh indicator is whole inside the centre");
      mark("refresh indicator clear of the filters");
      await shot(name("02-refreshing-with-rows"));
    }
  }
  fixture.delay = 0;
  await page.getByTestId("notice-refreshing").waitFor({ state: "hidden", timeout: 5000 });
  await pause(300);
  await shot(name("03-open"));
  await linger(1200);

  // The first notice starts in the top quarter of the window (360dp, default text).
  const first = row(/تم التسليم · طلب 22|طلب 22/);
  const firstBox = await first.boundingBox();
  report.firstRowTop = Number((firstBox.y / viewport.height).toFixed(3));
  mark("first notice top", { ratio: report.firstRowTop });
  // The audit's target is the top quarter at 360x800; a shorter window keeps the same header, so it only bounds it.
  const audited = viewport.width === 360 && viewport.height === 800;
  if (!before && report.text === "normal") assert.ok(report.firstRowTop <= (audited ? 0.25 : 0.35), `the first notice starts near the top quarter (${report.firstRowTop})`);

  // 2. Ten quick rounds of «المقروء ← النظام ← كل الأنواع».
  const chooseKind = async (key, label) => {
    if (before) { await button(label).click(); return; }
    await page.getByTestId("notice-kind").click();
    await page.getByTestId("notice-kind-" + key).click();
    await page.getByRole("button", { name: "النوع: " + label, exact: true }).waitFor();
  };
  await radio("المقروء").click();
  // Measure the settled tab, not the scaled frame of its press. Reduced motion
  // has no animation to wait for. The one-pixel movement check below is unchanged.
  await radio("المقروء").evaluate(async el => {
    await Promise.allSettled(el.getAnimations().map(animation => animation.finished));
  });
  const tabBox = await radio("المقروء").boundingBox();
  const rounds = before ? 1 : 10;
  for (let i = 0; i < rounds; i++) {
    await chooseKind("system", "النظام");
    await pause(120);
    if (i === 0) await shot(name("04-system"));
    await chooseKind("all", "كل الأنواع");
    await pause(120);
    if (i === 0) await shot(name("05-all-types-after-system"));
    if (before) break;
    const tabsNow = await radio("المقروء").boundingBox();
    assert.ok(Math.abs(tabsNow.y - tabBox.y) < 1 && Math.abs(tabsNow.x - tabBox.x) < 1, `round ${i + 1}: the read tabs did not move`);
    assert.equal(await radio("المقروء").getAttribute("aria-checked"), "true", `round ${i + 1}: «المقروء» stays chosen`);
    const kindBox = await page.getByTestId("notice-kind").boundingBox();
    const top = await first.boundingBox();
    assert.ok(top && top.y >= kindBox.y + kindBox.height, `round ${i + 1}: the first row is whole, under the filters`);
  }
  if (!before) mark("ten quick rounds keep the tabs and type on screen and start at the first whole row");
  if (before) { save(); return report; }

  // 3. The offer opens her campaign; Back returns to the same filter, type and row.
  await chooseKind("system", "النظام");
  const offer = row(/عرض إعلانكِ جاهز.*الساعة 21:46.*مراجعة العرض/);
  await offer.scrollIntoViewIfNeeded();
  await shot(name("06-offer-row"));
  await linger(1000);
  await offer.click();
  await page.getByTestId("ads-notice-offer").getByText("حملة عبوة الورد", { exact: true }).waitFor();
  await page.getByTestId("ads-notice-offer").getByText(/استُبدل العرض الذي وصلكِ \(النسخة 1\) بعرض أحدث \(النسخة 2\)/).waitFor();
  await pause(500);
  await shot(name("07-offer-opened-replaced"));
  await linger(1800);
  mark("the replaced offer opens its campaign and says it was replaced");
  await button("رجوع").click();
  await heading("الإشعارات").waitFor();
  await page.getByRole("button", { name: "النوع: النظام", exact: true }).waitFor();
  assert.equal(await radio("المقروء").getAttribute("aria-checked"), "true", "Back keeps «المقروء»");
  const offerBack = await row(/عرض إعلانكِ جاهز.*الساعة 21:46/).boundingBox();
  const kindBox = await page.getByTestId("notice-kind").boundingBox();
  assert.ok(offerBack.y >= kindBox.y && offerBack.y < viewport.height * 0.6, "Back returns to the row she opened");
  await pause(300);
  await shot(name("08-back-same-row"));
  mark("Back returns to the same filter, type and row");
  if (clip) { await pause(1800); save(); return report; }

  await (await reveal(/عرض إعلانكِ جاهز.*الساعة 20:10.*مراجعة العرض/)).click();
  await page.getByTestId("ads-notice-offer").getByText("حملة شامبو الأعشاب", { exact: true }).waitFor();
  assert.equal(await page.getByTestId("ads-notice-offer").getByText(/استُبدل|لم يعد هذا العرض/).count(), 0, "her current offer opens without a warning");
  await page.getByTestId("ads-quote").first().waitFor();
  await shot(name("09-second-campaign-offer"));
  mark("a second campaign of the same account opens its own offer");
  await button("رجوع").click();
  await heading("الإشعارات").waitFor();
  await (await reveal(/تعديل مطلوب لإعلانكِ/)).click();
  await page.getByText("هذه الحملة غير متاحة في حسابكِ", { exact: true }).first().waitFor();
  await shot(name("10-foreign-campaign"));
  mark("a campaign outside her workspace is refused");
  await button("رجوع").click();
  await heading("الإشعارات").waitFor();
  await (await reveal(/تم تشغيل إعلانكِ.*فتح إعلاناتي/)).click();
  await page.getByText("حملاتي", { exact: true }).first().waitFor();
  await shot(name("11-legacy-ad-list"));
  mark("an older ad notice without a campaign opens «إعلاناتي»");
  await button("رجوع").click();
  await heading("الإشعارات").waitFor();

  // 4. A row that leaves «غير المقروء» hands its place to the nearest remaining one.
  await chooseKind("all", "كل الأنواع");
  fixture.markUnread("n-delivered-22", "n-return-20", "n-paid-11");
  await page.getByRole("button", { name: "إغلاق مركز الإشعارات", exact: true }).click();
  await heading("الإشعارات").waitFor({ state: "hidden" });
  // Closing hands focus back to the bell that opened the centre, also after notices were opened and Back drew a new bell.
  await bellFocused("closing after opening notices returns focus to the bell");
  await bell().click();
  await heading("الإشعارات").waitFor();
  await page.getByText("3 غير مقروء", { exact: true }).waitFor();
  await radio("غير المقروء, 3").or(page.getByRole("radio", { name: /^غير المقروء/ })).first().click();
  await row(/غير مقروء، مرتجع جزئي للطلب 20/).waitFor();
  await shot(name("12-unread"));
  const spoken = await row(/مرتجع جزئي للطلب 20/).getAttribute("aria-label");
  assert.match(spoken, /^غير مقروء، مرتجع جزئي للطلب 20، سيروم الورد × 1، عُكست حصة هذه القطع فقط من ربحك · بقية القطع مسلّمة، الساعة 15:13، فتح التفاصيل$/);
  assert.equal((spoken.match(/تم التسليم/g) || []).length, 0, "the return row does not repeat «تم التسليم»");
  await row(/مرتجع جزئي للطلب 20/).click();
  await page.getByText("مراحل الطلب", { exact: true }).first().waitFor({ timeout: 15000 }).catch(() => {});
  await pause(400);
  await button("رجوع").click();
  await heading("الإشعارات").waitFor();
  await row(/صُرف طلب القبض 11/).waitFor();
  assert.equal(await row(/مرتجع جزئي للطلب 20/).count(), 0, "the opened row left «غير المقروء»");
  await shot(name("13-unread-after-open"));
  mark("the opened row leaves «غير المقروء» and the nearest one takes its place");

  // 5. «قراءة الجميع» while a new notice arrives.
  fixture.arriveOnReadAll = true;
  await button("تعليم الجميع كمقروء").click();
  await page.getByText("1 غير مقروء", { exact: true }).waitFor();
  const last = fixture.reads[fixture.reads.length - 1];
  assert.equal(last.p_notice, null);
  assert.ok(last.p_until, "«قراءة الجميع» sends the newest notice she saw");
  await row(/غير مقروء، أُسند للكابتن · طلب 23/).waitFor();
  await shot(name("14-read-all-new-arrival"));
  mark("a notice arriving during «قراءة الجميع» stays unread");

  // 6. Empty states and a failed refresh.
  await button("تعليم الجميع كمقروء").click();
  await page.getByText("قرأتِ كل إشعاراتك", { exact: true }).first().waitFor();
  await shot(name("15-empty-all-read"));
  await inboxButton("عرض الكل").click();
  assert.equal(await page.getByRole("radio", { name: "الكل", exact: true }).first().getAttribute("aria-checked"), "true");
  await page.getByRole("radio", { name: /^غير المقروء/ }).first().click();
  await chooseKind("offer", "عروض");
  await page.getByText("لا توجد عروض ضمن هذا الفلتر", { exact: true }).first().waitFor();
  await shot(name("16-empty-type"));
  await inboxButton("مسح الفلتر").click();
  await page.getByRole("button", { name: "النوع: كل الأنواع", exact: true }).waitFor();
  mark("empty states explain the filter and offer «عرض الكل» or «مسح الفلتر»");
  await page.getByRole("radio", { name: "الكل", exact: true }).first().click();
  // Keep the outage active through the capture, including any staggered background poll.
  fixture.activityUnavailable = true;
  await page.getByRole("button", { name: "إغلاق مركز الإشعارات", exact: true }).click();
  await heading("الإشعارات").waitFor({ state: "hidden" });
  await bell().click();
  await page.getByText("تعذّر تحميل الإشعارات. أعيدي المحاولة.", { exact: true }).first().waitFor();
  assert.ok(await row(/تم التسليم · طلب 22/).isVisible(), "the rows stay while the refresh failed");
  await shot(name("17-refresh-failed"));
  const retry = inboxButton("إعادة المحاولة");
  await retry.waitFor({ state: "visible" });
  fixture.activityUnavailable = false;
  const recovered = page.waitForResponse((response) =>
    response.request().method() === "POST" && new URL(response.url()).pathname.endsWith("/marketer_activity") && response.ok(),
    { timeout: 15000 });
  await Promise.all([retry.click(), recovered]);
  await page.getByText("تعذّر تحميل الإشعارات. أعيدي المحاولة.", { exact: true }).first().waitFor({ state: "hidden" });
  mark("a failed refresh keeps the list and recovers with «إعادة المحاولة»");

  // 1b. Quick close and reopen: the surface returns to the bell, nothing is left behind.
  for (let i = 0; i < 3; i++) {
    await page.getByRole("button", { name: "إغلاق مركز الإشعارات", exact: true }).click();
    await pause(60);
    if (i === 0) await shot(name("18-closing-60ms"));
    await heading("الإشعارات").waitFor({ state: "hidden" });
    await bell().click();
    await heading("الإشعارات").waitFor();
  }
  await pause(400);
  assert.equal(await page.getByTestId("notice-surface").count(), 1, "one surface after quick close and reopen");
  mark("quick close and reopen leave one surface");
  // The keyboard way out: Escape closes the centre and the bell has focus again.
  await page.keyboard.press("Escape");
  await heading("الإشعارات").waitFor({ state: "hidden" });
  await bellFocused("Escape closes the centre and returns focus to the bell");
  mark("closing returns focus to the bell (close button and Escape)");
  save();
  return report;
}

module.exports = { createNotificationsFixture, runNotificationsReview };
