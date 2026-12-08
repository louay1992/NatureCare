// NatureCare Plus, the rank, the club, goals and support after the Apple pass (P7 of the native/Apple plan, 8 December
// 2026), in the production marketer web: served like web.nature-care.net (every path the page, /marketer/* as files, the
// site's CSP from netlify.toml), against a fake NatureCare server. Nothing reaches the real backend: the browser's proxy
// refuses every host but this machine and page.route answers the NatureCare server (review-goals.cjs' fixture, which
// carries review-plus.cjs' club).
//
//   node tests/e2e/apple-plus-goals.cjs <dist/marketer> <screenshots dir> <the site's netlify.toml>
//   DEVICE=iphone (WebKit 390 × 844) | iphone-se (WebKit 375 × 667) | android (Chromium 412 × 915, default) |
//          android-small (360 × 800) | narrow (320 × 568) | desktop (1280 × 800)
//   REDUCED_MOTION=1 (the system setting from the start), TEXT_SIZE=larger (the app's «أكبر»), SCALE=2 (screenshots at 2×),
//   LATENCY=1500 (Plus and goals answers that many ms late once Plus opens: the skeleton), PORT (default: any free port). PLAYWRIGHT_PATH: a Playwright install whose browsers are present.
//
// Checks, in one visit:
// - The floating Plus flower dragged past the left edge follows the finger with growing resistance (never a dead stop),
//   and settles back inside once let go.
// - «مكافآتي»'s five sections show every label whole (no ellipsis) at every width and text size; on a narrow window the
//   row becomes a rail at the labels' own widths.
// - A reward request's recipient line can be selected (phone and address she may need to copy).
// - A heart that fails to save says so in a toast where she is (not only in the page banner far above).
// - Choosing «هذه مكافأتي القادمة» spins only that button; «تأكيد الاستبدال» waits, disabled, without a spinner.
// - Reduced motion turned on mid-session: the Plus tab pill jumps (no slide).
// - A reached goal's story: a failed share tells her to copy the text, and the text really can be selected.
// - A new goal whose «make it the first» step is lost: an attention toast says what is left (never a plain «done»); «التالي» on
//   the name field moves to the reason.
/* global Buffer */
const playwright = require(process.env.PLAYWRIGHT_PATH || "playwright");
const http = require("http");
const fs = require("fs");
const path = require("path");
const assert = require("node:assert/strict");
const { createGoalsFixture } = require("./review-goals.cjs");

const root = path.resolve(process.argv[2] || "../../dist/marketer");
const out = path.resolve(process.argv[3] || "shots/apple-plus-goals");
fs.mkdirSync(out, { recursive: true });
if (!process.argv[4]) throw Error("usage: node tests/e2e/apple-plus-goals.cjs <dist/marketer> <screenshots dir> <the site's netlify.toml>");
const csp = fs.readFileSync(path.resolve(process.argv[4]), "utf8").match(/Content-Security-Policy = "([^"]+)"/)[1];
const device = process.env.DEVICE || "android";
const reducedAtStart = process.env.REDUCED_MOTION === "1";
const larger = process.env.TEXT_SIZE === "larger";
const latency = Number(process.env.LATENCY || 0);

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const exp = Math.floor(Date.now() / 1000) + 3600;
const jwt = `${b64({ alg: "HS256" })}.${b64({ sub: "u1", exp, role: "authenticated" })}.sig`;
const user = { id: "u1", aud: "authenticated", role: "authenticated", email: "0912345678@sales.naturecare.local", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" };

const fixture = createGoalsFixture();
// What this review changes on top of the shared fixture: a preference that fails or answers late, an action that is lost.
const extra = { preference: "ok", actionFails: false, preferences: [], latency: 0 };
const shell = {
  staff_password_changed: { must_change_password: false },
  staff_my_profile: { name: "ليلى حسن", role: "marketer", team: "فريق دمشق", membership: "approved", province: "دمشق", must_change_password: false },
  marketer_home_card_feed: [], app_brand_logo: null, marketer_live_orders: { as_of: new Date().toISOString(), orders: [] },
  marketer_home_preferences: { cards: [], goal: null }, marketer_order_edit_requests: [], marketer_order_history: [], commerce_my_orders: [],
  marketer_read_notice: null, marketer_notice_history: [], marketer_activity: { notices: [], unread: 0, followups: [] },
  marketer_profit_preferences: {}, marketer_save_profit_preference: null, marketer_account: { id: "u1", name: "ليلى حسن", phone: "0912345678", avatar_path: null },
  commerce_catalog: { categories: [], provinces: [{ id: "pr1", name: "دمشق" }], areas: [], products: [] },
  commerce_my_order_events: [], marketer_shipping_orders: [], team_challenges: { enabled: false },
  commerce_checkout_options: { door_enabled: false, door_fee: 0, shamcash_enabled: false, methods: ["cash"] },
  marketer_google_signup_status: { available: false, eligible: false },
  earnings_my_statement: { balance: 120000, held: 0, settings: { enabled: true, min: 100, note: "", fee: null }, entries: [], withdrawals: [] },
};

const IPHONE_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1";
const ANDROID_UA = "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0 Mobile Safari/537.36";
const devices = {
  iphone: { engine: "webkit", viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, userAgent: IPHONE_UA },
  "iphone-se": { engine: "webkit", viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true, userAgent: IPHONE_UA },
  android: { engine: "chromium", viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true, userAgent: ANDROID_UA },
  "android-small": { engine: "chromium", viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true, userAgent: ANDROID_UA },
  narrow: { engine: "chromium", viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true, userAgent: ANDROID_UA },
  desktop: { engine: "chromium", viewport: { width: 1280, height: 800 } },
};
const size = devices[device];
if (!size) throw Error("unknown DEVICE " + device);
const desktop = device === "desktop";

const server = http.createServer((q, r) => {
  const url = decodeURIComponent(q.url.split("?")[0]);
  const file = url.startsWith("/marketer/") ? path.join(root, url.slice("/marketer/".length)) : path.join(root, "index.html");
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { r.writeHead(404); return r.end(); }
  const type = { ".js": "text/javascript", ".html": "text/html; charset=utf-8", ".png": "image/png", ".ttf": "font/ttf", ".json": "application/json", ".webmanifest": "application/manifest+json" }[path.extname(file)] || "application/octet-stream";
  r.writeHead(200, { "content-type": type, "content-security-policy": csp });
  fs.createReadStream(file).pipe(r);
}).listen(Number(process.env.PORT || 0), async () => {
  const site = "http://localhost:" + server.address().port;
  const browser = await playwright[size.engine].launch({ proxy: { server: "http://127.0.0.1:9", bypass: "localhost,127.0.0.1" } });
  const { engine: _engine, ...options } = size;
  const ctx = await browser.newContext({ ...options, deviceScaleFactor: Number(process.env.SCALE || 1), locale: "ar", serviceWorkers: "block",
    reducedMotion: reducedAtStart ? "reduce" : "no-preference" });
  await ctx.addInitScript(() => {
    try { localStorage.setItem("naturecare-install-invite", JSON.stringify({ installed: true })); } catch { /* storage refused */ }
    // A browser that can neither share nor copy: the goal story's last resort is selecting the text by hand.
    try {
      Object.defineProperty(navigator, "share", { configurable: true, value: () => Promise.reject(new Error("share refused")) });
      Object.defineProperty(navigator, "canShare", { configurable: true, value: () => true });
      if (navigator.clipboard) Object.defineProperty(navigator.clipboard, "writeText", { configurable: true, value: () => Promise.reject(new Error("clipboard refused")) });
    } catch { /* read-only on this engine */ }
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => { if (!(size.engine === "webkit" && /due to access control checks/.test(e.message))) errors.push(e.message); });
  await page.route("https://kppfaheorfkpifihjcpw.supabase.co/**", async (r) => {
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
    if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers });
    const u = new URL(r.request().url());
    const name = u.pathname.split("/").pop();
    const j = (body, status = 200) => r.fulfill({ status, contentType: "application/json", body: status === 204 ? "" : JSON.stringify(body), headers }).catch(() => {});
    let body = {};
    try { body = JSON.parse(r.request().postData() || "{}"); } catch { /* not JSON */ }
    if (u.pathname.endsWith("/auth/v1/token")) return j(body.password === "good" ? { access_token: jwt, refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: exp, user } : { error: "invalid_grant" }, body.password === "good" ? 200 : 400);
    if (u.pathname.endsWith("/auth/v1/settings")) return j({ external: { google: false }, disable_signup: true });
    if (u.pathname.endsWith("/auth/v1/user")) return j({ ...user, identities: [] });
    if (u.pathname.endsWith("/auth/v1/logout")) return j(null, 204);
    if (u.pathname.endsWith("/functions/v1/app-diagnostics")) return j({ accepted: true }, 202);
    // LATENCY: once Plus is opened, every Plus and goals answer comes that many ms late (a slow network).
    if (extra.latency && /^(marketer_club_refresh|marketer_programme|goals_home)$/.test(name)) await new Promise((resolve) => setTimeout(resolve, extra.latency));
    if (name === "marketer_club_preference") {
      extra.preferences.push({ ...body, mode: extra.preference });
      if (extra.preference === "fail") return j({ message: "تعذّر حفظ التفضيل الآن، حاولي بعد قليل." }, 503);
      if (extra.preference === "slow") await new Promise((resolve) => setTimeout(resolve, 2500));
      if (body.p_action === "target") fixture.plus.club.preferences = { ...fixture.plus.club.preferences, target_reward: body.p_reward };
      return j(fixture.plus.club);
    }
    if (name === "goal_action" && extra.actionFails) return j({ message: "upstream unavailable" }, 503);
    if (fixture.route(r, u, j)) return;
    if (name in shell) return j(shell[name]);
    return j({ message: "not in this fixture: " + u.pathname }, 404);
  });
  const tag = `${device}${larger ? "-larger" : ""}${reducedAtStart ? "-reduced" : ""}`;
  const shot = async (name, wait = 350) => { await page.waitForTimeout(wait); await page.screenshot({ path: path.join(out, `${tag}-${name}.png`) }); console.log("capture:", name); };
  const tap = async (locator) => { await locator.scrollIntoViewIfNeeded().catch(() => {}); return desktop ? locator.click() : locator.tap(); };
  const button = (name, exact = true) => page.getByRole("button", { name, exact }).filter({ visible: true });
  const heading = (name) => page.getByRole("heading", { name, exact: true }).filter({ visible: true });
  const tab = (name) => page.getByRole("tab", { name, exact: true }).filter({ visible: true });
  const report = { device, engine: size.engine, larger, reducedAtStart };
  const pass = (line) => console.log("apple-plus-goals: pass ·", line);
  /** Whether the user can select this text: its own user-select (WebKit's prefixed one too) is not none. */
  const selectable = (locator) => locator.evaluate((el) => {
    const style = getComputedStyle(el);
    return (style.userSelect || style.webkitUserSelect) !== "none";
  });
  /** Selects the element's text as a long press or a triple click does, and reads what the page selected. */
  const selectText = (locator) => locator.evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    // A user-select: none box gives an empty selection string even with a range on it.
    return selection.toString();
  });

  try {
    await page.goto(site + "/");
    await page.waitForSelector('input[aria-label="رقم الموبايل"]');
    await page.fill('input[aria-label="رقم الموبايل"]', "0912345678");
    await page.fill('input[aria-label="كلمة المرور"]', "good");
    await tap(page.locator('[aria-label="تسجيل الدخول"]').last());
    await heading("أهلاً ليلى").waitFor({ timeout: 20000 });

    if (larger) {
      await tap(tab("حسابي"));
      await tap(button("مظهر التطبيق").first());
      await tap(page.getByRole("radio", { name: "أكبر", exact: true }));
      await tap(button("مراجعة التغييرات").last());
      await tap(button("اعتماد المظهر").last());
      await heading("مظهر التطبيق").waitFor({ state: "hidden" });
      await page.getByText("اعتُمدت التغييرات", { exact: true }).waitFor({ state: "hidden", timeout: 15000 }).catch(() => {});
      await tap(tab("الرئيسية"));
      await heading("أهلاً ليلى").waitFor();
    }

    // 1. The floating flower: a long press lifts it, a slow drag past the left edge meets more and more resistance, and
    //    letting go brings it back inside (a drag that ends still is a drop, never a throw).
    const logo = page.getByTestId("portal-logo");
    if (await logo.count()) {
      const centre = async () => { const b = await logo.boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
      const settled = async () => {
        let last = null, still = 0;
        for (let i = 0; i < 120 && still < 4; i++) {
          const now = await centre();
          still = last && Math.abs(now.x - last.x) < 0.5 && Math.abs(now.y - last.y) < 0.5 ? still + 1 : 0;
          last = now;
          await page.waitForTimeout(100);
        }
        return last;
      };
      const intro = page.getByTestId("portal-intro");
      if (await intro.count()) { await heading("أهلاً ليلى").click(); await intro.waitFor({ state: "detached" }).catch(() => {}); }
      const start = await settled();
      await page.mouse.move(start.x, start.y);
      await page.mouse.down();
      await page.waitForTimeout(560);
      // Grab without a jump: the lift keeps it under the finger.
      const lifted = await centre();
      assert.ok(Math.hypot(lifted.x - start.x, lifted.y - start.y) < 6, `no jump on grab (${Math.round(lifted.x - start.x)},${Math.round(lifted.y - start.y)})`);
      const trail = [];
      for (let i = 1; i <= 24; i++) {
        await page.mouse.move(start.x - i * 8, start.y);
        await page.waitForTimeout(24);
        if (i % 6 === 0) trail.push({ finger: i * 8, moved: Math.round((start.x - (await centre()).x) * 10) / 10 });
      }
      await page.waitForTimeout(260);
      const held = await centre();
      report.portalDrag = { start: Math.round(start.x), held: Math.round(held.x), trail };
      // Past the bound it lags the finger more and more (each 48 px of finger moves it less than the last).
      const steps = trail.map((t, i) => t.moved - (i ? trail[i - 1].moved : 0));
      assert.ok(trail.at(-1).moved < trail.at(-1).finger - 30, `it resists past the edge (${JSON.stringify(trail)})`);
      assert.ok(steps.at(-1) > 0, `it never stops dead while the finger moves (${JSON.stringify(trail)})`);
      assert.ok(steps.at(-1) < steps[0] || steps[0] < 48, `the resistance grows (${JSON.stringify(steps)})`);
      await shot("01-portal-rubber-band", 0);
      await page.mouse.up();
      const back = await settled();
      report.portalDrag.after = Math.round(back.x);
      assert.ok(back.x > held.x + 4, `let go, it settles back inside (${Math.round(held.x)} → ${Math.round(back.x)})`);
      pass("portal drag rubber-bands past the edge and settles back inside");
    } else report.portalDrag = "no floating flower on this layout";

    // 2. Plus, «مكافآتي»: five sections, every label whole.
    await tap(tab("حسابي"));
    if (latency) extra.latency = latency;
    await tap(button("NatureCare Plus"));
    if (latency) {
      // A slow network: Plus shows what it already holds, or its own skeleton (the shape of the page), within a
      // moment, never a blank page waiting for the answer.
      const ready = page.getByLabel("جارٍ تحميل NatureCare Plus").filter({ visible: true }).first()
        .or(page.getByRole("tablist", { name: "أقسام مكافآتي", exact: true }));
      await ready.first().waitFor({ timeout: Math.max(600, latency - 300) });
      await shot("02a-plus-slow-network", 100);
      pass("slow network: Plus is never blank while it waits");
    }
    const sections = page.getByRole("tablist", { name: "أقسام مكافآتي", exact: true });
    await sections.waitFor({ timeout: 20000 });
    await page.waitForTimeout(400);
    const labels = await sections.evaluate((list) => [...list.querySelectorAll('[role="tab"]')].map((t) => {
      const text = [...t.querySelectorAll("div,span")].filter((e) => !e.children.length && e.textContent.trim()).pop();
      const box = t.getBoundingClientRect();
      return { label: t.getAttribute("aria-label"), cut: text ? text.scrollWidth > text.clientWidth + 1 : null, width: Math.round(box.width), visible: box.width > 0 };
    }));
    const rail = await sections.evaluate((list) => [...list.querySelectorAll("div")].some((e) => /(auto|scroll)/.test(getComputedStyle(e).overflowX) && e.scrollWidth > e.clientWidth + 1));
    report.sections = { rail, labels };
    assert.deepEqual(labels.filter((l) => l.cut), [], `no section label is cut with an ellipsis (${JSON.stringify(labels)})`);
    await sections.scrollIntoViewIfNeeded();
    await shot("02-rewards-sections");
    pass(`sections whole (${rail ? "rail" : "equal fifths"})`);

    // 3. A reward request's recipient line is selectable.
    await tap(tab("استبدالاتي"));
    await page.waitForFunction(() => document.querySelector('[role="tab"][aria-label="استبدالاتي"]')?.getAttribute("aria-selected") === "true");
    await tap(page.getByRole("button", { name: "تفاصيل الجائزة سيروم فيتامين سي", exact: true }).filter({ visible: true }).first());
    await page.getByText(/رحلة جائزتكِ #42/).filter({ visible: true }).first().waitFor();
    const recipient = page.getByText(/ليلى حسن · 0933123456/).filter({ visible: true }).first();
    await recipient.scrollIntoViewIfNeeded();
    assert.ok(await selectable(recipient), "the recipient line is selectable");
    assert.match(await selectText(recipient), /0933123456/);
    await shot("03-claim-recipient-selected", 150);
    await page.evaluate(() => window.getSelection().removeAllRanges());
    await tap(button("تم"));
    await page.getByText(/رحلة جائزتكِ #42/).filter({ visible: true }).first().waitFor({ state: "hidden" });
    pass("claim recipient selectable");

    // 4. A heart that fails says so where she is.
    await tap(tab("المتجر"));
    extra.preference = "fail";
    const heart = page.getByRole("button", { name: /^(إضافة إلى|إزالة من) المفضلة:/ }).filter({ visible: true }).first();
    await heart.waitFor({ timeout: 10000 });
    await tap(heart);
    const toast = page.getByText("تعذّر حفظ اختياركِ", { exact: true }).filter({ visible: true });
    await toast.waitFor({ timeout: 8000 });
    await shot("04-heart-failed-toast", 200);
    await toast.waitFor({ state: "hidden", timeout: 12000 }).catch(() => {});
    pass("a failed heart shows a toast");

    // 5. Choosing a target spins only its button.
    extra.preference = "slow";
    await tap(page.getByRole("button", { name: /^مجموعة العناية الفاخرة/ }).filter({ visible: true }).first());
    await heading("مكافأتكِ").waitFor();
    const field = (name) => page.getByRole("textbox", { name, exact: true }).filter({ visible: true });
    await field("اسم مستلمة الجائزة").fill("ليلى حسن");
    await field("رقم التواصل").fill("0933123456");
    await field("عنوان استلام الجائزة").fill("المزة، بجانب الحديقة، بناء 5");
    const confirm = button("تأكيد الاستبدال");
    await confirm.waitFor();
    const target = button("هذه مكافأتي القادمة");
    await tap(target);
    await page.waitForTimeout(300);
    const states = { target: await target.getAttribute("aria-busy"), confirm: await confirm.getAttribute("aria-busy"), confirmDisabled: await confirm.getAttribute("aria-disabled") };
    report.targetChoice = states;
    assert.equal(states.target, "true", "the target button shows it is working");
    assert.notEqual(states.confirm, "true", "the redeem button never spins for a target choice");
    assert.equal(states.confirmDisabled, "true", "the redeem button waits, disabled");
    await shot("05-target-spins-alone", 0);
    await button("إزالة من هدفي").waitFor({ timeout: 8000 });
    extra.preference = "ok";
    await tap(button("إغلاق"));
    await heading("مكافأتكِ").waitFor({ state: "hidden" });
    pass("only the acting button spins");

    // 6. Reduced motion turned on mid-session: the Plus tab pill jumps.
    fixture.enabled = true;
    fixture.stage("reached");
    const pillFrames = async (name) => {
      const sample = page.evaluate(() => new Promise((done) => {
        const pill = document.querySelector('[role="tablist"][aria-label="أقسام NatureCare Plus"] > div');
        const seen = [];
        const started = performance.now();
        const look = () => { seen.push(pill ? getComputedStyle(pill).transform : "none"); if (performance.now() - started < 600) requestAnimationFrame(look); else done(seen); };
        look();
      }));
      await tap(tab(name));
      return new Set(await sample).size;
    };
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.waitForTimeout(200);
    const reducedPoses = await pillFrames("أهدافي");
    report.pillPosesReduced = reducedPoses;
    assert.ok(reducedPoses <= 2, `with reduced motion turned on mid-session the pill jumps (${reducedPoses} poses)`);
    await page.emulateMedia({ reducedMotion: reducedAtStart ? "reduce" : "no-preference" });
    pass("Plus tabs follow reduced motion live");

    // 7. The reached goal's story: a failed share, and the text she is told to copy can be selected.
    const scene = page.getByTestId("goal-arrival");
    await scene.waitFor({ timeout: 15000 });
    await page.waitForTimeout(reducedAtStart ? 300 : 1400);
    await tap(page.getByTestId("goal-arrival-story"));
    await heading("قصة إنجازي").waitFor();
    await tap(button("مشاركة"));
    await page.getByText("تعذّرت المشاركة من هذا الجهاز", { exact: true }).filter({ visible: true }).waitFor({ timeout: 8000 });
    const story = page.getByTestId("goal-story-text").filter({ visible: true });
    await story.scrollIntoViewIfNeeded();
    assert.ok(await selectable(story), "the story text is selectable");
    assert.ok((await selectText(story)).length > 20, "the story text is selected");
    await shot("06-story-share-failed-text-selected", 150);
    await page.evaluate(() => window.getSelection().removeAllRanges());
    await tap(button("إغلاق"));
    await heading("قصة إنجازي").waitFor({ state: "hidden" });
    pass("story text selectable after a failed share");

    // 8. A new goal after the reached one, whose «make it the first» step is lost: «التالي» moves to the reason, and an
    //    attention toast says what is left.
    const renew = page.getByTestId("goal-reached").getByRole("button", { name: "هدف جديد", exact: true });
    await renew.waitFor({ timeout: 10000 });
    await tap(renew);
    await heading("هدف جديد").waitFor();
    const name = page.getByRole("textbox", { name: "اسم الهدف", exact: true }).filter({ visible: true });
    await name.fill("رحلة الصيف");
    await name.focus();
    await page.keyboard.press("Enter");
    await page.waitForTimeout(150);
    const focused = await page.evaluate(() => document.activeElement?.getAttribute("aria-label") || document.activeElement?.getAttribute("placeholder") || "");
    report.nextKey = focused;
    assert.match(focused, /لماذا هذا الهدف|كلمات تذكّركِ/, `«التالي» moves to the reason (${focused})`);
    extra.actionFails = true;
    await tap(button("حفظ الهدف"));
    const partial = page.getByText("لم يصر هدفكِ الأول بعد. اجعليه الأول من قائمته.", { exact: true }).filter({ visible: true });
    await partial.waitFor({ timeout: 10000 });
    await shot("07-renew-partial-attention", 150);
    extra.actionFails = false;
    pass("a lost follow-up step is said, never shown as done");

    assert.deepEqual(errors, [], "no page errors");
    report.ok = true;
  } catch (error) {
    report.ok = false;
    report.error = String(error && error.stack || error);
    await page.screenshot({ path: path.join(out, `${tag}-failure.png`) }).catch(() => {});
    process.exitCode = 1;
  } finally {
    fs.writeFileSync(path.join(out, `${tag}-report.json`), JSON.stringify(report, null, 2));
    console.log(JSON.stringify(report, null, 2));
    await browser.close();
    server.close();
  }
});
