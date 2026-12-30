// Same local fixtures as the confirmation journey, no dialler or external messages: what he counts beside the customer, the screen he
// turns to them, and the way back from a call. None of it records a result by itself.
const assert = require("node:assert/strict");
const path = require("node:path");

module.exports = async ({ page, id, calls, base, out, fixture }) => {
  const ui = (key) => page.getByTestId(key), order = ui("order-page");
  const writes = () => calls.filter((c) => /\/(captain_deliver_order|set_order_status|captain_update_order_status|captain_set_plan|captain_postpone_order|captain_confirm_payment|captain_set_call_reminder)$/.test(c.path));
  const before = writes().length;
  const shot = async (label) => {
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(out, "field-" + label + ".png"), animations: "disabled" });
  };
  await page.setViewportSize({ width: 390, height: 844 });
  fixture.order({ status: "in_delivery" });
  await page.reload();
  await ui("tab-orders").click();
  await ui("all-statuses").click();
  await ui("state-in_delivery").click();
  await ui("filter-list").waitFor({ state: "detached" });

  // From the touch to the order's page.
  const card = ui("orders-list").getByTestId("order-" + id);
  await card.scrollIntoViewIfNeeded();
  await card.evaluate((n) => n.addEventListener("click", () => performance.mark("nc-tap"), { once: true, capture: true }));
  await card.click();
  await order.waitFor();
  const ms = await page.evaluate(() => performance.measure("nc-order", "nc-tap").duration);
  console.log("Web fixture order page visible, ms", Math.round(ms), "target <250, not device latency");
  await shot("order");

  // What he gave: typed on the page's own keys, and what goes back is said before and after it is kept.
  await ui("face-customer").click();
  await ui("customer-cash").waitFor();
  await ui("cash-other").click();
  const pad = ui("cash-window");
  for (const key of ["1", "0", "0", "ثلاثة أصفار"]) await pad.getByRole("button", { name: key, exact: true }).click();
  await pad.getByTestId("cash-typed").getByText("100,000", { exact: true }).waitFor();
  await pad.getByTestId("cash-says").getByText(/أعد للزبون.*35,000/).waitFor();
  await shot("cash");
  await pad.getByTestId("cash-save").click();
  await pad.waitFor({ state: "detached" });
  await ui("cash-answer").getByText(/35,000/).waitFor();

  // The screen he turns to the customer: the products and what is due, and nothing that is not theirs to read.
  await ui("customer-open").click();
  const display = ui("customer-display");
  await display.waitFor();
  const visible = await display.innerText();
  for (const secret of [base.customer_name, base.customer_phone, base.customer_address, base.note, "الربح", "العهدة"].filter(Boolean))
    assert.ok(!visible.includes(secret), "the customer's screen leaked private order data");
  assert.ok(visible.includes(base.order_items[0].products.name) && visible.includes("65,000"));
  await shot("customer");
  await display.getByTestId("customer-close").click();
  await display.waitFor({ state: "detached" });

  // Back from a call: he says what came of it, and only then something can be recorded.
  await ui("face-order").click();
  await page.evaluate(() => { window.open = () => null; });
  await ui("order-call").click();
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.waitForTimeout(200);
  await page.evaluate(() => {
    delete document.visibilityState;
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await ui("call-review").waitFor();
  await shot("call");
  await ui("call-no-answer").click();
  await ui("status-chosen").getByText("لم يرد على الاتصال", { exact: true }).waitFor();
  const save = ui("status-only");
  await save.waitFor();
  assert.ok(await save.isEnabled());
  await shot("review");
  await page.getByRole("button", { name: "إغلاق", exact: true }).last().click();
  await save.waitFor({ state: "detached" });
  assert.equal(writes().length, before, "counting, showing the customer and coming back from a call cannot record a result");
  fixture.order({ status: "assigned" });
};
