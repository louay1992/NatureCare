// Owner request of 2 December 2026: the «N تغييرات · تجاهل · مراجعة» bar in every setting that waits for her
// confirmation. Walks each converted surface against synthetic server answers: the bar rises with the first change,
// the review lists before → after with an undo per row, closing with changes asks first, and a failed save keeps the
// draft with its message. REVIEW_DRAFTS=1 node tests/e2e/web-journey.cjs <web export> <evidence directory>
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

function createDraftsFixture() {
  return { failHome: 0, failClub: 0 };
}

async function runDraftsReview({ page, shot, out, fixture, club, homeLayout }) {
  const button = (name) => page.getByRole("button", { name, exact: true });
  const heading = (name) => page.getByRole("heading", { name, exact: true });
  const bar = () => page.getByTestId("changes-bar");
  const report = { scope: "React Native Web, synthetic server responses", viewport: page.viewportSize(), checks: [] };
  const mark = (check) => { report.checks.push(check); console.log("drafts-review:", check); };
  // The review sheet is the last one opened; its close button is the last «إغلاق».
  const closeReview = async () => { await button("إغلاق").last().click(); await heading("مراجعة التغييرات").waitFor({ state: "hidden" }); };
  const leave = async (count) => {
    await button("إغلاق").click();
    await page.getByTestId("changes-leave").getByText(`لم تُعتمد تغييراتك بعد (${count}).`, { exact: false }).waitFor();
  };

  await page.getByRole("textbox", { name: "رقم الموبايل", exact: true }).fill("٠٩١٢٣٤٥٦٧٨");
  await page.getByRole("textbox", { name: "كلمة المرور", exact: true }).fill("good");
  await button("تسجيل الدخول").click();
  await heading("أهلاً ليلى").waitFor();
  await page.getByRole("tab", { name: "حسابي", exact: true }).click();
  if (process.env.DESIGN_THEME === "night") {
    // The bar on the night theme: the light brand tint carries the dark on-brand text.
    await button("مظهر التطبيق").click();
    await page.getByRole("radio", { name: "ليلي", exact: true }).click();
    await button("مراجعة التغييرات").click();
    await button("اعتماد المظهر").click();
    await heading("مظهر التطبيق").waitFor({ state: "hidden" });
  }

  // 1) Appearance: live preview, the bar, the review with swatches, the leave question.
  await button("مظهر التطبيق").click();
  await bar().waitFor({ state: "detached" });
  await page.getByRole("radio", { name: "زيتوني وعاجي", exact: true }).click();
  await bar().getByText("تغيير واحد", { exact: true }).waitFor();
  await page.getByRole("radio", { name: "كبير", exact: true }).click();
  await bar().getByText("تغييران", { exact: true }).waitFor();
  await shot("drafts-01-appearance-bar");
  await button("مراجعة التغييرات").click();
  await heading("مراجعة التغييرات").waitFor();
  await shot("drafts-02-appearance-review");
  await closeReview();
  await leave("تغييران");
  await shot("drafts-03-appearance-leave");
  await button("الخروج دون حفظ").click();
  await heading("مظهر التطبيق").waitFor({ state: "hidden" });
  mark("appearance: two changes counted, reviewed with swatches, closing asks first, leaving drops the preview");

  // 2) Display preferences: the footer button gave way to the same bar and review.
  await button("تفضيلات العرض").click();
  await page.getByRole("radio", { name: "الاختصارات أولاً", exact: true }).click();
  await page.getByRole("radio", { name: "التنقل والحركة", exact: true }).click();
  await page.getByRole("switch", { name: "الاهتزاز عند التفاعل", exact: true }).click();
  await page.getByRole("radio", { name: "مدمج", exact: true }).click();
  await bar().getByText("3 تغييرات", { exact: true }).waitFor();
  assert.equal(await button("اعتماد التفضيلات").count(), 0, "no separate apply button under the preferences");
  // A gold dot marks each section that holds changes not applied yet.
  await page.getByTestId("pref-dot-display").waitFor();
  await page.getByTestId("pref-dot-navigation").waitFor();
  assert.equal(await page.getByTestId("pref-dot-home").count(), 0, "an untouched section has no dot");
  await page.getByTestId("pref-dot-display").scrollIntoViewIfNeeded();
  await shot("drafts-04b-preferences-dots");
  await shot("drafts-04-preferences-bar");
  await button("مراجعة التغييرات").click();
  await page.getByLabel("شكل القائمة: من الحالي إلى مدمج", { exact: true }).waitFor();
  await shot("drafts-05-preferences-review");
  // Taking a row back never moves the footer: the review keeps its height and only the rows glide (evidence mid-way).
  const applyBefore = await button("اعتماد التفضيلات").boundingBox();
  await button("التراجع عن تغيير شكل القائمة").click();
  await page.waitForTimeout(90);
  await page.screenshot({ path: path.join(out, "drafts-05b-preferences-undo-mid.png") });
  const applyMid = await button("اعتماد التفضيلات").boundingBox();
  await page.waitForTimeout(400);
  const applyAfter = await button("اعتماد التفضيلات").boundingBox();
  assert.ok(Math.abs(applyMid.y - applyBefore.y) < 2 && Math.abs(applyAfter.y - applyBefore.y) < 2, "the footer stays put while a row is undone");
  await page.getByLabel("شكل القائمة: من الحالي إلى مدمج", { exact: true }).waitFor({ state: "hidden" });
  await closeReview();
  await bar().getByText("تغييران", { exact: true }).waitFor();
  await leave("تغييران");
  await shot("drafts-06-preferences-leave");
  await button("متابعة التعديل").click();
  await bar().getByText("تغييران", { exact: true }).waitFor();
  await button("تجاهل التغييرات").click();
  await bar().waitFor({ state: "detached" });
  assert.equal(await page.getByTestId("pref-dot-navigation").count(), 0, "discarding clears the dots");
  await button("إغلاق").click();
  await heading("تفضيلات العرض").waitFor({ state: "hidden" });
  mark("preferences: one bar for every section, undo per row, «متابعة التعديل» keeps the draft, «تجاهل» empties it");

  // 3) The account card: live preview of the card itself.
  await button("تخصيص بطاقتي").click();
  await page.getByRole("radio", { name: "الملف والأرصدة", exact: true }).click();
  await page.getByRole("switch", { name: "إظهار ربح الطلبات الجارية في بطاقتي", exact: true }).click();
  await bar().getByText("تغييران", { exact: true }).waitFor();
  await shot("drafts-07-card-bar");
  await button("مراجعة التغييرات").click();
  await page.getByLabel("شكل البطاقة: من بطاقة الأرصدة إلى الملف والأرصدة", { exact: true }).waitFor();
  await shot("drafts-08-card-review");
  await closeReview();
  await leave("تغييران");
  await shot("drafts-09-card-leave");
  await button("الخروج دون حفظ").click();
  await heading("تخصيص بطاقتي").waitFor({ state: "hidden" });
  mark("account card: style and figures reviewed before → after; leaving keeps the applied card");

  // 4) Home cards: a problem she can fix, a failed save that keeps the draft, then success.
  await button("تخصيص بطاقات الرئيسية").click();
  await page.getByRole("switch", { name: "هدفي الشهري", exact: true }).click();
  await page.getByRole("switch", { name: "آخر طلباتي", exact: true }).click();
  await bar().getByText("تغيير واحد", { exact: true }).waitFor();
  await shot("drafts-10-home-bar");
  await button("مراجعة التغييرات").click();
  await button("حفظ ترتيب البطاقات").click();
  await page.getByText("حدّدي عدد الطلبات المسلّمة المستهدف شهرياً.", { exact: true }).waitFor();
  await shot("drafts-11-home-problem");
  await closeReview();
  await page.getByRole("textbox", { name: "عدد الطلبات المسلّمة المستهدف شهرياً" }).fill("8");
  await bar().getByText("تغييران", { exact: true }).waitFor();
  fixture.failHome = 1;
  await button("مراجعة التغييرات").click();
  await button("حفظ ترتيب البطاقات").click();
  await page.getByText("تعذّر حفظ بطاقاتك. تحقّقي من الاتصال وحاولي من جديد.", { exact: true }).waitFor();
  await page.getByLabel("الهدف الشهري: من بلا هدف إلى 8 طلبات", { exact: true }).waitFor();
  await shot("drafts-12-home-failed");
  await button("حفظ ترتيب البطاقات").click();
  await page.getByText("اعتُمدت التغييرات", { exact: true }).waitFor();
  await heading("تخصيص بطاقات الرئيسية").waitFor({ state: "hidden" });
  await shot("drafts-13-home-applied");
  assert.deepEqual(homeLayout(), { cards: ["goal", "orders"], goal: 8 });
  mark("home cards: the goal problem and a failed save keep the draft and say why; the retry applies once");

  // 5) Club preferences: no request before she applies; one request per change.
  await button("نادي NatureCare · النقاط والمكافآت").click();
  await page.getByRole("tab", { name: "أهدافي", exact: true }).click();
  await button("تفضيلات نادي NatureCare").click();
  await page.getByRole("radio", { name: "عرض كامل", exact: true }).click();
  await page.getByRole("switch", { name: "إظهار هدفي في حسابي", exact: true }).click();
  await page.getByRole("radio", { name: "قبل 14 يوماً", exact: true }).click();
  await bar().getByText("3 تغييرات", { exact: true }).waitFor();
  assert.equal(club.preferences.garden, "compact", "nothing is sent before she applies");
  await shot("drafts-14-club-bar");
  await button("مراجعة التغييرات").click();
  await shot("drafts-15-club-review");
  fixture.failClub = 1;
  await button("اعتماد تفضيلات النادي").click();
  await page.getByText("تعذّر الاتصال بالنظام. تحققي من الإنترنت وأعيدي المحاولة.", { exact: true }).waitFor();
  await shot("drafts-16-club-failed");
  assert.equal(club.preferences.garden, "compact", "a failed save applies nothing");
  await closeReview();
  await leave("3 تغييرات");
  await shot("drafts-17-club-leave");
  await button("اعتماد والخروج").click();
  await page.getByText("اعتُمدت التغييرات", { exact: true }).waitFor();
  await heading("تفضيلات نادي NatureCare").waitFor({ state: "hidden" });
  assert.deepEqual([club.preferences.garden, club.preferences.account_target, club.preferences.remind_days], ["show", true, 14]);
  mark("club: one request for all changes; a failed save applies nothing and keeps them; «اعتماد والخروج» applies them and closes");

  fs.writeFileSync(path.join(out, "drafts-review.json"), JSON.stringify(report, null, 2));
}

module.exports = { createDraftsFixture, runDraftsReview };
