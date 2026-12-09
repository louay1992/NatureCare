// The one-time code review (owner's request, 9 December 2026, after the reel of a 3×2 code field that solves itself):
// «نسيتِ كلمة المرور؟» → an unknown phone refused → the code step (the demo message drops in, the ring follows the
// digits, «جارٍ التحقق», a wrong code shakes red and clears, «تعبئة» fills 123456, the tiles turn over, the puzzle solves
// itself and becomes one card, «تم التحقق») → a new password → signed in. Then the sign-in second step: signed out, a
// password sign-in stops on the code before anything of the account is read.
// Run through web-journey.cjs with REVIEW_OTP=1 (VIEWPORT_WIDTH=320, REDUCED_MOTION=1 and RECORD_MOTION=1 also work).
const assert = require("node:assert/strict");

async function runOtpReview({ page, shot, otp }) {
  const pause = (ms) => page.waitForTimeout(ms);
  const input = page.getByTestId("otp-field-input");
  const reduced = process.env.REDUCED_MOTION === "1";
  await page.getByRole("heading", { name: "تسجيل الدخول", exact: true }).waitFor();

  // The reset journey's first face: her phone.
  await page.getByRole("button", { name: "نسيتِ كلمة المرور؟", exact: true }).click();
  await page.getByRole("heading", { name: "نسيتِ كلمة المرور؟", exact: true }).waitFor();
  await pause(700);
  await shot("otp-01-forgot");
  await page.fill('input[aria-label="رقم الموبايل"]', "0933000999");
  await page.getByTestId("forgot-send").click();
  await page.getByText("لا يوجد حساب مسوّقة بهذا الرقم.").waitFor();
  await pause(300);
  await shot("otp-02-forgot-unknown");
  await page.fill('input[aria-label="رقم الموبايل"]', "0912345678");
  await page.getByTestId("forgot-send").click();

  // The code step: the demo message drops in, the phone is masked, the resend ring counts down.
  await page.getByTestId("otp-screen").waitFor();
  await page.getByTestId("otp-demo-message").waitFor();
  await page.getByText("09•• ••• 678").waitFor();
  await pause(900);
  await shot("otp-03-arrived");
  await input.focus();
  await page.keyboard.type("27", { delay: 160 });
  await pause(380);
  await shot("otp-04-typing");
  assert.match(await page.getByTestId("otp-resend").innerText(), /إعادة الإرسال بعد 0:2\d/);

  // A wrong code: «جارٍ التحقق», then red, shake, clear, and the attempts left.
  await page.keyboard.type("0346", { delay: 120 });
  await page.getByText("جارٍ التحقق من الرمز…").waitFor().catch(() => {});
  await shot("otp-05-checking");
  await page.getByText("الرمز غير صحيح. بقيت 4 محاولات.").waitFor();
  await pause(reduced ? 150 : 200);
  await shot("otp-06-wrong");
  await page.waitForFunction(() => {
    const el = document.querySelector('[data-testid="otp-field-input"]');
    return el && el.value === "" && !el.disabled && !el.readOnly;
  }, null, { timeout: 4000 });
  await pause(300);
  await shot("otp-07-cleared");

  // Paste works the same as typing: the six digits land one after another and the check starts at once.
  await input.fill("١٢٣٤٥٦");
  if (!reduced) {
    await pause(520);
    await shot("otp-08-flip");
    await pause(900);
    await shot("otp-09-puzzle");
    await pause(1100);
    await shot("otp-10-merging");
  }
  await page.getByText("تم التحقق", { exact: true }).first().waitFor({ timeout: 8000 });
  await pause(700);
  await shot("otp-11-verified");
  assert.deepEqual(otp.verifies.slice(-2), ["270346", "123456"], "Arabic-Indic digits are sent as ASCII");
  await page.getByTestId("otp-continue").click();

  // A new password, then she is signed in with it; the code she confirmed verifies that session.
  await page.getByTestId("new-password-screen").waitFor();
  await pause(600);
  await shot("otp-12-new-password");
  await page.fill('input[aria-label="كلمة المرور الجديدة"]', "New-pass-2026");
  await page.fill('input[aria-label="تأكيد كلمة المرور"]', "New-pass-2026");
  await page.getByTestId("new-password-save").click();
  await page.waitForSelector("text=أهلاً ليلى", { timeout: 15000 });
  assert.deepEqual(otp.resets, ["New-pass-2026"]);
  await pause(800);
  await shot("otp-13-signed-in");
}

/** The sign-in second step, from the signed-out sign-in page. */
async function runOtpLogin({ page, shot, otp }) {
  const pause = (ms) => page.waitForTimeout(ms);
  await page.fill('input[aria-label="رقم الموبايل"]', "0912345678");
  await page.fill('input[aria-label="كلمة المرور"]', "good");
  await page.click('[aria-label="تسجيل الدخول"]');
  await page.getByRole("heading", { name: "التحقق بخطوتين", exact: true }).waitFor();
  await page.getByTestId("otp-demo-message").waitFor();
  await pause(900);
  await shot("otp-20-two-step");
  assert.equal(otp.starts.at(-1), "login");
  await page.getByTestId("otp-fill").click();
  // The solve plays at every sign-in, so a tap on the tiles skips it: «تم التحقق» and «متابعة» come at once.
  if (process.env.REDUCED_MOTION !== "1") {
    await page.getByTestId("otp-field-skip").waitFor({ timeout: 4000 });
    await pause(250);
    const tapped = Date.now();
    await page.getByTestId("otp-field-skip").click();
    await page.getByTestId("otp-continue").waitFor({ timeout: 1500 });
    assert.ok(Date.now() - tapped < 1500, "the skip goes straight to the card");
    await page.getByTestId("otp-field-card").waitFor();
  }
  await page.getByText("تم التحقق", { exact: true }).first().waitFor({ timeout: 8000 });
  await pause(500);
  // «تذكّري هذا الجهاز»: off until she turns it on.
  const remember = page.getByTestId("otp-remember").getByRole("switch");
  assert.equal(await remember.getAttribute("aria-checked"), "false");
  await remember.click();
  assert.equal(await remember.getAttribute("aria-checked"), "true");
  await pause(300);
  await shot("otp-21-two-step-verified");
  await page.getByTestId("otp-continue").click();
  await page.waitForSelector("text=أهلاً ليلى", { timeout: 15000 });
  assert.equal(otp.remembers, 1);
}

// The same device signs in again: the remembered token verifies the session, and no code screen appears.
async function runRememberedLogin({ page, shot, otp }) {
  await page.fill('input[aria-label="رقم الموبايل"]', "0912345678");
  await page.fill('input[aria-label="كلمة المرور"]', "good");
  await page.click('[aria-label="تسجيل الدخول"]');
  await page.waitForSelector("text=أهلاً ليلى", { timeout: 15000 });
  assert.equal(await page.getByTestId("otp-screen").count(), 0);
  assert.equal(otp.trusts.length, 1);
  await shot("otp-22-remembered");
}

module.exports = { runOtpReview, runOtpLogin, runRememberedLogin };
