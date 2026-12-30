// The settings, driven the way he goes through them: «حسابي» → the settings → one of their pages → save → back.
// Every setting is one draft: one change is saved from the bar at the foot, several are read first and saved together.
const inside = (page) => page.locator('[data-testid^="pref-section-"]');
const back = (page) => page.getByTestId("preferences-screen").or(inside(page)).getByRole("button", { name: /^رجوع إلى / }).last();
/** To the page of one section (cards, orders, delivery, messages, sale, shipping, look, touch, nav, money), from wherever he stands in the settings. */
async function prefSection(page, id) {
  if (await page.getByTestId("pref-section-" + id).count()) return;
  if (await inside(page).count()) { await back(page).click(); await inside(page).waitFor({ state: "detached" }); }
  await page.getByTestId("settings-" + id).click();
  await page.getByTestId("pref-section-" + id).waitFor();
}
async function openPrefs(page, id) {
  await page.getByTestId("tab-account").click();
  await page.getByTestId("account-preferences").click();
  await page.getByTestId("pref-sections").waitFor();
  if (id) await prefSection(page, id);
}
/** «احفظ التغيير» for one change; «راجعها واحفظ» then «احفظها كلها» for several. */
async function applyPrefs(page) {
  const review = page.getByTestId("prefs-review"), one = page.getByTestId("prefs-save"), several = page.getByTestId("prefs-review-open");
  if (!(await review.count())) {
    await one.or(several).waitFor();
    if (await one.count()) await one.click();
    else { await several.click(); await review.waitFor(); }
  }
  if (await review.count()) { await page.getByTestId("prefs-review-apply").click(); await review.waitFor({ state: "detached" }); }
  await page.getByTestId("changes-bar").waitFor({ state: "detached" });
}
/** Out of the settings, from the page of a section or from their first page. */
async function leavePrefs(page) {
  if (await inside(page).count()) { await back(page).click(); await inside(page).waitFor({ state: "detached" }); }
  await back(page).click();
  await page.getByTestId("preferences-screen").waitFor({ state: "detached" });
}
/** The look a run of pictures asks for: colours, letters, size of the cards. */
async function dressPrefs(page, { theme, font, density } = {}) {
  if ((!theme || theme === "cedar") && !font && !density) return;
  await openPrefs(page, "look");
  if (theme && theme !== "cedar") await page.getByTestId("theme-" + theme).click();
  if (font) await page.getByRole("radio", { name: "حجم النص كبير", exact: true }).click();
  if (density) { await prefSection(page, "cards"); await page.getByRole("radio", { name: "حجم البطاقة " + density, exact: true }).click(); }
  await applyPrefs(page);
  await leavePrefs(page);
}
module.exports = { openPrefs, prefSection, applyPrefs, leavePrefs, dressPrefs };
