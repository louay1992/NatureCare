// Run with CAPTAIN_CONFIRMATION_ONLY=1 npm run test:browser after export:web.
// All server requests and window.open are intercepted. No external message is sent.
const assert = require("node:assert/strict");
module.exports = async ({ page, id, calls, base }) => {
  const ui = (key) => page.getByTestId(key);
  const tool = (k) => ui("reply-" + k + "-" + id);
  const dialog = (k) => ui("reply-dialog-" + k);
  const close = async (k) => {
    await dialog(k).getByRole("button", { name: "إغلاق", exact: true }).click();
    await dialog(k).waitFor({ state: "detached" });
  };
  const links = () => calls.filter((c) => c.path.endsWith("/express_order_link"));
  await ui("dashboard-screen").waitFor();
  await page.evaluate(() => {
    window.mockUrls = [];
    window.open = () => ({ location: { replace: (url) => window.mockUrls.push(url) }, close() {} });
  });
  await ui("tab-orders").click();
  const card = ui("order-" + id);
  const follow=ui("reply-toggle-"+id);
  await follow.waitFor();
  assert.equal(await tool("log").count(),0,"optional actions are tucked under customer follow-up");
  await follow.click();
  await tool("log").waitFor({ timeout: 8000 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 844 });
  await tool("log").scrollIntoViewIfNeeded();
  await page.waitForTimeout(500);
  assert.equal(await card.getByTestId("customer-reply-" + id).count(), 1);
  const before = await card.boundingBox();
  for (const name of ["log", "whats", "page"]) {
    const bounds = await tool(name).boundingBox();
    assert.ok(bounds.height >= 48 && bounds.width >= 44);
    const x = bounds.x + bounds.width / 2,
      y = bounds.y + bounds.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 135, y, { steps: 10 });
    assert.ok(
      Math.abs((await card.boundingBox()).x - before.x) < 2,
      "a gesture on " + name + " must not drag the card",
    );
    await page.mouse.up();
    await page.waitForTimeout(100);
    assert.equal(await page.locator('[data-testid^="reply-dialog-"]').count(), 0);
  }
  // Positive control: the same drag on the identity line must still move the card.
  await page.mouse.move(before.x + 110, before.y + 29);
  await page.mouse.down();
  await page.mouse.move(before.x + 163, before.y + 29, { steps: 8 });
  await page.waitForTimeout(80);
  assert.ok((await card.boundingBox()).x - before.x > 8, "swipe remains active off the shortcuts");
  await page.mouse.move(before.x + 110, before.y + 29, { steps: 8 });
  await page.waitForTimeout(100);
  await page.mouse.up();
  await tool("log").click();
  await dialog("log").getByText("تسجيل الطلب").waitFor();
  await ui("reply-go-whats").click();
  const send = ui("customer-wa-" + id);
  assert.ok(await send.isDisabled());
  await ui("customer-consent-" + id).click();
  assert.ok(await send.isEnabled());
  await close("whats");
  assert.equal(links().length, 0, "preview and consent never issue links");
  await tool("whats").click();
  assert.ok(await send.isDisabled(), "local consent cannot survive closing the sheet");
  await ui("customer-consent-" + id).click();
  await send.click();
  await page.waitForFunction(() => window.mockUrls.length === 1, null, { timeout: 3500 });
  assert.match(await page.evaluate(() => window.mockUrls[0]), /^https:\/\/wa\.me\//);
  await close("whats");
  await tool("page").click();
  await dialog("page").getByText(base.order_items[0].products.name).waitFor();
  assert.ok(await dialog("page").getByText("قراءة فقط", { exact: true }).isVisible());
  assert.equal(links().length, 2);
  assert.equal(calls.filter((c) => c.path.endsWith("/express_watch")).length, 1);
  assert.equal(await page.evaluate(() => window.mockUrls.length), 1);
  await close("page");
  const after = await card.boundingBox();
  assert.equal(before.height, after.height);
  assert.ok(Math.abs(before.y - after.y) < 2);
  for (const width of [320, 360, 390, 412, 480, 720]) {
    await page.setViewportSize({ width, height: 844 });
    await page.waitForTimeout(180);
    const boxes = await Promise.all(["log", "whats", "page"].map((k) => tool(k).boundingBox()));
    for (const [i, b] of boxes.entries()) {
      assert.ok(b.x >= 0 && b.x + b.width <= width && b.height >= 48);
      if (i) assert.ok(b.x + b.width <= boxes[i - 1].x + 1);
    }
  }
  await ui("orders-view").click();
  await ui("density-dense").click();
  await page.setViewportSize({ width: 320, height: 780 });
  await ui("orders-view-sheet").waitFor({ state: "detached" });
  await tool("log").click();
  await close("log");
  for (const mode of ["single", "joined", "area"]) {
    await ui("orders-view").click();
    await ui("layout-" + mode).click();
    await ui("orders-view-sheet").waitFor({ state: "detached" });
    await card.waitFor();
    await ui("orders-view").click();
    assert.equal(await ui("layout-" + mode).getAttribute("aria-checked"), "true");
    assert.equal(await ui("density-dense").getAttribute("aria-checked"), "true");
    await ui("orders-view-sheet").getByRole("button", { name: "رجوع إلى الطلبات" }).click();
    await ui("orders-view-sheet").waitFor({ state: "detached" });
  }
};
