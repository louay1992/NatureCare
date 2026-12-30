// Run with CAPTAIN_CONFIRMATION_ONLY=1 npm run test:browser after export:web.
// All server requests and window.open are intercepted. No external message is sent.
// The customer's answer is a line of the order's page. It opens a page that is read only, and over it the link that is sent to him.
const assert = require("node:assert/strict");
module.exports = async ({ page, id, calls, base }) => {
  const ui = (key) => page.getByTestId(key);
  const sent = (name) => calls.filter((c) => c.path.endsWith("/" + name));
  const links = (mode) => sent("express_order_link").filter((c) => c.body.p_mode === mode).length;
  const shut = async (key, name) => {
    await ui(key).getByRole("button", { name, exact: true }).first().click();
    await ui(key).waitFor({ state: "detached" });
  };
  await ui("dashboard-screen").waitFor();
  await page.evaluate(() => {
    window.mockUrls = [];
    window.open = () => ({ location: { replace: (url) => window.mockUrls.push(url) }, close() {} });
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 844 });
  await ui("tab-orders").click();
  const card = ui("order-" + id);
  await card.waitFor();
  await page.waitForTimeout(500);
  const before = await card.boundingBox();
  await card.click({ position: { x: before.width / 2, y: 24 } });
  await ui("order-page").waitFor();
  assert.deepEqual([links("captain"), sent("express_watch").length], [0, 0], "his page is not read before it is opened");

  // One reading for what he sees and for what happened, and nothing to change in either.
  await ui("order-reply").click();
  const reply = ui("reply-page");
  await reply.getByText(base.order_items[0].products.name).waitFor({ timeout: 8000 });
  await reply.getByText("للقراءة فقط", { exact: true }).waitFor();
  await ui("reply-log").getByText("تسجيل الطلب").waitFor();
  assert.deepEqual([links("captain"), sent("express_watch").length], [1, 1], "one reading serves the page and its log");

  // The link: one press without his consent says what is missing and sends nothing.
  const send = ui("customer-wa-" + id), agree = ui("customer-consent-" + id);
  await ui("reply-go-whats").click();
  await send.click();
  await ui("reply-whats").getByText("اسأله أولاً، ثم علّم موافقته.").waitFor();
  await agree.click();
  assert.equal(await agree.getAttribute("aria-checked"), "true");
  await shut("reply-whats", "إغلاق");
  assert.equal(links("whatsapp"), 0, "opening it, a press without consent and the consent alone never issue a link");
  await ui("reply-go-whats").click();
  assert.equal(await agree.getAttribute("aria-checked"), "false", "local consent cannot survive closing the window");
  await send.click();
  await page.waitForTimeout(300);
  assert.equal(links("whatsapp"), 0);
  await agree.click();
  await send.click();
  await page.waitForFunction(() => window.mockUrls.length === 1, null, { timeout: 3500 });
  assert.match(await page.evaluate(() => window.mockUrls[0]), /^https:\/\/wa\.me\//);
  await ui("reply-ready").waitFor();
  assert.equal(links("whatsapp"), 1);
  await shut("reply-whats", "إغلاق");

  // Every control stays on the screen and large enough for a finger, from the narrowest phone to a tablet.
  for (const width of [320, 360, 390, 412, 480, 720]) {
    await page.setViewportSize({ width, height: 844 });
    await page.waitForTimeout(180);
    for (const key of ["reply-go-whats", "customer-watch-" + id]) {
      await ui(key).scrollIntoViewIfNeeded();
      const b = await ui(key).boundingBox();
      assert.ok(b.x >= 0 && b.x + b.width <= width + 0.5 && b.height >= 48, key + " at " + width);
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });

  // Back leads to the order's page, and from there to the same place in the list.
  await shut("reply-page", "رجوع");
  await ui("order-page").waitFor();
  await shut("order-page", "رجوع إلى القائمة");
  await card.waitFor();
  await page.waitForTimeout(500);
  const after = await card.boundingBox();
  assert.equal(before.height, after.height);
  assert.ok(Math.abs(before.y - after.y) < 2);
  assert.deepEqual([links("captain"), sent("express_watch").length, links("whatsapp")], [1, 1, 1], "nothing was read or sent again");
  assert.equal(await page.evaluate(() => window.mockUrls.length), 1);
};
