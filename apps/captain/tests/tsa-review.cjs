/* Run after scripts/build-tsa-captain-preview.cjs. The simulated review must never contact an account. */
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const http = require("node:http");

(async () => {
  const dist = path.resolve(__dirname, "../dist/tsa-preview");
  const out = path.resolve(__dirname, "../test-results/tsa");
  await fs.mkdir(out, { recursive: true });
  const server = http.createServer(async (req, res) => {
    try {
      const name = new URL(req.url, "http://localhost").pathname;
      if (!name.startsWith("/captain-app/")) throw Error();
      const f = path.join(dist, name.slice("/captain-app/".length) || "index.html");
      if (!f.startsWith(dist + path.sep)) throw Error();
      res.setHeader("content-type", ({ ".js": "application/javascript", ".ttf": "font/ttf", ".html": "text/html" })[path.extname(f)] || "application/octet-stream");
      res.end(await fs.readFile(f));
    } catch { res.writeHead(404); res.end(); }
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const origin = "http://127.0.0.1:" + server.address().port;
  const browser = await chromium.launch({
    ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH } : {}),
    args: JSON.parse(process.env.PLAYWRIGHT_CHROMIUM_ARGS_JSON || "[]"),
  }).catch(e => { server.close(); throw e; });
  const errors = [];
  const page = await browser.newPage({ viewport: { width: 360, height: 740 }, permissions: ["clipboard-read", "clipboard-write"] });
  page.on("pageerror", e => { errors.push(e.message); console.error(e.message); });
  page.on("websocket", ws => errors.push("Socket " + ws.url()));
  await page.route("**/*", route => {
    const req = route.request();
    if (!req.url().startsWith(origin + "/captain-app/") || req.method() !== "GET") {
      errors.push("Forbidden request " + req.url());
      return route.abort();
    }
    return route.continue();
  });
  const by = id => page.getByTestId(id);
  const click = id => by(id).click();
  const shot = async name => {
    await page.waitForTimeout(390);
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.screenshot({path: path.join(out, name + ".png")});
  };
  page.setDefaultTimeout(7500);
  try {
    await page.goto(origin + "/captain-app/?tsa-review=captain");
    await click("payment-request-send");
    await click("payment-review-confirm");
    await by("tsa-wallet-qr").waitFor();
    assert.equal(await by("tsa-proceed").count(), 0);
    assert.equal(await by("tsa-forgot").count(), 0);
    assert.equal(await by("tsa-repeat").count(), 0);
    await shot("primary-wallet");
    await click("tsa-sent");
    await by("tsa-result-checking").waitFor();
    assert.equal(await by("tsa-forgot").count(), 0);
    await click("tsa-unsent");
    await click("tsa-cancel-first");
    assert.ok(await by("tsa-cancel-final").isDisabled());
    await click("tsa-cancel-final");
    await by("tsa-result-cancelled").waitFor();
    assert.equal(await by("tsa-sent").count(), 0);
    await page.reload();
    await by("payment-amount").fill("٥٠٠٠");
    await click("payment-request-send");
    await click("payment-review-confirm");
    await click("tsa-sent");
    await by("tsa-result-checking").waitFor();
    await click("demo-receive-2000");
    await by("tsa-difference").waitFor();
    assert.match(await by("tsa-difference").innerText(),/اختلاف في مبلغ التسديد[\s\S]*5,000[\s\S]*2,000[\s\S]*3,000[\s\S]*من عهدتك/);
    await shot("amount-difference");
    await page.getByRole("button", {name: "العودة",exact:true}).click();
    await click("tsa-resume-100");
    await by("tsa-difference").waitFor();
    await page.getByRole("button", {name: "العودة",exact:true}).click();
    await page.getByRole("button", { name: "العودة للتجربة", exact: true }).click();
    assert.match(await by("demo-balance").innerText(), /118,000/);
    await page.reload();
    await click("tsa-other");
    await by("payment-amount").fill("٢٥٠٠٠");
    await shot("01-captain");
    assert.equal(await by("payment-proof-idle").count(), 0);
    await click("payment-request-send");
    await click("payment-review-confirm");
    await by("tsa-proceed").waitFor();
    assert(await by("tsa-proceed").isDisabled());
    await page.waitForTimeout(380);
    await click("tsa-note-copy");
    assert(await by("tsa-proceed").isDisabled());
    await shot("02-note");
    await by("tsa-proceed").click({timeout: 13000});
    await by("tsa-wallet-qr").waitFor();
    await shot("03-wallet");
    assert.match(await by("tsa-wallet-value").innerText(), /TEST-ONLY-NOT-A-WALLET/);
    await click("demo-paid");
    await page.getByText("اعتُمدت الدفعة وخُصمت من العهدة").waitFor();
    await shot("04-receipt");
    await page.getByRole("button", { name: "العودة", exact: true }).click();
    await by("tsa-resume-100").waitFor();
    await click("tsa-resume-100");
    await page.getByText("اعتُمدت الدفعة وخُصمت من العهدة").waitFor();
    await page.getByRole("button", { name: "العودة", exact: true }).click();
    await page.getByRole("button", { name: "العودة للتجربة", exact: true }).click();
    await page.getByRole("button", { name: "تبديل المظهر" }).click();
    assert.match(await by("demo-balance").innerText(), /95,000/);
    await shot("05-home");
    await click("demo-sale");
    await shot("06-door");
    await click("door-primary");
    await click("tsa-start-sale");
    await click("tsa-already");
    await click("tsa-forgot");
    await by("tsa-tx").fill("١٢٣٤٥٦");
    assert.equal(await by("tsa-tx").inputValue(), "123456");
    await shot("07-forgot");
    await click("tsa-find");
    await by("tsa-result-checking").getByText("قيد التحقّق، لا تُعد التحويل").waitFor();
    await click("demo-review");
    await by("tsa-dialog").getByText("قيد مراجعة الإدارة", { exact: true }).waitFor();
    await shot("08-review");
    assert.equal(await by("tsa-proceed").count(), 0);
    await page.setViewportSize({ width: 320, height: 610 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(origin + "/captain-app/?tsa-review=sale");
    await click("door-primary");
    await click("tsa-start-sale");
    await click("demo-paid");
    await page.getByText("مدفوع للإدارة · المطلوب تحصيله صفر").waitFor();
    await page.getByRole("button", { name: "العودة", exact: true }).click();
    await click("demo-sale");
    await click("door-primary");
    await by("confirm-delivery-admin").waitFor();
    assert.match(await by("confirm-delivery-amount").innerText(), /^0/);
    assert.equal(await by("confirm-delivery-cod").count(), 0);
    await shot("09-confirm");
    await click("confirm-delivery-hold");
    await page.getByText("تمّ التسليم التجريبي · تحصيل صفر").waitFor();
    assert.match(await by("demo-balance").innerText(), /120,000/);
    assert.deepEqual(errors, []);
    console.log("Captain review passed. Local matching, recovery, conflict, separate delivery, small screens and reduced motion.");
  } catch (e) {
    await page.screenshot({path: path.join(out,"error.png"), timeout: 2000}).catch(() => {});
    console.error((await page.locator("body").innerText().catch(() => "")).slice(-900), errors);
    throw e;
  } finally { await browser.close(); server.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
