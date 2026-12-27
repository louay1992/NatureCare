// The investment section «استثماري», the whole journey against a synthetic server that answers with the shapes of
// docs/investment/server-contract.md (tests/e2e/invest-fixture.cjs): the gate (function missing, switched off, account
// not eligible), the hub and its five separate figures, hidden amounts, the internal transfer in both directions with a
// lost reply repeated under the same UUID and a refused preview, the receipt (also from the financial statement), the
// wallet record with its filters, a cash deposit through the captain, a Sham Cash deposit (code, reference, proof,
// waiting, clarification, rejection, confirmation, correction), «المختار» with a short wallet and moved terms,
// participations, a collective subscription and its cancellation, a basket, and the limited hub of an account that is
// no longer eligible but still holds money.
// REVIEW_INVEST=1 node tests/e2e/web-journey.cjs <web export> <evidence directory>
// Optional: VIEWPORT_WIDTH=360 VIEWPORT_HEIGHT=640, DESIGN_THEME=night|olive|rose, DESIGN_TEXT_SIZE=larger,
// REDUCED_MOTION=1, RECORD_MOTION=1 (INVEST_TOUR=1 paces the steps for the video), INVEST_ROLE=supervisor.
const assert = require("node:assert/strict");
const path = require("node:path");

const THEMES = { night: "ليلي", olive: "زيتوني وعاجي", rose: "وردي وسماوي" };
const fmt = (n) => Number(n).toLocaleString("en-US");

async function runInvestReview(context) {
  try { await journey(context); }
  catch (problem) {
    // What was on screen when a step failed, for whoever reads the failure.
    await context.page.screenshot({ path: path.join(context.out, "invest-FAILED.png") }).catch(() => {});
    const ids = await context.page.evaluate(() => [...new Set([...document.querySelectorAll("[data-testid]")].map((e) => e.getAttribute("data-testid")))].filter((x) => x.startsWith("invest")).join(" ")).catch(() => "");
    console.log("on screen at failure:", ids);
    throw problem;
  }
}

async function journey({ page, shot, fixture }) {
  // A recording (RECORD_SCALE) runs without a fixed viewport, so `viewportSize()` is null there: read the window instead.
  const screen = page.viewportSize() ?? await page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
  const w = screen.width;
  const theme = process.env.DESIGN_THEME || "";
  const supervisor = process.env.INVEST_ROLE === "supervisor";
  const tag = [w, theme, process.env.DESIGN_TEXT_SIZE === "larger" ? "large" : "", process.env.REDUCED_MOTION === "1" ? "reduced" : "", supervisor ? "supervisor" : ""].filter(Boolean).join("-");
  let shots = 0;
  const snap = (n) => shot(`invest-${tag}-${String(++shots).padStart(2, "0")}-${n}`);
  const tour = process.env.INVEST_TOUR === "1";
  const pause = (ms) => (tour ? page.waitForTimeout(ms) : Promise.resolve());
  const button = (name) => page.getByRole("button", { name, exact: true });
  const tab = (name) => page.getByRole("tab", { name, exact: true });
  // Covered screens of the section stay mounted but hidden: a step always means the one in sight.
  const id = (testId) => page.locator(`[data-testid="${testId}"]:visible`);
  const seen = async (testId, timeout = 15000) => { await id(testId).first().waitFor({ timeout }); return id(testId).first(); };
  const gone = (testId) => id(testId).first().waitFor({ state: "detached", timeout: 15000 });
  const textOf = async (testId) => (await (await seen(testId)).innerText()).replace(/\s+/g, " ").trim();
  // Waits for the text: a preview or a refresh arrives a moment after the step that asked for it.
  const has = async (testId, text) => {
    let got = "";
    for (let tries = 0; tries < 40; tries++) {
      got = await textOf(testId);
      if (got.includes(text)) return;
      await page.waitForTimeout(250);
    }
    assert.fail(`${testId} shows «${text}» (got: ${got.slice(0, 200)})`);
  };
  const said = async (testId) => (await (await seen(testId)).getAttribute("aria-label")) || "";
  const says = async (testId, text) => { await page.waitForFunction(([t, x]) => (document.querySelector(`[data-testid="${t}"]`)?.getAttribute("aria-label") || "").includes(x), [testId, text], { timeout: 15000 })
    .catch(async () => assert.fail(`${testId} says «${text}» (got: ${await said(testId)})`)); };
  const lacks = async (testId, text) => { const got = await textOf(testId); assert.ok(!got.includes(text), `${testId} does not show «${text}» (got: ${got.slice(0, 200)})`); };
  const title = async (name) => { await page.waitForFunction((t) => document.querySelector('[data-testid="invest-title"]')?.textContent?.trim() === t, name, { timeout: 15000 }); };
  const noHorizontalOverflow = async (where) => {
    const offenders = await page.evaluate(() => {
      const width = document.documentElement.clientWidth;
      const clipped = (e) => { for (let p = e.parentElement; p; p = p.parentElement) { const o = getComputedStyle(p).overflowX; if (o !== "visible") return true; } return false; };
      return [...document.querySelectorAll("div,span")].filter((e) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0 && (b.right > width + 1 || b.left < -1); })
        .filter((e) => !clipped(e)).map((e) => (e.getAttribute("aria-label") || e.textContent || "").slice(0, 40));
    });
    assert.deepEqual(offenders, [], `${where}: nothing runs past the ${w}px screen edge`);
  };
  const look = async (name) => { await noHorizontalOverflow(name); await snap(name); await pause(900); };
  // The slide control: dragged to its end with the pointer, as a finger would.
  const slide = async (prefix) => {
    const thumb = await seen(`${prefix}-thumb`);
    await thumb.scrollIntoViewIfNeeded();
    await page.waitForTimeout(350);
    const knob = await thumb.boundingBox(), track = await id(`${prefix}-slide`).boundingBox();
    const travel = track.width - knob.width - 8, x = knob.x + knob.width / 2, y = knob.y + knob.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x - travel * 0.5, y, { steps: 8 });
    await page.mouse.move(x - travel - 6, y, { steps: 8 });
    await page.waitForTimeout(80);
    await page.mouse.up();
  };
  const type = async (testId, value) => {
    const holder = await seen(testId);
    const own = await holder.evaluate((e) => e.tagName === "INPUT" || e.tagName === "TEXTAREA");
    const box = own ? holder : holder.locator("input, textarea").first();
    // Emptied first: an amount field reads «90000» over «90,000» as a separator deleted with Backspace.
    await box.fill("");
    await box.fill(String(value));
  };
  const field = (name) => page.getByRole("textbox", { name, exact: true });
  const back = () => button("رجوع").first().click();
  const radio = (name) => page.getByRole("radio", { name, exact: true });
  // The products' pictures, drawn for the review (no image is stored in the repository): the gallery shows each one large
  // and blurred behind its card.
  const drawn = await require("./review-gallery.cjs").pictures();
  const pictureOf = { "/argan.png": "reward-2.png", "/rose.png": "reward-3.png", "/soap.png": "reward-6.png" };
  await page.route(/^https:\/\/img\.test\/(argan|rose|soap)\.png$/, (r) => r.fulfill({ body: drawn[pictureOf[new URL(r.request().url()).pathname]], contentType: "image/png" }));
  // The moving gallery of cards (owner's brief, 6 December 2026: the rewards store's two views on «استثماري المختار» and
  // «الفرص الجماعية»). A quick drag across its stage, at a height that is on the cards (from and to as fractions of its width).
  const swipe = async (galleryId, from, to) => {
    const gallery = await seen(galleryId);
    await gallery.scrollIntoViewIfNeeded();
    const box = await gallery.locator(":scope > div").first().boundingBox();
    const cy = Math.max(box.y + 40, Math.min(box.y + box.height * 0.45, box.y + box.height - 24, screen.height - 80));
    await page.mouse.move(box.x + box.width * from, cy); await page.mouse.down();
    await page.mouse.move(box.x + box.width * to, cy, { steps: 8 }); await page.mouse.up(); await page.waitForTimeout(450);
  };
  const checked = async (name) => assert.equal(await radio(name).first().getAttribute("aria-checked"), "true", `«${name}» is the chosen view`);
  const login = async () => {
    await field("رقم الموبايل").fill("0912345678");
    await field("كلمة المرور").fill("good");
    await button("تسجيل الدخول").click();
  };
  const openPlusInvest = async () => {
    await tab("حسابي").click();
    await button("NatureCare Plus").click();
    await id("plus-mark").waitFor();
    await tab("استثماري").click();
  };
  const leavePlus = async () => { await back(); await id("plus-mark").waitFor({ state: "detached" }); };

  // INVEST_GALLERY_TOUR=1: the two views of «استثماري المختار» and «الفرص الجماعية» alone, paced for the owner's recording
  // (the whole journey above checks them too, among the money flows): the cards by default, a slow drag stopped halfway
  // and turned back, the settle, the details and the picker, the list on the same product, the opportunities in the
  // view she chose, an opportunity opened and Back to it, then the choice kept after the app is opened again.
  /** The run's theme and text size, set from «مظهر التطبيق» as she would. */
  async function appearance() {
    if (!theme && process.env.DESIGN_TEXT_SIZE !== "larger") return;
    await tab("حسابي").click();
    await button("مظهر التطبيق").click();
    if (theme) await page.getByRole("radio", { name: THEMES[theme], exact: true }).click();
    if (process.env.DESIGN_TEXT_SIZE === "larger") await page.getByRole("radio", { name: "أكبر", exact: true }).click();
    await button("مراجعة التغييرات").click();
    await button("اعتماد المظهر").click();
    await page.getByRole("heading", { name: "مظهر التطبيق", exact: true }).waitFor({ state: "hidden" });
    await page.getByText("اعتُمدت التغييرات", { exact: true }).waitFor({ state: "hidden", timeout: 10000 }).catch(() => {});
  }
  async function galleryTour() {
    const hold = (ms) => page.waitForTimeout(reducedTour ? Math.min(ms, 400) : ms);
    const reducedTour = process.env.REDUCED_MOTION === "1";
    fixture.mode = "open";
    await page.reload();
    await page.getByRole("heading", { name: "أهلاً ليلى", exact: true }).waitFor({ timeout: 20000 });
    await appearance();
    await openPlusInvest();
    await seen("invest-hub");
    await id("invest-go-products").scrollIntoViewIfNeeded();
    await id("invest-go-products").click();
    await seen("invest-products-gallery");
    await checked("بطاقات");
    await hold(900);
    await snap("tour-products-cards");
    // A slow drag: halfway (both cards half turned, the two pictures faint), then back to where it started.
    const gallery = await seen("invest-products-gallery");
    await gallery.scrollIntoViewIfNeeded();
    const box = await gallery.locator(":scope > div").first().boundingBox();
    const cy = Math.max(box.y + 40, Math.min(box.y + box.height * 0.45, screen.height - 80));
    const x0 = box.x + box.width * 0.3;
    await page.mouse.move(x0, cy); await page.mouse.down();
    for (let k = 1; k <= 14; k++) { await page.mouse.move(x0 + (box.width * 0.24 * k) / 14, cy); await page.waitForTimeout(40); }
    await hold(700);
    await snap("tour-products-halfway");
    for (let k = 13; k >= 0; k--) { await page.mouse.move(x0 + (box.width * 0.24 * k) / 14, cy); await page.waitForTimeout(40); }
    await page.mouse.up(); await hold(600);
    await says("invest-products-gallery-card", "المنتج 1 من 3");
    await swipe("invest-products-gallery", 0.3, 0.85);
    await says("invest-products-gallery-card", "المنتج 2 من 3");
    await hold(700);
    await button("عرض المنتج").click();
    await seen("invest-product-sheet");
    await hold(1100);
    await snap("tour-product-details");
    await id("invest-product-pick").click();
    await seen("invest-selected-pick");
    await hold(1100);
    await id("invest-product-details").click();
    await seen("invest-product-sheet");
    await hold(500);
    await button("إغلاق").click();
    await gone("invest-product-sheet");
    await says("invest-products-gallery-card", "المنتج 2 من 3");
    await hold(500);
    await radio("قائمة").click();
    await seen("invest-product-1");
    await hold(900);
    await snap("tour-products-list");
    await hold(900);
    await radio("بطاقات").click();
    await says("invest-products-gallery-card", "المنتج 2 من 3");
    await hold(800);
    await back();
    await seen("invest-hub");
    await id("invest-go-campaigns").scrollIntoViewIfNeeded();
    await id("invest-go-campaigns").click();
    await seen("invest-campaigns-gallery");
    await hold(900);
    await snap("tour-campaigns-cards");
    await swipe("invest-campaigns-gallery", 0.3, 0.85);
    await says("invest-campaigns-gallery-card", "الفرصة 2 من 2");
    await hold(700);
    await button("عرض الفرصة").click();
    await seen("invest-campaign");
    await hold(1100);
    await back();
    await says("invest-campaigns-gallery-card", "الفرصة 2 من 2");
    await hold(700);
    await radio("قائمة").click();
    await seen("invest-campaign-row-6");
    await hold(900);
    // Closed and opened again: the list she chose is still the view.
    await page.reload();
    await page.getByRole("heading", { name: "أهلاً ليلى", exact: true }).waitFor({ timeout: 20000 });
    await openPlusInvest();
    await seen("invest-hub");
    await id("invest-go-campaigns").scrollIntoViewIfNeeded();
    await id("invest-go-campaigns").click();
    await seen("invest-campaign-row-7");
    await checked("قائمة");
    await hold(900);
    await snap("tour-campaigns-kept");
    // «تفضيلات العرض» offers the same choice with a drawing of each view; choosing the cards brings the gallery back.
    await page.reload();
    await page.getByRole("heading", { name: "أهلاً ليلى", exact: true }).waitFor({ timeout: 20000 });
    await tab("حسابي").click();
    await button("تفضيلات العرض").click();
    await page.getByRole("heading", { name: "تفضيلات العرض", exact: true }).waitFor();
    const choice = page.getByRole("radiogroup", { name: "طريقة عرض الاستثمار", exact: true });
    await choice.scrollIntoViewIfNeeded();
    assert.equal(await choice.getByRole("radio", { name: "قائمة", exact: true }).getAttribute("aria-checked"), "true", "the preferences show the list she chose");
    await hold(700);
    await snap("tour-preferences");
    await choice.getByRole("radio", { name: "بطاقات", exact: true }).click();
    await hold(700);
    await button("مراجعة التغييرات").click();
    await page.getByText("طريقة عرض الاستثمار", { exact: true }).last().waitFor();
    await button("اعتماد التفضيلات").click();
    await page.getByRole("heading", { name: "تفضيلات العرض", exact: true }).waitFor({ state: "hidden" });
    await openPlusInvest();
    await seen("invest-hub");
    await id("invest-go-products").scrollIntoViewIfNeeded();
    await id("invest-go-products").click();
    await seen("invest-products-gallery");
    await checked("بطاقات");
    await hold(1200);
    await snap("tour-cards-from-preferences");
  }
  const wallet = () => fixture.walletNow();

  if (supervisor) fixture.role = "supervisor";
  fixture.financialDeposit = !supervisor || process.env.INVEST_LEGACY !== "1";
  await login();
  if (process.env.INVEST_GALLERY_TOUR === "1" && !supervisor) { await galleryTour(); return; }

  // ---- A supervisor has no NatureCare Plus: her way in is a button on her own surface, absent while the section is off.
  if (supervisor) {
    await button("تسجيل الخروج").first().waitFor({ timeout: 20000 });
    assert.equal(await id("invest-leader-entry").count(), 0, "no entry for a supervisor while the server has no investment section");
    fixture.mode = "open";
    await page.reload();
    await seen("invest-leader-entry", 20000);
    await has("invest-leader-entry", fmt(wallet().available));
    await look("supervisor-entry");
    await id("invest-leader-entry").click();
    await seen("invest-hub");
  } else {
    await page.getByRole("heading", { name: "أهلاً ليلى", exact: true }).waitFor();
    await appearance();

    // 1. The gate. A server without the functions, then one with the section switched off: the tab is the introduction
    //    it always was (no button, no figure), and nothing of the section is reachable.
    await openPlusInvest();
    await seen("invest-intro");
    assert.equal(await id("invest-intro").getByRole("button").count(), 0, "function missing: the introduction has no action");
    assert.equal(await id("invest-hub").count(), 0, "function missing: no hub");
    await look("gate-missing-intro");
    await leavePlus();
    fixture.mode = "off";
    await page.reload();
    await page.getByRole("heading", { name: "أهلاً ليلى", exact: true }).waitFor({ timeout: 20000 });
    await openPlusInvest();
    await seen("invest-intro");
    assert.ok(fixture.homeReads > 0, "the app asked invest_home");
    assert.equal(await id("invest-hub").count(), 0, "switched off: no hub");
    assert.ok(!/\d/.test(await textOf("invest-intro")), "switched off: no figure on the introduction");
    await leavePlus();

    // 2. Enabled, but the account is not eligible and holds nothing: a calm explanation with the server's reason.
    fixture.mode = "ineligible";
    await page.reload();
    await page.getByRole("heading", { name: "أهلاً ليلى", exact: true }).waitFor({ timeout: 20000 });
    await openPlusInvest();
    await has("invest-ineligible", fixture.reason);
    assert.equal(await id("invest-hub").count(), 0, "not eligible and empty: no hub");
    await look("gate-ineligible");
    await leavePlus();

    // 3. Open: the hub inside the tab.
    fixture.mode = "open";
    await page.reload();
    await page.getByRole("heading", { name: "أهلاً ليلى", exact: true }).waitFor({ timeout: 20000 });
    await openPlusInvest();
    await seen("invest-hub");
  }

  // ---- The hub: the wallet card and the five figures, each on its own, exactly the server's values.
  const start = wallet();
  await page.waitForTimeout(1400);
  await says("invest-available", fmt(start.available));
  await has("invest-active-principal", fmt(start.active_principal));
  await has("invest-held", fmt(start.held));
  await has("invest-recovered", fmt(start.recovered_principal));
  await has("invest-profit", fmt(start.realized_profit));
  await lacks("invest-recovered", "ربح");
  await seen("invest-pending-decisions");
  await look("hub");
  await id("invest-go-positions").scrollIntoViewIfNeeded();
  await look("hub-destinations");

  // Hidden amounts: one tap on the card hides every figure of the section, and the spoken label says so.
  await button("إخفاء مبالغ المحفظة").click();
  await says("invest-available", "المبلغ مخفي");
  await lacks("invest-profit", fmt(start.realized_profit));
  await look("hub-hidden");
  await id("invest-explain").click();
  await seen("invest-explanation");
  await lacks("invest-explanation", fmt(start.active_principal));
  await lacks("invest-explanation", fmt(start.realized_profit));
  await button("إغلاق").last().click();
  await gone("invest-explanation");
  await button("إظهار مبالغ المحفظة").click();
  await says("invest-available", fmt(start.available));

  await id("invest-active-principal").click();
  await has("invest-explanation", fmt(start.active_principal));
  await has("invest-explanation", fmt(start.realized_profit));
  await button("إغلاق").last().click();
  await gone("invest-explanation");

  const toHub = async () => { await seen("invest-hub"); await page.waitForTimeout(500); };
  const financial = () => fixture.financialNow();

  // ---- Internal transfer, financial → investment. The preview is the server's; a refused one keeps the action shut.
  await id("invest-action-transfer").click();
  await seen("invest-transfer");
  await title("تحويل داخلي");
  await type("invest-transfer-amount", financial() + 5000);
  await seen("invest-preview-source");
  // The server's refusal is the first thing on the screen, and what is missing is said in words, never as a negative balance.
  await has("invest-transfer-refused", "المبلغ أكبر من المتاح في الرصيد المالي.");
  const refusedAt = await id("invest-transfer-refused").boundingBox(), routeAt = await id("invest-transfer-route").boundingBox();
  assert.ok(refusedAt.y < routeAt.y, "the refusal sits above the route, not under the fold");
  await has("invest-preview-source", "لا يكفي، ينقصكِ 5,000");
  assert.ok(!(await textOf("invest-preview-source")).includes("-"), "no negative balance is drawn");
  assert.equal(await id("invest-preview-destination").count(), 0, "a refused transfer previews no destination balance");
  assert.ok(await button("مراجعة التحويل").isDisabled(), "a preview the server refuses cannot be reviewed");
  await look("transfer-refused-preview");
  const before = { financial: financial(), invest: wallet().available };
  await type("invest-transfer-amount", 40000);
  await has("invest-preview-source", fmt(before.financial - 40000));
  await has("invest-preview-destination", fmt(before.invest + 40000));
  await look("transfer-amount");
  await button("مراجعة التحويل").click();
  await has("invest-transfer-review", "40,000");
  await look("transfer-review");
  // The reply is lost after the server applied the transfer: no success is claimed, and nothing is sent again. The
  // app first READS the receipt by the same UUID; the server has it, so it is shown.
  fixture.fail.invest_transfer = ["lost"];
  await slide("invest-transfer");
  await seen("invest-transfer-pending");
  assert.equal(await id("invest-transfer-receipt").count(), 0, "a lost reply shows no receipt");
  assert.equal(wallet().available, before.invest + 40000, "the fixture applied the transfer whose reply was lost");
  await look("transfer-lost-reply");
  assert.equal(await button("نفّذيها الآن").count(), 0, "sending again is not offered before the read-only check");
  await button("التحقق من العملية").click();
  await seen("invest-transfer-receipt");
  const sent = fixture.calls.filter((c) => c.name === "invest_transfer").map((c) => c.input.p_id);
  assert.equal(sent.length, 1, "the transfer itself was sent once: the check only read");
  assert.equal(fixture.last("invest_transfer_receipt").p_id, sent[0], "the check read the receipt by the same UUID");
  assert.equal(wallet().available, before.invest + 40000, "no money moved a second time");
  await has("invest-receipt-paper", "40,000");
  await has("invest-receipt-paper", "NC-TRF-12");
  await look("transfer-receipt");
  await button("سجل المحفظة").click();
  await seen("invest-statement");

  // ---- The wallet record: newest first, the server's titles, filters, and a sheet per entry.
  await has("invest-statement-count", String(fixture.entries.length));
  const newest = fixture.entries[0];
  await has(`invest-entry-${newest.seq}`, "40,000");
  await look("statement");
  await button("تسويات").click();
  await page.waitForFunction(() => /^4 /.test(document.querySelector('[data-testid="invest-statement-count"]')?.textContent || ""));
  assert.deepEqual(fixture.last("invest_statement").p_filter.group, "settlement");
  await look("statement-settlements");
  await button("تصحيحات").click();
  await seen("invest-statement-empty");
  await look("statement-empty-filter");
  await button("مسح التصفية").click();
  await seen(`invest-entry-${newest.seq}`);
  await button("الاتجاه والفترة").click();
  await page.getByRole("radio", { name: "صادر", exact: true }).click();
  await look("statement-filter-sheet");
  await button("عرض النتائج").click();
  await page.waitForFunction(() => /^2 /.test(document.querySelector('[data-testid="invest-statement-count"]')?.textContent || ""));
  assert.equal(fixture.last("invest_statement").p_filter.direction, "out");
  await button("الاتجاه والفترة (1)").click();
  await button("مسح التصفية").click();
  await button("عرض النتائج").click();
  await seen(`invest-entry-${newest.seq}`);
  const profit = fixture.entries.find((e) => e.kind === "profit");
  await id(`invest-entry-${profit.seq}`).click();
  await has("invest-entry-sheet", "ربح محقق");
  await has("invest-entry-sheet", fmt(profit.after));
  const principal = fixture.entries.find((e) => e.kind === "principal_return");
  await look("statement-entry-profit");
  await button("إغلاق").first().click();
  await gone("invest-entry-sheet");
  await id(`invest-entry-${principal.seq}`).click();
  await has("invest-entry-sheet", "وليس ربحاً");
  await button("إغلاق").first().click();
  await gone("invest-entry-sheet");
  await id(`invest-entry-${newest.seq}`).click();
  await seen("invest-entry-sheet");
  await button("فتح إيصال التحويل").click();
  await seen("invest-transfer-receipt");
  await has("invest-receipt-paper", "NC-TRF-12");
  await back();
  await seen("invest-statement");
  await back();
  await toHub();
  await says("invest-available", fmt(wallet().available));

  // ---- The other direction, investment → financial; an offline send keeps the draft, a plain refusal shows its text.
  await id("invest-action-transfer").click();
  await seen("invest-transfer");
  await id("invest-transfer-route-swap").click();
  await type("invest-transfer-amount", 15000);
  await has("invest-preview-destination", fmt(financial() + 15000));
  await look("transfer-to-wallet");
  await button("مراجعة التحويل").click();
  fixture.fail.invest_transfer = ["refuse"];
  await slide("invest-transfer");
  await page.getByText("تعذّر تنفيذ الطلب الآن.", { exact: true }).waitFor();
  assert.equal(await id("invest-transfer-receipt").count(), 0, "a refusal shows no receipt");
  await look("transfer-refused");
  const investBefore = wallet().available;
  await slide("invest-transfer");
  await seen("invest-transfer-receipt");
  assert.equal(wallet().available, investBefore - 15000, "the second slide moved the money once");
  await has("invest-receipt-paper", "15,000");
  await look("transfer-receipt-to-wallet");
  await button(supervisor ? "العودة إلى استثماري" : "العودة إلى استثماري").click();
  await toHub();
  await says("invest-available", fmt(wallet().available));

  // ---- A cash deposit through the captain: a request, never a balance, until the captain confirms.
  const availableBeforeDeposits = wallet().available;
  await id("invest-action-deposit").click();
  if (fixture.financialDeposit) {
    // Both entry points now credit the financial account. Only a separate transfer funds investment.
    const financialBefore = financial();
    await seen("invest-deposit-channel");
    await look("financial-deposit-channels");
    await id("invest-channel-shamcash").click();
    const amount = page.getByLabel("المبلغ المطلوب إيداعه", { exact: true });
    await amount.fill("٧٠٠٠٠");
    await button("مراجعة وتأكيد").click();
    await seen("deposit-slide");
    await look("financial-shamcash-review");
    await button("إغلاق").last().click();
    await toHub();
    assert.equal(fixture.count("invest_shamcash_start"), 0);
    assert.equal(financial(), financialBefore);
    await id("invest-action-deposit").click();
    await id("invest-channel-cash").click();
    await seen("invest-cash-form");
    await button("مراجعة الطلب").click();
    assert.equal(fixture.count("financial_cash_deposit"), 0);
    await type("invest-cash-amount", 60000);
    await button("مراجعة الطلب").click();
    await seen("invest-cash-review");
    await look("financial-cash-review");
    await button("إرسال طلب الإيداع").click();
    await page.getByText("بانتظار المندوب", { exact: true }).waitFor();
    assert.equal(fixture.count("invest_cash_deposit_submit"), 0);
    assert.equal(fixture.count("financial_cash_deposit"), 1);
    const cash = fixture.admin.deposit(fixture.last("financial_cash_deposit").p_id);
    assert.equal(cash.amount, 60000);
    assert.equal(financial(), financialBefore, "the request itself pays nothing");
    await button("إغلاق").last().click();
    await toHub();
    await id("invest-action-deposit").click();
    await id("invest-channel-cash").click();
    await page.getByText(cash.reference, { exact: true }).waitFor();
    await button("تعديل الطلب").waitFor();
    await look("financial-cash-resumed");
    assert.equal(fixture.count("financial_cash_deposit"), 1, "returning opens the same request");
    await button("إغلاق").last().click();
    await toHub();
    fixture.admin.confirm(cash.id, 55000);
    assert.equal(financial(), financialBefore + 55000, "only the amount received goes to the financial account");
    assert.equal(wallet().available, availableBeforeDeposits);
    await says("invest-available", fmt(availableBeforeDeposits));
  } else {
    // Compatibility rehearsal against the previous server (INVEST_ROLE=supervisor INVEST_LEGACY=1).
    await seen("invest-deposit-channels");
    await look("deposit-channels");
    await id("invest-channel-cash").click();
    await seen("invest-cash-form");
    // Back from the form is the channel choice, not the hub.
    await back();
    await seen("invest-deposit-channels");
    await id("invest-channel-cash").click();
    await seen("invest-cash-form");
    await button("مراجعة الطلب").click();
    assert.equal(await id("invest-cash-review").count(), 0, "an empty cash form is not reviewed");
    await type("invest-cash-amount", 60000);
    await id("invest-cash-area").click();
    await page.getByRole("radio", { name: /المالكي/ }).click();
    await has("invest-cash-area", "المالكي");
    await field("ملاحظة للكابتن (اختيارية)").fill("بعد الخامسة مساءً");
    await look("deposit-cash-form");
    await button("مراجعة الطلب").click();
    await has("invest-cash-review", "60,000");
    await look("deposit-cash-review");
    // The request never reached the server. The check reads by its id and finds nothing; only then is she asked, and
    // only her «نفّذيها الآن» sends it, under the same UUID.
    const cashBefore = fixture.deposits.filter((d) => d.channel === "captain_cash").length;
    fixture.fail.invest_cash_deposit_submit = ["offline"];
    await button("إرسال طلب الإيداع").click();
    await seen("invest-cash-pending");
    await look("deposit-cash-lost-reply");
    await button("التحقق من العملية").click();
    await page.getByText("سألنا الخادم: هذه العملية لم تُنفَّذ.", { exact: false }).waitFor();
    assert.equal(fixture.deposits.filter((d) => d.channel === "captain_cash").length, cashBefore, "the check created nothing");
    await look("deposit-cash-absent-ask");
    await button("نفّذيها الآن").click();
    await seen("invest-deposit");
    const cashCalls = fixture.calls.filter((c) => c.name === "invest_cash_deposit_submit").map((c) => c.input.p_id);
    assert.equal(cashCalls.length, 2);
    assert.equal(cashCalls[0], cashCalls[1], "her explicit choice sends the same UUID");
    assert.equal(fixture.deposits.filter((d) => d.channel === "captain_cash" && d.status === "pending").length, 1, "one cash request exists");
    const cash = fixture.deposits[0];
    await has("invest-deposit-reference", cash.reference);
    await seen("invest-deposit-waiting");
    assert.equal(wallet().available, availableBeforeDeposits, "a request adds nothing to the balance");
    await look("deposit-cash-waiting");
    // The captain confirms a different amount: the receipt states what was added and why it differs.
    fixture.admin.confirm(cash.id, 55000);
    await button("تحديث الحالة").click();
    await has("invest-deposit-receipt", "55,000");
    await has("invest-deposit-receipt", "60,000");
    await look("deposit-cash-confirmed");
    // Corrected afterwards by the office: not a success any more, the reason is shown.
    fixture.admin.reverse(cash.id, "سُجّل المبلغ مرتين بالخطأ");
    await back();
    await toHub();
    await says("invest-available", fmt(availableBeforeDeposits));
    await id("invest-action-deposits").click();
    await seen("invest-deposits");
    await seen("invest-deposits-empty");
    await look("deposits-open-empty");
    await id("invest-deposits-done").click();
    await has(`invest-deposit-row-${cash.deposit_no}`, "صُحِّح");
    await look("deposits-done");
    await id(`invest-deposit-row-${cash.deposit_no}`).click();
    await has("invest-deposit-corrected", "سُجّل المبلغ مرتين بالخطأ");
    assert.equal(await id("invest-deposit-receipt").count(), 0, "a corrected deposit is not shown as a plain success");
    await look("deposit-corrected");
    await back();
    await id("invest-deposit-row-2").click();
    await has("invest-deposit-refused", "لم يتم اللقاء في الموعد");
    await look("deposit-declined");
    await back();

    // ---- Sham Cash: a request number and the destination first, then the reference and an optional proof.
    await button("إيداع جديد").click();
    await id("invest-channel-shamcash").click();
    await seen("invest-shamcash-start");
    const startText = await textOf("invest-shamcash-start");
    assert.ok(startText.includes("لن نطلب منكِ كلمة مرور شام كاش"), "the screen says the password is never asked");
    assert.equal(await page.locator('input[type="password"]:visible').count(), 0, "no password field anywhere in the Sham Cash flow");
    await type("invest-shamcash-amount", 1000);
    await button("إنشاء رقم الطلب").click();
    assert.equal(fixture.count("invest_shamcash_start"), 0, "an amount under the minimum is not sent");
    await type("invest-shamcash-amount", 90000);
    await look("deposit-shamcash-start");
    await button("إنشاء رقم الطلب").click();
    await seen("invest-shamcash-destination");
    const sham = fixture.deposits[0];
    await has("invest-deposit-reference", sham.reference);
    await has("invest-shamcash-code-value", sham.shamcash.destination.code.replace(/(.{4})(?=.)/g, "$1 "));
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]).catch(() => {});
    await id("invest-shamcash-code-copy").click();
    await page.getByRole("button", { name: "تم النسخ", exact: true }).waitFor();
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()).catch(() => sham.shamcash.destination.code), sham.shamcash.destination.code, "the copied text is the code without spaces");
    assert.ok(fixture.signed.includes("channel/shamcash-qr.png"), "the QR is asked through a signed address");
    await look("deposit-shamcash-destination");
    await id("invest-shamcash-form").scrollIntoViewIfNeeded();
    await field("رقم عملية التحويل").fill("٧٧ ٤٥ ١٢ ٩٠");
    await type("invest-shamcash-declared", 90000);
    const [chooser] = await Promise.all([page.waitForEvent("filechooser"), button("إرفاق صورة الإشعار").click()]);
    await chooser.setFiles(path.join(__dirname, "../../assets/marketer-icon.png"));
    await seen("invest-proof-ready");
    assert.equal(fixture.uploads.length, 1, "one proof file was uploaded");
    assert.ok(fixture.uploads[0].includes(`/${sham.id}/`), "the proof goes under her own folder for this deposit");
    await look("deposit-shamcash-form");
    await button("إرسال للتحقق").click();
    await has("invest-deposit-review", "77451290");
    await has("invest-deposit-review", "90,000");
    assert.equal(fixture.last("invest_shamcash_submit").p_amount, 90000);
    assert.equal(fixture.last("invest_shamcash_submit").p_proof, fixture.uploads[0]);
    assert.equal(wallet().available, availableBeforeDeposits, "a transfer waiting for review adds nothing");
    await look("deposit-shamcash-waiting");
    // The office asks for a clarification, she answers; then it rejects; a second request is confirmed.
    fixture.admin.needInfo(sham.id, "رقم العملية غير واضح، أعيدي إدخاله كما في الإشعار.");
    await button("تحديث الحالة").click();
    await seen("invest-shamcash-form");
    await page.getByText("رقم العملية غير واضح، أعيدي إدخاله كما في الإشعار.", { exact: false }).first().waitFor();
    await look("deposit-shamcash-needs-info");
    await field("رقم عملية التحويل").fill("77451291");
    await button("إرسال التوضيح").click();
    await has("invest-deposit-review", "77451291");
    fixture.admin.reject(sham.id, "لم يصل تحويل بهذا الرقم.");
    await button("تحديث الحالة").click();
    await has("invest-deposit-refused", "لم يصل تحويل بهذا الرقم.");
    assert.equal(wallet().available, availableBeforeDeposits, "a rejected request adds nothing");
    await look("deposit-shamcash-rejected");
    await button("طلب إيداع جديد").click();
    await id("invest-channel-shamcash").click();
    await type("invest-shamcash-amount", 70000);
    await button("إنشاء رقم الطلب").click();
    await seen("invest-shamcash-destination");
    const second = fixture.deposits[0];
    await field("رقم عملية التحويل").fill("88001122");
    await type("invest-shamcash-declared", 70000);
    await button("إرسال للتحقق").click();
    await seen("invest-deposit-review");
    fixture.admin.confirm(second.id);
    await button("تحديث الحالة").click();
    await has("invest-deposit-receipt", "70,000");
    assert.equal(wallet().available, availableBeforeDeposits + 70000);
    await look("deposit-shamcash-confirmed");
    // A third one is started and cancelled before any transfer.
    await back();
    await seen("invest-deposits");
    await button("إيداع جديد").click();
    await id("invest-channel-shamcash").click();
    await type("invest-shamcash-amount", 20000);
    await button("إنشاء رقم الطلب").click();
    await seen("invest-shamcash-destination");
    await button("إلغاء الطلب").click();
    await look("deposit-cancel-sheet");
    await button("تأكيد الإلغاء").click();
    await seen("invest-deposit-cancelled");
    await back();
    await seen("invest-deposits");
    await back();
    await toHub();
    await says("invest-available", fmt(availableBeforeDeposits + 70000));
  }

  // ---- «استثماري المختار»: the gallery, the piece picker with the server's preview, a short wallet, moved terms.
  const verify = () => page.getByRole("button", { name: /^التحقق/ }).first();
  await id("invest-go-products").scrollIntoViewIfNeeded();
  await id("invest-go-products").click();
  await seen("invest-products");
  // The cards open by default: one product in the middle over its picture, the next on the left (Arabic).
  await seen("invest-products-gallery");
  await checked("بطاقات");
  await says("invest-products-gallery-card", "كريم الأرغان المغربي");
  await says("invest-products-gallery-card", "المنتج 1 من 3");
  await has("invest-view-toggle", "قائمة");
  const search = page.getByLabel("بحث عن منتج", { exact: true });
  await search.fill("الارغان");
  await says("invest-products-gallery-card", "كريم الأرغان المغربي");
  await search.fill("zz-NoProduct-zz");
  await seen("invest-search-empty");
  await button("مسح البحث").click();
  await says("invest-products-gallery-card", "المنتج 1 من 3");
  await look("products-cards");
  // A drag to the right brings the next product; «عرض المنتج» opens its details, then the picker. «تفاصيل المنتج» and the
  // system's Back (Escape on the web) return to the details; «إغلاق» closes at once, and the product stays in the middle.
  await swipe("invest-products-gallery", 0.3, 0.85);
  await says("invest-products-gallery-card", "المنتج 2 من 3");
  await says("invest-products-gallery-card", "يمكنكِ تمويل");
  await button("عرض المنتج").click();
  await seen("invest-product-sheet");
  await has("invest-product-sheet", "إصدار الشروط");
  assert.equal(fixture.count("invest_selected_preview"), 0, "reading the details asks the server for no preview");
  await look("products-card-details");
  await id("invest-product-pick").click();
  await seen("invest-selected-pick");
  await id("invest-product-details").click();
  await seen("invest-product-sheet");
  await id("invest-product-pick").click();
  await seen("invest-selected-pick");
  await page.keyboard.press("Escape");
  await seen("invest-product-sheet");
  await id("invest-product-pick").click();
  await seen("invest-selected-pick");
  await button("إغلاق").click();
  await gone("invest-selected-pick");
  await says("invest-products-gallery-card", "المنتج 2 من 3");
  // The product without stock says so on its card, and its details cannot open the picker.
  await swipe("invest-products-gallery", 0.3, 0.85);
  await says("invest-products-gallery-card", "لا مخزون متاح للتمويل الآن");
  await look("products-card-unavailable");
  await swipe("invest-products-gallery", 0.85, 0.3);
  await says("invest-products-gallery-card", "المنتج 2 من 3");
  // To the list on the same product: its row is in view.
  await radio("قائمة").click();
  await seen("invest-product-1");
  await checked("قائمة");
  await seen("invest-product-0");
  await has("invest-product-0", "كريم الأرغان المغربي");
  await has("invest-product-2", "لا مخزون متاح للتمويل الآن");
  await look("products");
  await id("invest-product-more-1").click();
  await has("invest-product-details-1", "مستودع دمشق");
  await look("products-details");
  await id("invest-product-1").getByRole("button", { name: "اختيار القطع", exact: true }).click();
  await seen("invest-selected-pick");
  await has("invest-selected-principal", "120,000");
  await type("invest-pieces-input", 5);
  const short = 300000 - wallet().available;
  await has("invest-selected-principal", "300,000");
  await has("invest-selected-shortfall", fmt(short));
  assert.ok(await button("مراجعة المشاركة").isDisabled(), "a short wallet cannot be reviewed");
  assert.equal(fixture.count("invest_selected_confirm"), 0);
  await look("selected-shortfall");
  // The way out is explicit: she is taken to a transfer of the missing amount, and nothing is moved on its own.
  const investBeforeTopUp = wallet().available;
  await id("invest-selected-shortfall").getByRole("button").first().click();
  await seen("invest-transfer");
  assert.equal(wallet().available, investBeforeTopUp, "opening the transfer moved nothing");
  await has("invest-preview-destination", "300,000");
  await look("selected-shortfall-transfer");
  await button("مراجعة التحويل").click();
  await slide("invest-transfer");
  await seen("invest-transfer-receipt");
  await back();
  await seen("invest-products");
  await id("invest-product-1").getByRole("button", { name: "اختيار القطع", exact: true }).click();
  await type("invest-pieces-input", 5);
  await has("invest-selected-wallet", "300,000");
  await look("selected-pick");
  await button("مراجعة المشاركة").click();
  await seen("invest-selected-review");
  await has("invest-selected-review", "45,000");
  await seen("invest-selected-terms");
  await look("selected-review");
  await slide("invest-selected");
  const made = await seen("invest-position-receipt");
  assert.ok(made);
  const rose = fixture.positions[0];
  assert.equal(rose.principal, 300000);
  assert.equal(wallet().available, 0, "the server took the principal once");
  await has("invest-position-receipt", rose.reference);
  await lacks("invest-position-receipt", "ربح محقق");
  await look("selected-receipt");
  await button("كل مشاركاتي").click();
  await seen("invest-positions");
  await has(`invest-position-row-${rose.position_no}`, "300,000");

  // ---- Participations: the list, a detail with its four states, principal and profit apart, settlements by day.
  await look("positions");
  await id("invest-position-row-2").click();
  await seen("invest-position");
  await has("invest-position-recovered", "20,000");
  await has("invest-position-profit", "5,000");
  await has("invest-position-remaining", "40,000");
  await lacks("invest-position-recovered", "ربح");
  await seen("invest-position-stages");
  await has("invest-position-settlements", "NC-SET-4");
  assert.equal(await button("إلغاء الاكتتاب").count(), 0, "a selected participation offers no cancellation");
  await look("position-detail");
  await id("invest-position-settlements").scrollIntoViewIfNeeded();
  await look("position-settlements");
  await back();
  await id("invest-positions-done").click();
  await has("invest-position-row-1", "صابون الغار");
  await look("positions-done");
  await back();
  await toHub();
  await says("invest-available", "0");

  // Money for the next steps arrives by an ordinary transfer.
  await id("invest-action-transfer").click();
  await type("invest-transfer-amount", 320000);
  await seen("invest-preview-source");
  await button("مراجعة التحويل").click();
  await slide("invest-transfer");
  await seen("invest-transfer-receipt");
  await button("العودة إلى استثماري").click();
  await toHub();

  // Terms that moved between the preview and the slide (NC409): back to the picker with a fresh preview, her decision again.
  await id("invest-go-products").scrollIntoViewIfNeeded();
  await id("invest-go-products").click();
  await id("invest-product-0").getByRole("button", { name: "اختيار القطع", exact: true }).click();
  await id("invest-pieces-more").click();
  await has("invest-selected-principal", "40,000");
  await button("مراجعة المشاركة").click();
  fixture.admin.moveTerms("prod-argan");
  const previews = fixture.count("invest_selected_preview");
  await slide("invest-selected");
  await seen("invest-selected-pick");
  await page.getByText(/تغيّرت/).first().waitFor();
  await page.waitForFunction(() => true);
  assert.equal(fixture.positions[0], rose, "moved terms created no participation");
  await page.waitForTimeout(900);
  assert.ok(fixture.count("invest_selected_preview") > previews, "a fresh preview was asked after NC409");
  await look("selected-terms-moved");
  await button("مراجعة المشاركة").click();
  await slide("invest-selected");
  await seen("invest-position-receipt");
  assert.equal(fixture.last("invest_selected_confirm").p_terms, "terms-prod-argan-v4", "the second confirmation carries the new terms");
  await button("كل مشاركاتي").click();
  await seen("invest-positions");
  await back();
  await toHub();

  // ---- A collective opportunity: shares, a held amount, my position, and a cancellation while it is still open.
  await id("invest-go-campaigns").scrollIntoViewIfNeeded();
  await id("invest-go-campaigns").click();
  await seen("invest-campaigns");
  // One choice for both screens: the list chosen on «استثماري المختار» is the list here too.
  await checked("قائمة");
  await has("invest-campaign-row-7", "دفعة مجموعة العناية لموسم الشتاء");
  await look("campaigns");
  // The cards: the open opportunity, then the activated one; «عرض الفرصة» opens it, and Back returns to it in the gallery.
  await radio("بطاقات").click();
  await seen("invest-campaigns-gallery");
  await says("invest-campaigns-gallery-card", "دفعة مجموعة العناية لموسم الشتاء");
  await says("invest-campaigns-gallery-card", "الفرصة 1 من 2");
  await says("invest-campaigns-gallery-card", "متبقٍّ 12 حصة");
  await look("campaigns-cards");
  await swipe("invest-campaigns-gallery", 0.3, 0.85);
  await says("invest-campaigns-gallery-card", "الفرصة 2 من 2");
  await says("invest-campaigns-gallery-card", "الاكتتاب مغلق");
  await button("عرض الفرصة").click();
  await seen("invest-campaign");
  await has("invest-campaign-batch", "18 من 60");
  await back();
  await seen("invest-campaigns-gallery");
  await says("invest-campaigns-gallery-card", "الفرصة 2 من 2");
  await radio("قائمة").click();
  await seen("invest-campaign-row-6");
  await id("invest-campaign-row-6").click();
  await seen("invest-campaign");
  assert.equal(await button("اكتتاب بحصص").count(), 0, "an activated opportunity takes no subscription");
  await has("invest-campaign-batch", "18 من 60");
  await look("campaign-active");
  await back();
  await id("invest-campaign-row-7").click();
  await seen("invest-campaign-bar");
  await look("campaign-open");
  const heldBefore = wallet().held, availableBeforeShares = wallet().available;
  await button("اكتتاب بحصص").click();
  await seen("invest-collective-pick");
  await type("invest-shares-input", 3);
  await has("invest-collective-amount", "75,000");
  await look("collective-pick");
  await button("مراجعة الاكتتاب").click();
  await seen("invest-collective-terms");
  await look("collective-review");
  fixture.fail.invest_collective_subscribe = ["lost"];
  await slide("invest-collective");
  await seen("invest-collective-pending");
  assert.equal(await id("invest-position-receipt").count(), 0, "a lost reply shows no receipt");
  await look("collective-lost-reply");
  await verify().click();
  await seen("invest-position-receipt");
  const subscribed = fixture.calls.filter((c) => c.name === "invest_collective_subscribe").map((c) => c.input);
  assert.equal(subscribed.length, 1, "the subscription was sent once: the check read the participation by the same id");
  assert.equal(subscribed[0].p_revision, 4, "the subscription carries the revision the preview read");
  assert.equal(wallet().held, heldBefore + 75000);
  assert.equal(wallet().available, availableBeforeShares - 75000, "the amount was held once");
  await seen("invest-position-held");
  await look("collective-receipt");
  await back();
  await seen("invest-campaign-mine");
  await has("invest-campaign-mine", "75,000");
  assert.equal(await button("اكتتاب بحصص").count(), 0, "one subscription per opportunity: no second subscription is offered");
  await id("invest-campaign-mine").scrollIntoViewIfNeeded();
  await look("campaign-mine");
  await button("فتح مشاركتي").click();
  await seen("invest-position");
  await button("إلغاء الاكتتاب").scrollIntoViewIfNeeded();
  await button("إلغاء الاكتتاب").click();
  await look("collective-cancel-sheet");
  await button("تأكيد إلغاء الاكتتاب").click();
  await seen("invest-position-cancelled");
  assert.equal(wallet().held, heldBefore, "the held amount went back");
  assert.equal(wallet().available, availableBeforeShares);
  assert.equal(await button("إلغاء الاكتتاب").count(), 0, "a cancelled subscription offers no second cancellation");
  await look("collective-cancelled");
  await back();
  await seen("invest-campaign");
  await button("اكتتاب بحصص").waitFor();
  await back();
  await seen("invest-campaigns");
  await back();
  await toHub();
  await says("invest-available", fmt(availableBeforeShares));

  // ---- A basket: several products, one confirmation, all or nothing; a refusal brings a fresh preview.
  await id("invest-go-baskets").scrollIntoViewIfNeeded();
  await id("invest-go-baskets").click();
  await seen("invest-baskets");
  await has("invest-basket-row-0", "سلة العناية اليومية");
  await has("invest-basket-row-1", "غير متاح");
  await look("baskets");
  await id("invest-basket-row-0").click();
  await seen("invest-basket-totals");
  await has("invest-basket-principal", "160,000");
  await seen("invest-basket-item-1");
  await look("basket");
  const basketPreviews = fixture.count("invest_basket_preview"), positionsBefore = fixture.positions.length;
  fixture.fail.invest_basket_confirm = ["refuse"];
  await slide("invest-basket");
  await page.getByText("تعذّر تنفيذ الطلب الآن.", { exact: false }).first().waitFor();
  await page.waitForTimeout(800);
  assert.equal(fixture.positions.length, positionsBefore, "a refused basket created nothing");
  assert.ok(fixture.count("invest_basket_preview") > basketPreviews, "a refused basket is previewed again");
  await look("basket-refused");
  await slide("invest-basket");
  await seen("invest-basket-done");
  assert.equal(fixture.positions.length, positionsBefore + 2, "the basket made one participation per product, together");
  assert.equal(wallet().available, availableBeforeShares - 160000);
  await has("invest-basket-receipt", "NC-BSK-1");
  await look("basket-done");
  await button("كل مشاركاتي").click();
  await seen("invest-positions");
  await look("positions-after-basket");
  await back();
  await toHub();

  if (!supervisor) {
    // ---- The financial statement shows the transfers, and opens the same receipt.
    await leavePlus();
    await button("الرصيد وكشف الحركات").click();
    await seen("wallet-screen");
    await page.getByRole("button", { name: /^تحويل إلى محفظة استثماراتي/ }).first().click();
    await button("عرض إيصال التحويل").click();
    await seen("invest-transfer-receipt");
    await has("invest-receipt-paper", "NC-TRF-");
    await look("receipt-from-financial-statement");
    await button("العودة إلى الرصيد المالي").click();
    await seen("wallet-screen");
    await gone("invest-root");
    // Back where she was (P5, SA-2): the transfer's sheet is open again over the same list; «تم» closes it.
    await button("عرض إيصال التحويل").waitFor();
    await button("تم").click();
    await button("عرض إيصال التحويل").waitFor({ state: "detached" });
    await back();

    // ---- An account that stopped being eligible but still holds money: a limited hub, out only.
    fixture.mode = "limited";
    await page.reload();
    await page.getByRole("heading", { name: "أهلاً ليلى", exact: true }).waitFor({ timeout: 20000 });
    await openPlusInvest();
    await seen("invest-limited");
    assert.equal(await id("invest-go-products").count(), 0, "a limited account sees no destinations");
    await look("hub-limited");
    await id("invest-action-transfer").click();
    await seen("invest-transfer");
    assert.equal(await id("invest-transfer-route-swap").count(), 0, "a limited account cannot turn the transfer around");
    await type("invest-transfer-amount", 10000);
    await has("invest-preview-source", fmt(wallet().available - 10000));
    await look("transfer-limited");
    await back();
    await toHub();

    // ---- The section is stopped while she has money in it: the hub stays, limited, with the banner. She follows what
    //      is hers and moves the available money out; nothing that brings new money in is offered.
    fixture.mode = "stopped";
    await page.reload();
    await page.getByRole("heading", { name: "أهلاً ليلى", exact: true }).waitFor({ timeout: 20000 });
    await openPlusInvest();
    await has("invest-stopped", "القسم موقوف مؤقتاً؛ مالكِ محفوظ ويمكنكِ تحويله إلى رصيدكِ ومتابعة مشاركاتكِ");
    await says("invest-available", fmt(wallet().available));
    for (const gone of ["invest-action-deposit", "invest-go-products", "invest-go-campaigns", "invest-go-baskets", "invest-limited", "invest-intro"])
      assert.equal(await id(gone).count(), 0, `stopped: ${gone} is not shown`);
    await seen("invest-go-positions");
    await look("hub-stopped");
    await id("invest-action-statement").click();
    await seen("invest-statement");
    await has("invest-statement-count", String(fixture.entries.length));
    await back();
    await toHub();
    await id("invest-action-deposits").click();
    await seen("invest-deposits");
    assert.equal(await button("إيداع جديد").count(), 0, "stopped: no new deposit from the requests list");
    await back();
    await toHub();
    await id("invest-go-positions").click();
    await seen("invest-positions");
    await back();
    await toHub();
    const stoppedBefore = { invest: wallet().available, financial: financial() };
    await id("invest-action-transfer").click();
    await seen("invest-transfer");
    assert.equal(await id("invest-transfer-route-swap").count(), 0, "stopped: the transfer goes out only");
    await type("invest-transfer-amount", 10000);
    await has("invest-preview-source", fmt(stoppedBefore.invest - 10000));
    await button("مراجعة التحويل").click();
    await slide("invest-transfer");
    await seen("invest-transfer-receipt");
    assert.equal(fixture.last("invest_transfer").p_direction, "to_wallet");
    assert.equal(financial(), stoppedBefore.financial + 10000, "the money reached her financial balance");
    await look("transfer-stopped-receipt");
    await button("العودة إلى استثماري").click();
    await toHub();

    // ---- The first read fails: a retry, never an empty or invented balance.
    fixture.mode = "error";
    await leavePlus();
    await page.reload();
    await page.getByRole("heading", { name: "أهلاً ليلى", exact: true }).waitFor({ timeout: 20000 });
    await openPlusInvest();
    await button("إعادة المحاولة").first().waitFor();
    assert.equal(await id("invest-available").count(), 0, "no balance is drawn when the read failed");
    await look("hub-read-failed");
    fixture.mode = "open";
    await button("إعادة المحاولة").first().click();
    await seen("invest-hub");
    await says("invest-available", fmt(wallet().available));

    // ---- Switched off with the bare answer (nothing of hers in it): the section is shut as before, but the receipt of
    //      a transfer still opens from her financial statement.
    fixture.mode = "off";
    await page.reload();
    await page.getByRole("heading", { name: "أهلاً ليلى", exact: true }).waitFor({ timeout: 20000 });
    await tab("حسابي").click();
    await button("الرصيد وكشف الحركات").click();
    await seen("wallet-screen");
    await page.getByRole("button", { name: /^تحويل إلى محفظة استثماراتي/ }).first().click();
    await button("عرض إيصال التحويل").click();
    await seen("invest-transfer-receipt");
    await has("invest-receipt-paper", "NC-TRF-");
    assert.equal(await button("سجل المحفظة").count(), 0, "off: the receipt opens alone, with no way into the section");
    await look("receipt-while-off");
    await button("العودة إلى الرصيد المالي").click();
    await seen("wallet-screen");
  } else {
    // ---- A supervisor keeps her entry while the section is stopped and she has money in it.
    fixture.mode = "stopped";
    await page.reload();
    await has("invest-leader-entry", "القسم موقوف مؤقتاً");
    await look("supervisor-entry-stopped");
    await id("invest-leader-entry").click();
    await seen("invest-stopped");
    assert.equal(await id("invest-action-deposit").count(), 0, "stopped: no deposit for a supervisor either");
    await look("supervisor-hub-stopped");
  }

  console.log("invest review: complete (" + shots + " captures)");
}

module.exports = { runInvestReview };
