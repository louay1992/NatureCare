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
  list[0].id = "00000000-0000-4000-8000-000000000071";
  // A localised title cannot be used to identify the transaction.
  const notice = { id: "00000000-0000-4000-8000-000000000081", kind: "order", title: "استلام قطعة",
    body: "مهمة جديدة", exchange_id: list[0].id, created_at: new Date().toISOString(), read_by: [] };
  // The answer to a read mark can be held until the journey lets it go. That mark is then kept, as the server keeps it.
  let held = null;
  const read = async (reader) => { if (held) { notice.read_by = [reader]; await held; } };
  let reads = 0;
  const details = (body) => {
    assert.deepEqual(body, { p_notice: notice.id, p_exchange: notice.exchange_id });
    reads++;
    if (reads === 1) return undefined; // connection lost on tap
    return list[0].status === "assigned" ? list[0] : null;
  };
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
    for (const width of [320, 360, 390]) {
      await page.setViewportSize({ width, height: 900 });
      const amount = page.getByTestId("today-fees");
      await amount.waitFor();
      await page.waitForTimeout(450);
      const measured = await amount.evaluate((el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        const lines = [...range.getClientRects()];
        const card = el.closest('[data-testid="today-pulse"]').getBoundingClientRect();
        return { value: el.textContent, oneLine: new Set(lines.map((r) => Math.round(r.top))).size === 1,
          fits: lines.every((r) => r.left >= card.left && r.right <= card.right) };
      });
      assert.match(measured.value, /1,250,000\.5\sل\.س/);
      assert.ok(measured.oneLine && measured.fits, JSON.stringify({ width, measured }));
      await page.getByTestId("today-pulse").screenshot({ path: path.join(out, "today-fees-" + width + ".png") });
    }
    await page.getByTestId("notifications-button").click();
    await page.getByText(notice.title, { exact: true }).click();
    await page.getByText("تفاصيل مهمة التبديل", { exact: true }).click();
    await page.getByTestId("exchange-notice").getByText("إعادة المحاولة", { exact: true }).waitFor();
    assert.equal(await by("sheet").count(), 0);
    assert.equal(writes.size, 0);
    await page.getByTestId("exchange-notice").getByText("إعادة المحاولة", { exact: true }).click();
    await by("sheet").waitFor();
    assert.equal(reads, 2);
    assert.equal(writes.size, 0);
    assert.equal(await by("sheet").count(), 1);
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
    // The same old notification may still be in the bell after completion.
    await page.getByTestId("notifications-button").click();
    // His finger is already on the button when the read mark arrives: nothing may move, or the release falls beside the
    // button and the press is lost.
    let arrive;
    held = new Promise((resolve) => { arrive = resolve; });
    await page.getByText(notice.title, { exact: true }).click();
    const places = () => Promise.all([notice.title, "تفاصيل مهمة التبديل"].map((text) => page.getByText(text, { exact: true }).boundingBox()));
    const before = await places(), button = before[1];
    await page.mouse.move(button.x + button.width / 2, button.y + button.height / 2);
    await page.mouse.down();
    arrive();
    await page.getByText("كل الإشعارات مقروءة", { exact: true }).waitFor();
    assert.deepEqual(await places(), before, "the opened notice stays in its place when its read mark arrives");
    await page.mouse.up();
    await page.getByText("لم تعد هذه المهمة متاحة لحسابك.", { exact: true }).waitFor();
    assert.equal(await by("sheet").count(), 0);
    assert.equal(writes.size, 5);
  }
  return { rpc, run, notice, details, read };
};
