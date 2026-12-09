// The auth pages review (owner's auth brief, 7 December 2026): the glass card with the NatureCare logo, the ivory-gold
// glow moving from field to field, the wrong-details shake of both fields, the card turning to sign-up and back in both
// directions in RTL, the governorate sheet (fourteen governorates, search by part of a name, no result and clear, pick,
// reopen marked, close without change), the phone confirmed by its code, and the request reaching «تم إرسال طلب الانضمام».
// Run through web-journey.cjs with REVIEW_AUTH=1 (RECORD_MOTION=1 keeps a video of the whole sequence).
const assert = require("node:assert/strict");

/** Fourteen governorates, in the server's order (by name), so the sheet has to scroll to the last one. */
const authProvinces = ["إدلب", "الحسكة", "الرقة", "السويداء", "القنيطرة", "اللاذقية", "حلب", "حماة", "حمص", "دمشق", "درعا", "دير الزور", "ريف دمشق", "طرطوس"]
  .map((name, i) => ({ id: "gov" + (i + 1), name }));

async function typeSlowly(page, selector, text) {
  await page.click(selector);
  await page.waitForTimeout(450);
  await page.type(selector, text, { delay: 70 });
}

async function runAuthReview({ page, shot, registered }) {
  const pause = (ms) => page.waitForTimeout(ms);
  await page.getByRole("heading", { name: "تسجيل الدخول", exact: true }).waitFor();
  await page.getByRole("img", { name: "شعار NatureCare" }).first().waitFor();
  await pause(900);
  await shot("auth-01-sign-in");
  // The glow follows the focus: on the phone first, then on the password; only one field glows.
  await typeSlowly(page, 'input[aria-label="رقم الموبايل"]', "0933000111");
  await pause(1700);
  await shot("auth-02-phone-glow");
  await typeSlowly(page, 'input[aria-label="كلمة المرور"]', "bad-pass");
  await pause(900);
  await page.getByRole("button", { name: "إظهار كلمة المرور" }).click();
  await pause(900);
  await shot("auth-03-password-glow-shown");
  await page.getByRole("button", { name: "إخفاء كلمة المرور" }).click();
  // Wrong details: both fields shake, take the error border, and the sentence appears under them.
  await page.click('[aria-label="تسجيل الدخول"]');
  await page.getByText("رقم الموبايل أو كلمة المرور غير صحيحة.").waitFor();
  await pause(120);
  await shot("auth-04-wrong-details-shaking");
  await pause(900);
  await shot("auth-05-wrong-details");
  // The card turns to sign-up, back to sign-in, and to sign-up again; the name and backdrop stay still.
  const header = await page.getByText("NatureCare", { exact: true }).first().boundingBox();
  await page.getByRole("button", { name: "مسوّقة جديدة؟ أنشئي حسابًا", exact: true }).click();
  await pause(140);
  await shot("auth-06-turning");
  await page.getByRole("heading", { name: "إنشاء حساب مسوّقة", exact: true }).waitFor();
  await pause(700);
  const still = await page.getByText("NatureCare", { exact: true }).first().boundingBox();
  assert.ok(Math.abs(header.y - still.y) < 1 && Math.abs(header.x - still.x) < 1, "the app's name does not move with the card");
  await shot("auth-07-sign-up");
  await page.getByRole("button", { name: "لديّ حساب — تسجيل الدخول", exact: true }).click();
  await page.getByRole("heading", { name: "تسجيل الدخول", exact: true }).waitFor();
  await pause(800);
  assert.equal(await page.inputValue('input[aria-label="رقم الموبايل"]'), "0933000111", "the phone survives the turn");
  await page.getByRole("button", { name: "مسوّقة جديدة؟ أنشئي حسابًا", exact: true }).click();
  await page.getByRole("heading", { name: "إنشاء حساب مسوّقة", exact: true }).waitFor();
  await pause(700);
  await typeSlowly(page, 'input[aria-label="الاسم الكامل"]', "سلمى عبد الرحمن الحمصي");
  await pause(800);
  await shot("auth-08-name-glow");
  // The governorate sheet: every governorate the source offers, counted, searchable by part of a name.
  await page.getByRole("button", { name: "المحافظة", exact: true }).click();
  await page.getByRole("heading", { name: "اختاري المحافظة", exact: true }).waitFor();
  await page.getByText("14 محافظة", { exact: true }).waitFor();
  await pause(500);
  await shot("auth-09-province-sheet");
  const last = page.getByRole("button", { name: "طرطوس", exact: true });
  await last.scrollIntoViewIfNeeded();
  await pause(500);
  await shot("auth-10-province-last");
  await typeSlowly(page, 'input[aria-label="ابحثي عن محافظة"]', "دمشق");
  await page.getByText("نتيجتان", { exact: true }).waitFor();
  await pause(900);
  await shot("auth-11-province-search-glow");
  await page.fill('input[aria-label="ابحثي عن محافظة"]', "");
  await typeSlowly(page, 'input[aria-label="ابحثي عن محافظة"]', "باريس");
  await page.getByText("لا توجد نتائج مطابقة").waitFor();
  await pause(600);
  await shot("auth-12-province-none");
  await page.getByRole("button", { name: "مسح البحث" }).last().click();
  await typeSlowly(page, 'input[aria-label="ابحثي عن محافظة"]', "ريف");
  await pause(400);
  await page.getByRole("button", { name: "ريف دمشق", exact: true }).click();
  await page.getByRole("heading", { name: "اختاري المحافظة", exact: true }).waitFor({ state: "detached" });
  await page.getByText("ريف دمشق", { exact: true }).waitFor();
  await pause(600);
  await shot("auth-13-province-chosen");
  await page.getByRole("button", { name: "المحافظة", exact: true }).click();
  assert.equal(await page.getByRole("button", { name: "ريف دمشق", exact: true }).getAttribute("aria-selected"), "true", "reopening marks the choice");
  await pause(700);
  await page.getByRole("button", { name: "إغلاق", exact: true }).click();
  await page.getByRole("heading", { name: "اختاري المحافظة", exact: true }).waitFor({ state: "detached" });
  await page.getByText("ريف دمشق", { exact: true }).waitFor();
  await typeSlowly(page, 'input[aria-label="كلمة مرور NatureCare"]', "Secret-pass1");
  await typeSlowly(page, 'input[aria-label="تأكيد كلمة المرور"]', "Secret-pass2");
  await typeSlowly(page, 'input[aria-label="كود الفريق"]', "dam2026");
  await page.click('[aria-label="إنشاء الحساب"]');
  await page.getByText("كلمتا المرور غير متطابقتين.").waitFor();
  await pause(700);
  await shot("auth-14-confirm-mismatch");
  await page.fill('input[aria-label="تأكيد كلمة المرور"]', "");
  await typeSlowly(page, 'input[aria-label="تأكيد كلمة المرور"]', "Secret-pass1");
  await pause(500);
  await page.click('[aria-label="إنشاء الحساب"]');
  // The code step (owner's request, 9 December 2026): «تعبئة» on the demo message fills 123456, the puzzle solves itself,
  // and «إنشاء الحساب» there creates the account.
  await page.getByTestId("otp-fill").click();
  await page.getByText("تم تأكيد رقمكِ", { exact: true }).waitFor({ timeout: 8000 });
  await page.getByTestId("otp-continue").click();
  await page.getByText("تم إرسال طلب الانضمام").waitFor();
  await page.getByText("بانتظار موافقة المشرفة").waitFor();
  assert.equal(registered().province_id, "gov13", "the request carries the governorate's id from the source");
  await pause(900);
  await shot("auth-15-request-sent");
}

module.exports = { authProvinces, runAuthReview };
