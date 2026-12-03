// «نمط الأيقونات» (owner, 3 December 2026): the optional animated and interactive icons beside the classic ones, against
// synthetic server answers only. Walks the preference journey (cards, preview, choose, cancel, a refused write that keeps
// the classic icons with its explicit retry, waiting, success), proves the classic header and account rows are pixel for
// pixel unchanged after a full classic → animated → classic round trip (same cart and badge state, any differing pixel
// fails), then drives the hero icons from real events: the gear's adjust, press, launch entrance and recalled check, the
// bell's arrival, burst, 99+, read one, read all, muted (arrivals do not ring) and refused by the phone, the bag's
// flight and landing, quantities, opening, removal, undo, last removal, the three cart shapes, a refused add, and the
// checkout's waiting, lost answer and success. Amounts hidden by her setting never show while the icons change.
// Motion evidence: frame strips at device scale 2 started before the triggering event, each frame labelled with its time
// from the trigger (screenshot latency stretches the gaps; the labels give the real times).
//   REVIEW_ICONS=1 node tests/e2e/web-journey.cjs <web export> <evidence directory>
// Optional: DESIGN_THEME=night, DESIGN_TEXT_SIZE=larger, REDUCED_MOTION=1 (still states), ICONS_CARDS_ONLY=1 (stop after
// the preference journey), ICONS_SCREENCAST=1 (frames of the whole run for a motion recording).
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

function createIconsFixture(catalog) {
  const minutesAgo = (m) => new Date(Date.now() - m * 60000).toISOString();
  let next = 2;
  const state = {
    notices: [
      { id: "icons-1", kind: "general", title: "تحديث من الإدارة", body: "تذكير بمواعيد التوصيل", created_at: minutesAgo(30), read_at: null },
      { id: "icons-2", kind: "general", title: "رسالة الفريق", body: "اجتماع الفريق غداً", created_at: minutesAgo(50), read_at: null },
    ],
    extraUnread: 0,
    submits: 0,
    // Every send loses its answer (the order stays pending, the app's own retries included) until the review allows it.
    allowSend: false,
  };
  const now = () => new Date().toISOString();
  state.add = (count = 1) => {
    for (let i = 0; i < count; i++) {
      next += 1;
      state.notices.unshift({ id: "icons-" + next, kind: "general", title: `إشعار جديد ${next}`, body: "تحديث للمراجعة", created_at: now(), read_at: null });
    }
  };
  state.unread = () => state.notices.filter((notice) => !notice.read_at).length + state.extraUnread;
  /** Read on another device: the next refresh brings the new count. */
  state.readFirst = () => { const notice = state.notices.find((n) => !n.read_at); if (notice) notice.read_at = now(); };
  state.readAll = () => { for (const notice of state.notices) notice.read_at = notice.read_at ?? now(); state.extraUnread = 0; };
  /** Back to the state of the classic baseline: two unread. */
  state.baseline = () => {
    state.readAll();
    for (const id of ["icons-1", "icons-2"]) state.notices.find((n) => n.id === id).read_at = null;
  };
  state.route = (r, u, j) => {
    const name = u.pathname.split("/").pop();
    if (name === "marketer_activity") {
      j({ notices: state.notices, unread: state.unread(), followups: [] });
      return true;
    }
    if (name === "marketer_read_notice") {
      const { p_notice } = JSON.parse(r.request().postData() || "{}");
      for (const notice of state.notices) if (p_notice == null || notice.id === p_notice) notice.read_at = notice.read_at ?? now();
      if (p_notice == null) state.extraUnread = 0;
      j(null);
      return true;
    }
    if (name === "commerce_submit_order") {
      const ok = state.allowSend;
      state.submits += 1;
      // A slow answer each time, so the waiting state is visible.
      setTimeout(() => void Promise.resolve(ok ? j("o-icons") : r.abort("failed")).catch(() => {}), 1100);
      return true;
    }
    return false;
  };
  return state;
}

async function runIconsReview({ page, shot, out, fixture }) {
  const reduced = process.env.REDUCED_MOTION === "1";
  const night = process.env.DESIGN_THEME === "night";
  const larger = process.env.DESIGN_TEXT_SIZE === "larger";
  const cardsOnly = process.env.ICONS_CARDS_ONLY === "1";
  const view = page.viewportSize();
  const tag = [night ? "night" : "nature", view.width !== 390 ? String(view.width) : "", larger ? "larger" : "", reduced ? "still" : ""].filter(Boolean).join("-");
  const name = (n) => `icons-${tag}-${n}`;
  const report = { scope: "React Native Web export, synthetic server answers", viewport: view, theme: night ? "night" : "nature", textSize: larger ? "larger" : "normal", reducedMotion: reduced, checks: [] };
  const mark = (check) => { report.checks.push(check); console.log("icons-review:", check); };
  const button = (label) => page.getByRole("button", { name: label, exact: true });
  const heading = (label) => page.getByRole("heading", { name: label, exact: true });
  const tab = (label) => page.getByRole("tab", { name: label, exact: true });
  const testId = (id) => page.getByTestId(id);
  const brandCount = () => page.locator('[data-testid^="brand-icon-"], [data-testid^="brand-badge-"]').count();
  const gearButton = () => button("الإعدادات");
  const bellButton = () => page.getByRole("button", { name: /^الإشعارات/ }).first();
  const cartButton = () => page.getByRole("button", { name: /^السلة/ }).first();
  const bellBadge = () => testId("brand-badge-bell");
  const bagBadge = () => testId("brand-badge-bag");
  const toastGone = () => page.getByText("اعتُمدت التغييرات", { exact: true }).waitFor({ state: "hidden", timeout: 8000 }).catch(() => {});
  const sharp = require("sharp");
  const ink = night ? "#e8f0ea" : "#14301f";
  const ground = night ? "#0f1611" : "#ffffff";

  const union = async (locators, pad = 6) => {
    const boxes = (await Promise.all(locators.map((l) => l.boundingBox()))).filter(Boolean);
    const x = Math.max(0, Math.min(...boxes.map((b) => b.x)) - pad), y = Math.max(0, Math.min(...boxes.map((b) => b.y)) - pad);
    const right = Math.max(...boxes.map((b) => b.x + b.width)) + pad, bottom = Math.max(...boxes.map((b) => b.y + b.height)) + pad;
    return { x, y, width: Math.min(view.width - x, right - x), height: Math.min(view.height - y, bottom - y) };
  };
  const clip = async (n, box) => { const file = path.join(out, n + ".png"); await page.screenshot({ path: file, clip: box }); return file; };
  const headerBox = () => union([gearButton(), bellButton(), cartButton()], 10);
  // Frames of a motion at real size (deviceScaleFactor 2) laid side by side, each labelled with its time. With a trigger,
  // the first frame is taken before it ("قبل") and the rest are timed from the moment it fires.
  // `follow`: a locator the clip stays centred on (a sheet that grows or shrinks moves its rows; the clip moves with them).
  const strip = async (n, box, { count = 8, every = 60, trigger, follow } = {}) => {
    const frames = [], times = [];
    let start = Date.now(), fired = Promise.resolve(), at0 = box;
    for (let i = 0; i < count; i++) {
      if (i === 1 && trigger) { start = Date.now(); fired = Promise.resolve().then(trigger); }
      const at = Date.now();
      if (follow) {
        const b = await follow.boundingBox().catch(() => null);
        if (b) at0 = { ...box, x: Math.max(0, Math.min(view.width - box.width, b.x + b.width / 2 - box.width / 2)), y: Math.max(0, Math.min(view.height - box.height, b.y + b.height / 2 - box.height / 2)) };
      }
      frames.push(await page.screenshot({ clip: at0 }));
      times.push(i === 0 && trigger ? null : at - start);
      if (i < count - 1 && every) await page.waitForTimeout(every);
    }
    await fired;
    const meta = await sharp(frames[0]).metadata();
    const gap = 8, label = 30;
    const labels = times.map((t) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${meta.width}" height="${label}"><text x="${meta.width / 2}" y="21" font-family="sans-serif" font-size="18" text-anchor="middle" fill="${ink}">${t === null ? "before" : `+${t} ms`}</text></svg>`));
    await sharp({ create: { width: frames.length * (meta.width + gap) - gap, height: meta.height + label, channels: 4, background: ground } })
      .composite([...frames.map((input, i) => ({ input, left: i * (meta.width + gap), top: 0 })), ...labels.map((input, i) => ({ input, left: i * (meta.width + gap), top: meta.height }))])
      .png().toFile(path.join(out, n + ".png"));
    console.log("capture:", n);
    return frames;
  };
  // Pixels that differ at all (no tolerance): the classic icons must be identical.
  const differing = async (a, b) => {
    const [x, y] = await Promise.all([sharp(a).raw().toBuffer({ resolveWithObject: true }), sharp(b).raw().toBuffer({ resolveWithObject: true })]);
    if (x.info.width !== y.info.width || x.info.height !== y.info.height) return Number.POSITIVE_INFINITY;
    let changed = 0;
    for (let i = 0; i < x.data.length; i += x.info.channels) {
      if (x.data[i] !== y.data[i] || x.data[i + 1] !== y.data[i + 1] || x.data[i + 2] !== y.data[i + 2]) changed += 1;
    }
    return changed;
  };
  const received = () => page.evaluate(() => window.dispatchEvent(new Event("naturecare:notification-received")));
  const pushState = (detail) => page.evaluate((d) => window.dispatchEvent(new CustomEvent("naturecare:push-status", { detail: d })), detail);
  // The phone's encrypted storage on the web uses WebCrypto: a review switch makes the next writes slow or refused.
  const storageSwitch = () => page.evaluate(() => {
    const original = crypto.subtle.encrypt.bind(crypto.subtle);
    window.__iconSave = { mode: "ok", delay: 0 };
    crypto.subtle.encrypt = async (...args) => {
      const plan = window.__iconSave;
      if (plan.delay) await new Promise((done) => setTimeout(done, plan.delay));
      if (plan.mode === "fail") throw new Error("review: storage refused");
      return original(...args);
    };
  });
  await storageSwitch();
  const savePlan = (mode, delay = 0) => page.evaluate(([m, d]) => { window.__iconSave = { mode: m, delay: d }; }, [mode, delay]);
  const openAppearance = async () => {
    await tab("حسابي").click();
    await button("مظهر التطبيق").click();
    await heading("مظهر التطبيق").waitFor();
  };
  const checked = async (style) => (await testId(`icon-style-${style}`).getAttribute("aria-checked")) === "true";
  const review = async () => {
    await button("مراجعة التغييرات").click();
    await heading("مراجعة التغييرات").waitFor();
  };
  const apply = async () => { await review(); await button("اعتماد المظهر").click(); };
  // Both cards, the preview control and the changes bar fully on screen (360 wide, larger text included).
  const cardsInView = async (where) => {
    await button(reduced ? "عرض الحالات" : "تشغيل المعاينة").scrollIntoViewIfNeeded();
    const boxes = await Promise.all([testId("icon-style-classic"), testId("icon-style-animated"), button(reduced ? "عرض الحالات" : "تشغيل المعاينة")].map((l) => l.boundingBox()));
    const bar = await testId("changes-bar").boundingBox().catch(() => null);
    const floor = bar ? bar.y : view.height;
    for (const box of boxes) assert.ok(box && box.y >= 0 && box.y + box.height <= floor + 1 && box.x >= -1 && box.x + box.width <= view.width + 1, `${where}: cards and preview control fully visible`);
  };

  // ICONS_SCREENCAST=1: a CDP screencast of the whole review (where Playwright's video recording is unavailable).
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
    await cdp.send("Page.startScreencast", { format: "jpeg", quality: 82, everyNthFrame: 1, maxWidth: view.width * 2, maxHeight: view.height * 2 });
    stopScreencast = async () => {
      await cdp.send("Page.stopScreencast").catch(() => {});
      fs.writeFileSync(path.join(dir, "frames.json"), JSON.stringify(frames));
    };
  }
  const finish = async () => {
    await stopScreencast();
    fs.writeFileSync(path.join(out, `icons-${tag}-report.json`), JSON.stringify(report, null, 2));
  };

  // Sign in; the theme and text size of the run are applied first (classic icons).
  await page.getByRole("textbox", { name: "رقم الموبايل", exact: true }).fill("٠٩١٢٣٤٥٦٧٨");
  await page.getByRole("textbox", { name: "كلمة المرور", exact: true }).fill("good");
  await button("تسجيل الدخول").click();
  await heading("أهلاً ليلى").waitFor();
  if (night || larger) {
    await openAppearance();
    if (night) await page.getByRole("radio", { name: "ليلي", exact: true }).click();
    if (larger) await page.getByRole("radio", { name: "أكبر", exact: true }).click();
    await apply();
    await heading("مظهر التطبيق").waitFor({ state: "hidden" });
    await toastGone();
    await tab("الرئيسية").click();
  }
  await page.getByRole("button", { name: "الإشعارات، 2 غير مقروء", exact: true }).waitFor();
  await page.getByRole("button", { name: "السلة فارغة", exact: true }).waitFor();

  // 1) Classic is the default: no animated icon anywhere. Baselines of the header (2 unread, empty cart) and the rows.
  assert.equal(await brandCount(), 0, "classic draws no icon of the animated family");
  await page.waitForTimeout(1000);
  const headerArea = await headerBox();
  const classicHeader = await clip(name("01-classic-header"), headerArea);
  await tab("حسابي").click();
  await button("مظهر التطبيق").scrollIntoViewIfNeeded();
  await page.waitForTimeout(400);
  const rowsOf = () => union([button("مظهر التطبيق"), button("تفضيلات العرض"), button("تخصيص بطاقات الرئيسية")], 4);
  const classicRows = await clip(name("02-classic-account-rows"), await rowsOf());
  mark("classic is the default: header and account rows captured as the classic baseline");

  // 2) The preference: both cards, the same four icons in the same states, classic selected; the preview saves nothing.
  await button("مظهر التطبيق").click();
  await heading("مظهر التطبيق").waitFor();
  await heading("نمط الأيقونات").scrollIntoViewIfNeeded();
  assert.ok(await checked("classic"), "classic is selected for an existing account");
  assert.ok(!(await checked("animated")));
  await cardsInView("cards");
  await page.waitForTimeout(400);
  const cards = await union([testId("icon-style-classic"), testId("icon-style-animated")], 4);
  await clip(name("03-cards-classic"), cards);
  await shot(name("03b-sheet-cards-classic"));
  const preview = await union([testId("preview-gear"), testId("preview-bag")], 16);
  const previewBox = { ...preview, x: Math.max(0, preview.x - 70), width: Math.min(view.width - Math.max(0, preview.x - 70), preview.width + 80) };
  await strip(name("04-preview-play"), previewBox, { count: reduced ? 4 : 14, every: 90, trigger: () => button(reduced ? "عرض الحالات" : "تشغيل المعاينة").click() });
  assert.ok(await checked("classic"), "the preview does not change her choice");
  assert.equal(await testId("changes-bar").count(), 0, "nor create a change");
  // Adjust: another appearance choice turns the preview gear one tooth (nothing saved); discarded right after.
  const gearCell = await union([testId("preview-gear")], 8);
  await strip(name("04b-gear-adjust"), gearCell, { count: reduced ? 3 : 8, every: 40, follow: testId("preview-gear"), trigger: () => page.getByRole("radio", { name: "كبير", exact: true }).click() });
  await button("تجاهل التغييرات").click();
  await testId("changes-bar").waitFor({ state: "detached" });
  mark("cards: the same four icons in the same states, classic marked; the preview and an adjust step change nothing saved");

  // 3) Choosing «متحرّك وتفاعلي» previews it everywhere but saves nothing; leaving restores the classic header exactly.
  await testId("icon-style-animated").click();
  await testId("changes-bar").getByText("تغيير واحد", { exact: true }).waitFor();
  assert.ok(await checked("animated"));
  await testId("icon-style-saved").waitFor();
  await page.waitForTimeout(reduced ? 200 : 1700);
  await cardsInView("draft");
  await clip(name("05-cards-animated-draft"), cards);
  await shot(name("05b-sheet-cards-draft"));
  await review();
  await page.getByLabel("نمط الأيقونات: من كلاسيكي إلى متحرّك وتفاعلي", { exact: true }).waitFor();
  await page.waitForTimeout(400);
  await shot(name("06-review"));
  await button("إغلاق").last().click();
  await heading("مراجعة التغييرات").waitFor({ state: "hidden" });
  await button("إغلاق").click();
  await testId("changes-leave").waitFor();
  await button("الخروج دون حفظ").click();
  await heading("مظهر التطبيق").waitFor({ state: "hidden" });
  await page.waitForTimeout(500);
  assert.equal(await brandCount(), 0, "leaving without saving returns every icon to classic");
  await tab("الرئيسية").click();
  await page.waitForTimeout(1000);
  const afterCancel = await clip(name("07-classic-header-after-cancel"), headerArea);
  const cancelDiff = await differing(classicHeader, afterCancel);
  assert.equal(cancelDiff, 0, `the classic header is identical after the preview (${cancelDiff} pixels differ)`);
  mark("cancel restores: classic header identical to its baseline (0 pixels differ)");

  // 4) A refused write keeps classic, says so for her account and offers an explicit retry; the retry waits, then succeeds.
  await openAppearance();
  await heading("نمط الأيقونات").scrollIntoViewIfNeeded();
  await testId("icon-style-animated").click();
  await testId("changes-bar").getByText("تغيير واحد", { exact: true }).waitFor();
  await savePlan("fail", 350);
  await review();
  await page.waitForTimeout(500);
  const reviewGear = await union([testId("review-gear")], 8);
  await strip(name("08-review-gear-refused"), reviewGear, { count: reduced ? 4 : 12, every: 60, follow: testId("review-gear"), trigger: () => button("اعتماد المظهر").click() });
  const failure = "تعذّر حفظ المظهر لحسابك، وبقي المظهر السابق كما هو. أعيدي المحاولة.";
  await page.getByText(failure, { exact: true }).filter({ visible: true }).first().waitFor();
  await page.waitForTimeout(300);
  await shot(name("09-save-failed"));
  const retry = button("إعادة محاولة الحفظ").last();
  await retry.waitFor();
  assert.ok(await button("اعتماد المظهر").isEnabled(), "the apply button stays as a second way to retry");
  await savePlan("ok", 700);
  const reviewGearNow = await union([testId("review-gear")], 8);
  // The spinner while the write runs; on success the sheet closes at once (navigation never waits for the check), so the
  // check is seen on the header gear back home (12-home-recalled-check).
  // The toast is watched for from the start: the frames take longer than it stays.
  const toastSeen = page.getByText("اعتُمدت التغييرات", { exact: true }).waitFor({ timeout: 15000 })
    .then(() => page.screenshot({ path: path.join(out, name("11-save-success") + ".png") }));
  await strip(name("10-review-gear-saving"), reviewGearNow, { count: reduced ? 5 : 12, every: 60, follow: testId("review-gear"), trigger: () => retry.click() });
  await toastSeen;
  await heading("مظهر التطبيق").waitFor({ state: "hidden" });
  await savePlan("ok", 0);
  mark("save: a refused write keeps classic with an account-worded message and «إعادة محاولة الحفظ»; the retry waits for the real write, then confirms");
  if (cardsOnly) { await finish(); return; }

  // 5) Home within a few seconds of the save: the gear shows the check it did not see, once; then a press.
  await toastGone();
  await tab("الرئيسية").click();
  await testId("brand-icon-settings").waitFor();
  const animatedHeader = await headerBox();
  await strip(name("12-home-recalled-check"), animatedHeader, { count: reduced ? 3 : 16, every: 80 });
  await page.waitForTimeout(1200);
  await clip(name("13-animated-header-rest"), animatedHeader);
  assert.equal(await bellBadge().innerText(), "2");
  const gearBox = await gearButton().boundingBox();
  await page.mouse.move(gearBox.x + gearBox.width / 2, gearBox.y + gearBox.height / 2);
  await strip(name("13b-gear-pressed"), await union([gearButton()], 8), { count: reduced ? 2 : 5, every: 40, trigger: () => page.mouse.down() });
  await page.mouse.up();
  await tab("حسابي").waitFor();
  await tab("الرئيسية").click();
  await testId("brand-icon-settings").waitFor();
  mark("back home after the save: the gear shows the check of the save it did not see, once; a press squeezes and catches");

  // 6) Restored at launch without the classic icons flashing first; the launch entrance plays once.
  await page.addInitScript(() => {
    window.__classicFlash = false;
    const watch = () => {
      const observer = new MutationObserver(() => {
        const gear = document.querySelector('[aria-label="الإعدادات"]');
        if (gear && !gear.querySelector('[data-testid="brand-icon-settings"]')) window.__classicFlash = true;
        if (gear && gear.querySelector('[data-testid="brand-icon-settings"]')) observer.disconnect();
      });
      observer.observe(document.documentElement, { childList: true, subtree: true });
    };
    if (document.documentElement) watch(); else document.addEventListener("DOMContentLoaded", watch);
  });
  await page.reload();
  await testId("brand-icon-settings").waitFor();
  await strip(name("14-launch-entrance"), await headerBox(), { count: reduced ? 2 : 10, every: 50 });
  assert.equal(await page.evaluate(() => window.__classicFlash), false, "the saved animated style is the first one drawn after a restart");
  await storageSwitch();
  mark("restart: the animated style is restored per account and drawn first (no classic flash); the launch entrance plays once");

  // 7) A refresh with nothing new moves nothing.
  await page.waitForTimeout(1200);
  await received();
  await page.waitForTimeout(700);
  const still = await headerBox();
  const a = await page.screenshot({ clip: still });
  await page.waitForTimeout(90);
  const b = await page.screenshot({ clip: still });
  assert.equal(await differing(a, b), 0, "a refresh with nothing new moves nothing");
  mark("a refresh with nothing new: the header stays still (no replay)");

  // 8) The bell, every strip started before its event.
  const bellBox = await union([bellButton()], 14);
  await strip(name("15-bell-arrival"), bellBox, { count: reduced ? 3 : 12, every: 40, trigger: async () => { fixture.add(1); await received(); } });
  await page.getByRole("button", { name: "الإشعارات، 3 غير مقروء", exact: true }).waitFor();
  await page.waitForTimeout(5200); // a new burst after the 5 s window of the last ring
  await strip(name("16-bell-burst"), bellBox, { count: reduced ? 3 : 16, every: 40, trigger: async () => {
    fixture.add(1); await received(); fixture.add(1); await page.waitForTimeout(140); await received(); fixture.add(1); await page.waitForTimeout(140); await received();
  } });
  await page.getByRole("button", { name: "الإشعارات، 6 غير مقروء", exact: true }).waitFor();
  assert.equal(await bellBadge().innerText(), "6", "a burst is counted once, with every arrival");
  fixture.extraUnread = 120;
  await received();
  await page.getByRole("button", { name: `الإشعارات، ${fixture.unread()} غير مقروء`, exact: true }).waitFor();
  assert.equal(await bellBadge().innerText(), "99+");
  await page.waitForTimeout(600);
  await clip(name("17-bell-99plus"), bellBox);
  fixture.extraUnread = 0;
  await received();
  await page.getByRole("button", { name: "الإشعارات، 6 غير مقروء", exact: true }).waitFor();
  await page.waitForTimeout(400);
  await strip(name("18-bell-read-one"), bellBox, { count: reduced ? 3 : 8, every: 40, trigger: async () => { fixture.readFirst(); await received(); } });
  await page.getByRole("button", { name: "الإشعارات، 5 غير مقروء", exact: true }).waitFor();
  // Reading one from the centre (the app's own path) updates the count too.
  await bellButton().click();
  await heading("الإشعارات").waitFor();
  await page.getByRole("button", { name: /غير مقروء، تحديد كمقروء$/ }).first().click();
  await page.getByText("4 غير مقروء", { exact: true }).waitFor();
  await button("إغلاق مركز الإشعارات").click();
  await heading("الإشعارات").waitFor({ state: "hidden" });
  await page.getByRole("button", { name: "الإشعارات، 4 غير مقروء", exact: true }).waitFor();
  await page.waitForTimeout(400);
  await strip(name("19-bell-read-all"), bellBox, { count: reduced ? 3 : 10, every: 40, trigger: async () => { fixture.readAll(); await received(); } });
  await bellBadge().waitFor({ state: "detached" });
  await page.getByRole("button", { name: "الإشعارات", exact: true }).waitFor();
  await strip(name("20-bell-muted"), bellBox, { count: reduced ? 3 : 8, every: 50, trigger: () => pushState({ configured: true, bound: false, permission: "granted" }) });
  await page.getByRole("button", { name: "الإشعارات، تنبيهات التطبيق متوقفة", exact: true }).waitFor();
  // Muted: an arrival does not ring; the badge alone answers.
  await strip(name("21-bell-muted-arrival"), bellBox, { count: reduced ? 3 : 10, every: 40, trigger: async () => { fixture.add(1); await received(); } });
  await page.getByRole("button", { name: "الإشعارات، 1 غير مقروء، تنبيهات التطبيق متوقفة", exact: true }).waitFor();
  await strip(name("22-bell-muted-to-denied"), bellBox, { count: reduced ? 3 : 12, every: 50, trigger: () => pushState({ configured: true, bound: true, permission: "denied" }) });
  await page.getByRole("button", { name: "الإشعارات، 1 غير مقروء، إذن الإشعارات مرفوض في إعدادات الهاتف", exact: true }).waitFor();
  await bellButton().click();
  await testId("bell-mode-note").getByText(/إذن الإشعارات مرفوض في إعدادات الهاتف/).waitFor();
  await shot(name("23-centre-denied-note"));
  await button("إغلاق مركز الإشعارات").click();
  await heading("الإشعارات").waitFor({ state: "hidden" });
  await pushState({ configured: false, bound: false, permission: "unavailable" });
  fixture.readAll();
  await received();
  await page.getByRole("button", { name: "الإشعارات", exact: true }).waitFor();
  mark("bell: arrival, burst counted once (one ring), 99+, read one, read all, muted (slash, arrivals only pulse) and refused (warning after the slash leaves)");

  // 9) The bag: a product flies in and lands, a quick add, the three cart shapes, opening, quantities, removal, undo.
  await tab("المنتجات").click();
  await button("كل المنتجات").click();
  await button("كريم مرطّب").click();
  const add = button("أضيفي إلى السلة");
  await add.waitFor();
  await add.scrollIntoViewIfNeeded();
  const bagArea = await union([cartButton()], 16);
  await strip(name("24-bag-flight-and-landing"), { x: 0, y: 0, width: view.width, height: Math.min(view.height, 420) }, { count: reduced ? 3 : 12, every: 40, trigger: () => add.click() });
  await page.getByRole("button", { name: "السلة، 1 قطعة", exact: true }).waitFor();
  await bagBadge().getByText("1", { exact: true }).waitFor();
  await page.waitForTimeout(500);
  await clip(name("25-bag-one"), bagArea);
  await button("رجوع").click();
  await button("إضافة سريعة: سيروم فيتامين سي").click();
  await add.waitFor();
  await add.click();
  await page.getByRole("button", { name: "السلة، 2 قطعة", exact: true }).waitFor();
  await button("إغلاق").first().click();
  await page.waitForTimeout(500);
  for (const [label, file] of [["صندوق", "box"], ["سلة", "basket"], ["حقيبة", "bag"]]) {
    await tab("حسابي").click();
    await button("تفضيلات العرض").click();
    await heading("تفضيلات العرض").waitFor();
    await page.getByRole("radio", { name: "التنقل والحركة", exact: true }).click();
    await page.getByRole("radio", { name: label, exact: true }).click();
    await button("مراجعة التغييرات").click();
    await button("اعتماد التفضيلات").click();
    await heading("تفضيلات العرض").waitFor({ state: "hidden" });
    await tab("المنتجات").click();
    await toastGone();
    await page.waitForTimeout(300);
    await clip(name(`26-shape-${file}`), await union([cartButton()], 12));
  }
  mark("bag: flight then landing (badge changes on landing), quick add, the chosen cart shape kept (bag, basket, box)");
  // Opening: the press leads to the cart, where the bag beside the count opens (the bag's place in the header).
  const opening = { ...bagArea, x: Math.max(0, bagArea.x - 20), width: Math.min(view.width, bagArea.width + 60) };
  await strip(name("27-cart-open"), opening, { count: reduced ? 3 : 10, every: 40, trigger: () => cartButton().click() });
  await testId("cart-state").waitFor();
  const cartMark = await union([testId("cart-state")], 12);
  await strip(name("28-cart-increase"), cartMark, { count: reduced ? 3 : 8, every: 40, trigger: () => button("زيادة كريم مرطّب").click() });
  await testId("cart-state").getByText("3", { exact: true }).waitFor();
  await strip(name("29-cart-remove"), cartMark, { count: reduced ? 3 : 10, every: 40, trigger: () => button("إزالة سيروم فيتامين سي من السلة").click() });
  await testId("cart-state").getByText("2", { exact: true }).waitFor();
  await strip(name("30-cart-undo"), cartMark, { count: reduced ? 3 : 8, every: 40, trigger: () => button("تراجع").click() });
  await testId("cart-state").getByText("3", { exact: true }).waitFor();
  await button("إزالة سيروم فيتامين سي من السلة").click();
  await testId("cart-state").getByText("2", { exact: true }).waitFor();
  await strip(name("31-cart-emptied"), cartMark, { count: reduced ? 3 : 10, every: 40, trigger: () => button("إزالة كريم مرطّب من السلة").click() });
  await testId("cart-state").getByText("0", { exact: true }).waitFor();
  await button("تراجع").click();
  await testId("cart-state").getByText("2", { exact: true }).waitFor();
  mark("cart: opening, more of a product, removal, undo with the real count, the last removal back to the light posture");

  // 10) The checkout: the bag waits inside the send button; the answer is lost (twice: the app retries once), the bag
  //     objects and keeps its warning mark beside the reason; no success.
  await button("إتمام الطلب").click();
  await heading("إتمام الطلب").waitFor();
  await page.fill('input[aria-label="اسم الزبون"]', "هدى");
  await page.fill('input[aria-label="رقم موبايل الزبون"]', "0944000222");
  await page.click('[aria-label="التالي"]');
  await button("اختاري المحافظة").click();
  await page.getByRole("textbox", { name: "ابحثي عن منطقة أو محافظة", exact: true }).fill("مزه");
  await page.getByRole("radio", { name: "المزة، دمشق", exact: true }).click();
  await page.getByRole("heading", { name: "أين يصل الطلب؟", exact: true }).waitFor({ state: "detached" });
  await page.fill('textarea[aria-label="العنوان التفصيلي"], input[aria-label="العنوان التفصيلي"]', "شارع المزة بجانب الحديقة");
  await page.click('[aria-label="مراجعة السعر وأجرة التوصيل"]');
  await page.waitForSelector("text=المطلوب من الزبون");
  const send = page.getByRole("button", { name: /^تأكيد (وإرسال الطلب|الإرسال والتحقق)$/ });
  await send.scrollIntoViewIfNeeded();
  await testId("brand-order-ready").waitFor();
  const lost = (n) => new Promise((done) => { let seen = 0; const on = (request) => { if (request.url().includes("commerce_submit_order") && ++seen === n) { page.off("requestfailed", on); done(); } }; page.on("requestfailed", on); });
  const bothLost = lost(2);
  await send.click();
  await testId("brand-order-sending").waitFor();
  await page.waitForTimeout(300);
  const sendWaiting = await send.boundingBox();
  await strip(name("32-send-waiting"), { x: 0, y: Math.max(0, sendWaiting.y - 8), width: view.width, height: sendWaiting.height + 16 }, { count: reduced ? 2 : 5, every: 120, follow: send });
  await bothLost;
  // Timed from the lost answer: the bag objects inside the button and keeps its mark.
  const sendNow = await send.boundingBox();
  const sendBox = { x: 0, y: Math.max(0, sendNow.y - 8), width: view.width, height: sendNow.height + 16 };
  await strip(name("33-send-lost-answer"), sendBox, { count: reduced ? 3 : 10, every: 40, follow: send });
  await testId("brand-order-failed").waitFor();
  await page.waitForTimeout(600);
  await shot(name("33b-send-failed-screen"));
  assert.equal(await testId("brand-order-sent").count(), 0, "no success after a failure");
  assert.ok(await testId("brand-order-failed").isVisible(), "the family's bag with its warning stays on the button (no paper plane)");
  mark("checkout: the bag waits while the server answers; a lost answer shows the bag objecting with a warning mark in the button's ink, no success");

  // 11) A refused add: the order is pending, so a new product cannot be added; the header bag objects, nothing is added.
  await button("رجوع").click();
  await tab("المنتجات").click();
  await button("سيروم فيتامين سي").click();
  await add.waitFor();
  await add.scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  await strip(name("34-bag-refused-add"), await union([cartButton()], 16), { count: reduced ? 8 : 12, every: 40, trigger: () => add.click() });
  await page.getByText("أكملي التحقق من الطلب السابق أولاً.", { exact: true }).filter({ visible: true }).first().waitFor();
  await page.getByRole("button", { name: "السلة، 2 قطعة", exact: true }).waitFor();
  mark("refused add: the bag objects (no success, the count stays), the reason is on the screen");

  // 12) The check succeeds: the order exists, then the bag's check.
  await button("رجوع").click();
  fixture.allowSend = true;
  await button("تحقق الآن").click();
  await send.scrollIntoViewIfNeeded();
  await send.click();
  await page.getByText("استلم النظام طلبك", { exact: false }).first().waitFor({ timeout: 12000 });
  await testId("brand-order-sent").waitFor();
  await strip(name("35-send-success"), await union([button("أُرسل الطلب")], 6), { count: reduced ? 2 : 6, every: 60 });
  await shot(name("35b-order-sent"));
  mark("checkout: the check appears only once the server created the order");

  // 13) Hidden amounts stay hidden while the style changes; then the full round trip back to classic must be identical.
  await button("العودة إلى طلباتي").click();
  await tab("حسابي").click();
  await page.getByRole("switch", { name: "إخفاء المبالغ والأرباح", exact: true }).click();
  await tab("الرئيسية").click();
  await heading("أهلاً ليلى").waitFor();
  const money = /\d[\d,٬]*\s*ل\.س/;
  const homeText = () => page.locator("body").innerText();
  assert.ok(!money.test(await homeText()), "home shows no amount once hidden");
  await openAppearance();
  await heading("نمط الأيقونات").scrollIntoViewIfNeeded();
  await testId("icon-style-classic").click();
  await apply();
  await heading("مظهر التطبيق").waitFor({ state: "hidden" });
  await tab("الرئيسية").click();
  for (let i = 0; i < 4; i++) { assert.ok(!money.test(await homeText()), "no amount appears while the icons switch"); await page.waitForTimeout(120); }
  assert.equal(await brandCount(), 0, "back to classic everywhere");
  // The same state as the baseline: no sheet or toast over the header, 2 unread, an empty cart, settled.
  await toastGone();
  fixture.baseline();
  await received();
  await page.getByRole("button", { name: "الإشعارات، 2 غير مقروء", exact: true }).waitFor();
  await page.getByRole("button", { name: "السلة فارغة", exact: true }).waitFor();
  assert.equal(await page.getByRole("dialog").count(), 0, "no sheet is open");
  await page.waitForTimeout(1200);
  const roundTrip = await clip(name("36-classic-header-after-round-trip"), await headerBox());
  const headerDiff = await differing(classicHeader, roundTrip);
  assert.equal(headerDiff, 0, `classic header after classic → animated → classic identical to its baseline (${headerDiff} pixels differ)`);
  await tab("حسابي").click();
  await button("مظهر التطبيق").scrollIntoViewIfNeeded();
  await page.waitForTimeout(400);
  const rowsAgain = await clip(name("37-classic-account-rows-after-round-trip"), await rowsOf());
  const rowsDiff = await differing(classicRows, rowsAgain);
  assert.equal(rowsDiff, 0, `account rows identical to the classic baseline (${rowsDiff} pixels differ)`);
  report.classicRoundTrip = { header: headerDiff, rows: rowsDiff };
  mark("hidden amounts never shown; after the full round trip the classic header and rows are identical to the baseline (0 pixels differ)");
  await finish();
}

module.exports = { createIconsFixture, runIconsReview };
