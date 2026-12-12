// «أهدافي» (her personal goals inside NatureCare Plus), the whole journey against synthetic server answers only:
// the section switched off (the introduction, unchanged) → switched on with no goal → the first goal (a validation
// message, a server refusal kept in the sheet, a lost reply answered by the same id, then success) → three deliveries
// while she was away shown as ONE arrival → the owner's example exactly (600,000 target, 390,000 confirmed = 65%,
// 90,000 expected kept apart, 210,000 remaining) → how the figure was made (a reversal, the simulator's «نحو 11 طلباً»)
// → the nearest step opening its order → a delivery (480,000 = 80%) → pause and resume → the goal reached and its story
// → archive → five goals (the limit, long names, an orders goal) → plans, rhythm and a support request → a stale copy
// → a first read that fails, then a retry → hidden amounts.
// REVIEW_GOALS=1 node tests/e2e/web-journey.cjs <web export> <evidence directory>
// Optional: VIEWPORT_WIDTH=360 VIEWPORT_HEIGHT=640, DESIGN_THEME=night, DESIGN_TEXT_SIZE=larger, REDUCED_MOTION=1.
const assert = require("node:assert/strict");
const { createPlusFixture } = require("./review-plus.cjs");

const dayOf = (ms) => new Date(ms + 3 * 3600000).toISOString().slice(0, 10);
const today = dayOf(Date.now());
const days = (n) => dayOf(Date.now() + n * 86400000);
const ago = (hours) => new Date(Date.now() - hours * 3600000).toISOString();
const GOAL_ID = "9d1c2f3a-0000-4000-8000-000000000001";
const LIMIT = "تتابعين خمسة أهداف كحد أقصى. أرشفي هدفاً لتضيفي غيره";
const REFUSAL = "الفترة غير صحيحة: تبدأ قريباً من اليوم وتنتهي اليوم أو بعده";

function goal(over) {
  const g = { id: GOAL_ID, title: "قسط البيت", reason: "لنسكن بيتنا قبل الشتاء", icon: "home", metric: "profit", target: 600000, starts_on: days(-10), ends_on: days(20),
    state: "active", is_primary: true, phase: "running", days_total: 31, days_left: 21, confirmed: 0, orders: 0, expected: 0, expected_orders: 0, reached_at: null, events: [], ...over };
  return { ...g, remaining: Math.max(0, g.target - g.confirmed), percent: Math.min(100, Math.floor((g.confirmed * 100) / g.target)) };
}
const event = (kind, value, seen, hours = 5) => ({ kind, at: ago(hours), value, target: 600000, seen });

function createGoalsFixture() {
  const plus = createPlusFixture();
  plus.mode = "ok";
  const state = {
    plus, enabled: false, fail: false, goals: [], saveMode: "ok", saves: [], actions: [], seen: [], plans: [], profiles: [], supports: [], details: 0, reads: 0,
    /** The server keeps saying «unseen» (as if the seen call was lost): the app itself must not replay the scene. */
    keepUnseen: false,
    profile: { path: null, rhythm: [] },
    planRows: [{ rule: "followup_due", enabled: false, since: null, due: 1 }, { rule: "postpone_day", enabled: false, since: null, due: 0 }, { rule: "stock_wait", enabled: true, since: ago(40), due: 1 }],
    support: [],
    /** The stages of the owner's example. */
    stage(name) {
      const base = { id: GOAL_ID };
      if (name === "example") state.goals = [goal({ ...base, confirmed: 390000, orders: 19, expected: 90000, expected_orders: 4, events: [event("quarter", 165000, false, 30), event("half", 390000, false, 5)] })];
      if (name === "delivered") state.goals = [goal({ ...base, confirmed: 480000, orders: 23, events: [event("quarter", 165000, true, 50), event("half", 390000, true, 25), event("three_quarters", 480000, false, 1)] })];
      if (name === "reached") state.goals = [goal({ ...base, confirmed: 615000, orders: 29, reached_at: ago(1),
        events: [event("quarter", 165000, true, 90), event("half", 390000, true, 60), event("three_quarters", 480000, true, 30), event("reached", 615000, false, 1)] })];
      if (name === "full") state.goals = [
        goal({ ...base, id: "g-main", title: "رحلة العمرة مع أمي وأختي في شهر رمضان القادم إن شاء الله", reason: "وعد قطعته لأمي منذ سنتين، وأريد أن أفي به من عملي أنا", icon: "plane",
          target: 125000000, confirmed: 98765000, orders: 412, expected: 12345000, expected_orders: 37, days_total: 365, days_left: 1, ends_on: today, starts_on: days(-364) }),
        goal({ id: "g-orders", title: "أربعون طلباً هذا الشهر", reason: null, icon: "target", metric: "orders", target: 40, confirmed: 26, orders: 26, expected: 3, expected_orders: 3, is_primary: false }),
        goal({ id: "g-soon", title: "هدية", reason: null, icon: "gift", target: 50000, is_primary: false, phase: "upcoming", starts_on: days(3), ends_on: days(33), days_left: 31 }),
        goal({ id: "g-paused", title: "هاتف جديد", icon: "phone", target: 900000, confirmed: 300000, orders: 14, is_primary: false, state: "paused" }),
        goal({ id: "g-ended", title: "كتب الجامعة", icon: "book", target: 200000, confirmed: 160000, orders: 9, is_primary: false, phase: "ended", starts_on: days(-40), ends_on: days(-9), days_left: 0 }),
        goal({ id: "g-old", title: "قسط البيت", target: 600000, confirmed: 615000, orders: 29, is_primary: false, state: "archived", reached_at: ago(200), starts_on: days(-60), ends_on: days(-30), days_left: 0, phase: "ended" }),
        goal({ id: "g-old2", title: "بداية خفيفة", icon: "sprout", target: 100000, confirmed: 40000, orders: 3, is_primary: false, state: "archived", starts_on: days(-120), ends_on: days(-90), days_left: 0, phase: "ended" }),
      ];
    },
    home() {
      const goals = state.goals;
      return { enabled: true, challenges_enabled: false, role: "marketer", today, goals, limit: 5,
        balance: { yours: 1, customer: 1, delivery: 2, stock: 1, admin: 0 },
        actions: [{ id: "act-1", kind: "decision", control: "yours", order_id: "o1", order_no: 101, source: "no_answer", at: ago(3) },
          { id: "act-2", kind: "stock", control: "stock", order_id: "o-stock", order_no: 117, source: "stock_wait", at: ago(20) }],
        baseline: { days: 30, orders: 21, profit: 420000, mean_profit: 20000, previous: { orders: 17, profit: 330000 } },
        profile: state.profile, plans: state.planRows, support: state.support, support_inbox_open: 0 };
    },
  };
  const refuse = (j, message) => { j({ message, code: "P0001", details: null, hint: null }, 400); return true; };
  state.route = (r, u, j) => {
    const name = u.pathname.split("/").pop();
    const input = () => JSON.parse(r.request().postData() || "{}");
    if (name === "goals_home") {
      state.reads++;
      if (state.fail) { j({ message: "boom" }, 500); return true; }
      j(state.enabled ? state.home() : { enabled: false });
      return true;
    }
    if (name === "goal_save") {
      const { p_id, p_data } = input();
      state.saves.push({ id: p_id, data: p_data, mode: state.saveMode });
      if (state.saveMode === "refuse") return refuse(j, REFUSAL);
      // The reply never arrives: nothing tells her it was saved.
      if (state.saveMode === "lost") { void r.abort("connectionfailed"); return true; }
      if (state.goals.filter((g) => g.state !== "archived").length >= 5 && !state.goals.some((g) => g.id === p_id)) return refuse(j, LIMIT);
      const before = state.goals.find((g) => g.id === p_id);
      const next = goal({ ...(before || { is_primary: !state.goals.some((g) => g.is_primary && g.state !== "archived") }), id: p_id, title: p_data.title, reason: p_data.reason || null, icon: p_data.icon,
        metric: p_data.metric, target: Number(p_data.target), starts_on: p_data.starts_on, ends_on: p_data.ends_on });
      state.goals = before ? state.goals.map((g) => (g.id === p_id ? next : g)) : [...state.goals, next];
      j(state.home());
      return true;
    }
    if (name === "goal_action") {
      const { p_id, p_action } = input();
      state.actions.push({ id: p_id, action: p_action });
      state.goals = state.goals.map((g) => {
        if (p_action === "primary") return { ...g, is_primary: g.id === p_id };
        if (g.id !== p_id) return g;
        return { ...g, state: p_action === "pause" ? "paused" : p_action === "resume" ? "active" : "archived", is_primary: p_action === "archive" ? false : g.is_primary };
      });
      j(state.home());
      return true;
    }
    if (name === "goal_seen") {
      const { p_id, p_kinds } = input();
      state.seen.push({ id: p_id, kinds: p_kinds });
      if (!state.keepUnseen) state.goals = state.goals.map((g) => (g.id === p_id ? { ...g, events: g.events.map((e) => (p_kinds.includes(e.kind) ? { ...e, seen: true } : e)) } : g));
      j(true);
      return true;
    }
    if (name === "goal_details") {
      state.details++;
      const g = state.goals.find((x) => x.id === input().p_id);
      if (!g) return refuse(j, "الهدف غير موجود");
      if (state.detailsFail) { j({ message: "boom" }, 500); return true; }
      const row = (order_no, amount, hours, extra = {}) => ({ order_id: "o-" + order_no, order_no, status: "delivered", amount, at: ago(hours), state: "confirmed", reversal: null, ...extra });
      j({ goal: g,
        rows: [row(131, 45000, 5), row(128, 60000, 30, { state: "partly_reversed", reversal: { amount: -15000, at: ago(8), reason: "أعاد العميل قطعة واحدة" } }),
          row(126, 25000, 52), row(124, 30000, 75, { status: "returned", state: "reversed", reversal: { amount: -30000, at: ago(40), reason: "مرتجع كامل" } }),
          ...Array.from({ length: 15 }, (_, i) => row(123 - i, 18000 + (i % 4) * 2000, 100 + i * 9))],
        waiting: g.expected > 0 ? [{ order_id: "o-140", order_no: 140, status: "in_delivery", amount: 30000, at: ago(2) }, { order_id: "o-139", order_no: 139, status: "assigned", amount: 25000, at: ago(6) },
          { order_id: "o-138", order_no: 138, status: "no_answer", amount: 20000, at: ago(20) }, { order_id: "o-137", order_no: 137, status: "new", amount: 15000, at: ago(26) }] : [],
        changes: [{ at: ago(120), before: { title: "قسط البيت", icon: "home", target: 500000, ends_on: days(10) }, after: { title: "قسط البيت", icon: "home", target: 600000, ends_on: days(20) } }] });
      return true;
    }
    if (name === "goal_plan_set") {
      const { p_rule, p_enabled } = input();
      state.plans.push({ rule: p_rule, enabled: p_enabled });
      state.planRows = state.planRows.map((p) => (p.rule === p_rule ? { ...p, enabled: p_enabled, since: p_enabled ? new Date().toISOString() : null } : p));
      j(state.home());
      return true;
    }
    if (name === "goal_profile_save") {
      const { p_data } = input();
      state.profiles.push(p_data);
      state.profile = { ...state.profile, ...p_data };
      j(state.home());
      return true;
    }
    if (name === "goal_support_request") {
      const { p_id, p_reason, p_note, p_share } = input();
      state.supports.push({ id: p_id, reason: p_reason, note: p_note, share: p_share });
      if (!state.support.some((x) => x.id === p_id)) state.support = [{ id: p_id, reason: p_reason, note: p_note || null, shared: p_share === true, created_at: new Date().toISOString(), closed_at: null }, ...state.support];
      j(state.home());
      return true;
    }
    return plus.route(r, u, j);
  };
  return state;
}

async function runGoalsReview({ page, shot, fixture }) {
  const w = page.viewportSize().width;
  const night = process.env.DESIGN_THEME === "night", large = process.env.DESIGN_TEXT_SIZE === "larger", reduced = process.env.REDUCED_MOTION === "1";
  const tag = [w, night ? "night" : "", large ? "large" : "", reduced ? "reduced" : ""].filter(Boolean).join("-");
  const snap = (n) => shot(`goals-${tag}-${n}`);
  const button = (name) => page.getByRole("button", { name, exact: true });
  const heading = (name) => page.getByRole("heading", { name, exact: true });
  const tab = (name) => page.getByRole("tab", { name, exact: true });
  const id = (name) => page.getByTestId(name);
  const box = (name) => page.getByRole("textbox", { name, exact: true });
  const goals = id("my-goals");
  const scene = id("goal-arrival");
  const pass = (line) => console.log("goals-review: pass ·", line);
  const login = async () => {
    await box("رقم الموبايل").fill("0912345678");
    await box("كلمة المرور").fill("good");
    await button("تسجيل الدخول").click();
  };
  const openGoals = async () => {
    await tab("حسابي").click();
    await button("NatureCare Plus").click();
    await id("plus-mark").waitFor();
    // The place she chose last is remembered: the tab is tapped only when it is not the one open.
    if ((await tab("الأهداف").getAttribute("aria-selected")) !== "true") await tab("الأهداف").click();
    if ((await tab("أهدافي الخاصة").getAttribute("aria-selected")) !== "true") await tab("أهدافي الخاصة").click();
    await plusInFlow();
  };
  // Reanimated's web cleanup pinned the card, the section tabs and the section once their entrance ended
  // (position:absolute at their size then), so the section slid up over the card (owner's screenshots, 8 December 2026).
  const plusInFlow = async () => {
    await page.waitForTimeout(1500);
    const layout = await page.evaluate(() => {
      const tabs = document.querySelector('[role="tablist"][aria-label="أقسام NatureCare Plus"]');
      const mark = document.querySelector('[data-testid="plus-mark"]');
      const section = document.querySelector('[data-testid^="plus-tab-"]');
      // Reanimated's pin: inline position:absolute with margin 0 and the size it had (web/unpinLayer.ts).
      const pinned = [...document.querySelectorAll("div")].filter((el) => el.style.position === "absolute" && el.style.margin === "0px" && el.style.width && el.contains(tabs ?? section)).length;
      const r = (el) => el?.getBoundingClientRect();
      return { pinned, tabsTop: r(tabs)?.top, tabsBottom: r(tabs)?.bottom, sectionTop: r(section)?.top, markBottom: r(mark)?.bottom };
    });
    assert.equal(layout.pinned, 0, "no Plus layer is pinned out of the flow: " + JSON.stringify(layout));
    assert.ok(layout.sectionTop >= layout.tabsBottom - 1, "the section starts below the section tabs: " + JSON.stringify(layout));
  };
  const back = async () => {
    await button("رجوع").click();
    await id("plus-mark").waitFor({ state: "detached" });
  };
  /** A new visit: Plus is left and opened again, so the section reads the server again. */
  const revisit = async () => { await back(); await openGoals(); };
  const closeSheet = async (title) => {
    await button("إغلاق").click();
    await heading(title).waitFor({ state: "hidden" });
  };
  const toastGone = (text) => page.getByText(text, { exact: true }).first().waitFor({ state: "hidden", timeout: 10000 }).catch(() => {});
  const bar = () => id("personal-goals-gallery-progress").first();
  const barNow = async () => Number(await bar().getAttribute("aria-valuenow"));
  const noHorizontalOverflow = async (where) => {
    const offenders = await page.evaluate(() => {
      const width = document.documentElement.clientWidth;
      const clipped = (e) => { for (let p = e.parentElement; p; p = p.parentElement) { const o = getComputedStyle(p).overflowX; if (o !== "visible") return true; } return false; };
      return [...document.querySelectorAll("div,span")].filter((e) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0 && (b.right > width + 1 || b.left < -1); })
        .filter((e) => !clipped(e)).map((e) => (e.getAttribute("aria-label") || e.textContent || "").slice(0, 40));
    });
    assert.deepEqual(offenders, [], `${where}: nothing runs past the ${w}px screen edge`);
  };
  /** Text cut by its own box inside the section or a sheet (a clipped word is a broken screen at large text). */
  const amountsShown = () => page.evaluate(() => {
    const visible = (e) => !!(e.offsetWidth || e.offsetHeight || e.getClientRects().length) && getComputedStyle(e).visibility !== "hidden";
    const root = document.querySelector('[data-testid="my-goals"]');
    if (!root) return ["no goals section"];
    const sheets = [...document.querySelectorAll('[role="dialog"], [aria-modal="true"]')];
    const texts = [root, ...sheets].flatMap((e) => [e.innerText, ...[...e.querySelectorAll("[aria-label]")].filter(visible).map((x) => x.getAttribute("aria-label"))]);
    return texts.filter((t) => /\d{1,3},\d{3}/.test(t || "")).map((t) => t.replace(/\s+/g, " ").slice(0, 90));
  });

  /** Every control of the section (and of an open sheet) is at least 44 px in both directions. */
  const smallTargets = () => page.evaluate(() => {
    const roots = [document.querySelector('[data-testid="my-goals"]'), ...document.querySelectorAll('[aria-modal="true"]')].filter(Boolean);
    return roots.flatMap((root) => [...root.querySelectorAll('[role="button"],[role="switch"],[role="radio"]')]).map((e) => ({ e, b: e.getBoundingClientRect() }))
      .filter(({ b }) => b.width > 0 && b.height > 0 && (b.width < 44 || b.height < 44))
      .map(({ e, b }) => `${(e.getAttribute("aria-label") || e.textContent || "").slice(0, 30)} ${Math.round(b.width)}×${Math.round(b.height)}`);
  });
  const targets = async (where) => assert.deepEqual(await smallTargets(), [], `${where}: every control is at least 44 px`);

  await login();
  await heading("أهلاً ليلى").waitFor();
  if (night || large) {
    await tab("حسابي").click();
    await button("مظهر التطبيق").click();
    if (night) await page.getByRole("radio", { name: "ليلي", exact: true }).click();
    if (large) await page.getByRole("radio", { name: "أكبر", exact: true }).click();
    await button("مراجعة التغييرات").click();
    await button("اعتماد المظهر").click();
    await heading("مظهر التطبيق").waitFor({ state: "hidden" });
    await toastGone("اعتُمدت التغييرات");
  }

  // 1. The section is off: the tab shows the introduction page it showed before (#148), and nothing of the new section.
  await openGoals();
  await id("goals-intro").waitFor();
  assert.equal(await goals.count(), 0, "no goals section while it is switched off");
  assert.equal(await id("goals-problem").count(), 0, "being off is not an error");
  await id("goals-intro").scrollIntoViewIfNeeded();
  await snap("01-off-intro");
  pass("section off: the introduction is unchanged");

  // 2. Switched on, no goal yet: an invitation and three places to start from. Nothing is created by itself.
  fixture.enabled = true;
  await revisit();
  await id("goals-first").waitFor();
  assert.equal(await id("goals-intro").count(), 0, "the introduction is gone once the section works");
  await heading("ابدئي هدفكِ الأول").scrollIntoViewIfNeeded();
  await snap("02-no-goal");
  await id("goal-path-growth").scrollIntoViewIfNeeded();
  await snap("02b-paths");
  await noHorizontalOverflow("no goal");
  assert.equal(fixture.saves.length, 0, "no goal is created before she saves");
  pass("enabled with no goal: invitation and three paths, nothing created");

  // 3. Her first goal. A path only fills the form; saving with no name says so in the sheet.
  await id("goal-path-growth").click();
  await heading("هدف جديد").waitFor();
  await page.waitForTimeout(500);
  await button("حفظ الهدف").click();
  await id("goal-editor-problem").waitFor();
  assert.equal(fixture.saves.length, 0, "an incomplete form is not sent");
  await snap("03-editor-validation");
  await box("اسم الهدف").fill("قسط البيت");
  await box("لماذا هذا الهدف؟ (اختياري)").fill("لنسكن بيتنا قبل الشتاء");
  await page.getByRole("radio", { name: "بيت", exact: true }).click().catch(() => {});
  await box("قيمة الهدف بالليرة السورية").fill("600000");
  await id("goal-fit").waitFor();
  await id("goal-fit").scrollIntoViewIfNeeded();
  await snap("03b-editor-filled");
  await noHorizontalOverflow("editor");
  await targets("editor");
  // The server refuses: its own sentence stays in the sheet with everything she typed.
  fixture.saveMode = "refuse";
  await button("حفظ الهدف").click();
  await id("goal-editor-failure").waitFor();
  assert.equal((await id("goal-editor-failure").innerText()).trim(), REFUSAL, "the server's sentence, as it is");
  assert.equal(await box("اسم الهدف").inputValue(), "قسط البيت", "what she typed is kept");
  await snap("03c-editor-refused");
  // The reply is lost: she is offered to try again, and the same id goes out.
  fixture.saveMode = "lost";
  await button("حفظ الهدف").click();
  await button("إعادة المحاولة").waitFor();
  assert.equal(await heading("هدف جديد").count(), 1, "the sheet stays open when no answer came");
  await snap("03d-editor-lost-reply");
  fixture.saveMode = "ok";
  await button("إعادة المحاولة").click();
  await heading("هدف جديد").waitFor({ state: "hidden" });
  await id("personal-goals-gallery-card").waitFor();
  assert.equal(new Set(fixture.saves.map((x) => x.id)).size, 1, "every attempt carries the same id");
  assert.equal(fixture.saves.length, 3, "three attempts reached the server");
  assert.equal(fixture.saves[2].data.target, 600000, "the target is sent as a number");
  assert.equal(await id("personal-goals-gallery-title").innerText(), "قسط البيت");
  assert.equal(await barNow(), 0, "a new goal starts at zero");
  assert.equal(await scene.count(), 0, "saving a goal is not an arrival");
  await id("personal-goals-gallery-card").scrollIntoViewIfNeeded();
  await snap("04-first-goal-saved");
  await toastGone("أُضيف هدفكِ");
  pass("first goal: validation message, server refusal kept in the sheet, lost reply retried with the same id, success");

  // 4. Three deliveries while she was away: two milestones unseen. ONE scene, told to the server once.
  fixture.stage("example");
  fixture.keepUnseen = true;
  await revisit();
  await scene.waitFor();
  await page.waitForTimeout(reduced ? 300 : 1400);
  assert.equal(await scene.count(), 1, "one scene for everything unseen");
  await snap("05-arrival-milestones");
  await id("goal-arrival-continue").click();
  await scene.waitFor({ state: "detached" });
  assert.equal(fixture.seen.length, 1, "goal_seen is called once");
  assert.deepEqual([...fixture.seen[0].kinds].sort(), ["half", "quarter"], "both milestones are marked in that one call");
  pass("arrival: two unseen milestones are one scene; goal_seen called once");

  // 5. The owner's example, exactly: 600,000 target, 390,000 confirmed = 65%, 90,000 expected apart, 210,000 remaining.
  await id("personal-goals-gallery-card").waitFor();
  assert.equal(await bar().getAttribute("role"), "progressbar");
  assert.equal(await barNow(), 65, "the bar's value is the confirmed 65% (never 80% with the expected)");
  const spoken = await bar().getAttribute("aria-label");
  assert.match(spoken, /تحقق 390,000 ل\.س من 600,000 ل\.س، أي 65 بالمئة/);
  assert.match(spoken, /بقي 210,000 ل\.س/);
  assert.match(spoken, /90,000 ل\.س متوقعة من 4 طلبات بعد التسليم، ولا تدخل في النسبة/);
  assert.ok((await id("personal-goals-gallery-card").getAttribute("aria-label")).includes("390,000 من 600,000 ل.س"));
  assert.equal(await id("personal-goals-gallery-remaining").getAttribute("aria-label"), "بقي 210,000 ل.س");
  assert.match(await id("personal-goals-gallery-context").innerText(), /بعد التسليم/);
  await id("personal-goals-gallery-card").scrollIntoViewIfNeeded();
  await snap("06-example-65");
  await noHorizontalOverflow("goal card");
  await targets("goal card");
  pass("owner's example: progressbar 65, 390,000 of 600,000, 90,000 expected apart, 210,000 remaining");

  // The server still says «unseen» (as if the seen call had been lost): a new visit does not replay the scene.
  await revisit();
  await id("personal-goals-gallery-card").waitFor();
  await page.waitForTimeout(1500);
  assert.equal(await scene.count(), 0, "the scene never plays twice");
  await tab("مكافآتي").click();
  await tab("الأهداف").click();
  await id("personal-goals-gallery-card").waitFor();
  await page.waitForTimeout(800);
  assert.equal(await scene.count(), 0, "opening the tab again does not replay it");
  assert.equal(fixture.seen.length, 1, "and nothing more is sent");
  fixture.keepUnseen = false;
  fixture.goals = fixture.goals.map((g) => ({ ...g, events: g.events.map((e) => ({ ...e, seen: true })) }));
  pass("arrival: a new visit and reopening the tab do not replay; goal_seen still once");

  // 6. How the figure was made: the orders, a reversal that lowered it, what waits, and an estimate of the way left.
  await id("personal-goals-gallery-details-cue").click();
  await heading("كيف حُسب هذا الرقم؟").waitFor();
  await id("goal-simulator").waitFor();
  assert.match(await id("goal-simulator").innerText(), /نحو 11 طلباً/, "210,000 ÷ 20,000 reads «نحو 11 طلباً»");
  await snap("07-details-summary");
  await id("goal-simulator").scrollIntoViewIfNeeded();
  const whatIf = await id("goal-what-if").innerText();
  await button("زيادة طلب").click();
  await button("زيادة طلب").click();
  await page.waitForTimeout(400);
  assert.notEqual(await id("goal-what-if").innerText(), whatIf, "the «ماذا لو؟» line follows the stepper");
  await id("goal-what-if").scrollIntoViewIfNeeded();
  await snap("07b-details-simulator");
  assert.match(await id("goal-rows").innerText(), /مرتجع جزئياً/);
  assert.match(await id("goal-rows").innerText(), /أعاد العميل قطعة واحدة/, "the reversal says why");
  await id("goal-rows").scrollIntoViewIfNeeded();
  await snap("07c-details-rows-reversal");
  await id("goal-waiting").scrollIntoViewIfNeeded();
  await snap("07d-details-waiting");
  await id("goal-changes").scrollIntoViewIfNeeded();
  assert.match(await id("goal-changes").innerText(), /500,000/, "the change of target is on record");
  await snap("07e-details-compare-changes");
  await noHorizontalOverflow("details");
  await targets("details");
  await closeSheet("كيف حُسب هذا الرقم؟");
  pass("details: reversal with its reason, simulator «نحو 11 طلباً», what-if stepper, waiting list, change log");

  // 7. The nearest step is one order waiting on her; it opens that order, and the way back returns to her goals.
  await id("goal-next-step").scrollIntoViewIfNeeded();
  assert.equal(await id("goal-step-action").getAttribute("aria-label"), "افتحي الطلب: تابعي طلب رقم 101");
  await button("ميزان التحكّم").click();
  await page.waitForTimeout(500);
  await snap("08-next-step-balance");
  await id("goal-step-action").click();
  await heading("طلب 101").first().waitFor();
  await page.getByText(/ريم أحمد/).filter({ visible: true }).first().waitFor();
  await snap("08b-order-opened");
  // The way back shows the goals she left at once and reads the server again; that read is answered before the next
  // stage changes what the server says (in the browser it starts a moment later, after the sealed vault is read).
  const readsBefore = fixture.reads;
  await button("رجوع").first().click();
  await id("personal-goals-gallery-card").waitFor();
  for (let i = 0; i < 100 && fixture.reads === readsBefore; i++) await page.waitForTimeout(50);
  assert.ok(fixture.reads > readsBefore, "the way back reads her goals again");
  await page.waitForTimeout(300);
  pass("next step: «افتحي الطلب» opens order 101 and the way back returns to the goals");

  // 8. A delivery: 480,000 = 80%. The number and the bar follow; nothing is left as «expected».
  fixture.stage("delivered");
  await revisit();
  await scene.waitFor();
  await page.waitForTimeout(reduced ? 300 : 1400);
  await snap("09-arrival-three-quarters");
  await id("goal-arrival-continue").click();
  await scene.waitFor({ state: "detached" });
  assert.equal(fixture.seen.length, 2, "the new milestone is marked once");
  assert.equal(await barNow(), 80);
  assert.ok((await id("personal-goals-gallery-card").getAttribute("aria-label")).includes("480,000 من 600,000 ل.س"));
  assert.equal(await id("personal-goals-gallery-remaining").getAttribute("aria-label"), "بقي 120,000 ل.س");
  assert.equal(await id("personal-goals-gallery-context").count(), 0, "no expected line when nothing waits");
  await id("personal-goals-gallery-card").scrollIntoViewIfNeeded();
  await snap("10-after-delivery-80");
  pass("after a delivery: progressbar 80, 480,000 confirmed, 120,000 remaining");

  // 9. Pause and resume: each waits for the server and says what happened.
  await button("إدارة الهدف: قسط البيت").click();
  await heading("قسط البيت").nth(1).waitFor().catch(() => {});
  await button("إيقاف مؤقت").waitFor();
  await snap("11-manage-menu");
  await button("إيقاف مؤقت").click();
  await button("استئناف الهدف").waitFor();
  assert.deepEqual(fixture.actions.at(-1), { id: GOAL_ID, action: "pause" });
  await id("personal-goals-gallery-card").scrollIntoViewIfNeeded();
  await snap("11b-paused");
  await toastGone("توقف الهدف مؤقتاً");
  await button("استئناف الهدف").click();
  await button("استئناف الهدف").waitFor({ state: "detached" });
  assert.deepEqual(fixture.actions.at(-1), { id: GOAL_ID, action: "resume" });
  await toastGone("عاد هدفكِ إلى العدّ");
  pass("pause and resume through the server");

  // 10. Reached: the arrival leads to her story. The share text carries no figure unless she adds it.
  fixture.stage("reached");
  await revisit();
  await scene.waitFor();
  await page.waitForTimeout(reduced ? 300 : 1400);
  await snap("12-arrival-reached");
  await id("goal-arrival-story").click();
  await heading("قصة إنجازي").waitFor();
  assert.equal(fixture.seen.length, 3);
  assert.doesNotMatch(await id("goal-story-text").innerText(), /\d{3},\d{3}/, "no figure in the story unless she adds it");
  const figureSwitch = page.getByRole("switch", { name: "أضيف الرقم", exact: true });
  assert.equal(await figureSwitch.getAttribute("aria-checked"), "false", "«أضيف الرقم» is off by default");
  await snap("13-story");
  await figureSwitch.click();
  await page.waitForTimeout(300);
  assert.match(await id("goal-story-text").innerText(), /615,000/);
  await id("goal-story-text").scrollIntoViewIfNeeded();
  await snap("13b-story-with-figure");
  await closeSheet("قصة إنجازي");
  await id("goal-reached").waitFor();
  assert.equal(await barNow(), 100);
  await id("personal-goals-gallery-card").scrollIntoViewIfNeeded();
  await snap("14-reached-card");
  await id("goal-reached").scrollIntoViewIfNeeded();
  await snap("14b-reached-choices");
  pass("reached: arrival once, story sheet, figure only when she adds it");

  // 11. Archive asks once, says nothing is deleted, and the goal moves to the record.
  await id("goal-reached").getByRole("button", { name: "أرشفة", exact: true }).click();
  await id("goal-archive-confirm").waitFor();
  await snap("15-archive-confirm");
  await button("أرشفة الهدف").click();
  await id("goals-first").waitFor();
  assert.deepEqual(fixture.actions.at(-1), { id: GOAL_ID, action: "archive" });
  await toastGone("حُفظ الهدف في السجل");
  await id("goals-history").scrollIntoViewIfNeeded();
  await id("goals-history").click();
  await id("goal-archived").waitFor();
  await page.waitForTimeout(500);
  await id("goal-archived").scrollIntoViewIfNeeded();
  await snap("15b-record");
  pass("archive: confirmed once, the goal is kept in the record");

  // 12. Five goals (the limit): long names, a huge figure, an orders goal, one not started, one paused, one ended.
  fixture.stage("full");
  await revisit();
  await id("personal-goals-gallery-card").waitFor();
  await page.waitForTimeout(600);
  await id("personal-goals-gallery-card").scrollIntoViewIfNeeded();
  await snap("16-full-primary-long");
  await noHorizontalOverflow("five goals");
  await targets("five goals");
  await page.getByRole("radio", { name: "قائمة", exact: true }).click();
  const goalRows = id("personal-goals-gallery-list").getByRole("button");
  assert.equal(await goalRows.count(), 5, "all five goals are available in the list");
  await goalRows.nth(1).scrollIntoViewIfNeeded();
  await snap("16b-other-goals");
  await page.getByRole("radio", { name: "بطاقات", exact: true }).click();
  await id("goals-limit").scrollIntoViewIfNeeded();
  assert.equal(await button("هدف جديد").getAttribute("aria-disabled"), "true", "no sixth goal");
  assert.match(await id("goals-limit").innerText(), /تتابعين خمسة أهداف كحد أقصى/);
  await snap("16c-limit");
  pass("five goals: rows for the others, «هدف جديد» disabled with the limit sentence, no overflow");

  // 13. The tools: a plan, her rhythm, a support request that shares nothing unless she says so.
  await id("goal-tool-plans").scrollIntoViewIfNeeded();
  await snap("17-tools");
  await id("goal-tool-plans").click();
  await heading("خططي: إذا… فـ…").waitFor();
  await page.getByRole("switch").first().click();
  await page.waitForTimeout(600);
  assert.equal(fixture.plans.length, 1, "the plan is saved on the server");
  await snap("17b-plans");
  await closeSheet("خططي: إذا… فـ…");
  await id("goal-tool-rhythm").click();
  await heading("إيقاعي").waitFor();
  await button("الأحد").click();
  await button("الثلاثاء").click();
  await page.waitForTimeout(300);
  await snap("17c-rhythm");
  await targets("rhythm");
  await button("حفظ إيقاعي").click();
  await heading("إيقاعي").waitFor({ state: "hidden" });
  assert.deepEqual(fixture.profiles.at(-1).rhythm, [0, 2]);
  await toastGone("حُفظ إيقاعكِ");
  await id("goal-tool-support").scrollIntoViewIfNeeded();
  await id("goal-tool-support").click();
  await heading("أطلب دعماً").waitFor();
  await page.getByRole("radiogroup", { name: "سبب طلب الدعم" }).getByRole("radio").first().click();
  await box("ملاحظة لمشرفتكِ (اختياري)").fill("أحتاج متابعة طلبات تنتظر المخزون منذ يومين");
  const shareSwitch = page.getByRole("switch", { name: "أشارك نسبة التقدم والأيام المتبقية فقط", exact: true });
  assert.equal(await shareSwitch.getAttribute("aria-checked"), "false", "sharing her progress is off by default");
  await snap("17d-support");
  await targets("support request");
  await button("إرسال إلى مشرفتي").click();
  await heading("أطلب دعماً").waitFor({ state: "hidden" });
  assert.equal(fixture.supports.length, 1);
  assert.equal(fixture.supports[0].share, false, "nothing of her goal is shared");
  assert.deepEqual(Object.keys(fixture.supports[0]).sort(), ["id", "note", "reason", "share"], "the request carries no goal name, reason or amount");
  await toastGone("وصل طلبكِ إلى مشرفتكِ");
  await id("goal-tool-support").scrollIntoViewIfNeeded();
  await snap("17e-tools-after");
  pass("tools: plan switched on the server, rhythm saved, support request sent with sharing off");

  // 14. A stale copy: the next read fails. What she saw stays, with a calm note; retry updates it in place.
  fixture.stage("delivered");
  fixture.goals = fixture.goals.map((g) => ({ ...g, events: g.events.map((e) => ({ ...e, seen: true })) }));
  await revisit();
  await id("personal-goals-gallery-card").waitFor();
  assert.equal(await barNow(), 80);
  fixture.fail = true;
  await revisit();
  await page.getByText(/قد لا تكون الأرقام محدّثة/).waitFor();
  assert.equal(await barNow(), 80, "the last copy stays on screen");
  assert.equal(await id("goals-problem").count(), 0, "a stale copy is not an error page");
  await id("personal-goals-gallery-remaining").scrollIntoViewIfNeeded();
  await snap("18-stale-copy");
  fixture.fail = false;
  fixture.goals = [goal({ confirmed: 510000, orders: 24, events: fixture.goals[0].events })];
  await goals.getByRole("button", { name: "إعادة المحاولة", exact: true }).click();
  await page.getByText(/قد لا تكون الأرقام محدّثة/).waitFor({ state: "detached" });
  await page.waitForFunction(() => document.querySelector('[data-testid="personal-goals-gallery-progress"]')?.getAttribute("aria-valuenow") === "85");
  assert.ok((await id("personal-goals-gallery-card").getAttribute("aria-label")).includes("510,000 من 600,000 ل.س"));
  pass("stale copy: kept with «قد لا تكون الأرقام محدّثة»; retry updates the bar to 85 in place");

  // 15. A first read that fails (nothing to show): the problem in place, and a retry that works.
  fixture.fail = true;
  await page.reload();
  const phone = box("رقم الموبايل");
  await Promise.race([phone.waitFor({ timeout: 20000 }), heading("أهلاً ليلى").waitFor({ timeout: 20000 })]);
  if (await phone.isVisible().catch(() => false)) await login();
  await heading("أهلاً ليلى").waitFor();
  await openGoals();
  await id("goals-problem").waitFor();
  assert.equal(await id("personal-goals-gallery-card").count(), 0);
  await id("goals-problem").scrollIntoViewIfNeeded();
  await snap("19-first-read-failed");
  fixture.fail = false;
  await id("goals-problem").getByRole("button", { name: "إعادة المحاولة", exact: true }).click();
  await id("personal-goals-gallery-card").waitFor();
  assert.equal(await barNow(), 85);
  pass("first read failed: problem panel with retry, then the goals");

  // 16. Hidden amounts: no amount of hers in the section, its sheets or what is read out.
  fixture.goals = [goal({ confirmed: 390000, orders: 19, expected: 90000, expected_orders: 4, events: [event("quarter", 165000, true, 30), event("half", 390000, true, 5)] })];
  await back();
  await page.getByRole("switch", { name: "إخفاء المبالغ والأرباح", exact: true }).click();
  await button("NatureCare Plus").click();
  await id("plus-mark").waitFor();
  await id("personal-goals-gallery-card").waitFor();
  await page.waitForTimeout(600);
  assert.equal(await barNow(), 65, "the percentage stays");
  assert.deepEqual(await amountsShown(), [], "no amount in the goals section or its labels");
  await id("personal-goals-gallery-card").scrollIntoViewIfNeeded();
  await snap("20-hidden-amounts");
  await id("personal-goals-gallery-details-cue").click();
  await id("goal-rows").waitFor();
  assert.deepEqual(await amountsShown(), [], "no amount in the details");
  await snap("20b-hidden-details");
  await closeSheet("كيف حُسب هذا الرقم؟");
  await back();
  await page.getByRole("switch", { name: "إخفاء المبالغ والأرباح", exact: true }).click();
  pass("hidden amounts: nothing shown or read out, the percentage stays");

  // From the home portal (the way the owner came): the card, the section tabs and the section enter one after another,
  // and once their entrances end they stay in the flow at every width.
  await tab("الرئيسية").click();
  await button("NatureCare Plus — المكافآت والنمو").click();
  await id("plus-mark").waitFor();
  await plusInFlow();
  await snap("21-portal-in-flow");
  const height = page.viewportSize().height;
  await page.setViewportSize({ width: 320, height: 700 });
  await plusInFlow();
  await page.setViewportSize({ width: w, height });
  pass("from the home portal: the card, the section tabs and the section stay in the flow after their entrances, also at 320");
  console.log(`goals-review: done at ${tag} · goals_home reads ${fixture.reads}, goal_save ${fixture.saves.length}, goal_seen ${fixture.seen.length}, goal_action ${fixture.actions.length}`);
}

module.exports = { createGoalsFixture, runGoalsReview };
