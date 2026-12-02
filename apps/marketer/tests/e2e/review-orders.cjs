// December 1 read-only contract acceptance against synthetic data only.
// REVIEW_ORDERS=1 node tests/e2e/web-journey.cjs <web export> <evidence directory>
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

function createOrderReviewFixture(orders) {
  const state = { mode: "available", modes: {}, confirmed: false, requests: [], orders };
  orders.push({ ...orders[0], id: "future-status", order_no: 109, customer_name: "زبونة اختبار الحالة", status: "__proto__" });
  const followup = { postponed: true, deliver_from: "2026-12-03T08:00:00Z", deliver_to: "2026-12-03T10:00:00Z",
    shared_note: "التسليم من الباب الشرقي بعد التنسيق مع الزبون", internal_note: "CAPTAIN_PRIVATE_NOTE_MUST_NOT_RENDER", call_at: "2026-12-03T07:30:00Z" };
  const a = { product_id: "p1", name: "كريم مرطب للعناية بالبشرة الجافة والحساسة", qty: 2, unit_price: 30000 };
  const b = { product_id: "p2", name: "سيروم", qty: 1, unit_price: 20000 };
  const c = { product_id: "p3", name: "صابون", qty: 3, unit_price: 5000 };
  state.response = (name, order, mode = state.modes[name] ?? state.mode) => {
    state.requests.push({ name, order, mode });
    if (mode === "missing") return { data: { code: "PGRST202", message: "not installed" }, status: 404 };
    if (mode === "failure") return { data: { code: "503", message: "offline fixture" }, status: 503 };
    if (mode === "null" || order !== "o1") return { data: null, status: 200 };
    if (name === "marketer_order_followup") return { data: { ...followup, confirmed: state.confirmed }, status: 200 };
    return { data: { revision: 4, revisions: [
      { revision: 4, actor_kind: "admin", actor_name: "سارة الإدارة", at: "2026-12-01T08:00:00Z", reason: "تصحيح المنتجات بطلب الزبون", changes: [
        { field: "items", before: [a, b], after: [{ ...a, qty: 1, unit_price: 28000 }, c] },
        { field: "delivery_fee", before: 5000, after: 0 },
        { field: "address", before: "المزة", after: "كفرسوسة - الشارع الرئيسي - البناء المقابل للمركز - الطابق الثالث" },
      ] },
      { revision: 3, actor_kind: "captain", actor_name: "سامي الكابتن", at: "2026-12-01T07:00:00Z", reason: "الموقع الجديد", changes: [{ field: "map_url", before: null, after: "https://maps.example.test/place" }] },
      { revision: 1, actor_kind: "system", changes: [] },
    ] }, status: 200 };
  };
  return state;
}

async function runOrderReview({ page, shot, out, fixture }) {
  const button = (name) => page.getByRole("button", { name, exact: true });
  // Shell keeps inactive tabs mounted. Select the visible contract, not the hidden list copy.
  const visibleText = (value) => page.getByText(value, { exact: true }).filter({ visible: true });
  const report = { scope: "React Native Web; synthetic RPC responses; no production writes", viewport: page.viewportSize(),
    reducedMotion: process.env.REDUCED_MOTION === "1", theme: process.env.DESIGN_THEME || "nature", text: process.env.DESIGN_TEXT_SIZE || "normal", checks: [] };
  const mark = (check) => { report.checks.push(check); console.log("order-review:", check); };
  await page.getByRole("textbox", { name: "رقم الموبايل", exact: true }).fill("0912345678");
  await page.getByRole("textbox", { name: "كلمة المرور", exact: true }).fill("good");
  await button("تسجيل الدخول").click();
  await page.getByRole("heading", { name: "أهلاً ليلى", exact: true }).waitFor();
  if (report.theme === "night" || report.text === "larger") {
    await page.getByRole("tab", { name: "حسابي", exact: true }).click();
    await button("مظهر التطبيق").click();
    if (report.theme === "night") await page.getByRole("radio", { name: "ليلي", exact: true }).click();
    if (report.text === "larger") await page.getByRole("radio", { name: "أكبر", exact: true }).click();
    await button("مراجعة التغييرات").click();
    await button("اعتماد المظهر").click();
    await page.getByRole("heading", { name: "مظهر التطبيق", exact: true }).waitFor({ state: "hidden" });
  }
  await page.getByRole("tab", { name: "طلباتي", exact: true }).click();
  const search = page.getByRole("textbox", { name: "بحث", exact: true });
  await search.fill("109");
  await visibleText("حالة غير معروفة").waitFor();
  assert.equal(await visibleText("مؤجل").count(), 0, "recycled cells do not retain another order's followup");
  await search.fill("101");
  await visibleText("التوصيل الخميس \u202A11:00–13:00\u202C").waitFor();
  await visibleText("موعد مقترح — يحتاج تنسيقاً").waitFor();
  const card = page.getByRole("button", { name: /^طلب 101، ريم أحمد،/ });
  const label = await card.getAttribute("aria-label");
  assert.match(label, /مؤجل.*11:00–13:00.*موعد مقترح/);
  await shot("order-review-01-proposed-card");
  mark("card shows proposed Damascus window and shared note; unknown/prototype status is safe");
  await card.click();
  await page.getByRole("heading", { name: "سجل التعديلات", exact: true }).waitFor();
  await visibleText("التوصيل الخميس \u202A11:00–13:00\u202C").waitFor();
  assert.doesNotMatch(await page.locator("body").innerText(), /CAPTAIN_PRIVATE_NOTE_MUST_NOT_RENDER/);
  const edit4 = page.getByRole("button", { name: /^تفاصيل التعديل 4،/ });
  assert.equal(await edit4.getAttribute("aria-expanded"), "false", "revision starts with collapsed semantics");
  await edit4.click();
  for (const text of ["أضيف · صابون", "حُذف · سيروم", "تغيّرت الكمية · كريم مرطب للعناية بالبشرة الجافة والحساسة", "تغيّر السعر · كريم مرطب للعناية بالبشرة الجافة والحساسة"]) {
    await visibleText(text).waitFor();
  }
  assert.equal(await edit4.getAttribute("aria-expanded"), "true", "visible revision details announce expanded semantics");
  assert.match(await edit4.innerText(), /سارة الإدارة.*2026\/12\/01 · 11:00.*تصحيح المنتجات/s);
  assert.equal(await page.getByRole("button", { name: /^تفاصيل التعديل 1،/ }).count(), 0, "baseline snapshot is not an edit");
  await visibleText("تغيّرت الكمية · كريم مرطب للعناية بالبشرة الجافة والحساسة").scrollIntoViewIfNeeded();
  await shot("order-review-02-item-differences");
  const changedAddress = visibleText("كفرسوسة - الشارع الرئيسي - البناء المقابل للمركز - الطابق الثالث");
  await changedAddress.scrollIntoViewIfNeeded();
  const bounds = await changedAddress.boundingBox();
  assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= page.viewportSize().width + 1, "long Arabic address stays within viewport");
  assert.ok(await visibleText("0 ل.س").count() > 0, "zero delivery fee is preserved");
  await shot("order-review-02b-address-zero-fee");
  mark("revision actor/time/reason and independent item add/remove/quantity/price before-after render correctly");
  fixture.confirmed = true;
  await button("تحديث الحالة").click();
  await visibleText("مؤكد مع الزبون").waitFor();
  await visibleText("مؤكد مع الزبون").scrollIntoViewIfNeeded();
  await shot("order-review-03-confirmed-detail");
  mark("refresh obtains confirmed followup without altering the order status or price");
  for (const mode of ["missing", "null"]) {
    fixture.mode = mode;
    await button("تحديث الحالة").click();
    await visibleText("التوصيل الخميس \u202A11:00–13:00\u202C").waitFor({ state: "hidden" });
    await page.getByRole("heading", { name: "سجل التعديلات", exact: true }).waitFor({ state: "hidden" });
    assert.doesNotMatch(await page.locator("body").innerText(), /تعذّر تحميل (موعد التوصيل|سجل التعديلات)/);
  }
  mark("null and PGRST202 hide unavailable features with no visible error");
  fixture.mode = "available";
  for (const { rpc, retryLabel, ready, otherReady } of [
    { rpc: "marketer_order_followup", retryLabel: "إعادة تحميل الموعد", ready: visibleText("مؤكد مع الزبون"), otherReady: edit4 },
    { rpc: "marketer_order_revisions", retryLabel: "إعادة تحميل التعديلات", ready: edit4, otherReady: visibleText("مؤكد مع الزبون") },
  ]) {
    fixture.modes[rpc] = "failure";
    const probeKey = "__naturecareOrderReviewRetry";
    // A normal background refresh must not recover this endpoint before its
    // retry button is actually clicked. Observe the real click; do not dispatch
    // it or alter the app's event handlers, polling, or animations.
    await page.evaluate(({ key, label }) => {
      const probe = { clicks: 0 };
      probe.listener = (event) => {
        if (event.isTrusted && event.target instanceof Element
          && event.target.closest('[role="button"]')?.getAttribute("aria-label") === label) probe.clicks += 1;
      };
      window[key] = probe;
      document.addEventListener("click", probe.listener, true);
    }, { key: probeKey, label: retryLabel });
    const pattern = `**/rest/v1/rpc/${rpc}`;
    const pending = new Set();
    const respond = (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      const task = (async () => {
        const clicked = await page.evaluate((key) => window[key].clicks > 0, probeKey);
        const result = fixture.response(rpc, route.request().postDataJSON().p_order, clicked ? "available" : "failure");
        await route.fulfill({ status: result.status, contentType: "application/json", body: JSON.stringify(result.data),
          headers: { "access-control-allow-origin": "*" } });
      })();
      pending.add(task);
      return task.finally(() => pending.delete(task));
    };
    await page.route(pattern, respond);
    try {
      await button("تحديث الحالة").click();
      const retry = button(retryLabel);
      await retry.waitFor();
      await otherReady.waitFor();
      assert.ok(fixture.requests.some((request) => request.name === rpc && request.order === "o1" && request.mode === "failure"));
      const start = fixture.requests.length;
      // A refresh can briefly keep the leaving detail on screen beside the new one; click once the transition settles.
      for (let i = 0; i < 50 && await page.getByRole("button", { name: retryLabel, exact: true }).count() !== 1; i++) await page.waitForTimeout(200);
      await retry.click();
      await ready.waitFor();
      await retry.waitFor({ state: "hidden" });
      await otherReady.waitFor();
      assert.equal(await page.evaluate((key) => window[key].clicks, probeKey), 1, "recovery follows one real retry click");
      assert.ok(fixture.requests.slice(start).some((request) => request.name === rpc && request.order === "o1" && request.mode === "available"),
        "the clicked section sends a new request and receives its successful response");
      mark(`${rpc}: network failure offers its own retry; the real click recovers it while the other section remains available`);
    } finally {
      fixture.modes[rpc] = "available";
      await page.unroute(pattern, respond);
      await Promise.all([...pending]);
      await page.evaluate((key) => {
        document.removeEventListener("click", window[key].listener, true);
        delete window[key];
      }, probeKey);
    }
  }
  report.requests = fixture.requests;
  report.loadedBundle = await page.locator('script[src*="_expo/static/js/web/"]').first().getAttribute("src");
  fs.writeFileSync(path.join(out, "order-review-result.json"), JSON.stringify(report, null, 2) + "\n");
}

module.exports = { createOrderReviewFixture, runOrderReview };
