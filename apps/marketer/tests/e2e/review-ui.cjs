// Focused regression acceptance for the four December 1 UI review requests.
// REVIEW_UI=1 node tests/e2e/web-journey.cjs <web export> <evidence directory>
// Uses the existing synthetic HTTP fixture. This is not Android TalkBack/IME evidence.
const { openAllProducts, openDirectory } = require("./products-entry.cjs");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

async function runUIReview({ page, shot, out }) {
  const button = (name) => page.getByRole("button", { name, exact: true });
  const heading = (name) => page.getByRole("heading", { name, exact: true });
  const report = { scope: "React Native Web, synthetic server responses", viewport: page.viewportSize(),
    reducedMotion: process.env.REDUCED_MOTION === "1", checks: [] };
  const mark = (check) => { report.checks.push(check); console.log("ui-review:", check); };

  await page.getByRole("textbox", { name: "رقم الموبايل", exact: true }).fill("٠٩١٢٣٤٥٦٧٨");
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
  await page.getByRole("tab", { name: "المنتجات", exact: true }).click();
  await openDirectory(page);
  const group = page.getByRole("radiogroup", { name: "طريقة عرض التصنيفات", exact: true });
  assert.equal(await group.getByRole("radio").count(), 3, "group keeps all child radios accessible");
  for (const name of ["شبكة", "بطاقات", "قائمة"]) {
    const radio = group.getByRole("radio", { name, exact: true });
    await radio.click();
    assert.equal(await radio.isChecked(), true);
    const box = await radio.boundingBox();
    assert.ok(box.width >= 48 && box.height >= 48, "layout option has a 48dp target");
  }
  await shot("ui-review-01-category-group");
  mark("named radiogroup exposes all three selectable, 48dp radio controls");

  await button("كل المنتجات").click();
  const openQuick = async () => {
    await button("إضافة سريعة: كريم مرطّب").click();
    await heading("إضافة سريعة").waitFor();
    await page.waitForTimeout(300);
  };
  await openQuick();
  const helper = button("ساعدني بالاختيار");
  const arrowCosine = () => helper.evaluate((element) => {
    const arrow = element.lastElementChild;
    return new DOMMatrixReadOnly(getComputedStyle(arrow).transform).a;
  });
  assert.ok(Math.abs(await arrowCosine() - 1) < 0.02, "collapsed arrow points down");
  await helper.click();
  await page.waitForTimeout(250);
  assert.equal(await helper.getAttribute("aria-expanded"), "true");
  assert.ok(Math.abs(await arrowCosine() + 1) < 0.02, "expanded arrow rotates 180 degrees");
  await shot("ui-review-02-profit-expanded");
  await helper.click();
  await page.waitForTimeout(250);
  assert.equal(await helper.getAttribute("aria-expanded"), "false");
  assert.ok(Math.abs(await arrowCosine() - 1) < 0.02, "collapsed arrow returns to zero");
  mark("profit choices expand/collapse with a 180-degree arrow and matching expanded semantics");

  // A completed close must not fire later and dismiss a newly opened instance.
  await button("إغلاق").click();
  await heading("إضافة سريعة").waitFor({ state: "hidden" });
  await openQuick();
  await page.waitForTimeout(350);
  assert.equal(await heading("إضافة سريعة").isVisible(), true, "old completion cannot close the next sheet");
  await button("إغلاق").evaluate((element) => { element.click(); element.click(); });
  await heading("إضافة سريعة").waitFor({ state: "hidden" });
  mark("normal completion, rapid repeated close and reopen leave no late callback or blocker");

  // Drop animation frames to simulate a UI callback that cannot complete. Timers still run.
  await openQuick();
  await page.evaluate(() => {
    window.__reviewOriginalRAF = window.requestAnimationFrame;
    window.requestAnimationFrame = () => 0;
  });
  try {
    await button("إغلاق").evaluate((element) => element.click());
    await page.waitForTimeout(30);
    const closing = page.getByRole("heading", { name: "إضافة سريعة", exact: true, includeHidden: true });
    if (await closing.count()) {
      const pointerEvents = await closing.evaluate((element) => getComputedStyle(element.closest('[aria-modal="true"]')).pointerEvents);
      assert.equal(pointerEvents, "none", "closing overlay ignores input while animation is suspended");
    }
    await page.waitForTimeout(350);
    assert.equal(await closing.count(), 0, "fallback removes the Modal wrapper without animation completion");
  } finally {
    await page.evaluate(() => {
      window.requestAnimationFrame = window.__reviewOriginalRAF;
      delete window.__reviewOriginalRAF;
    });
  }
  await openQuick();
  await button("إغلاق").click();
  await heading("إضافة سريعة").waitFor({ state: "hidden" });
  mark("missing animation frames still close within fallback and leave the next sheet operable");

  // Nested native modals must close only their own layer and release the parent controls.
  await page.getByRole("tab", { name: "طلباتي", exact: true }).click();
  await button("تصفية وترتيب").click();
  await heading("تصفية وترتيب الطلبات").waitFor();
  await button("اختاري منطقة التوصيل").click();
  await heading("منطقة التوصيل").waitFor();
  await button("إغلاق").last().click();
  await heading("منطقة التوصيل").waitFor({ state: "hidden" });
  await heading("تصفية وترتيب الطلبات").waitFor();
  await page.waitForTimeout(350);
  await button("اختاري منطقة التوصيل").click();
  await heading("منطقة التوصيل").waitFor();
  await button("إغلاق").last().click();
  await heading("منطقة التوصيل").waitFor({ state: "hidden" });
  await shot("ui-review-03-nested-parent-restored");
  await button("إغلاق").click();
  await heading("تصفية وترتيب الطلبات").waitFor({ state: "hidden" });
  await button("تصفية وترتيب").click();
  await heading("تصفية وترتيب الطلبات").waitFor();
  await button("إغلاق").click();
  await heading("تصفية وترتيب الطلبات").waitFor({ state: "hidden" });
  mark("nested sheet close retains the parent; parent close releases the underlying page");

  fs.writeFileSync(path.join(out, "ui-review-result.json"), JSON.stringify(report, null, 2) + "\n");
}

module.exports = { runUIReview };
