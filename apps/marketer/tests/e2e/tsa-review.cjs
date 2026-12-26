// Run against a deploy-preview Expo export. Route even the app itself from disk and reject all backend traffic.
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const root = path.resolve(process.argv[2] || "out/tsa-web");
const shots = path.resolve(process.argv[3] || "out/tsa-shots");
const origin = "http://localhost:8411";
fs.mkdirSync(shots, { recursive: true });

// Keep the investment stack out of the web entry point. The balance card remains available.
const web = path.join(root, "_expo/static/js/web");
const entry = fs.readdirSync(web).find(name => /^index-[a-f0-9]+\.js$/.test(name));
assert.ok(entry && !fs.readFileSync(path.join(web, entry), "utf8").includes("invest-hub-screen"),
  "The initial marketer bundle must leave investment details in their async chunk");

async function run(browser, kind, width, reduced, manual = false, received = 0) {
  const page = await browser.newPage({ viewport: { width, height: width <= 320 ? 620 : 790 },
    reducedMotion: reduced ? "reduce" : "no-preference", permissions: ["clipboard-write", "clipboard-read"] });
  page.setDefaultTimeout(7500);
  const errors = [];
  page.on("pageerror", e => { errors.push(String(e)); console.error(e); });
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    const rel = decodeURIComponent(url.pathname.substring("/marketer/".length));
    const file = path.resolve(root, rel || "index.html");
    if (url.origin !== origin || !url.pathname.startsWith("/marketer/") || !file.startsWith(root + path.sep) || !fs.existsSync(file)) {
      errors.push(url.origin + url.pathname);
      return route.abort();
    }
    return route.fulfill({ path: file });
  });
  const button = name => page.getByRole("button", { name, exact: true });
  const id = name => page.getByTestId(name);
  const shot = async name => {
    await page.waitForTimeout(460);
    await page.screenshot({path: path.join(shots, `${kind}-${width}-${name}.png`)});
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  };
  try {
    await page.goto(origin + "/marketer/?tsa-review=" + (kind === "courier" ? "deposit" : kind));
    await page.getByText("تجربة معزولة", { exact: false }).first().waitFor();
    if (reduced) await button("ليلي").click();
    if (kind === "courier") {
      // The query string only selects the entry. All UI actions use real shared components.
      await id("deposit-open").click();
      await id("deposit-courier").click();
      const input = id("invest-cash-amount");
      await input.waitFor();
      await shot("form");
      await input.fill("١٢٣٤٥");
      await button("مراجعة الطلب").click();
      await button("إرسال طلب الإيداع").click();
      await page.getByText("بانتظار المندوب", { exact: true }).waitFor();
      await shot("pending");
      await button("إغلاق").last().click();
      await id("invest-cash").click();
      await button("تعديل الطلب").click();
      assert.equal(await input.inputValue(), "12,345");
      await input.fill("١٥٠٠٠");
      await button("مراجعة الطلب").click();
      await button("إرسال طلب الإيداع").click();
      await button("محاكاة استلام المندوب").click();
      await page.getByText("تم استلام الإيداع", { exact: true }).waitFor();
      await shot("received");
      assert.deepEqual(errors, []);
      console.log("OK shared courier request", width);
      return;
    }
    if (kind === "deposit") {
      await id("deposit-open").click();
      await shot("entry");
      await id("deposit-shamcash").click();
      const input = page.getByLabel("المبلغ المطلوب إيداعه", { exact: true });
      await input.fill("١٢٣٤٥٫٦٧");
      assert.equal(await input.inputValue(), "12,345.67");
      assert.equal(await page.getByText("ربع المتاح").count(), 0);
      await shot("amount");
      for (const height of [265, 360]) {
        await page.evaluate(h => window.dispatchEvent(new CustomEvent("naturecare:keyboard", { detail: { height: h } })), height);
        await page.waitForTimeout(700);
        const drum = await (await id("deposit-compact").count() ? id("deposit-compact") : id("composer-strip")).boundingBox();
        assert(drum && drum.height > 15 && drum.y >= 0 && drum.y + drum.height <= page.viewportSize().height - height);
        const field = await input.boundingBox();
        const footer = await id("composer-footer").boundingBox({ timeout: 250 }).catch(() => null);
        assert(field && field.y >= drum.y + drum.height - 1 && field.y + field.height <= (footer?.y ?? page.viewportSize().height - height) + 1,
          JSON.stringify({ width, height, field, footer, drum }));
        await shot("keyboard-" + height);
      }
      await page.evaluate(() => window.dispatchEvent(new CustomEvent("naturecare:keyboard", { detail: { height: 0 } })));
      await page.waitForTimeout(500);
      await button("مراجعة وتأكيد").click();
      await button("تعديل المبلغ").click();
      await input.fill(received ? received === 2000 ? "٥٠٠٠" : "٢٠٠٠" : "١");
      await button("مراجعة وتأكيد").click();
      await shot("summary");
      await id("deposit-slide").press("Enter");
    } else await button("فتح تعليمات الدفع").click();
    await id("tsa-proceed").waitFor();
    assert.equal(await id("tsa-wallet").count(), 0);
    assert.equal(await id("tsa-tx").count(), 0);
    assert.ok(await id("tsa-proceed").isDisabled());
    await shot("gate");
    if (received) {
      await id("tsa-already").click();
      await page.getByText("تم تسجيل تأكيد الإرسال").waitFor();
      await id("demo-receive-" + received).click();
      const notice = id("tsa-difference");
      await notice.waitFor();
      const text = (await notice.innerText()).replace(/[⁦⁩]/g, "").replace(/\s+/g," ");
      assert.match(text, /اختلاف في مبلغ الإيداع/);
      assert.match(text, received === 2000 ? /المبلغ المطلوب 5,000 ل.س المبلغ المستلم 2,000 ل.س/ : /المبلغ المطلوب 2,000 ل.س المبلغ المستلم 5,000 ل.س/);
      assert.match(text,/الفرق 3,000 ل.س/);
      assert.match(text,/تم شحن رصيدك بالمبلغ المستلم فعلياً/);
      await shot("difference");
      await button("العودة").click();
      await id("tsa-payment").waitFor({ state: "detached" });
      await page.getByText(received === 2000 ? /11,999/ : /14,999/).first().waitFor();
      assert.deepEqual(errors, []);
      console.log("OK deposit amount difference", width, received);
      return;
    }
    if (manual) {
      // A blocked write reveals the manual path. Typing an exact match is not a trusted paste.
      const copiedText = await id("tsa-note-value").textContent();
      await page.evaluate(async value => {
        await navigator.clipboard.writeText(value);
        Object.defineProperty(navigator.clipboard, "writeText", { value: () => Promise.reject(new Error("blocked")) });
        Object.defineProperty(document, "hidden", { configurable: true, value: true });
        document.dispatchEvent(new Event("visibilitychange"));
      }, copiedText);
      await id("tsa-note-copy").click();
      await id("tsa-manual").fill(copiedText);
      await page.waitForTimeout(1200);
      assert.equal(await page.getByText("تمّ نسخ الرمز").count(), 0);
      const old = await page.getByText(/تبقّى/).first().textContent();
      await page.waitForTimeout(1300);
      assert.equal(await page.getByText(/تبقّى/).first().textContent(), old);
      await page.evaluate(() => {
        delete document.hidden;
        document.dispatchEvent(new Event("visibilitychange"));
      });
      await page.getByText("اكتمل الوقت").waitFor({ timeout: 12500 });
      assert.ok(await id("tsa-proceed").isDisabled());
      await id("tsa-manual").focus();
      await id("tsa-manual").press("Control+v");
      await page.getByText("تمّ نسخ الرمز").first().waitFor();
      await id("tsa-proceed").click();
      await id("tsa-wallet-qr").waitFor();
      await id("tsa-sent").click();
      await page.getByText("تم تسجيل تأكيد الإرسال").waitFor();
      await id("tsa-verification-stage").getByText(/فحص السجل التالي/).waitFor();
      await button("تعارض").click();
      await page.getByText("قيد مراجعة الإدارة").first().waitFor();
    } else if (width === 360) {
      await id("tsa-already").click();
      await page.getByText("تم تسجيل تأكيد الإرسال").waitFor();
      await button("انقطاع حتى التحديث التالي").click();
      await id("tsa-result-warning").waitFor({ timeout: 10000 });
      assert.equal(await id("tsa-result-error").count(), 0);
      await button("تحديث حالة الطلب").click();
      await id("tsa-result-checking").waitFor();
      await button("انتهاء المهلة").click();
      await id("tsa-result-error").waitFor();
      assert.equal(await id("tsa-unsent").count(), 0);
      await shot("expired");
    } else if (reduced) {
      await id("tsa-already").click();
      await id("tsa-forgot").click();
      assert.ok(await id("tsa-find").isDisabled());
      await id("tsa-tx").fill("١٢٣۴۵۰");
      assert.equal(await id("tsa-tx").inputValue(), "123450");
      await id("tsa-example").click();
      await shot("example");
      await id("tsa-example").click();
      assert.equal(await id("tsa-tx").inputValue(), "123450");
      await id("tsa-find").click();
      await page.getByText("قيد مراجعة الإدارة").first().waitFor();
      await shot("review");
    } else {
      await id("tsa-note-copy").click();
      await page.getByText("تمّ نسخ الرمز").first().waitFor();
      assert.ok(await id("tsa-proceed").isDisabled());
      await id("tsa-proceed").click({ timeout: 12500 });
      await id("tsa-wallet-qr").waitFor();
      await id("simulation").waitFor();
      await shot("destination");
      if (kind === "deposit") {
        assert.ok(await id("tsa-sent").evaluate(el => el.getBoundingClientRect().bottom <= innerHeight));
        const qr = await id("tsa-wallet-qr").boundingBox();
        assert.ok(qr && await page.evaluate(({ x, y }) => {
          const image = document.querySelector('[data-testid="tsa-wallet-qr"]');
          return image?.contains(document.elementFromPoint(x + 14, y + 14));
        }, qr), "the header must not cover the payment QR");
      }
      for (const field of ["tsa-wallet-value", "tsa-repeat-value"]) assert.ok(await id(field).evaluate(el => el.scrollWidth <= el.clientWidth + 1));
      await id("tsa-sent").click();
      await id("tsa-result-checking").waitFor();
      await page.getByText("تم تسجيل تأكيد الإرسال").waitFor();
      await shot("checking");
      await button("المتابعة لاحقاً").click();
      await id("tsa-payment").waitFor({ state: "detached" });
      await button(kind === "sale" ? "متابعة حالة الدفع" : "متابعة الطلب").click();
      await id("tsa-result-checking").waitFor();
      assert.equal(await id("tsa-proceed").count(), 0, "returning resumes, not another transfer");
      await id("tsa-unsent").click();
      await id("tsa-cancel-first").click();
      assert.ok(await id("tsa-cancel-final").isDisabled());
      await shot("cancel");
      await button("إبقاء الطلب").click();
      await button("مطابقة").click();
      await page.getByText(kind === "sale" ? "مدفوع للإدارة · المطلوب تحصيله صفر" : "أُضيف الإيداع إلى رصيدك").first().waitFor();
      await shot("approved");
      await button("العودة").click();
      await id("tsa-payment").waitFor({ state: "detached" });
      await shot("returned");
    }
    assert.deepEqual(errors, []);
    console.log("OK", kind, width, reduced ? "night, reduced" : "day, motion");
  } catch (e) {
    await shot("failure").catch(() => {});
    console.error(kind, width, errors, (await page.locator("body").innerText().catch(() => "")).slice(-1600));
    throw e;
  } finally { await page.close(); }
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.BROWSER_BINARY || undefined, args: ["--no-sandbox"] });
  try {
    await run(browser, "deposit", 375, false, false, 2000);
    await run(browser, "deposit", 320, true, false, 5000);
    await run(browser, "courier", 320, true);
    await run(browser, "sale", 360, false);
    await run(browser, "sale", 375, false, true);
    for (const kind of ["deposit", "sale"]) {
      await run(browser, kind, 390, false);
      await run(browser, kind, 320, true);
    }
  } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
