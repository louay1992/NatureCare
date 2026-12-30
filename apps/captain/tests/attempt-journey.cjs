// «العنوان مغلق», the note the customer reads, and her «أنا متاح الآن» in the captain app (phase 4.2b), on the local
// fixtures of browser.cjs (no real account). An order from the customer's own app: the captain records that nobody was
// at the address, beside «الهاتف مغلق», with a note she will read; it is saved through captain_record_attempt with its
// own result and captain_set_public_note, and the list says «العنوان مغلق». The note can be changed from the order's page.
// Then she asks to be called: the order says so in the list, with the time that suits her. The order is put back as it was at the end.
const assert = require("node:assert/strict");
const path = require("node:path");
module.exports = async ({ page, id, calls, out, fixture }) => {
  const ui = (k) => page.getByTestId(k);
  const panel = () => ui("sheet-panel").last();
  const shot = async (label) => {
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(out, "attempt-" + label + ".png"), animations: "disabled" });
  };
  const last = (name) => calls.filter((c) => c.path.endsWith("/" + name)).at(-1)?.body;
  await page.setViewportSize({ width: 390, height: 844 });
  fixture.order({ status: "in_delivery", entry_channel: "customer", public_note: null, attempt_result: null });
  async function showStatus(status) {
    await ui("tab-orders").click();
    await ui("all-statuses").click();
    await ui("state-" + status).click();
    await ui("filter-list").waitFor({ state: "detached" });
  }
  await page.reload();
  await showStatus("in_delivery");
  const card = ui("order-" + id);
  await card.waitFor();
  /** A tap on the order opens its page; «سجّل نتيجة» there opens the window of results. */
  const open = async () => {
    await card.scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    await card.click({ position: { x: 190, y: 24 } });
    await ui("order-page").waitFor();
  };
  const results = async () => { await ui("order-result").click(); await ui("status-choice-address_closed").waitFor(); };

  // «العنوان مغلق» beside «الهاتف مغلق», with the note she reads.
  await open();
  const note = ui("order-face").getByTestId("public-note");
  assert.match(await note.innerText(), /لم تكتب له شيئاً/);
  await results();
  assert.equal(await ui("status-submit").count(), 0, "nothing can be recorded before a choice");
  await ui("status-choice-closed").waitFor();
  assert.match(await ui("status-choice-closed").getAttribute("aria-label"), /^هاتفه مغلق/);
  await ui("status-choice-address_closed").click();
  // The same status as «لم يتم الرد», but not the same choice: the action names what is recorded.
  assert.match(await ui("status-chosen").innerText(), /^العنوان مغلق/);
  assert.equal((await ui("status-submit").innerText()).trim(), "سجّل الحالة");
  await ui("status-change").click();
  await ui("status-choice-no_answer").click();
  assert.match(await ui("status-chosen").innerText(), /^لم يرد على الاتصال/);
  assert.equal((await ui("status-submit").innerText()).trim(), "سجّل وافتح واتساب");
  await ui("status-change").click();
  await ui("status-choice-address_closed").click();
  await panel().getByTestId("public-note").fill("وصلت ولم أجد أحداً، أعود بعد العصر");
  await shot("address-closed");
  await ui("status-submit").click();
  // It left his round: its page goes with it, and a word leads to where it is now.
  await page.getByText(/صار في «/).first().waitFor();
  await ui("order-page").waitFor({ state: "detached" });
  assert.deepEqual(last("captain_record_attempt"), { p_order: id, p_status: "no_answer", p_note: null, p_attempt_result: "address_closed" });
  assert.deepEqual(last("captain_set_public_note"), { p_order: id, p_note: "وصلت ولم أجد أحداً، أعود بعد العصر" });
  assert.equal(calls.filter((c) => c.path.endsWith("/set_order_status")).length, 0, "set_order_status is not the attempt's way any more");
  // The generic «لم يتم الرد» tab must retain the more specific closed-address label.
  await showStatus("no_answer");
  await card.getByText("العنوان مغلق").first().waitFor();
  await shot("card");
  await showStatus("followup");
  await card.getByText("العنوان مغلق").first().waitFor();

  // The note, changed from the order's page.
  await open();
  await note.click();
  await panel().getByTestId("public-note").fill("أعود الساعة الخامسة");
  await panel().getByRole("button", { name: "انشرها للزبون", exact: true }).click();
  // Saved: the page shows the new note, ready to change again.
  await note.getByText("أعود الساعة الخامسة").waitFor();
  assert.equal(last("captain_set_public_note").p_note, "أعود الساعة الخامسة");
  await shot("note");

  // She asks to be called, at a time that suits her: the due call says so.
  const from = new Date(Date.now() + 2 * 3600_000), to = new Date(from.getTime() + 2 * 3600_000);
  fixture.followups([{ id: "f-customer", order_id: id, kind: "call", status: "open", due_at: new Date(Date.now() - 60_000).toISOString(),
    postpone_count: 0, version: 2, requested_by: "customer", requested_at: new Date().toISOString(), suits_from: from.toISOString(), suits_to: to.toISOString() }]);
  await page.reload();
  await showStatus("followup");
  await card.waitFor();
  const asked = card.getByText(/^الزبون يريد اتصالاً منك، يناسبه /).first();
  await asked.waitFor();
  await shot("customer-asked");

  // A seller's order: nobody reads a public note there, so the closed address promises none and sends none.
  fixture.followups(null);
  fixture.order({ status: "in_delivery", entry_channel: "marketer", public_note: null, attempt_result: null, attempt_at: null });
  await page.reload();
  await showStatus("in_delivery");
  await card.waitFor();
  const notes = calls.filter((c) => c.path.endsWith("/captain_set_public_note")).length;
  await open();
  assert.equal(await note.count(), 0, "no note to a customer who has no page of the order");
  await results();
  await ui("status-choice-address_closed").click();
  assert.match(await ui("status-chosen").innerText(), /^العنوان مغلق/);
  assert.equal(await ui("public-note").count(), 0, "no note «يراها الزبون» on a seller's order");
  assert.equal(await panel().getByText(/يراها الزبون|تظهر للزبون/).count(), 0);
  assert.equal(await panel().getByRole("button", { name: "معاينة رسالة واتساب" }).count(), 0, "no no-answer text for a closed address");
  await shot("address-closed-seller");
  await ui("status-submit").click();
  // It left his round: its page goes with it, and a word leads to where it is now.
  await page.getByText(/صار في «/).first().waitFor();
  await ui("order-page").waitFor({ state: "detached" });
  assert.deepEqual(last("captain_record_attempt"), { p_order: id, p_status: "no_answer", p_note: null, p_attempt_result: "address_closed" });
  assert.equal(calls.filter((c) => c.path.endsWith("/captain_set_public_note")).length, notes, "nothing sent to the customer's note");
  await showStatus("followup");
  await card.getByText("العنوان مغلق").first().waitFor();

  fixture.order({ status: "assigned", entry_channel: undefined, public_note: null, attempt_result: null, attempt_at: null, captain_note: undefined });
  await page.reload();
  await showStatus("assigned");
  await card.waitFor();
  await page.getByTestId("tab-home").click();
  console.log("PASS Captain closed address, the customer's note and her «أنا متاح الآن»");
};
