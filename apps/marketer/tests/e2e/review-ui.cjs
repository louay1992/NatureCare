// Focused regression acceptance for the four December 1 UI review requests.
// REVIEW_UI=1 node tests/e2e/web-journey.cjs <web export> <evidence directory>
// Uses the existing synthetic HTTP fixture. This is not Android TalkBack/IME evidence.
const { openAllProducts, openDirectory } = require("./products-entry.cjs");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

// The size on screen once it has stopped changing: a press scales a control down for about 200 ms. It is read with its
// transforms, so a control that stays small is still found small.
async function settledBox(page, control) {
  const deadline = Date.now() + 3000;
  let box = await control.boundingBox();
  for (let same = 0; same < 5;) {
    assert.ok(Date.now() < deadline, "the control stops changing its size");
    await page.waitForTimeout(60);
    const next = await control.boundingBox();
    same = next && box && next.width === box.width && next.height === box.height ? same + 1 : 0;
    box = next;
  }
  return box;
}

async function runUIReview({ page, shot, out }) {
  if (process.env.REVIEW_UI_KIT === "1") return runKitReview({ page, shot, out });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const heading = (name) => page.getByRole("heading", { name, exact: true });
  const report = { scope: "React Native Web, synthetic server responses", viewport: page.viewportSize(),
    reducedMotion: process.env.REDUCED_MOTION === "1", checks: [] };
  const mark = (check) => { report.checks.push(check); console.log("ui-review:", check); };

  await page.getByRole("textbox", { name: "رقم الموبايل", exact: true }).fill("٠٩١٢٣٤٥٦٧٨");
  await page.getByRole("textbox", { name: "كلمة المرور", exact: true }).fill("good");
  await button("تسجيل الدخول").click();
  await heading("أهلاً ليلى").waitFor();
  if (process.env.DESIGN_THEME === "night" || process.env.DESIGN_TEXT_SIZE === "larger") {
    await page.getByRole("tab", { name: "حسابي", exact: true }).click();
    await button("مظهر التطبيق").click();
    if (process.env.DESIGN_THEME === "night") await page.getByRole("radio", { name: "ليلي", exact: true }).click();
    if (process.env.DESIGN_TEXT_SIZE === "larger") await page.getByRole("radio", { name: "أكبر", exact: true }).click();
    await button("مراجعة التغييرات").click();
    await button("اعتماد المظهر").click();
    await heading("مظهر التطبيق").waitFor({ state: "hidden" });
  }
  await page.getByRole("tab", { name: "المنتجات", exact: true }).click();
  await openDirectory(page);
  const group = page.getByRole("radiogroup", { name: "طريقة عرض التصنيفات", exact: true });
  assert.equal(await group.getByRole("radio").count(), 3, "group keeps all child radios accessible");
  for (const name of ["شبكة", "بطاقات", "قائمة"]) {
    const radio = group.getByRole("radio", { name, exact: true });
    await radio.click();
    assert.equal(await radio.isChecked(), true);
    const box = await settledBox(page, radio);
    assert.ok(box.width >= 48 && box.height >= 48, "layout option has a 48dp target");
  }
  await shot("ui-review-01-category-group");
  mark("named radiogroup exposes all three selectable, 48dp radio controls");

  await button("كل المنتجات").click();
  const openQuick = async () => {
    await button("إضافة سريعة: كريم مرطّب").click();
    await heading("الكمية والربح").waitFor();
    await page.waitForTimeout(300);
  };
  await openQuick();
  const helper = button("ساعدني باختيار الربح");
  const arrowCosine = () => helper.evaluate((element) => {
    const arrow = element.lastElementChild;
    return new DOMMatrixReadOnly(getComputedStyle(arrow).transform).a;
  });
  assert.equal(await helper.getAttribute("aria-expanded"), "true");
  await helper.click();
  await page.waitForTimeout(360);
  assert.ok(Math.abs(await arrowCosine() - 1) < 0.02, "collapsed arrow points down");
  await helper.click();
  await page.waitForTimeout(360);
  assert.equal(await helper.getAttribute("aria-expanded"), "true");
  assert.ok(Math.abs(await arrowCosine() + 1) < 0.02, "expanded arrow rotates 180 degrees");
  await shot("ui-review-02-profit-expanded");
  await helper.click();
  await page.waitForTimeout(360);
  assert.equal(await helper.getAttribute("aria-expanded"), "false");
  assert.ok(Math.abs(await arrowCosine() - 1) < 0.02, "collapsed arrow returns to zero");
  mark("profit choices expand/collapse with a 180-degree arrow and matching expanded semantics");

  // A completed close must not fire later and dismiss a newly opened instance.
  await button("إغلاق").click();
  await heading("الكمية والربح").waitFor({ state: "hidden" });
  await openQuick();
  await page.waitForTimeout(350);
  assert.equal(await heading("الكمية والربح").isVisible(), true, "old completion cannot close the next sheet");
  await button("إغلاق").evaluate((element) => { element.click(); element.click(); });
  await heading("الكمية والربح").waitFor({ state: "hidden" });
  mark("normal completion, rapid repeated close and reopen leave no late callback or blocker");

  // Drop animation frames to simulate a UI callback that cannot complete. Timers still run.
  await openQuick();
  await page.evaluate(() => {
    window.__reviewOriginalRAF = window.requestAnimationFrame;
    window.requestAnimationFrame = () => 0;
  });
  try {
    await button("إغلاق").evaluate((element) => element.click());
    await page.waitForTimeout(30);
    const closing = page.getByRole("heading", { name: "الكمية والربح", exact: true, includeHidden: true });
    if (await closing.count()) {
      const pointerEvents = await closing.evaluate((element) => getComputedStyle(element.closest('[aria-modal="true"]')).pointerEvents);
      assert.equal(pointerEvents, "none", "closing overlay ignores input while animation is suspended");
    }
    await page.waitForTimeout(350);
    assert.equal(await closing.count(), 0, "fallback removes the Modal wrapper without animation completion");
  } finally {
    await page.evaluate(() => {
      window.requestAnimationFrame = window.__reviewOriginalRAF;
      delete window.__reviewOriginalRAF;
    });
  }
  await openQuick();
  await button("إغلاق").click();
  await heading("الكمية والربح").waitFor({ state: "hidden" });
  mark("missing animation frames still close within fallback and leave the next sheet operable");

  // Nested native modals must close only their own layer and release the parent controls.
  await page.getByRole("tab", { name: "طلباتي", exact: true }).click();
  await button("تصفية وترتيب").click();
  await heading("تصفية وترتيب الطلبات").waitFor();
  await button("اختاري منطقة التوصيل").click();
  await heading("منطقة التوصيل").waitFor();
  await button("إغلاق").last().click();
  await heading("منطقة التوصيل").waitFor({ state: "hidden" });
  await heading("تصفية وترتيب الطلبات").waitFor();
  await page.waitForTimeout(350);
  await button("اختاري منطقة التوصيل").click();
  await heading("منطقة التوصيل").waitFor();
  await button("إغلاق").last().click();
  await heading("منطقة التوصيل").waitFor({ state: "hidden" });
  await shot("ui-review-03-nested-parent-restored");
  await button("إغلاق").click();
  await heading("تصفية وترتيب الطلبات").waitFor({ state: "hidden" });
  await button("تصفية وترتيب").click();
  await heading("تصفية وترتيب الطلبات").waitFor();
  await button("إغلاق").click();
  await heading("تصفية وترتيب الطلبات").waitFor({ state: "hidden" });
  mark("nested sheet close retains the parent; parent close releases the underlying page");

  fs.writeFileSync(path.join(out, "ui-review-result.json"), JSON.stringify(report, null, 2) + "\n");
}

// The design system's Apple pass (package P0, December 2026), on the web build in Chromium and WebKit:
// REVIEW_UI=1 REVIEW_UI_KIT=1 node tests/e2e/web-journey.cjs <web export> <evidence directory>
// or across engines and sizes: node tests/e2e/apple-matrix.cjs <web export> <evidence directory> REVIEW_UI=1 REVIEW_UI_KIT=1
// Optional: DESIGN_THEME=night, DESIGN_TEXT_SIZE=larger (the default here), REDUCED_MOTION=1.
// Covers: a sign-in failure's danger Banner (an alert, selectable, the kit's text size), the wallet's journey through the
// kit (Skeleton sweeping right to left while a slow statement loads, or still under reduced motion; the warning Banner on a
// failed load at the app's text size; the retry; the empty StatePanel), card shadows drawn with boxShadow, the switch
// mirrored for Arabic, and no haptics on the web (no navigator.vibrate, no hidden <input switch>). Playwright cannot emulate
// a notch (env(safe-area-inset-top) is 0), so the toast inset is proven by design.test.ts and the owner's device.
async function runKitReview({ page, shot, out }) {
  const button = (name) => page.getByRole("button", { name, exact: true });
  const heading = (name) => page.getByRole("heading", { name, exact: true });
  const reduced = process.env.REDUCED_MOTION === "1";
  const larger = (process.env.DESIGN_TEXT_SIZE || "larger") === "larger";
  const report = { scope: "React Native Web, synthetic server responses", engine: page.context().browser().browserType().name(),
    viewport: page.viewportSize(), reducedMotion: reduced, textSize: larger ? "larger" : "normal", checks: [] };
  const mark = (check) => { report.checks.push(check); console.log("kit-review:", check); };
  // Haptics on the web: count every vibration and every hidden switch expo-haptics would add to the page on iPhone.
  await page.evaluate(() => {
    window.__vibrations = 0;
    window.__switchInputs = 0;
    Object.defineProperty(Navigator.prototype, "vibrate", { configurable: true, value() { window.__vibrations++; return true; } });
    new MutationObserver((records) => {
      for (const record of records) for (const node of record.addedNodes) {
        if (node.nodeType === 1 && (node.matches?.("input[switch]") || node.querySelector?.("input[switch]"))) window.__switchInputs++;
      }
    }).observe(document.documentElement, { childList: true, subtree: true });
  });
  // The words of a node and whether a long press or a triple click can select them.
  const selection = (locator) => locator.evaluate((element) => {
    const text = [...element.querySelectorAll("*")].find((node) => node.children.length === 0 && node.textContent.trim().length > 6) ?? element;
    const style = getComputedStyle(text);
    const range = document.createRange();
    range.selectNodeContents(text);
    const chosen = getSelection();
    chosen.removeAllRanges();
    chosen.addRange(range);
    return { userSelect: style.userSelect || style.webkitUserSelect, fontSize: parseFloat(style.fontSize), selected: chosen.toString(),
      role: element.getAttribute("role") };
  });

  // The phones' install invitation (web/InstallInvite.tsx) is covered by web-pwa.cjs: here it is put aside whenever it
  // rises, before the next action («لاحقًا» where offered, otherwise «فهمت»).
  const invite = page.getByTestId(/^install-(later|understood)$/);
  await page.addLocatorHandler(invite.first(), async () => {
    const later = page.getByTestId("install-later");
    await ((await later.isVisible()) ? later : page.getByTestId("install-understood")).click();
    await page.getByTestId("install-understood").waitFor({ state: "hidden" });
  });

  // 1. Sign-in failure: the danger Banner is an alert and its exact words can be copied.
  await page.getByRole("textbox", { name: "رقم الموبايل", exact: true }).fill("٠٩١٢٣٤٥٦٧٨");
  await page.getByRole("textbox", { name: "كلمة المرور", exact: true }).fill("wrong");
  await button("تسجيل الدخول").click();
  const alert = page.getByRole("alert").filter({ hasText: /كلمة المرور|رقم الموبايل|غير صحيح/ }).first();
  await alert.waitFor();
  const signIn = await selection(alert);
  assert.notEqual(signIn.userSelect, "none", "the sign-in error can be selected");
  assert.ok(signIn.selected.length > 6, "the error's words can be selected as a range");
  assert.equal(signIn.fontSize, 14, "the banner keeps its 14 px at the normal text size");
  await shot("kit-01-signin-danger-banner");
  mark(`danger Banner: role alert, user-select ${signIn.userSelect}, ${signIn.fontSize}px, selected «${signIn.selected.slice(0, 24)}…»`);

  // 2. Sign in, then the appearance the review asks for (the largest text by default).
  await page.getByRole("textbox", { name: "كلمة المرور", exact: true }).fill("good");
  await button("تسجيل الدخول").click();
  await heading("أهلاً ليلى").waitFor();
  await page.waitForTimeout(1500);
  if (larger || process.env.DESIGN_THEME === "night") {
    await page.getByRole("tab", { name: "حسابي", exact: true }).click();
    await button("مظهر التطبيق").click();
    if (process.env.DESIGN_THEME === "night") await page.getByRole("radio", { name: "ليلي", exact: true }).click();
    if (larger) await page.getByRole("radio", { name: "أكبر", exact: true }).click();
    await button("مراجعة التغييرات").click();
    await button("اعتماد المظهر").click();
    await heading("مظهر التطبيق").waitFor({ state: "hidden" });
  }

  // 3. Cards draw their shadow with boxShadow (the same depth on every platform), never a legacy shadow.
  const shadows = await page.evaluate(() => [...document.querySelectorAll("div")].map((node) => getComputedStyle(node).boxShadow)
    .filter((value) => value && value !== "none"));
  const night = process.env.DESIGN_THEME === "night";
  assert.ok(shadows.some((value) => night ? /rgba\(0, 0, 0, 0\.32\)/.test(value) : /rgba\(26, 44, 33, 0\.07\)/.test(value)),
    "a kit card's shadow is on the page: " + [...new Set(shadows)].slice(0, 4).join(" | "));
  mark(`card shadow drawn as boxShadow (${[...new Set(shadows)].length} distinct shadows on the home)`);

  // 4. The switch is mirrored for Arabic: on puts the knob on the left of its track (owner item O-1).
  await page.getByRole("tab", { name: "حسابي", exact: true }).click();
  const hide = page.getByRole("switch", { name: "إخفاء المبالغ والأرباح", exact: true });
  await hide.waitFor();
  const knobSide = () => hide.evaluate((element) => {
    const track = element.firstElementChild, knob = track.firstElementChild;
    const t = track.getBoundingClientRect(), k = knob.getBoundingClientRect();
    return { checked: element.getAttribute("aria-checked") === "true", left: k.left + k.width / 2 < t.left + t.width / 2,
      x: k.left + k.width / 2 - t.left };
  });
  // The row in the middle of the screen, clear of the floating Plus capsule, for the owner's before and after.
  await hide.evaluate((element) => element.scrollIntoView({ block: "center" }));
  await page.waitForTimeout(300);
  const rowShot = async (name) => {
    const box = await hide.evaluate((element) => {
      let row = element.parentElement;
      while (row && row.getBoundingClientRect().width < window.innerWidth * 0.8) row = row.parentElement;
      const r = (row ?? element).getBoundingClientRect();
      return { x: r.left, y: r.top, width: r.width, height: r.height };
    });
    console.log("capture:", name);
    await page.screenshot({ path: path.join(out, name + ".png"), clip: { x: Math.max(0, box.x - 8), y: Math.max(0, box.y - 8),
      width: Math.min(page.viewportSize().width, box.width + 16), height: box.height + 16 } });
  };
  const before = await knobSide();
  assert.equal(before.left, before.checked, "off sits on the right, on on the left");
  await rowShot("kit-02a-switch-mirrored-off");
  await hide.click();
  // The knob travels the whole way in steps, no jump (timed, 280 ms); under reduced motion it is there at once.
  const travel = [];
  for (let i = 0; i < 6; i++) { travel.push((await knobSide()).x); await page.waitForTimeout(50); }
  await page.waitForTimeout(reduced ? 80 : 300);
  const after = await knobSide();
  assert.equal(after.checked, !before.checked);
  assert.equal(after.left, after.checked, "the knob travels to the left when it turns on");
  const seen = [before.x, ...travel, after.x];
  for (let i = 1; i < seen.length; i++) assert.ok(seen[i] <= seen[i - 1] + 0.5, "the knob only moves left while turning on: " + seen.join(" "));
  if (!reduced) assert.ok(travel.some((x) => x < before.x - 2 && x > after.x + 2), "a frame between the two ends: " + seen.join(" "));
  await rowShot("kit-02b-switch-mirrored-on");
  await hide.click();
  await page.waitForTimeout(reduced ? 80 : 420);
  assert.equal((await knobSide()).left, false, "back off: the knob returns to the right");
  mark("FlexSwitch mirrored: on = knob left, off = knob right, travel follows the value");

  // 5. The wallet through the kit: a slow statement (Skeleton), a failed one (warning Banner), the retry, then an empty one
  // (the StatePanel). Registered after the journey's own routes, so it wins for the statement only.
  let reads = 0;
  let release;
  await page.route("**/rest/v1/rpc/earnings_my_statement*", async (route) => {
    if (route.request().method() === "OPTIONS") return route.fallback();
    reads++;
    if (reads === 1) {
      await new Promise((resolve) => { release = resolve; });
      return route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ message: "unavailable" }), headers: { "access-control-allow-origin": "*" } });
    }
    return route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" },
      body: JSON.stringify({ balance: 0, held: 0, settings: { enabled: true, min: 100, note: "" }, entries: [], withdrawals: [] }) });
  });
  await button("الرصيد وكشف الحركات").click();
  await heading("رصيدي المالي").waitFor();
  // The kit Skeleton's light sweep: a gradient layer whose translateX moves; none under reduced motion.
  const sweep = () => page.evaluate(() => [...document.querySelectorAll("div")].filter((node) => /linear-gradient/.test(getComputedStyle(node).backgroundImage)
    && /rgba\(255, 255, 255, 0\.55\)/.test(getComputedStyle(node).backgroundImage)).map((node) => new DOMMatrixReadOnly(getComputedStyle(node.parentElement).transform).e));
  const first = await sweep();
  await page.waitForTimeout(260);
  const second = await sweep();
  if (reduced) assert.equal(first.length, 0, "reduced motion: the skeletons stand still, no sweep layer");
  else {
    assert.ok(first.length >= 3, "each of the wallet's three skeletons sweeps: " + first.length);
    assert.ok(first.some((x, i) => second[i] !== undefined && second[i] < x), "the sweep moves right to left");
  }
  await shot("kit-03-wallet-skeleton");
  mark(reduced ? "Skeleton still under reduced motion" : `Skeleton sweeps right to left on ${first.length} blocks`);
  assert.ok(release, "the wallet asked for its statement afresh"); release();
  const warning = page.getByText("تعذّر تحميل آخر حركات الرصيد.", { exact: true });
  await warning.waitFor();
  const failed = await selection(warning.locator(".."));
  assert.notEqual(failed.userSelect, "none", "the warning can be selected");
  assert.equal(failed.fontSize, larger ? Math.round(14 * 1.24) : 14, "the banner follows the app's text size");
  await warning.scrollIntoViewIfNeeded();
  await shot("kit-04-wallet-warning-banner" + (larger ? "-larger-text" : ""));
  mark(`warning Banner: user-select ${failed.userSelect}, ${failed.fontSize}px at text size ${larger ? "أكبر" : "عادي"}`);
  await page.getByRole("button", { name: "إعادة المحاولة", exact: true }).click();
  const empty = page.getByRole("heading", { name: "لا توجد حركات", exact: true });
  await empty.waitFor();
  const panel = await empty.evaluate((node) => {
    let box = node.parentElement;
    while (box && getComputedStyle(box).borderTopWidth === "0px") box = box.parentElement;
    const style = getComputedStyle(box);
    return { border: style.borderTopWidth, radius: style.borderTopLeftRadius, align: getComputedStyle(node).textAlign };
  });
  assert.equal(panel.border, "1px", "the empty state is the StatePanel card");
  assert.equal(panel.align, "center");
  await empty.scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  await shot("kit-05-wallet-empty-statepanel");
  mark(`Empty is the StatePanel (border ${panel.border}, radius ${panel.radius})`);
  await page.getByRole("button", { name: "7 أيام", exact: true }).click();
  await page.waitForTimeout(200);

  // 6. Nothing above vibrated or injected a hidden switch: the web stays visual (owner item O-2).
  const haptics = await page.evaluate(() => ({ vibrations: window.__vibrations, switches: window.__switchInputs }));
  assert.deepEqual(haptics, { vibrations: 0, switches: 0 }, "no haptics on the web");
  mark("no web haptics: 0 vibrations, 0 hidden switch inputs after buttons, a switch and a chip");
  fs.writeFileSync(path.join(out, "kit-review-result.json"), JSON.stringify(report, null, 2) + "\n");
}

module.exports = { runUIReview, runKitReview };
