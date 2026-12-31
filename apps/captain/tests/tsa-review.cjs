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
  // «حسناً» stands where another button stood a moment ago, and lets a quick second touch pass: he reads first.
  const leave = async () => { await page.waitForTimeout(650); await click("tsa-close"); };
  const hold = async id => {
    const b = await by(id).boundingBox();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await page.waitForTimeout(3400); await page.mouse.up();
  };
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
    await click("tsa-qr");
    await by("tsa-wallet-qr").waitFor();
    await by("tsa-qr-sheet").getByRole("button", { name: "إغلاق", exact: true }).click();
    assert.equal(await by("tsa-note").count(), 0);
    assert.equal(await by("tsa-forgot").count(), 0);
    await shot("primary-wallet");
    await click("tsa-sent");
    await by("tsa-result-checking").waitFor();
    assert.equal(await by("tsa-forgot").count(), 0);
    await click("tsa-unsent");
    await click("tsa-cancel-final");
    await page.waitForTimeout(400);
    assert.equal(await by("tsa-result-cancelled").count(), 0, "a tap gives nothing up: it is a hold of three seconds");
    await hold("tsa-cancel-final");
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
    assert.match(await by("tsa-difference").innerText(),/وصل مبلغ مختلف[\s\S]*5,000[\s\S]*2,000[\s\S]*3,000[\s\S]*عليك/);
    await shot("amount-difference");
    await leave();
    await click("tsa-resume-100");
    await by("tsa-difference").waitFor();
    await leave();
    await page.getByRole("button", { name: "العودة للتجربة", exact: true }).click();
    assert.match(await by("demo-balance").innerText(), /118,000/);
    await page.reload();
    await click("tsa-other");
    await by("payment-amount").fill("٢٥٠٠٠");
    await shot("01-captain");
    assert.equal(await by("payment-proof-idle").count(), 0);
    await click("payment-request-send");
    await click("payment-review-confirm");
    await by("tsa-note").waitFor();
    await click("tsa-sent");
    await by("tsa-already").waitFor();
    assert.equal(await by("tsa-result-checking").count(), 0, "nothing is reported before the code is copied and ten seconds pass");
    await click("tsa-note-copy");
    await shot("02-note");
    await click("tsa-wallet-copy");
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), "TEST-ONLY-NOT-A-WALLET");
    await shot("03-wallet");
    await click("demo-paid");
    await by("tsa-result-paid").waitFor();
    await shot("04-receipt");
    await leave();
    await by("tsa-resume-100").waitFor();
    await click("tsa-resume-100");
    await by("tsa-result-paid").waitFor();
    await leave();
    await page.getByRole("button", { name: "العودة للتجربة", exact: true }).click();
    await page.getByRole("button", { name: "تبديل المظهر" }).click();
    assert.match(await by("demo-balance").innerText(), /95,000/);
    await shot("05-home");
    await click("demo-sale");
    await shot("06-door");
    await click("door-payment");
    await click("tsa-start-sale");
    await click("tsa-forgot");
    await by("tsa-tx").fill("١٢٣٤٥٦");
    assert.equal(await by("tsa-tx").inputValue(), "123456");
    await shot("07-forgot");
    await click("tsa-find");
    await by("tsa-result-checking").waitFor();
    await click("demo-review");
    await by("tsa-result-warning").waitFor();
    assert.match(await by("tsa-say").innerText(), /مراجعة الإدارة/);
    await shot("08-review");
    assert.equal(await by("tsa-sent").count(), 0);
    await page.setViewportSize({ width: 320, height: 610 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(origin + "/captain-app/?tsa-review=sale");
    await click("door-payment");
    await click("tsa-start-sale");
    await click("demo-paid");
    await by("tsa-result-paid").waitFor();
    await leave();
    await click("demo-sale");
    await by("confirm-delivery-hold").waitFor();
    assert.match(await by("order-lead").innerText(), /لا تحصّل/);
    assert.equal(await by("customer-cash").count(), 0);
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
