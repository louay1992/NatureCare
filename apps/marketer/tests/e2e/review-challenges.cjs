// «تحدّي الفريق», the whole journey against an in-memory server only, in one run and two sessions.
// The marketer (inside NatureCare Plus › «أهدافي»): the section switched off shows nothing; the invitation with its
// coarse clock (not a live region) and who joined; a join the server refuses because joining closed meanwhile (its
// sentence as it is, and the card of a challenge that closed without her); the confirmation sheet; a join whose reply
// is lost and then asked again without joining twice, with the chip and «صار إلكِ مكان معنا» only after the answer; the
// quiet way out; the running challenge with her estimated share; the target reached and awaiting confirmation; the
// settled receipt with the payout scene exactly once; a share the administration holds; a challenge that did not reach
// its target; the older ones folded away.
// The supervisor (the same account, now a supervisor): the home with its three destinations; the empty studio; a draft
// (validation, a product challenge needs a product, a lost save asked again as the same draft, nothing held); the check
// before announcing (stock shortage, insufficient balance, then 1,200,000 → 700,000 for a 500,000 prize); an announce
// whose reply is lost and then checked; the slide that announces and holds once; a cancel the server refuses because a
// marketer joined meanwhile; following each member's contribution and where the prize is.
// The second terms the server now announces every challenge under: joining open while it already counts, her orders counted
// from her joining, one live challenge at a time, a moved marketer staying in hers, every rule in words before announcing,
// paying at the next run with no waiting time, and a challenge the supervisor took over with the team, to follow only.
// REVIEW_CHALLENGES=1 node tests/e2e/web-journey.cjs <web export> <evidence directory>
// Optional: VIEWPORT_WIDTH=360 VIEWPORT_HEIGHT=640, DESIGN_THEME=night, DESIGN_TEXT_SIZE=larger, REDUCED_MOTION=1.
const assert = require("node:assert/strict");

const H = 3600000, D = 24 * H;
const at = (ms) => new Date(Date.now() + ms).toISOString();
const refusal = (message) => ({ code: "P0001", message });
const JOIN_CLOSED = "انتهى وقت الانضمام إلى هذا التحدّي";
const CANCEL_REFUSED = "انضمّت مسوّقات إلى التحدّي أو أُغلق الانضمام. الإلغاء الآن من الإدارة فقط";
const STOCK_SHORT = "المتاح من المنتج لا يغطي هدف التحدّي. خفّضي الهدف أو اختاري منتجاً آخر";
const BALANCE_SHORT = "رصيدك المتاح لا يكفي لحجز الجائزة";
const ME = "ليلى حسن";
// What the server announces every challenge under now (the second terms).
const TERMS = { version: 2, close_policy: "at_target", value_basis: "company_price", settle_hours: 0 };
// The rules the server sends with the check before announcing (challenge_rules()).
const RULES = [
  { code: "join", text: "الانضمام مجاني واختياري حتى الموعد المحدّد أعلاه أو بلوغ الهدف. يبدأ احتساب كل مسوّقة من بداية التحدّي أو لحظة انضمامها، أيهما أحدث." },
  { code: "counts", text: "تُحتسب طلبات زبونات المسوّقة ومشترياتها من رصيدها إذا أُنشئ الطلب وسُلّم ضمن المدة. بيعكِ أنتِ لا يُحتسب في التحدّي." },
  { code: "returns", text: "المرتجع قبل الصرف يُنقص القطع والقيمة، ويبقى الطلب في عدد الطلبات ما دام فيه جزء مؤهل." },
  { code: "close", text: "يُغلق التحدّي عند بلوغ الهدف أو بانتهاء المدة، أيهما أسبق. إن لم يتحقق الهدف عادت الجائزة كاملة إلى رصيدكِ." },
  { code: "payout", text: "عند النجاح يُعاد التحقق من الطلبات، ثم تُوزَّع الجائزة حسب مساهمة كل مسوّقة في دورة المعالجة التالية، دون مهلة تثبيت." },
  { code: "after_payout", text: "المرتجع بعد الصرف لا يسترد جائزة التحدّي، وتُعكس عمولات البيع المعتادة، وتصل إشارة إلى الإدارة." },
  { code: "transfer", text: "لكل مسوّقة مشاركة واحدة جارية. نقلها إلى فريق آخر لا يلغي مشاركتها. يمكنها التبديل إذا سُمح بالانسحاب من الحالي والانضمام للجديد." },
];

/** A challenge as the marketer «ليلى حسن» sees it. */
function memberChallenge(extra = {}) {
  return {
    id: "c-live", title: "أربعون طلباً في أسبوعين", team: "فريق الياسمين", team_id: "t1", sponsor: "هدى", mine: false, metric: "orders", target: 40, min_qty: 1,
    product: null, prize: 500000, currency: "SYP", join_closes_at: at(2 * D + 5 * H + 30 * 60000), starts_at: at(2 * D + 5 * H + 30 * 60000), ends_at: at(16 * D),
    state: "open", phase: "joining", close_reason: null, published_at: at(-H), reached_at: null, settle_due_at: null, closed_at: null, terms: TERMS,
    joined: false, can_join: true, can_leave: false,
    members: [{ name: "ميرا خوري", me: false }, { name: "رنا العلي", me: false }, { name: "سلمى", me: false }], total: 0, percent: 0, my: null, ...extra,
  };
}
const withMe = (members) => [...members.filter((m) => !m.me), { name: ME, me: true }];
const everyone = withMe(memberChallenge().members);

function createChallengesFixture() {
  const state = {
    role: "marketer", enabled: false, challenges: [], reads: 0, myTeam: "t1",
    joinMode: "ok", joinDelay: 0, joins: [], switches: 0, allBusy: false,
    // The supervisor's side.
    balance: 1200000, stock: { state: "ok", required: 50, free: 80, warehouses: 2 }, saveMode: "ok", saves: [], publishMode: "ok", publishes: [], holds: 0,
    joinBeforeCancel: false, cancels: [],
  };
  const find = (id) => state.challenges.find((c) => c.id === id);
  const page = () => (state.enabled ? {
    enabled: true, funding_enabled: true, now: new Date().toISOString(), role: state.role === "supervisor" ? "sponsor" : "member",
    switch_enabled: true, my_team_id: state.role === "supervisor" ? null : state.myTeam,
    teams: state.role === "supervisor" ? [{ id: "empty", name: "فريق جديد", marketers: 0 }, { id: "t1", name: "فريق الياسمين", marketers: 6 }] : [],
    policies: { ...TERMS, max_days: 31, max_prize: null }, challenges: state.challenges,
  } : { enabled: false });
  const eligibility = () => state.allBusy
    ? { eligible:0, blocked:["ميرا خوري","رنا العلي","سلمى","ليلى حسن","هبة عادل","لمى علي"] }
    : { eligible:4, blocked:["هبة عادل","لمى علي"] };
  const blockers = (c) => [
    ...(state.allBusy ? [{ code:"all_busy", message:"كل المسوّقات مشاركات حالياً" }] : []),
    ...(c.product && state.stock.state === "short" ? [{ code: "stock_short", message: STOCK_SHORT }] : []),
    ...(state.balance < c.prize ? [{ code: "balance", message: BALANCE_SHORT }] : []),
  ];
  state.route = (r, u, j) => {
    const name = u.pathname.split("/").pop();
    const body = () => JSON.parse(r.request().postData() || "{}");
    if (name === "staff_my_profile" && state.role === "supervisor") {
      j({ name: "هدى الأحمد", role: "supervisor", team: "فريق الياسمين", membership: "approved", province: "دمشق", must_change_password: false });
      return true;
    }
    if (name === "personal_order_context" || name === "personal_order_access") { j({ enabled: false, held: 0 }); return true; }
    if (name === "team_challenges") { state.reads++; j(page()); return true; }
    // «أهدافي» is its own switch for a leader (NC355-113): the administration opened it for this supervisor too, so her
    // home has the challenge, her goals and her shop. No goal yet: the goals tab shows its empty state.
    if (name === "goals_home" && state.role === "supervisor") {
      j({ enabled: true, challenges_enabled: true, role: "supervisor", today: new Date().toISOString().slice(0, 10), goals: [], limit: 5,
        balance: { yours: 0, customer: 0, delivery: 0, stock: 0, admin: 0 }, actions: [],
        baseline: { days: 30, orders: 0, profit: 0, mean_profit: 0, previous: { orders: 0, profit: 0 } },
        profile: { path: null, rhythm: [] }, plans: [], support: [], support_inbox_open: 0 });
      return true;
    }
    if (name === "team_challenge_eligibility") {
      j(body().p_team_id === "t1" ? eligibility() : { eligible:0, blocked:[] });
      return true;
    }
    if (name === "team_challenge_switch") {
      const previous = find(body().p_previous), next = find(body().p_next);
      assert.ok(previous.joined && previous.can_leave && !next.joined && next.phase === "joining");
      state.switches++;
      Object.assign(previous, {joined:false, can_join:false, can_leave:false, my:null, members:previous.members.filter(m => !m.me)});
      Object.assign(next, {joined:true, can_join:false, can_leave:true, members:withMe(next.members)});
      j({previous, next});
      return true;
    }
    if (name === "team_challenge_join") {
      const c = find(body().p_id);
      state.joins.push(state.joinMode);
      if (state.joinMode === "lost") { j({ message: "unavailable" }, 503); return true; }
      if (state.joinMode === "closed") {
        Object.assign(c, { phase: "running", can_join: false, total: 6, percent: 15 });
        j(refusal(JOIN_CLOSED), 400);
        return true;
      }
      // Joining twice is one membership.
      Object.assign(c, { joined: true, can_join: false, can_leave: true, members: withMe(c.members), my: { contribution: 0, estimated_share: 0, share: null, share_state: null } });
      if (state.joinDelay) setTimeout(() => void j(c).catch(() => {}), state.joinDelay);
      else j(c);
      return true;
    }
    if (name === "team_challenge_leave") {
      const c = find(body().p_id);
      Object.assign(c, { joined: false, can_join: true, can_leave: false, members: c.members.filter((m) => !m.me), my: null });
      j(c);
      return true;
    }
    if (name === "team_challenge_save") {
      const { p_id, p_data } = body();
      state.saves.push(p_id);
      if (state.saveMode === "lost") { j({ message: "unavailable" }, 503); return true; }
      const product = p_data.product_id ? { id: p_data.product_id, name: "سيروم فيتامين سي" } : null;
      const draft = { id: p_id, title: p_data.title, team: "فريق الياسمين", team_id: "t1", sponsor: "هدى الأحمد", mine: true, metric: p_data.metric, target: p_data.target,
        min_qty: p_data.min_qty, product, prize: p_data.prize, join_closes_at: p_data.join_closes_at, starts_at: p_data.starts_at, ends_at: p_data.ends_at,
        state: "draft", phase: "draft", close_reason: null, published_at: null, reached_at: null, settle_due_at: null, closed_at: null, terms: {},
        joined: false, can_join: false, can_leave: false, members: [] };
      state.challenges = [draft, ...state.challenges.filter((c) => c.id !== p_id)];
      j(draft);
      return true;
    }
    if (name === "team_challenge_check") {
      const c = find(body().p_id), stops = blockers(c);
      j({ challenge: c, eligibility: eligibility(), revision: "opaque-draft-v1", balance: { available: state.balance, prize: c.prize, after: state.balance - c.prize, enough: state.balance >= c.prize },
        stock: c.product ? state.stock : { state: "not_needed" }, sharing: { marketers: 4, rule: "by_contribution", if_equal: c.prize / 4, if_one: c.prize },
        blockers: stops, can_publish: stops.length === 0, terms: c.state === "draft" ? TERMS : c.terms, rules: RULES });
      return true;
    }
    if (name === "team_challenge_publish_reviewed") {
      assert.equal(body().p_revision, "opaque-draft-v1", "announce the version she reviewed");
      const c = find(body().p_id);
      state.publishes.push(state.publishMode);
      if (state.publishMode === "lost") { j({ message: "unavailable" }, 503); return true; }
      if (c.state === "draft") {
        // Announcing and holding the prize are one step; announcing again changes nothing.
        state.holds++;
        state.balance -= c.prize;
        Object.assign(c, { state: "open", phase: "joining", published_at: new Date().toISOString(), terms: TERMS, total: 0, percent: 0, my: null,
          stock: state.stock, hold: { held: c.prize, released: 0, paid: 0 }, rows: [] });
      }
      j(c);
      return true;
    }
    if (name === "team_challenge_cancel") {
      const c = find(body().p_id);
      state.cancels.push(c.state);
      if (c.state === "open" && state.joinBeforeCancel) {
        // A marketer joined while the supervisor was reading the confirmation.
        Object.assign(c, { members: [{ name: "ميرا خوري", me: false }], rows: [{ member_id: "m1", name: "ميرا خوري", contribution: 0, estimated_share: 0, share: null, share_state: null }] });
      }
      if (c.state === "open" && c.members.length) { j(refusal(CANCEL_REFUSED), 400); return true; }
      Object.assign(c, { state: "cancelled", phase: "done", close_reason: c.state === "draft" ? "draft_discarded" : "sponsor_before_join", closed_at: new Date().toISOString() });
      j(c);
      return true;
    }
    return false;
  };
  return state;
}

async function runChallengesReview({ page, shot, fixture }) {
  const w = page.viewportSize().width, h = page.viewportSize().height;
  const reduced = process.env.REDUCED_MOTION === "1";
  const tag = [w, process.env.DESIGN_THEME === "night" ? "night" : "", process.env.DESIGN_TEXT_SIZE === "larger" ? "large" : "", reduced ? "reduced" : ""].filter(Boolean).join("-");
  const snap = (n) => shot(`challenges-${tag}-${n}`);
  const button = (name) => page.getByRole("button", { name, exact: true });
  const heading = (name) => page.getByRole("heading", { name, exact: true });
  const tab = (name) => page.getByRole("tab", { name, exact: true });
  const text = (value) => page.getByText(value, { exact: true }).filter({ visible: true });
  const has = (value) => page.getByText(value, { exact: false }).filter({ visible: true });
  const label = (id) => page.getByTestId(id).first().getAttribute("aria-label");
  const noHorizontalOverflow = async (where) => {
    const offenders = await page.evaluate(() => {
      const width = document.documentElement.clientWidth;
      const clipped = (e) => { for (let p = e.parentElement; p; p = p.parentElement) { const o = getComputedStyle(p).overflowX; if (o !== "visible") return true; } return false; };
      return [...document.querySelectorAll("div,span")].filter((e) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0 && (b.right > width + 1 || b.left < -1); })
        .filter((e) => !clipped(e)).map((e) => (e.getAttribute("aria-label") || e.textContent || "").slice(0, 40));
    });
    assert.deepEqual(offenders, [], `${where}: nothing runs past the ${w}px screen edge`);
  };
  const login = async () => {
    await page.getByRole("textbox", { name: "رقم الموبايل", exact: true }).fill("0912345678");
    await page.getByRole("textbox", { name: "كلمة المرور", exact: true }).fill("good");
    await button("تسجيل الدخول").click();
  };
  const arrive = async (where) => {
    const phone = page.getByRole("textbox", { name: "رقم الموبايل", exact: true });
    await Promise.race([phone.waitFor({ timeout: 20000 }), where.waitFor({ timeout: 20000 })]);
    if (await phone.isVisible().catch(() => false)) await login();
    await where.waitFor({ timeout: 20000 });
  };
  const openGoals = async () => {
    await tab("حسابي").click();
    // On a fresh sign-in the wallet finishes loading after the account tab mounts.
    // Its held-balance row changes the position of Plus. Tap only once the account has settled.
    await button("الرصيد وكشف الحركات").filter({ hasText: "محجوز" }).waitFor();
    await button("NatureCare Plus").click();
    await page.getByTestId("plus-mark").waitFor();
    // Plus remembers «أهدافي» for this account, so a scene may already be on screen when it opens there.
    if ((await tab("الأهداف").getAttribute("aria-selected")) !== "true") await tab("الأهداف").click();
    if ((await tab("أهداف الفريق التعاونية").getAttribute("aria-selected")) !== "true") await tab("أهداف الفريق التعاونية").click();
    await page.getByTestId("plus-tab-goals").waitFor();
  };
  const back = async () => {
    await button("رجوع").click();
    await page.getByTestId("plus-mark").waitFor({ state: "detached" });
  };
  /** Leaves Plus and opens «أهدافي» again: the section reads the server afresh. */
  const reopen = async () => { await back(); await openGoals(); };
  const closeSheet = async (title) => {
    await button("إغلاق").click();
    await heading(title).waitFor({ state: "hidden" });
  };
  const section = page.getByTestId("team-goals-gallery");
  const card = (id) => page.getByTestId(id === "c-live" ? "team-goals-gallery-card" : `challenge-${id}`);

  await login();
  await heading("أهلاً ليلى").waitFor();
  if (process.env.DESIGN_THEME === "night" || process.env.DESIGN_TEXT_SIZE === "larger") {
    await tab("حسابي").click();
    await button("مظهر التطبيق").click();
    if (process.env.DESIGN_THEME === "night") await page.getByRole("radio", { name: "ليلي", exact: true }).click();
    if (process.env.DESIGN_TEXT_SIZE === "larger") await page.getByRole("radio", { name: "أكبر", exact: true }).click();
    await button("مراجعة التغييرات").click();
    await button("اعتماد المظهر").click();
    await heading("مظهر التطبيق").waitFor({ state: "hidden" });
    await page.getByText("اعتُمدت التغييرات", { exact: true }).waitFor({ state: "hidden", timeout: 10000 }).catch(() => {});
  }

  // ───────────── the marketer ─────────────
  // 1. The section is switched off on the server: «أهدافي» shows nothing of it, not even its title.
  await openGoals();
  await page.waitForTimeout(1200);
  assert.ok(fixture.reads >= 1, "the section asked the server");
  assert.equal(await section.count(), 0, "switched off: no «تحديات فريقي»");
  assert.equal(await page.locator('[data-testid^="challenge-"]').count(), 0, "switched off: no challenge card");
  await snap("01-off");

  // 2. The invitation: who pays, what is asked, the prize and that it is held, who joined, and one coarse clock.
  fixture.enabled = true;
  fixture.challenges = [memberChallenge()];
  await reopen();
  await section.waitFor();
  assert.match(await card("c-live").getAttribute("aria-label"), /أربعون طلباً في أسبوعين.*40 طلباً.*500,000 ل\.س/);
  await text("برعاية مشرفتكِ هدى").waitFor();
  assert.equal(await label("challenge-members"), "3 مسوّقات انضممن: ميرا خوري، رنا العلي، سلمى");
  assert.match(await card("c-live").getAttribute("aria-label"), /يُغلق الانضمام خلال يومين و5 ساعات.*بتوقيت دمشق/);
  assert.equal(await page.getByTestId("people-me").count(), 0, "her chip is not in the row before she joins");
  await noHorizontalOverflow("invitation");
  await card("c-live").scrollIntoViewIfNeeded();
  await snap("02-invitation");

  // 3. Joining closed between the page and her tap: the server's sentence as it is, and the card of a challenge that
  //    closed without her.
  await button("أنا مع الفريق").click();
  await heading("انضمامكِ إلى التحدّي").waitFor();
  assert.equal(await page.getByTestId("challenge-moments").getAttribute("aria-label"), "مواعيد التحدّي");
  await text("ثلاثة مواعيد").waitFor();
  await text("يُغلق الانضمام").waitFor();
  await text("بداية الاحتساب").waitFor();
  await text("نهاية التحدّي").waitFor();
  await text("تُصرف الحصص").waitFor();
  await has("تُحتسب طلباتكِ الجديدة من").waitFor();
  await has("أو من لحظة انضمامكِ إن انضممتِ بعدها.").waitFor();
  await text("الانضمام اختياري ومجاني بلا أي اقتطاع من رصيدكِ، ويُغلق في الموعد المحدّد أعلاه أو عند بلوغ الهدف، أيهما أسبق.").waitFor();
  await text("المرتجع بعد صرف الحصص لا يُسترد من حصتكِ في الجائزة، ويُعكس ربحكِ من القطع المرتجعة كأي مرتجع.").waitFor();
  await snap("03-join-sheet");
  fixture.joinMode = "closed";
  await button("تأكيد الانضمام").click();
  await text(JOIN_CLOSED).waitFor();
  assert.equal(await button("تأكيد الانضمام").count(), 0, "a refusal is not offered again");
  await snap("04-join-refused");
  await button("حسناً").click();
  await heading("انضمامكِ إلى التحدّي").waitFor({ state: "hidden" });
  await text("أُغلق الانضمام لهذا التحدّي").waitFor();
  assert.equal(await button("أنا مع الفريق").count(), 0, "no invitation once joining closed");
  assert.equal(await page.getByTestId("people-me").count(), 0);
  await card("c-live").scrollIntoViewIfNeeded();
  await snap("05-closed-without-her");

  // 4. The reply to her join is lost: the sheet stays, says nothing was recorded, and asking again joins once. The chip
  //    and «صار إلكِ مكان معنا» come only after the server answered.
  fixture.challenges = [memberChallenge()];
  fixture.joinMode = "lost";
  await reopen();
  await button("أنا مع الفريق").click();
  await heading("انضمامكِ إلى التحدّي").waitFor();
  await button("تأكيد الانضمام").click();
  await has("لم يصل تأكيد انضمامكِ بعد، وإعادة المحاولة لا تسجّلكِ مرتين.").waitFor();
  assert.equal(await page.getByTestId("people-me").count(), 0, "no chip from a lost reply");
  await snap("06-join-lost");
  fixture.joinMode = "ok";
  fixture.joinDelay = 1500;
  await button("إعادة محاولة الانضمام").click();
  await page.waitForTimeout(600);
  assert.equal(await text("صار إلكِ مكان معنا").count(), 0, "nothing is confirmed before the server answers");
  assert.equal(await page.getByTestId("people-me").count(), 0, "no chip before the server answers");
  await heading("انضمامكِ إلى التحدّي").waitFor({ state: "hidden" });
  await page.getByTestId("people-me").waitFor();
  await text("صار إلكِ مكان معنا").waitFor();
  fixture.joinDelay = 0;
  assert.equal(await button("أنا مع الفريق").count(), 0, "she cannot join a second time");
  assert.equal(await label("challenge-members"), "4 مسوّقات انضممن: ميرا خوري، رنا العلي، سلمى، أنتِ");
  await card("c-live").scrollIntoViewIfNeeded();
  await snap("07-joined");
  await reopen();
  await page.getByTestId("people-me").waitFor();
  assert.equal(fixture.challenges[0].members.filter((m) => m.me).length, 1, "one membership on the server after the retry and a refresh");
  assert.equal(await page.getByTestId("people-me").count(), 1, "one chip of hers after a refresh");
  // The quiet way out while joining is open.
  await page.getByTestId("team-goals-gallery-details-cue").click();
  await heading("تفاصيل التحدّي").waitFor();
  await button("الانسحاب").waitFor();
  await text("تظهر الأسماء فقط. مساهمة كل مسوّقة يراها صاحبتها والمشرفة.").waitFor();
  await snap("08-details-leave");
  await button("الانسحاب").click();
  await button("تأكيد الانسحاب").waitFor();
  await button("البقاء مع الفريق").click();
  await closeSheet("تفاصيل التحدّي");

  // 5. Running: the shared track, and her part as an estimate that says so.
  fixture.challenges = [memberChallenge({ phase: "running", joined: true, can_join: false, can_leave: false, members: everyone, join_closes_at: at(-2 * D), starts_at: at(-2 * D),
    ends_at: at(11 * D + 3 * H + 30 * 60000), total: 27, percent: 67, my: { contribution: 12, estimated_share: 222222, share: null, share_state: null } })];
  await reopen();
  await page.getByRole("progressbar", { name: "مسار الفريق: 27 من 40 طلباً — بقي 13 طلباً", exact: true }).waitFor();
  await page.getByTestId("team-goals-gallery-details-cue").click();
  const part = page.getByTestId("challenge-my-part");
  await part.getByText("12 طلباً", { exact: true }).waitFor();
  await part.getByText("44% من مساهمات الفريق", { exact: true }).waitFor();
  await part.getByText("نحو 222,222 ل.س", { exact: true }).waitFor();
  await part.getByText("نصيب تقديري وفق المساهمات الحالية، مشروط بتحقيق الهدف واعتماد النتائج.", { exact: true }).waitFor();
  assert.equal(await has("أُضيفت إلى رصيدكِ").count(), 0, "an estimate is never written as paid");
  assert.match(await label("challenge-clock"), /^ينتهي التحدّي خلال 11 يوماً، /);

  await noHorizontalOverflow("running");
  await part.scrollIntoViewIfNeeded();
  await snap("09-running");
  await closeSheet("تفاصيل التحدّي");

  // 5b. The second terms: joining stays open while the challenge already counts, and her orders count from her joining.
  fixture.challenges = [memberChallenge({ starts_at: at(-2 * D), join_closes_at: at(3 * D), ends_at: at(12 * D), total: 9, percent: 22 })];
  await reopen();
  assert.match(await card("c-live").getAttribute("aria-label"), /جارٍ والانضمام مفتوح/);
  await button("أنا مع الفريق").click();
  await heading("انضمامكِ إلى التحدّي").waitFor();
  await has("التحدّي جارٍ منذ").waitFor();
  await has("وتُحتسب طلباتكِ الجديدة من لحظة انضمامكِ.").waitFor();
  await snap("09b-join-while-running");
  await button("ليس الآن").click();
  await heading("انضمامكِ إلى التحدّي").waitFor({ state: "hidden" });

  // 5c. A transfer: she is in the challenge of the team she left, under its terms until it closes; the new team's
  //     challenge says why she cannot join it yet (one live challenge at a time).
  fixture.myTeam = "t2";
  fixture.challenges = [
    memberChallenge({ phase: "running", joined: true, can_join: false, members: everyone, join_closes_at: at(-2 * D), starts_at: at(-2 * D), ends_at: at(6 * D), total: 18, percent: 45,
      my: { contribution: 7, estimated_share: 194444, share: null, share_state: null } }),
    memberChallenge({ id: "c-new", title: "أربعون طلباً للفريق الجديد", team: "فريق النرجس", team_id: "t2", sponsor: "سعاد", can_join: false, members: [] }),
  ];
  await reopen();
  await page.getByTestId("team-goals-gallery-details-cue").click();
  await heading("تفاصيل التحدّي").waitFor();
  await text("برعاية مشرفة فريقكِ السابق هدى").waitFor();
  await text("نُقلتِ إلى فريق آخر. تبقى مشاركتكِ في هذا التحدّي بشروطها بعد النقل.").waitFor();
  await snap("09c-moved-stays");
  await closeSheet("تفاصيل التحدّي");
  await page.getByTestId("team-goals-gallery-next").click();
  await page.getByTestId("team-goals-gallery-card").filter({ hasText: "أربعون طلباً للفريق الجديد" }).waitFor();
  assert.match(await card("c-live").getAttribute("aria-label"), /أنتِ مشاركة في تحدٍّ آخر قائم\. بعد إغلاقه يمكنكِ الانضمام إذا بقي التسجيل مفتوحاً\./);
  assert.equal(await button("أنا مع الفريق").count(), 0, "one live challenge at a time");
  assert.equal(await page.getByTestId("team-goal-switch").count(),0, "no withdrawal prompt when the previous window is closed");
  await snap("09d-one-at-a-time");
  fixture.myTeam = "t1";
  // A second challenge in the same team, with both windows open. Nothing changes until confirmed.
  fixture.challenges = [
    memberChallenge({joined:true, can_join:false, can_leave:true, members:everyone}),
    memberChallenge({id:"c-new", title:"عشرون طلباً في أسبوع", target:20, can_join:false, members:[], prize:250000}),
  ];
  await reopen();
  if (!await page.getByTestId("team-goal-switch").isVisible()) await page.getByTestId("team-goals-gallery-next").click();
  const change = page.getByTestId("team-goal-switch");
  await change.waitFor();
  await change.scrollIntoViewIfNeeded();
  await snap("09e-can-switch");
  await change.click();
  await page.getByTestId("team-switch-terms").waitFor();
  await snap("09f-confirm-switch");
  await page.getByTestId("team-switch-cancel").click();
  await page.getByTestId("team-switch-terms").waitFor({state:"hidden"});
  assert.equal(fixture.switches,0);
  await change.click();
  await page.getByTestId("team-switch-confirm").click();
  await page.getByTestId("team-switch-terms").waitFor({state:"hidden"});
  await has("صار إلكِ مكان معنا").waitFor();
  assert.equal(fixture.switches,1);
  assert.deepEqual(fixture.challenges.map(c=>c.joined),[false,true]);
  // The switch button no longer exists. Keyboard navigation must resume at the new challenge.
  await page.locator('[data-testid="team-goals-gallery-card"]:focus').filter({ hasText: "عشرون طلباً في أسبوع" }).waitFor({ timeout: 5000 });

  // 6. The target is reached: the orders are checked again and the shares paid at the next run, with no waiting time;
  //    nothing is paid yet.
  fixture.challenges = [memberChallenge({ state: "reached", phase: "settling", joined: true, can_join: false, members: everyone, join_closes_at: at(-9 * D), starts_at: at(-9 * D), ends_at: at(4 * D),
    reached_at: at(-4 * H), settle_due_at: at(-4 * H), total: 40, percent: 100, my: { contribution: 16, estimated_share: 200000, share: null, share_state: null } })];
  await reopen();
  await page.getByTestId("team-goals-gallery-details-cue").click();
  await has("بلغ الفريق الهدف — تُصرف الحصص في دورة المعالجة التالية").first().waitFor();
  const stages = page.getByTestId("challenge-stages");
  for (const stage of ["بلوغ الهدف", "إعادة التحقق من الطلبات", "صرف الحصص"]) await stages.getByText(stage, { exact: true }).waitFor();
  await stages.getByText("في الدورة نفسها، دون مهلة تثبيت", { exact: true }).waitFor();
  assert.equal(await has("أُضيفت إلى رصيدكِ").count(), 0, "reached is not paid");
  assert.equal(await page.getByTestId("challenge-payout").count(), 0, "no scene before the results are confirmed");
  await stages.scrollIntoViewIfNeeded();
  await snap("10-reached");
  await closeSheet("تفاصيل التحدّي");

  // 7. Settled: 500,000 shared by contribution over 40 orders (16, 12, 8, 4 → 200,000, 150,000, 100,000, 50,000). Her
  //    line is 16 → 200,000, paid: the scene plays once, and the receipt stays.
  const shares = [16, 12, 8, 4].map((n) => (500000 * n) / 40);
  assert.deepEqual(shares, [200000, 150000, 100000, 50000]);
  const settled = (extra) => memberChallenge({ state: "settled", phase: "done", joined: true, can_join: false, members: everyone, join_closes_at: at(-12 * D), starts_at: at(-12 * D),
    ends_at: at(-D), reached_at: at(-2 * D), closed_at: at(-3 * H), total: 40, percent: 100, ...extra });
  fixture.challenges = [settled({ id: "c-paid", my: { contribution: 16, estimated_share: null, share: shares[0], share_state: "paid" } })];
  await reopen();
  const scene = page.getByTestId("challenge-payout");
  await scene.waitFor({ timeout: 15000 });
  await scene.getByRole("heading", { name: "وصلت حصتكِ من الجائزة", exact: true }).waitFor();
  await scene.getByText("200,000 ل.س أُضيفت إلى رصيدكِ من «أربعون طلباً في أسبوعين».", { exact: true }).waitFor();
  await snap("11-payout");
  await scene.getByRole("button", { name: "تمام", exact: true }).click();
  await scene.waitFor({ state: "detached", timeout: 5000 });
  const receipt = page.getByTestId("challenge-receipt");
  for (const line of ["16 طلباً", "40 طلباً", "40% من مساهمات الفريق", "200,000 ل.س", "أُضيفت إلى رصيدكِ"]) await receipt.getByText(line, { exact: true }).waitFor();
  await noHorizontalOverflow("receipt");
  await card("c-paid").scrollIntoViewIfNeeded();
  await snap("12-receipt");
  await reopen();
  await page.getByTestId("challenge-receipt").waitFor();
  await page.waitForTimeout(2500);
  assert.equal(await scene.count(), 0, "the payout scene does not replay on a refresh");
  await page.reload();
  await arrive(heading("أهلاً ليلى"));
  await openGoals();
  await page.getByTestId("challenge-receipt").waitFor();
  await page.waitForTimeout(2500);
  assert.equal(await scene.count(), 0, "the payout scene does not replay after the app starts again on this phone");

  // 8. A share the administration holds is never written as paid, and has no scene.
  fixture.challenges = [settled({ id: "c-held", title: "خمسون طلباً في أسبوع", my: { contribution: 8, estimated_share: null, share: shares[2], share_state: "held" } })];
  await reopen();
  const held = page.getByTestId("challenge-receipt");
  await held.getByText("حصتكِ المحفوظة", { exact: true }).waitFor();
  await held.getByText("100,000 ل.س", { exact: true }).waitFor();
  await held.getByText("حصتكِ محفوظة لدى الإدارة حتى يُفعَّل حسابكِ، ولا توزَّع على غيركِ", { exact: true }).waitFor();
  assert.equal(await has("أُضيفت إلى رصيدكِ").count(), 0, "a held share is not «أُضيفت إلى رصيدكِ»");
  await page.waitForTimeout(1500);
  assert.equal(await scene.count(), 0, "a held share has no scene");
  await card("c-held").scrollIntoViewIfNeeded();
  await snap("13-held-share");

  // 9. The target was not reached: one calm card, no prize and no scene; older challenges fold away under it.
  fixture.challenges = [
    memberChallenge({ id: "c-failed", title: "ستون طلباً في عشرة أيام", target: 60, state: "failed", phase: "done", close_reason: "target_not_reached", joined: true, can_join: false,
      members: everyone, join_closes_at: at(-12 * D), starts_at: at(-12 * D), ends_at: at(-2 * H), closed_at: at(-2 * H), total: 45, percent: 75,
      my: { contribution: 14, estimated_share: null, share: null, share_state: null } }),
    settled({ id: "c-paid", closed_at: at(-20 * D), my: { contribution: 16, estimated_share: null, share: shares[0], share_state: "paid" } }),
    settled({ id: "c-held", title: "خمسون طلباً في أسبوع", closed_at: at(-30 * D), my: { contribution: 8, estimated_share: null, share: shares[2], share_state: "held" } }),
  ];
  await reopen();
  await text("انتهت المدة قبل بلوغ الهدف. لا جائزة تُصرف، وطلباتكِ وأرباحكِ كما هي.").waitFor();
  await page.waitForTimeout(1500);
  assert.equal(await scene.count(), 0, "a challenge that did not reach its target has no scene");
  assert.equal(await page.getByTestId("challenge-receipt").count(), 0, "and no receipt");
  const past = button("تحديات سابقة، 2");
  assert.equal(await past.getAttribute("aria-expanded"), "false", "older challenges start folded");
  await card("c-failed").scrollIntoViewIfNeeded();
  await snap("14-failed");
  await past.click();
  assert.equal(await past.getAttribute("aria-expanded"), "true");
  await text("خمسون طلباً في أسبوع").waitFor();
  await past.scrollIntoViewIfNeeded();
  await noHorizontalOverflow("past challenges");
  await snap("15-past");

  // ───────────── the supervisor ─────────────
  // 10. The same phone, a supervisor's account for whom the administration opened team challenges: a home with three
  //     destinations; «مشترياتي» is what she saw before.
  fixture.role = "supervisor";
  fixture.challenges = [];
  await page.reload();
  const tabs = page.getByRole("tablist", { name: "أقسام حسابكِ", exact: true });
  await arrive(tabs);
  assert.deepEqual(await tabs.getByRole("tab").evaluateAll((nodes) => nodes.map((n) => n.getAttribute("aria-label"))), ["تحدّي الفريق", "أهدافي", "مشترياتي"]);
  assert.equal(await tab("تحدّي الفريق").getAttribute("aria-selected"), "true");
  await page.getByTestId("challenge-empty").waitFor();
  await heading("لا تحدٍّ لفريقكِ بعد").waitFor();
  await noHorizontalOverflow("empty studio");
  await snap("20-studio-empty");
  await tab("مشترياتي").click();
  // Closed is a designed state now (the kit's panel): what is closed, who opens it, and a quiet «تحديث», not a bare line.
  const closedShop = page.getByTestId("leader-shop-closed");
  await closedShop.waitFor();
  await closedShop.getByRole("heading", { name: "الشراء من الرصيد مغلق الآن", exact: true }).waitFor();
  await closedShop.getByText("بتفتحه إدارة NatureCare لفريقكِ", { exact: false }).waitFor();
  await closedShop.getByRole("button", { name: "تحديث", exact: true }).waitFor();
  await snap("21-shop-as-before");
  await tab("أهدافي").click();
  await page.waitForTimeout(400);
  await snap("22-goals-destination");
  await tab("تحدّي الفريق").click();
  await page.getByTestId("challenge-empty").waitFor();

  // 11. A draft: validation in her words, a product challenge needs its product, a lost save is asked again as the same
  //     draft, and nothing is held.
  await button("تحدٍّ جديد").click();
  await heading("تحدٍّ جديد لفريقكِ").waitFor();
  const names = page.getByTestId("challenge-blocked-list");
  await page.getByTestId("challenge-blocked-toggle").click();
  await names.getByText("هبة عادل",{exact:true}).waitFor();
  await names.getByText("لمى علي",{exact:true}).waitFor();
  await page.getByTestId("challenge-eligibility").evaluate(e => e.scrollIntoView({block:"start"}));
  await snap("22b-eligibility");
  await page.getByTestId("challenge-blocked-toggle").click();
  await button("حفظ المسودة").click();
  await text("اكتبي اسماً قصيراً للتحدّي").first().waitFor();
  // The problem is written under its field and above the button.
  await text("اكتبي اسماً قصيراً للتحدّي").nth(1).waitFor();
  assert.equal(await page.getByRole("alert").filter({ hasText: "اكتبي اسماً قصيراً للتحدّي" }).count(), 1, "the field itself carries the problem");
  assert.equal(fixture.saves.length, 0, "an invalid draft is not sent");
  await snap("23-editor-validation");
  await page.getByRole("textbox", { name: "اسم التحدّي", exact: true }).fill("خمسون طلب سيروم");
  await page.getByRole("radio", { name: /^طلبات منتج/ }).click();
  await page.getByRole("textbox", { name: "هدف الفريق بعدد الطلبات", exact: true }).fill("50");
  await page.getByRole("textbox", { name: "الجائزة بالليرة السورية", exact: true }).fill("500000");
  assert.equal(await page.getByRole("textbox", { name: "الجائزة بالليرة السورية", exact: true }).inputValue(), "500,000", "the prize is grouped as she types");
  await text("اختاري منتج التحدّي").first().waitFor();
  await button("منتج التحدّي").click();
  await heading("منتج التحدّي").waitFor();
  await page.getByRole("textbox", { name: "ابحثي باسم المنتج", exact: true }).fill("سيروم");
  const serum = page.getByRole("radio", { name: /^سيروم فيتامين سي/ });
  await serum.waitFor();
  assert.equal(await page.getByRole("radio", { name: /^كريم مرطّب/ }).count(), 0, "the search narrows the list");
  await snap("24-product-picker");
  await serum.click();
  await heading("منتج التحدّي").waitFor({ state: "hidden" });
  await text("الهدف كما ستقرؤه المسوّقات: 50 طلباً فيها «سيروم فيتامين سي»").waitFor();
  assert.equal(await text("اختاري منتج التحدّي").count(), 0, "the problem leaves once the product is chosen");
  await noHorizontalOverflow("editor");
  await snap("25-editor-filled");
  // The hour labels are local to Damascus. Midnight and noon are not interchangeable. The end may be on
  // the same date, but never at or before the start. Shortening the run also pulls joining back to halfway.
  const schedule = page.getByTestId("challenge-schedule");
  const radio = (name) => page.getByRole("radio", { name, exact: true });
  const team = page.getByTestId("challenge-team-t1");
  assert.equal(await team.getAttribute("aria-checked"), "true", "start with a team that has eligible marketers");
  await page.getByTestId("challenge-team-empty").click();
  await has("لا مسوّقات معتمدات في هذا الفريق بعد.").waitFor();
  await team.click();
  await has("لا مسوّقات معتمدات في هذا الفريق بعد.").waitFor({ state: "hidden" });
  await schedule.scrollIntoViewIfNeeded();
  await snap("25a-schedule");
  await button("ساعة بداية الاحتساب").click();
  await heading("ساعة بداية الاحتساب").waitFor();
  await radio("صباحاً").click();
  await radio("الساعة 12:00 منتصف الليل").click();
  await has("بداية الاحتساب ·").filter({ hasText: "منتصف الليل" }).waitFor();
  await radio("ليلاً").click();
  await radio("الساعة 12:00 ظهراً").click();
  await noHorizontalOverflow("hour picker");
  await snap("25b-clock");
  await button("تثبيت الموعد").click();
  await heading("ساعة بداية الاحتساب").waitFor({ state: "hidden" });
  await button("ساعة بداية الاحتساب").getByText("12:00 ظهراً", { exact: true }).waitFor();
  await button("يوم نهاية التحدّي").click();
  await heading("يوم نهاية التحدّي").waitFor();
  if (await button("الشهر السابق").isEnabled()) await button("الشهر السابق").click();
  const endDays = page.getByRole("radiogroup", { name: "يوم نهاية التحدّي", exact: true });
  await snap("25c-day");
  await endDays.getByRole("radio", { disabled: false }).first().click();
  await heading("ساعة نهاية التحدّي").waitFor();
  assert.ok(await radio("صباحاً").isDisabled(), "the whole morning before the start is unavailable");
  assert.ok(await radio("الساعة 12:00 ظهراً").isDisabled(), "an end equal to the start is unavailable");
  await radio("الساعة 2:00 بعد الظهر").click();
  await button("تثبيت الموعد").click();
  await heading("ساعة نهاية التحدّي").waitFor({ state: "hidden" });
  await button("ساعة إغلاق الانضمام").getByText("1:00 بعد الظهر", { exact: true }).waitFor();
  await button("ساعة إغلاق الانضمام").click();
  await heading("ساعة إغلاق الانضمام").waitFor();
  assert.ok(await radio("الساعة 2:00 بعد الظهر").isDisabled(), "later than halfway cannot be selected");
  await button("تثبيت الموعد").click();
  await heading("ساعة إغلاق الانضمام").waitFor({ state: "hidden" });
  await noHorizontalOverflow("updated schedule");
  await snap("25d-boundaries");
  fixture.saveMode = "lost";
  await button("حفظ المسودة").click();
  await has("بياناتكِ محفوظة هنا، وإعادة الحفظ لا تنشئ مسودة ثانية.").waitFor();
  assert.equal(await page.getByRole("textbox", { name: "اسم التحدّي", exact: true }).inputValue(), "خمسون طلب سيروم", "a failed save keeps what she wrote");
  fixture.saveMode = "ok";
  await button("إعادة حفظ المسودة").click();
  await heading("تحدٍّ جديد لفريقكِ").waitFor({ state: "hidden" });
  assert.equal(fixture.saves.length, 2);
  assert.equal(fixture.saves[0], fixture.saves[1], "the retry carried the same draft id");
  assert.equal(fixture.challenges.length, 1, "one draft on the server");
  assert.deepEqual([fixture.holds, fixture.balance], [0, 1200000], "saving a draft holds nothing");
  const draftId = fixture.challenges[0].id;
  const saved = fixture.challenges[0];
  assert.equal(new Date(saved.starts_at).getUTCHours(), 9, "noon in Damascus is 09:00 UTC");
  assert.equal(Date.parse(saved.ends_at) - Date.parse(saved.starts_at), 2 * H);
  assert.equal(Date.parse(saved.join_closes_at) - Date.parse(saved.starts_at), H);
  await card(draftId).getByText("الجائزة 500,000 ل.س — لم يُحجز شيء بعد", { exact: true }).waitFor();
  await page.getByText("حُفظت المسودة", { exact: true }).waitFor({ state: "hidden", timeout: 10000 }).catch(() => {});
  await snap("26-draft-saved");

  // 12. The check before announcing: a stock shortage, then an insufficient balance, each in the server's words and
  //     with no way to announce; then 1,200,000 → 700,000 for a 500,000 prize.
  fixture.allBusy = true;
  await button("مراجعة قبل الإعلان").click();
  await has("كل المسوّقات مشاركات حالياً").waitFor();
  assert.equal(await page.getByTestId("challenge-announce").count(), 0);
  assert.equal(fixture.holds, 0);
  await page.getByTestId("challenge-eligibility").scrollIntoViewIfNeeded();
  await snap("26b-all-busy");
  fixture.allBusy = false;
  fixture.stock = { state: "short", required: 50, free: 30, warehouses: 2 };
  await button("إعادة الفحص").click();
  await heading("مراجعة قبل الإعلان").waitFor();
  const blockers = page.getByTestId("challenge-blockers");
  await blockers.getByText(STOCK_SHORT, { exact: true }).waitFor();
  await has("المتاح الآن 30 قطعة والهدف يحتاج 50 قطعة على الأقل").waitFor();
  assert.equal(await page.getByTestId("challenge-announce").count(), 0, "a blocked challenge cannot be announced");
  await blockers.scrollIntoViewIfNeeded();
  await snap("27-check-stock-short");
  fixture.stock = { state: "ok", required: 50, free: 80, warehouses: 2 };
  fixture.balance = 300000;
  await button("إعادة الفحص").click();
  await blockers.getByText(BALANCE_SHORT, { exact: true }).waitFor();
  assert.equal(await blockers.getByText(STOCK_SHORT, { exact: true }).count(), 0);
  assert.equal(await page.getByTestId("challenge-announce").count(), 0);
  await blockers.scrollIntoViewIfNeeded();
  await snap("28-check-balance-short");
  fixture.balance = 1200000;
  await button("إعادة الفحص").click();
  const balance = page.getByTestId("challenge-balance");
  for (const figure of ["1,200,000 ل.س", "500,000 ل.س", "700,000 ل.س"]) await balance.getByText(figure, { exact: true }).waitFor();
  await balance.getByText("المتاح بعد الإعلان", { exact: true }).waitFor();
  assert.equal(await blockers.count(), 0, "nothing stops the announcement now");
  await has("لو تساوت المساهمات (4 مسوّقات): 125,000 ل.س لكل مسوّقة").waitFor();
  await text("الهدف والجائزة والمنتج والمواعيد تثبت عند الإعلان ولا تُعدَّل بعده.").waitFor();
  // Every rule in words before announcing, including what a return after the payout does and does not do.
  const rules = page.getByTestId("challenge-rules");
  for (const rule of RULES) await rules.getByText(rule.text, { exact: true }).waitFor();
  await page.getByTestId("challenge-moments").getByText("تُصرف الحصص", { exact: true }).waitFor();
  await rules.scrollIntoViewIfNeeded();
  await snap("29b-check-rules");
  const announce = page.getByRole("button", { name: "إعلان التحدّي وحجز الجائزة", exact: true });
  await announce.waitFor();
  await noHorizontalOverflow("check");
  await balance.scrollIntoViewIfNeeded();
  await snap("29-check-ready");

  // 13. Announcing is one deliberate slide. Its first reply is lost: the next step is to check, never to guess. The
  //     server says nothing was announced; the second slide announces and holds the prize once.
  const slide = async () => {
    const track = await page.getByTestId("challenge-announce").boundingBox();
    const knob = await page.getByTestId("challenge-announce-thumb").boundingBox();
    const x = knob.x + knob.width / 2, y = knob.y + knob.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x - (track.width - knob.width - 8), y, { steps: 12 });
    await page.waitForTimeout(150);
    await page.mouse.up();
  };
  fixture.publishMode = "lost";
  await slide();
  await button("التحقق من الإعلان").waitFor();
  assert.equal(await page.getByTestId("challenge-announce").count(), 0, "after a lost reply the slide gives way to the check");
  assert.equal(fixture.holds, 0);
  await snap("30-announce-unsure");
  fixture.publishMode = "ok";
  await button("التحقق من الإعلان").click();
  await text("لم يُعلن التحدّي بعد، ولم يُحجز أي مبلغ. يمكنكِ الإعلان الآن.").waitFor();
  await announce.waitFor();
  await slide();
  await page.getByTestId("challenge-announced").waitFor();
  await heading("الجائزة محجوزة من رصيدكِ").waitFor();
  assert.deepEqual([fixture.holds, fixture.balance], [1, 700000], "one hold of the whole prize");
  await snap("31-announced");
  await button("تمام").click();
  await heading("أُعلن التحدّي").waitFor({ state: "hidden" });
  await card(draftId).getByText("الجائزة محجوزة من رصيدكِ", { exact: true }).waitFor();
  await card(draftId).getByText("الانضمام مفتوح", { exact: true }).waitFor();
  assert.equal(await button("مراجعة قبل الإعلان").count(), 0, "it is no longer a draft");
  await card(draftId).scrollIntoViewIfNeeded();
  await snap("32-live-card");
  await button("تحدٍّ جديد").click();
  await heading("تحدٍّ جديد لفريقكِ").waitFor();
  await page.getByTestId("challenge-team-empty").waitFor();
  assert.equal(await page.getByTestId("challenge-team-t1").count(), 1, "the same team can have a second challenge");
  assert.equal(fixture.holds, 1, "opening a different draft cannot reserve money");
  await closeSheet("تحدٍّ جديد لفريقكِ");

  // 14. Taking it back is hers while nobody joined. A marketer joins while she reads the question: the server refuses,
  //     its sentence is shown with what she can do, and the card shows the member.
  await button("متابعة التحدّي").click();
  await heading("متابعة التحدّي").waitFor();
  await page.getByTestId("challenge-hold").waitFor();
  assert.match(await page.getByTestId("challenge-hold").getByRole("img").getAttribute("aria-label"), /^جائزة التحدّي 500,000 ل.س: محجوز الآن 500,000 ل.س/);
  await button("التراجع عن التحدّي").click();
  await button("تأكيد التراجع").waitFor();
  await snap("33-cancel-question");
  fixture.joinBeforeCancel = true;
  await button("تأكيد التراجع").click();
  await text(CANCEL_REFUSED).waitFor();
  await has("إن كان هناك سبب لإيقافه راسلي الإدارة").waitFor();
  assert.equal(await button("تأكيد التراجع").count(), 0, "a refused cancel is not offered again");
  assert.deepEqual([fixture.holds, fixture.balance], [1, 700000], "the hold is untouched by the refusal");
  await snap("34-cancel-refused");
  await button("حسناً").click();
  await heading("متابعة التحدّي").waitFor({ state: "hidden" });
  assert.equal(await label("challenge-members"), "مسوّقة واحدة انضمت: ميرا خوري");

  // 15. Following it once it runs: each member's contribution and estimated share, and where the prize is.
  Object.assign(fixture.challenges[0], { phase: "running", join_closes_at: at(-2 * D), starts_at: at(-2 * D), ends_at: at(5 * D + 3 * H + 30 * 60000), total: 27, percent: 54,
    members: [{ name: "ميرا خوري", me: false }, { name: "رنا العلي", me: false }, { name: "سلمى", me: false }, { name: ME, me: false }],
    rows: [
      { member_id: "m1", name: "ميرا خوري", contribution: 12, estimated_share: 222222, share: null, share_state: null },
      { member_id: "m2", name: "رنا العلي", contribution: 9, estimated_share: 166667, share: null, share_state: null },
      { member_id: "m3", name: "سلمى", contribution: 6, estimated_share: 111111, share: null, share_state: null },
      { member_id: "m4", name: ME, contribution: 0, estimated_share: 0, share: null, share_state: null },
    ] });
  await page.reload();
  await arrive(tabs);
  await page.getByRole("progressbar", { name: "مسار الفريق: 27 من 50 طلباً — بقي 23 طلباً", exact: true }).waitFor();
  await card(draftId).scrollIntoViewIfNeeded();
  await snap("35-running-card");
  await button("متابعة التحدّي").click();
  await heading("متابعة التحدّي").waitFor();
  const rows = page.getByTestId("challenge-rows");
  assert.deepEqual(await rows.locator("[aria-label]").evaluateAll((nodes) => nodes.map((n) => n.getAttribute("aria-label"))), [
    "ميرا خوري، المساهمة 12 طلباً، حصة تقديرية: نحو 222,222 ل.س",
    "رنا العلي، المساهمة 9 طلبات، حصة تقديرية: نحو 166,667 ل.س",
    "سلمى، المساهمة 6 طلبات، حصة تقديرية: نحو 111,111 ل.س",
    "ليلى حسن، المساهمة لا مساهمة بعد",
  ]);
  assert.equal(await button("التراجع عن التحدّي").count(), 0, "no way back once marketers joined");
  await text("انضمّت مسوّقات إلى التحدّي أو أُغلق الانضمام: الإلغاء الآن من الإدارة فقط.").waitFor();
  await noHorizontalOverflow("follow");
  await rows.scrollIntoViewIfNeeded();
  await snap("36-follow");
  await page.getByTestId("challenge-hold").scrollIntoViewIfNeeded();
  await snap("37-follow-prize");
  await closeSheet("متابعة التحدّي");

  // 16. A challenge her predecessor announced before she took the team over: she follows it until it closes, without its
  //     money and without a way to take it back.
  fixture.challenges = [memberChallenge({ id: "c-inherited", sponsor: "رنا السابقة", phase: "running", can_join: false, join_closes_at: at(-D), starts_at: at(-3 * D), ends_at: at(4 * D),
    total: 14, percent: 35 })];
  await page.reload();
  await arrive(tabs);
  const inherited = card("c-inherited");
  await inherited.waitFor();
  await inherited.getByText("أعلنته المشرفة السابقة للفريق رنا السابقة · فريق الياسمين", { exact: true }).waitFor();
  await page.getByTestId("challenge-inherited").waitFor();
  await inherited.getByText("الجائزة محجوزة من رصيد المشرفة", { exact: true }).waitFor();
  await inherited.scrollIntoViewIfNeeded();
  await snap("38-inherited-card");
  await button("متابعة التحدّي").click();
  await heading("متابعة التحدّي").waitFor();
  assert.equal(await button("التراجع عن التحدّي").count(), 0, "a challenge she took over is not hers to take back");
  assert.equal(await page.getByTestId("challenge-hold").count(), 0, "its money is not shown to her");
  assert.equal(await page.getByTestId("challenge-rows").count(), 0, "nor each member's contribution");
  await noHorizontalOverflow("inherited");
  await snap("39-inherited-follow");
  await closeSheet("متابعة التحدّي");
  console.log("challenges-review: passed at", tag, `(${w}×${h})`);
}

module.exports = { createChallengesFixture, runChallengesReview };
