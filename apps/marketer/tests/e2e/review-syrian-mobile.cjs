// Real React Native Web inputs and clipboard; every API response is the isolated web-journey fixture.
// This proves browser editing/paste, not a WhatsApp or native Android device run.
// REVIEW_SYRIAN_MOBILE=1 node tests/e2e/web-journey.cjs <web export> <evidence directory>
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { openAllProducts } = require("./products-entry.cjs");

async function runSyrianMobileReview({ page, shot, out, orders }) {
  const report = { scope: "React Native Web, Arabic interface, synthetic API answers; WhatsApp-style clipboard text",
    viewport: page.viewportSize(), reducedMotion: process.env.REDUCED_MOTION === "1",
    signedInTheme: process.env.DESIGN_THEME || "nature", signedInTextSize: process.env.DESIGN_TEXT_SIZE || "normal", checks: [] };
  const mark = (check) => { report.checks.push(check); console.log("syrian-mobile:", check); };
  const button = (name) => page.getByRole("button", { name, exact: true });
  const field = (name = "رقم الموبايل") => page.locator(`input[aria-label=${JSON.stringify(name)}]`);
  // A stored spelling accepted only for historical reads must open as copyable text, while an unrelated edit
  // retains the original stored identity. The actual editor and clipboard run against this isolated fixture.
  const legacy = { ...orders[0], id: "phone-legacy", order_no: 111, status: "new", customer_name: "سارة اختبار",
    customer_phone: "00963941234567", customer_address: "المزة - عنوان قديم", province: "دمشق", area: "المزة", area_id: "a1",
    items: [{ product_id: "p1", name: "كريم مرطّب", qty: 1, unit_price: 50000, profit: 5000 }] };
  orders.push(legacy);
  const legacyEdits = [];
  await page.route("**/rest/v1/rpc/marketer_edit_order", async (route) => {
    if (route.request().method() === "OPTIONS") return route.fallback();
    const input = route.request().postDataJSON();
    assert.equal(input.p_order, legacy.id);
    legacyEdits.push(input);
    Object.assign(legacy, { customer_phone: input.p_customer.phone, customer_address: input.p_customer.address });
    return route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" },
      body: JSON.stringify({ order_id: legacy.id, status: legacy.status, changed: true, total: legacy.total }) });
  });
  const requests = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && /\/auth\/v1\/token|\/functions\/v1\/marketer-otp/.test(request.url()))
      requests.push({ url: request.url(), body: request.postDataJSON() });
  });
  await field().waitFor();
  await field("كلمة المرور").fill("bad-pass");
  for (const [value, words] of [["094123456", "ناقص"], ["09412345678", "زائدة"], ["0841234567", "يبدأ"], ["09412a4567", "أحرف"], ["7654321490", "ترتيب"], ["963941234567+", "ترتيب"]]) {
    await field().fill(value);
    await field("كلمة المرور").focus();
    await page.getByRole("alert").filter({ hasText: words }).first().waitFor();
    const before = requests.length;
    await button("تسجيل الدخول").click();
    await page.waitForTimeout(100);
    assert.equal(requests.length, before, `invalid ${value} is blocked before auth`);
    assert.equal(await field().inputValue(), value, "invalid visible characters and overlength are not truncated");
  }
  mark("short, long, wrong prefix, letters and suspicious order remain editable and cannot submit");
  await shot("phone-01-inline-error");

  for (const value of ["0941234567", "٠٩٤١٢٣٤٥٦٧", "+963 941-234-567", "+٩٦٣ ٩٤١-٢٣٤-٥٦٧", "٠9٤12٣٤5٦7"]) {
    await field().fill(value);
    const sent = page.waitForRequest((request) => request.url().includes("/auth/v1/token") && request.method() === "POST");
    await button("تسجيل الدخول").click();
    assert.equal((await sent).postDataJSON().email, "0941234567@sales.naturecare.local");
    await page.getByText("رقم الموبايل أو كلمة المرور غير صحيحة.", { exact: true }).first().waitFor();
  }
  mark("all five local/international/Arabic/mixed forms sign in to the same historical auth alias");

  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.evaluate(() => navigator.clipboard.writeText("\u200f+٩٦٣\u00a0٩٤١-٢٣٤-٥٦٧\u200e"));
  await field().focus();
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.press("ControlOrMeta+V");
  await page.waitForFunction(() => document.querySelector('input[aria-label="رقم الموبايل"]').value === "+963941234567");
  assert.equal(await field().evaluate((el) => getComputedStyle(el).direction), "ltr");
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.press("ControlOrMeta+C");
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), "+963941234567");
  mark("real clipboard paste removes WhatsApp-style direction marks and formatting, and full copy is clean E.164");
  await shot("phone-02-international-ltr");

  await field().fill("0941111111");
  await field().evaluate((el) => el.setSelectionRange(4, 5));
  await page.keyboard.insertText("٢");
  assert.equal(await field().inputValue(), "0941211111");
  assert.deepEqual(await field().evaluate((el) => [el.selectionStart, el.selectionEnd]), [5, 5]);
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("Backspace");
  assert.equal(await field().inputValue(), "094211111");
  assert.deepEqual(await field().evaluate((el) => [el.selectionStart, el.selectionEnd]), [3, 3]);
  mark("replacement with an Arabic digit among repeated digits and middle deletion preserve the caret");

  await field().fill("0941111111");
  await page.evaluate(() => navigator.clipboard.writeText("\u200f٢-\u200e"));
  await field().evaluate((el) => el.setSelectionRange(4, 5));
  await page.keyboard.press("ControlOrMeta+V");
  assert.equal(await field().inputValue(), "0941211111");
  assert.deepEqual(await field().evaluate((el) => [el.selectionStart, el.selectionEnd]), [5, 5]);
  await page.keyboard.press("Backspace");
  assert.equal(await field().inputValue(), "094111111");
  assert.deepEqual(await field().evaluate((el) => [el.selectionStart, el.selectionEnd]), [4, 4]);
  mark("pasting bidi formatting in a middle selection and immediate backspace preserve both digit order and caret");

  await field().fill("0941111111");
  // Explicit browser composition events cover the controlled-input contract. A native Samsung/Gboard keyboard
  // still needs its separate Android acceptance run; these events do not claim to emulate either keyboard.
  await field().evaluate((el) => {
    el.setSelectionRange(4, 5);
    el.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true, data: "" }));
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, "0941٢11111");
    el.setSelectionRange(5, 5);
    el.dispatchEvent(new InputEvent("input", { bubbles: true, data: "٢", inputType: "insertCompositionText", isComposing: true }));
  });
  assert.equal(await field().inputValue(), "0941٢11111", "an active IME composing range is not rewritten");
  await field().evaluate((el) => el.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true, data: "٢" })));
  assert.equal(await field().inputValue(), "0941211111");
  assert.deepEqual(await field().evaluate((el) => [el.selectionStart, el.selectionEnd]), [5, 5]);
  mark("browser composition stays untouched until commit, then cleans the Arabic digit without moving its caret");

  await button("مسوّقة جديدة؟ أنشئي حسابًا").click();
  await page.getByRole("heading", { name: "إنشاء حساب مسوّقة", exact: true }).waitFor();
  await field("الاسم الكامل").fill("معاينة رقم الموبايل");
  await field().fill("0912345678");
  await field("كلمة مرور NatureCare").fill("Secret-pass1");
  await field("تأكيد كلمة المرور").fill("Secret-pass1");
  await field("كود الفريق").fill("DAM2026");
  await button("المحافظة").click();
  await button("دمشق").click();
  const before = requests.length;
  await button("إنشاء الحساب").click();
  await page.getByRole("alert").filter({ hasText: "بادئة الموبايل" }).first().waitFor();
  assert.equal(requests.length, before, "new accounts cannot use an unallocated prefix");
  await field().fill("+٩٦٣ ٩٤١-٢٣٤-٥٦٧");
  const registration = page.waitForRequest((request) => request.url().endsWith("/marketer-otp") && request.postDataJSON()?.purpose === "register");
  await button("إنشاء الحساب").click();
  assert.equal((await registration).postDataJSON().phone, "0941234567");
  await page.getByTestId("otp-screen").waitFor();
  await shot("phone-03-registration-otp");
  await button("تعديل بيانات التسجيل").click();
  await button("لديّ حساب — تسجيل الدخول").click();
  await button("نسيتِ كلمة المرور؟").click();
  await field().fill("+٩٦٣ ٩١٢-٣٤٥-٦٧٨");
  const reset = page.waitForRequest((request) => request.url().endsWith("/marketer-otp") && request.postDataJSON()?.purpose === "reset");
  await button("إرسال رمز التحقق").click();
  assert.equal((await reset).postDataJSON().phone, "0912345678");
  await page.getByTestId("otp-screen").waitFor();
  mark("registration uses current allocation, while password reset preserves a historical account's prefix");
  await button("تغيير الرقم").click();
  await button("العودة لتسجيل الدخول").click();
  await field().fill("+٩٦٣ ٩١٢-٣٤٥-٦٧٨");
  await field("كلمة المرور").fill("good");
  await button("تسجيل الدخول").click();
  const products = page.getByRole("tab", { name: "المنتجات", exact: true });
  await products.waitFor();
  if (report.signedInTheme === "night" || report.signedInTextSize === "larger") {
    await page.getByRole("tab", { name: "حسابي", exact: true }).click();
    await button("مظهر التطبيق").click();
    if (report.signedInTheme === "night") await page.getByRole("radio", { name: "ليلي", exact: true }).click();
    if (report.signedInTextSize === "larger") await page.getByRole("radio", { name: "أكبر", exact: true }).click();
    await button("مراجعة التغييرات").click();
    await button("اعتماد المظهر").click();
    await page.getByRole("heading", { name: "مظهر التطبيق", exact: true }).waitFor({ state: "hidden" });
  }
  await page.getByRole("tab", { name: "طلباتي", exact: true }).click();
  await page.getByRole("button", { name: /^طلب 101، ريم أحمد،/ }).click();
  const savedPhone = page.getByTestId("order-customer-phone");
  await savedPhone.waitFor();
  assert.equal(await savedPhone.textContent(), "+963933111222");
  assert.equal(await savedPhone.evaluate((el) => getComputedStyle(el).direction), "ltr");
  await savedPhone.evaluate((el) => {
    const range = document.createRange(); range.selectNodeContents(el);
    const selection = window.getSelection(); selection.removeAllRanges(); selection.addRange(range);
  });
  await page.keyboard.press("ControlOrMeta+C");
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), "+963933111222");
  await shot("phone-06-saved-number-copy");
  mark("a saved order phone displays and copies as clean LTR E.164 without invisible direction controls");
  await button("رجوع").click();
  await page.getByRole("button", { name: /^طلب 111، سارة اختبار،/ }).click();
  await button("تعديل الطلب").click();
  await page.getByRole("heading", { name: "تعديل الطلب 111", exact: true }).waitFor();
  const legacyField = field("رقم موبايل الزبون");
  assert.equal(await legacyField.inputValue(), "+963941234567");
  assert.equal(await legacyField.evaluate((el) => getComputedStyle(el).direction), "ltr");
  assert.equal(await page.getByTestId("changes-bar").count(), 0, "normalizing a stored spelling is not an identity change");
  await legacyField.focus();
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.press("ControlOrMeta+C");
  const copiedLegacy = await page.evaluate(() => navigator.clipboard.readText());
  assert.equal(copiedLegacy, "+963941234567");
  await page.keyboard.press("ControlOrMeta+V");
  assert.equal(await legacyField.inputValue(), copiedLegacy);
  await legacyField.evaluate((el) => el.setSelectionRange(6, 7));
  await page.keyboard.insertText("٢");
  assert.equal(await legacyField.inputValue(), "+963942234567");
  assert.deepEqual(await legacyField.evaluate((el) => [el.selectionStart, el.selectionEnd]), [7, 7]);
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.press("ControlOrMeta+V");
  assert.equal(await legacyField.inputValue(), copiedLegacy);
  await page.getByTestId("changes-bar").waitFor({ state: "detached" });
  await shot("phone-07-legacy-edit-copy");
  await page.getByRole("textbox", { name: "العنوان التفصيلي", exact: true }).fill("المزة - عنوان محدث فقط");
  await button("مراجعة التغييرات").click();
  await page.getByRole("heading", { name: "مراجعة التعديل", exact: true }).waitFor();
  await button("حفظ التعديل").click();
  await page.getByText("حُفظ تعديل الطلب 111", { exact: true }).waitFor();
  assert.equal(legacyEdits.length, 1);
  assert.equal(legacyEdits[0].p_customer.phone, "00963941234567", "address-only save keeps the stored phone unchanged");
  assert.equal(legacyEdits[0].p_customer.address, "المزة - عنوان محدث فقط");
  mark("legacy 00963 order opens and copies as reusable E.164, preserves middle caret, and address-only save retains its original stored phone");
  await products.click();
  await openAllProducts(page);
  await button("كريم مرطّب").click();
  await page.getByTestId("item-zero").click();
  await button("أضيفي إلى السلة").click();
  await button("عرض السلة").click();
  await page.getByTestId("profit-discard").click();
  await button("إتمام الطلب").click();
  await field("اسم الزبون").fill("زبون معاينة الموبايل");
  for (const value of ["094123456", "09412345678", "09412a4567", "0912345678"]) {
    await field("رقم موبايل الزبون").fill(value);
    await button("التالي").click();
    await page.getByRole("alert").filter({ hasText: /الموبايل/ }).first().waitFor();
    assert.equal(await field("رقم موبايل الزبون").inputValue(), value);
    assert.equal(await field("رقم موبايل الزبون").isVisible(), true);
  }
  await shot("phone-04-customer-inline-error");
  await field("رقم موبايل الزبون").focus();
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.press("ControlOrMeta+V");
  assert.equal(await field("رقم موبايل الزبون").inputValue(), copiedLegacy, "the copied legacy number can be pasted into a strict new-order field");
  await field("رقم موبايل الزبون").fill("+٩٦٣ ٩٤١-٢٣٤-٥٦٧");
  await shot("phone-05-customer-valid");
  await button("التالي").click();
  await button("اختاري المحافظة").waitFor();
  mark("customer/order step blocks invalid numbers and accepts the formatted Arabic international number");
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, "syrian-mobile-review.json"), JSON.stringify(report, null, 2));
}

module.exports = { runSyrianMobileReview };
