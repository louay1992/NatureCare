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
// - The floating Plus flower dragged slowly towards the screen edge with the most room (the finger never leaves the
//   screen) follows with growing resistance past its bound (never a dead stop, never as far as the finger), and settles
//   back inside once let go.
// - «مكافآتي»'s five sections show every label whole (no ellipsis) at every width and text size; on a narrow window the
//   row becomes a rail at the labels' own widths. A section tapped where it shows (a touch, so the browser scrolls
//   nothing) is scrolled into view, clear of the edge fades, and the underline sits under it.
// - A reward request's recipient line can be selected (phone and address she may need to copy).
// - A heart that fails to save says so in a toast where she is (not only in the page banner far above).
// - Choosing «هذه مكافأتي القادمة» spins only that button; «تأكيد الاستبدال» waits, disabled, without a spinner.
// - Reduced motion turned on mid-session: the Plus tab pill jumps (no slide).
// - A reached goal's story: a failed share tells her to copy the text, and the text really can be selected.
// - A new goal whose «make it the first» step is lost: an attention toast says what is left (never a plain «done»); «التالي» on
//   the name field moves to the reason.
// - With the flower set «ثابتة» (no throw), a drag let go while still moving fast past the edge: the first frame after
//   the release is where it was held (no jump), it keeps going the way it went for a moment, then settles inside.
/* global Buffer */
const playwright = require(process.env.PLAYWRIGHT_PATH || "playwright");
const http = require("http");
const fs = require("fs");
const path = require("path");
const assert = require("node:assert/strict");
const { checkPlusDock } = require("./plus-dock.cjs");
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

    // 1. The floating flower: a long press lifts it, a slow drag towards the screen edge with the most room (the finger
    //    stays on the screen, as a real one does) meets more and more resistance past the flower's bound, and letting go
    //    brings it back inside (a drag that ends still is a drop, never a throw).
    const logo = page.getByTestId("portal-logo");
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
    const view = size.viewport;
    /** The way from the flower to the screen edge with the most room; the finger stops 2 px short of that edge. */
    const edgeWay = (p) => [
      { dx: -1, dy: 0, room: p.x - 2 }, { dx: 1, dy: 0, room: view.width - 2 - p.x },
      { dx: 0, dy: -1, room: p.y - 2 }, { dx: 0, dy: 1, room: view.height - 2 - p.y },
    ].sort((a, b) => b.room - a.room)[0];
    const along = (way, from, to) => (to.x - from.x) * way.dx + (to.y - from.y) * way.dy;
    const onScreen = (p) => p.x >= 0 && p.x <= view.width && p.y >= 0 && p.y <= view.height;
    /** Lifts the flower with a long press: no jump on grab. */
    const grabFlower = async (start) => {
      await page.mouse.move(start.x, start.y);
      await page.mouse.down();
      await page.waitForTimeout(560);
      const lifted = await centre();
      assert.ok(Math.hypot(lifted.x - start.x, lifted.y - start.y) < 6, `no jump on grab (${Math.round(lifted.x - start.x)},${Math.round(lifted.y - start.y)})`);
    };
    if (await logo.count()) {
      const intro = page.getByTestId("portal-intro");
      if (await intro.count()) { await heading("أهلاً ليلى").click(); await intro.waitFor({ state: "detached" }).catch(() => {}); }
      const start = await settled();
      await grabFlower(start);
      const way = edgeWay(start);
      const count = Math.floor(way.room / 8);
      const trail = [];
      for (let i = 1; i <= count; i++) {
        await page.mouse.move(start.x + way.dx * i * 8, start.y + way.dy * i * 8);
        await page.waitForTimeout(24);
        if (i % Math.max(1, Math.floor(count / 4)) === 0 || i === count) trail.push({ finger: i * 8, moved: Math.round(along(way, start, await centre()) * 10) / 10 });
      }
      await page.waitForTimeout(260);
      const held = await centre();
      const finger = count * 8, moved = along(way, start, held);
      report.portalDrag = { start: { x: Math.round(start.x), y: Math.round(start.y) }, way, held: { x: Math.round(held.x), y: Math.round(held.y) }, trail };
      // Past the bound it lags the finger more and more, never stops dead, and stays on the screen.
      const steps = trail.map((t, i) => (t.moved - (i ? trail[i - 1].moved : 0)) / (t.finger - (i ? trail[i - 1].finger : 0)));
      assert.ok(moved < finger - 10, `it resists past the edge: the flower goes less far than the finger (${JSON.stringify(trail)})`);
      assert.ok(steps.at(-1) > 0, `it never stops dead while the finger moves (${JSON.stringify(trail)})`);
      assert.ok(steps.at(-1) < steps[0], `the resistance grows (${JSON.stringify(steps)})`);
      assert.ok(onScreen(held), `the flower stays on the screen (${Math.round(held.x)},${Math.round(held.y)})`);
      await shot("01-portal-rubber-band", 0);
      await page.mouse.up();
      const back = await settled();
      report.portalDrag.after = { x: Math.round(back.x), y: Math.round(back.y) };
      assert.ok(along(way, held, back) < -4, `let go, it settles back inside (${JSON.stringify(report.portalDrag)})`);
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
    report.dock = await checkPlusDock(page, "مكافآتي");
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

    // 2b. A section tapped where it shows (a touch at its visible part, so the browser scrolls nothing for it) is chosen,
    //     kept fully in view and clear of the 32 px fade on any side that still scrolls, with the underline under it.
    const sectionGeometry = (name) => sections.evaluate((list, wanted) => {
      const scroller = [...list.querySelectorAll("div")].find((e) => /(auto|scroll)/.test(getComputedStyle(e).overflowX)) || list;
      const box = scroller.getBoundingClientRect();
      const t = list.querySelector(`[role="tab"][aria-label="${wanted}"]`).getBoundingClientRect();
      const bar = [...list.querySelectorAll("div")].find((e) => getComputedStyle(e).position === "absolute" && Math.round(e.getBoundingClientRect().height) === 3);
      const b = bar && bar.getBoundingClientRect();
      return { list: { left: box.left, right: box.right }, tab: { left: t.left, right: t.right, top: t.top, bottom: t.bottom },
        selected: list.querySelector(`[role="tab"][aria-label="${wanted}"]`).getAttribute("aria-selected") === "true",
        scrollLeft: scroller.scrollLeft, maxScroll: scroller.scrollWidth - scroller.clientWidth, bar: b ? (b.left + b.right) / 2 : null };
    }, name);
    const tapSection = async (name) => {
      const g = await sectionGeometry(name);
      const left = Math.max(g.tab.left, g.list.left + 2), right = Math.min(g.tab.right, g.list.right - 2);
      assert.ok(right > left, `«${name}» shows at least partly before the tap (${JSON.stringify(g)})`);
      const at = { x: (left + right) / 2, y: (g.tab.top + g.tab.bottom) / 2 };
      if (desktop) await page.mouse.click(at.x, at.y); else await page.touchscreen.tap(at.x, at.y);
      await page.waitForTimeout(reducedAtStart ? 250 : 650);
      const after = await sectionGeometry(name);
      assert.ok(after.selected, `«${name}» is chosen`);
      const fadeLeft = after.scrollLeft > 2 ? 32 : 0, fadeRight = after.scrollLeft < after.maxScroll - 2 ? 32 : 0;
      assert.ok(after.tab.left >= after.list.left + fadeLeft - 1 && after.tab.right <= after.list.right - fadeRight + 1,
        `«${name}» is kept in view, clear of the fades (${JSON.stringify(after)})`);
      assert.ok(after.bar !== null && Math.abs(after.bar - (after.tab.left + after.tab.right) / 2) < 2,
        `the underline sits under «${name}» (${JSON.stringify(after)})`);
      return after;
    };
    report.sectionReveal = [];
    for (const name of ["استبدالاتي", "السجل", "خطوتكِ الأقرب", "المتجر"]) report.sectionReveal.push({ name, ...(await tapSection(name)) });
    await shot("02b-sections-chosen-in-view", 0);
    pass(`a tapped section is kept in view with its underline (${rail ? "rail" : "equal fifths"})`);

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
    // A product reward needs its delivery route before the confirm action can be compared with the target action.
    await tap(button("اختاري المحافظة"));
    await tap(button("دمشق"));
    await tap(page.getByRole("radio", { name: "المزة", exact: true }).filter({ visible: true }));
    await heading("أين يصل الطلب؟").waitFor({ state: "detached" });
    await field("عنوان استلام الجائزة").fill("المزة، بجانب الحديقة، بناء 5");
    await field("ملاحظة الطلب (اختياري)").fill("الاتصال قبل الوصول");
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
    const reducedPoses = await pillFrames("الأهداف");
    report.pillPosesReduced = reducedPoses;
    report.goalsDock = await checkPlusDock(page, "الأهداف");
    assert.ok(reducedPoses <= 2, `with reduced motion turned on mid-session the pill jumps (${reducedPoses} poses)`);
    await page.emulateMedia({ reducedMotion: reducedAtStart ? "reduce" : "no-preference" });
    await tap(tab("أهدافي الخاصة"));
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

    // 9. «ثابتة» (no throw): a drag let go while still moving fast past the edge. The first frame after the release is
    //    where she held it, it keeps going the way it went for a moment (the flower's own speed handed to the spring),
    //    and it settles back inside without a jump.
    if (report.portalDrag !== "no floating flower on this layout") {
      await tap(tab("مكافآتي"));
      await tap(tab("مستواي"));
      await tap(button("تفضيلات NatureCare Plus"));
      await tap(page.getByRole("radio", { name: "ثابتة", exact: true }));
      await tap(button("مراجعة التغييرات").last());
      await tap(button("اعتماد التفضيلات").last());
      await heading("تفضيلات NatureCare Plus").waitFor({ state: "hidden" });
      await tap(button("رجوع"));
      await tap(tab("الرئيسية"));
      await heading("أهلاً ليلى").waitFor();
      await logo.waitFor();
      const start = await settled();
      await grabFlower(start);
      const way = edgeWay(start);
      // Every animation frame from now on: where the flower is drawn, and when the finger lifted.
      const frames = page.evaluate(() => new Promise((done) => {
        const el = document.querySelector('[data-testid="portal-logo"]');
        const seen = [];
        let released = null, held = null;
        // Where it is drawn as the finger lifts, read before the app hears the release (capture phase).
        const lifted = () => {
          if (released !== null) return;
          released = performance.now();
          const b = el.getBoundingClientRect();
          held = { t: released, x: b.left + b.width / 2, y: b.top + b.height / 2 };
        };
        window.addEventListener("pointerup", lifted, { capture: true, once: true });
        window.addEventListener("mouseup", lifted, { capture: true, once: true });
        const look = (t) => {
          const b = el.getBoundingClientRect();
          seen.push({ t, x: b.left + b.width / 2, y: b.top + b.height / 2 });
          if (released === null || t - released < 900) requestAnimationFrame(look); else done({ seen, released, held });
        };
        requestAnimationFrame(look);
      }));
      const count = Math.floor(way.room / 12);
      for (let i = 1; i <= count; i++) {
        await page.mouse.move(start.x + way.dx * i * 12, start.y + way.dy * i * 12);
        await page.waitForTimeout(16);
      }
      await page.mouse.up();
      const { seen, released, held } = await frames;
      const after = seen.filter((f) => f.t >= released), first = after[0];
      const moves = after.map((f, i) => along(way, i ? after[i - 1] : held, f));
      const gaps = after.map((f, i) => f.t - (i ? after[i - 1].t : held.t));
      const last = after.at(-1);
      // The way it travels back: from the farthest it went (the release carries it on a little) to where it rests.
      const distance = Math.max(...[held, ...after].map((f) => Math.abs(along(way, f, last))));
      // Speed per ms, not per frame: a frame the browser did not draw (headless WebKit often waits 60 to 150 ms) is not a
      // jump in the motion. A critically damped 220 ms spring never moves faster than about distance × ω / e (ω is near
      // 48/s here); six times distance / 220 ms bounds it, and a jump (the whole distance in one 16 ms frame, about 14
      // times distance / 220 ms) still breaks it.
      const speeds = moves.map((m, i) => Math.abs(m) / Math.max(1, gaps[i]));
      const cap = Math.max(0.6, (6 * distance) / 220);
      report.fastRelease = { way, held: { x: Math.round(held.x), y: Math.round(held.y) }, first: Math.round(along(way, held, first) * 10) / 10,
        moves: moves.slice(0, 10).map((m) => Math.round(m * 10) / 10), gaps: gaps.slice(0, 10).map(Math.round),
        fastest: Math.round(Math.max(...speeds) * 100) / 100, cap: Math.round(cap * 100) / 100, settled: Math.round(along(way, held, last)), reduced: reducedAtStart };
      if (reducedAtStart) {
        // Reduced motion: no spring at all; it is put back inside at once.
        assert.ok(moves.filter((m) => Math.abs(m) > 0.5).length <= 1, `with reduced motion it goes back at once (${JSON.stringify(report.fastRelease)})`);
      } else {
        // On a browser that draws every frame, the first one is where she held it and moving on the way it went.
        if (gaps[0] <= 34) {
          assert.ok(Math.hypot(first.x - held.x, first.y - held.y) < 6, `no jump at the release (${JSON.stringify(report.fastRelease)})`);
          assert.ok(moves[0] > -0.5, `it keeps going the way it went for a moment (${JSON.stringify(report.fastRelease)})`);
        }
        assert.ok(Math.max(...speeds) <= cap, `no frame jumps while it settles (${JSON.stringify(report.fastRelease)})`);
      }
      assert.ok(along(way, held, last) < -4 && onScreen(last), `it settles back inside (${JSON.stringify(report.fastRelease)})`);
      await shot("08-portal-fast-release-settled", 100);
      pass("a fast release past the edge hands its speed over without a jump");
    } else report.fastRelease = "no floating flower on this layout";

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
