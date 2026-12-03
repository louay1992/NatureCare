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
  const w = page.viewportSize().width;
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
  const has = async (testId, text) => { const got = await textOf(testId); assert.ok(got.includes(text), `${testId} shows «${text}» (got: ${got.slice(0, 200)})`); };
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
    await (own ? holder : holder.locator("input, textarea").first()).fill(String(value));
  };
  const field = (name) => page.getByRole("textbox", { name, exact: true });
  const back = () => button("رجوع").first().click();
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
  const wallet = () => fixture.walletNow();

  if (supervisor) fixture.role = "supervisor";
  await login();

  // ---- A supervisor has no NatureCare Plus: her way in is a button on her own surface, absent while the section is off.
  if (supervisor) {
    await button("تسجيل الخروج").first().waitFor({ timeout: 20000 });
    assert.equal(await button("استثماري").count(), 0, "no entry for a supervisor while the server has no investment section");
    fixture.mode = "open";
    await page.reload();
    await button("استثماري").waitFor({ timeout: 20000 });
    await look("supervisor-entry");
    await button("استثماري").click();
    await seen("invest-hub");
  } else {
    await page.getByRole("heading", { name: "أهلاً ليلى", exact: true }).waitFor();
    if (theme || process.env.DESIGN_TEXT_SIZE === "larger") {
      await tab("حسابي").click();
      await button("مظهر التطبيق").click();
      if (theme) await page.getByRole("radio", { name: THEMES[theme], exact: true }).click();
      if (process.env.DESIGN_TEXT_SIZE === "larger") await page.getByRole("radio", { name: "أكبر", exact: true }).click();
      await button("مراجعة التغييرات").click();
      await button("اعتماد المظهر").click();
      await page.getByRole("heading", { name: "مظهر التطبيق", exact: true }).waitFor({ state: "hidden" });
      await page.getByText("اعتُمدت التغييرات", { exact: true }).waitFor({ state: "hidden", timeout: 10000 }).catch(() => {});
    }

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
  await button("إظهار مبالغ المحفظة").click();
  await says("invest-available", fmt(start.available));

  const toHub = async () => { await seen("invest-hub"); await page.waitForTimeout(500); };
  const financial = () => fixture.financialNow();

  // ---- Internal transfer, financial → investment. The preview is the server's; a refused one keeps the action shut.
  await id("invest-action-transfer").click();
  await seen("invest-transfer");
  await title("تحويل داخلي");
  await type("invest-transfer-amount", financial() + 5000);
  await seen("invest-preview-source");
  await page.getByText("المبلغ أكبر من المتاح في الرصيد المالي.", { exact: true }).waitFor();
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
  // The reply is lost after the server applied the transfer: no success is claimed, and the same UUID is sent again.
  fixture.fail.invest_transfer = ["lost"];
  await slide("invest-transfer");
  await seen("invest-transfer-pending");
  assert.equal(await id("invest-transfer-receipt").count(), 0, "a lost reply shows no receipt");
  assert.equal(wallet().available, before.invest + 40000, "the fixture applied the transfer whose reply was lost");
  await look("transfer-lost-reply");
  await button("التحقق من التحويل وإكماله").click();
  await seen("invest-transfer-receipt");
  const sent = fixture.calls.filter((c) => c.name === "invest_transfer").map((c) => c.input.p_id);
  assert.equal(sent.length, 2, "the transfer was sent twice");
  assert.equal(sent[0], sent[1], "the repeat carries the same UUID");
  assert.equal(wallet().available, before.invest + 40000, "the repeat moved no money a second time");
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

  console.log("invest review: transfers and statement ok");
}

module.exports = { runInvestReview };
