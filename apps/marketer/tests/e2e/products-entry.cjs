// «المنتجات» opens on its entry (review-products-home.cjs). Journeys that need the full list, with its search, filters and
// sort, reach it as a marketer does: «كل المنتجات» in the entry's options (no category and no collection, as the
// directory's «كل المنتجات» was; «عرض الكل» opens the section shown, which can be a collection). Already on the full
// list or the directory, the same step is a no-op or that button.
async function openAllProducts(page) {
  const options = page.getByRole("button", { name: "خيارات الكتالوج", exact: true }).filter({ visible: true });
  const all = page.getByRole("button", { name: "كل المنتجات", exact: true }).filter({ visible: true });
  const list = page.locator('input[aria-label="بحث"]').filter({ visible: true });
  await options.or(all).or(list).first().waitFor();
  if (await options.count()) {
    await options.first().click();
    await page.getByTestId("catalogue-option-all").click();
  } else if (await all.count()) await all.first().click();
  await list.first().waitFor();
}

/** The directory (its search and three layouts), from the entry's options. */
async function openDirectory(page) {
  const group = page.getByRole("radiogroup", { name: "طريقة عرض التصنيفات", exact: true });
  if (await group.isVisible()) return;
  await page.getByRole("button", { name: "خيارات الكتالوج", exact: true }).filter({ visible: true }).first().click();
  await page.getByTestId("catalogue-option-directory").click();
  await group.waitFor();
}

module.exports = { openAllProducts, openDirectory };
