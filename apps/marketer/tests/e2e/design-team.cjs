// Supplemental local-only design acceptance. Reuses the synthetic HTTP fixture in web-journey.cjs.
// Usage: node tests/e2e/design-team.cjs <exported web dir> <evidence dir>
// This is React Native Web evidence; it does not certify Android IME, TalkBack, font_scale, or frame rate.
const { openAllProducts, openDirectory } = require("./products-entry.cjs");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

async function horizontalBounds(page, locator, description) {
  const box = await locator.boundingBox();
  assert.ok(box, `${description} has bounds`);
  assert.ok(box.x >= -1 && box.x + box.width <= page.viewportSize().width + 1,
    `${description} stays horizontally inside ${page.viewportSize().width}px: ${JSON.stringify(box)}`);
  return box;
}

async function runDesignTeam({ page, shot, club, walletReads, out }) {
  const report = { viewport: page.viewportSize(), theme: process.env.DESIGN_THEME || "nature",
    textSize: process.env.DESIGN_TEXT_SIZE || "normal", reducedMotion: process.env.REDUCED_MOTION === "1",
    scope: "React Native Web with entirely synthetic HTTP responses", exportBundle: process.env.DESIGN_EXPORT || null, checks: [] };
  const bundleSource = await page.locator('script[src*="_expo/static/js/web/"]').first().getAttribute("src");
  report.loadedBundleURL = bundleSource;
  report.exportBundle = bundleSource?.match(/index-([a-f0-9]+)\.js/)?.[1] || report.exportBundle;
  const button = (name) => page.getByRole("button", { name, exact: true });
  const account = page.getByRole("tab", { name: "حسابي", exact: true });
  const home = page.getByRole("tab", { name: "الرئيسية", exact: true });
  const products = page.getByRole("tab", { name: "المنتجات", exact: true });
  const back = () => button("رجوع").click();
  const mark = (check) => { report.checks.push(check); console.log("design-check:", check); };
  async function checkAccountAmount() {
    const amount = button("فتح كشف الرصيد من بطاقتي").getByText("120,000 ل.س", { exact: true });
    await amount.waitFor();
    await button("تخصيص بطاقتي").scrollIntoViewIfNeeded();
    const amountBox = await horizontalBounds(page, amount, "account available amount and currency");
    const metricBox = await button("فتح كشف الرصيد من بطاقتي").boundingBox();
    assert.ok(amountBox.y >= metricBox.y - 1 && amountBox.y + amountBox.height <= metricBox.y + metricBox.height + 1,
      "account amount remains inside its own metric surface rather than overlapping the points row");
    const pointsMetric = button("رصيد النقاط والمكافآت");
    const pointsBox = await pointsMetric.boundingBox();
    const pointsValue = await pointsMetric.getByText("130", { exact: true }).boundingBox();
    const expiryBox = await pointsMetric.getByText("5 ستنتهي قريباً", { exact: true }).boundingBox();
    assert.ok(metricBox.x + metricBox.width <= pointsBox.x + 1 || pointsBox.x + pointsBox.width <= metricBox.x + 1 ||
      metricBox.y + metricBox.height <= pointsBox.y + 1 || pointsBox.y + pointsBox.height <= metricBox.y + 1,
      "account money and points metric surfaces do not overlap");
    for (const [label, box] of [["points amount", pointsValue], ["points expiry", expiryBox]]) {
      assert.ok(box.y >= pointsBox.y - 1 && box.y + box.height <= pointsBox.y + pointsBox.height + 1,
        `${label} stays inside the points metric surface`);
    }
    report.accountMetricBounds = { balance: metricBox, balanceAmount: amountBox, points: pointsBox, pointsValue, expiry: expiryBox };
    report.accountAmountGeometry = await amount.evaluate((element) => ({ height: element.getBoundingClientRect().height,
      line: parseFloat(getComputedStyle(element).lineHeight), scroll: element.scrollWidth, width: element.clientWidth }));
    assert.ok(report.accountAmountGeometry.height <= report.accountAmountGeometry.line + 2 &&
      report.accountAmountGeometry.scroll <= report.accountAmountGeometry.width + 1,
      "account available amount and currency stay on one readable line without clipping");
  }


  await page.getByRole("textbox", { name: "رقم الموبايل", exact: true }).fill("٠٩١٢٣٤٥٦٧٨");
  await page.getByRole("textbox", { name: "كلمة المرور", exact: true }).fill("good");
  await button("تسجيل الدخول").click();
  await page.getByRole("heading", { name: "أهلاً ليلى", exact: true }).waitFor();

  // Configure the persisted appearance through the same UI as a real user, not through injected CSS.
  const themeName = { nature: "ناتشر كير", rose: "وردي وسماوي", night: "ليلي" }[report.theme];
  if (report.theme !== "nature" || report.textSize !== "normal") {
    await account.click();
    await button("مظهر التطبيق").click();
    await page.getByRole("radio", { name: themeName, exact: true }).click();
    if (report.textSize === "larger") await page.getByRole("radio", { name: "أكبر", exact: true }).click();
    await button("مراجعة التغييرات").click();
    await button("اعتماد المظهر").click();
    await page.getByRole("heading", { name: "مظهر التطبيق", exact: true }).waitFor({ state: "hidden" });
    await home.click();
  }
  if (process.env.DESIGN_ACCOUNT_ONLY === "1") {
    await account.click();
    await checkAccountAmount();
    await shot("design-account-final");
    const privacyBefore = await horizontalBounds(page, button("إخفاء المبالغ"), "account privacy action");
    const anchorBefore = await button("تخصيص بطاقتي").boundingBox();
    await button("إخفاء المبالغ").click();
    await button("إظهار المبالغ").waitFor();
    const privacyAfter = await horizontalBounds(page, button("إظهار المبالغ"), "hidden account privacy action");
    const anchorAfter = await button("تخصيص بطاقتي").boundingBox();
    report.privacyBounds = { before: privacyBefore, after: privacyAfter, anchorBefore, anchorAfter };
    fs.writeFileSync(path.join(out, "design-account-result.json"), JSON.stringify(report, null, 2) + "\n");
    assert.ok(Math.abs((privacyBefore.y - anchorBefore.y) - (privacyAfter.y - anchorAfter.y)) <= 1 && Math.abs(privacyBefore.x - privacyAfter.x) <= 1,
      "hiding account amounts does not move the privacy control");
    assert.doesNotMatch(await button("فتح كشف الرصيد من بطاقتي").textContent(), /120,000/,
      "hiding the balance removes the number from the account metric");
    report.privacyBounds = { before: privacyBefore, after: privacyAfter };
    await shot("design-account-private");
    await button("إظهار المبالغ").click();
    await button("إخفاء المبالغ").waitFor();
    await checkAccountAmount();
    mark("account money and currency remain whole and privacy geometry stays stable at the selected appearance scale");
    fs.writeFileSync(path.join(out, "design-account-result.json"), JSON.stringify(report, null, 2) + "\n");
    return;
  }
  if (process.env.DESIGN_FOCUS_ONLY === "1") {
    if (await button("جلب آخر تعديل").count()) {
      await horizontalBounds(page, button("جلب آخر تعديل"), "preview update action");
      await button("جلب آخر تعديل").click();
      await page.getByText("الفحص متاح داخل APK المعاينة المهيأة فقط", { exact: true }).waitFor();
      assert.equal(await button("حفظت عملي، طبّقي المعاينة").count(), 0, "web feedback never pretends native OTA is ready");
      mark("actual preview toolbar is bounded and gives truthful native-only feedback");
      await shot("design-preview-native-only");
    }
    await account.click();
    await button("NatureCare Plus").click();
    await button("ابحثي عن مكافأة").click();
    const focusedSearch = page.getByRole("textbox", { name: "ابحثي عن مكافأة", exact: true });
    await focusedSearch.fill("تشخيص التركيز");
    report.focusedInputStyle = await focusedSearch.evaluate((element) => {
      const computed = getComputedStyle(element);
      return { tag: element.tagName, border: computed.border, borderWidth: computed.borderWidth, borderStyle: computed.borderStyle,
        outline: computed.outline, outlineWidth: computed.outlineWidth, outlineStyle: computed.outlineStyle,
        boxShadow: computed.boxShadow, className: element.className,
        parent: { border: getComputedStyle(element.parentElement).border, borderWidth: getComputedStyle(element.parentElement).borderWidth, outline: getComputedStyle(element.parentElement).outline } };
    });
    if (process.env.DESIGN_EXPECT_FOCUS_SOLID === "1") {
      assert.equal(report.focusedInputStyle.outlineStyle, "solid");
      assert.equal(report.focusedInputStyle.outlineWidth, "0px");
      assert.equal(report.focusedInputStyle.parent.borderWidth, "2px");
      mark("focused input uses the themed parent border without the UA automatic outline");
    }
    await shot("design-focus-diagnostic");
    fs.writeFileSync(path.join(out, "design-focus-result.json"), JSON.stringify(report, null, 2) + "\n");
    console.log("focus-style:", JSON.stringify(report.focusedInputStyle));
    return;
  }
  await shot("design-01-home");
  await horizontalBounds(page, page.getByTestId("bottom-navigation").first(), "bottom navigation");
  mark("home and bottom navigation render in selected theme and text size");

  await products.click();
  await openDirectory(page);
  const search = page.getByRole("textbox", { name: "البحث في التصنيفات", exact: true });
  await search.waitFor();
  for (const [label, slug] of [["شبكة", "grid"], ["بطاقات", "cards"], ["قائمة", "list"]]) {
    const option = page.getByRole("radio", { name: label, exact: true });
    await option.click();
    assert.equal(await option.isChecked(), true, `${label} is selected`);
    const control = await horizontalBounds(page, option, `${label} view control`);
    assert.ok(control.width >= 47 && control.height >= 47, `${label} has an Android-sized target`);
    const category = page.getByRole("button", { name: /^العناية بالبشرة،/ });
    await category.waitFor();
    await category.scrollIntoViewIfNeeded();
    await horizontalBounds(page, category, `${label} category`);
    await shot("design-02-categories-" + slug);
  }
  await search.fill("لايوجدصنفبهذاالاسم");
  await page.getByText("لا توجد تصنيفات مطابقة", { exact: true }).waitFor();
  await button("مسح البحث").click();
  assert.equal(await search.inputValue(), "");
  await page.getByRole("button", { name: /^العناية بالبشرة،/ }).waitFor();
  mark("three category layouts keep 48dp controls and category bounds; zero search can clear");

  // Cart amount remains exact on rapid changes; action stays above bottom dock.
  await openAllProducts(page);
  await button("كريم مرطّب").click();
  await page.getByRole("textbox", { name: "ربحك لكل قطعة (ل.س)", exact: true }).fill("1000");
  await button("أضيفي إلى السلة").click();
  await button("عرض السلة").click();
  await page.getByTestId("profit-discard").click();
  const checkout = button("إتمام الطلب");
  await checkout.waitFor();
  const actionBox = await horizontalBounds(page, checkout, "cart checkout");
  const dock = await page.getByTestId("bottom-navigation").first().boundingBox();
  assert.ok(actionBox.y + actionBox.height <= dock.y + 1, "cart checkout clears the bottom navigation");
  const fixedAmount = page.getByText("46,000 ل.س", { exact: true }).last();
  await horizontalBounds(page, fixedAmount, "cart estimate amount and currency");
  const amountLine = await fixedAmount.evaluate((element) => ({ height: element.getBoundingClientRect().height, line: parseFloat(getComputedStyle(element).lineHeight), content: element.textContent, scroll: element.scrollWidth, width: element.clientWidth }));
  assert.ok(amountLine.height <= amountLine.line + 2 && amountLine.scroll <= amountLine.width + 1, "cart estimate stays on one readable line without clipping");
  await shot("design-03-cart");
  mark("cart checkout is readable and clear of the navigation dock");

  await account.click();
  await button("فتح كشف الرصيد من بطاقتي").getByText(/120,000/).waitFor();
  await checkAccountAmount();
  await shot("design-04-account");
  await button("الرصيد وكشف الحركات").click();
  await button("طلب قبض جديد").waitFor();
  await page.waitForTimeout(400);
  const before = walletReads();
  for (let i = 0; i < 10; i++) {
    await button("سجل طلبات القبض").click();
    await page.getByRole("heading", { name: "سجل طلبات القبض", exact: true }).waitFor();
    await button("كشف الحركات").click();
    await page.getByRole("textbox", { name: "بحث في السجل", exact: true }).waitFor();
  }
  await page.waitForTimeout(500);
  const afterTabs = walletReads();
  assert.equal(afterTabs, before, "wallet peer tabs retain their loaded instance without another HTTP fetch");
  assert.equal(await page.getByLabel("جارٍ تحميل كشف الحركات", { exact: true }).count(), 0,
    "wallet peer tabs do not show initial-loading skeletons");
  await shot("design-05-wallet");
  await back();
  await button("الرصيد وكشف الحركات").waitFor();
  assert.equal(await button("رجوع").count(), 0, "one Back returns to account after peer tab changes");
  report.walletReadsBeforeTabs = before; report.walletReadsAfterTabs = afterTabs; report.walletReadsAfterBack = walletReads();
  mark("10 wallet peer-tab round trips preserve the loaded data and one-step Back history");

  await button("NatureCare Plus").click();
  await page.getByRole("button", { name: /^مجموعة العناية،/ }).waitFor();
  if (await page.getByRole("textbox", { name: "ابحثي عن مكافأة", exact: true }).count() === 0) await button("ابحثي عن مكافأة").click();
  const rewardSearch = page.getByRole("textbox", { name: "ابحثي عن مكافأة", exact: true });
  await horizontalBounds(page, rewardSearch, "reward search");
  const firstFilter = button("الكل");
  await firstFilter.scrollIntoViewIfNeeded();
  await horizontalBounds(page, firstFilter, "initial RTL reward filter");
  await shot("design-06-club-store");
  for (const label of ["برصيدي الآن", "قريبة مني", "منتجات NatureCare", "أدوات البيع", "رصيد مالي", "مفضّلتي", "الكل"]) {
    const chip = button(label);
    await chip.scrollIntoViewIfNeeded();
    const bounds = await horizontalBounds(page, chip, `reward chip ${label}`);
    assert.ok(bounds.height >= 47, `reward chip ${label} has a 48dp touch target`);
    await chip.click();
  }
  await rewardSearch.fill("جائزةلاتوجد");
  await button("مسح البحث والفلاتر").waitFor();
  await button("مسح البحث والفلاتر").scrollIntoViewIfNeeded();
  assert.equal(await page.getByRole("button", { name: /^مجموعة العناية،/ }).count(), 0);
  await shot("design-07-club-filter-empty");
  await button("مسح البحث والفلاتر").click();
  assert.equal(await rewardSearch.inputValue(), "");
  await page.getByRole("button", { name: /^مجموعة العناية،/ }).waitFor();
  mark("all RTL reward filters can be fully exposed; filtered empty state clears back to real rewards");
  await page.getByRole("tab", { name: "الأهداف", exact: true }).click();
  assert.equal(await page.getByRole("tab", { name: "الأهداف", exact: true }).getAttribute("aria-selected"), "true", "club active tab exposes its selected state");
  await page.getByText("هدف العناية", { exact: true }).waitFor();
  await shot("design-08-club-goals");
  await back();
  const configured = club.rewards;
  club.rewards = [];
  await button("NatureCare Plus").click();
  await rewardSearch.waitFor();
  await page.getByText("مكافآتكِ القادمة تبدأ هنا", { exact: true }).waitFor();
  await page.getByText("مكافآتكِ القادمة تبدأ هنا", { exact: true }).scrollIntoViewIfNeeded();
  assert.equal(await page.getByRole("button", { name: /^مجموعة العناية،/ }).count(), 0, "empty configuration never invents a reward");
  assert.equal(await button("مسح البحث والفلاتر").count(), 0, "unconfigured store does not offer a useless clear-filter action");
  await shot("design-09-club-unconfigured");
  club.rewards = configured;
  mark("unconfigured reward store has a distinct truthful state without fabricated content");
  fs.writeFileSync(path.join(out, "design-team-result.json"), JSON.stringify(report, null, 2) + "\n");
}

module.exports = { runDesignTeam };

if (require.main === module) {
  const exported = path.resolve(process.argv[2] || "out/web");
  const output = path.resolve(process.argv[3] || "out/design-team");
  const matrix = [
    { name: "390-nature-motion", width: 390, height: 800, theme: "nature", text: "normal", reduced: "0" },
    { name: "375-rose-large-reduced", width: 375, height: 770, theme: "rose", text: "larger", reduced: "1" },
    { name: "740-rose-landscape", width: 740, height: 410, theme: "rose", text: "normal", reduced: "1" },
    { name: "600-night-large", width: 600, height: 800, theme: "night", text: "larger", reduced: "1" },
  ];
  const selected = process.env.DESIGN_CASE ? matrix.filter((item) => item.name === process.env.DESIGN_CASE) : matrix;
  assert.ok(selected.length, "DESIGN_CASE matches a defined case");
  for (const item of selected) {
    const result = spawnSync(process.execPath, [path.join(__dirname, "web-journey.cjs"), exported, path.join(output, item.name)], {
      stdio: "inherit", env: { ...process.env, DESIGN_TEAM: "1", DESIGN_THEME: item.theme, DESIGN_TEXT_SIZE: item.text,
        VIEWPORT_WIDTH: String(item.width), VIEWPORT_HEIGHT: String(item.height), REDUCED_MOTION: item.reduced,
        RECORD_MOTION: process.env.RECORD_MOTION === "1" && item.name === "390-nature-motion" ? "1" : "0" },
    });
    if (result.status !== 0) { process.exitCode = result.status || 1; break; }
  }
}
