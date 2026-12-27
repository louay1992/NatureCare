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
  const control = a => page.locator('[data-a="' + a + '"]').first();
  const tap = a => control(a).click();
  await control("tab:offers").waitFor();
  assert.ok(await page.locator(".tabs button").evaluateAll(buttons =>
    buttons.length === 6 && buttons.every(b => b.scrollWidth <= b.clientWidth + 1)), "six editor tabs fit without overlapping");
  await tile("showcase-tool-identity").click();
  await tile("showcase-name").fill("معرض ليلى للعناية");
  await tile("showcase-identity-save").click();
  await page.getByText("معرض ليلى للعناية • مسوّدة").waitFor();
  await shot("showcase-direct-edit");
  await tap("tab:offers");
  await tap("new");
  await tap("choose:pid");
  assert.ok(await control("take:p1").isDisabled(), "the company's offer is read-only");
  await tap("take:p3");
  await tap("kind:amount");
  await page.locator("[data-number]").fill("1000");
  await page.locator("#calculate .figures").waitFor();
  await tap("save");
  await tap("change:0");
  await page.locator("[data-number]").fill("1500");
  await tap("save");
  await control("inspect:0").waitFor();
  await page.locator("#studio:not([aria-busy])").waitFor();
  await tile("showcase-mode-customer").click();
  await shop.getByTestId("store-cover").waitFor();
  await shop.getByTestId("store-cover").getByText("معرض ليلى للعناية").waitFor();
  await tile("showcase-review").waitFor();
  assert.equal(fixture.state.draft.offers.length, 1);
  assert.equal(fixture.state.draft.offers[0].discount_value, 1500);
  assert.equal(fixture.state.publishes, 0);
  assert.equal(page.context().pages().length, 1);
  await shop.getByText(/خصم.*١[٬,]?٥٠٠/).first().waitFor();
  await shot("showcase-direct-offer");
  await tile("showcase-mode-edit").click();
  for (const tool of ["collections","routines","ads","sections","cats"]) {
    await tap("tab:"+tool);
    assert.equal(await control("tab:"+tool).getAttribute("aria-pressed"),"true");
  }
  for(const tool of ["collections","routines"]){
    await tap("tab:"+tool);
    await tap("new");
    await page.locator("#f-title").fill("تجربة "+tool);
    await tap("choose:many");
    await tap("take:p1");
    await tap("take:p3");
    await tap("applyMany");
    if(tool==="collections")await tap("cover:p1");
    else await page.locator('[data-label="p1"]').fill("خطوتي الأولى");
    await tap("lower:0");
    await tap("save");
    await page.locator("#studio:not([aria-busy])").waitFor();
    await tap("inspect:0");
    await shop.getByTestId("studio-add-all").click();
    await shop.getByText("ملخّص الطلب").waitFor();
    assert.equal(fixture.state.publishes,0);
    await tile("showcase-mode-edit").click();
  }
  assert.equal(fixture.state.draft.collections[0].cover,"p1");
  assert.equal(fixture.state.draft.routines[0].steps[1].label,"خطوتي الأولى");
  await tap("tab:ads"); await tap("new");
  await page.locator("#f-title").fill("جديد المتجر");
  await tap("pick:p3"); await tap("save");
  await page.locator("#studio:not([aria-busy])").waitFor();
  assert.equal(fixture.state.draft.studio.ads[0].dest,"p3");
  await tap("tab:sections");await tap("down:0");
  await page.locator("#studio:not([aria-busy])").waitFor();
  assert.equal(fixture.state.draft.studio.sections[0].id,"cats");
  await page.getByRole("button", { name: "المنتجات والإعدادات" }).click();
  await tile("store-edit").waitFor();
  await page.getByRole("button", { name: "العودة إلى المعرض" }).click();
  await tile("showcase-mode-customer").click();
  await shop.getByTestId("tab-home").click();
  await shop.getByTestId("store-cover").waitFor();
  console.log("Storefront, identity and offer creation/editing in one page, with no publication");
};
