// NatureCare Plus, the whole journey against synthetic server answers only: entering from «حسابي», from a notice in the
// notification centre and from the tier push link; the three tabs and the four sections of «مكافآتي»; a reward and a
// reward request opened and closed with her context kept; the introduction pages of «أهدافي» and «استثماري»; the
// celebration landing on «مكافآتي» › «مستواي» once; the remembered place per account and an explicit destination winning over it;
// hidden amounts everywhere (names, sheets, labels); a failed first read that keeps the rest of Plus usable, then a working
// retry; rapid taps across the tabs; a redeem whose answer is slow and then lost (success only after the reply, checked
// with the same id) with the form completed through «أكملي بيانات الاستلام» and a simulated keyboard; and a celebration
// that waits while the notification centre covers Plus.
// REVIEW_PLUS=1 node tests/e2e/web-journey.cjs <web export> <evidence directory>
// Optional: VIEWPORT_WIDTH=360 VIEWPORT_HEIGHT=640, DESIGN_THEME=night, DESIGN_TEXT_SIZE=larger, REDUCED_MOTION=1,
// RECORD_MOTION=1 with PLUS_TOUR=1 for a paced motion video.
// WHEEL_ONLY=1 WHEEL_PRIZE_KIND=cash runs the focused cash-prize receipt and wallet-navigation journey.
const assert = require("node:assert/strict");

// The history groups by Damascus day and the review expects «اليوم» for the events of the last six hours. Just after
// midnight there, those hours fall on yesterday, so their ages shrink to fit the Damascus day so far, in the same order;
// older events and future dates keep theirs (nothing changes in the daytime).
const damascusHours = (() => {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Damascus", hourCycle: "h23", hour: "2-digit",
    minute: "2-digit", second: "2-digit" }).formatToParts(new Date()).map((part) => [part.type, Number(part.value)]));
  return parts.hour + parts.minute / 60 + parts.second / 3600;
})();
const squeeze = Math.min(1, (damascusHours * 0.9) / 6);
const hoursAgo = (h) => new Date(Date.now() - (h > 0 && h <= 6 ? h * squeeze : h) * 3600000).toISOString();
const days = (d) => hoursAgo(-d * 24);
const TIERS = [
  { id: 1, title: "بداية", threshold: 0, benefits: "" },
  { id: 2, title: "متألقة", threshold: 500, benefits: "" },
  { id: 3, title: "محترفة", threshold: 1500, benefits: "أولوية في تجهيز طلبات الجوائز" },
  { id: 4, title: "سفيرة NatureCare", threshold: 3000, benefits: "" },
];

function plusClub() {
  const serum = { id: "serum", sort_order: 20, badge: "limited", name: "سيروم فيتامين سي", description: "إصدار محدود", kind: "product", category: "product", points: 180, cash: 0, quantity: 3,
    terms: "للاستعمال الشخصي", delivery_method: "توصيل مع الكابتن دون أجرة إضافية" };
  return {
    club_schema: 1, voucher_schema: 1, available: 130, expected: 40, reserved: 20, expiring: 15, next_expiry: days(12), debt: 0, level_days: 30, level_points: 640, tier_up: null,
    preferences: { target_reward: "serum", account_target: false, garden: "show", expiry_reminders: true, remind_days: 7 }, favourites: ["kit"],
    target: { ...serum, available_now: true },
    tiers: TIERS,
    rewards: [
      { id: "kit", sort_order: 10, badge: "featured", name: "مجموعة العناية الفاخرة بزيت الأرغان والورد الدمشقي", description: "هدية للعناية اليومية", kind: "product", category: "product",
        points: 120, cash: 0, quantity: 8, delivery_method: "توصيل مع الكابتن دون أجرة إضافية" },
      serum,
      { id: "cash", sort_order: 30, badge: null, name: "رصيد 25,000 ل.س", description: "يضاف إلى محفظتك", kind: "cash", category: "cash", points: 300, cash: 25000, quantity: 50 },
      { id: "mask", sort_order: 40, badge: "limited", name: "قناع الطين المغربي", description: "نفد", kind: "product", category: "product", points: 60, cash: 0, quantity: 0 },
    ],
    goals: [
      { id: "goal-1", title: "هدف العناية", metric: "repeat", progress: 3, target: 5, reward: "منتج هدية", ends_at: days(10), voucher_kind: "percent", voucher_value: "10.00", voucher_cap: "3000.00", voucher_days: 14 },
      { id: "goal-2", title: "هدف المجتهدين", metric: "orders", progress: 7, target: 10, reward: "قسيمة رصيد", ends_at: days(6), voucher_kind: "fixed", voucher_value: "50000.00", voucher_days: 14 },
      { id: "goal-3", title: "هدف المغامرين", metric: "points", progress: 1450, target: 2000, reward: "قسيمة رصيد", ends_at: days(8), voucher_kind: "fixed", voucher_value: "5000.00", voucher_days: 14 },
    ],
    vouchers: [
      { id: "v-fixed", source: "manual", goal_id: null, code: "NC-M4N1-77QA", title: "تعويض من الإدارة", kind: "fixed", value: "15000.00", cap: null, reason: "تعويض عن تأخر توصيل طلب 104",
        issued_at: hoursAgo(30), expires_at: days(30), state: "active", status: "active" },
      { id: "v-percent", source: "goal", goal_id: "goal-old", code: "NC-0B3D-88E1", title: "هدف تشرين", kind: "percent", value: "10.00", cap: "20000.00",
        issued_at: hoursAgo(5 * 24), expires_at: days(9), state: "active", status: "active" },
      { id: "v-used", source: "goal", goal_id: "goal-old2", code: "NC-5C1E-0D7A", title: "أسبوع العناية", kind: "fixed", value: "15000.00", cap: null,
        issued_at: hoursAgo(20 * 24), expires_at: hoursAgo(6 * 24), state: "used", status: "used", used_at: hoursAgo(12 * 24), amount: "15000.00" },
    ],
    voucher_orders: [{ id: "vo-1", order_no: 105, created_at: hoursAgo(30), delivered_at: hoursAgo(10), base: "240000.00" }],
    point_adjustments: [{ id: "adj-add", points: 50, reason: "تعويض نقاط طلب 98", created_at: hoursAgo(3), expires_at: days(180), remaining: 50, applied: 0, debt_added: 0 }],
    lots: [
      { order_id: "o-103", order_no: 103, earned: 45, remaining: 45, earned_at: hoursAgo(5), expires_at: days(200) },
      { order_id: "o-99", order_no: 99, earned: 30, remaining: 15, earned_at: hoursAgo(80), expires_at: days(12) },
    ],
    claims: [
      { id: "claim-43", request_no: 43, reward_name: "حقيبة عرض المنتجات", cost: 200, state: "pending", stage: "pending", kind: "gift", created_at: hoursAgo(2), events: [{ stage: "pending", at: hoursAgo(2) }] },
      { id: "claim-42", request_no: 42, reward_name: "سيروم فيتامين سي", cost: 180, state: "pending", stage: "preparing", kind: "product", created_at: hoursAgo(28),
        recipient_name: "ليلى حسن", phone: "0933123456", address: "المزة، بجانب الحديقة، بناء 5",
        events: [{ stage: "pending", at: hoursAgo(28) }, { stage: "preparing", at: hoursAgo(6) }] },
      { id: "claim-41", request_no: 41, reward_name: "مشط خشبي", cost: 20, state: "fulfilled", stage: "fulfilled", kind: "gift", created_at: hoursAgo(75), decided_at: hoursAgo(60), events: [] },
      { id: "claim-40", request_no: 40, reward_name: "رصيد 10,000 ل.س", cost: 150, state: "fulfilled", stage: "fulfilled", kind: "cash", created_at: hoursAgo(120), decided_at: hoursAgo(120), events: [] },
    ],
  };
}

function createPlusFixture(statement) {
  const kind = process.env.WHEEL_PRIZE_KIND === "cash" ? "cash" : "points";
  const wheelPrize = { kind, label: kind === "cash" ? "رصيد مالي" : "هدية نقاط", value: kind === "cash" ? 5000 : 30 };
  const state = { mode: "error", club: plusClub(), reads: 0, notices: [], read: [], delay: 0, redeemMode: "ok", redeems: [],
    wallet: statement, walletReads: 0, wheelPrize, wheelActive: false, wheelRequests: [], wheelDraw: null, wheelRequest: "10000000-0000-4000-8000-000000000104" };
  const campaign = "10000000-0000-4000-8000-000000000101";
  const prize = "10000000-0000-4000-8000-000000000102";
  const wheel = () => state.wheelActive ? {
    campaign, title: "حملة نقاط العناية", condition: "orders", threshold: 1, progress: 1,
    spins: state.wheelDraw ? 0 : 1, next_request: state.wheelDraw ? null : state.wheelRequest,
    prizes: [{ id: prize, ...wheelPrize, remaining: state.wheelDraw ? 0 : 1 },
      { id: "10000000-0000-4000-8000-000000000105", kind: kind === "cash" ? "points" : "cash",
        label: kind === "cash" ? "هدية نقاط" : "رصيد مالي", value: kind === "cash" ? 1000 : 5000, remaining: 1 }],
    last_draw: state.wheelDraw,
  } : { campaign: null, spins: 0, prizes: [], last_draw: null, next_request: null };
  state.notices = [
    { id: "n-claim", kind: "points", title: "تحديث جائزتك #42", body: "سيروم فيتامين سي · قيد التجهيز", created_at: hoursAgo(1), read_at: null },
    { id: "n-voucher", kind: "points", title: "حصلتِ على قسيمة", body: "قسيمة جديدة في حسابك", created_at: hoursAgo(2), read_at: null },
  ];
  state.route = (r, u, j) => {
    const name = u.pathname.split("/").pop();
    if (state.bloom?.(name, JSON.parse(r.request().postData() || "{}"), j)) return true;
    if (name === "marketer_plus_draw") {
      j({id:null,active:false,phase:null,rounds:[],tickets:[],result:[],cfg:null,waiting:0,count:0,now:new Date().toISOString(),
        activities:{month:null,wheel:state.wheelActive || process.env.WHEEL_BLOOM === "1" ? campaign : null}});
      return true;
    }
    if (name === "marketer_reward_delivery_context") {
      j({ provinces: [{ id: "pr1", name: "دمشق" }], areas: [{ id: "a1", name: "المزة", province_id: "pr1" }] });
      return true;
    }
    if (name === "marketer_club_refresh" || name === "marketer_programme") {
      state.reads++;
      if (state.mode === "error") { j({ message: "boom" }, 500); return true; }
      if (state.delay) setTimeout(() => void j(state.club).catch(() => {}), state.delay);
      else j(state.club);
      return true;
    }
    if (name === "marketer_club_redeem") {
      const input = JSON.parse(r.request().postData() || "{}");
      state.redeems.push(input);
      assert.equal(input.p_recipient.province_id, "pr1", "a physical reward carries the chosen governorate");
      assert.equal(input.p_recipient.area_id, "a1", "a physical reward carries the chosen delivery area");
      assert.equal(input.p_recipient.note, "الاتصال قبل الوصول", "the delivery note survives an unanswered request");
      if (state.redeemMode === "slow-fail") {
        // The answer is slow, then lost: nothing is recorded, and the app must not claim success.
        setTimeout(() => void j({ message: "unavailable" }, 503).catch(() => {}), 2500);
        return true;
      }
      const reward = state.club.rewards.find((x) => x.id === input.p_reward);
      if (!state.club.claims.some((x) => x.id === input.p_claim)) {
        state.club.available -= reward.points;
        state.club.reserved += reward.points;
        state.club.claims.unshift({ id: input.p_claim, request_no: 44, reward_name: reward.name, cost: reward.points, state: "pending", stage: "with_captain", kind: reward.kind,
          created_at: new Date().toISOString(), recipient_name: input.p_recipient.name, phone: input.p_recipient.phone, address: input.p_recipient.address,
          province: "دمشق", area: "المزة", recipient_note: input.p_recipient.note, delivery_fee: 5000,
          events: [{ stage: "pending", at: new Date().toISOString() }, { stage: "with_captain", at: new Date().toISOString() }] });
      }
      j(state.club);
      return true;
    }
    if (name === "marketer_reward_wheel" || name === "marketer_wheel_summary") {
      j(wheel());
      return true;
    }
    if (name === "marketer_spin_reward_wheel") {
      const request = JSON.parse(r.request().postData() || "{}");
      state.wheelRequests.push(request);
      const observedTurn = request.p_campaign === campaign && request.p_request === state.wheelRequest;
      if (!state.wheelDraw && observedTurn) {
        state.wheelDraw = { id: "10000000-0000-4000-8000-000000000103", prize_id: prize, ...wheelPrize };
        if (wheelPrize.kind === "points") state.club.available += wheelPrize.value;
        else {
          assert.ok(state.wallet, "cash award fixture requires the actual shared wallet statement");
          state.wallet.balance += wheelPrize.value;
          state.wallet.entries.unshift({ id: 53, kind: "admin_reward", amount: wheelPrize.value, at: new Date().toISOString(), reason: "جائزة قرص NatureCare" });
        }
        // The server commits the prize, but the reply is lost. A retry should read the very same award.
        j({ message: "unavailable" }, 503);
      } else {
        j({ ...wheel(), draw: observedTurn ? state.wheelDraw : null });
      }
      return true;
    }
    if (name === "earnings_my_statement" && state.wallet) {
      state.walletReads++;
      j(state.wallet);
      return true;
    }
    if (name === "marketer_activity") {
      j({ notices: state.notices.map((n) => ({ ...n, read_at: state.read.includes(n.id) ? hoursAgo(0) : null })), unread: state.notices.filter((n) => !state.read.includes(n.id)).length, followups: [] });
      return true;
    }
    if (name === "marketer_read_notice") {
      const { p_notice } = JSON.parse(r.request().postData() || "{}");
      state.read.push(...(p_notice ? [p_notice] : state.notices.map((n) => n.id)));
      j(null);
      return true;
    }
    return false;
  };
  return state;
}

async function runPlusReview({ page, shot, fixture }) {
  const w = page.viewportSize().width, h = page.viewportSize().height;
  const tag = [w, process.env.DESIGN_THEME === "night" ? "night" : "", process.env.DESIGN_TEXT_SIZE === "larger" ? "large" : "", process.env.REDUCED_MOTION === "1" ? "reduced" : ""].filter(Boolean).join("-");
  const snap = (n) => shot(`plus-${tag}-${n}`);
  const tour = process.env.PLUS_TOUR === "1";
  const pause = (ms) => (tour ? page.waitForTimeout(ms) : Promise.resolve());
  const button = (name) => page.getByRole("button", { name, exact: true });
  const heading = (name) => page.getByRole("heading", { name, exact: true });
  const tab = (name) => page.getByRole("tab", { name, exact: true });
  const pointsShortcut = page.getByTestId("rewards-shortcut-points");
  const nearestTab = tab("خطوتكِ الأقرب");
  const celebration = page.getByTestId("tier-celebration");
  const selected = async (name) => (await tab(name).getAttribute("aria-selected")) === "true";
  const selectedTabs = () => page.evaluate(() => [...document.querySelectorAll('[role="tab"][aria-selected="true"]')].map((e) => e.getAttribute("aria-label")));
  const base = new URL(page.url()).origin;
  const noHorizontalOverflow = async (where) => {
    const offenders = await page.evaluate(() => {
      const width = document.documentElement.clientWidth;
      const clipped = (e) => { for (let p = e.parentElement; p; p = p.parentElement) { const o = getComputedStyle(p).overflowX; if (o !== "visible") return true; } return false; };
      return [...document.querySelectorAll("div,span")].filter((e) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0 && (b.right > width + 1 || b.left < -1); })
        .filter((e) => !clipped(e)).map((e) => (e.getAttribute("aria-label") || e.textContent || "").slice(0, 40));
    });
    assert.deepEqual(offenders, [], `${where}: nothing runs past the ${w}px screen edge`);
  };
  // Every animation frame, what the page shows (motion checks read frames, never a single still).
  const reduced = process.env.REDUCED_MOTION === "1";
  const startFrames = () => page.evaluate(() => {
    window.__frames = [];
    // A previous recorder's pending callback cannot write to the new list on a rapid restart.
    const recorder = Symbol();
    window.__framesRecorder = recorder;
    const own = (e) => Number(getComputedStyle(e).opacity);
    const scroller = () => {
      for (let e = document.querySelector('[data-testid^="plus-tab-"]'); e; e = e.parentElement) {
        const o = getComputedStyle(e).overflowY;
        if ((o === "auto" || o === "scroll") && e.scrollHeight > e.clientHeight) return e;
      }
      return null;
    };
    const tick = () => {
      if (window.__framesRecorder !== recorder) return;
      const offer = document.querySelector('[role="button"][aria-label^="مجموعة العناية الفاخرة"]');
      const dial = document.querySelector('[data-testid="company-goals-gallery-dial"]');
      const fill = document.querySelector('[data-testid="company-goals-gallery-progress-fill"]');
      const counter = document.querySelector('[data-testid="company-goals-gallery-percent-counter"]');
      const length = dial ? parseFloat(dial.getAttribute("stroke-dasharray")) : 0;
      const offset = dial ? parseFloat(getComputedStyle(dial).strokeDashoffset) : NaN;
      const trackWidth = fill?.parentElement?.getBoundingClientRect().width;
      const wheels = counter ? [...counter.querySelectorAll("div")].filter((e) => e.style.transform.includes("translateY")) : [];
      const meter = length > 0 && Number.isFinite(offset) && trackWidth > 0 && counter ? {
        dial: 1 - offset / length,
        bar: fill.getBoundingClientRect().width / trackWidth,
        wheels: wheels.map((e) => e.style.transform).join("|"),
        figure: Number(wheels.map((e) => {
          const shift = new DOMMatrixReadOnly(getComputedStyle(e).transform).m42;
          const height = e.firstElementChild?.getBoundingClientRect().height || 1;
          return e.children[Math.round(-shift / height)]?.textContent ?? "";
        }).join("")),
      } : null;
      window.__frames.push({
        t: performance.now(),
        word: [...document.querySelectorAll('[data-testid="plus-word"]')].map(own),
        tabs: [...document.querySelectorAll('[data-testid^="plus-tab-"]')].map(own),
        mark: !!document.querySelector('[data-testid="plus-mark"]'),
        skeleton: !!document.querySelector('[aria-label="جارٍ تحميل NatureCare Plus"]'),
        scroll: scroller()?.scrollTop ?? null,
        offerY: offer ? Math.round(offer.getBoundingClientRect().top) : null,
        mainTab: document.querySelector('[role="tablist"][aria-label="أقسام NatureCare Plus"] [role="tab"][aria-selected="true"]')?.getAttribute("aria-label") ?? null,
        heroTier: document.querySelector('[data-testid="rank-badge-hero"]')?.textContent ?? null,
        popup: !!document.querySelector('[data-testid="tier-celebration"]'),
        meter,
      });
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  const stopFrames = () => page.evaluate(() => { window.__framesRecorder = null; return window.__frames; });
  const checkGoalMotion = async (from, to, label, action, entry = false) => {
    await startFrames();
    await action();
    await page.waitForFunction((wanted) => {
      const latest = window.__frames.slice(-3);
      return latest.length === 3 && latest.every(({ meter }) => meter && Math.abs(meter.dial - wanted) < 0.002 && Math.abs(meter.bar - wanted) < 0.002);
    }, to, { timeout: 8000 });
    const frames = (await stopFrames()).flatMap(({ meter }) => meter ? [meter] : []);
    assert.ok(frames.every(({ dial, bar }) => Math.abs(dial - bar) < 0.02), `${label}: dial and track move together`);
    const low = Math.min(from, to), high = Math.max(from, to);
    const partial = frames.filter(({ dial }) => dial > low + 0.024 && dial < high - 0.024);
    const wheelPoses = new Set(frames.map(({ wheels }) => wheels).filter(Boolean)).size;
    if (reduced) {
      assert.equal(partial.length, 0, `${label}: no intermediate fills with reduced motion`);
      if (entry) assert.ok(frames.every(({ bar }) => Math.abs(bar - to) < 0.002), `${label}: reduced motion opens at the real progress`);
      assert.ok(wheelPoses >= 1 && wheelPoses <= (entry ? 1 : 2), `${label}: no rolling wheel poses with reduced motion`);
      assert.ok(frames.every(({ dial, figure }) => Math.round(dial * 100) === figure),
        `${label}: no frame draws a stale or mixed percentage with reduced motion`);
    } else {
      assert.ok(partial.length >= 3, `${label}: expected at least three intermediate fills, got ${partial.length}`);
      assert.ok(to > from ? partial.at(0).dial < partial.at(-1).dial : partial.at(0).dial > partial.at(-1).dial,
        `${label}: the fills move toward the confirmed total`);
      assert.ok(wheelPoses >= 3, `${label}: the fuel-pump wheels roll across frames`);
    }
    console.log(`plus-review: ${label}, ${frames.length} frames and ${partial.length} intermediate fills`);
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
  const openFromAccount = async () => {
    await tab("حسابي").click();
    await button("NatureCare Plus").click();
    await page.getByTestId("plus-mark").waitFor();
  };
  const back = async () => {
    await button("رجوع").click();
    await page.getByTestId("plus-mark").waitFor({ state: "detached" });
  };

  await login();
  await page.getByRole("heading", { name: "أهلاً ليلى", exact: true }).waitFor();
  if (process.env.DESIGN_THEME === "night" || process.env.DESIGN_TEXT_SIZE === "larger") {
    await tab("حسابي").click();
    await button("مظهر التطبيق").click();
    if (process.env.DESIGN_THEME === "night") await page.getByRole("radio", { name: "ليلي", exact: true }).click();
    if (process.env.DESIGN_TEXT_SIZE === "larger") await page.getByRole("radio", { name: "أكبر", exact: true }).click();
    await button("مراجعة التغييرات").click();
    await button("اعتماد المظهر").click();
    await heading("مظهر التطبيق").waitFor({ state: "hidden" });
    // The «اعتُمدت التغييرات» toast leaves before any evidence is taken.
    await page.getByText("اعتُمدت التغييرات", { exact: true }).waitFor({ state: "hidden", timeout: 10000 }).catch(() => {});
  }

  if (process.env.PLUS_UNIFIED === "1") return require("./review-plus-unified.cjs").runUnified({page,fixture,openFromAccount,snap,button,tab,noHorizontalOverflow});
  if (process.env.WHEEL_ONLY === "1") {
    fixture.mode = "ok";
    await openFromAccount();
    await pointsShortcut.waitFor({ timeout: 15000 });
    if (process.env.WHEEL_BLOOM === "1") return require("./review-wheel-bloom.cjs").runBloom({page,fixture,snap});
    await runWheelReview({ page, fixture, snap });
    console.log("plus-wheel-review: passed at", tag, fixture.wheelPrize.kind);
    return;
  }

  // 1. The entry in «حسابي» is NatureCare Plus. The server is unreachable from the start (nothing cached in this session):
  //    the membership card keeps her name, «مكافآتي» offers a retry, «استثماري» and «أهدافي» (introductions) need nothing.
  await tab("حسابي").click();
  await button("NatureCare Plus").waitFor();
  assert.equal(await page.getByText("نادي NatureCare", { exact: false }).count(), 0, "no «نادي NatureCare» left in «حسابي»");
  await startFrames();
  await button("NatureCare Plus").click();
  await page.getByTestId("plus-mark").waitFor();
  await page.waitForTimeout(900);
  const wordFrames = (await stopFrames()).filter((f) => f.word.length);
  const partial = wordFrames.filter((f) => f.word[0] > 0.05 && f.word[0] < 0.95).length;
  if (reduced) assert.ok(wordFrames.every((f) => f.word[0] >= 0.99), "reduced motion: «Plus» is there at once");
  else assert.ok(partial >= 3, `«Plus» fades in over several frames (${partial} partial of ${wordFrames.length})`);
  console.log(`plus-review: «Plus» entrance ${partial} partial frames of ${wordFrames.length}`);
  assert.equal(await page.getByRole("heading", { name: "NatureCare Plus", exact: true }).count(), 1, "the Plus mark is the screen's one title");
  await heading("تعذّر تحميل نقاطكِ ومكافآتكِ").waitFor({ timeout: 15000 });
  await page.getByText("ليلى حسن", { exact: true }).filter({ visible: true }).waitFor();
  assert.ok(await selected("مكافآتي"), "a first visit opens «مكافآتي»");
  await snap("01-error-rewards");
  await tab("استثماري").click();
  await page.getByTestId("invest-intro").waitFor();
  assert.equal(await heading("تعذّر تحميل نقاطكِ ومكافآتكِ").count(), 0, "«استثماري» needs no programme: no error there");
  await tab("الأهداف").click();
  await page.getByTestId("company-goals-error").waitFor();
  await tab("أهدافي الخاصة").click();
  await page.getByTestId("goals-intro").waitFor();
  assert.equal(await heading("تعذّر تحميل نقاطكِ ومكافآتكِ").count(), 0, "«أهدافي» needs no programme: no error there");
  await snap("02-offline-goals-intro");
  await tab("مكافآتي").click();
  fixture.mode = "ok";
  await button("إعادة المحاولة").click();
  await pointsShortcut.waitFor({ timeout: 15000 });
  await tab("مستواي").click();
  await page.getByTestId("rank-badge-level").waitFor({ timeout: 15000 });
  await back();

  // 2. Back in «حسابي», a new visit: the place she chose last («مكافآتي» › «مستواي», tapped above) is remembered, and the
  //    copy read in this session is shown from the first frame (no skeleton) while Plus reads again.
  await tab("حسابي").click();
  await startFrames();
  await button("NatureCare Plus").click();
  await page.getByTestId("plus-mark").waitFor();
  await page.waitForTimeout(700);
  const entry = (await stopFrames()).filter((f) => f.mark);
  assert.ok(entry.length && entry.every((f) => !f.skeleton), "a return visit never shows the skeleton");
  assert.ok(entry.every((f) => f.tabs.length > 0), "the tab's content is there from the first frame of Plus");
  await page.getByTestId("rank-badge-level").waitFor({ timeout: 15000 });
  assert.deepEqual(await selectedTabs(), ["مكافآتي", "مستواي"], "the remembered section opens");
  // Nearest action owns a section. The shortcut reaches the level, the garden and the entry to goals.
  assert.equal(await page.getByTestId("plus-nearest-step").count(), 0, "nearest action no longer fills the level page");
  await nearestTab.click();
  await page.getByTestId("plus-nearest-step").getByText("خطوتكِ الأقرب", { exact: true }).waitFor();
  await page.getByRole("tab", { name: "خطوتكِ الأقرب", exact: true, selected: true }).waitFor();
  assert.deepEqual(await selectedTabs(), ["مكافآتي", "خطوتكِ الأقرب"], "the nearest action opens its section");
  await noHorizontalOverflow("nearest action");
  await tab("مستواي").click();
  await page.getByTestId("rank-badge-level").waitFor();
  await snap("03-rewards-level-garden");
  for (const what of ["كيف يُحسب مستواي؟", "عرض الأهداف"]) await page.getByText(what, { exact: true }).waitFor();
  const score = page.getByLabel(/^نقاط الإنجاز 640 نقطة/);
  await score.getByText("640", { exact: true }).waitFor();
  await score.getByText("نقطة إنجاز", { exact: true }).waitFor();
  await page.getByLabel("رصيدكِ 130 نقطة متاحة", { exact: true }).waitFor();
  await noHorizontalOverflow("level");
  // «أهدافي»: the introduction page only. Nothing to press, no number, and «خطوتكِ الأقرب» is not promised there (it is
  // live in «مكافآتي»).
  await checkGoalMotion(0, 0.6, "goal meter entrance", async () => {
    await tab("الأهداف").click();
    await tab("أهداف الشركة التنافسية").click();
  }, true);
  await page.getByTestId("company-goals-gallery-card").waitFor();
  const company = page.getByTestId("company-goals-gallery");
  const featuredTitle = page.getByTestId("company-goals-gallery-title");
  const featured = page.getByTestId("company-goals-gallery-card");
  await featuredTitle.filter({ hasText: "هدف العناية" }).waitFor();
  const toolbar = page.getByTestId("company-goals-gallery-toolbar");
  const nextGoal = toolbar.getByRole("button", { name: "الهدف التالي" });
  await nextGoal.waitFor();
  const buttonBox = await nextGoal.boundingBox();
  const featuredBox = await featured.boundingBox();
  assert.ok(buttonBox.y + buttonBox.height < featuredBox.y && buttonBox.height >= 48 && buttonBox.width >= 48,
    "the gallery controls stay above the artwork with a full touch target");
  assert.match(await featured.getAttribute("aria-label"), /الإنجاز المؤكّد 60 بالمئة.*المتبقي طلبان/);
  const detailsCue = featured.getByTestId("company-goals-gallery-details-cue");
  assert.equal(await detailsCue.innerText(), "التفاصيل");
  await featured.scrollIntoViewIfNeeded();
  await snap("04a-company-cards");
  const swipe = async (direction) => {
    await featured.scrollIntoViewIfNeeded();
    const box = await featured.boundingBox();
    const viewport = page.viewportSize();
    const y = Math.max(box.y + 20, Math.min(box.y + 80, viewport.height - 135));
    // Cross the middle of the next slot even on a wide goals card, without relying on pointer speed.
    const distance = Math.min(box.width * 0.72, viewport.width - 32);
    const x = box.x + (box.width - direction * distance) / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + direction * distance, y, { steps: 10 });
    const moved = await featured.boundingBox();
    assert.ok((moved.x - box.x) * direction > 30, "the middle card follows the finger in either direction");
    await page.mouse.up();
  };
  if (!reduced) {
    await swipe(1);
    await featuredTitle.filter({ hasText: "هدف المجتهدين" }).waitFor();
    assert.match(await featured.getAttribute("aria-label"), /7 من 10.*طلبات مسلَّمة.*المتبقي 3/);
    await swipe(-1);
    await featuredTitle.filter({ hasText: "هدف العناية" }).waitFor();
  }
  await company.getByRole("button", { name: "الهدف التالي" }).click();
  await featuredTitle.filter({ hasText: "هدف المجتهدين" }).waitFor();
  await page.getByTestId("company-goals-gallery-cup").filter({ hasText: "سلّمي 10 طلبات خلال الفترة" }).waitFor();
  await page.getByTestId("company-goals-gallery-dots-2").click();
  await featuredTitle.filter({ hasText: "هدف المغامرين" }).waitFor();
  await page.getByTestId("company-goals-gallery-dots-1").click();
  await featuredTitle.filter({ hasText: "هدف المجتهدين" }).waitFor();
  await page.getByRole("radio", { name: "قائمة" }).click();
  await page.getByTestId("company-goals-gallery-row-goal-2").waitFor();
  assert.equal(await page.getByTestId("company-goals-gallery-list").getByRole("button").count(), 3);
  await page.getByRole("radio", { name: "بطاقات" }).click();
  await featuredTitle.filter({ hasText: "هدف المجتهدين" }).waitFor();
  await company.getByRole("button", { name: "الهدف السابق" }).click();
  await featuredTitle.filter({ hasText: "هدف العناية" }).waitFor();
  await detailsCue.click();
  const voucherBase = page.getByTestId("company-voucher-base");
  await voucherBase.fill("٥٠٬٠٠٠");
  const estimate = page.getByTestId("company-voucher-estimate").filter({ hasText: /3,000 ل\.س/ });
  await estimate.waitFor();
  assert.ok(await estimate.evaluate((e) => {
    const b = e.getBoundingClientRect();
    return b.top >= 0 && b.bottom <= window.visualViewport.height;
  }), "the voucher estimate appears in view after filling the field");
  await snap("04b-company-voucher");
  await button("إغلاق").click();
  await page.getByTestId("company-goal-details").waitFor({ state: "hidden" });
  await featuredTitle.filter({ hasText: "هدف العناية" }).waitFor();
  const refreshBar = page.getByTestId("web-refresh-bar");
  if (await refreshBar.isVisible()) {
    // The mouse/keyboard refresh on web keeps this gallery card mounted during the two service responses.
    const refresh = refreshBar.getByRole("button", { name: "تحديث", exact: true });
    fixture.club.goals[0].progress = 4;
    await checkGoalMotion(0.6, 0.8, "goal meter after a confirmed delivery", () => refresh.click());
    assert.match(await featured.getAttribute("aria-label"), /4 من 5.*80 بالمئة.*المتبقي طلب واحد/);
    fixture.club.goals[0].progress = 3;
    await checkGoalMotion(0.8, 0.6, "goal meter after a confirmed return", () => refresh.click());
    assert.match(await featured.getAttribute("aria-label"), /3 من 5.*60 بالمئة.*المتبقي طلبان/);
    if (reduced) {
      fixture.club.goals[0].progress = 5;
      await checkGoalMotion(0.6, 1, "goal meter reaching three digits", () => refresh.click());
      fixture.club.goals[0].progress = 0;
      await checkGoalMotion(1, 0, "goal meter at zero after a refresh", () => refresh.click());
      fixture.club.goals[0].progress = 3;
      await checkGoalMotion(0, 0.6, "goal meter refreshing from zero", () => refresh.click());
    }
  }
  await tab("أهدافي الخاصة").click();
  const goals = page.getByTestId("goals-intro");
  await goals.getByText("ستتوفر هذه المساحة لاحقاً.", { exact: true }).waitFor();
  assert.equal(await goals.getByRole("button").count(), 0, "no button in «أهدافي»");
  assert.doesNotMatch(await goals.innerText(), /[0-9٠-٩]|ل\.س/, "no number or amount in «أهدافي»");
  assert.equal(await goals.getByText("خطوتكِ الأقرب", { exact: true }).count(), 0, "«خطوتكِ الأقرب» is not promised in «أهدافي»");
  await pause(400);
  await snap("04-goals-intro");
  await noHorizontalOverflow("goals");

  // 3. «استثماري»: its introduction only. No figure, no money, no action that moves anything. The switch never shows an
  //    empty frame: the arriving tab starts at 40% and settles.
  await startFrames();
  await tab("استثماري").click();
  await page.waitForTimeout(450);
  const fade = await stopFrames();
  const dimmest = Math.min(...fade.map((f) => Math.max(0, ...f.tabs)));
  if (!reduced) {
    assert.ok(dimmest >= 0.3, `no empty frame when the tab changes (dimmest ${dimmest.toFixed(2)})`);
    assert.ok(fade.some((f) => f.tabs.some((o) => o > 0.35 && o < 0.95)), "the arriving tab settles in over a few frames");
    assert.ok(fade.every((f) => f.tabs.length <= 1), "no leaving copy lingers to take a tap");
  } else assert.ok(fade.every((f) => f.tabs.length === 1 && f.tabs[0] >= 0.99), "reduced motion: the tab changes at once");
  console.log(`plus-review: tab cross-fade dimmest frame ${dimmest.toFixed(2)} over ${fade.length} frames`);
  const invest = page.getByTestId("invest-intro");
  await invest.waitFor();
  await invest.getByText("ستتوفر هذه المساحة لاحقاً.", { exact: true }).waitFor();
  assert.equal(await invest.getByRole("button").count(), 0, "no button in «استثماري»");
  assert.doesNotMatch(await invest.innerText(), /[0-9٠-٩]|ل\.س/, "no number or amount in «استثماري»");
  await pause(400);
  await snap("05-invest-intro");
  await noHorizontalOverflow("invest");

  // 4. «مكافآتي»: the shortcuts open the wheel status and the points breakdown. The store is its own section.
  await tab("مكافآتي").click();
  await tab("المتجر").click();
  assert.equal(await page.getByTestId("rewards-shortcut-wheel").count(), 0, "inactive campaigns stay out of the shortcuts");
  const wheelEntry = button("جوائز القرص");
  const wheelChunk = /\/RewardWheelSheet-[\da-f]+\.js(?:\?.*)?$/;
  let releaseWheelChunk;
  const wheelChunkHeld = new Promise((resolve) => { releaseWheelChunk = resolve; });
  await page.route(wheelChunk, async (route) => {
    await wheelChunkHeld;
    await route.continue();
  }, { times: 1 });
  try {
    await button("سجل الجوائز").click();
    await wheelEntry.click();
    const openingWheel = page.getByText("جارٍ فتح قرص الجوائز…", { exact: true });
    await openingWheel.waitFor();
    await button("إغلاق").click();
    assert.equal(await openingWheel.count(), 0, "the loading sheet is dismissed before the chunk replaces it");
  } finally { releaseWheelChunk(); }
  await page.waitForFunction((pattern) => performance.getEntriesByType("resource").some((entry) => new RegExp(pattern).test(entry.name)), wheelChunk.source);
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.equal(await heading("قرص الجوائز").count(), 0, "finishing the import does not reopen a dismissed wheel");
  await button("سجل الجوائز").click();
  await wheelEntry.click();
  await heading("قرص الجوائز").waitFor();
  await page.getByText("لا توجد حملة نشطة حالياً.", { exact: true }).waitFor();
  await button("إغلاق").click();
  await heading("قرص الجوائز").waitFor({ state: "hidden" });
  await page.getByLabel("رصيدكِ 130 نقطة متاحة", { exact: true }).waitFor(); // the membership card's summary
  await pointsShortcut.click();
  const pointsSheet = page.getByRole("dialog", { name: "رصيد النقاط", exact: true });
  await pointsSheet.getByLabel("نقاطكِ المتاحة للاستبدال 130 نقطة", { exact: true }).waitFor();
  await pointsSheet.getByText(/^15.نقطة تنتهي خلال 30.يوماً/).waitFor();
  await pointsSheet.getByLabel("محجوزة لاستبدال جارٍ: 20 نقطة", { exact: true }).waitFor();
  await pointsSheet.getByLabel("متوقعة من طلبات جارية: 40 نقطة", { exact: true }).waitFor();
  await pointsSheet.getByRole("button", { name: "عرض الجوائز برصيدي", exact: true }).click();
  await pointsSheet.waitFor({ state: "hidden" });
  await page.getByText("مكافأتي القادمة", { exact: true }).waitFor();
  assert.deepEqual(await selectedTabs(), ["مكافآتي", "المتجر"], "the store, chosen");
  await snap("06-rewards-store");
  await noHorizontalOverflow("rewards");
  // The store opens with the cards (review-gallery.cjs walks them); this journey checks the rows, so she picks «قائمة»,
  // which stays her choice for the rest of the journey.
  await page.getByRole("radio", { name: "قائمة", exact: true }).click();
  await page.getByTestId("rewards-list").waitFor();
  await page.getByRole("button", { name: /^مجموعة العناية الفاخرة/ }).waitFor();
  assert.equal(await page.getByRole("button", { name: /^سيروم فيتامين سي،/ }).count(), 0, "the shortcut opens only affordable rewards");
  await button("الكل").click();
  await page.getByRole("button", { name: /^سيروم فيتامين سي،/ }).waitFor();
  // A recipient/details chunk may arrive after its loading sheet was dismissed. It must not reopen the reward.
  const sheetsChunk = /\/Sheets-[\da-f]+\.js(?:\?.*)?$/;
  let releaseSheetsChunk;
  const sheetsChunkHeld = new Promise((resolve) => { releaseSheetsChunk = resolve; });
  await page.route(sheetsChunk, async (route) => { await sheetsChunkHeld; await route.continue(); }, { times: 1 });
  try {
    await page.getByRole("button", { name: /^مجموعة العناية الفاخرة/ }).scrollIntoViewIfNeeded();
    await page.getByRole("button", { name: /^مجموعة العناية الفاخرة/ }).click();
    await page.getByText("جارٍ فتح تفاصيل الجائزة…", { exact: true }).waitFor();
    await button("إغلاق").click();
    assert.equal(await page.getByText("جارٍ فتح تفاصيل الجائزة…", { exact: true }).count(), 0);
  } finally { releaseSheetsChunk(); }
  await page.waitForFunction((pattern) => performance.getEntriesByType("resource").some((entry) => new RegExp(pattern).test(entry.name)), sheetsChunk.source);
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.equal(await page.getByText("مكافأتكِ", { exact: true }).count(), 0, "the finished chunk never reopens a closed reward");

  // A reward opened and closed: the filter she chose is still there.
  await button("برصيدي الآن").click();
  await page.getByRole("button", { name: /^مجموعة العناية الفاخرة/ }).scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  await startFrames();
  await page.getByRole("button", { name: /^مجموعة العناية الفاخرة/ }).click();
  await page.waitForTimeout(400);
  const tap = (await stopFrames()).map((f) => f.offerY).filter((y) => y != null);
  const drift = Math.max(...tap) - Math.min(...tap);
  assert.ok(drift <= 2, `opening a reward does not move the list (${drift} px)`);
  await page.getByText("مكافأتكِ", { exact: true }).waitFor();
  await pause(400);
  await snap("07-reward-sheet");
  await button("إغلاق").click();
  await page.getByText("مكافأتكِ", { exact: true }).waitFor({ state: "hidden" });
  // The filter she chose is kept after the sheet: still only what her balance covers.
  await page.getByRole("button", { name: /^مجموعة العناية الفاخرة/ }).waitFor();
  assert.equal(await page.getByRole("button", { name: /^سيروم فيتامين سي،/ }).count(), 0, "the filter is kept after the sheet");
  assert.equal(await page.getByRole("button", { name: /^رصيد 25,000/ }).count(), 0, "and still filters the store");
  await button("الكل").click();

  // «قسائمي» (also reached from a goal in «مستواي»): the list leads with its summary, no second heading; Arabic dual.
  await tab("قسائمي").click();
  await page.getByText("قسيمتان جاهزتان للاستخدام", { exact: true }).waitFor();
  assert.equal(await heading("قسائمي").count(), 0, "no «قسائمي» heading under the tab of that name");
  await pause(300);
  await snap("08-rewards-vouchers");
  // «استبدالاتي»: the journey of a request in preparation, numbered, then back to the same list.
  await tab("استبدالاتي").click();
  await page.getByRole("button", { name: "تفاصيل الجائزة سيروم فيتامين سي", exact: true }).waitFor();
  await snap("09-rewards-claims");
  await page.getByRole("button", { name: "تفاصيل الجائزة سيروم فيتامين سي", exact: true }).click();
  await page.getByText("رحلة جائزتكِ #42", { exact: true }).waitFor();
  await page.getByLabel(/^2\. قيد التجهيز، تمّت/).waitFor();
  await page.getByLabel(/^3\. مع الكابتن$/).waitFor();
  await pause(400);
  await snap("10-claim-journey");
  await button("تم").click();
  await page.getByText("رحلة جائزتكِ #42", { exact: true }).waitFor({ state: "hidden" });
  assert.ok(await selected("استبدالاتي"), "closing the journey keeps «استبدالاتي»");
  // The history, by Damascus day; a redeemed row opens its journey and closes back to the history.
  await tab("السجل").click();
  await page.getByText("نقاط مضافة من الإدارة", { exact: true }).waitFor();
  await page.getByRole("heading", { name: "اليوم", exact: true }).waitFor();
  await snap("11-rewards-history");
  await page.getByRole("button", { name: /حقيبة عرض المنتجات/ }).first().click();
  await page.getByText("رحلة جائزتكِ #43", { exact: true }).waitFor();
  await button("تم").click();
  await page.getByText("رحلة جائزتكِ #43", { exact: true }).waitFor({ state: "hidden" });
  assert.ok(await selected("السجل"), "back on the history");
  await noHorizontalOverflow("history");

  // 5. Remembered: «مكافآتي» › «السجل», the last place she chose. Back lands where she came from («حسابي»).
  await back();
  assert.equal(await tab("حسابي").getAttribute("aria-selected"), "true", "Back returns to «حسابي»");
  await openFromAccount();
  await page.getByText("نقاط مضافة من الإدارة", { exact: true }).waitFor({ timeout: 15000 });
  assert.deepEqual(await selectedTabs(), ["مكافآتي", "السجل"], "the remembered section opens");
  await back();

  // 6. A notice in the notification centre wins over the remembered place: «استبدالاتي» with request #42 open.
  await tab("الرئيسية").click();
  await page.getByRole("button", { name: /^الإشعارات/ }).click();
  await page.getByRole("button", { name: /تحديث جائزتك #42.*فتح التفاصيل/ }).click();
  await page.getByText("رحلة جائزتكِ #42", { exact: true }).waitFor({ timeout: 15000 });
  assert.deepEqual(await selectedTabs(), ["مكافآتي", "استبدالاتي"], "the notice opens «استبدالاتي»");
  await pause(400);
  await snap("12-notice-claim");
  await button("تم").click();
  // Back returns to where she came from: the notification centre.
  await back();
  await page.getByRole("button", { name: /حصلتِ على قسيمة.*فتح التفاصيل/ }).waitFor();
  // A voucher notice: «قسائمي».
  await page.getByRole("button", { name: /حصلتِ على قسيمة.*فتح التفاصيل/ }).click();
  await page.getByText("قسيمتان جاهزتان للاستخدام", { exact: true }).waitFor({ timeout: 15000 });
  // The outgoing Plus screen can still contain its selected tabs during the exit animation.
  await page.locator('[role="tab"][aria-label="استبدالاتي"][aria-selected="true"]').waitFor({ state: "detached", timeout: 2000 });
  assert.deepEqual(await selectedTabs(), ["مكافآتي", "قسائمي"]);
  await back();
  await button("إغلاق مركز الإشعارات").click();
  await page.getByRole("heading", { name: "الإشعارات", exact: true }).waitFor({ state: "hidden" });
  // A destination is shown, never remembered: «حسابي» still opens the history.
  await openFromAccount();
  await page.getByText("نقاط مضافة من الإدارة", { exact: true }).waitFor({ timeout: 15000 });
  assert.deepEqual(await selectedTabs(), ["مكافآتي", "السجل"], "a destination did not replace her own choice");
  await back();

  // 7. The tier push: «محترفة» reached. The link opens «مكافآتي» › «مستواي» and celebrates once; a new visit does not.
  fixture.club.level_points = 1600;
  fixture.club.tier_up = { id: 7, tier_id: 3, at: new Date().toISOString() };
  // Every frame from the page's load, the position of Plus's scroll: the celebration brings the level card (below the
  // fold) into view, scrolling over several frames, or in one jump with reduced motion.
  await page.addInitScript(() => {
    window.__scrollLog = [];
    const tick = () => {
      let y = null;
      for (let e = document.querySelector('[data-testid^="plus-tab-"]'); e; e = e.parentElement) {
        const o = getComputedStyle(e).overflowY;
        if ((o === "auto" || o === "scroll") && e.scrollHeight > e.clientHeight) { y = e.scrollTop; break; }
      }
      if (y != null) window.__scrollLog.push(y);
      if (!document.querySelector('[data-testid="tier-celebration"]') || window.__scrollLog.length < 2) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await page.goto(base + "/?club=goals&celebrate=3&notification=1");
  await arrive(tab("مستواي"));
  await celebration.waitFor({ timeout: 15000 });
  const reveal = await page.evaluate(() => window.__scrollLog.filter((y, i, a) => i === 0 || Math.abs(y - a[i - 1]) > 1).map(Math.round));
  const landedAt = reveal[reveal.length - 1] ?? 0;
  if (landedAt > 40) {
    if (reduced) assert.ok(reveal.length <= 3, `reduced motion jumps to the level card (${reveal.join(" → ")})`);
    else assert.ok(reveal.length >= 4, `the page scrolls to the level card over several frames (${reveal.join(" → ")})`);
  }
  console.log(`plus-review: celebration scroll to the level card ${reveal.join(" → ")}`);
  assert.deepEqual(await selectedTabs(), ["مكافآتي", "مستواي"], "the celebration lands on «مستواي»");
  await celebration.getByRole("heading", { name: "محترفة", exact: true }).waitFor();
  await celebration.getByText("أزهر مستوى جديد", { exact: true }).waitFor();
  // The membership card stays quiet while the page scrolls to the level card: the upgrade (or the session's scene) plays
  // in the level card, never in a badge that is scrolling away.
  const plays = (id) => page.evaluate((s) => Number(document.querySelector(`[data-testid="${s}"]`)?.getAttribute("data-rank-plays") ?? -1), id);
  assert.equal(await plays("rank-badge-hero"), 0, "the membership card's badge did not play during the celebration's scroll");
  await snap("13-celebration");
  await celebration.getByRole("button", { name: "متابعة", exact: true }).click();
  await celebration.waitFor({ state: "detached", timeout: 5000 });
  assert.ok(await selected("مستواي"), "she stays on «مستواي»");
  await back();
  await openFromAccount();
  await page.waitForTimeout(3500);
  assert.equal(await celebration.count(), 0, "celebrated once: a new visit does not celebrate again");
  assert.deepEqual(await selectedTabs(), ["مكافآتي", "السجل"], "and the push did not replace her own choice");
  await back();

  // 8. Hidden amounts: no amount anywhere in Plus, in what is shown or read out (a cash reward's own name included).
  const amountsShown = () => page.evaluate(() => {
    const visible = (e) => !!(e.offsetWidth || e.offsetHeight || e.getClientRects().length) && getComputedStyle(e).visibility !== "hidden";
    const labels = [...document.querySelectorAll("[aria-label]")].filter(visible).map((e) => e.getAttribute("aria-label"));
    return [document.body.innerText, ...labels].filter((t) => /25,000|10,000|٢٥٬٠٠٠/.test(t)).map((t) => t.slice(0, 80));
  });
  await tab("حسابي").click();
  await page.getByRole("switch", { name: "إخفاء المبالغ والأرباح", exact: true }).click();
  await button("NatureCare Plus").click();
  await tab("المتجر").click();
  await page.getByRole("button", { name: /^رصيد للمحفظة،/ }).click();
  await page.getByText("المبلغ المضاف لمحفظتكِ", { exact: true }).waitFor();
  assert.equal(await page.getByText("•••• ل.س", { exact: true }).count() >= 1, true, "the cash amount is masked, spelt as everywhere");
  assert.deepEqual(await amountsShown(), [], "no amount in the sheet, the store or their labels");
  await snap("14-hidden-amounts");
  await button("إغلاق").click();
  for (const name of ["استبدالاتي", "السجل"]) {
    await tab(name).click();
    await page.waitForTimeout(250);
    assert.deepEqual(await amountsShown(), [], `no amount in «${name}» (a cash request's name included)`);
  }
  await back();
  await page.getByRole("switch", { name: "إخفاء المبالغ والأرباح", exact: true }).click();

  // 9. Rapid taps across the three tabs (interruption): the last tap wins, one tab's content only, nothing left behind.
  await button("NatureCare Plus").click();
  await page.getByTestId("plus-mark").waitFor();
  for (const name of ["استثماري", "الأهداف", "مكافآتي", "استثماري", "الأهداف", "مكافآتي", "الأهداف"]) await tab(name).click({ delay: 0 });
  await page.waitForTimeout(500);
  assert.equal((await selectedTabs())[0], "الأهداف", "the last tap wins");
  await page.getByTestId("goals-intro").waitFor();
  assert.equal(await page.getByTestId("invest-intro").count(), 0, "no tab left behind");
  assert.equal(await pointsShortcut.count(), 0, "one tab's content at a time");
  await snap("15-rapid-taps-settled");

  // 10. Redeem: the form says what is missing; the answer is slow (no success before it), then lost (checked again with
  //     the same id, never charged twice); a keyboard covering half the screen leaves the field and the action in view.
  await tab("مكافآتي").click();
  await tab("المتجر").click();
  fixture.redeemMode = "slow-fail";
  await page.getByRole("button", { name: /^مجموعة العناية الفاخرة/ }).click();
  await page.getByText("مكافأتكِ", { exact: true }).waitFor();
  await button("اختاري المحافظة").click();
  await button("دمشق").click();
  await page.getByRole("radio", { name: "المزة", exact: true }).click();
  await heading("أين يصل الطلب؟").waitFor({ state: "detached" });
  await page.getByRole("textbox", { name: "ملاحظة الطلب (اختياري)", exact: true }).fill("الاتصال قبل الوصول");
  await page.waitForFunction(() => document.querySelector('input[aria-label="رقم التواصل"]')?.value === "0912345678", null, { timeout: 5000 })
    .catch(() => assert.fail("her own number is prefilled, like her name"));
  await button("أكملي بيانات الاستلام").click();
  await page.getByText("اكتبي عنواناً واضحاً للاستلام (5 أحرف على الأقل).", { exact: true }).waitFor();
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("aria-label")), "عنوان استلام الجائزة", "the first field to complete takes the focus");
  await snap("16-redeem-incomplete");
  // The browser has no soft keyboard: the window shrinks as Android does (adjustResize) with the field focused. (A phone
  // in landscape has no room for both with the keyboard up; that check needs a portrait screen.)
  const full = page.viewportSize();
  if (full.height >= 600) {
    const shortH = Math.round(full.height * 0.55);
    await page.setViewportSize({ width: full.width, height: shortH });
    await page.waitForTimeout(500);
    // Focusing the field again (as the keyboard opening does on the phone) asks the sheet to reveal the whole field.
    const address = page.getByRole("textbox", { name: "عنوان استلام الجائزة", exact: true });
    await address.blur();
    await address.focus();
    await page.waitForTimeout(900);
    const fieldBox = await page.getByRole("textbox", { name: "عنوان استلام الجائزة", exact: true }).boundingBox();
    const actionBox = await button("أكملي بيانات الاستلام").boundingBox();
    assert.ok(fieldBox && fieldBox.y >= 0 && fieldBox.y + fieldBox.height <= shortH + 1, `the focused field stays in view over the keyboard (${JSON.stringify(fieldBox)})`);
    assert.ok(actionBox && actionBox.y + actionBox.height <= shortH + 1, `the action stays in view over the keyboard (${JSON.stringify(actionBox)})`);
    assert.ok(fieldBox.y + fieldBox.height <= actionBox.y + 1, "the pinned action never covers the field");
    // The error line too, a margin (space.md) above the footer that sits on the keyboard.
    const errorBox = await page.getByText("اكتبي عنواناً واضحاً للاستلام (5 أحرف على الأقل).", { exact: true }).boundingBox();
    const footerBox = await page.getByTestId("sheet-footer").boundingBox();
    assert.ok(errorBox && footerBox && errorBox.y + errorBox.height <= footerBox.y - 12 + 1,
      `the field's error line stays above the footer (${JSON.stringify(errorBox)} vs footer at ${footerBox && Math.round(footerBox.y)})`);
    await snap("17-redeem-keyboard");
  }
  await page.getByRole("textbox", { name: "عنوان استلام الجائزة", exact: true }).fill("المزة، بجانب الحديقة، بناء 5");
  await page.setViewportSize(full);
  await page.waitForTimeout(300);
  const before = fixture.club.available;
  await button("تأكيد الاستبدال").click();
  await page.waitForTimeout(1000);
  assert.equal(await page.getByText(/سُجّل الاستبدال بنجاح/).count(), 0, "no success before the server's reply");
  assert.equal(await page.getByText("مكافأتكِ", { exact: true }).count(), 1, "the sheet waits with her draft");
  await snap("18-redeem-waiting");
  await button("التحقق من الاستبدال السابق").waitFor({ timeout: 8000 });
  assert.equal(await page.getByText(/سُجّل الاستبدال بنجاح/).count(), 0, "a lost answer is not a success");
  assert.equal(fixture.club.available, before, "nothing was charged");
  await snap("19-redeem-lost");
  fixture.redeemMode = "ok";
  await button("التحقق من الاستبدال السابق").click();
  await button("تأكيد إعادة إرسال الاستبدال").waitFor();
  assert.equal(fixture.redeems.length, 1, "a status check did not send a second redemption");
  assert.equal(fixture.club.available, before);
  await button("تأكيد إعادة إرسال الاستبدال").click();
  await page.getByText("رحلة جائزتكِ #44", { exact: true }).waitFor({ timeout: 10000 });
  assert.equal(fixture.redeems.length, 2);
  assert.equal(fixture.redeems[0].p_claim, fixture.redeems[1].p_claim, "an explicitly confirmed retry keeps the same redeem id");
  assert.equal(fixture.club.available, before - 120, "charged once");
  await snap("20-redeem-confirmed");
  await button("تم").click();
  assert.deepEqual(await selectedTabs(), ["مكافآتي", "استبدالاتي"], "the confirmed redeem lands on «استبدالاتي»");
  await back();

  // 11. A tier up while the notification centre covers Plus: nothing celebrates under it; once it closes, the celebration
  //     comes on «مكافآتي» › «مستواي».
  fixture.club.level_points = 3100;
  fixture.club.tier_up = { id: 9, tier_id: 4, at: new Date().toISOString() };
  fixture.delay = 1500;
  await startFrames();
  await button("NatureCare Plus").click();
  await page.getByTestId("plus-mark").waitFor();
  // A notification tap opening the notification centre over Plus (the browser stand-in for a phone's tap, push.ts).
  await page.evaluate(() => dispatchEvent(new CustomEvent("naturecare:notification-tap", { detail: { url: "/marketer.html?notification=1" } })));
  await page.getByRole("heading", { name: "الإشعارات", exact: true }).waitFor();
  await page.waitForTimeout(4500);
  assert.equal(await celebration.count(), 0, "no celebration under the notification centre");
  await snap("21-celebration-waits-under-centre");
  fixture.delay = 0;
  await startFrames();
  await button("إغلاق مركز الإشعارات").click();
  await page.getByRole("heading", { name: "الإشعارات", exact: true }).waitFor({ state: "hidden" });
  await celebration.waitFor({ timeout: 15000 });
  await page.waitForTimeout(150);
  const closing = await stopFrames();
  const opened = closing.findIndex((f) => f.popup);
  const untilPopup = closing.slice(0, opened < 0 ? closing.length : opened).filter((f) => f.mainTab || f.heroTier);
  const strays = untilPopup.filter((f) => (f.mainTab && f.mainTab !== "مكافآتي") || /سفيرة/.test(f.heroTier || ""));
  assert.deepEqual(strays.map((f) => `${f.mainTab}|${f.heroTier}`), [], `no frame before the popup shows another tab or the new tier in the header (${untilPopup.length} frames)`);
  console.log(`plus-review: ${untilPopup.length} frames from the centre closing to the popup, all on «مكافآتي» with the celebrated tier`);
  const scrolls = closing.map((f) => f.scroll).filter((y) => y != null);
  // The scroll positions in order, each kept for one or more frames: a smooth scroll passes through many, a jump through
  // a few (the new tab's top, then the level card).
  const positions = scrolls.filter((y, i) => i === 0 || Math.abs(y - scrolls[i - 1]) > 1);
  if (reduced) assert.ok(positions.length <= 4, `reduced motion jumps to the level card (${positions.join(" → ")})`);
  console.log(`plus-review: scroll to the level card through ${positions.length} positions (reduced: ${reduced})`);
  assert.ok(await selected("مستواي"), "it comes on «مستواي» once the centre closed");
  await celebration.getByRole("heading", { name: "سفيرة NatureCare", exact: true }).waitFor();
  await snap("22-celebration-after-centre");
  await celebration.getByRole("button", { name: "متابعة", exact: true }).click();
  await celebration.waitFor({ state: "detached", timeout: 5000 });

  await runWheelReview({ page, fixture, snap });
  await back();
  console.log("plus-review: passed at", tag, `(${w}×${h})`);
}

async function runWheelReview({ page, fixture, snap }) {
  // 12. An active wheel: the client never chooses a prize. It verifies a lost reply using its saved draw request,
  //     even across closing the detail sheet, and displays the authoritative balance on its return.
  const wheelShortcut = page.getByTestId("rewards-shortcut-wheel");
  await page.getByRole("tab", { name: "الأهداف", exact: true }).click();
  await page.getByRole("tab", { name: "مكافآتي", exact: true }).click();
  await page.getByTestId("rewards-shortcuts").waitFor();
  assert.equal(await wheelShortcut.count(), 0, "an inactive wheel has no shortcut");
  // Switching tabs keeps the current summaries. After the server opens the wheel,
  // refresh explicitly on desktop or simulate returning to the app on touch screens.
  fixture.wheelActive = true;
  const refreshBar = page.getByTestId("web-refresh-bar");
  if (await refreshBar.isVisible()) await refreshBar.getByRole("button", { name: "تحديث", exact: true }).click();
  else await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await wheelShortcut.waitFor({ state: "visible", timeout: 10000 });
  const wheelSheet = page.getByRole("dialog", { name: "قرص الجوائز", exact: true });
  const pointsBefore = fixture.club.available;
  const cashBefore = fixture.wallet?.balance;
  const { kind, label, value } = fixture.wheelPrize;
  const balance = () => kind === "cash" ? fixture.wallet.balance : fixture.club.available;
  const wheelBalance = kind === "cash" ? cashBefore : pointsBefore;
  await wheelShortcut.click();
  const drawButton = wheelSheet.getByRole("button", { name: "دوّري القرص", exact: true });
  const retryDraw = wheelSheet.getByRole("button", { name: "التحقق من التدوير السابق", exact: true });
  await wheelSheet.getByText("حملة نقاط العناية", { exact: true }).waitFor();
  // A complete Arabic run must reach the platform text shaper, including Android's native Text.
  // SVG's per-glyph outline path distorted these labels on the owner's phone.
  for (const label of ["رصيد", "نقاط"]) {
    const dialLabel = wheelSheet.getByTestId("reward-wheel-dial").getByText(label, { exact: true });
    await dialLabel.waitFor();
    assert.equal(await dialLabel.evaluate((element) => element.namespaceURI), "http://www.w3.org/1999/xhtml");
    assert.equal(await dialLabel.evaluate((element) => getComputedStyle(element).direction), "rtl");
  }
  await snap("22-wheel-arabic-label");
  await drawButton.click();
  await wheelSheet.getByText(/^تعذّر تأكيد التدوير\./).waitFor();
  await retryDraw.waitFor();
  assert.equal(await wheelSheet.getByTestId("reward-wheel-result").count(), 0, "the lost response did not confirm a win in the app");
  assert.equal(balance(), wheelBalance + value, "the server had already posted the prize");
  await wheelSheet.getByRole("button", { name: "إغلاق", exact: true }).click();
  await wheelSheet.waitFor({ state: "hidden" });
  await wheelShortcut.click();
  await retryDraw.click();
  const result = page.getByTestId("reward-wheel-result");
  const win = page.getByTestId("reward-wheel-celebration");
  await win.getByRole("heading", { name: "مبروك، وصلت جائزتكِ!", exact: true }).waitFor();
  assert.equal(fixture.wheelRequests.length, 2);
  assert.deepEqual(fixture.wheelRequests[1], fixture.wheelRequests[0]);
  assert.equal(fixture.wheelRequests[0].p_request, fixture.wheelRequest, "the client uses the request issued by the server, not a local random id");
  await win.getByText(kind === "cash" ? "أُضيفت الجائزة إلى رصيدكِ المالي." : "أُضيفت الجائزة إلى رصيد نقاطكِ.", { exact: true }).waitFor();
  // The generic cash label has no value in it: the popup must display the actual amount too.
  await win.getByText(new RegExp(value.toLocaleString("en-US").replace(/,/g, "[,٬]"))).waitFor();
  await win.getByRole("button", { name: "الرجوع إلى القرص", exact: true }).waitFor();
  const viewport = page.viewportSize();
  if (viewport.width > viewport.height) {
    const receipt = win.getByText(kind === "cash" ? "أُضيفت الجائزة إلى رصيدكِ المالي." : "أُضيفت الجائزة إلى رصيد نقاطكِ.", { exact: true });
    await receipt.scrollIntoViewIfNeeded();
    const bounds = await receipt.boundingBox();
    assert.ok(bounds && bounds.y >= 0 && bounds.y + bounds.height <= viewport.height, "landscape body scroll exposes the complete receipt text");
  }
  for (const target of [win, win.getByTestId("reward-wheel-open-prize"), win.getByTestId("reward-wheel-back")]) {
    const bounds = await target.boundingBox();
    assert.ok(bounds && bounds.x >= -1 && bounds.y >= -1 && bounds.x + bounds.width <= viewport.width + 1 && bounds.y + bounds.height <= viewport.height + 1,
      "the celebration and both actions fit the viewport, including landscape and large text");
  }
  await snap("23-wheel-confirmed-without-double-credit");
  if (kind === "cash") {
    // Exercise the popup's actual onHidden → close wheel → protected openWallet chain.
    await win.getByTestId("reward-wheel-open-prize").click();
  } else {
    await win.getByTestId("reward-wheel-back").click();
    await win.waitFor({ state: "detached" });
    await page.waitForTimeout(350);
    assert.equal(await page.getByTestId("reward-wheel-celebration").count(), 0, "returning to the wheel does not replay its popup");
    assert.equal(fixture.wheelRequests.length, 2, "Back never requests a new spin");
    await result.getByText("جائزتكِ", { exact: true }).waitFor();
    await result.getByText(label, { exact: true }).waitFor();
    await wheelSheet.getByRole("button", { name: "لا توجد دورات متاحة", exact: true }).waitFor();
    await result.getByRole("button", { name: "معاينة رصيد النقاط", exact: true }).click();
  }
  await win.waitFor({ state: "detached" });
  await wheelSheet.waitFor({ state: "hidden" });
  if (kind === "cash") {
    await page.getByRole("heading", { name: "كشف الحركات", exact: true }).waitFor();
    await page.getByText("رصيدك المتاح", { exact: true }).waitFor();
    await page.getByRole("button", { name: "مكافأة من الإدارة", exact: true }).first().waitFor();
    await page.getByLabel(`${(wheelBalance + value).toLocaleString("en-US")} ل.س`, { exact: true }).waitFor();
    assert.ok(fixture.walletReads > 0, "the wallet loaded its real statement contract");
    assert.equal(fixture.wallet.entries.filter((entry) => entry.reason === "جائزة قرص NatureCare").length, 1);
    assert.equal(fixture.club.available, pointsBefore, "cash never increases points");
    await snap("24-wheel-cash-wallet");
    await page.getByRole("button", { name: "رجوع", exact: true }).click();
    await page.getByTestId("plus-mark").waitFor();
  } else {
    const wonPointsSheet = page.getByRole("dialog", { name: "رصيد النقاط", exact: true });
    await wonPointsSheet.getByLabel(`نقاطكِ المتاحة للاستبدال ${wheelBalance + value} نقطة`, { exact: true }).waitFor();
    await wonPointsSheet.getByRole("button", { name: "إغلاق", exact: true }).click();
    await wonPointsSheet.waitFor({ state: "hidden" });
    await page.getByRole("button", { name: `نقاطكِ المتاحة للاستبدال ${wheelBalance + value} نقطة`, exact: true }).waitFor();
    assert.equal(fixture.wallet?.balance, cashBefore, "points never increase money");
  }
  assert.equal(balance(), wheelBalance + value, "recovery does not post another prize");
  await wheelShortcut.click();
  await wheelSheet.getByTestId("reward-wheel-result").waitFor();
  assert.equal(await page.getByTestId("reward-wheel-celebration").count(), 0, "reopening the last result never replays the win");
  assert.equal(fixture.wheelRequests.length, 2, "navigation never sends another spin");
  await wheelSheet.getByRole("button", { name: "إغلاق", exact: true }).click();
  await wheelSheet.waitFor({ state: "hidden" });
}

module.exports = { createPlusFixture, runPlusReview };
