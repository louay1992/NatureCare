// The pickup composer's keyboard (compact) mode, against synthetic server answers only.
// REVIEW_COMPOSER_KEYBOARD=1 [VIEWPORT_WIDTH=360 VIEWPORT_HEIGHT=640] [DESIGN_TEXT_SIZE=larger] [DESIGN_THEME=night] [REVIEW_HIDDEN_BALANCE=1] node tests/e2e/web-journey.cjs <web export> <evidence directory>
// REVIEW_HIDDEN_BALANCE=1 reviews the amount step with amounts hidden instead of the whole keyboard journey.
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
  const hiddenBalance = process.env.REVIEW_HIDDEN_BALANCE === "1";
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
  if (hiddenBalance) await page.getByRole("switch", { name: "إخفاء المبالغ والأرباح", exact: true }).click();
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
  await page.getByRole("radio", { name: "المزة", exact: true }).click();
  await page.getByRole("heading", { name: "أين تستلمين المبلغ؟", exact: true }).waitFor({ state: "detached" });

  if (hiddenBalance) {
    // Hidden amounts: the meter keeps its one-row form with ••••, the gauge reveals no share, the rules of the amount
    // (minimum, fee) stay in view, and an amount over the balance is named without saying by how much.
    await button("متابعة إلى المبلغ").click();
    await page.waitForTimeout(700);
    const amount = textbox("المبلغ بالليرة السورية");
    await amount.fill("50000");
    await page.waitForTimeout(500);
    const meter = page.getByTestId("pump-meter");
    assert.equal(await meter.getAttribute("aria-label"), "المتاح بعد الطلب مخفي");
    const row = await meter.boundingBox();
    assert.ok(row.height <= 64 * (process.env.DESIGN_TEXT_SIZE === "larger" ? 1.4 : 1), `the hidden meter keeps its one-row form (${row.height})`);
    await page.getByText(/^الحد الأدنى 5,000\sل\.س · الأجرة 2,000\sل\.س$/).filter({ visible: true }).first().waitFor();
    await shot(`hidden-${tag}-1-amount`);
    await amount.fill("80000");
    await page.getByText("أكثر من المتاح", { exact: true }).filter({ visible: true }).first().waitFor();
    await page.waitForTimeout(400);
    await shot(`hidden-${tag}-2-over`);
    await amount.click();
    await keyboard(true);
    await page.waitForTimeout(300);
    assert.match(await page.getByTestId("composer-strip").innerText(), /••••/);
    await shot(`hidden-${tag}-3-typing`);
    report.hidden = { meter: row };
    mark("hidden: one-row meter with ••••, minimum and fee in view, «أكثر من المتاح» without the figure, strip ••••");
    fs.writeFileSync(path.join(out, `composer-hidden-${tag}.json`), JSON.stringify(report, null, 2));
    return;
  }

  // 1. Typing the recipient's name.
  await textbox("اسم المستلم").click();
  await keyboard(true);
  await textbox("اسم المستلم").fill("ليلى المستلمة");
  await page.waitForTimeout(350);
  const strip = await page.getByTestId("composer-strip").innerText();
  assert.match(strip, /رصيدك المتاح/);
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

  // 3. The place sheet from the keyboard: the keyboard goes, the hero returns and the sheet rises with the governorates.
  await button("اختاري المحافظة").click();
  await page.waitForTimeout(700);
  assert.equal(await page.locator("#simulated-keyboard").count(), 1, "the journey's pad is still drawn");
  await page.evaluate(() => document.getElementById("simulated-keyboard")?.remove());
  assert.equal(await page.getByTestId("composer-strip").evaluate((element) => element.getBoundingClientRect().height), 0, "the strip folded away");
  const choice = await box(button("دمشق"));
  assert.ok(choice && choice.y > 0 && choice.y + choice.height < viewport.height, "the governorates are in view");
  await shot(`kb-${tag}-03-picker`);
  await button("دمشق").click();
  await page.getByRole("radio", { name: "المزة", exact: true }).click();
  await page.getByRole("heading", { name: "أين تستلمين المبلغ؟", exact: true }).waitFor({ state: "detached" });
  mark("place sheet: keyboard put away, hero unfolded, governorates in view");

  // 4. The amount step: its field is focused on arrival. While typing the strip IS the pump meter (what stays
  // available after the request, rolling; the net beside it, still; the gauge along its foot), the expanded meter folds
  // away and the field sits right under the strip. Quick picks ride the footer when it has room, otherwise they wait.
  await button("متابعة إلى المبلغ").click();
  await page.waitForTimeout(700);
  assert.equal(await textbox("المبلغ بالليرة السورية").evaluate((element) => element === document.activeElement), true, "the amount is focused on arrival");
  await keyboard(true);
  await textbox("المبلغ بالليرة السورية").fill("50000");
  await page.waitForTimeout(600);
  assert.equal(await textbox("المبلغ بالليرة السورية").inputValue(), "50,000", "thousands separators while typing");
  const amountStrip = await page.getByTestId("composer-strip").innerText();
  assert.match(amountStrip, /المتاح بعد الطلب/);
  assert.match(amountStrip, /الصافي/);
  assert.doesNotMatch(amountStrip, /الأجرة/);
  const ticker = await page.getByTestId("composer-strip").getByLabel("المتاح بعد الطلب 20,425 ل.س، الصافي 48,000 ل.س", { exact: true }).count();
  assert.equal(ticker, 1, "the strip leads with what stays available, the net beside it");
  assert.equal(await page.getByTestId("composer-strip-gauge").count(), 1, "the gauge replaces the step line on the amount step");
  report.amount = await clearOfKeyboard("المبلغ بالليرة السورية", "المبلغ بالليرة السورية", "مراجعة وتأكيد", "amount");
  {
    assert.equal(await page.getByTestId("pump-meter").count(), 1, "one pump meter");
    const fold = await page.getByTestId("pump-meter-fold").evaluate((element) => element.getBoundingClientRect().height);
    assert.ok(fold < 1, `the expanded meter folds away while typing (${fold})`);
    const gap = report.amount.label.y - (report.amount.strip.y + report.amount.strip.height);
    report.amount.fieldUnderStrip = gap;
    assert.ok(gap >= -1 && gap <= 24, `the amount field sits right under the strip (${gap}dp)`);
  }
  await page.getByText(/^الحد الأدنى 5,000\sل\.س · الأجرة 2,000\sل\.س$/).filter({ visible: true }).first().waitFor();
  const docked = await page.getByTestId("composer-accessory").count() === 1;
  report.amount.quickPicks = docked ? "docked on the footer" : "hidden until the keyboard closes (no room on the footer)";
  if (viewport.height >= 800 && process.env.DESIGN_TEXT_SIZE !== "larger") assert.ok(docked, "a tall screen docks the quick picks");
  if (docked) {
    for (const name of ["نصف المتاح", "كل المتاح"]) {
      const chip = await box(button(name));
      assert.ok(chip && chip.y + chip.height <= report.amount.button.y && chip.y >= report.amount.field.y + report.amount.field.height,
        `${name} rides above the keyboard with the footer`);
    }
  }
  assert.equal(await button("كل المتاح").count(), docked ? 1 : 0, "the quick picks are docked or out of the way, never doubled");
  await shot(`kb-${tag}-04-amount`);
  // Over the available amount while typing: the strip's gauge turns to the attention colour, the field says by how much.
  await textbox("المبلغ بالليرة السورية").fill("80000");
  await page.getByText(/^أكثر من المتاح بـ\s9,575\sل\.س$/).filter({ visible: true }).first().waitFor();
  await page.waitForTimeout(400);
  await shot(`kb-${tag}-04b-amount-over`);
  await textbox("المبلغ بالليرة السورية").fill("50000");
  await page.waitForTimeout(400);
  mark(`amount: focused on arrival, the strip is the meter (lead + net + gauge), field ${report.amount.fieldUnderStrip}dp under the strip, quick picks ${report.amount.quickPicks}`);

  // 5. Keyboard closed: everything returns, the footer is back on the screen's foot.
  await button("إخفاء لوحة المفاتيح").click();
  await page.evaluate(() => document.getElementById("simulated-keyboard")?.remove());
  await page.waitForTimeout(500);
  assert.equal(await page.getByTestId("composer-strip").evaluate((element) => element.getBoundingClientRect().height), 0);
  const body = await page.getByTestId("composer-body").evaluate((element) => ({ bottom: element.getBoundingClientRect().bottom, pad: getComputedStyle(element).paddingBottom }));
  assert.equal(body.pad, "0px", "no keyboard room is left behind");
  {
    const fold = await page.getByTestId("pump-meter-fold").evaluate((element) => element.getBoundingClientRect().height);
    assert.ok(fold > 30, `the expanded meter is back (${fold})`);
    assert.equal(await page.getByTestId("pump-meter").getAttribute("aria-label"), "المتاح بعد الطلب 20,425 ليرة سورية");
    assert.equal(await page.getByTestId("composer-hero").evaluate((element) => element.getBoundingClientRect().height), 0, "the hero stays with the delivery step");
  }
  await shot(`kb-${tag}-05-closed`);
  mark("closed: meter and rail back (the hero stays with the delivery step), no room left under the footer");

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

  // 7. The slide's states, against a server that fails once (a refused send) and then accepts.
  if (process.env.REVIEW_SLIDE_STATES !== "0") {
    let attempts = 0;
    await page.route(/\/rest\/v1\/rpc\/marketer_submit_pickup/, async (r) => {
      attempts += 1;
      await new Promise((resolve) => setTimeout(resolve, 1600));
      if (attempts === 1) return r.fulfill({ status: 400, contentType: "application/json", headers: { "access-control-allow-origin": "*" },
        body: JSON.stringify({ code: "P0001", message: "تعذّر حجز المبلغ الآن. أعيدي المحاولة." }) });
      const input = JSON.parse(r.request().postData());
      return r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({
        balance: 70425 - input.p_amount, held: input.p_amount, settings: { enabled: true, min: 5000, fee: 2000, pickup_version: 2, note: "" },
        recipient: { name: "ليلى أحمد", phone: "0933123456" }, entries: [],
        withdrawals: [{ id: input.p_id, request_no: 51, amount: input.p_amount, fee: input.p_fee, net: input.p_amount - input.p_fee, captain: "سامي",
          area: "المزة", area_id: input.p_area, status: "pending", recipient_name: input.p_name, recipient_phone: input.p_phone,
          recipient_note: input.p_note, revision: 0, requested_at: new Date().toISOString(), decided_at: null }] }) });
    });
    // Time-bound states (sending, failed, done) are captured at once, without the journey shot's settling wait.
    const snap = (name) => { console.log("capture:", name); return page.screenshot({ path: path.join(out, name + ".png") }); };
    const thumb = page.getByTestId("pickup-slide-thumb");
    const track = await page.getByTestId("pickup-slide").boundingBox();
    const knob = await thumb.boundingBox();
    const x = knob.x + knob.width / 2, y = knob.y + knob.height / 2;
    const travel = track.width - knob.width - 8;
    // Clear of Android's back gesture: the thumb's outer edge is at least 32dp from the screen's edge.
    report.slide = { thumbFromEdge: viewport.width - (knob.x + knob.width), track };
    assert.ok(report.slide.thumbFromEdge >= 31.5, `the thumb keeps clear of the back-gesture edge (${report.slide.thumbFromEdge})`);
    assert.ok(track.width <= 440 + 1, "the track is at most 440 wide");
    await shot(`slide-${tag}-1-rest`);
    // Dragging halfway: the fill follows the finger and wipes the label.
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x - travel * 0.5, y, { steps: 10 });
    await page.waitForTimeout(200);
    await shot(`slide-${tag}-2-drag50`);
    // Past the arm line: the dock lights (deep gold) and the label says to let go.
    await page.mouse.move(x - travel * 0.9, y, { steps: 6 });
    await page.getByText("أفلتي للإرسال", { exact: true }).filter({ visible: true }).first().waitFor();
    await page.waitForTimeout(250);
    await shot(`slide-${tag}-3-armed`);
    await page.mouse.move(x, y, { steps: 10 });
    await page.mouse.up();
    await page.waitForTimeout(700);
    assert.equal(attempts, 0, "dragged back and let go: nothing sent");
    // A tap primes it (the no-drag path), and the window lapses without sending.
    await thumb.click();
    await page.getByText("اضغطي مرة أخرى للإرسال", { exact: true }).filter({ visible: true }).first().waitFor();
    await page.waitForTimeout(350);
    await shot(`slide-${tag}-4-tapped`);
    await page.waitForTimeout(3200);
    assert.equal(attempts, 0, "a single tap does not send");
    // A full slide sends: launch, then sending while the server answers.
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(track.x + knob.width / 2 + 4, y, { steps: 16 });
    await page.mouse.up();
    await page.getByText("جارٍ إرسال الطلب…", { exact: true }).filter({ visible: true }).first().waitFor();
    await page.waitForTimeout(500);
    await snap(`slide-${tag}-5-sending`);
    // The server refuses: home with a shake, the slide says so, and the reason sits right above it.
    await page.getByText("تعذّر الإرسال، اسحبي مرة أخرى", { exact: true }).filter({ visible: true }).first().waitFor();
    const banner = await box(page.getByText("تعذّر حجز المبلغ الآن. أعيدي المحاولة.", { exact: true }));
    const railNow = await page.getByTestId("pickup-slide").boundingBox();
    assert.ok(banner && banner.y + banner.height <= railNow.y, "the reason shows above the floating slide");
    await page.waitForTimeout(500);
    await snap(`slide-${tag}-6-failed`);
    // Two taps send without dragging; success draws the check.
    await page.waitForTimeout(2200);
    const home = await thumb.boundingBox();
    await thumb.click();
    await page.getByText("اضغطي مرة أخرى للإرسال", { exact: true }).filter({ visible: true }).first().waitFor();
    await page.waitForTimeout(400);
    const primed = await thumb.boundingBox();
    assert.ok(primed.x < home.x - 100, "the tap glided the thumb towards the end");
    await thumb.click();
    await page.getByText("حُجز المبلغ من رصيدك. نعرض لك الإيصال الآن…", { exact: true }).filter({ visible: true }).first().waitFor();
    await page.waitForTimeout(120);
    await snap(`slide-${tag}-7-done`);
    assert.equal(attempts, 2, "one refused send, one accepted");
    mark("slide: rest, drag 50%, armed, tapped, sending, failed (reason above it), done by two taps");
  }

  fs.writeFileSync(path.join(out, `composer-keyboard-${tag}.json`), JSON.stringify(report, null, 2));
}

module.exports = { runComposerKeyboardReview };
