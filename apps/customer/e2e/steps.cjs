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
/** The whole store is read light where the server has it (20261227102000), else whole. */
exports.STORE_READ = "**/rest/v1/rpc/customer_store_{light,sync}";

/** A signed-in buyer reviews an address and a live fee before the separate order confirmation. */
exports.firstAddress = async (page, checkClosed = false) => {
  const assert = require("node:assert/strict");
  const id = name => page.getByTestId(name);
  await id("newAddress").waitFor();
  const where = await id("newAddress").innerText();
  assert.match(where, /المحافظة/);
  assert.doesNotMatch(where, /اختاري|ابحثي/);
  if (!await id("address-province").inputValue()) assert.equal(await id("address-area").isDisabled(), true);
  await id("address-province").selectOption({ label: "Damascus" });
  if (checkClosed) {
    const unavailable = id("address-area").locator("option").filter({hasText: "Kafarsouseh"});
    assert.match(await unavailable.textContent(), /غير مخدّمة/);
    assert.ok(await unavailable.isDisabled());
  }
  await id("address-area").selectOption({ label: "Mazza" });
  const detail = "المزة، شارع الجلاء، بناء 4";
  await id("address-detail").fill(detail);
  await id("address-save").click();
  await id("checkout-address-detail").waitFor();
  assert.match(await id("checkout-address-detail").innerText(), new RegExp(detail));
};
