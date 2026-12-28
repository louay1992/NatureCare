import { designStudio } from "./console-design-studio.js";
import { readPrize, changePrize, prizeProblem } from "./console-prize-config.js";
// مركز NatureCare Plus (formerly «مركز نادي NatureCare»): the console page for the marketers' points club, now part of
// NatureCare Plus. It owns its state and DOM, survives the console's page repaints
// (mount() re-attaches the same element), and keeps every server call in console-club-api.js.
import { escapeHTML as E, number as N, money, clock, longDateTime, counted, ago, span, matches } from "./console-model.js";
import { icon } from "./console-views.js";
import { damascusInput, damascusTime } from "./console-sales-programme.js";
import { createGoalWizard } from "./console-goal-wizard.js";
import { clubApi, missingFunction } from "./console-club-api.js";
import { createMonthlyActivity } from "./console-monthly-activity.js";
import { pageTarget, pagerFocus, restorePagerFocus, pagerSpots, settlePagers, revealPaged } from "./console-pager.js";
import * as V from "./console-club-views.js";
import { arabicError, rawText } from "./console-errors.js";
import { createLeaveGuard, working } from "./console-feedback.js";

const DAY = 864e5, SECTION_KEY = "naturecare-club-section";
const uuid = () => crypto.randomUUID();
const reduced = () => document.documentElement.dataset.motion === "reduced" || matchMedia("(prefers-reduced-motion: reduce)").matches;
const wait = (ms) => new Promise((r) => setTimeout(r, reduced() ? 0 : ms));
const byOrder = (a, b) => (a.sort_order ?? 1e9) - (b.sort_order ?? 1e9) || String(a.name ?? "").localeCompare(String(b.name ?? ""), "ar");
const SECTION_IDS = V.SECTIONS.map((s) => s[0]);
const FOCUSABLE = 'button:not([disabled]),[href],input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),summary,[tabindex]:not([tabindex="-1"])';
const emptyWheelPrize = (role = "regular") => ({ kind: "points", label: "", value: "", quantity: "", points_days: "30", role, unit_cost: "" });

function rememberedSection() { try { const s = localStorage.getItem(SECTION_KEY); return SECTION_IDS.includes(s) ? s : "overview"; } catch { return "overview"; } }

export function createClubCentre({ backend, notify = () => {}, data = () => ({}), canManageRewardWheels = () => false, verifyOwner = async () => false, section = "", setDirty = () => {}, setBusy = () => {}, ask: question, leaveGuard = createLeaveGuard(), kept = () => ({}) }) {
  const api = clubApi(backend);
  function drawOptions() {
    return {
      api, canManage: canManageRewardWheels, verifyOwner, ask, busy, toast, show, data,
      upload: (file) => backend.uploadMedia(file, { side: 640 }),
    };
  }
  const studio = designStudio({ backend, api, data, verifyOwner, ask: question });
  const st = {
    section: SECTION_IDS.includes(section) ? section : section === "goal-wizard" ? "goals" : rememberedSection(),
    programme: null, settings: null, rewards: [], goals: [], cards: [], tiers: [], campaigns: [], leaders: [],
    core: "idle", coreError: "", refreshing: false, settled: null, deviceFilter: "", ...kept("devices"),
    store: { filter: "all", query: "", ...kept("store"), animate: true },
    claimsView: { stage: "open", query: "", ...kept("claims"), open: null }, attentionKind: "", goalVouchers: null, goalPage: null,
    vouchersView: { query: "", status: "", source: "", ...kept("vouchers"), offset: 0, total: 0, rows: [], metrics: {}, state: "idle", error: "", fallback: false },
    membersView: { query: "", team: "", ...kept("members"), offset: 0, total: 0, rows: [], state: "idle", error: "" },
    member: null, issue: null, offer: null, campaign: null, wizard: null, wizardGoal: null, drawer: null,
    wheelDraft: null, wheelBoard: null, wheels: { status: "idle", error: "", rows: [] },
  };
  let mounted = false, saving = false, drawerDirty = false, returnFocus = null, startWizard = section === "goal-wizard", settleTimer = 0, memberRequest = 0, voucherRequest = 0, issueRequest = 0;
  const timers = {};

  const root = document.createElement("div");
  root.className = "club";
  // The page's name is the NatureCare Plus mark: the console's own logo (leaf mark and wordmark) with «Plus» smaller above
  // the wordmark. Screen readers hear «مركز NatureCare Plus»; the drawn lockup is hidden from them.
  root.innerHTML = `<header class="club-hero"><div class="grow"><h1 class="plus-heading" title="النقاط والمتجر والاستبدال والقسائم والمسوّقات، في مساحة واحدة"><span class="sr-only">NatureCare Plus</span><span class="plus-lockup is-entering" data-plus-mark aria-hidden="true"><span class="brand-mark">${icon("leaf")}</span><span class="plus-word" dir="ltr"><small>Plus</small><b>NatureCare</b></span></span></h1><p>مركز الإدارة: النقاط والمتجر والاستبدال والقسائم والمسوّقات.</p></div>
    <div class="club-hero-actions"><span class="club-sync" data-club-sync role="status"></span><button type="button" class="button secondary icon-button" data-club-act="refresh" aria-label="تحديث بيانات NatureCare Plus">${icon("arrows-clockwise")}<span>تحديث</span></button><button type="button" class="button primary" data-club-act="issue">${icon("ticket")}<span>إصدار قسيمة</span></button></div></header>
    <nav class="club-nav" aria-label="أقسام NatureCare Plus"><div class="club-nav-track" data-club-nav></div><div data-club-nav-menu></div></nav>
    <div class="club-loading-line" data-club-line hidden></div>
    <div class="club-body" data-club-body tabindex="-1"></div>`;
  const overlay = document.createElement("div");
  overlay.className = "club-overlays";
  overlay.innerHTML = `<dialog class="club-drawer" data-club-drawer aria-labelledby="club-drawer-title"></dialog><dialog class="club-confirm" data-club-confirm aria-labelledby="club-confirm-title"></dialog>`;
  const $ = (sel) => root.querySelector(sel);
  const body = $("[data-club-body]"), navTrack = $("[data-club-nav]");
  const drawer = overlay.querySelector("[data-club-drawer]"), confirmBox = overlay.querySelector("[data-club-confirm]");

  // ---------- Feedback ----------
  const toast = (message, kind = "success") => notify(message, { kind });
  function settle(id) { st.settled = id; clearTimeout(settleTimer); settleTimer = setTimeout(() => { st.settled = null; root.querySelectorAll(".is-settled").forEach((el) => el.classList.remove("is-settled")); }, 1800); }
  let giveBack = null;
  function busy(on, button, label = button?.type === "submit" ? "جارٍ الحفظ…" : "جارٍ التنفيذ…") {
    saving = on; setBusy(on); giveBack?.();
    giveBack = on ? working(button, label) : null;
  }
  function formError(form, message) {
    const box = form?.querySelector("[data-form-error]");
    if (box) { box.textContent = message; box.hidden = false; box.scrollIntoView?.({ block: "nearest" }); }
    else toast(message, "error");
  }
  const MESSAGES = (el) => {
    const v = el.validity;
    if (v.valueMissing) return "هذا الحقل مطلوب.";
    if (v.rangeUnderflow) return `الإدخال ${N(el.min)} أو أكثر.`;
    if (v.rangeOverflow) return `الإدخال ${N(el.max)} أو أقل.`;
    if (v.typeMismatch || v.patternMismatch) return el.type === "url" ? "يلزم إدخال رابط يبدأ بـ https://" : "يلزم مراجعة صيغة هذا الحقل.";
    if (v.tooShort) return `الكتابة ${counted(el.minLength, "حرف", "", { after: true })} على الأقل.`;
    if (v.stepMismatch || v.badInput) return "يلزم إدخال رقم صالح.";
    return el.validationMessage;
  };
  function validate(form) {
    form.querySelectorAll(".club-field-error:not([data-adjust-over])").forEach((x) => x.remove());
    form.querySelectorAll("[aria-invalid]").forEach((x) => x.removeAttribute("aria-invalid"));
    const bad = [...form.elements].filter((el) => el.willValidate && !el.closest("[hidden]") && !el.checkValidity());
    for (const el of bad) {
      const note = document.createElement("small"); note.className = "club-field-error"; note.setAttribute("aria-hidden", "true"); note.id = `err-${uuid()}`; note.textContent = MESSAGES(el);
      el.setAttribute("aria-invalid", "true"); el.setAttribute("aria-describedby", note.id); (el.closest(".field") ?? el.parentElement).append(note);
    }
    bad[0]?.focus();
    return !bad.length;
  }
  function fieldError(form, name, message) {
    const el = form.elements.namedItem(name);
    if (!el || el instanceof RadioNodeList) return formError(form, message);
    const note = document.createElement("small"); note.className = "club-field-error"; note.setAttribute("aria-hidden", "true"); note.id = `err-${uuid()}`; note.textContent = message;
    el.setAttribute("aria-invalid", "true"); el.setAttribute("aria-describedby", note.id); (el.closest(".field") ?? el.parentElement).append(note); el.focus();
  }

  // ---------- Dialogs ----------
  function trap(dialog, event) {
    if (event.key !== "Tab") return;
    const items = [...dialog.querySelectorAll(FOCUSABLE)].filter((el) => el.offsetParent !== null || el === document.activeElement);
    if (!items.length) return;
    const first = items[0], last = items.at(-1);
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  }
  function focusInto(dialog) {
    const target = dialog.querySelector("[autofocus]") ?? dialog.querySelector(".club-drawer-body " + FOCUSABLE.split(",").join(",.club-drawer-body ")) ?? dialog.querySelector(FOCUSABLE);
    target?.focus({ preventScroll: true });
  }
  function openDrawer(kind, opener = document.activeElement) {
    st.drawer = kind; drawerDirty = false;
    drawer.dataset.kind = kind;
    paintDrawer();
    if (!drawer.open) { returnFocus = opener; drawer.classList.remove("is-leaving"); drawer.showModal(); }
    focusInto(drawer);
  }
  async function closeDrawer(force = false) {
    if (!drawer.open) return;
    if (saving && !force) return;
    if (drawerDirty && !force && !(await ask({ title: "تجاهل التعديلات؟", text: "لم تُحفظ تعديلاتك في هذه اللوحة بعد.", confirm: "تجاهل التعديلات", tone: "amber" }))) return;
    drawer.classList.add("is-leaving");
    await wait(170);
    drawer.close(); drawer.classList.remove("is-leaving");
    if (st.drawer === "member") st.member = null;
    if (st.drawer === "reward-wheel") st.wheelDraft = null;
    if (st.drawer === "wheel-board") { st.wheelBoard = null; drawer.replaceChildren(); }
    if (st.drawer === "monthly-activity") monthly.reset();
    st.drawer = null; drawerDirty = false; setDirty(false);
    const back = returnFocus?.isConnected ? returnFocus : root.querySelector(`[data-id="${CSS.escape(returnFocus?.dataset?.id ?? "")}"]`) ?? body;
    back?.focus?.({ preventScroll: true }); returnFocus = null;
  }
  function paintDrawer({ keepFocus = false, resetScroll = false } = {}) {
    if (!st.drawer) return;
    const active = document.activeElement, key = keepFocus && drawer.contains(active) ? focusKey(active) : null;
    const pos = key && "selectionStart" in active ? [active.selectionStart, active.selectionEnd] : null;
    const scroll = resetScroll ? 0 : drawer.querySelector(".club-drawer-body")?.scrollTop ?? 0;
    const d = data();
    if (st.drawer === "offer") drawer.innerHTML = V.offerForm({...st.offer,voucher_provinces:(data().provinces??[]).map(p=>[p.id,p.name])}, [["", "—"], ...(d.products ?? []).filter((p) => p.active !== false).map((p) => [p.id, p.name])]);
    else if (st.drawer === "campaign") drawer.innerHTML = V.campaignForm(st.campaign, [["", "—"], ...(d.products ?? []).filter((p) => p.active !== false).map((p) => [p.id, p.name])], [["", "—"], ...(st.programme?.collections ?? []).map((c) => [c.id, c.name])], [["", "كل الفرق"], ...teams()]);
    else if (st.drawer === "reward-wheel") drawer.innerHTML = V.rewardWheelForm(st.wheelDraft, wheelProducts(), wheelGoals(), (data().provinces ?? []).filter((p) => p.active !== false).map((p) => [p.id, p.name]));
    else if (st.drawer === "wheel-board") drawer.innerHTML = V.wheelLeaderboard(st.wheelBoard);
    else if (st.drawer === "monthly-activity") drawer.innerHTML = monthly.view();
    else if (st.drawer === "issue") drawer.innerHTML = V.issueForm(st, teams());
    else if (st.drawer === "member") drawer.innerHTML = V.memberDrawer(st);
    for(const editor of drawer.querySelectorAll("[data-prize-editor]"))changePrize(editor.querySelector("select"));
    const scroller = drawer.querySelector(".club-drawer-body"); if (scroller) scroller.scrollTop = scroll;
    if (key) { const el = drawer.querySelector(key); if (el) { el.focus({ preventScroll: true }); if (pos && el.setSelectionRange) try { el.setSelectionRange(...pos); } catch { /* not a text field */ } } }
  }
  const focusKey = (el) => el.dataset.clubAct ? `[data-club-act="${el.dataset.clubAct}"]${el.dataset.id ? `[data-id="${CSS.escape(el.dataset.id)}"]` : ""}` : el.dataset.clubSection ? `[data-club-section="${el.dataset.clubSection}"]` : el.dataset.clubFilter ? `[data-club-filter="${el.dataset.clubFilter}"][data-value="${CSS.escape(el.dataset.value ?? "")}"]` : el.dataset.clubSearch ? `[data-club-search="${el.dataset.clubSearch}"]` : el.name ? (el.type === "radio" || el.type === "checkbox" ? `[name="${el.name}"][value="${CSS.escape(el.value)}"]` : `[name="${el.name}"]`) : null;
  const unguard = leaveGuard.add("club-panel", { scope: "club-panel", dirty: () => drawerDirty, discard() { drawerDirty = false; } });
  leaveGuard.window(drawer, { scope: "club-panel", busy: () => saving, away: () => closeDrawer() });
  drawer.addEventListener("keydown", (e) => trap(drawer, e));
  drawer.addEventListener("click", (e) => { if (e.target === drawer) void closeDrawer(); });

  // A confirmation that names the object and the effect; resolves with the typed reason (and date) or null.
  function ask({ title, text, confirm, cancel = "رجوع", tone = "danger", reason = null, date = null }) {
    return new Promise((resolve) => {
      const opener = document.activeElement;
      confirmBox.innerHTML = `<form method="dialog" class="club-confirm-body" novalidate><span class="round-icon ${tone === "danger" ? "red" : tone}" aria-hidden="true">${icon(tone === "danger" ? "warning-circle" : tone === "amber" ? "note-pencil" : "calendar-blank")}</span><h2 id="club-confirm-title">${E(title)}</h2><p>${E(text)}</p>
        ${date ? `<label class="field"><span>${E(date.label)}</span><input name="date" type="datetime-local" required value="${E(date.value)}"><small class="club-date-preview" data-date-preview aria-live="polite">${E(V.datePreview(date.value))}</small></label>` : ""}
        ${reason ? `<label class="field"><span>${E(reason.label)}</span><textarea name="reason" rows="2" ${reason.required ? 'required minlength="4"' : ""} maxlength="300">${E(reason.value ?? "")}</textarea></label>` : ""}
        <div class="club-confirm-actions"><button type="button" class="button secondary" data-answer="no">${E(cancel)}</button><button type="submit" class="button ${tone === "danger" ? "danger" : "primary"}" data-answer="yes">${E(confirm)}</button></div></form>`;
      const form = confirmBox.querySelector("form");
      const done = (value) => { confirmBox.classList.add("is-leaving"); setTimeout(() => { confirmBox.close(); confirmBox.classList.remove("is-leaving"); opener?.focus?.({ preventScroll: true }); resolve(value); }, reduced() ? 0 : 140); };
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        if (!validate(form)) return;
        let when = null;
        if (date) { try { when = damascusTime(form.elements.date.value); } catch (error) { return fieldError(form, "date", error.message); } if (Date.parse(when) <= Date.now()) return fieldError(form, "date", "يلزم اختيار موعد في المستقبل."); }
        done({ reason: String(form.elements.reason?.value ?? "").trim(), date: when });
      });
      form.querySelector('[data-answer="no"]').addEventListener("click", () => done(null));
      confirmBox.oncancel = (e) => { e.preventDefault(); done(null); };
      confirmBox.onkeydown = (e) => trap(confirmBox, e);
      confirmBox.showModal();
      (form.querySelector("textarea,input") ?? form.querySelector('[data-answer="no"]')).focus();
    });
  }

  // ---------- Loading ----------
  const teams = () => (data().teams ?? []).filter((t) => t.active !== false).map((t) => [t.id, t.name]);
  const wheelProducts = () => (data().products ?? []).filter((p) => p.active !== false).map((p) => [p.id, p.name]);
  const wheelGoals = () => st.goals.filter((g) => g.active !== false).map((g) => [g.id, g.title]);
  async function loadWheelPage(offset) {
    const board = st.wheelBoard;
    if (!board || st.drawer !== "wheel-board" || !drawer.open || board.pending != null || offset == null) return;
    const focus = pagerFocus();
    board.pending = offset;
    board.failed = null;
    paintDrawer();
    if (focus) restorePagerFocus(focus, drawer); else focusInto(drawer);
    try {
      board.page = await api.wheelLeaderboard(board.campaign.id, offset);
    } catch (error) {
      board.failed = offset;
      if (error?.code === "42501" || /غير مسموح|لا يوجد سجل لهذه الحملة|permission denied/i.test(error?.message)) { board.page = null; board.failed = 0; }
    }
    // A closed drawer or another campaign must never receive a late response.
    if (st.wheelBoard !== board || st.drawer !== "wheel-board" || !drawer.open || !root.isConnected) return;
    const spots = pagerSpots(drawer);
    board.pending = null;
    paintDrawer({ resetScroll: board.failed == null });
    if (!reduced()) settlePagers(spots, drawer);
    if (board.failed != null) drawer.querySelector('[role="alert"] button')?.focus();
    else if (focus) restorePagerFocus(focus, drawer);
    else focusInto(drawer);
  }
  async function loadRewardWheels() {
    if (st.wheels.status === "loading") return;
    st.wheels.status = "loading";
    paintSection("reward-wheels");
    try { st.wheels = { status: "ready", rows: await api.rewardWheels(), error: "" }; }
    catch (error) {
      st.wheels = { status: "error", rows: [], error: missingFunction(error) ? "خدمة حملات الجوائز غير متاحة حاليًا." : arabicError(error, "تعذّر تحميل حملات الجوائز.") };
    }
    paintSection("reward-wheels");
  }
  async function reload({ quiet = false } = {}) {
    if (st.core === "loading") return;
    const first = !st.programme;
    st.core = first ? "loading" : "ready"; st.refreshing = !first; st.coreError = "";
    if (first || !quiet) paintChrome();
    if (first) paint();
    try {
      const [programme, settings, rewards, goals, cards] = await Promise.all([api.programme(), api.read("marketer_programme_settings"), api.read("marketer_rewards"), api.read("marketer_sales_goals"), api.read("marketer_home_cards")]);
      Object.assign(st, { programme: programme ?? {}, settings: settings?.[0] ?? {}, rewards: (rewards ?? []).slice().sort(byOrder), goals: goals ?? [], cards: cards ?? [], tiers: programme?.tiers ?? [], campaigns: programme?.campaigns ?? [], leaders: data().salesResults?.rewards ?? [], core: "ready" });
      st.goalPage = programme?.goal_page ? { ...programme.goal_page, rows: programme.goal_results, pending: null, failed: null } : null;
      st.synced = new Date(); st.refreshError = "";
      void loadOverviewVouchers(); st.goalVouchers = null; if (st.section === "goals") void loadGoalVouchers();
    } catch (error) {
      if (first) {
        st.core = "error";
        st.coreError = error?.code === "57014" || /statement timeout/i.test(rawText(error))
          ? "استغرق تحميل ملخّص Plus وقتًا طويلًا." : error?.message || "تعذّر تحميل بيانات NatureCare Plus.";
      }
      else st.refreshError = arabicError(error, "تعذّر التحديث.");
    } finally {
      st.refreshing = false; paintChrome();
      // An unrelated response must not detach a focused input or close the editor.
      if (!st.wizard && st.section !== "design-studio" && st.section !== "plus-draw") paint();
      if (startWizard && st.section === "goals" && st.core === "ready") { startWizard = false; openWizard(null); }
      if (st.section === "vouchers" && st.vouchersView.state === "idle") void loadVouchers();
      if (st.section === "members" && st.membersView.state === "idle") void loadMembers();
      if (st.section === "reward-wheels" && st.core === "ready") void loadRewardWheels();
      if (st.section === "monthly-activities" && st.core === "ready") void monthly.load();
    }
  }
  // The overview counts active vouchers expiring this week and the outstanding fixed value from the vouchers list.
  async function loadOverviewVouchers() {
    try { const r = await api.vouchers({ status: "active", limit: 200 }); st.overviewVouchers = { rows: r.rows, metrics: r.metrics }; }
    catch { st.overviewVouchers = null; }
    if (st.section === "overview" && !st.wizard) paint();
  }
  async function loadGoalVouchers() {
    try { const r = await api.vouchers({ source: "goal", limit: 8 }); st.goalVouchers = { rows: r.rows, metrics: r.metrics, state: "ready" }; }
    catch { const p = st.programme ?? {}; st.goalVouchers = { rows: p.vouchers ?? [], metrics: p.voucher_metrics ?? {}, state: "fallback" }; }
    paintSection("goals");
  }
  async function loadVouchers({ append = false } = {}) {
    const v = st.vouchersView, request = ++voucherRequest;
    if (!append) v.offset = 0;
    v.state = "loading"; v.error = ""; paintSection("vouchers");
    try {
      const result = await api.vouchers({ query: v.query.trim(), status: v.status, source: v.source, offset: append ? v.rows.length : 0, limit: 25 });
      if (request !== voucherRequest) return;
      Object.assign(v, { total: result.total, metrics: result.metrics, rows: append ? [...v.rows, ...result.rows] : result.rows, state: "ready", fallback: false });
    } catch (error) {
      if (request !== voucherRequest) return;
      if (missingFunction(error) && st.programme) {
        // Until the server ships admin_club_vouchers, show the goal vouchers already in the programme, read-only.
        const rows = (st.programme.vouchers ?? []).map((x) => ({ ...x, source: "goal", locked: true })).filter((x) => (!v.status || x.status === v.status) && (!v.source || v.source === "goal") && matches(v.query, x.code, x.marketer));
        Object.assign(v, { rows, total: rows.length, metrics: st.programme.voucher_metrics ?? {}, state: "ready", fallback: true });
      } else Object.assign(v, { state: "error", error: arabicError(error, "تعذّر تحميل القسائم.") });
    }
    paintSection("vouchers");
  }
  async function loadMembers({ append = false } = {}) {
    const v = st.membersView, request = ++memberRequest;
    v.state = "loading"; v.error = ""; paintSection("members");
    try {
      const result = await api.members({ query: v.query.trim(), team: v.team, offset: append ? v.rows.length : 0, limit: 25 });
      if (request !== memberRequest) return;
      Object.assign(v, { total: result.total, rows: append ? [...v.rows, ...result.rows] : result.rows, state: "ready" });
    } catch (error) {
      if (request !== memberRequest) return;
      Object.assign(v, { state: "error", error: missingFunction(error) ? "قائمة المسوّقات تحتاج تحديث الخادم." : arabicError(error, "تعذّر تحميل المسوّقات.") });
    }
    paintSection("members");
  }

  // ---------- Painting ----------
  function paintChrome() {
    const pending = (st.programme?.claims ?? []).filter((c) => (c.stage ?? c.state) === "pending").length;
    navTrack.innerHTML = V.nav(st.section, { claims: pending }) + '<span class="club-nav-ink" aria-hidden="true"></span>';
    $("[data-club-nav-menu]").innerHTML = V.navMenu(st.section, { claims: pending });
    placeInk(false);
    const inStudio = st.section === "design-studio" || st.section === "plus-draw";
    const line = $("[data-club-line]"); line.hidden = inStudio || !st.refreshing;
    const sync = $("[data-club-sync]"), mins = st.synced ? Math.floor((Date.now() - st.synced) / 6e4) : null;
    sync.textContent = st.refreshing ? "جارٍ التحديث…" : mins === null ? "" : mins < 1 ? "محدّث الآن" : `محدّث ${ago(st.synced)}`;
    sync.className = `club-sync${st.refreshing ? " is-busy" : st.refreshError ? " is-error" : mins === null ? "" : " is-fresh"}`;
    if (st.synced) sync.title = `آخر تحديث ${clock(st.synced)}`;
    sync.hidden = inStudio;
    body.classList.toggle("is-stale", !inStudio && st.refreshing);
    $('[data-club-act="refresh"]').setAttribute("aria-busy", String(!inStudio && st.refreshing));
  }
  function placeInk(animate = true) {
    const ink = navTrack.querySelector(".club-nav-ink"), tab = navTrack.querySelector('[aria-current="page"]');
    if (!ink || !tab || !tab.offsetWidth) return;
    ink.style.transition = animate && !reduced() ? "" : "none";
    ink.style.width = tab.offsetWidth + "px"; ink.style.transform = `translateX(${tab.offsetLeft}px)`;
  }
  let drawCentre;
  async function mountDrawCentre(target) {
    try {
      const { createPlusDraw } = await import("./console-plus-draw.js");
      if (!root.contains(target)) return;
      drawCentre ??= createPlusDraw(drawOptions());
      drawCentre.mount(target);
    } catch {
      if (root.contains(target)) target.innerHTML = V.errorState("تعذّر فتح أنشطة Plus.", "retry");
    }
  }
  function sectionHTML() {
    const s = st.section, now = Date.now();
    // The editor has its own permission-checked endpoint, loading state and retry.
    if (s === "plus-draw") return "<div data-draw-host></div>";
    if (s === "design-studio") return "<div data-studio-host></div>";
    if (st.core === "loading" || st.core === "idle") return V.skeleton(s);
    if (st.core === "error") return V.errorState(st.coreError, "retry", "يمكن إعادة المحاولة أو فتح مصنع التصاميم من الأقسام.");
    const captains = [["", "اختيار الكابتن"], ...(data().captains ?? []).filter((c) => c.active !== false).map((c) => [c.id, c.name])];
    switch (s) {
      case "overview": return V.overview(st, now);
      case "store": return V.store(st);
      case "claims": return V.claims(st, captains, now);
      case "vouchers": return V.vouchers(st, now);
      case "members": return V.members(st, teams());
      case "tiers": return V.tiers(st);
      case "campaigns": return V.campaigns(st);
      case "reward-wheels": return V.rewardWheels(st.wheels, { editable: canManageRewardWheels(), products: wheelProducts(), goals: wheelGoals(), now });
      case "monthly-activities": return monthly.list();
      case "goals": return V.goals(st);
      case "cards": return V.cards(st);
      default: return V.devices(st);
    }
  }
  // What is typed in a form of the page outlives a repaint: another form was saved, the page was read again, or a prize request
  // closed because another one opened. It goes once its form is saved, left on purpose, or has nothing to decide any more.
  const written = new Map();
  const formKey = (f) => ["programmeForm", "tier", "claim"].map((k) => f.dataset[k]).join("|");
  const pageForms = () => [...body.querySelectorAll("form[data-unsaved]")];
  function holdForms() {
    for (const f of pageForms()) if (leaveGuard.dirty(f)) written.set(formKey(f), [...new FormData(f)]); else written.delete(formKey(f));
    for (const key of written.keys()) { const id = key.split("|")[2]; if (id && !(st.programme?.claims ?? []).some((c) => c.id === id && c.state === "pending")) written.delete(key); }
  }
  function restoreForms() {
    for (const form of pageForms()) for (const [name, value] of written.get(formKey(form)) ?? []) {
      const field = form.elements.namedItem(name);
      if (field) { field.value = value; leaveGuard.typed(form); }
    }
  }
  function paint({ enter = false, dir = "fwd" } = {}) {
    holdForms();
    const active = document.activeElement, key = body.contains(active) ? focusKey(active) : null;
    const pos = key && active && "selectionStart" in active ? [active.selectionStart, active.selectionEnd] : null;
    body.dataset.section = st.section;
    body.innerHTML = (st.section !== "design-studio" && st.refreshError && st.core === "ready" ? `<p class="club-banner warn" role="alert">${icon("warning-circle")}<span class="grow">تعذّر التحديث · هذه آخر أرقام محمّلة</span><button type="button" class="button text" data-club-act="refresh">إعادة المحاولة</button></p>` : "") + sectionHTML();
    restoreForms();
    if (enter && !reduced()) { body.classList.remove("is-entering"); body.dataset.dir = dir; void body.offsetWidth; body.classList.add("is-entering"); }
    st.store.animate = false;
    const drawHost = body.querySelector("[data-draw-host]");
    if (drawHost) void mountDrawCentre(drawHost);
    const studioHost = body.querySelector("[data-studio-host]");
    if (studioHost) studio.mount(studioHost);
    const host = body.querySelector("[data-goal-wizard-host]");
    if (host && st.wizard) st.wizard.mount(host);
    if (key) { const el = body.querySelector(key); if (el) { el.focus({ preventScroll: true }); if (pos && el.setSelectionRange) try { el.setSelectionRange(...pos); } catch { /* not text */ } } }
  }
  const paintSection = (s) => { if (st.section === s && !st.wizard) paint(); };
  const monthly = createMonthlyActivity({
    api, data, editable: canManageRewardWheels, verifyOwner, ask, toast, busy, fieldError, formError, openDrawer, paintDrawer,
    active: () => st.drawer === "monthly-activity" && root.isConnected,
    currentForm: () => drawer.querySelector("form"),
    paintList: () => paintSection("monthly-activities"),
    settle: (id) => { settle(id); paintSection("monthly-activities"); },
    settled: () => st.settled, kept: kept("monthly-activities"),
    dirty: (value = true) => { drawerDirty = value; setDirty(value); },
    focusList: (id) => (body.querySelector(`[data-club-act="monthly-detail"][data-id="${CSS.escape(id)}"]`) ?? body).focus({ preventScroll: true }),
  });

  function show(next, { focus = false } = {}) {
    if (next === "goal-wizard") { next = "goals"; if (st.core === "ready") openWizard(null); else startWizard = true; }
    if (!SECTION_IDS.includes(next)) next = "overview";
    if (next !== "goals") startWizard = false;
    if (st.wizard && next !== "goals") closeWizard();
    const changed = next !== st.section, dir = SECTION_IDS.indexOf(next) >= SECTION_IDS.indexOf(st.section) ? "fwd" : "back";
    st.section = next;
    try { localStorage.setItem(SECTION_KEY, next); } catch { /* private window */ }
    if (next === "store" && changed) st.store.animate = true;
    paintChrome(); placeInk(true);
    navTrack.querySelector('[aria-current="page"]')?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    paint({ enter: changed, dir });
    if (focus) body.focus({ preventScroll: true });
    if (next !== "design-studio" && next !== "plus-draw" && st.core === "idle") { void reload(); return; }
    if (st.core === "ready" && next === "vouchers" && st.vouchersView.state === "idle") void loadVouchers();
    if (st.core === "ready" && next === "members" && st.membersView.state === "idle") void loadMembers();
    if (st.core === "ready" && next === "goals" && !st.goalVouchers) void loadGoalVouchers();
    if (st.core === "ready" && next === "reward-wheels") void loadRewardWheels();
    if (st.core === "ready" && next === "monthly-activities" && changed) void monthly.load();
  }

  // ---------- Goals ----------
  async function loadGoalPage(value) {
    const page = st.goalPage;
    if (!page || page.pending != null || st.section !== "goals" || st.wizard) return;
    const offset = pageTarget(value, page.offset, page.limit, page.total);
    if (offset == null) return;
    page.pending = offset;
    page.failed = null;
    const focus = pagerFocus();
    paint();
    restorePagerFocus(focus, body);
    try {
      const result = await api.goalPage(offset);
      Object.assign(page, result);
    } catch (error) {
      if (error?.code === "42501" || /غير مسموح|permission denied/i.test(error?.message)) {
        // Do not keep names on screen after the account loses read access.
        page.rows = [];
        page.denied = true;
      }
      page.failed = offset;
    } finally {
      page.pending = null;
    }
    if (st.goalPage !== page || st.section !== "goals" || st.wizard || !root.isConnected) return;
    const spots = pagerSpots(body);
    paint();
    settlePagers(spots, body);
    if (page.failed != null) body.querySelector("[data-goal-progress] [role=alert] button")?.focus();
    else {
      restorePagerFocus(focus, body);
      revealPaged(body.querySelector("[data-goal-progress]"));
    }
  }

  function openWizard(existing) {
    st.wizard?.destroy();
    st.wizardGoal = existing ?? null;
    st.wizard = createGoalWizard({
      backend, goal: existing ?? null, rewards: st.rewards, collections: st.programme?.collections ?? [],
      products: (data().products ?? []).filter((p) => p.active !== false), teams: (data().teams ?? []).filter((t) => t.active !== false),
      setDirty, setBusy: (v) => { saving = v; setBusy(v); },
      onSaved: () => { void reload({ quiet: true }); },
      onCancel: (reason) => { closeWizard(); setDirty(false); paint(); if (reason === "done") toast("تم حفظ الهدف."); },
    });
    if (st.section === "goals") paint();
  }
  function closeWizard() { st.wizard?.destroy(); st.wizard = null; st.wizardGoal = null; }

  // ---------- Store actions ----------
  const reward = (id) => st.rewards.find((r) => r.id === id);
  async function saveReward(row, message, revert) {
    try { await api.upsert("marketer_rewards", row); Object.assign(reward(row.id) ?? {}, row); settle(row.id); toast(message); }
    catch (error) { revert?.(); toast(arabicError(error, "تعذّر حفظ العرض."), "error"); }
    paintSection("store"); if (st.section === "overview") paint();
  }
  async function reorder(ids) {
    const before = st.rewards.map((r) => [r.id, r.sort_order]);
    ids.forEach((id, i) => { const r = reward(id); if (r) r.sort_order = i + 1; });
    st.rewards.sort(byOrder); paint();
    try { for (const x of await api.reorderRewards(ids)) { const r = reward(x.id); if (r) r.sort_order = x.sort_order; } st.rewards.sort(byOrder); paintSection("store"); toast("حُفظ ترتيب المتجر."); }
    catch (error) { for (const [id, order] of before) { const r = reward(id); if (r) r.sort_order = order; } st.rewards.sort(byOrder); paint(); toast(missingFunction(error) ? "ترتيب العروض يحتاج تحديث الخادم." : arabicError(error, "تعذّر حفظ الترتيب."), "error"); }
  }
  async function archive(r, archived, button) {
    busy(true, button);
    try {
      const row = await api.archiveReward(r.id, archived);
      Object.assign(r, row ?? { archived_at: archived ? new Date().toISOString() : null, active: false });
      if (!archived) r.archived_at = null;
      busy(false, button); settle(r.id); paint();
      toast(archived ? `أُرشف «${r.name}» واختفى من متجر المسوّقات.` : `استُعيد «${r.name}» كمسودة.`);
    } catch (error) { busy(false, button); toast(arabicError(error, "تعذّر تنفيذ العملية على العرض."), "error"); }
  }
  const visibleOrder = () => st.rewards.filter((r) => !r.archived_at).map((r) => r.id);

  // ---------- Events ----------
  root.addEventListener("click", async (event) => {
    const progressButton = event.target.closest('[data-action="club-goal-page"]');
    if (progressButton) {
      event.stopPropagation();
      if (!saving) await loadGoalPage(progressButton.dataset.value);
      return;
    }
    const tab = event.target.closest("[data-club-section]");
    if (tab) { if (!saving && await leaveGuard.ask(body)) show(tab.dataset.clubSection); return; }
    const chip = event.target.closest("[data-club-filter]");
    if (chip) {
      const group = chip.dataset.clubFilter, value = chip.dataset.value;
      if (group === "store") { st.store.filter = value; paint(); }
      else if (group === "claims") { st.claimsView.stage = value; paint(); }
      else if (group === "vouchers") { st.vouchersView.status = value; void loadVouchers(); }
      return;
    }
    const goal = event.target.closest("[data-new-programme='goal'],[data-goal-edit]");
    if (goal) { if (!saving) openWizard(goal.dataset.goalEdit ? st.goals.find((g) => g.id === goal.dataset.goalEdit) : null); return; }
    if (!event.target.closest(".club-menu,.club-nav-menu")) root.querySelectorAll(".club-menu[open],.club-nav-menu[open]").forEach((m) => { m.open = false; });
    const button = event.target.closest("[data-club-act]");
    if (!button || button.disabled) return;
    const menu = button.closest(".club-menu"); if (menu) { menu.open = false; menu.querySelector("summary")?.focus({ preventScroll: true }); }
    await action(button.dataset.clubAct, button.dataset.id ?? "", button);
  });
  // After a success replaces the panel's footer, a second click of a double click must not land on the new buttons.
  let settleUntil = 0;
  overlay.addEventListener("click", async (event) => {
    if (drawer.contains(event.target) && Date.now() < settleUntil) return;
    if (event.target.closest("[data-club-close]")) { void closeDrawer(); return; }
    const pageButton = event.target.closest('[data-action="wheel-board-page"]');
    if (pageButton && st.drawer === "wheel-board") {
      event.stopPropagation();
      const page = st.wheelBoard.page;
      if (page) await loadWheelPage(pageTarget(pageButton.dataset.value, page.offset, page.limit, page.total));
      return;
    }
    const button = event.target.closest("[data-club-act]");
    if (button && drawer.contains(button) && !button.disabled) await action(button.dataset.clubAct, button.dataset.id ?? "", button);
  });

  async function action(name, id, button) {
    if (saving && !["refresh"].includes(name)) return;
    if (name.startsWith("monthly-")) return monthly.action(name.slice("monthly-".length), id, button);
    switch (name) {
      case "retry": case "refresh":
        if (st.section === "plus-draw") return drawCentre ? drawCentre.refresh() : paint();
        return st.section === "design-studio" ? studio.refresh() : reload();
      case "retry-vouchers": return loadVouchers();
      case "retry-members": return loadMembers();
      case "reload-reward-wheels": return loadRewardWheels();
      case "go": return show(id, { focus: true });
      // The tiles' amber counts open their rows in «يحتاج تدخلك», the one place to act.
      case "attention": {
        st.attentionKind = id; if (st.section !== "overview") show("overview"); else paint();
        const panel = body.querySelector("#club-attention"); panel?.scrollIntoView?.({ block: "start", behavior: reduced() ? "auto" : "smooth" });
        panel?.querySelector("#club-attention-title")?.focus({ preventScroll: true });
        return;
      }
      case "open-claim": st.claimsView = { ...st.claimsView, stage: "open", query: "", open: id }; show("claims"); body.querySelector(`article[data-claim="${CSS.escape(id)}"]`)?.scrollIntoView?.({ block: "center" }); body.querySelector(`[data-club-act="toggle-claim"][data-id="${CSS.escape(id)}"]`)?.focus({ preventScroll: true }); return;
      case "toggle-claim": st.claimsView.open = st.claimsView.open === id ? null : id; paint(); body.querySelector(`[data-club-act="toggle-claim"][data-id="${CSS.escape(id)}"]`)?.focus({ preventScroll: true }); if (st.claimsView.open) body.querySelector(`#claim-panel-${CSS.escape(id)}`)?.scrollIntoView?.({ block: "nearest" }); return;
      case "voucher-extend-from-overview": return voucherAction("extend", id, button);
      case "go-goal-vouchers": Object.assign(st.vouchersView, { source: "goal", status: "", query: "", state: "idle" }); return show("vouchers", { focus: true });
      case "copy-code": {
        try { await navigator.clipboard.writeText(id); toast(`نُسخ الرمز ${id}.`); }
        catch { const r = document.createRange(); r.selectNodeContents(button.querySelector(".club-code") ?? button); getSelection().removeAllRanges(); getSelection().addRange(r); toast(`حُدّد الرمز ${id}؛ يلزم نسخه بـ Ctrl+C.`, "info"); }
        button.classList.remove("is-copied"); void button.offsetWidth; button.classList.add("is-copied");
        return;
      }
      case "store-low": st.store.filter = "low"; st.store.query = ""; return show("store", { focus: true });
      case "clear-filters":
        if (id === "store") Object.assign(st.store, { filter: "all", query: "" });
        if (id === "claims") Object.assign(st.claimsView, { stage: "all", query: "" });
        if (id === "vouchers") { Object.assign(st.vouchersView, { query: "", status: "", source: "" }); return loadVouchers(); }
        if (id === "members") { Object.assign(st.membersView, { query: "", team: "" }); return loadMembers(); }
        return paint();
      case "new-offer": st.offer = { id: uuid(), active: false, kind: "cash", category: "gift" }; return openDrawer("offer", button);
      case "edit-offer": { const r = reward(id); if (!r) return; st.offer = { ...r }; if (st.section !== "store") show("store"); return openDrawer("offer", button); }
      case "archive-offer": {
        const r = reward(id); if (!r) return;
        if (!(await ask({ title: `أرشفة «${r.name}»؟`, text: "يختفي العرض من متجر المسوّقات فورًا، وتبقى طلبات الاستبدال السابقة كما هي. يمكن استعادته لاحقًا كمسودة.", confirm: "أرشفة العرض" }))) return;
        return archive(r, true, button);
      }
      case "restore-offer": { const r = reward(id); if (r) return archive(r, false, button); return; }
      case "duplicate-offer": {
        const r = reward(id); if (!r) return;
        const operation = (button.dataset.operation ||= uuid());
        busy(true, button);
        try {
          const copy = await api.duplicateReward(id, operation);
          busy(false, button); delete button.dataset.operation;
          await reload({ quiet: true }); if (copy?.id) settle(copy.id); paintSection("store");
          toast(`نُسخ «${r.name}» كمسودة بعده مباشرة.`);
        } catch (error) { busy(false, button); toast(arabicError(error, "تعذّر نسخ العرض."), "error"); }
        return;
      }
      case "move-offer": { const ids = visibleOrder(), i = ids.indexOf(id), j = i + Number(button.dataset.dir); if (i < 0 || j < 0 || j >= ids.length) return; [ids[i], ids[j]] = [ids[j], ids[i]]; return reorder(ids); }
      case "new-campaign": st.campaign = { id: uuid() }; return openDrawer("campaign", button);
      case "edit-campaign": st.campaign = { ...(st.campaigns.find((c) => c.id === id) ?? { id: uuid() }) }; return openDrawer("campaign", button);
      case "wheel-ranking": {
        const campaign = st.wheels.rows.find(w => w.id === id && ["active", "closed"].includes(w.state));
        if (!campaign || st.wheels.status !== "ready" || st.section !== "reward-wheels" || drawer.open) return;
        st.wheelBoard = { campaign, page: null, pending: null, failed: null };
        openDrawer("wheel-board", button);
        return loadWheelPage(0);
      }
      case "retry-wheel-board": return loadWheelPage(0);
      case "new-reward-wheel": {
        if (!canManageRewardWheels()) return;
        st.wheelDraft = { title: "", starts_at: "", ends_at: "", condition: "orders", threshold: "", product_id: "", goal_id: "",
          season: "classic", max_spins: "5", rates: [], grand_qty: "", choice_qty: "", grace_days: "7", milestone: "", guarantee_at: "3", guarantee_quantity: "", early_from: "2", early_percent: "0",
          preview: "normal", overhead: "0", budget: "", cash_budget: "", prizes: [emptyWheelPrize()] };
        return openDrawer("reward-wheel", button);
      }
      case "wheel-preview": {
        if (!canManageRewardWheels() || st.drawer !== "reward-wheel") return;
        st.wheelDraft.preview = id;
        drawer.querySelector("[data-wheel-preview]").innerHTML = V.wheelPreview(st.wheelDraft);
        drawer.querySelector('[data-club-act="wheel-preview"][aria-pressed="true"]')?.focus({ preventScroll: true });
        return;
      }
      case "add-reward-wheel-prize": case "remove-reward-wheel-prize": {
        if (!canManageRewardWheels() || st.drawer !== "reward-wheel") return;
        syncRewardWheel(drawer.querySelector("form"));
        const prizes = st.wheelDraft.prizes;
        if (name === "add-reward-wheel-prize" && prizes.length < V.MAX_WHEEL_PRIZES) prizes.push(emptyWheelPrize(["special","grand","choice"].includes(id) ? id : "regular"));
        if (name === "remove-reward-wheel-prize" && prizes.length > 1 && /^\d+$/.test(id)) prizes.splice(Number(id), 1);
        drawerDirty = true; setDirty(true); paintDrawer();
        drawer.querySelector(`[name="prize_kind-${name === "add-reward-wheel-prize" ? prizes.length - 1 : Math.min(Number(id), prizes.length - 1)}"]`)?.focus();
        return;
      }
      case "activate-reward-wheel": return changeRewardWheelState(id, "active", button);
      case "close-reward-wheel": return changeRewardWheelState(id, "closed", button);
      case "more-vouchers": return loadVouchers({ append: true });
      case "more-members": return loadMembers({ append: true });
      case "issue": case "issue-member": case "issue-again": {
        const prefill = name === "issue-member" && st.member?.row ? st.member.row : null;
        st.issue = { step: "form", mode: "one", query: "", results: [], searchState: "idle", picked: new Map(prefill ? [[prefill.id, prefill.name]] : []), names: prefill ? { [prefill.id]: prefill.name } : {}, team: "", teamName: "", teamCount: 0, teamState: "idle", kind: "fixed", value: "", cap: "", minOrder: "", title: "", reason: "", expiresLocal: damascusInput(new Date(Date.now() + 14 * DAY).toISOString()), operation: uuid(), issued: [], recipients: [] };
        if (prefill) st.issue.results = [prefill];
        if (st.drawer && st.drawer !== "issue") { st.drawer = "issue"; drawer.dataset.kind = "issue"; paintDrawer(); focusInto(drawer); return; }
        return openDrawer("issue", button);
      }
      case "issue-back": st.issue.step = "form"; return paintDrawer();
      case "issue-search": return searchIssue();
      case "open-member": return openMember(id, button);
      case "retry-member": return loadMember();
      case "adjust": st.member.view = "adjust"; st.member.adjust = { direction: "add", amount: "", reason: "", expiresLocal: "", operation: uuid() }; paintDrawer(); return focusInto(drawer);
      case "adjust-cancel": st.member.view = "summary"; drawerDirty = false; return paintDrawer();
      case "adjust-all": st.member.adjust.amount = String(Number(st.member.summary?.available ?? 0)); drawerDirty = true; paintDrawer(); drawer.querySelector('[name="points"]')?.focus(); return;
      case "adjust-back": st.member.view = "adjust"; paintDrawer(); return focusInto(drawer);
      case "voucher-extend": case "voucher-cancel": return voucherAction(name === "voucher-cancel" ? "cancel" : "extend", id, button);
    }
  }

  async function voucherAction(kind, id, button) {
    const v = st.vouchersView.rows.find((x) => x.id === id) ?? st.overviewVouchers?.rows?.find((x) => x.id === id); if (!v) return;
    const answer = kind === "cancel"
      ? await ask({ title: `إلغاء القسيمة ${v.code}؟`, text: `لن تستطيع ${v.marketer ?? (v.role === "supervisor" ? "المشرفة" : "المسوّقة")} استخدامها بعد الآن، ولا يمكن التراجع عن الإلغاء.`, confirm: `إلغاء القسيمة ${v.code}`, reason: { label: "سبب الإلغاء (يظهر في السجل)", required: true } })
      : await ask({ title: v.status === "expired" ? `إعادة تفعيل القسيمة ${v.code}` : `تمديد القسيمة ${v.code}`, text: v.status === "expired" ? `انتهت ${longDateTime(v.expires_at)} دون استخدام. تعود فعّالة حتى الموعد الجديد، ويصل ${v.marketer ?? (v.role === "supervisor" ? "المشرفة" : "المسوّقة")} إشعار.` : `تنتهي الآن ${longDateTime(v.expires_at)}. يلزم اختيار موعد بعده.`, confirm: v.status === "expired" ? "إعادة التفعيل" : "تمديد الصلاحية", tone: "blue", date: { label: "تنتهي بتوقيت دمشق", value: damascusInput(new Date(Math.max(Date.now(), Date.parse(v.expires_at) || 0) + 7 * DAY).toISOString()) }, reason: { label: v.role === "supervisor" ? "سبب التمديد (اختياري، يصل المشرفة)" : "سبب التمديد (اختياري، يصل المسوّقة)", required: false } });
    if (!answer) return;
    busy(true, button);
    try {
      const operation = (button.dataset.operation ||= uuid());
      const row = await api.voucherAction({ voucher: id, action: kind, expiresAt: answer.date, reason: answer.reason, operation });
      delete button.dataset.operation;
      Object.assign(v, row ?? (kind === "cancel" ? { status: "cancelled", cancel_reason: answer.reason } : { expires_at: answer.date, status: "active" }));
      settle(id); toast(kind === "cancel" ? `أُلغيت القسيمة ${v.code}.` : `مُدّدت القسيمة ${v.code} حتى ${longDateTime(answer.date)}.`);
      busy(false, button); st.goalVouchers = null; if (st.section === "vouchers") void loadVouchers(); else st.vouchersView.state = "idle"; void loadOverviewVouchers();
    } catch (error) { busy(false, button); toast(arabicError(error, "تعذّر تنفيذ العملية على القسيمة."), "error"); }
  }

  async function openMember(id, button) {
    const row = st.membersView.rows.find((m) => m.id === id) ?? { id, name: "" };
    st.member = { row, state: "loading", view: "summary", summary: null, history: [] };
    openDrawer("member", button);
    await loadMember();
  }
  async function loadMember() {
    const m = st.member; if (!m) return;
    m.state = "loading"; paintDrawer();
    try { Object.assign(m, await api.member(m.row.id), { state: "ready" }); }
    catch (error) { Object.assign(m, { state: "error", error: missingFunction(error) ? "سجل المسوّقة يحتاج تحديث الخادم." : error.message }); }
    if (st.member === m && st.drawer === "member") paintDrawer();
  }
  async function searchIssue() {
    const d = st.issue, request = ++issueRequest, query = d.query.trim();
    if (!query) { d.results = []; d.searchState = "idle"; return paintDrawer({ keepFocus: true }); }
    d.searchState = "loading"; paintDrawer({ keepFocus: true });
    try { const r = await api.members({ query, limit: 8 }); if (request !== issueRequest) return; d.results = r.rows; d.searchState = "ready"; for (const m of r.rows) d.names[m.id] = m.name; }
    catch { if (request !== issueRequest) return; d.searchState = "error"; }
    paintDrawer({ keepFocus: true });
  }
  async function loadTeam() {
    const d = st.issue, request = ++issueRequest;
    d.teamCount = 0; d.teamName = teams().find(([id]) => id === d.team)?.[1] ?? ""; if (!d.team) { d.teamState = "idle"; return paintDrawer({ keepFocus: true }); }
    d.teamState = "loading"; paintDrawer({ keepFocus: true });
    // The server adds the team's approved members itself (p_team); this only counts them for the summary.
    try { const r = await api.members({ team: d.team, limit: 200 }); if (request !== issueRequest) return; d.teamCount = r.rows.filter((m) => m.status !== "suspended").length + Math.max(0, r.total - r.rows.length); d.teamState = "ready"; }
    catch { if (request !== issueRequest) return; d.teamState = "error"; }
    paintDrawer({ keepFocus: true });
  }

  // Search fields: quiet, debounced, results repaint without moving focus.
  const onInput = (event) => {
    const t = event.target;
    if (t.dataset.clubSearch) {
      const group = t.dataset.clubSearch, value = t.value;
      clearTimeout(timers[group]);
      if (group === "store") { st.store.query = value; timers[group] = setTimeout(paint, 120); }
      else if (group === "claims") { st.claimsView.query = value; timers[group] = setTimeout(paint, 120); }
      else if (group === "vouchers") { st.vouchersView.query = value; timers[group] = setTimeout(() => void loadVouchers(), 300); }
      else if (group === "members") { st.membersView.query = value; timers[group] = setTimeout(() => void loadMembers(), 300); }
      else if (group === "issue") { st.issue.query = value; timers[group] = setTimeout(() => void searchIssue(), 300); }
      return;
    }
    const form = t.closest("form");
    if (!form) return;
    if (form.dataset.programmeForm === "monthly-activity") {
      monthly.input(form, t);
      if (Object.hasOwn(t.dataset, "monthlyOfferSearch")) return;
    }
    form.querySelectorAll(".club-field-error:not([data-adjust-over])").forEach((x) => { if (x.parentElement.contains(t)) { x.remove(); t.removeAttribute("aria-invalid"); } });
    if (form.closest("[data-club-drawer]")) { drawerDirty = true; setDirty(true); }
    if (t.type === "datetime-local") { const out = t.closest(".field")?.querySelector("[data-date-preview]"); if (out) out.textContent = V.datePreview(t.value); }
    if (form.dataset.programmeForm === "reward") { syncOffer(form); const preview = form.querySelector("[data-offer-preview]"); if (preview) preview.innerHTML = V.offerPreview(st.offer); }
    if (form.dataset.programmeForm === "reward-wheel" && t.tagName !== "SELECT") {
      syncRewardWheel(form);
      const draft=st.wheelDraft;
      if (V.byTurn(draft)) {
        const rows=V.wheelRates(draft);
        if(t.name==="max_spins") {
          form.querySelector("[data-rate-rows]").innerHTML=V.rateRows(draft);
          if(Number(draft.preview)>rows.length)draft.preview="1";
        }
        if(t.name.startsWith("rate_")){
          const i=Number(t.name.split("-")[1]);
          draft.preview=String(i+1);
          const out=form.querySelector("[data-remainder='"+i+"']");
          out.textContent=rows[i].regular===null?"—":rows[i].regular+"%";
          out.closest("tr").classList.toggle("wheel-invalid",rows[i].regular===null);
        }
        form.querySelector("[data-rate-error]").textContent=rateError(rows)?.message||"";
      }
      form.querySelector("[data-wheel-preview]").innerHTML = V.wheelPreview(st.wheelDraft);
    }
    if (form.dataset.clubForm === "issue") syncIssue(form);
    if (form.dataset.clubForm === "adjust") { syncAdjust(form); adjustLive(form); }
  };
  root.addEventListener("input", onInput); overlay.addEventListener("input", onInput);
  const onChange = async (event) => {
    changePrize(event.target);
    const t = event.target;
    if (t.dataset.clubToggle) {
      const r = reward(t.dataset.clubToggle); if (!r || saving) { t.checked = !t.checked; return; }
      const before = r.active; r.active = t.checked;
      const state = t.closest(".club-switch")?.querySelector(".club-switch-state"); if (state) state.textContent = V.switchState(r);
      const { sort_order, archived_at, created_at, updated_at, ...editable } = r; // eslint-disable-line no-unused-vars
      return saveReward(editable, r.active ? `«${r.name}» معروض الآن في المتجر.` : `أُوقف «${r.name}» وأصبح مسودة.`, () => { r.active = before; });
    }
    const sel = t.dataset.clubSelect;
    if (sel === "vouchers-source") { st.vouchersView.source = t.value; return loadVouchers(); }
    if (sel === "members-team") { st.membersView.team = t.value; return loadMembers(); }
    if (sel === "devices") { st.deviceFilter = t.value; return paint(); }
    const form = t.closest("form");
    if (form?.dataset.programmeForm === "monthly-activity") return monthly.change(form, t);
    if (form?.dataset.programmeForm === "reward" && t.name === "kind") form.querySelectorAll("[data-kind-only]").forEach((el) => { el.hidden = el.dataset.kindOnly !== t.value; });
    if (form?.dataset.programmeForm === "reward-wheel" && t.tagName === "SELECT") {
      const prior=st.wheelDraft.milestone;
      syncRewardWheel(form);
      if(t.name==="milestone" && prior!==t.value) {
        const d=st.wheelDraft;
        for(const p of d.prizes){
          if(t.value==="schedule"&&p.role==="special"&&["grand","choice"].includes(prior)){
            p.role=prior;
            if(!d[prior+"_qty"]) d[prior+"_qty"]=d.guarantee_quantity;
          }else if(prior==="schedule"&&p.role!=="regular")p.role=p.role===t.value?"special":"regular";
        }
      }
      if (["condition", "milestone"].includes(t.name)) st.wheelDraft.preview = "normal";
      if (t.name.startsWith("prize_kind-")) {
        const prize = st.wheelDraft.prizes[Number(t.name.split("-").at(-1))];
        prize.unit_cost = "";
        prize.wheel_stock = "no";
      }
      if (["condition", "milestone"].includes(t.name) || /^prize_(kind|role|wheel_stock)-/.test(t.name)) paintDrawer({ keepFocus: true });
      else form.querySelector("[data-wheel-preview]").innerHTML = V.wheelPreview(st.wheelDraft);
    }
    if (form?.dataset.clubForm === "issue") {
      syncIssue(form);
      const d = st.issue;
      if (t.name === "mode") { if (d.mode === "one" && d.picked.size > 1) d.picked = new Map([...d.picked].slice(0, 1)); paintDrawer({ keepFocus: true }); if (d.mode === "team" && d.team) void loadTeam(); }
      else if (t.name === "pick") { if (d.mode === "one") d.picked = new Map([[t.value, t.dataset.name]]); else if (t.checked) d.picked.set(t.value, t.dataset.name); else d.picked.delete(t.value); d.names[t.value] = t.dataset.name; paintDrawer({ keepFocus: true }); }
      else if (t.name === "kind") paintDrawer({ keepFocus: true });
      else if (sel === "issue-team") { d.team = t.value; void loadTeam(); }
    }
    if (form?.dataset.clubForm === "adjust" && t.name === "direction") { syncAdjust(form); paintDrawer({ keepFocus: true }); }
  };
  root.addEventListener("change", onChange); overlay.addEventListener("change", onChange);

  function syncOffer(form) {
    const f = new FormData(form), o = st.offer;
    for (const k of ["name", "kind", "category", "image_url", "badge", "description", "terms", "delivery_method"]) o[k] = String(f.get(k) ?? "");
    for (const k of ["points", "quantity", "cash", "company_cost"]) o[k] = f.get(k) === "" ? "" : Number(f.get(k));
    o.active = f.has("active");
  }
  function rateError(rows) {
    const index=rows.findIndex(r=>r.regular===null);
    if(index<0)return null;
    return {name:"rate_choice-"+index,message:"الدورة "+(index+1)+" · يلزم إدخال نسبتين موجبتين أو صفر بمنزلتين عشريتين كحد أقصى، ومجموعهما لا يتجاوز 100%."};
  }
  function syncRewardWheel(form) {
    const fields = new FormData(form), draft = st.wheelDraft;
    for (const name of ["title", "starts_at", "ends_at", "condition", "threshold", "product_id", "goal_id", "season", "max_spins", "grace_days", "milestone", "grand_qty", "choice_qty", "guarantee_at", "guarantee_quantity", "early_from", "early_percent", "budget", "overhead", "cash_budget"]) {
      if (fields.has(name)) draft[name] = String(fields.get(name) ?? "");
    }
    for (let i=1;i<20;i++) if(fields.has("rate_grand-"+i)){
      draft.rates[i]={grand:String(fields.get("rate_grand-"+i)),choice:String(fields.get("rate_choice-"+i))};
    }
    draft.prizes.forEach((prize, index) => {
      for (const [name, field] of [["kind", "kind"], ["label", "label"], ["value", "value"], ["quantity", "quantity"], ["points_days", "days"], ...["valid_days", "channel", "min_products", "max_invoice", "min_unit", "product_id", "units", "scope", "role", "unit_cost", "wheel_stock", "sale_profit"].map((k) => [k, k])]) {
        const key = `prize_${field}-${index}`;
        if (fields.has(key)) prize[name] = String(fields.get(key) ?? "");
      }
      if (["delivery_min", "product_delivery"].includes(prize.kind)) prize.provinces = fields.getAll(`prize_provinces-${index}`).map(String);
    });
  }
  async function changeRewardWheelState(id, state, button) {
    if (!canManageRewardWheels()) return;
    const wheel = st.wheels.rows.find((row) => row.id === id);
    if (!wheel) return;
    const activate = state === "active";
    if (activate ? wheel.state !== "draft" : wheel.state !== "active") return;
    const confirmed = await ask({ title: `${activate ? "تفعيل" : "إغلاق"} «${wheel.title}»؟`,
      text: activate ? (wheel.bloom
        ? `تتاح دورة مع كل إنجاز حتى سقف ${N(wheel.bloom.max_spins)}. ميزانية الحملة ${money(wheel.bloom.budget)} وتشمل ${money(wheel.cash_budget)} للرصيد المالي. مهلة التدوير بعد انتهاء الحملة ${counted(wheel.bloom.grace_days, "يوم")}.`
        : "تتاح الحملة للمسوّقات المؤهلات خلال الفترة المحددة. يلزم مراجعة شرط التدوير والجوائز قبل التأكيد.") + " " + V.WHEEL_RULE
        : "يتوقف التدوير فورًا وتبقى الجوائز المثبتة محفوظة. إغلاق الحملة نهائي.",
      confirm: activate ? "تفعيل الحملة" : "إغلاق الحملة", tone: activate ? "green" : "danger" });
    if (!confirmed || !canManageRewardWheels()) return;
    busy(true, button);
    try {
      if (activate && Number(wheel.cash_budget) > 0) {
        const verified = await verifyOwner((message) => toast(message, "error"));
        if (!verified || !canManageRewardWheels() || !root.isConnected) return;
      }
      await api.setRewardWheelState(id, state);
      toast(activate ? "فُعّلت الحملة." : "أُغلقت الحملة.");
      await loadRewardWheels();
    } catch (error) { toast(arabicError(error, "تعذّر تغيير حالة الحملة."), "error"); }
    finally { busy(false, button); }
  }
  async function saveRewardWheel(form, submit) {
    if (!canManageRewardWheels()) return;
    syncRewardWheel(form);
    const draft = st.wheelDraft;
    const starts = damascusTime(draft.starts_at), ends = damascusTime(draft.ends_at);
    if (Date.parse(ends) <= Date.parse(starts)) return fieldError(form, "ends_at", "يلزم جعل النهاية بعد البداية.");
    if (!draft.title.trim()) return fieldError(form, "title", "يلزم كتابة اسم الحملة.");
    const funding = V.wheelFunding(draft);
    const guarantee = funding.guaranteed ? Number(draft.guarantee_at) : 0;
    const maxSpins = draft.condition === "goal" ? 1 : Number(draft.max_spins);
    const rates=V.wheelRates(draft);
    if(V.byTurn(draft)){
      if(!Number.isInteger(maxSpins)||maxSpins<1||maxSpins>20)return fieldError(form,"max_spins","يلزم الاختيار من دورة واحدة إلى 20 دورة.");
      const error=rateError(rates);
      if(error)return fieldError(form,error.name,error.message);
      for(const role of ["grand","choice"]){
        const needed=rates.filter(r=>Number(r[role])>0).length;
        const assigned=funding.items.filter(p=>p.role===role).length;
        const qty=Number(draft[role+"_qty"]);
        if(!needed && (assigned||qty))return fieldError(form,role+"_qty","هذه الفئة غير مستخدمة. يلزم تخصيص نسبة لها أو إزالة جوائزها وكميتها.");
        if(needed && (role==="grand"?assigned!==1:assigned<2))return fieldError(form,"prize_role-0",role==="grand"?"يلزم تعيين جائزة كبرى واحدة.":"يلزم تعيين بديلين على الأقل لاختيار الهدية.");
        if(needed && (!Number.isInteger(qty)||qty<needed||qty>1000000))return fieldError(form,role+"_qty","لتغطية مسار كامل يلزم إدخال كمية من "+needed+" حتى مليون.");
      }
      const ordinary=rates.filter(r=>r.regular>0).length;
      if(funding.stock<ordinary)return fieldError(form,"prize_role-0","يلزم "+counted(ordinary, "جائزة", "عادي")+" على الأقل لتغطية مسار كامل.");
    }
    const early = funding.guaranteed ? Number(draft.early_percent) : 0;
    if (guarantee > maxSpins) return fieldError(form, "guarantee_at", "رقم الضمان يتجاوز سقف الدورات للمسوّقة.");
    const earlyFrom = funding.guaranteed ? Number(draft.early_from) : 2;
    if (early > 0 && Number(draft.guarantee_quantity) < 2) return fieldError(form, "guarantee_quantity", "نحجز أول جائزة للضمان. يلزم تخصيص جائزة إضافية للفوز المبكر أو جعل النسبة صفرًا.");
    if (early > 0 && guarantee <= earlyFrom) return fieldError(form, "early_from", "يلزم تحديد دورة مبكرة قبل الضمان، أو جعل نسبة الفوز المبكر صفرًا.");
    if (funding.guaranteed && draft.milestone === "grand" && funding.options !== 1) return fieldError(form, "prize_role-0", "يلزم تعيين جائزة كبرى واحدة فقط.");
    if (funding.guaranteed && draft.milestone === "choice" && funding.options < 2) return fieldError(form, "prize_role-0", "يلزم إضافة خيارين على الأقل للهدية.");
    if (funding.stock < Math.max(1, guarantee - 1)) return fieldError(form, funding.stock ? `prize_quantity-${funding.items.findIndex((p) => p.role === "regular")}` : "prize_role-0",
      `تحتاج الحملة إلى جوائز عادية بعدد لا يقل عن ${N(Math.max(1, guarantee - 1))}.`);
    const prizes = draft.prizes.map((p, i) => {
      const voucher = !["cash", "points"].includes(p.kind);
      const terms = voucher ? { valid_days: Number(p.valid_days ?? 30), channels: ["product_delivery", "product_credit"].includes(p.kind) ? ["personal"] : p.channel === "both" ? ["customer", "personal"] : p.channel ? [p.channel] : [],
        ...(["delivery_min", "gift_min"].includes(p.kind) ? { min_products: Number(p.min_products) } : {}),
        ...(p.kind === "invoice_percent" ? { max_invoice: Number(p.max_invoice) } : {}),
        ...(p.kind === "product_amount" ? { min_unit: Number(p.min_unit) } : {}),
        ...(["gift_min", "product_delivery"].includes(p.kind) ? { product_id: p.product_id, units: Number(p.units ?? 1) } : {}),
        ...(["delivery_min", "product_delivery"].includes(p.kind) ? { provinces: p.provinces ?? [] } : {}),
        ...(p.kind === "product_delivery" && p.wheel_stock === "yes" ? { wheel_stock: true, sale_profit: Number(p.sale_profit) } : {}),
        ...(p.kind === "product_credit" && p.scope ? { products: [p.scope] } : {}) } : {};
      return { kind: p.kind, label: p.label.trim(), value: ["delivery_min", "gift_min", "product_delivery"].includes(p.kind) ? 1 : Number(p.value), ...funding.items[i], points_days: p.kind === "points" ? Number(p.points_days) : null, ...(voucher ? { terms } : {}) };
    });
    for (let i = 0; i < prizes.length; i++) {
      const p = prizes[i], t = p.terms;
      if (!Number.isInteger(p.quantity) || p.quantity < 1) return fieldError(form, `prize_quantity-${i}`, "يلزم تحديد عدد الجوائز.");
      if (t && (!Number.isInteger(t.valid_days) || t.valid_days < 1 || t.valid_days > 365)) return fieldError(form, `prize_valid_days-${i}`, "الصلاحية من يوم إلى 365 يومًا.");
      if (t && !t.channels.length) return fieldError(form, `prize_channel-${i}`, "يلزم اختيار قناة الاستخدام.");
      if (t?.provinces && !t.provinces.length) return fieldError(form, `prize_provinces-${i}`, "يلزم اختيار محافظة تغطية واحدة على الأقل.");
      for (const k of ["min_products", "max_invoice", "min_unit"]) if (t && k in t && !(t[k] > 0)) return fieldError(form, `prize_${k}-${i}`, "يلزم إدخال حد موجب.");
      if (p.kind === "invoice_percent" && p.unit_cost <= 0) return fieldError(form, `prize_value-${i}`, "يلزم رفع النسبة أو الحد الأعلى حتى تبلغ قيمة الخصم 0.01 ل.س على الأقل.");
      if (t?.wheel_stock) {
        if (Math.round(t.sale_profit * 100) * t.units > 999999999999) return fieldError(form, `prize_sale_profit-${i}`, "إجمالي ربح القطع يتجاوز الحد المالي المسموح.");
        const price = Number(data().products?.find(product => product.id === t.product_id)?.price);
        if (price > 0 && t.sale_profit > price) return fieldError(form, `prize_sale_profit-${i}`, "ربح القطعة يتجاوز السعر الإداري.");
      }
      if (t && "product_id" in t && !t.product_id) return fieldError(form, `prize_product_id-${i}`, "يلزم اختيار منتج الجائزة.");
    }
    const blankPrize = prizes.findIndex((p) => !p.label);
    if (blankPrize !== -1) return fieldError(form, `prize_label-${blankPrize}`, "يلزم كتابة اسم الجائزة.");
    const budget = prizes.some((p) => p.kind === "cash") ? Number(draft.cash_budget) : 0;
    const expected = funding.cash;
    const ceiling = draft.budget === "" ? funding.total : Math.round(Number(draft.budget) * 100);
    if (![expected, funding.total, ceiling].every(Number.isSafeInteger)) return fieldError(form, "budget", "القيم أكبر من نطاق الحساب الدقيق. يلزم خفض الكميات أو التكاليف.");
    if (ceiling < funding.total) return fieldError(form, "budget", `تكلفة التغطية الكاملة ${money(funding.total / 100)}. يلزم رفع السقف أو خفض التكلفة.`);
    if (Math.round(budget * 100) !== expected) return fieldError(form, "cash_budget", `سقف الجوائز المالية المطلوب ${money(expected / 100)}.`);
    const config = { title: draft.title.trim(), starts_at: starts, ends_at: ends, condition: draft.condition,
      threshold: draft.condition === "goal" ? 1 : Number(draft.threshold), product_id: draft.condition === "product" ? draft.product_id : null,
      goal_id: draft.condition === "goal" ? draft.goal_id : null, spins_per_member: 1, cash_budget: budget, prizes,
      bloom: { season: draft.season, max_spins: maxSpins, grace_days: Number(draft.grace_days), guarantee_at: guarantee,
        early_from: earlyFrom, early_percent: early,
        ...(rates.length ? {turn_odds:rates.map(r=>({grand:Number(r.grand),choice:Number(r.choice)}))}:{}), budget: ceiling / 100, overhead: Number(draft.overhead) } };
    const key = JSON.stringify(config);
    if (draft.request?.key !== key) draft.request = { key, operation: uuid() };
    busy(true, submit);
    await api.createRewardWheel({ ...config, operation: draft.request.operation });
    busy(false, submit); drawerDirty = false; setDirty(false); await closeDrawer(true);
    toast("حُفظت الحملة كمسودة.");
    await loadRewardWheels();
  }
  function syncIssue(form) {
    const f = new FormData(form), d = st.issue;
    d.mode = String(f.get("mode") ?? d.mode); d.kind = String(f.get("kind") ?? d.kind);
    for (const [k, n] of [["value", "value"], ["cap", "cap"], ["minOrder", "min_order"], ["title", "title"], ["reason", "reason"], ["expiresLocal", "expires_at"]]) if (f.has(n)) d[k] = String(f.get(n));
  }
  // The balance and tier after the adjustment update as the admin types; a deduction above the balance is refused here
  // (the server refuses it too, and its message is shown if a race gets there first).
  function adjustLive(form) {
    const a = st.member.adjust, amount = Math.trunc(Number(a.amount) || 0), p = V.adjustPreview(st, a.direction === "deduct" ? -amount : amount);
    const preview = form.querySelector("[data-adjust-preview]"); if (preview) preview.textContent = V.adjustPreviewLine(p);
    const over = form.querySelector("[data-adjust-over]"); if (over) over.hidden = !p.over;
    const input = form.elements.namedItem("points"); if (input) { if (p.over) { input.setAttribute("aria-invalid", "true"); input.setAttribute("aria-describedby", "club-adjust-over"); } else if (!input.closest(".field")?.querySelector(".club-field-error:not([data-adjust-over])")) input.removeAttribute("aria-invalid"); }
    const submit = form.querySelector("[data-adjust-submit]"); if (submit) submit.disabled = p.over;
  }
  function syncAdjust(form) {
    const f = new FormData(form), a = st.member.adjust;
    a.direction = String(f.get("direction") ?? a.direction); a.amount = String(f.get("points") ?? ""); a.reason = String(f.get("reason") ?? "");
    if (f.has("expires_at")) a.expiresLocal = String(f.get("expires_at"));
  }

  // Drag to reorder offers (the card menu offers the same moves for keyboard and touch).
  let dragId = null;
  root.addEventListener("dragstart", (e) => { const card = e.target.closest?.(".club-offer[draggable]"); if (!card) return; dragId = card.dataset.offer; card.classList.add("is-dragging"); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", dragId); });
  root.addEventListener("dragover", (e) => { const card = e.target.closest?.(".club-offer[draggable]"); if (!card || !dragId) return; e.preventDefault(); root.querySelectorAll(".club-offer.is-target").forEach((c) => c !== card && c.classList.remove("is-target")); if (card.dataset.offer !== dragId) card.classList.add("is-target"); });
  root.addEventListener("dragend", () => { dragId = null; root.querySelectorAll(".is-dragging,.is-target").forEach((c) => c.classList.remove("is-dragging", "is-target")); });
  root.addEventListener("drop", (e) => {
    const card = e.target.closest?.(".club-offer[draggable]"); if (!card || !dragId) return; e.preventDefault();
    const ids = visibleOrder(), from = ids.indexOf(dragId), to = ids.indexOf(card.dataset.offer); dragId = null;
    if (from < 0 || to < 0 || from === to) return;
    ids.splice(to, 0, ids.splice(from, 1)[0]); void reorder(ids);
  });

  // ---------- Saving ----------
  const onSubmit = async (event) => {
    const form = event.target, kind = form.dataset.programmeForm, flow = form.dataset.clubForm;
    if (!kind && !flow) return;
    event.preventDefault();
    if (saving) return;
    const submit = event.submitter ?? form.querySelector('[type="submit"]');
    form.querySelector("[data-form-error]")?.setAttribute("hidden", "");
    if (flow) return submitFlow(flow, form, submit);
    if (kind === "monthly-activity" || kind === "monthly-activity-review") {
      form.querySelectorAll(".club-field-error").forEach((note) => note.remove());
      form.querySelectorAll("[aria-invalid]").forEach((field) => { field.removeAttribute("aria-invalid"); field.removeAttribute("aria-describedby"); });
      return monthly.submit(form, submit);
    }
    if (kind !== "club_claim" && !validate(form)) return;
    const fields = new FormData(form), value = (n) => String(fields.get(n) ?? "").trim();
    let message = "تم حفظ العملية.";
    try {
      if (kind === "reward-wheel") return await saveRewardWheel(form, submit);
      if (kind === "club_claim") {
        const claim = (st.programme?.claims ?? []).find((c) => c.id === form.dataset.claim);
        if(claim?.kind==="voucher"){busy(true,submit);await api.decideVoucher(claim.id,submit?.value==="approve",value("note"));settle(claim.id);leaveGuard.saved(form);await closeDrawer(true);await reload();toast("تم حفظ قرار القسيمة.");return;}
        const args = { p_claim: form.dataset.claim, p_revision: Number(form.dataset.revision), p_action: submit?.value, p_captain: value("captain") || null, p_note: value("note") };
        if (args.p_action === "prepare" && !args.p_captain) return fieldError(form, "captain", "يلزم اختيار الكابتن الذي يجهّز الجائزة.");
        if (args.p_action === "cancel" || args.p_action === "returned") {
          const answer = await ask({ title: args.p_action === "cancel" ? `إلغاء طلب #${claim?.request_no ?? ""}؟` : `تأكيد استرجاع هدية طلب #${claim?.request_no ?? ""}؟`,
            text: `${claim?.cost ? `تعود ${counted(claim.cost, "نقطة")} إلى رصيد ${claim?.marketer ?? (claim?.leader ? "المشرفة" : "المسوّقة")} بصلاحيتها الأصلية` : "يُغلق الطلب دون خصم نقاط"}، ولا يمكن التراجع عن الإلغاء.`,
            confirm: args.p_action === "cancel" ? (claim?.goal_id ? "إلغاء طلب الجائزة" : "إلغاء الطلب ورد النقاط") : "تأكيد الاسترجاع والإلغاء", reason: { label: "سبب الإلغاء أو إثبات الاسترجاع", required: args.p_action === "returned", value: args.p_note } });
          if (!answer) return;
          args.p_note = answer.reason || args.p_note;
        }
        if (args.p_action === "prepare" && form.elements.namedItem("recipient_address")) args.p_recipient = { name: value("recipient_name"), phone: value("recipient_phone").replace(/[\s-]/g, ""), address: value("recipient_address") };
        busy(true, submit);
        await api.claimAction(args);
        message = { prepare: "أُسندت الجائزة للتجهيز.", dispatch: "سُلّمت الجائزة للكابتن.", cancel: "أُلغي الطلب وعادت النقاط.", returned: "سُجّل الاسترجاع وأُلغي الطلب." }[args.p_action] ?? message;
        settle(form.dataset.claim);
      } else {
        const dates = () => ({ starts_at: damascusTime(value("starts_at")), ends_at: damascusTime(value("ends_at")) });
        let table, row;
        if (kind === "reward") {
          const type = value("kind"), existing = reward(st.offer.id);
          table = "marketer_rewards"; // sort_order and archived_at stay with the server: new offers go last
          row = { id: st.offer.id, image_url: value("image_url") || null, category: value("category"), terms: value("terms"), delivery_method: value("delivery_method"), company_cost: Number(value("company_cost")), kind: type, name: value("name"), description: value("description"), points: Number(value("points")),
            cash: type === "cash" ? Number(value("cash")) : 0, product_id: type === "product" ? value("product_id") || null : null, quantity: Number(value("quantity")), active: fields.has("active"), ...dates(),
            badge: value("badge") || null };
          if(type==="voucher"){const p=readPrize(form,"voucher_");const problem=prizeProblem(p,"voucher_");if(problem)return fieldError(form,...problem);Object.assign(row,{voucher_kind:p.kind,voucher_value:p.value,voucher_terms:p.terms});}
          if (row.starts_at && row.ends_at && Date.parse(row.ends_at) <= Date.parse(row.starts_at)) return fieldError(form, "ends_at", "يلزم جعل النهاية بعد البداية.");
          message = existing ? `حُفظ «${row.name}».` : `أُضيف «${row.name}» إلى المتجر${row.active ? "" : " كمسودة"}.`;
        } else if (kind === "tier") { table = "marketer_club_tiers"; row = { id: Number(form.dataset.tier), title: value("title"), threshold: Number(value("threshold")), benefits: value("benefits") }; message = `حُفظ مستوى «${row.title}».`; }
        else if (kind === "campaign") {
          table = "marketer_point_campaigns"; row = { id: st.campaign.id, title: value("title"), product_id: value("product_id") || null, collection_id: value("collection_id") || null, team_id: value("team_id") || null, extra_points: Number(value("extra_points")), active: fields.has("active"), ...dates() };
          if (Date.parse(row.ends_at) <= Date.parse(row.starts_at)) return fieldError(form, "ends_at", "يلزم جعل النهاية بعد البداية.");
          message = `حُفظت حملة «${row.title}».`;
        } else if (kind === "level_settings") { table = "marketer_programme_settings"; row = { id: true, level_days: Number(value("level_days")) }; message = "حُفظت فترة احتساب المستوى."; }
        else { table = "marketer_programme_settings"; row = { id: true, validity_days: value("days") ? Number(value("days")) : null }; message = row.validity_days ? `تنتهي النقاط الجديدة بعد ${span(row.validity_days, "يوم")}.` : "لا تنتهي النقاط الجديدة."; }
        busy(true, submit);
        await api.upsert(table, row);
        if (row.id !== true) settle(row.id);
        if (form.closest("[data-club-drawer]")) { busy(false, submit); drawerDirty = false; setDirty(false); await closeDrawer(true); }
      }
      busy(false, submit); leaveGuard.saved(form);
      toast(message);
      await reload({ quiet: true });
    } catch (error) {
      busy(false, submit);
      if (form.isConnected) formError(form, arabicError(error, "تعذّر حفظ العملية."));
      else toast(arabicError(error, "تعذّر حفظ العملية."), "error");
    }
  };
  root.addEventListener("submit", onSubmit); overlay.addEventListener("submit", onSubmit);

  async function submitFlow(flow, form, submit) {
    if (flow === "issue") {
      syncIssue(form);
      if (!validate(form)) return;
      const d = st.issue;
      const recipients = d.mode === "team" ? [] : [...d.picked.keys()], total = d.mode === "team" ? d.teamCount : recipients.length;
      if (!total) return formError(form, d.mode === "team" ? "يلزم اختيار فريق فيه مسوّقات مفعّلات." : "يلزم اختيار مسوّقة واحدة على الأقل من نتائج البحث.");
      if (total > 500) return formError(form, "الحد 500 مسوّقة في العملية الواحدة.");
      if (d.kind === "percent" && Number(d.value) > 100) return fieldError(form, "value", "النسبة بين 0.01 و100.");
      let expiresAt;
      try { expiresAt = damascusTime(d.expiresLocal); } catch (error) { return fieldError(form, "expires_at", error.message); }
      if (Date.parse(expiresAt) <= Date.now() + 36e5 || Date.parse(expiresAt) > Date.now() + 730 * DAY) return fieldError(form, "expires_at", "تاريخ الانتهاء بين ساعة وسنتين من الآن.");
      Object.assign(d, { recipients, total, expiresAt, value: Number(d.value), cap: d.cap === "" ? null : Number(d.cap), minOrder: d.minOrder === "" ? null : Number(d.minOrder), title: d.title.trim(), reason: d.reason.trim(), step: "review" });
      paintDrawer(); return focusInto(drawer);
    }
    if (flow === "issue-confirm") {
      const d = st.issue;
      busy(true, submit);
      try {
        const result = await api.issueVouchers({ marketers: d.recipients, team: d.mode === "team" ? d.team : null, kind: d.kind, value: d.value, cap: d.cap, minOrder: d.kind === "percent" ? d.minOrder : null, expiresAt: d.expiresAt, title: d.title, reason: d.reason, operation: d.operation });
        busy(false, submit); drawerDirty = false; setDirty(false);
        settleUntil = Date.now() + 450;
        d.issued = result.issued; d.count = result.count; d.step = "done"; d.operation = uuid(); paintDrawer(); focusInto(drawer);
        toast(`صدرت ${counted(result.count, "قسيمة")}.`);
        st.vouchersView.state = "idle"; st.goalVouchers = null; if (st.section === "vouchers") void loadVouchers(); void loadOverviewVouchers();
        if (st.member) void loadMember();
      } catch (error) { busy(false, submit); formError(form, missingFunction(error) ? "إصدار القسائم يحتاج تحديث الخادم. لم تصدر أي قسيمة." : arabicError(error, "تعذّر إصدار القسائم. لم تصدر أي قسيمة؛ يمكنك إعادة المحاولة بأمان.")); }
      return;
    }
    if (flow === "adjust") {
      syncAdjust(form);
      if (!validate(form)) return;
      const m = st.member, a = m.adjust, amount = Math.trunc(Number(a.amount));
      if (!(amount > 0)) return fieldError(form, "points", "يلزم إدخال عدد صحيح من النقاط.");
      if (amount > 1e6) return fieldError(form, "points", "الحد مليون نقطة في التعديل الواحد.");
      if (a.direction === "deduct" && amount > Number(m.summary?.available ?? 0)) return fieldError(form, "points", `الرصيد المتاح ${counted(m.summary?.available ?? 0, "نقطة")} فقط`);
      let expiresAt = null;
      if (a.direction === "add" && a.expiresLocal) { try { expiresAt = damascusTime(a.expiresLocal); } catch (error) { return fieldError(form, "expires_at", error.message); } if (Date.parse(expiresAt) < Date.now() + DAY || Date.parse(expiresAt) > Date.now() + 5 * 365 * DAY) return fieldError(form, "expires_at", "تاريخ انتهاء النقاط بين يوم وخمس سنوات من الآن."); }
      Object.assign(a, { points: a.direction === "deduct" ? -amount : amount, reason: a.reason.trim(), expiresAt });
      m.view = "confirm"; paintDrawer(); return focusInto(drawer);
    }
    if (flow === "adjust-confirm") {
      const m = st.member, a = m.adjust, before = Number(m.summary?.available ?? 0);
      busy(true, submit);
      try {
        const result = await api.adjustPoints({ marketer: m.row.id, points: a.points, reason: a.reason, expiresAt: a.expiresAt, operation: a.operation });
        busy(false, submit); drawerDirty = false; setDirty(false);
        const row = st.membersView.rows.find((x) => x.id === m.row.id);
        const after = result.available;
        if (row) Object.assign(row, { available: after, debt: result.debt });
        settleUntil = Date.now() + 450;
        m.view = "summary"; m.summary = { ...m.summary, available: after };
        await loadMember();
        countTo(drawer.querySelector("[data-member-available]"), before, after);
        m.adjust = { ...a, operation: uuid() };
        toast(a.points > 0 ? `أُضيفت ${counted(a.points, "نقطة")} إلى رصيد ${m.row.name}.` : `خُصمت ${counted(-a.points, "نقطة")} من رصيد ${m.row.name}.`);
        settle(m.row.id); paintSection("members");
      } catch (error) { busy(false, submit); formError(form, missingFunction(error) ? "تعديل النقاط يحتاج تحديث الخادم. لم يتغير الرصيد." : arabicError(error, "تعذّر تعديل النقاط. لم يتغير الرصيد؛ يمكنك إعادة المحاولة بأمان.")); }
    }
  }
  // The balance counts to its new value once, after the server confirms.
  function countTo(el, from, to) {
    if (!el) return;
    el.classList.add("is-changed");
    if (reduced() || from === to) { el.textContent = N(to); return; }
    const start = performance.now(), span = 650;
    const step = (now) => { const t = Math.min(1, (now - start) / span), eased = 1 - Math.pow(1 - t, 3); el.textContent = N(Math.round(from + (to - from) * eased)); if (t < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }

  window.addEventListener("resize", () => placeInk(false), { passive: true });

  // The filters of its list, for the keeper of every list's filters (console-filters.js).
  const picked = { store: () => st.store, claims: () => st.claimsView, vouchers: () => st.vouchersView, members: () => st.membersView, "monthly-activities": () => monthly.picked, devices: () => st };
  const listFilters = { name: () => st.section, get: () => picked[st.section](), put: (next) => Object.assign(picked[st.section](), next),
    show: () => st.section === "vouchers" ? loadVouchers() : st.section === "members" ? loadMembers() : paint() };
  return {
    element: root, listFilters,
    mount(host) {
      // The mark's entrance plays once per session: the first attachment keeps it, every later repaint shows it settled.
      const first = !mounted;
      if (mounted) root.querySelector("[data-plus-mark]")?.classList.remove("is-entering");
      mounted = true;
      host.replaceChildren(root);
      if (!overlay.isConnected) document.body.append(overlay);
      paintChrome();
      if (st.section === "plus-draw") {
        if (!body.querySelector("[data-draw-host]")) paint();
      } else if (st.section === "design-studio") {
        if (!body.querySelector("[data-studio-host]")) paint();
      } else if (st.core === "idle") void reload();
      requestAnimationFrame(async () => {
        // Arabic font metrics can shift the goals tab beyond the visible end of the track.
        if (first && (st.section === "goals" || st.section === "design-studio")) await document.fonts?.ready;
        if (first && ["monthly-activities", "goals", "design-studio", "plus-draw"].includes(st.section)) navTrack.querySelector('[aria-current="page"]')?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
        placeInk(false);
      });
    },
    show,
    reload: () => st.section === "plus-draw" ? drawCentre?.refresh() : st.section === "design-studio" ? studio.refresh({ background: true }) : reload(),
    get section() { return st.section; },
    get busy() { return saving; },
    // A design, or a prize request that closed with typed text: they wait here, only closing the page loses them.
    get draft() { return studio.dirty || written.size > 0 || drawCentre?.draft === true; },
    // The person went to another section: whatever was open here closes, already asked about.
    leave() { holdForms(); if (st.wizard) { closeWizard(); setDirty(false); paint(); } if (confirmBox.open) confirmBox.querySelector("[data-answer=no]")?.click(); void closeDrawer(true); },
    destroy() { unguard(); st.wizard?.destroy(); if (drawer.open) drawer.close(); if (confirmBox.open) confirmBox.close(); overlay.remove(); root.remove(); },
  };
}
