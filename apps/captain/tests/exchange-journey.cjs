// Local RPC fixture. Purposefully lose the reply after the signed refund
// so the captain must recover the receipt without entering a second payment.
const assert = require("node:assert/strict");
const path = require("node:path");

module.exports = function exchangeJourney() {
  const base = {
    revision: 4, order_no: 590, customer_name: "ليلى حسن", customer_address: "المزة، شارع الجلاء",
    customer_phone: "0933123456", product_name: "شامبو", actual_name: "بلسم", replacement_name: "كريم العناية",
    qty: 1, status: "assigned", shipping: false, solution: "other", leg: "exchange", picked: false,
    customer_delta: -20000, fee: 7000, updated_at: new Date().toISOString(),
  };
  const list = [{}, { leg: "inspection", customer_delta: 0 }, { leg: "giveback", picked: true, customer_delta: 0 },
    { picked: true, customer_delta: 5000 }].map((row, i) => ({ ...base, ...row, id: "task-" + i, request_no: 71 + i }));
  const writes = new Map();
  const rpc = async (route, { p_action: action, p_data: data }) => {
    assert.equal(data.role, "captain");
    const reply = (value) => route.fulfill({ status: 200, contentType: "application/json", headers: {
      "access-control-allow-origin": "*", "access-control-allow-headers": "*" }, body: JSON.stringify(value) });
    if (action === "list") return reply(list);
    if (action === "count") return reply(list.filter((r) => r.status === "assigned").length);
    const row = list.find((r) => r.id === data.id);
    assert.ok(data.request_id);
    if (writes.has(data.request_id)) {
      assert.deepEqual(writes.get(data.request_id), data);
      return reply(row);
    }
    assert.equal(data.revision, row.revision);
    assert.equal(row.status, "assigned");
    writes.set(data.request_id, data);
    row.revision++;
    if (action === "pickup") {
      assert.equal(data.amount, undefined);
      assert.equal(row.picked, false);
      row.picked = true;
      if (row.leg === "inspection") row.status = "review";
    } else if (action === "complete") {
      assert.equal(data.delivered, true);
      assert.equal(data.amount, row.customer_delta);
      assert.equal(row.picked, true);
      row.status = row.leg === "giveback" ? "rejected" : "completed";
      if (row.request_no === 71) return route.abort("failed");
    } else {
      assert.equal(action, "fail");
      assert.equal(data.note, "تعذّر اللقاء");
      assert.equal(data.amount, undefined);
      row.status = "failed";
    }
    return reply(row);
  };
  async function run(page, out) {
    page.setDefaultTimeout(10000);
    const by = (id) => page.getByTestId("exchange-" + id);
    const open = (n) => by("open-" + n).click();
    const hold = () => by("confirm").click({ delay: 3250 });
    const done = async () => {
      await by("done").click();
      await by("sheet").waitFor({ state: "detached" });
    };
    await page.getByTestId("home-exchanges").click();
    await open(71);
    await by("cash").getByText(/أعطِ الزبون.*20,000/).waitFor();
    await page.screenshot({ path: path.join(out, "captain-exchange.png") });
    assert.equal(await by("confirm").isDisabled(), true);
    await by("check").click();
    await hold();
    await by("receipt").getByText("تم استلام القطعة").first().waitFor();
    await by("check").click();
    await hold();
    await by("retry").click();
    await by("receipt").getByText("تم التبديل").waitFor();
    await done();
    await page.setViewportSize({ width: 320, height: 640 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await open(72);
    await by("cash").getByText("دون تحصيل أو دفع").waitFor();
    await by("check").click();
    await hold();
    await done();
    await open(73);
    await by("check").click();
    await hold();
    await done();
    await open(74);
    await by("fail").click();
    assert.equal(await by("confirm").isDisabled(), true);
    await by("failure-reason").fill("تعذّر اللقاء");
    await hold();
    await done();
    assert.deepEqual(list.map((t) => t.status), ["completed", "review", "rejected", "failed"]);
    assert.equal(writes.size, 5);
    await page.getByText("السجل", { exact: true }).click();
    await by("open-74").waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.screenshot({ path: path.join(out, "captain-exchange-history.png") });
  }
  return { rpc, run };
};
