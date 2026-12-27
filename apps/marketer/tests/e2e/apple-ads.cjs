// P8 of the Apple pass: «إعلاناتي» on the web build (iPhone Safari through WebKit, Android Chrome through Chromium), against
// a fake NatureCare server answered in the page (nothing reaches a real backend; service workers are blocked so every
// request goes through page.route).
//
// node tests/e2e/apple-ads.cjs <origin serving the web build> <evidence dir>
//   ENGINE / BROWSER_ENGINE=webkit|chromium, VIEWPORT_WIDTH, VIEWPORT_HEIGHT, IS_MOBILE=1, USER_AGENT (apple-matrix.cjs
//   convention), REDUCED_MOTION=1, DESIGN_TEXT_SIZE=larger, DEVICE_SCALE (default 1), SLOW=1 (a slow first workspace, for the skeleton),
//   BROWSER_BINARY=<chromium executable> when the installed browsers do not match the playwright package.
// The origin is a running server (serve-web.cjs serves dist/ like production); the script does not build or serve.
//
// What it proves (plan section 12):
// - the 20th campaign opens its details at the top, and Back lands on the same card (list position kept);
// - leaving a new draft while saves fail waits on the button, then asks in a sheet instead of closing, nothing lost;
// - a failed quiet save retries on its own (the fake server succeeds on the next call);
// - a failed «احفظي واخرجي» shows its message by the button, inside the viewport (320 px too);
// - advanced → quick asks and names what quick leaves out; quick → advanced switches at once;
// - the tour card never covers the last actions once scrolled to the end;
// - deleting a draft whose archive step fails keeps the sheet open, says the draft is cancelled, and the retry closes it;
// - dismissing that sheet (Back) closes the wizard, and nothing saves the cancelled draft again;
// - a typed page request survives the close button (keep / discard question); a sent one closes the sheet, once;
// - connecting from the wizard shows its pending state and cannot be pressed twice.
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { Buffer } = require("node:buffer");
const playwright = require("playwright");

const origin = (process.argv[2] || "http://localhost:4788").replace(/\/$/, "");
const out = path.resolve(process.argv[3] || "apple-ads-shots");
fs.mkdirSync(out, { recursive: true });
const engine = process.env.BROWSER_ENGINE || process.env.ENGINE || "chromium";
const width = Number(process.env.VIEWPORT_WIDTH || 390), height = Number(process.env.VIEWPORT_HEIGHT || 844);
const mobile = process.env.IS_MOBILE ? process.env.IS_MOBILE === "1" : width < 900;
const backend = "https://kppfaheorfkpifihjcpw.supabase.co";

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const exp = Math.floor(Date.now() / 1000) + 3600;
const jwt = `${b64({ alg: "HS256" })}.${b64({ sub: "u1", exp, role: "authenticated" })}.sig`;
const user = { id: "u1", aud: "authenticated", role: "authenticated", email: "0912345678@sales.naturecare.local", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" };
const iso = (minutesAgo) => new Date(Date.now() - minutesAgo * 60000).toISOString();

function createAdsServer() {
  const page = { id: "page-1", platform: "facebook", url: "https://facebook.com/layla.care", label: "متجر ليلى للعناية", owner_id: "u1",
    meta_page_id: "164000001", status: "verified", updated_at: iso(600), verified_at: iso(600) };
  const campaign = (n, status = n % 3 ? "active" : "draft") => ({
    id: `c-${String(n).padStart(2, "0")}`, owner_id: "u1", status, page_id: page.id, title: `حملة العناية رقم ${n}`,
    creative_url: "https://www.facebook.com/layla.care/posts/" + n, creative_type: "post", body: "", headline: "", objective: "messages",
    destination: "+963912345678", region: "دمشق", budget: 50000, duration_days: 7, mode: "quick", placements: [], start_at: null, audience: null,
    objective_details: { message_destination: "whatsapp" }, created_at: iso(n * 30), updated_at: iso(n * 30),
    quote: status === "active" ? { id: "q-" + n, version: 1, media_budget: 40000, fee: 8000, tax: 2000, total: 50000, currency: "ل.س", expires_at: iso(-600) } : null,
    events: [{ kind: "draft_saved", note: null, created_at: iso(n * 30) }],
  });
  const state = {
    workspace: {
      enabled: true, wallet: { available: 400000, reserved: 50000 }, pages: [page],
      campaigns: Array.from({ length: 24 }, (_, i) => campaign(i + 1)),
      settings: { min_budget: 10000, max_budget: 500000, max_duration_days: 14, currency: "ل.س", objectives: ["messages", "traffic"] },
    },
    failSaves: 0, saveDelay: 0, failArchive: 0, saves: [], actions: [], rejectedSaves: 0, firstDelay: process.env.SLOW === "1" ? 2500 : 0,
  };
  let made = 0;
  function act(action, id, payload) {
    const ws = state.workspace;
    if (action === "save_draft") {
      const existing = id && ws.campaigns.find((c) => c.id === id);
      if (existing) Object.assign(existing, payload, { updated_at: new Date().toISOString() });
      else {
        const fresh = { ...campaign(100 + ++made, "draft"), ...payload, id: `new-${made}`, updated_at: new Date().toISOString() };
        ws.campaigns.unshift(fresh);
        return { ...ws, selected_id: fresh.id };
      }
      return { ...ws, selected_id: id };
    }
    const target = ws.campaigns.find((c) => c.id === id);
    if (action === "cancel" && target) target.status = "cancelled";
    if (action === "archive" && target) target.archived_at = new Date().toISOString();
    if (action === "request_page") ws.pages.push({ ...page, id: "page-" + (ws.pages.length + 1), status: "pending", label: payload.label, url: payload.url });
    return { ...ws, selected_id: id };
  }
  return {
    state,
    async route(route, url, json) {
      const name = url.pathname.split("/").pop();
      if (name === "ads_member_workspace") {
        if (state.firstDelay) { const wait = state.firstDelay; state.firstDelay = 0; await new Promise((r) => setTimeout(r, wait)); }
        return json(state.workspace), true;
      }
      if (name === "ads_member_posts") return json({ posts: [], next_offset: null, synced_at: null }), true;
      if (name === "ads_member_price") return json({ message: "pricing off" }, 400), true;
      if (name === "ads_member_action") {
        const input = JSON.parse(route.request().postData() || "{}");
        state.actions.push(input.p_action);
        if (input.p_action === "save_draft") {
          state.saves.push(input.p_payload?.title ?? "");
          if (state.saveDelay) await new Promise((r) => setTimeout(r, state.saveDelay));
          if (state.failSaves) { state.failSaves--; return json({ message: "تعذّر الوصول إلى الخادم" }, 503), true; }
          // As the server does (ads_instant_funding): a campaign that is no longer a draft takes no draft saves.
          const target = input.p_id && state.workspace.campaigns.find((c) => c.id === input.p_id);
          if (target && !["draft", "changes_needed"].includes(target.status)) {
            state.rejectedSaves++;
            return json({ message: "الحملة لا تقبل تعديل المسودة" }, 400), true;
          }
        }
        if (input.p_action === "archive" && state.failArchive) { state.failArchive--; return json({ message: "تعذّر أرشفة المسودة الآن" }, 503), true; }
        return json(act(input.p_action, input.p_id, input.p_payload ?? {})), true;
      }
      return false;
    },
  };
}

const club = { club_schema: 1, available: 130, expected: 40, reserved: 0, expiring: 0, debt: 0, level_days: 30, level_points: 600,
  preferences: { target_reward: null, account_target: false, garden: "compact", expiry_reminders: true, remind_days: 7 }, favourites: [], target: null,
  tiers: [{ id: 1, title: "بداية", threshold: 0, benefits: "" }], rewards: [], lots: [], claims: [], goals: [], vouchers: [], voucher_orders: [] };

async function main() {
  const ads = createAdsServer();
  const browserType = engine === "webkit" ? playwright.webkit : playwright.chromium;
  const browser = await browserType.launch(engine === "webkit" ? {} : { executablePath: process.env.BROWSER_BINARY || undefined });
  const ctx = await browser.newContext({
    viewport: { width, height }, deviceScaleFactor: Number(process.env.DEVICE_SCALE || 1), locale: "ar", serviceWorkers: "block",
    ...(mobile ? { isMobile: engine !== "webkit" || true, hasTouch: true } : {}),
    ...(process.env.USER_AGENT ? { userAgent: process.env.USER_AGENT } : {}),
    reducedMotion: process.env.REDUCED_MOTION === "1" ? "reduce" : "no-preference",
  });
  // The install invitation was already offered today (web/install.ts): it does not open by itself over the journey.
  await ctx.addInitScript(() => {
    try { localStorage.setItem("naturecare-install-invite", JSON.stringify({ shown: 1, at: Date.now(), installed: false })); } catch { /* storage refused */ }
  });
  const page = await ctx.newPage();
  const errors = [];
  const unknown = new Set();
  page.on("pageerror", (e) => errors.push(e.message));
  // Anything that is not the local build is answered here: the real backend is never reached.
  await page.route((u) => !u.href.startsWith(origin), async (route) => {
    const url = new URL(route.request().url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body), headers: { "access-control-allow-origin": "*" } });
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" } });
    if (!url.href.startsWith(backend)) return route.fulfill({ status: 404, body: "" });
    if (await ads.route(route, url, json)) return;
    const name = url.pathname.split("/").pop();
    if (url.pathname.endsWith("/auth/v1/token")) return json({ access_token: jwt, refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: exp, user });
    if (url.pathname.endsWith("/auth/v1/settings")) return json({ external: { google: false }, disable_signup: true });
    if (url.pathname.endsWith("/auth/v1/user")) return json({ ...user, identities: [] });
    if (name === "staff_password_changed") return json({ must_change_password: false });
    if (name === "staff_my_profile") return json({ name: "ليلى حسن", role: "marketer", team: "فريق دمشق", membership: "approved", province: "دمشق", must_change_password: false });
    if (name === "marketer_account") return json({ id: "u1", name: "ليلى حسن", phone: "0912345678", avatar_path: null });
    if (name === "commerce_catalog") return json({ categories: [], provinces: [{ id: "pr1", name: "دمشق" }], areas: [], products: [] });
    if (name === "commerce_my_orders" || name === "marketer_order_history") return json([]);
    if (name === "marketer_club_refresh" || name === "marketer_programme") return json(club);
    if (name === "marketer_activity") return json({ notices: [], unread: 0, followups: [] });
    if (name === "marketer_live_orders") return json({ as_of: new Date().toISOString(), orders: [] });
    if (name === "marketer_home_preferences") return json({ cards: [], goal: null });
    if (name === "marketer_home_card_feed" || name === "marketer_order_edit_requests") return json([]);
    if (name === "earnings_my_statement") return json({ balance: 400000, held: 0, settings: { enabled: true, min: 100, note: "" }, entries: [], withdrawals: [] });
    if (name === "goals_home" || name === "team_challenges") return json({ enabled: false });
    if (name === "marketer_profit_preferences") return json({});
    if (name === "app-diagnostics") return json({ accepted: true }, 202);
    unknown.add(url.pathname);
    return json(null);
  });

  const shot = async (name) => {
    await page.waitForTimeout(450);
    await page.screenshot({ path: path.join(out, name + ".png") });
    console.log("capture:", name);
  };
  const button = (name) => page.getByRole("button", { name, exact: true });
  const ui = (id) => page.getByTestId(id);
  const inView = async (locator, label) => {
    const box = await locator.boundingBox();
    assert.ok(box, label + " is on screen");
    assert.ok(box.y >= -1 && box.y + box.height <= height + 1 && box.x >= -1 && box.x + box.width <= width + 1, `${label} sits inside the viewport (${JSON.stringify(box)})`);
    return box;
  };
  // The browser's Back (the iOS edge swipe and Android's back gesture take the same path, web/history.ts).
  const back = async () => {
    await page.evaluate(() => history.back());
    await page.waitForTimeout(600);
  };
  // The install invitation opens by itself shortly after the first visit (web/InstallInvite.tsx): it is answered
  // «لاحقًا» before the journey starts, so it never takes a Back meant for «إعلاناتي».
  const closeInvites = async (wait = 0) => {
    const later = page.getByRole("button", { name: /^لاحق(ًا|اً)$/ });
    if (wait) await later.first().waitFor({ timeout: wait }).catch(() => {});
    if (await later.count() && await later.first().isVisible().catch(() => false)) {
      await later.first().click().catch(() => {});
      await page.getByTestId("sheet-scrim").waitFor({ state: "hidden", timeout: 3000 }).catch(() => {});
    }
  };

  try {
    await page.goto(origin + "/");
    await page.getByRole("textbox", { name: "رقم الموبايل", exact: true }).fill("0912345678");
    await page.getByRole("textbox", { name: "كلمة المرور", exact: true }).fill("good");
    await button("تسجيل الدخول").click();
    await page.getByRole("heading", { name: "أهلاً ليلى", exact: true }).waitFor({ timeout: 30000 });
    await closeInvites(5000);
    if (process.env.DESIGN_TEXT_SIZE === "larger") {
      // The largest app text size: every action below must stay reachable.
      await page.getByRole("tab", { name: "حسابي", exact: true }).click();
      await button("مظهر التطبيق").click();
      await page.getByRole("radio", { name: "أكبر", exact: true }).click();
      await button("مراجعة التغييرات").click();
      await button("اعتماد المظهر").click();
      await page.getByRole("heading", { name: "مظهر التطبيق", exact: true }).waitFor({ state: "hidden" });
    }
    await page.getByRole("tab", { name: "حسابي", exact: true }).click();
    await button("NatureCare Plus").click();
    await ui("plus-nav-ads").click();
    if (process.env.SLOW === "1") { await page.waitForTimeout(400); await shot("ads-loading-skeleton"); }
    await ui("ads-home").waitFor({ timeout: 15000 });
    await shot("ads-home");
    assert.match(await ui("ads-available").getAttribute("aria-label"), /400,000/);
    await ui("ads-toggle-funds").click();
    assert.match(await ui("ads-available").getAttribute("aria-label"), /المبلغ مخفي/);
    assert.doesNotMatch(await ui("ads-funding-card").innerText(), /50,000|400,000/);
    await ui("ads-toggle-funds").click();
    assert.match(await ui("ads-reserved").innerText(), /50,000/);

    // 1. List position: the 20th card opens its details at the top; Back lands on the same card.
    await ui("ads-open-campaigns").click();
    const card20 = ui("ads-campaign-c-20");
    await card20.scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    const before = await inView(card20, "the 20th campaign");
    await card20.click();
    await ui("ads-details").waitFor();
    await page.waitForTimeout(400);
    await inView(ui("ads-detail-tabs"), "the details' section tabs right after opening");
    await shot("ads-detail-opened-from-20th-starts-top");
    await back();
    await card20.waitFor();
    await page.waitForTimeout(700);
    const after = await inView(card20, "the 20th campaign after Back");
    assert.ok(Math.abs(after.y - before.y) < 24, `Back returns to the same card (before ${before.y}, after ${after.y})`);
    await shot("ads-back-lands-on-20th");

    // 2. The quiet save fails, then retries on its own and lands. (Back from «حملاتي» returns home.)
    await back();
    await ui("ads-home").waitFor();
    await ui("ads-create").first().click();
    await ui("ads-title").waitFor();
    ads.state.failSaves = 1;
    await ui("ads-title").fill("إعلان سيروم الورد");
    await page.getByText("تعذّر الحفظ", { exact: false }).first().waitFor({ timeout: 8000 });
    await shot("ads-autosave-failed-retrying");
    await page.getByText("محفوظة كمسودة", { exact: true }).waitFor({ timeout: 9000 });
    assert.ok(ads.state.saves.length >= 2, "the failed quiet save was retried without a keystroke");
    await shot("ads-autosave-retried-saved");

    // 3. Leaving while saves fail: the back button waits, then a sheet asks; nothing is lost.
    ads.state.failSaves = 3;
    ads.state.saveDelay = 1200;
    await ui("ads-title").fill("إعلان سيروم الورد للشتاء");
    const leaveButton = button("العودة لإعلاناتي");
    await leaveButton.scrollIntoViewIfNeeded();
    await leaveButton.click();
    await page.waitForTimeout(300);
    assert.equal(await leaveButton.getAttribute("aria-busy"), "true", "the back button shows its wait");
    await shot("ads-leave-waiting-on-button");
    await ui("ads-leave-retry").waitFor({ timeout: 8000 });
    await shot("ads-leave-failed-sheet");
    ads.state.failSaves = 0;
    ads.state.saveDelay = 0;
    await ui("ads-leave-retry").click();
    await ui("ads-home").waitFor({ timeout: 8000 });
    assert.ok(ads.state.workspace.campaigns.some((c) => c.title === "إعلان سيروم الورد للشتاء"), "the retried save carried her last edit");

    // 4. A failed «احفظي واخرجي» shows its message by the button.
    await ui("ads-open-campaigns").click();
    await ui("ads-campaign-new-1").click();
    await ui("ads-details").waitFor();
    await button("عدّلي المسودة").click();
    await ui("ads-title").waitFor();
    ads.state.failSaves = 1;
    await ui("ads-save").scrollIntoViewIfNeeded();
    await ui("ads-save").click();
    await ui("ads-save-failed").waitFor({ timeout: 8000 });
    // The wizard brings the message into view (a short smooth scroll, instant under reduced motion).
    await page.waitForTimeout(700);
    await inView(ui("ads-save-failed"), "the save failure next to its button");
    // Its own «أعيدي المحاولة» sits inside the message, so the retry is in reach where she is looking.
    await inView(ui("ads-save-retry"), "the retry next to the failure");
    await shot("ads-save-failed-by-button");

    // 5. Mode switch: quick → advanced at once; advanced → quick asks and names what quick leaves out.
    await page.evaluate(() => window.scrollTo(0, 0));
    await ui("ads-mode-advanced").scrollIntoViewIfNeeded();
    await ui("ads-mode-advanced").click();
    await page.waitForTimeout(300);
    assert.equal(await ui("ads-mode-confirm").count(), 0, "quick → advanced switches without a question");
    await ui("ads-next").scrollIntoViewIfNeeded();
    await ui("ads-next").click();
    await page.getByRole("textbox", { name: "مواصفات الجمهور" }).fill("نساء من ٢٥ إلى ٤٠");
    await ui("ads-placement-facebook_feed").click();
    await ui("ads-mode-quick").scrollIntoViewIfNeeded();
    await ui("ads-mode-quick").click();
    await ui("ads-mode-lost").waitFor();
    const lost = await ui("ads-mode-lost").innerText();
    assert.match(lost, /اللي حددتِه في الجمهور والمواضع ما بينحفظ مع الترويج السريع: Meta بتختار الجمهور والمواضع تلقائياً\./);
    assert.doesNotMatch(lost, /وMeta بتختارها/);
    assert.doesNotMatch(lost, /كل ما أدخلتِه بيبقى/);
    await shot("ads-mode-switch-honest-copy");
    await ui("ads-mode-stay").click();
    await page.waitForTimeout(400);

    // 6. The tour card never covers the last actions. Back to the top of the wizard's own scroll first: on narrow screens
    // the tour button would otherwise sit under the sticky header.
    await page.evaluate(() => document.activeElement && document.activeElement.blur());
    await ui("ads-save").evaluate((node) => {
      let el = node.parentElement;
      while (el && !(el.scrollHeight > el.clientHeight + 1 && /(auto|scroll)/.test(getComputedStyle(el).overflowY))) el = el.parentElement;
      if (el) el.scrollTop = 0;
    });
    await page.waitForTimeout(300);
    await ui("ads-tour-start").scrollIntoViewIfNeeded();
    await ui("ads-tour-start").click();
    await ui("ads-tour").waitFor();
    await page.waitForTimeout(500);
    const scroller = page.locator('[data-testid="ads-save"]');
    // To the end of the wizard's own scroll (the nearest scrolling ancestor of its buttons), with no field focused (the
    // web keyboard layer would bring a focused field back into view).
    await page.evaluate(() => document.activeElement && document.activeElement.blur());
    const scrolled = await ui("ads-save").evaluate((node) => {
      let el = node.parentElement;
      while (el && !(el.scrollHeight > el.clientHeight + 1 && /(auto|scroll)/.test(getComputedStyle(el).overflowY))) el = el.parentElement;
      if (!el) return null;
      el.scrollTop = el.scrollHeight;
      return { top: el.scrollTop, height: el.scrollHeight, client: el.clientHeight };
    });
    assert.ok(scrolled, "the wizard scrolls");
    await page.waitForTimeout(500);
    const tourBox = await ui("ads-tour").boundingBox();
    const deleteBox = await ui("ads-delete-draft").boundingBox();
    const saveBox = await scroller.boundingBox();
    assert.ok(deleteBox.y + deleteBox.height <= tourBox.y + 1, `the last action ends above the tour card (${deleteBox.y + deleteBox.height} vs ${tourBox.y})`);
    assert.ok(saveBox.y + saveBox.height <= tourBox.y + 1, "«احفظي واخرجي» clears the tour card");
    await shot("ads-tour-leaves-room-for-actions");
    await ui("ads-tour-skip").click();

    // 7. Delete: the archive step fails, the sheet stays with its error; the retry closes.
    ads.state.failArchive = 1;
    await ui("ads-delete-draft").scrollIntoViewIfNeeded();
    await ui("ads-delete-draft").click();
    await ui("ads-delete-confirm").click();
    await page.locator('[aria-modal="true"] [data-testid="ads-outcome-problem"]').waitFor({ timeout: 8000 });
    assert.ok(await ui("ads-delete-confirm").isVisible(), "the delete sheet stays open on a failed archive");
    assert.match(await ui("ads-delete-body").innerText(), /انلغت المسودة، بس ما قدرنا نشيلها من قائمتكِ/, "the sheet says the draft is cancelled");
    assert.equal(await ui("ads-delete-back").count(), 0, "no «تراجعي» back into a cancelled draft");
    await shot("ads-delete-archive-failed-sheet-open");
    const cancels = ads.state.actions.filter((a) => a === "cancel").length;
    await ui("ads-delete-confirm").click();
    await ui("ads-delete-confirm").waitFor({ state: "hidden", timeout: 8000 });
    assert.equal(ads.state.actions.filter((a) => a === "cancel").length, cancels, "the retry only archives (no second cancel)");
    await page.waitForTimeout(500);

    // 7b. The archive fails again on another draft, and she leaves the sheet with Back: the wizard closes (no editing a
    // cancelled draft), and nothing tries to save it again.
    await closeInvites();
    if (!await ui("ads-tab-home").isVisible().catch(() => false)) await back();
    await ui("ads-tab-home").click();
    await ui("ads-create").first().click();
    await ui("ads-title").waitFor();
    await ui("ads-title").fill("مسودة ستُلغى");
    await page.getByText("محفوظة كمسودة", { exact: true }).waitFor({ timeout: 9000 });
    await ui("ads-title").fill("مسودة ستُلغى بعد تعديل");
    // The toast of the deletion in 7 has gone, so nothing on screen claims this one was removed.
    await page.getByText("حُذفت المسودة", { exact: true }).waitFor({ state: "hidden", timeout: 10000 }).catch(() => {});
    ads.state.failArchive = 1;
    await ui("ads-delete-draft").scrollIntoViewIfNeeded();
    await ui("ads-delete-draft").click();
    await ui("ads-delete-confirm").click();
    await ui("ads-delete-leave").waitFor({ timeout: 8000 });
    const cancelAt = ads.state.actions.lastIndexOf("cancel");
    assert.ok(cancelAt >= 0, "the draft was cancelled");
    assert.equal(await page.getByText("حُذفت المسودة", { exact: true }).count(), 0, "no «removed» toast for a draft still listed");
    await shot("ads-delete-cancelled-archive-failed");
    await back();
    await ui("ads-title").waitFor({ state: "hidden", timeout: 8000 });
    await page.waitForTimeout(4500);
    assert.equal(await ui("ads-title").count(), 0, "the wizard stays closed");
    assert.deepEqual(ads.state.actions.slice(cancelAt + 1).filter((a) => a === "save_draft"), [], "no save is sent for the cancelled draft");
    assert.equal(ads.state.rejectedSaves, 0, "the server refused no save");
    await shot("ads-delete-cancelled-wizard-closed");

    // 8. A typed page request survives the close button.
    await closeInvites();
    if (!await ui("ads-tab-pages").isVisible().catch(() => false)) await back();
    await ui("ads-tab-pages").click();
    await ui("ads-add-page").click();
    await ui("ads-page-label").fill("صفحة ليلى الثانية");
    await ui("ads-page-url").fill("https://facebook.com/layla.second");
    await button("إغلاق").last().click();
    await ui("ads-page-leave").waitFor();
    await shot("ads-page-request-keep-or-discard");
    await ui("ads-page-keep").click();
    assert.equal(await ui("ads-page-label").inputValue(), "صفحة ليلى الثانية", "her typed name is still there");
    await button("إغلاق").last().click();
    await ui("ads-page-discard").click();
    await ui("ads-page-label").waitFor({ state: "hidden" });

    // 8b. A request that was sent closes the sheet by itself, past the question, and is sent once.
    await ui("ads-add-page").click();
    await ui("ads-page-label").fill("صفحة ليلى الثانية");
    await ui("ads-page-url").fill("https://facebook.com/layla.second");
    ads.state.saveDelay = 0;
    await ui("ads-page-request").click();
    await ui("ads-page-label").waitFor({ state: "hidden", timeout: 8000 });
    await page.waitForTimeout(800);
    assert.equal(ads.state.actions.filter((a) => a === "request_page").length, 1, "request_page was sent exactly once");
    assert.equal(await ui("ads-page-leave").count(), 0, "no leave question for a sent request");
    assert.equal(ads.state.workspace.pages.filter((p) => p.label === "صفحة ليلى الثانية").length, 1, "one new page");
    await shot("ads-page-request-sent-sheet-closed");

    // 9. Connecting from the wizard shows its wait on the button.
    await ui("ads-tab-home").click();
    await ui("ads-create").first().click();
    await ui("ads-title").waitFor();
    // Two identities by now (8b added one): choose hers, so the draft is savable and connecting saves it first.
    const identity = ui("ads-identity-page-1");
    if (await identity.count()) { await identity.scrollIntoViewIfNeeded(); await identity.click(); }
    ads.state.saveDelay = 1500;
    await ui("ads-title").fill("إعلان جديد للربط");
    const connect = ui("ads-wizard-connect-facebook");
    await connect.scrollIntoViewIfNeeded();
    const savesBefore = ads.state.actions.filter((a) => a === "save_draft").length;
    await connect.click();
    await page.waitForTimeout(250);
    assert.equal(await connect.getAttribute("aria-busy"), "true", "the connect button shows its wait");
    assert.equal(await connect.getAttribute("aria-disabled"), "true", "the connect button is disabled while pending");
    await connect.click({ force: true, timeout: 2000 }).catch(() => {});
    await page.waitForTimeout(200);
    await shot("ads-connect-pending");
    assert.ok(ads.state.actions.filter((a) => a === "save_draft").length - savesBefore <= 1, "a second press sends no second save");
    ads.state.saveDelay = 0;
    await page.waitForTimeout(2000);

    assert.deepEqual(errors, [], "no browser runtime errors");
    if (unknown.size) console.log("answered with null:", [...unknown].join(", "));
    console.log("apple-ads: all checks passed", engine, width + "x" + height);
  } catch (error) {
    await page.screenshot({ path: path.join(out, "failure.png") }).catch(() => {});
    if (unknown.size) console.log("answered with null:", [...unknown].join(", "));
    throw error;
  } finally {
    await browser.close();
  }
}

main().catch((error) => { console.error(error); process.exit(1); });
