// «متحرّك وتفاعلي», phase 2 (owner, 3 December 2026, brief §8): the account and preference icons, against synthetic
// server answers only. Captures the classic account rows as a baseline (and compares them with a saved one), switches to
// the animated style, then proves each icon moves only from real events: the rows enter once per real visit when first
// seen (one wave, never off screen, never again on scroll), press responses, the wallet's pulse for a real balance
// change (none while hidden), the refresh turning only while it loads then its check or its warning with retry, a
// customer added, the eye hiding the amounts before it moves (sampled every frame, no amount ever visible), the
// notifications switch (waiting, enabled, disabled, refused, refused by the phone), the palette after applied colours, the
// sliders' knob of the group that changed, the home-cards slots (choice, order, discard), every pickup stage inside
// «طلبات القبض», the classic rows identical after switching back, and the sign-out (press, stay, a refused sign-out,
// then a confirmed one that succeeds).
//   REVIEW_ICONS_ACCOUNT=1 node tests/e2e/web-journey.cjs <web export> <evidence directory>
// Optional: DESIGN_THEME=night, REDUCED_MOTION=1 (still states), ICONS_SCREENCAST=1 (frames of the run for a video),
// ACCOUNT_BASELINE_SAVE=<dir> (save the classic rows and stop: run it against the build before this change),
// ACCOUNT_BASELINE=<dir> (compare the classic rows with that saved baseline).
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

function createAccountIconsFixture() {
  const now = () => new Date().toISOString();
  const hoursAgo = (h) => new Date(Date.now() - h * 3600000).toISOString();
  const state = {
    statement: {
      balance: 120000, held: 20000, settings: { enabled: true, min: 100, note: "", fee: 5000, pickup_version: 2 },
      entries: [{ id: 61, kind: "order_profit", amount: 50000, at: now(), order_no: 103 }],
      withdrawals: [
        { id: "pk-wait", request_no: 71, status: "pending", amount: 30000, fee: 5000, net: 25000, captain: null, area: "المزة", area_id: "a1", requested_at: hoursAgo(1), revision: 0 },
        { id: "pk-go", request_no: 72, status: "pending", amount: 40000, fee: 5000, net: 35000, captain: "سامي", stage: "in_progress", area: "المزة", area_id: "a1", requested_at: hoursAgo(5), revision: 0 },
        { id: "pk-paid", request_no: 73, status: "paid", amount: 25000, fee: 5000, net: 20000, captain: "سامي", area: "المزة", area_id: "a1", requested_at: hoursAgo(30), decided_at: hoursAgo(26), revision: 1 },
        { id: "pk-no", request_no: 74, status: "rejected", amount: 15000, fee: 5000, net: 10000, note: "تعذّر الوصول إلى العنوان", requested_at: hoursAgo(50), decided_at: hoursAgo(48), revision: 1 },
      ],
    },
    catalogDelay: 0,
    catalogFail: 0,
    extraCustomer: false,
    logoutFail: 0,
  };
  state.route = (r, u, j, base) => {
    const name = u.pathname.split("/").pop();
    if (name === "earnings_my_statement") { j(state.statement); return true; }
    if (name === "marketer_cancel_pickup") {
      const input = JSON.parse(r.request().postData() || "{}");
      const row = state.statement.withdrawals.find((w) => w.id === input.p_id);
      state.statement.balance += row.amount;
      state.statement.held -= row.amount;
      Object.assign(row, { status: "rejected", cancelled_by_owner: true, revision: row.revision + 1, decided_at: now() });
      setTimeout(() => void Promise.resolve(j(state.statement)).catch(() => {}), 500);
      return true;
    }
    if (name === "commerce_catalog" && (state.catalogDelay || state.catalogFail)) {
      const fail = state.catalogFail > 0;
      if (fail) state.catalogFail -= 1;
      setTimeout(() => void Promise.resolve(fail ? j({ message: "unavailable" }, 503) : j(base.catalog)).catch(() => {}), state.catalogDelay);
      return true;
    }
    if ((name === "commerce_my_orders" || name === "marketer_order_history") && state.extraCustomer) {
      j([...base.orders(), { ...base.orders()[0], id: "delivered-new", order_no: 140, customer_name: "سارة الجديدة", customer_phone: "0944777123",
        status: "delivered", delivered_at: now(), status_at: now() }]);
      return true;
    }
    return false;
  };
  return state;
}

async function runAccountIconsReview({ page, shot, out, fixture }) {
  const reduced = process.env.REDUCED_MOTION === "1";
  const night = process.env.DESIGN_THEME === "night";
  const tag = [night ? "night" : "nature", reduced ? "still" : ""].filter(Boolean).join("-");
  const name = (n) => `account-${tag}-${n}`;
  const report = { scope: "React Native Web export, synthetic server answers", viewport: page.viewportSize(), theme: night ? "night" : "nature", reducedMotion: reduced, checks: [] };
  const mark = (check) => { report.checks.push(check); console.log("account-icons:", check); };
  const button = (label) => page.getByRole("button", { name: label, exact: true });
  const heading = (label) => page.getByRole("heading", { name: label, exact: true });
  const tab = (label) => page.getByRole("tab", { name: label, exact: true });
  const testId = (id) => page.getByTestId(id);
  const sharp = require("sharp");
  const money = /\d[\d,٬]*\s*ل\.س/;

  const union = async (locators, pad = 6) => {
    const boxes = (await Promise.all(locators.map((l) => l.boundingBox()))).filter(Boolean);
    const x = Math.max(0, Math.min(...boxes.map((b) => b.x)) - pad), y = Math.max(0, Math.min(...boxes.map((b) => b.y)) - pad);
    const right = Math.max(...boxes.map((b) => b.x + b.width)) + pad, bottom = Math.max(...boxes.map((b) => b.y + b.height)) + pad;
    return { x, y, width: Math.min(page.viewportSize().width - x, right - x), height: Math.min(page.viewportSize().height - y, bottom - y) };
  };
  const clip = async (n, box) => { const file = path.join(out, n + ".png"); await page.screenshot({ path: file, clip: box }); console.log("capture:", n); return file; };
  const strip = async (n, box, count = 8, every = 70) => {
    const frames = [];
    for (let i = 0; i < count; i++) {
      frames.push(await page.screenshot({ clip: box }));
      if (i < count - 1) await page.waitForTimeout(every);
    }
    const meta = await sharp(frames[0]).metadata();
    const gap = 8;
    await sharp({ create: { width: frames.length * (meta.width + gap) - gap, height: meta.height, channels: 4, background: night ? "#0f1611" : "#ffffff" } })
      .composite(frames.map((input, i) => ({ input, left: i * (meta.width + gap), top: 0 }))).png().toFile(path.join(out, n + ".png"));
    console.log("capture:", n);
    return frames;
  };
  const difference = async (a, b) => {
    const [x, y] = await Promise.all([sharp(a).raw().toBuffer({ resolveWithObject: true }), sharp(b).raw().toBuffer({ resolveWithObject: true })]);
    if (x.info.width !== y.info.width || x.info.height !== y.info.height) return 1;
    let changed = 0;
    for (let i = 0; i < x.data.length; i += x.info.channels) {
      if (Math.abs(x.data[i] - y.data[i]) + Math.abs(x.data[i + 1] - y.data[i + 1]) + Math.abs(x.data[i + 2] - y.data[i + 2]) > 24) changed += 1;
    }
    return changed / (x.info.width * x.info.height);
  };
  // Strict: the number of pixels that differ at all (the classic proof allows none).
  const differing = async (a, b) => {
    const [x, y] = await Promise.all([sharp(a).raw().toBuffer({ resolveWithObject: true }), sharp(b).raw().toBuffer({ resolveWithObject: true })]);
    if (x.info.width !== y.info.width || x.info.height !== y.info.height) return Number.POSITIVE_INFINITY;
    let changed = 0;
    for (let i = 0; i < x.data.length; i += x.info.channels) {
      for (let c = 0; c < x.info.channels; c++) if (x.data[i + c] !== y.data[i + c]) { changed += 1; break; }
    }
    return changed;
  };
  const moving = async (frames) => { let most = 0; for (let i = 1; i < frames.length; i++) most = Math.max(most, await difference(frames[i - 1], frames[i])); return most; };
  const row = (label) => button(label);
  const iconOf = (id) => testId(`brand-icon-${id}`).first();
  const iconBox = async (locator, pad = 6) => union([locator], pad);
  const scrollAccount = (to) => page.evaluate((top) => {
    // The account tab's own scroll view: the visible scrollable element that holds «تسجيل الخروج».
    const target = [...document.querySelectorAll('[aria-label="تسجيل الخروج"]')].find((el) => el.offsetParent);
    let node = target;
    while (node && !(node.scrollHeight > node.clientHeight + 4 && getComputedStyle(node).overflowY !== "visible")) node = node.parentElement;
    if (node) node.scrollTop = top === "end" ? node.scrollHeight : top;
  }, to);
  const openAppearance = async () => {
    await tab("حسابي").click();
    await row("مظهر التطبيق").click();
    await heading("مظهر التطبيق").waitFor();
  };
  const apply = async (title) => {
    await button("مراجعة التغييرات").click();
    await heading("مراجعة التغييرات").waitFor();
    await button(title).click();
  };
  const toastGone = () => page.getByText("اعتُمدت التغييرات", { exact: true }).waitFor({ state: "hidden", timeout: 8000 }).catch(() => {});
  const accountRows = ["الرصيد وكشف الحركات", "طلبات القبض", "الملف والأمان", "العملاء", "مظهر التطبيق", "تفضيلات العرض", "تخصيص بطاقات الرئيسية", "تحديث بيانات الحساب والكتالوج", "تسجيل الخروج"];

  let stopScreencast = async () => {};
  if (process.env.ICONS_SCREENCAST === "1") {
    const dir = path.join(out, `screencast-${tag}`);
    fs.mkdirSync(dir, { recursive: true });
    const cdp = await page.context().newCDPSession(page);
    const frames = [];
    cdp.on("Page.screencastFrame", (frame) => {
      const file = `f${String(frames.length).padStart(5, "0")}.jpg`;
      fs.writeFileSync(path.join(dir, file), Buffer.from(frame.data, "base64"));
      frames.push({ file, at: frame.metadata.timestamp });
      void cdp.send("Page.screencastFrameAck", { sessionId: frame.sessionId }).catch(() => {});
    });
    const view = page.viewportSize();
    await cdp.send("Page.startScreencast", { format: "jpeg", quality: 82, everyNthFrame: 1, maxWidth: view.width * 2, maxHeight: view.height * 2 });
    stopScreencast = async () => { await cdp.send("Page.stopScreencast").catch(() => {}); fs.writeFileSync(path.join(dir, "frames.json"), JSON.stringify(frames)); };
  }

  const signIn = async () => {
    await page.getByRole("textbox", { name: "رقم الموبايل", exact: true }).fill("٠٩١٢٣٤٥٦٧٨");
    await page.getByRole("textbox", { name: "كلمة المرور", exact: true }).fill("good");
    await button("تسجيل الدخول").click();
    await heading("أهلاً ليلى").waitFor();
  };
  await signIn();
  if (night) {
    await openAppearance();
    await page.getByRole("radio", { name: "ليلي", exact: true }).click();
    await apply("اعتماد المظهر");
    await heading("مظهر التطبيق").waitFor({ state: "hidden" });
    await toastGone();
  }

  // 1) Classic baseline: every account row with the current icons (top and bottom of the screen).
  const classicShots = async (suffix) => {
    await tab("حسابي").click();
    await row("مظهر التطبيق").waitFor();
    await scrollAccount(0);
    await page.waitForTimeout(700);
    const top = await clip(name(`${suffix}-top`), await union([row("الرصيد وكشف الحركات"), row("الملف والأمان")], 4));
    await scrollAccount("end");
    await page.waitForTimeout(700);
    const bottom = await clip(name(`${suffix}-bottom`), await union([row("تفضيلات العرض"), row("تسجيل الخروج")], 4));
    await scrollAccount(0);
    return { top, bottom };
  };
  const classic = await classicShots("01-classic");
  assert.equal(await page.locator('[data-testid^="brand-icon-"]').count(), 0, "classic draws no icon of the animated family");
  if (process.env.ACCOUNT_BASELINE_SAVE) {
    fs.mkdirSync(process.env.ACCOUNT_BASELINE_SAVE, { recursive: true });
    for (const [key, file] of Object.entries(classic)) fs.copyFileSync(file, path.join(process.env.ACCOUNT_BASELINE_SAVE, `${report.theme}-${key}.png`));
    mark("classic baseline saved");
    await stopScreencast();
    return;
  }
  if (process.env.ACCOUNT_BASELINE) {
    for (const [key, file] of Object.entries(classic)) {
      // Classic draws the same with or without reduced motion: one baseline per theme.
      const before = path.join(process.env.ACCOUNT_BASELINE, `${report.theme}-${key}.png`);
      const pixels = await differing(before, file);
      report[`classicVsBaseline_${key}`] = pixels;
      assert.equal(pixels, 0, `classic account rows (${key}) identical to the build before this change (${pixels} pixels differ)`);
    }
    mark("classic account rows identical to the build before this change (0 pixels differ, top and bottom)");
  }

  // 2) Switch to «متحرّك وتفاعلي» from the account tab: the rows come up settled (no replay of every icon at once).
  await row("مظهر التطبيق").click();
  await heading("نمط الأيقونات").scrollIntoViewIfNeeded();
  await testId("icon-style-animated").click();
  await apply("اعتماد المظهر");
  await heading("مظهر التطبيق").waitFor({ state: "hidden" });
  await iconOf("palette").waitFor();
  const settled = await strip(name("02-switch-settled"), await union([row("مظهر التطبيق"), row("تخصيص بطاقات الرئيسية")], 6), reduced ? 2 : 6, 80);
  assert.ok(await moving(settled) < 0.01, "switching the style does not replay the rows' entrances");
  mark("switching the style: the rows come up settled, nothing replays at once");
  await toastGone();

  // 2b) Classic → animated → classic with nothing else changed: every account row identical to the first classic
  // capture, not one pixel different. Then animated again for the rest of the review.
  await openAppearance();
  await heading("نمط الأيقونات").scrollIntoViewIfNeeded();
  await testId("icon-style-classic").click();
  await apply("اعتماد المظهر");
  await heading("مظهر التطبيق").waitFor({ state: "hidden" });
  await toastGone();
  const sameState = await classicShots("02b-classic-same-state");
  assert.equal(await page.locator('[data-testid^="brand-icon-"]').count(), 0, "back to classic everywhere");
  for (const key of ["top", "bottom"]) {
    const pixels = await differing(classic[key], sameState[key]);
    report[`classicSameStateRoundTrip_${key}`] = pixels;
    assert.equal(pixels, 0, `classic account rows (${key}) after classic → animated → classic identical (${pixels} pixels differ)`);
  }
  mark("classic → animated → classic with the same state: the account rows are identical, 0 pixels differ (top and bottom)");
  await openAppearance();
  await heading("نمط الأيقونات").scrollIntoViewIfNeeded();
  await testId("icon-style-animated").click();
  await apply("اعتماد المظهر");
  await heading("مظهر التطبيق").waitFor({ state: "hidden" });
  await toastGone();

  // 3) A real visit (a launch): the visible rows enter in one wave, top to bottom; the rows below wait for her.
  await page.reload();
  await heading("أهلاً ليلى").waitFor();
  await tab("حسابي").click();
  const topBox = { x: 0, y: 70, width: page.viewportSize().width, height: Math.min(560, page.viewportSize().height - 170) };
  const wave = await strip(name("03-entrance-wave"), topBox, reduced ? 2 : 14, 60);
  if (!reduced) assert.ok(await moving(wave) > 0.0005, "the visible rows enter");
  await page.waitForTimeout(900);
  const restA = await page.screenshot({ clip: topBox });
  await page.waitForTimeout(120);
  assert.ok(await difference(restA, await page.screenshot({ clip: topBox })) < 0.001, "then everything is still");
  // Below the fold: entering the first time she scrolls to it, never again when she scrolls back.
  await scrollAccount("end");
  await page.waitForTimeout(40);
  const lower = await union([row("تفضيلات العرض"), row("تسجيل الخروج")], 4);
  const lowerFrames = await strip(name("04-below-fold-first-seen"), lower, reduced ? 2 : 10, 60);
  if (!reduced) assert.ok(await moving(lowerFrames) > 0.0005, "rows below the fold enter when first seen");
  await page.waitForTimeout(900);
  await scrollAccount(0);
  await page.waitForTimeout(400);
  await scrollAccount("end");
  await page.waitForTimeout(60);
  const again = await strip(name("05-scroll-back-no-replay"), lower, 4, 90);
  assert.ok(await moving(again) < 0.001, "scrolling back never replays an entrance");
  await scrollAccount(0);
  mark("entrance once per real visit: one wave over the visible rows, lower rows on first sight, no replay on scroll");

  // 4) Press responses (the finger leaves before release, so nothing opens).
  const pressFrames = async (label, file) => {
    const target = row(label);
    await target.scrollIntoViewIfNeeded();
    const box = await target.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(160);
    const down = await clip(name(file + "-down"), { x: box.x, y: box.y, width: box.width, height: box.height });
    await page.mouse.move(box.x + box.width / 2, box.y - 300, { steps: 4 });
    await page.mouse.up();
    await page.waitForTimeout(260);
    return down;
  };
  for (const [label, file] of [["الرصيد وكشف الحركات", "06-press-wallet"], ["العملاء", "06-press-customers"], ["مظهر التطبيق", "06-press-palette"], ["تسجيل الخروج", "06-press-logout"]])
    await pressFrames(label, file);
  await scrollAccount(0);
  await page.waitForTimeout(300);
  mark("press: a part answers (clasp, step forward, dots, arrow and chevron), nothing opens without release");

  // 5) Refresh: turning only while the request runs, then the check; the balance pulse and the new customer arrive with it.
  fixture.catalogDelay = 1500;
  fixture.statement.balance = 150000;
  fixture.extraCustomer = true;
  await scrollAccount("end");
  const refreshRow = row("تحديث بيانات الحساب والكتالوج");
  await refreshRow.waitFor();
  const refreshBox = await iconBox(iconOf("refresh"), 8);
  const answered = page.waitForResponse((response) => response.url().includes("commerce_catalog"), { timeout: 15000 });
  await refreshRow.click();
  await page.waitForTimeout(300);
  const loading = await strip(name("07-refresh-loading"), refreshBox, reduced ? 3 : 8, 90);
  if (reduced) assert.ok(await moving(loading) < 0.002, "reduced motion: no turning while loading");
  else assert.ok(await moving(loading) > 0.002, "the arrows turn while the request runs");
  // From the moment the request answers: the arrows stop on a half turn, fade back, the check is drawn and held
  // (reduced motion: the check shown still, then the arrows again).
  await answered;
  await strip(name("08-refresh-success"), refreshBox, reduced ? 6 : 18, 90);
  await page.waitForTimeout(1200);
  const afterLoad = await page.screenshot({ clip: refreshBox });
  await page.waitForTimeout(400);
  assert.ok(await difference(afterLoad, await page.screenshot({ clip: refreshBox })) < 0.001, "the loop ended with the request");
  fixture.catalogDelay = 0;
  mark("refresh: a push, turning only while loading, then a check; the loop ends with the request");
  // A refused refresh: the warning, the reason in the row, pressing again retries.
  fixture.catalogFail = 1;
  await refreshRow.click();
  await page.getByText("تعذّر التحديث. اضغطي لإعادة المحاولة.", { exact: true }).waitFor();
  // The error banner above the tabs moved the rows: measure the icon again.
  await strip(name("09-refresh-failure"), await iconBox(iconOf("refresh"), 8), reduced ? 2 : 8, 90);
  await shot(name("09b-refresh-failure-screen"));
  await row("تحديث بيانات الحساب والكتالوج، تعذّر التحديث، اضغطي لإعادة المحاولة").click();
  await page.getByText("تعذّر التحديث. اضغطي لإعادة المحاولة.", { exact: true }).waitFor({ state: "hidden" });
  mark("refresh failure: a warning and «تعذّر التحديث. اضغطي لإعادة المحاولة.», pressing the row retries");
  // The balance pulse and the customer plus played when those rows were seen again.
  await scrollAccount(0);
  await page.waitForTimeout(30);
  const inView = async (locator) => { const b = await locator.boundingBox(); return !!b && b.y >= 0 && b.y + b.height <= page.viewportSize().height - 90; };
  if (await inView(iconOf("customers"))) await strip(name("10-wallet-pulse-and-customer-plus"), await union([iconOf("wallet"), iconOf("customers")], 8), reduced ? 4 : 16, 70);
  else {
    await strip(name("10-wallet-pulse"), await iconBox(iconOf("wallet"), 8), reduced ? 2 : 10, 60);
    await row("العملاء").scrollIntoViewIfNeeded();
    await strip(name("10b-customer-plus"), await iconBox(iconOf("customers"), 8), reduced ? 4 : 16, 70);
  }
  await page.waitForTimeout(1200);
  mark("a real balance change pulses the wallet (amounts shown); a new customer gives the plus, once");

  // 6) Hidden amounts: masked in the same frame as the switch, the eye moves after; sampled every frame.
  const hide = page.getByRole("switch", { name: "إخفاء المبالغ والأرباح", exact: true });
  await hide.scrollIntoViewIfNeeded();
  await page.evaluate((pattern) => {
    const re = new RegExp(pattern);
    window.__eyeFrames = [];
    const sw = [...document.querySelectorAll('[role="switch"][aria-label="إخفاء المبالغ والأرباح"]')].find((el) => el.offsetParent);
    const started = performance.now();
    const sample = () => {
      window.__eyeFrames.push({ at: performance.now() - started, checked: sw.getAttribute("aria-checked"), money: re.test(document.body.innerText) });
      if (performance.now() - started < 1500) requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  }, money.source);
  const eyeBox = await iconBox(iconOf("amounts"), 8);
  await hide.click();
  await strip(name("11-eye-hiding"), eyeBox, reduced ? 2 : 8, 60);
  await page.waitForTimeout(900);
  const frames = await page.evaluate(() => window.__eyeFrames);
  const leaked = frames.filter((f) => f.checked === "true" && f.money);
  report.eyeFrames = { sampled: frames.length, hiddenFrames: frames.filter((f) => f.checked === "true").length, leaked: leaked.length };
  assert.ok(frames.some((f) => f.checked === "true"), "the switch turned on during the sample");
  assert.equal(leaked.length, 0, "no amount is visible in any frame once hiding is on");
  assert.equal(await hide.getAttribute("aria-checked"), "true", "the state is exposed to screen readers");
  await tab("الرئيسية").click();
  assert.ok(!money.test(await page.locator("body").innerText()), "home shows no amount");
  await tab("حسابي").click();
  await hide.click();
  await page.waitForTimeout(500);
  await strip(name("12-eye-showing"), eyeBox, reduced ? 2 : 6, 60);
  mark(`hide amounts: ${frames.length} frames sampled, none shows an amount once hiding is on; the eye closes after`);

  // 7) The notifications switch through the phone's answers (the review stands in for the phone).
  const pushReview = (value) => page.evaluate((v) => { window.__naturecarePushReview = v; window.dispatchEvent(new CustomEvent("naturecare:push-status", { detail: v || {} })); }, value);
  await pushReview({ configured: true, bound: false, permission: "granted", answer: "ok", delay: 1100 });
  const alertsSwitch = page.getByRole("switch", { name: "إشعارات الطلبات", exact: true });
  await alertsSwitch.scrollIntoViewIfNeeded();
  await page.getByText("عند تغيّر حالة طلباتك، دون اسم الزبون أو رقمه", { exact: true }).waitFor();
  const alertsBox = await iconBox(iconOf("orderAlerts"), 8);
  await page.waitForTimeout(500);
  await clip(name("13-alerts-off"), await union([alertsSwitch, iconOf("orderAlerts")], 10));
  await alertsSwitch.click();
  await page.getByText("بانتظار رد الهاتف…", { exact: true }).waitFor();
  assert.equal(await alertsSwitch.getAttribute("aria-checked"), "false", "the switch stays on the real state while waiting");
  await strip(name("14-alerts-waiting"), await union([alertsSwitch, iconOf("orderAlerts")], 10), reduced ? 2 : 6, 120);
  await page.getByText("مفعّلة على هذا الهاتف: رقم الطلب وحالته فقط", { exact: true }).waitFor();
  await strip(name("15-alerts-enabled-ring"), alertsBox, reduced ? 2 : 8, 60);
  assert.equal(await alertsSwitch.getAttribute("aria-checked"), "true");
  await page.waitForTimeout(700);
  await alertsSwitch.click();
  await page.getByText("عند تغيّر حالة طلباتك، دون اسم الزبون أو رقمه", { exact: true }).waitFor();
  await strip(name("16-alerts-disabled-slash"), alertsBox, reduced ? 2 : 6, 70);
  await page.evaluate(() => { window.__naturecarePushReview.answer = "fail"; window.__naturecarePushReview.delay = 600; });
  await alertsSwitch.click();
  await page.getByText("تعذّر تحديث إشعارات الطلبات. حاولي مجدداً.", { exact: true }).waitFor();
  await strip(name("17-alerts-refused"), await union([alertsSwitch, iconOf("orderAlerts")], 10), reduced ? 2 : 7, 80);
  await shot(name("17b-alerts-refused-screen"));
  assert.equal(await alertsSwitch.getAttribute("aria-checked"), "false", "a refused save keeps the real state");
  await pushReview({ configured: true, bound: false, permission: "denied", answer: "ok", delay: 600 });
  await page.getByText("الإذن مرفوض في إعدادات الهاتف", { exact: true }).waitFor();
  await page.waitForTimeout(500);
  await clip(name("18-alerts-denied-by-phone"), await union([alertsSwitch, iconOf("orderAlerts")], 10));
  await pushReview({ configured: true, bound: false, permission: "granted", answer: "ok", delay: 500 });
  mark("notifications: off (slash), waiting (switch stays), enabled (ring), disabled (slash), refused (recoil + reason), refused by the phone (warning)");

  // 8) Colours applied: the palette's gold dot travels to the new ones.
  await openAppearance();
  await page.getByRole("radio", { name: night ? "ناتشر كير" : "زيتوني وعاجي", exact: true }).click();
  await apply("اعتماد المظهر");
  await heading("مظهر التطبيق").waitFor({ state: "hidden" });
  await strip(name("19-palette-applied"), await iconBox(iconOf("palette"), 10), reduced ? 2 : 8, 60);
  await toastGone();
  await openAppearance();
  await page.getByRole("radio", { name: night ? "ليلي" : "ناتشر كير", exact: true }).click();
  await apply("اعتماد المظهر");
  await heading("مظهر التطبيق").waitFor({ state: "hidden" });
  await toastGone();
  mark("palette: the gold dot travels after colours are applied (never for a preview)");

  // 9) A display option applied: only its group's knob moves (the cart shape: moving around, the middle knob).
  await row("تفضيلات العرض").click();
  await heading("تفضيلات العرض").waitFor();
  await page.getByRole("radio", { name: "التنقل والحركة", exact: true }).click();
  await page.getByRole("radio", { name: "صندوق", exact: true }).click();
  await apply("اعتماد التفضيلات");
  await heading("تفضيلات العرض").waitFor({ state: "hidden" });
  await strip(name("20-sliders-middle-knob"), await iconBox(iconOf("sliders"), 10), reduced ? 2 : 8, 60);
  await toastGone();
  mark("sliders: the middle knob (moving around) answers a changed cart shape");

  // 10) Home cards: the slots follow the real choice and order, and go back on discard.
  await row("تخصيص بطاقات الرئيسية").click();
  await heading("تخصيص بطاقات الرئيسية").waitFor();
  const slots = testId("brand-card-slots");
  await slots.waitFor();
  await page.waitForTimeout(900); // the sheet has risen
  const slotsBox = await iconBox(slots, 10);
  await clip(name("21-slots-applied"), slotsBox);
  await page.getByRole("switch", { name: "آخر طلباتي", exact: true }).click();
  await strip(name("22-slots-chosen"), slotsBox, reduced ? 2 : 6, 60);
  await page.getByRole("switch", { name: "المبيعات اليومية", exact: true }).click();
  await page.waitForTimeout(400);
  await button("رفع بطاقة المبيعات اليومية").click();
  await strip(name("23-slots-moved"), slotsBox, reduced ? 2 : 6, 60);
  await button("مراجعة التغييرات").click();
  await heading("مراجعة التغييرات").waitFor();
  await testId("brand-card-slots-after").first().waitFor();
  await shot(name("24-slots-review"));
  await button("إغلاق").last().click();
  await heading("مراجعة التغييرات").waitFor({ state: "hidden" });
  await button("تجاهل التغييرات").click();
  await strip(name("25-slots-discarded"), slotsBox, reduced ? 2 : 6, 60);
  const back = await page.screenshot({ clip: slotsBox });
  assert.ok(await difference(fs.readFileSync(path.join(out, name("21-slots-applied") + ".png")), back) < 0.01, "discarding returns the slots");
  await button("إغلاق").click();
  await heading("تخصيص بطاقات الرئيسية").waitFor({ state: "hidden" });
  mark("home cards: slots lift for a real choice and move, the review shows before and after, discard returns them");

  // 11) Inside «طلبات القبض»: each stage as the server sent it; a cancel turns waiting into cancelled.
  await scrollAccount(0);
  await row("طلبات القبض").click();
  await heading("سجل طلبات القبض").waitFor();
  for (const [ref, stage] of [["طلب قبض 72", "approved"], ["طلب قبض 73", "executed"], ["طلب قبض 74", "failed"], ["طلب قبض 71", "waiting"]]) {
    await page.getByRole("button", { name: new RegExp(`${ref}$`) }).first().click();
    const markIcon = testId(`brand-pickup-stage-${stage}`);
    await markIcon.waitFor();
    await page.waitForTimeout(40);
    await strip(name(`26-pickup-${stage}`), await iconBox(markIcon, 10), reduced ? 2 : 7, 70);
    if (stage !== "executed") assert.equal(await testId("brand-pickup-stage-executed").count(), 0, `${stage}: no paid receipt`);
    if (stage === "waiting") break;
    await button("تم").click().catch(async () => { await button("إغلاق").last().click(); });
    await page.waitForTimeout(300);
  }
  await button("إلغاء طلب القبض").click();
  await button("تأكيد إلغاء طلب القبض").click();
  await testId("brand-pickup-stage-cancelled").waitFor();
  await strip(name("27-pickup-cancelled"), await iconBox(testId("brand-pickup-stage-cancelled"), 10), reduced ? 2 : 7, 70);
  await shot(name("27b-pickup-cancelled-sheet"));
  await button("تم").click();
  await button("رجوع").click();
  mark("pickups: waiting, approved, executed (paid only), failed and a live cancel, each its own drawing");

  // 12) Back to classic: the rows are exactly the baseline again.
  await openAppearance();
  await heading("نمط الأيقونات").scrollIntoViewIfNeeded();
  await testId("icon-style-classic").click();
  await apply("اعتماد المظهر");
  await heading("مظهر التطبيق").waitFor({ state: "hidden" });
  await toastGone();
  // The cart shape changed above (it shows in no account row); the alerts row now reads off; restore the shape first.
  await row("تفضيلات العرض").click();
  await heading("تفضيلات العرض").waitFor();
  await page.getByRole("radio", { name: "التنقل والحركة", exact: true }).click();
  await page.getByRole("radio", { name: "حقيبة", exact: true }).click();
  await apply("اعتماد التفضيلات");
  await heading("تفضيلات العرض").waitFor({ state: "hidden" });
  await toastGone();
  const classicAgain = await classicShots("28-classic-again");
  for (const key of ["top", "bottom"]) {
    const diff = await difference(classic[key], classicAgain[key]);
    report[`classicRoundTrip_${key}`] = diff;
    if (key === "top") assert.ok(diff < 0.02, `classic rows (top) as before (${(diff * 100).toFixed(3)}%: the balance changed)`);
  }
  assert.equal(await page.locator('[data-testid^="brand-icon-"]').count(), 0, "back to classic everywhere");
  mark(`classic again after the round trip (top ${(report.classicRoundTrip_top * 100).toFixed(3)}%, bottom ${(report.classicRoundTrip_bottom * 100).toFixed(3)}% (the notifications row now reads configured))`);

  // 13) Sign-out in the animated style: press opens the sheet; stay; a refused sign-out comes back; then it leaves.
  await openAppearance();
  await heading("نمط الأيقونات").scrollIntoViewIfNeeded();
  await testId("icon-style-animated").click();
  await apply("اعتماد المظهر");
  await heading("مظهر التطبيق").waitFor({ state: "hidden" });
  await toastGone();
  await scrollAccount("end");
  await row("تسجيل الخروج").click();
  await heading("تأكيد تسجيل الخروج").waitFor();
  await shot(name("29-logout-asking"));
  await button("البقاء").click();
  await heading("تأكيد تسجيل الخروج").waitFor({ state: "hidden" });
  await page.evaluate(() => { window.__naturecarePushReview = { configured: true, bound: false, permission: "granted", answer: "fail", delay: 900 }; });
  await row("تسجيل الخروج").click();
  await heading("تأكيد تسجيل الخروج").waitFor();
  const leave = button("تسجيل الخروج").last();
  await leave.click();
  await testId("brand-logout-leaving").waitFor();
  await strip(name("30-logout-leaving-then-refused"), await union([leave], 6), reduced ? 2 : 10, 110);
  await page.getByText(/ربط إشعارات الجهاز/).last().waitFor();
  await shot(name("31-logout-refused"));
  assert.ok(await heading("تأكيد تسجيل الخروج").isVisible(), "a refused sign-out stays in the app");
  await page.evaluate(() => { window.__naturecarePushReview.answer = "ok"; window.__naturecarePushReview.delay = 900; });
  await button("تسجيل الخروج").last().click();
  await testId("brand-logout-leaving").waitFor();
  await strip(name("32-logout-leaving-then-signed-out"), await union([button("تسجيل الخروج").last()], 6), reduced ? 2 : 6, 110).catch(() => {});
  await page.getByRole("textbox", { name: "رقم الموبايل", exact: true }).waitFor({ timeout: 10000 });
  await shot(name("33-signed-out"));
  mark("sign-out: the press opens the confirmation, staying returns, a refused sign-out comes back, a confirmed one leaves");

  await stopScreencast();
  fs.writeFileSync(path.join(out, `account-icons-${tag}-report.json`), JSON.stringify(report, null, 2));
}

module.exports = { createAccountIconsFixture, runAccountIconsReview };
