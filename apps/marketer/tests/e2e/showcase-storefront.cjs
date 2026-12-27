// REVIEW_SHOWCASE=1 SHOWCASE_WEB_DIR=<finished customer export> PRODUCTION_CSP=../../netlify.toml
// node tests/e2e/web-journey.cjs ../../dist/marketer /tmp/shops
// Both origins serve local exports. The existing sales fixture handles every RPC.
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");

exports.open = async (page, root, csp) => {
  assert.ok(csp);
  const shop = path.resolve(process.env.SHOWCASE_WEB_DIR);
  const policy = fs.readFileSync(path.join(shop, "_headers"), "utf8").match(/\/showcase\/\*\s+Content-Security-Policy: (.+)/)[1];
  await page.context().route("**/*", route => route.abort());
  await page.context().routeWebSocket("**/*", ws => ws.close());
  for (const [origin, dir, policyHeader] of [
    ["https://web.nature-care.net", root, csp],
    ["https://shop.nature-care.net", shop, policy],
  ]) {
    await page.route(origin + "/**", r => {
      const file = new URL(r.request().url()).pathname.replace(/^\/marketer\//, "/").replace(/\/$/, "/index.html");
      const headers = { "x-frame-options": "DENY", "content-security-policy": policyHeader };
      const target = path.join(dir, file);
      return fs.existsSync(target) ? r.fulfill({ path: target, headers }) : r.abort();
    });
  }
  await page.goto("https://web.nature-care.net/marketer/");
};

exports.check = async (page, fixture, shot) => {
  const tile = key => page.getByTestId(key);
  const shop = page.frameLocator('iframe[title="متجر الزبون"]');
  await shop.getByTestId("store-cover").waitFor();
  await shop.getByTestId("tab-flower").waitFor();
  assert.equal(page.context().pages().length, 1);
  assert.equal(await tile("showcase-cover").count(), 0);
  assert.equal(await tile("showcase-tool-offers").count(), 0);
  await shot("showcase-direct");
  const bar = await shop.getByTestId("bottom-bar").boundingBox();
  assert.ok(bar && bar.x >= 0 && bar.x + bar.width <= page.viewportSize().width, "all five storefront tabs fit");
  await shop.getByTestId("tab-sections").click();
  await shop.getByTestId("tab-home").click();
  await tile("showcase-mode-edit").click();
  assert.ok(await page.locator('[aria-label="أدوات التحرير"] button').evaluateAll(buttons =>
    buttons.length === 6 && buttons.every(b => b.scrollWidth <= b.clientWidth + 1)), "tool labels fit without overlapping");
  await tile("showcase-tool-identity").click();
  await tile("showcase-name").fill("معرض ليلى للعناية");
  await tile("showcase-identity-save").click();
  await shop.getByTestId("store-cover").getByText("معرض ليلى للعناية").waitFor();
  await shot("showcase-direct-edit");
  await tile("showcase-tool-offers").click();
  await page.getByRole("button", { name: "عرض جديد", exact: true }).click();
  await tile("showcase-offer-product").click();
  await tile("store-pick-p1").click();
  await tile("store-picker").waitFor({ state: "detached" });
  await tile("showcase-offer-amount").click();
  await tile("showcase-offer-value").fill("1000");
  await tile("showcase-offer-preview").waitFor();
  await tile("showcase-offer-save").click();
  await page.locator('[data-testid^="showcase-offer-open-"]').first().click();
  await tile("showcase-offer-value").fill("1500");
  await tile("showcase-offer-save").click();
  await tile("store-offers").waitFor();
  await tile("store-back").click();
  await tile("showcase-mode-customer").click();
  await shop.getByTestId("store-cover").waitFor();
  await tile("showcase-review").waitFor();
  assert.equal(fixture.state.draft.offers.length, 1);
  assert.equal(fixture.state.draft.offers[0].discount_value, 1500);
  assert.equal(fixture.state.publishes, 0);
  assert.equal(page.context().pages().length, 1);
  await shop.getByText(/خصم.*١[٬,]?٥٠٠/).first().waitFor();
  await shot("showcase-direct-offer");
  await tile("showcase-mode-edit").click();
  for (const [tool, screen] of [["collections", "store-collections"], ["routines", "store-routines"], ["arrange", "store-arrange"]]) {
    await tile("showcase-tool-" + tool).click();
    await tile(screen).waitFor();
    await tile("store-back").click();
    await tile("showcase-v3").waitFor();
  }
  await page.getByRole("button", { name: "المنتجات والإعدادات" }).click();
  await tile("store-edit").waitFor();
  await page.getByRole("button", { name: "العودة إلى المعرض" }).click();
  await shop.getByTestId("store-cover").waitFor();
  console.log("Storefront, identity and offer creation/editing in one page, with no publication");
};
