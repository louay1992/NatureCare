// The pickup composer's keyboard (compact) mode, against synthetic server answers only.
// REVIEW_COMPOSER_KEYBOARD=1 [VIEWPORT_WIDTH=360 VIEWPORT_HEIGHT=640] [DESIGN_TEXT_SIZE=larger] [DESIGN_THEME=night] node tests/e2e/web-journey.cjs <web export> <evidence directory>
// The browser has no soft keyboard: a grey block stands in for it at the foot of the page, and the app is told about
// it through its web test hook (SIMULATED_KEYBOARD_EVENT in src/live/screens/wallet/composerKeyboard.ts). This checks
// the layout rules (field, label and primary button clear of the keyboard), not Android's IME; android_journey.py does.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const EVENT = "naturecare:keyboard";

async function runComposerKeyboardReview({ page, shot, out }) {
  const button = (name) => page.getByRole("button", { name, exact: true });
  const textbox = (name) => page.getByRole("textbox", { name, exact: true });
  if (process.env.COMPOSER_DEBUG) page.on("console", (m) => console.log("page:", m.text()));
  const viewport = page.viewportSize();
  const keyboardHeight = Math.round(viewport.height * 0.45);
  const report = { scope: "React Native Web, synthetic server, simulated keyboard", viewport, keyboardHeight,
    textSize: process.env.DESIGN_TEXT_SIZE || "normal", theme: process.env.DESIGN_THEME || "nature", reducedMotion: process.env.REDUCED_MOTION === "1", checks: [] };
  const mark = (check) => { report.checks.push(check); console.log("composer-keyboard:", check); };
  const tag = `${viewport.width}x${viewport.height}${process.env.DESIGN_TEXT_SIZE === "larger" ? "-larger" : ""}${process.env.DESIGN_THEME === "night" ? "-night" : ""}`;

  // A pickup-v2 wallet: delivery step (recipient, area, phone, note), then the amount and the confirmation.
  await page.route(/\/rest\/v1\/rpc\/earnings_my_statement/, (r) => r.fulfill({ status: 200, contentType: "application/json",
    headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ balance: 70425, held: 0,
      settings: { enabled: true, min: 5000, fee: 2000, pickup_version: 2, note: "" },
      recipient: { name: "ليلى أحمد", phone: "0933123456" }, entries: [], withdrawals: [] }) }));

  await textbox("رقم الموبايل").fill("0912345678");
  await textbox("كلمة المرور").fill("good");
  await button("تسجيل الدخول").click();
  await page.getByRole("heading", { name: "أهلاً ليلى", exact: true }).waitFor();
  await page.getByRole("tab", { name: "حسابي", exact: true }).click();
  if (process.env.DESIGN_TEXT_SIZE === "larger" || process.env.DESIGN_THEME === "night") {
    await button("مظهر التطبيق").click();
    if (process.env.DESIGN_THEME === "night") await page.getByRole("radio", { name: "ليلي", exact: true }).click();
    if (process.env.DESIGN_TEXT_SIZE === "larger") await page.getByRole("radio", { name: "أكبر", exact: true }).click();
    await button("مراجعة التغييرات").click();
    await button("اعتماد المظهر").click();
    await page.getByRole("heading", { name: "مظهر التطبيق", exact: true }).waitFor({ state: "hidden" });
  }
  await button("الرصيد وكشف الحركات").click();
  await button("سجل طلبات القبض").click();
  await button("طلب قبض جديد").click();
  await textbox("اسم المستلم").waitFor();
  await page.waitForTimeout(700);
  await shot(`kb-${tag}-00-expanded`);

  const keyboard = async (open) => {
    await page.evaluate(({ open, height, event }) => {
      let pad = document.getElementById("simulated-keyboard");
      if (open && !pad) {
        pad = document.createElement("div");
        pad.id = "simulated-keyboard";
        pad.setAttribute("aria-hidden", "true");
        pad.style.cssText = `position:fixed;left:0;right:0;bottom:0;height:${height}px;z-index:99999;pointer-events:none;`
          + "background:#2d322f;display:grid;grid-template-rows:repeat(4,1fr);gap:8px;padding:10px 6px;box-sizing:border-box";
        for (let row = 0; row < 4; row++) {
          const line = document.createElement("div");
          line.style.cssText = "display:grid;grid-template-columns:repeat(10,1fr);gap:6px";
          for (let key = 0; key < 10; key++) {
            const cap = document.createElement("div");
            cap.style.cssText = "background:#4a504c;border-radius:6px";
            line.appendChild(cap);
          }
          pad.appendChild(line);
        }
        document.body.appendChild(pad);
      }
      if (!open && pad) pad.remove();
      window.dispatchEvent(new CustomEvent(event, { detail: { height: open ? height : 0 } }));
    }, { open, height: keyboardHeight, event: EVENT });
    // MOTION_FRAMES=1: a few frames of the fold, to review the choreography (not timing-accurate).
    if (process.env.MOTION_FRAMES === "1") {
      for (let frame = 0; frame < 5; frame++)
        await page.screenshot({ path: path.join(out, `motion-${tag}-${open ? "fold" : "unfold"}-${Date.now()}-${frame}.png`) });
    }
    await page.waitForTimeout(450);
  };
  const box = async (locator) => locator.filter({ visible: true }).first().boundingBox();
  // The field, its label and the primary button all sit above the keyboard and below the sticky strip.
  const clearOfKeyboard = async (field, label, primary, name) => {
    const top = viewport.height - keyboardHeight;
    const strip = await box(page.getByTestId("composer-strip"));
    const input = await box(textbox(field));
    const caption = await box(page.getByText(label, { exact: true }));
    const action = await box(button(primary));
    if (process.env.COMPOSER_DEBUG) { console.log(name, JSON.stringify({ strip, input, caption, action, top })); await page.screenshot({ path: path.join(out, "debug-" + name + ".png") }); }
    assert.ok(strip && strip.height > 20, `${name}: the strip is shown`);
    for (const [part, rect] of [["field", input], ["label", caption], ["button", action]]) {
      assert.ok(rect, `${name}: ${part} rendered`);
      assert.ok(rect.y + rect.height <= top + 1, `${name}: ${part} ends above the keyboard (${rect.y + rect.height} > ${top})`);
    }
    const footer = await box(page.getByTestId("composer-footer"));
    for (const [part, rect] of [["field", input], ["label", caption]]) {
      assert.ok(rect.y >= strip.y + strip.height - 1, `${name}: ${part} is not under the strip`);
      assert.ok(rect.y + rect.height <= footer.y + 1, `${name}: ${part} is not under the footer (${rect.y + rect.height} > ${footer.y})`);
    }
    // No empty band: the footer's foot meets the keyboard.
    const footerFoot = await page.getByTestId("composer-body").evaluate((element) => element.getBoundingClientRect().bottom
      - parseFloat(getComputedStyle(element).paddingBottom));
    assert.ok(Math.abs(footerFoot - top) <= 1, `${name}: the footer sits on the keyboard (${footerFoot} vs ${top})`);
    return { field: input, label: caption, button: action, strip, keyboardTop: top };
  };

  // Area first, with the keyboard closed (choosing it puts the keyboard away anyway).
  await button("اختاري المحافظة").click();
  await button("دمشق").click();
  await button("المزة").click();

  // 1. Typing the recipient's name.
  await textbox("اسم المستلم").click();
  await keyboard(true);
  await textbox("اسم المستلم").fill("ليلى المستلمة");
  await page.waitForTimeout(350);
  const strip = await page.getByTestId("composer-strip").innerText();
  assert.match(strip, /رصيدك بعد الطلب/);
  assert.match(strip, /الصافي/);
  // The title gives way to the step's name; the rail is the strip's progress line.
  await page.getByRole("heading", { name: "طلب قبض جديد، 1/3 · بيانات التسليم", exact: true }).waitFor();
  assert.equal(await page.getByRole("progressbar", { name: "الخطوة 1 من 3، بيانات التسليم" }).count(), 1,
    "only the folded rail is exposed while typing");
  report.name = await clearOfKeyboard("اسم المستلم", "اسم المستلم", "متابعة إلى المبلغ", "name");
  await button("إخفاء لوحة المفاتيح").waitFor();
  await shot(`kb-${tag}-01-name`);
  mark("name: hero folded into the strip, rail into «1/3 · بيانات التسليم», field + label + button above the keyboard");

  // 2. The alternate phone: the field takes the focus and sits just under the strip.
  await button("استخدام رقم بديل").click();
  await page.waitForTimeout(500);
  assert.equal(await textbox("رقم التواصل").evaluate((element) => element === document.activeElement), true, "the alternate phone is focused");
  report.phone = await clearOfKeyboard("رقم التواصل", "رقم التواصل", "متابعة إلى المبلغ", "phone");
  await shot(`kb-${tag}-02-phone`);
  mark("phone: focused on «استخدام رقم بديل», scrolled under the strip");

  // 3. A select from the keyboard: the keyboard goes, the hero returns and the choices are brought into view.
  await button("اختاري المحافظة").click();
  await page.waitForTimeout(700);
  assert.equal(await page.locator("#simulated-keyboard").count(), 1, "the journey's pad is still drawn");
  await page.evaluate(() => document.getElementById("simulated-keyboard")?.remove());
  assert.equal(await page.getByTestId("composer-strip").evaluate((element) => element.getBoundingClientRect().height), 0, "the strip folded away");
  const choice = await box(button("دمشق"));
  assert.ok(choice && choice.y > 0 && choice.y + choice.height < viewport.height, "the province choices are in view");
  await shot(`kb-${tag}-03-picker`);
  await button("دمشق").click();
  await button("المزة").click();
  mark("select: keyboard put away, hero unfolded, choices scrolled into view");

  // 4. The amount step: its field is focused on arrival, the strip leads with the live net and the fee, the pump meter
  // condenses to one row and stays in view above the field, quick picks ride the footer.
  await button("متابعة إلى المبلغ").click();
  await page.waitForTimeout(700);
  assert.equal(await textbox("المبلغ بالليرة السورية").evaluate((element) => element === document.activeElement), true, "the amount is focused on arrival");
  await keyboard(true);
  await textbox("المبلغ بالليرة السورية").fill("50000");
  await page.waitForTimeout(600);
  const amountStrip = await page.getByTestId("composer-strip").innerText();
  assert.match(amountStrip, /الصافي/);
  assert.match(amountStrip, /الأجرة/);
  assert.match(amountStrip, /2,000/);
  const ticker = await page.getByTestId("composer-strip").getByLabel("الصافي 48,000 ل.س، الأجرة 2,000 ل.س", { exact: true }).count();
  assert.equal(ticker, 1, "the strip leads with the live net, the fee beside it");
  report.amount = await clearOfKeyboard("المبلغ بالليرة السورية", "المبلغ بالليرة السورية", "مراجعة وتأكيد", "amount");
  {
    const meters = page.getByTestId("pump-meter");
    assert.equal(await meters.count(), 1, "one pump meter");
    assert.equal(await meters.getAttribute("aria-label"), "المتاح للقبض بعد هذا الطلب 20,425 ليرة سورية");
    const meter = await meters.boundingBox();
    const fits = meter.y >= report.amount.strip.y + report.amount.strip.height - 1 && meter.y + meter.height <= report.amount.label.y + 1;
    report.amount.meter = { ...meter, inView: fits };
    // The meter and the field together fit under the strip on a 360×640 phone at the normal text size; with larger text
    // the field alone is kept in view when both cannot be.
    if (process.env.DESIGN_TEXT_SIZE !== "larger") assert.ok(fits, `the meter stays in view above the field under the strip (${JSON.stringify(meter)})`);
    assert.ok(meter.height <= 64 * (process.env.DESIGN_TEXT_SIZE === "larger" ? 1.4 : 1), `the meter is condensed to one row (${meter.height})`);
  }
  const top = viewport.height - keyboardHeight;
  const docked = await page.getByTestId("composer-accessory").count() === 1;
  report.amount.quickPicks = docked ? "docked on the footer" : "in the form (no room on the footer)";
  if (viewport.height >= 800 && process.env.DESIGN_TEXT_SIZE !== "larger") assert.ok(docked, "a tall screen docks the quick picks");
  if (docked) {
    for (const name of ["نصف الرصيد", "كامل المتاح"]) {
      const chip = await box(button(name));
      assert.ok(chip && chip.y + chip.height <= report.amount.button.y && chip.y >= report.amount.field.y + report.amount.field.height,
        `${name} rides above the keyboard with the footer`);
    }
  }
  assert.equal(await button("كامل المتاح").count(), 1, "the quick picks are not doubled");
  await shot(`kb-${tag}-04-amount`);
  mark(`amount: focused on arrival, live net and fee in the strip, meter ${report.amount.meter.inView ? "in view above the field" : "scrolled above (field kept)"}, quick picks ${report.amount.quickPicks}`);

  // 5. Keyboard closed: everything returns, the footer is back on the screen's foot.
  await button("إخفاء لوحة المفاتيح").click();
  await page.evaluate(() => document.getElementById("simulated-keyboard")?.remove());
  await page.waitForTimeout(500);
  assert.equal(await page.getByTestId("composer-strip").evaluate((element) => element.getBoundingClientRect().height), 0);
  const body = await page.getByTestId("composer-body").evaluate((element) => ({ bottom: element.getBoundingClientRect().bottom, pad: getComputedStyle(element).paddingBottom }));
  assert.equal(body.pad, "0px", "no keyboard room is left behind");
  await shot(`kb-${tag}-05-closed`);
  mark("closed: hero and rail back, no room left under the footer");

  // 6. The confirmation: the slide floats over the content (no footer bar), and the step's last line scrolls clear of it.
  await button("مراجعة وتأكيد").click();
  const slide = page.getByRole("button", { name: "إرسال طلب القبض", exact: true });
  await slide.waitFor();
  assert.equal(await button("تأكيد بالضغط").count(), 0, "no tap alternative under the slide");
  await page.waitForTimeout(700);
  const last = page.getByText(/^يُحجز المبلغ من رصيدك حتى التسليم/);
  await last.evaluate((element) => {
    let view = element.parentElement;
    while (view && !(view.scrollHeight > view.clientHeight && /auto|scroll/.test(getComputedStyle(view).overflowY))) view = view.parentElement;
    if (view) view.scrollTop = view.scrollHeight;
  });
  await page.waitForTimeout(300);
  const line = await last.boundingBox();
  const rail = await page.getByTestId("pickup-slide").boundingBox();
  assert.ok(line.y + line.height <= rail.y, `the last line clears the slide (${line.y + line.height} > ${rail.y})`);
  assert.ok(rail.y + rail.height <= viewport.height, "the slide is on screen");
  report.confirm = { line, slide: rail };
  await shot(`kb-${tag}-06-confirm`);
  mark("confirm: the slide floats without a footer bar, the last line scrolls clear of it");

  fs.writeFileSync(path.join(out, `composer-keyboard-${tag}.json`), JSON.stringify(report, null, 2));
}

module.exports = { runComposerKeyboardReview };
