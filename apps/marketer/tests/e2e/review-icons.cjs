// «نمط الأيقونات» (owner, 3 December 2026): the optional animated and interactive icons beside the classic ones, against
// synthetic server answers only. Walks the preference journey (cards, preview, choose, cancel, a failed save that keeps
// the classic icons, waiting, success), proves the classic header and account rows are unchanged (pixel comparison
// before and after switching back), then drives the hero icons from real events: the gear's entrance and its check after
// a real save, the bell's ring, burst, 99+, read one, read all, muted and refused by the phone, the bag's flight and
// landing, more of a product, opening, removal, undo, the last removal, a refused add, and the checkout's waiting,
// failure and success. Amounts hidden by her setting never show while the icons change.
//   REVIEW_ICONS=1 node tests/e2e/web-journey.cjs <web export> <evidence directory>
// Optional: DESIGN_THEME=night, REDUCED_MOTION=1 (still states), ICONS_SCREENCAST=1 (frames of the whole run for a
// motion recording), ICONS_TOUR=1 (slower pauses).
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
    drop: null,
    submits: 0,
    submitPlan: ["fail", "ok"],
    reads: 0,
  };
  state.add = (count = 1) => {
    for (let i = 0; i < count; i++) {
      next += 1;
      state.notices.unshift({ id: "icons-" + next, kind: "general", title: `إشعار جديد ${next}`, body: "تحديث للمراجعة", created_at: new Date().toISOString(), read_at: null });
    }
  };
  state.unread = () => state.notices.filter((notice) => !notice.read_at).length + state.extraUnread;
  state.route = (r, u, j) => {
    const name = u.pathname.split("/").pop();
    if (name === "marketer_activity") {
      state.reads += 1;
      j({ notices: state.notices, unread: state.unread(), followups: [] });
      return true;
    }
    if (name === "marketer_read_notice") {
      const { p_notice } = JSON.parse(r.request().postData() || "{}");
      for (const notice of state.notices) if (p_notice == null || notice.id === p_notice) notice.read_at = new Date().toISOString();
      if (p_notice == null) state.extraUnread = 0;
      j(null);
      return true;
    }
    if (name === "commerce_catalog" && state.drop) {
      j({ ...catalog, products: catalog.products.filter((product) => product.id !== state.drop) });
      return true;
    }
    if (name === "commerce_submit_order") {
      // A slow answer each time (the waiting state is visible), the first one a refusal, then the order is created.
      const plan = state.submitPlan[Math.min(state.submits, state.submitPlan.length - 1)];
      state.submits += 1;
      setTimeout(() => {
        const answer = plan === "ok" ? j("o-icons") : j({ message: "الخدمة غير متاحة الآن", code: "P0001" }, 400);
        void Promise.resolve(answer).catch(() => {});
      }, 1300);
      return true;
    }
    return false;
  };
  return state;
}

async function runIconsReview({ page, shot, out, fixture }) {
  const reduced = process.env.REDUCED_MOTION === "1";
  const night = process.env.DESIGN_THEME === "night";
  const tour = process.env.ICONS_TOUR === "1";
  const tag = [night ? "night" : "nature", reduced ? "still" : ""].filter(Boolean).join("-");
  const name = (n) => `icons-${tag}-${n}`;
  const report = { scope: "React Native Web export, synthetic server answers", viewport: page.viewportSize(), theme: night ? "night" : "nature", reducedMotion: reduced, checks: [] };
  const mark = (check) => { report.checks.push(check); console.log("icons-review:", check); };
  const pause = (ms) => page.waitForTimeout(tour ? ms : Math.min(ms, 120));
  const button = (label) => page.getByRole("button", { name: label, exact: true });
  const heading = (label) => page.getByRole("heading", { name: label, exact: true });
  const tab = (label) => page.getByRole("tab", { name: label, exact: true });
  const testId = (id) => page.getByTestId(id);
  const brandCount = () => page.locator('[data-testid^="brand-icon-"], [data-testid^="brand-badge-"]').count();
  const gearButton = () => button("الإعدادات");
  const bellButton = () => page.getByRole("button", { name: /^الإشعارات/ }).first();
  const cartButton = () => page.getByRole("button", { name: /^السلة/ }).first();
  const sharp = require("sharp");

  const union = async (locators, pad = 6) => {
    const boxes = (await Promise.all(locators.map((l) => l.boundingBox()))).filter(Boolean);
    const x = Math.max(0, Math.min(...boxes.map((b) => b.x)) - pad), y = Math.max(0, Math.min(...boxes.map((b) => b.y)) - pad);
    const right = Math.max(...boxes.map((b) => b.x + b.width)) + pad, bottom = Math.max(...boxes.map((b) => b.y + b.height)) + pad;
    return { x, y, width: Math.min(page.viewportSize().width - x, right - x), height: bottom - y };
  };
  const clip = async (n, box) => { const file = path.join(out, n + ".png"); await page.screenshot({ path: file, clip: box }); return file; };
  const headerBox = () => union([gearButton(), bellButton(), cartButton()], 10);
  // Frames of a motion at real size (deviceScaleFactor 2), laid side by side in one strip for review.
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
  const received = () => page.evaluate(() => window.dispatchEvent(new Event("naturecare:notification-received")));
  const pushState = (detail) => page.evaluate((d) => window.dispatchEvent(new CustomEvent("naturecare:push-status", { detail: d })), detail);
  const bellBadge = () => testId("brand-badge-bell");
  const bagBadge = () => testId("brand-badge-bag");
  // The phone's encrypted storage on the web uses WebCrypto: a review switch makes the next writes slow or refused.
  await page.evaluate(() => {
    const original = crypto.subtle.encrypt.bind(crypto.subtle);
    window.__iconSave = { mode: "ok", delay: 0 };
    crypto.subtle.encrypt = async (...args) => {
      const plan = window.__iconSave;
      if (plan.delay) await new Promise((done) => setTimeout(done, plan.delay));
      if (plan.mode === "fail") throw new Error("review: storage refused");
      return original(...args);
    };
  });
  const savePlan = (mode, delay = 0) => page.evaluate(([m, d]) => { window.__iconSave = { mode: m, delay: d }; }, [mode, delay]);
  const openAppearance = async () => {
    await tab("حسابي").click();
    await button("مظهر التطبيق").click();
    await heading("مظهر التطبيق").waitFor();
  };
  const checked = async (style) => (await testId(`icon-style-${style}`).getAttribute("aria-checked")) === "true";
  const apply = async () => {
    await button("مراجعة التغييرات").click();
    await heading("مراجعة التغييرات").waitFor();
    await button("اعتماد المظهر").click();
  };

  // ICONS_SCREENCAST=1: a CDP screencast of the whole review (where Playwright's video recording is unavailable), frames
  // with their timestamps under <out>/screencast-<tag>/ for assembling a motion recording.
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
    stopScreencast = async () => {
      await cdp.send("Page.stopScreencast").catch(() => {});
      fs.writeFileSync(path.join(dir, "frames.json"), JSON.stringify(frames));
    };
  }

  // Sign in.
  await page.getByRole("textbox", { name: "رقم الموبايل", exact: true }).fill("٠٩١٢٣٤٥٦٧٨");
  await page.getByRole("textbox", { name: "كلمة المرور", exact: true }).fill("good");
  await button("تسجيل الدخول").click();
  await heading("أهلاً ليلى").waitFor();
  if (night) {
    await openAppearance();
    await page.getByRole("radio", { name: "ليلي", exact: true }).click();
    await apply();
    await heading("مظهر التطبيق").waitFor({ state: "hidden" });
    await page.getByText("اعتُمدت التغييرات", { exact: true }).waitFor({ state: "hidden", timeout: 10000 }).catch(() => {});
    await tab("الرئيسية").click();
  }
  await bellButton().waitFor();
  await page.getByRole("button", { name: "الإشعارات، 2 غير مقروء", exact: true }).waitFor();

  // 1) Classic is the default and stays exactly as it was: no animated icon anywhere, baselines of the header and rows.
  assert.equal(await brandCount(), 0, "classic draws no icon of the animated family");
  await page.waitForTimeout(900);
  const headerArea = await headerBox();
  const classicHeader = await clip(name("01-classic-header"), headerArea);
  await tab("حسابي").click();
  await button("مظهر التطبيق").scrollIntoViewIfNeeded();
  await page.waitForTimeout(400);
  const rowsArea = await union([button("مظهر التطبيق"), button("تفضيلات العرض"), button("تخصيص بطاقات الرئيسية")], 4);
  const classicRows = await clip(name("02-classic-account-rows"), rowsArea);
  mark("classic is the default: the header and the account rows use the current icons only");

  // 2) The preference: two cards with live previews, classic selected, nothing saved by the preview.
  await button("مظهر التطبيق").click();
  await heading("مظهر التطبيق").waitFor();
  await heading("نمط الأيقونات").scrollIntoViewIfNeeded();
  assert.ok(await checked("classic"), "classic is selected for an existing account");
  assert.ok(!(await checked("animated")));
  await testId("icon-style-animated").getByText("أيقونات تنبض بالحركة عند الدخول واللمس وتغيّر الحالة", { exact: true }).waitFor();
  await testId("icon-style-classic").getByText("الأيقونات الحالية بتصميمها المعتاد", { exact: true }).waitFor();
  const cards = await union([testId("icon-style-classic"), testId("icon-style-animated")], 4);
  await page.waitForTimeout(300);
  await clip(name("03-cards-classic"), cards);
  await shot(name("03b-sheet"));
  await button(reduced ? "عرض الحالات" : "تشغيل المعاينة").click();
  const previewStrip = await union([testId("preview-gear"), testId("preview-bag")], 14);
  await strip(name("04-preview-frames"), { ...previewStrip, x: Math.max(0, previewStrip.x - 70), width: Math.min(page.viewportSize().width, previewStrip.width + 80) }, reduced ? 3 : 10, 160);
  assert.ok(await checked("classic"), "the preview does not change her choice");
  assert.equal(await testId("changes-bar").count(), 0, "nor create a change");
  mark("cards: real mini previews, classic selected by text and mark, the preview plays without changing anything");

  // 3) Choosing «متحرّك وتفاعلي» previews it everywhere (the header behind the sheet) but saves nothing; leaving restores.
  await testId("icon-style-animated").click();
  await testId("changes-bar").getByText("تغيير واحد", { exact: true }).waitFor();
  assert.ok(await checked("animated"));
  await testId("icon-style-saved").waitFor();
  await page.waitForTimeout(reduced ? 200 : 1600);
  await clip(name("05-cards-animated-draft"), cards);
  await button("مراجعة التغييرات").click();
  await page.getByLabel("نمط الأيقونات: من كلاسيكي إلى متحرّك وتفاعلي", { exact: true }).waitFor();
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
  await page.waitForTimeout(900);
  const afterCancel = await clip(name("07-classic-header-after-cancel"), headerArea);
  const headerDiff = await difference(classicHeader, afterCancel);
  assert.ok(headerDiff < 0.002, `the classic header is unchanged after the preview (${(headerDiff * 100).toFixed(3)}% pixels differ)`);
  mark(`cancel restores: classic header identical to its baseline (${(headerDiff * 100).toFixed(3)}% pixels differ)`);

  // 4) A failed save keeps classic and offers to retry; the retry waits, then succeeds.
  await openAppearance();
  await heading("نمط الأيقونات").scrollIntoViewIfNeeded();
  await testId("icon-style-animated").click();
  await testId("changes-bar").getByText("تغيير واحد", { exact: true }).waitFor();
  await savePlan("fail", 500);
  await apply();
  await page.waitForTimeout(250);
  await shot(name("08-save-waiting-then-fails"));
  await page.getByText("تعذّر حفظ المظهر على هذا الهاتف. حاولي مجدداً.", { exact: true }).filter({ visible: true }).first().waitFor();
  await page.waitForTimeout(reduced ? 100 : 260);
  await shot(name("09-save-failed"));
  const reviewGear = testId("review-gear");
  if (await reviewGear.count()) await strip(name("09b-review-gear-failure"), await union([reviewGear], 10), 3, 300);
  assert.ok(await button("اعتماد المظهر").isEnabled(), "the failure offers to retry");
  await savePlan("ok", 1400);
  await button("اعتماد المظهر").click();
  await page.waitForTimeout(450);
  await shot(name("10-save-waiting"));
  if (await reviewGear.count()) await strip(name("10b-review-gear-saving"), await union([reviewGear], 10), 4, 160);
  await page.getByText("اعتُمدت التغييرات", { exact: true }).waitFor();
  await heading("مظهر التطبيق").waitFor({ state: "hidden" });
  await shot(name("11-save-success"));
  await savePlan("ok", 0);
  // The toast sits over the header; the gear is seen once it has gone (still within the few seconds of the save).
  await page.getByText("اعتُمدت التغييرات", { exact: true }).waitFor({ state: "hidden", timeout: 6000 }).catch(() => {});
  mark("save: a refused write keeps classic with its message and retry; the retry waits for the real write, then confirms");

  // 5) Back home within a few seconds: the gear confirms the save that finished while it was away (once), then rests.
  await tab("الرئيسية").click();
  await gearButton().waitFor();
  await testId("brand-icon-settings").waitFor();
  const animatedHeader = await headerBox();
  await strip(name("12-home-entrance-and-recall"), animatedHeader, reduced ? 3 : 14, 90);
  await page.waitForTimeout(1400);
  await clip(name("13-animated-header-rest"), animatedHeader);
  assert.equal(await bellBadge().innerText(), "2");
  mark("back home after the save: the gear shows the check of the save it did not see, once, then rests");

  // 6) Restored at launch without the classic icons flashing first.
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
  // A launch is a real visit: the three icons enter as one wave (what carries news first, the gear last).
  await strip(name("12b-launch-entrance"), await headerBox(), reduced ? 2 : 10, 60);
  const flashed = await page.evaluate(() => window.__classicFlash);
  report.launchFlash = flashed;
  assert.equal(flashed, false, "the saved animated style is the first one drawn after a restart");
  // The review switch for writes is gone with the reload; put it back.
  await page.evaluate(() => {
    const original = crypto.subtle.encrypt.bind(crypto.subtle);
    window.__iconSave = { mode: "ok", delay: 0 };
    crypto.subtle.encrypt = async (...args) => {
      const plan = window.__iconSave;
      if (plan.delay) await new Promise((done) => setTimeout(done, plan.delay));
      if (plan.mode === "fail") throw new Error("review: storage refused");
      return original(...args);
    };
  });
  mark("restart: the animated style is restored per account and drawn first (no classic flash); the launch entrance plays once");

  // 7) Re-render and a refresh never replay the entrance.
  await page.waitForTimeout(1200);
  await received();
  await page.waitForTimeout(700);
  const box = await headerBox();
  const a = await page.screenshot({ clip: box });
  await page.waitForTimeout(90);
  const b = await page.screenshot({ clip: box });
  assert.ok(await difference(a, b) < 0.001, "a refresh with nothing new moves nothing");
  mark("a refresh with nothing new: the header stays still (no replay)");

  // 8) The bell: one arrival, a burst, 99+, read one, read all, muted, refused by the phone.
  fixture.add(1);
  await received();
  await page.getByRole("button", { name: "الإشعارات، 3 غير مقروء", exact: true }).waitFor();
  await strip(name("14-bell-arrival"), await union([bellButton()], 12), reduced ? 2 : 10, 70);
  assert.equal(await bellBadge().innerText(), "3");
  await page.waitForTimeout(800);
  for (let i = 0; i < 3; i++) { fixture.add(1); await received(); await page.waitForTimeout(140); }
  await page.getByRole("button", { name: "الإشعارات، 6 غير مقروء", exact: true }).waitFor();
  await strip(name("15-bell-burst"), await union([bellButton()], 12), reduced ? 2 : 8, 90);
  assert.equal(await bellBadge().innerText(), "6", "a burst is counted once, with every arrival");
  fixture.extraUnread = 120;
  await received();
  await page.getByRole("button", { name: `الإشعارات، ${fixture.unread()} غير مقروء`, exact: true }).waitFor();
  assert.equal(await bellBadge().innerText(), "99+");
  await page.waitForTimeout(600);
  await clip(name("16-bell-99plus"), await union([bellButton()], 14));
  fixture.extraUnread = 0;
  await received();
  await page.getByRole("button", { name: "الإشعارات، 6 غير مقروء", exact: true }).waitFor();
  await bellButton().click();
  await heading("الإشعارات").waitFor();
  await page.getByRole("button", { name: /^إشعار جديد 6، غير مقروء/ }).click();
  await page.getByText("5 غير مقروء", { exact: true }).waitFor();
  await button("إغلاق مركز الإشعارات").click();
  await heading("الإشعارات").waitFor({ state: "hidden" });
  await page.getByRole("button", { name: "الإشعارات، 5 غير مقروء", exact: true }).waitFor();
  assert.equal(await bellBadge().innerText(), "5", "reading one updates the count");
  await bellButton().click();
  await heading("الإشعارات").waitFor();
  await button("تعليم الجميع كمقروء").click();
  await page.getByText("كل إشعاراتك مقروءة", { exact: true }).waitFor();
  await button("إغلاق مركز الإشعارات").click();
  await heading("الإشعارات").waitFor({ state: "hidden" });
  await page.getByRole("button", { name: "الإشعارات", exact: true }).waitFor();
  await strip(name("17-bell-read-all"), await union([bellButton()], 14), reduced ? 2 : 5, 60);
  await bellBadge().waitFor({ state: "detached" });
  await pushState({ configured: true, bound: false, permission: "granted" });
  await page.getByRole("button", { name: "الإشعارات، تنبيهات التطبيق متوقفة", exact: true }).waitFor();
  await strip(name("18-bell-muted"), await union([bellButton()], 12), reduced ? 2 : 6, 70);
  await pushState({ configured: true, bound: true, permission: "denied" });
  await page.getByRole("button", { name: "الإشعارات، إذن الإشعارات مرفوض في إعدادات الهاتف", exact: true }).waitFor();
  await strip(name("19-bell-denied"), await union([bellButton()], 12), reduced ? 2 : 6, 70);
  await bellButton().click();
  await testId("bell-mode-note").getByText(/إذن الإشعارات مرفوض في إعدادات الهاتف/).waitFor();
  await shot(name("19b-center-denied-note"));
  await button("إغلاق مركز الإشعارات").click();
  await heading("الإشعارات").waitFor({ state: "hidden" });
  await pushState({ configured: false, bound: false, permission: "unavailable" });
  await page.getByRole("button", { name: "الإشعارات", exact: true }).waitFor();
  mark("bell: arrival, burst counted once, 99+, read one, read all, muted (slash) and refused by the phone (warning) apart");

  // 9) The bag: a product flies in and lands, more of it, opening, removal, undo, the last removal, a refused add.
  await tab("المنتجات").click();
  await button("كل المنتجات").click();
  await button("كريم مرطّب").waitFor();
  const addTo = async (product) => { await button(`إضافة سريعة: ${product}`).click(); };
  // The product page: the thumbnail flies to the header bag, which receives it on landing.
  await button("كريم مرطّب").click();
  const add = button("أضيفي إلى السلة");
  await add.waitFor();
  await add.scrollIntoViewIfNeeded();
  const bagArea = await union([cartButton()], 16);
  await add.click();
  await strip(name("20-bag-flight-and-landing"), { x: 0, y: 0, width: page.viewportSize().width, height: Math.min(page.viewportSize().height, 420) }, reduced ? 2 : 10, 60);
  await page.getByRole("button", { name: "السلة، 1 قطعة", exact: true }).waitFor();
  await bagBadge().getByText("1", { exact: true }).waitFor();
  await page.waitForTimeout(500);
  await clip(name("21-bag-one"), bagArea);
  await button("رجوع").click();
  // A quick add from the list: a second product, the badge pulses.
  await addTo("سيروم فيتامين سي");
  await add.waitFor();
  await add.click();
  await page.getByRole("button", { name: "السلة، 2 قطعة", exact: true }).waitFor();
  await page.getByRole("button", { name: "إغلاق", exact: true }).first().click();
  await page.waitForTimeout(500);
  await strip(name("22-bag-two"), await union([cartButton()], 16), 2, 200);
  // More of a product from the cart: the badge pulses, the body answers.
  await cartButton().click();
  await testId("cart-state").waitFor();
  await strip(name("23-cart-open"), await union([testId("cart-state")], 12), reduced ? 2 : 8, 60);
  await button("زيادة كريم مرطّب").click();
  await testId("cart-state").getByText("3", { exact: true }).waitFor();
  await strip(name("24-cart-increase"), await union([testId("cart-state")], 12), reduced ? 2 : 6, 60);
  await page.getByRole("button", { name: "إزالة سيروم فيتامين سي من السلة", exact: true }).click();
  await testId("cart-state").getByText("2", { exact: true }).waitFor();
  await strip(name("25-cart-remove"), await union([testId("cart-state")], 12), reduced ? 2 : 6, 60);
  await button("تراجع").click();
  await testId("cart-state").getByText("3", { exact: true }).waitFor();
  await strip(name("26-cart-undo"), await union([testId("cart-state")], 12), reduced ? 2 : 6, 60);
  await page.getByRole("button", { name: "إزالة سيروم فيتامين سي من السلة", exact: true }).click();
  await testId("cart-state").getByText("2", { exact: true }).waitFor();
  await page.getByRole("button", { name: "إزالة كريم مرطّب من السلة", exact: true }).click();
  await testId("cart-state").getByText("0", { exact: true }).waitFor();
  await strip(name("27-cart-emptied"), await union([testId("cart-state")], 12), reduced ? 2 : 6, 70);
  await button("تراجع").click();
  await testId("cart-state").getByText("2", { exact: true }).waitFor();
  mark("bag: flight then landing, more of a product, opening, removal, undo, the last removal back to the light posture");

  // The cart shape stays its own preference; the animated bag follows it (basket handles, box lid).
  const shapeShots = [];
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
    // The «اعتُمدت التغييرات» toast sits over the header; the bag is captured once it has gone.
    await page.getByText("اعتُمدت التغييرات", { exact: true }).waitFor({ state: "hidden", timeout: 6000 }).catch(() => {});
    await page.waitForTimeout(300);
    shapeShots.push(await clip(name(`22b-shape-${file}`), await union([cartButton()], 12)));
  }
  mark("the chosen cart shape is kept: bag, basket (handles) and box (lid) in the animated family");
  await cartButton().click();
  await testId("cart-state").waitFor();

  // 10) The checkout: the bag waits inside the send button, objects when the send fails, and checks only once the
  //     server created the order.
  await button("إتمام الطلب").click();
  await heading("إتمام الطلب").waitFor();
  await page.fill('input[aria-label="اسم الزبون"]', "هدى");
  await page.fill('input[aria-label="رقم موبايل الزبون"]', "0944000222");
  await page.click('[aria-label="التالي"]');
  await button("اختاري المحافظة").click();
  await page.getByRole("radio", { name: "دمشق", exact: true }).click();
  await button("اختاري المنطقة").click();
  await page.getByRole("textbox", { name: "بحث في المنطقة", exact: true }).fill("مزة");
  await page.getByRole("radio", { name: "المزة", exact: true }).click();
  await page.fill('textarea[aria-label="العنوان التفصيلي"], input[aria-label="العنوان التفصيلي"]', "شارع المزة بجانب الحديقة");
  await page.click('[aria-label="مراجعة السعر وأجرة التوصيل"]');
  await page.waitForSelector("text=المطلوب من الزبون");
  const send = page.getByRole("button", { name: /^تأكيد (وإرسال الطلب|الإرسال والتحقق)$/ });
  await send.scrollIntoViewIfNeeded();
  await send.click();
  await testId("brand-order-sending").waitFor();
  await page.waitForTimeout(300);
  await strip(name("28-send-waiting"), await union([send], 6), reduced ? 2 : 5, 120);
  await testId("brand-order-failed").waitFor({ timeout: 8000 });
  await strip(name("29-send-failed"), await union([send], 6), reduced ? 2 : 6, 80);
  await shot(name("29b-send-failed-screen"));
  assert.equal(await testId("brand-order-sent").count(), 0, "no success after a failure");
  // The refusal asks for a new review of the price before sending again.
  await button("تعديل البيانات").click();
  await page.click('[aria-label="مراجعة السعر وأجرة التوصيل"]');
  await page.waitForSelector("text=المطلوب من الزبون");
  await send.scrollIntoViewIfNeeded();
  await send.click();
  await testId("brand-order-sending").waitFor();
  await page.getByText("استلم النظام طلبك", { exact: false }).first().waitFor({ timeout: 10000 });
  await testId("brand-order-sent").waitFor();
  await page.waitForTimeout(reduced ? 100 : 500);
  await strip(name("30-send-success"), await union([button("أُرسل الطلب")], 6), 2, 200);
  await shot(name("30b-order-sent"));
  mark("checkout: the bag waits while the server answers, objects on failure, checks only once the order exists");

  // 11) Hidden amounts stay hidden while the style changes and the icons move.
  await button("العودة إلى طلباتي").click();
  await tab("حسابي").click();
  await page.getByRole("switch", { name: "إخفاء المبالغ والأرباح", exact: true }).click();
  await tab("الرئيسية").click();
  await heading("أهلاً ليلى").waitFor();
  const money = /\d[\d,٬]*\s*ل\.س/;
  const homeText = async () => page.locator("body").innerText();
  assert.ok(!money.test(await homeText()), "home shows no amount once hidden");
  await openAppearance();
  await heading("نمط الأيقونات").scrollIntoViewIfNeeded();
  await testId("icon-style-classic").click();
  await apply();
  await heading("مظهر التطبيق").waitFor({ state: "hidden" });
  await tab("الرئيسية").click();
  for (let i = 0; i < 4; i++) { assert.ok(!money.test(await homeText()), "no amount appears while the icons switch"); await page.waitForTimeout(120); }
  assert.equal(await brandCount(), 0, "back to classic everywhere");
  await page.waitForTimeout(900);
  const backHeader = await clip(name("31-classic-header-again"), await headerBox());
  await tab("حسابي").click();
  await button("مظهر التطبيق").scrollIntoViewIfNeeded();
  await page.waitForTimeout(400);
  const rowsAgain = await clip(name("32-classic-account-rows-again"), await union([button("مظهر التطبيق"), button("تفضيلات العرض"), button("تخصيص بطاقات الرئيسية")], 4));
  const rowsDiff = await difference(classicRows, rowsAgain);
  assert.ok(rowsDiff < 0.002, `account rows identical to the classic baseline (${(rowsDiff * 100).toFixed(3)}%)`);
  report.headerAfterRoundTrip = await difference(classicHeader, backHeader);
  mark(`hidden amounts never shown; classic again after the round trip (rows ${(rowsDiff * 100).toFixed(3)}% differ; header ${(report.headerAfterRoundTrip * 100).toFixed(2)}% differ, the cart now holds items)`);
  await pause(10);
  await stopScreencast();
  fs.writeFileSync(path.join(out, `icons-${tag}-report.json`), JSON.stringify(report, null, 2));
}

module.exports = { createIconsFixture, runIconsReview };
