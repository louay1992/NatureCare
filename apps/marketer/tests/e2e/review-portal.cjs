// «نبض Plus» on the web build (owner's brief 1.2): the company flower floating over «الرئيسية» with «PLUS» above it, the
// first-time introduction, and a tap that flies the flower into the Plus header (flower + «PLUS», nothing else).
const assert = require("node:assert/strict");

async function runPortalReview({ page, shot }) {
  const w = page.viewportSize().width;
  const tag = [w, process.env.DESIGN_THEME === "night" ? "night" : "", process.env.DESIGN_TEXT_SIZE === "larger" ? "large" : "", process.env.REDUCED_MOTION === "1" ? "reduced" : ""].filter(Boolean).join("-");
  const snap = (n) => shot(`portal-${tag}-${n}`);
  const button = (name) => page.getByRole("button", { name, exact: true });
  await page.getByRole("textbox", { name: "رقم الموبايل", exact: true }).fill("0912345678");
  await page.getByRole("textbox", { name: "كلمة المرور", exact: true }).fill("good");
  await button("تسجيل الدخول").click();
  await page.getByRole("heading", { name: "أهلاً ليلى", exact: true }).waitFor();

  // 1. The flower rests at the bottom left with «PLUS» above it, and introduces itself once.
  const logo = page.getByTestId("portal-logo");
  await logo.waitFor();
  await page.getByText("هذه مساحتكِ للمكافآت والنمو", { exact: true }).waitFor();
  const box = await logo.boundingBox();
  assert.ok(box && box.x < w / 2, "the flower starts on the left");
  assert.equal(await page.getByTestId("portal-word").textContent(), "PLUS");
  await snap("intro");
  await button("لاحقاً").click();
  await page.getByText("هذه مساحتكِ للمكافآت والنمو", { exact: true }).waitFor({ state: "detached" });
  await page.waitForTimeout(600);
  await snap("home");

  // 2. A tap opens Plus: the header is the flower and «PLUS».
  await logo.click();
  await page.getByTestId("plus-mark").waitFor();
  await page.waitForTimeout(900);
  assert.equal(await page.getByTestId("plus-word").textContent(), "PLUS");
  assert.equal(await page.getByText("NatureCare", { exact: true }).count(), 0, "no wordmark beside the flower in the Plus header");
  await snap("plus");
}

module.exports = { runPortalReview };
