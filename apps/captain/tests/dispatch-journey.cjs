// Runs in the confirmation job against the local, intercepted fixtures of browser.cjs.
const assert = require("node:assert/strict");
const path = require("node:path");

module.exports = async ({ page, id, calls, out, base, fixture }) => {
  const ui = key => page.getByTestId(key);
  const close = async key => {
    await ui(key).getByRole("button", { name: "إغلاق", exact: true }).click();
    await ui(key).waitFor({ state: "detached" });
  };
  await ui("dashboard-screen").waitFor();
  await ui("tab-orders").click();
  await ui("all-statuses").click();
  await ui("filter-assigned").waitFor();
  assert.equal(await ui("filter-all").count(), 0);
  await ui("filter-assigned").click();
  const card = ui("order-" + id);
  assert.match(await card.getByTestId("card-number-" + id).innerText(), /#1234/);
  await card.getByTestId("card-express-" + id).waitFor();
  assert.equal(await ui("card-express-" + id).count(), 1);
  await ui("express-settings").click();
  await ui("shift-save").waitFor();
  assert.ok(await ui("shift-save").isDisabled());
  await ui("shift-area-a1").click();
  await ui("shift-save").click();
  await ui("shift-edit").click();
  await ui("shift-area-a2").click();
  await ui("shift-save").click();
  await ui("rapid-settings").getByText("المزّة، كفرسوسة", { exact: true }).waitFor();
  await ui("shift-stop").click();
  await ui("shift-save").waitFor();
  await close("rapid-settings");
  assert.deepEqual(calls.filter(c => c.path.endsWith("/express_captain") && c.body.p_action === "shift")
    .map(c => c.body.p_data.areas), [["a1"], ["a1", "a2"], []]);
  await card.getByTestId("card-express-" + id).waitFor();
  await ui("customer-followup").click();
  await ui("rapid-responses").waitFor();
  assert.equal(await ui("shift-save").count(), 0);
  await close("rapid-responses");
  await ui("orders-search").fill("١٢٣٥");
  await ui("card-number-00000000-0000-0000-0000-000000000002").waitFor();
  await card.waitFor({ state: "detached" });
  await ui("orders-search").fill("");
  await card.waitFor();
  console.log("PASS Captain Express reception, follow-up, order badges and cross-state Arabic search");

  // A real press lasting beyond the long-press threshold can still become a pan.
  // Mouse drag alone misses Chrome's native scrolling and touch cancellation.
  const touch = await page.context().newCDPSession(page);
  const phoneTargets = [];
  touch.on("Page.frameRequestedNavigation", event => {
    if (event.url.startsWith("tel:")) phoneTargets.push(event.url);
  });
  const point = (type, x, y) => touch.send("Input.dispatchTouchEvent", {
    type, touchPoints: x == null ? [] : [{ x: Math.round(x), y: Math.round(y), id: 1, radiusX: 2, radiusY: 2, force: 1 }],
  });
  const detail = card.getByRole("button", { name: /^تفاصيل الطلب/ }).first();
  const menu = page.getByLabel("إغلاق القائمة", { exact: true });
  const drag = async (dx, dy, end = "touchEnd", reverse = false) => {
    await detail.scrollIntoViewIfNeeded();
    const box = await detail.boundingBox();
    const x = Math.min(dx > 0 ? 190 : 250, box.x + box.width * 0.53);
    const y = box.y + box.height * 0.5;
    await point("touchStart", x, y);
    await page.waitForTimeout(660);
    assert.ok(!await menu.isVisible(), "waiting with a finger down must not open the menu");
    for (let step = 1; step <= 10; step++) {
      const t = reverse ? 1 - Math.abs(2 * step / 10 - 1) : step / 10;
      await page.waitForTimeout(40);
      await point("touchMove", x + dx * t, y + dy * t);
    }
    await point(end);
    await page.waitForTimeout(550);
    assert.ok(!await menu.isVisible());
    assert.ok(!await ui("details-door").isVisible());
    assert.ok(!await page.getByText("تفاصيل الطلب", { exact: true }).first().isVisible());
    return (await detail.boundingBox()).y - box.y;
  };
  try {
    await touch.send("Page.enable");
    await touch.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 3 });
    await page.setViewportSize({ width: 390, height: 490 });
    await detail.scrollIntoViewIfNeeded();
    await page.waitForTimeout(450);
    const direction = await detail.evaluate(node => {
      for (let el = node; el; el = el.parentElement) {
        const extent = el.scrollHeight - el.clientHeight;
        if (extent > 30 && ["auto", "scroll"].includes(getComputedStyle(el).overflowY)) return el.scrollTop > extent / 2 ? 1 : -1;
      }
      return 0;
    });
    assert.ok(direction, "the vertical touch exercise needs a scrollable list");
    for (const sign of [direction, -direction]) {
      assert.ok(sign * await drag(0, 100 * sign) > 10, "a held vertical drag must scroll orders");
      assert.ok(!await ui("status-submit").isVisible());
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(450);
    await drag(-145, 0, "touchCancel");
    assert.ok(!await ui("status-submit").isVisible());
    await drag(-145, 0, "touchEnd", true);
    assert.ok(!await ui("status-submit").isVisible());
    await drag(-150, 0);
    await ui("status-submit").waitFor();
    assert.deepEqual(phoneTargets, []);
    await close("sheet-panel");
    await drag(155, 0);
    assert.ok(!await ui("status-submit").isVisible());
    assert.equal(phoneTargets.length, 1, "a physical right swipe requests a single call");
    assert.ok(phoneTargets[0].endsWith(base.customer_phone.slice(-9)));
    const box = await detail.boundingBox();
    await point("touchStart", box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForTimeout(680);
    assert.ok(!await menu.isVisible());
    await point("touchEnd");
    await menu.waitFor();
    await page.getByRole("button", { name: "إلغاء", exact: true }).click();
    await menu.waitFor({ state: "detached" });
    await detail.click();
    await ui("details-door").waitFor();
    await close("sheet-panel");
  } finally {
    await touch.send("Emulation.setTouchEmulationEnabled", { enabled: false });
    await touch.detach();
  }
  console.log("PASS Captain long-touch scroll, swipe, cancellation, hold and deliberate tap");

  await ui("tab-stock").click();
  await ui("stock-audit").click();
  await ui("audit-start").click();
  const quantity = ui("audit-qty");
  await quantity.fill("٧٧");
  await ui("audit-plus").click();
  assert.equal(await quantity.inputValue(), "78");
  await ui("audit-minus").click();
  assert.equal(await quantity.inputValue(), "77");
  await ui("audit-next").click();
  await page.waitForFunction(() => document.querySelector('[data-testid="audit-qty"]')?.value === "");
  await ui("audit-zero").click();
  assert.equal(await quantity.inputValue(), "0");
  await ui("audit-next").click();
  await page.waitForFunction(() => document.querySelector('[data-testid="audit-qty"]')?.value === "");
  await ui("audit-results").click();
  await ui("audit-filter-gap").click();
  assert.match(await ui("audit-edit-0").innerText(), /المعدود 77/);
  await ui("audit-edit-0").click();
  await quantity.fill("23");
  await ui("audit-next").click();
  await ui("audit-edit-0").getByText(/المعدود 23/).waitFor();
  await page.screenshot({path: path.join(out, "stock-audit-review.png")});
  await close("sheet-panel");
  await ui("stock-audit").click();
  await ui("audit-resume").click();
  await ui("audit-edit-0").getByText(/المعدود 23/).waitFor();
  await ui("audit-edit-0").click();
  await quantity.fill("34");
  fixture.quickCount(false);
  await ui("audit-next").click();
  await quantity.waitFor({ state: "detached" });
  await ui("stock-audit").waitFor({ state: "detached" });
  assert.ok(calls.filter(c => c.path.endsWith("/captain_quick_count_enabled")).length >= 6);
  fixture.quickCount(true);
  console.log("PASS Captain stock count, zero, adjustment, resume and server revocation");

  await ui("peer-new-stock").click();
  await ui("peer-transfers-screen").waitFor();
  await ui("peer-new-stock").click();
  await ui("peer-recipient-c2").click();
  await ui("peer-review").click();
  await ui("peer-plus-p1").click();
  await ui("peer-plus-p1").click();
  await ui("peer-review").click();
  await ui("peer-send").click();
  const receipt = ui("peer-receipt");
  await receipt.getByText("TR-61", { exact: true }).waitFor();
  await receipt.getByText("2 قطعة", { exact: true }).first().waitFor();
  assert.equal(calls.filter(c => c.path.endsWith("/peer_transfer_action")).length, 1);
  console.log("PASS Captain stock transfer entry, recipient, quantities, review and reservation receipt");
};
