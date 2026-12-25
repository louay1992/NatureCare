// What several journeys do in the same way.
/** Adds the product on this page. One with options asks which first (the store never picks a shade for her): the first. */
exports.add = async (page) => {
  const more = page.getByTestId("product-view-cart");
  await page.getByTestId("product-add").or(more).waitFor();
  // Already in her cart: its page counts it there, one more is the counter's «+».
  if (await more.count()) return page.getByTestId("product-qty-plus").click();
  const option = page.locator('[role="radio"][data-testid^="option-"]').first();
  if (await option.count()) await option.click();
  await page.getByTestId("product-add").click();
};
/** The whole store is read light where the server has it (20261225202000), else whole. */
exports.STORE_READ = "**/rest/v1/rpc/customer_store_{light,sync}";
