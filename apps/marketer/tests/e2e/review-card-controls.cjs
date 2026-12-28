// REVIEW_PRODUCTS_HOME=1 PRODUCTS_HOME_STATE=cards IS_MOBILE=1 node tests/e2e/web-journey.cjs <web export> <shots>
// Only the connected application's local fixture is changed. Both modes use
// exactly the same server products, photo indexes, saved profits and cart.
const assert = require("node:assert/strict");

function install(catalog, profits) {
  const cream = catalog.products.find(p => p.id === "h4");
  const serum = catalog.products.find(p => p.id === "h3");
  const undecided = catalog.products.find(p => p.id === "h2");
  catalog.products = [
    { ...cream, name: "امبول السانتيلا و ملح الهيمالايا الوردي 100 مل من skin1004", price: 1200, max_profit: 700, max_order_qty: 2,
      media: [...cream.media, ...serum.media], popular_rank: 1 },
    { ...serum, name: "امبول السانتيلا ومستخلص أوراق الشاي 100 مل من skin1004", price: 1200, max_profit: 700, popular_rank: 2 },
    undecided,
  ];
  catalog.collections = [];
  profits.h4 = 216;
  profits.h3 = 0;
}

async function run(page, shot) {
  const visible = locator => locator.filter({ visible: true }).first();
  const id = name => visible(page.getByTestId(name));
  const activate = locator => process.env.IS_MOBILE === "1" ? locator.tap() : locator.click();
  const card = id("shop-card-h4");
  const dots = card.getByTestId("card-photos-h4");
  const controls = card.getByTestId("quick-actions-h4");
  const step = controls.getByTestId("quick-stepper-h4");
  const action = text => controls.getByRole("button", { name: new RegExp("^" + text) });
  const selected = async (mode) => {
    await id("sale-" + mode).waitFor();
    assert.equal(await id("sale-" + mode).getAttribute("aria-selected"), "true");
  };
  const quantity = async count => {
    await step.getByText(String(count), { exact: true }).waitFor();
    await id("cart-count").waitFor();
    assert.equal(await id("cart-count").textContent(), String(count));
  };
  await page.getByRole("textbox", { name: "رقم الموبايل", exact: true }).fill("0912345678");
  await page.getByRole("textbox", { name: "كلمة المرور", exact: true }).fill("good");
  await page.getByRole("button", { name: "تسجيل الدخول", exact: true }).click();
  await page.getByRole("heading", { name: "أهلاً ليلى", exact: true }).waitFor();
  await page.getByRole("tab", { name: "المنتجات", exact: true }).click();
  const intro = id("portal-intro");
  if (await intro.count()) {
    await intro.getByRole("button", { name: "لاحقاً", exact: true }).click();
    await intro.waitFor({ state: "hidden" });
  }
  await selected("gallery");
  await card.getByTestId("shop-add").waitFor();
  await card.getByText("أمبول الملح الوردي", { exact: true }).waitFor();
  await card.getByTestId("personal-price").filter({hasText: "1,416"}).waitFor({ timeout: 8000 });
  assert.match(await dots.getAttribute("aria-label"), /1 من 2/);
  await activate(dots);
  await card.getByRole("button", { name: /الصورة التالية، 2 من 2/ }).waitFor();
  await card.locator('img[src*="/serum.svg"]').first().waitFor({ state: "attached" });
  await shot("cards-gallery");
  await activate(id("sale-fast"));
  await controls.waitFor();
  await selected("fast");
  assert.match(await dots.getAttribute("aria-label"), /2 من 2/);
  await id("shop-card-h3").getByTestId("quick-actions-h3").waitFor(); // zero is a valid profit
  await id("shop-card-h2").getByTestId("shop-add").waitFor(); // no profit → editor
  assert.equal(await id("shop-card-h2").getByTestId("quick-actions-h2").count(), 0);
  await activate(action("إضافة قطعة واحدة"));
  await quantity(1);
  await shot("cards-quick-sale");
  // The repeated-tap guard suppresses duplicate events for 210 ms.
  await page.waitForTimeout(230);
  await activate(action("زيادة"));
  await quantity(2);
  assert.equal(await action("زيادة").isDisabled(), true);
  await activate(action("إنقاص"));
  await quantity(1);
  await activate(id("sale-gallery"));
  await card.getByRole("button", { name: /^تعديل في السلة/ }).waitFor();
  await selected("gallery");
  assert.match(await dots.getAttribute("aria-label"), /2 من 2/);
  await activate(dots);
  await card.getByRole("button", { name: /الصورة التالية، 1 من 2/ }).waitFor();
  await activate(id("sale-fast"));
  await quantity(1);
  await page.waitForTimeout(230);
  await activate(action("إزالة"));
  await action("إضافة قطعة واحدة").waitFor();
  await id("cart-count").waitFor({ state: "hidden" });
  assert.match(await dots.getAttribute("aria-label"), /1 من 2/);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  console.log("cards: gallery default, picture cycle, modes, explicit zero, missing price, quantity cap, decrement and removal passed");
}

module.exports = { install, run };
