// Exercise the packaged, offline document using the same model messages as BloomSurface.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { html, flower } = require("../../.expo/bloom-v9.json");

async function check(browser, width, height) {
  const page = await browser.newPage({ viewport: { width, height } });
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("request", r => { if (!r.url().startsWith("data:")) errors.push(r.url().slice(0, 120)); });
  await page.evaluate(() => {
    window.messages = [];
    window.ReactNativeWebView = { postMessage: value => window.messages.push(value) };
    window.framesDrawn = 0;
    const frame = window.requestAnimationFrame.bind(window);
    window.afterPaint = () => new Promise(resolve => frame(() => frame(() => resolve())));
    window.requestAnimationFrame = fn => frame(t => { window.framesDrawn++; fn(t); });
    window.audioStarts = 0;
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      window.audioStarts++;
      return start.apply(this, args);
    };
  });
  await page.setContent(html.replace("@@FLOWER@@", flower));
  const render = (stage, reduce, percent = 41, active = true) => page.evaluate(model => window.renderBloom(model), {
    stage, reduce, percent, active, rate: 1.5, bytes: 10000 * percent, total: 1000000,
    pausable: true, version: "2.0.0", eta: 1, notes: "نسخة تجريبية", error: "", offline: false,
  });
  const state = () => page.evaluate(() => ({
    frames: window.framesDrawn, audio: window.audioStarts, animations: document.getAnimations().length,
    percent: document.getElementById("ncdial").getAttribute("aria-valuenow"),
  }));
  const idle = async () => {
    await page.evaluate(() => window.afterPaint());
    const before = await state();
    await page.waitForTimeout(300);
    assert.deepEqual(await state(), before, "the scene should stop scheduling frames and sounds");
    return before;
  };
  await render("offer", true, 0);
  await page.waitForFunction(() => window.messages.includes("painted"), null, { timeout: 5000 });
  assert.equal(await page.locator("#ncspring").isVisible(), false);
  await page.locator("#ncprimary").click();
  await render("load", true);
  const still = await idle();
  assert.equal(still.animations, 0);
  assert.equal(still.audio, 0);
  assert.equal(still.percent, "41");
  await render("load", true, 58);
  assert.equal((await state()).percent, "58");
  await render("load", false, 58);
  await page.waitForFunction(count => window.audioStarts > 0 && window.framesDrawn > count + 2, still.frames, { timeout: 6000 });
  await render("load", true, 59);
  assert.equal((await idle()).animations, 0);
  await render("load", false, 59, false);
  assert.equal((await idle()).animations, 0);
  await render("load", false, 59);
  await page.locator("#ncprimary").click();
  for (const stage of ["pause", "lost", "verify", "ready"]) {
    await render(stage, true, stage === "ready" ? 100 : stage === "verify" ? 99 : 59);
    assert.equal(await page.locator("#ncprimary").isDisabled(), stage === "verify");
  }
  await page.locator("#ncprimary").click();
  await page.locator('[data-go="back"]').last().click();
  await page.locator("#ncprimary").click();
  await page.locator('[data-go="accept"]').click();
  await render("install", true, 100);
  await render("welcome", true, 100);
  await page.locator("#ncskip").click();
  assert.deepEqual(await page.evaluate(() => window.messages), ["ready", "painted", "download", "pause", "install", "close"]);
  assert.deepEqual(errors, []);
  await page.close();
  console.log("Bloom OK", width, height);
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  try {
    for (const [w, h] of [[320, 568], [360, 640], [412, 860]]) await check(browser, w, h);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
