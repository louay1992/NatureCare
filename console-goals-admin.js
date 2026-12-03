// «أهدافي وتحدّي الفريق»: the administration's side of personal goals and supervisor-funded team challenges
// (migrations 20261203200000_my_goals.sql and 20261203210000_team_challenges.sql). One page with two tabs:
// «المتابعة» answers «where is every challenge's prize, and does anything need my decision?»; «التفعيل والسياسات»
// holds the three switches and the challenge policies. Everything is off until the administration turns it on, and
// the three policies are the owner's decisions: nothing here preselects one.
// The page owns its state and DOM and survives the console's repaints (mount() re-attaches the same element), like
// the NatureCare Plus centre next to it, whose surfaces, tokens and motion it shares (.club in console.css).
import { escapeHTML as E, number as N } from "./console-model.js";
import { icon } from "./console-views.js";
import * as V from "./console-goals-admin-views.js";

const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const list = (value) => (Array.isArray(value) ? value : []);
const FOCUSABLE = 'button:not([disabled]),[href],input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),summary,[tabindex]:not([tabindex="-1"])';

// Every server call of the page, in one place.
export function goalsAdminApi(backend) {
  const rpc = (name, args) => backend.rpc(name, args);
  return {
    settings: () => rpc("admin_goal_settings"),
    saveSettings: (changes) => rpc("admin_goal_settings_save", { p_data: changes }),
    async challenges() {
      const r = await rpc("admin_team_challenges");
      return { settings: r?.settings ?? null, challenges: list(r?.challenges), heldTotal: Number(r?.held_total) || 0 };
    },
    // Both answer true when they changed something and false when someone else had already decided.
    cancel: (id, reason) => rpc("admin_team_challenge_cancel", { p_id: id, p_reason: reason }),
    share: (id, member, action, reason) => rpc("admin_team_challenge_share", { p_id: id, p_member: member, p_action: action, p_reason: reason }),
  };
}

export function createGoalsAdmin({ backend, tab = "", setDirty = () => {}, setBusy = () => {} }) {
  const api = goalsAdminApi(backend);
  const TAB_IDS = V.TABS.map((t) => t[0]);
  const st = {
    tab: TAB_IDS.includes(tab) ? tab : "challenges",
    settings: { state: "idle", saved: null, usage: null, error: "" }, draft: null,
    list: { state: "idle", settings: null, challenges: [], heldTotal: 0, error: "" },
    filter: "all", query: "", open: null,
    refreshing: false, refreshError: "", synced: null,
  };
  let mounted = false, saving = false, asking = false, pointerAt = 0, loading = null;
  const timers = {};

  const root = document.createElement("div");
  root.className = "club goals-admin";
  root.innerHTML = `<header class="club-hero ga-hero"><span class="ga-mark is-entering" data-ga-mark aria-hidden="true">${icon("gift")}</span><div class="grow"><h1>أهدافي وتحدّي الفريق</h1><p>مفاتيح التشغيل وقرارات التحدّي، وأين كل جائزة الآن.</p></div>
    <div class="club-hero-actions"><ul class="ga-flags" aria-label="حالة المفاتيح" data-ga-flags></ul><span class="club-sync" data-ga-sync role="status"></span><button type="button" class="button secondary icon-button" data-ga-act="refresh" aria-label="تحديث بيانات أهدافي وتحدّي الفريق">${icon("arrows-clockwise")}</button></div></header>
    <div class="ga-tabs" role="tablist" aria-label="أقسام أهدافي وتحدّي الفريق" data-ga-tabs></div>
    <div class="club-loading-line" data-ga-line hidden></div>
    <div class="club-body ga-body" role="tabpanel" id="ga-panel" tabindex="-1" data-ga-body></div>`;
  const overlay = document.createElement("div");
  overlay.className = "club-overlays ga-overlays";
  overlay.innerHTML = `<dialog class="club-confirm ga-dialog" aria-labelledby="ga-dialog-title"></dialog><div class="club-toast" role="status" aria-live="polite" popover="manual"></div>`;
  const $ = (sel) => root.querySelector(sel);
  const body = $("[data-ga-body]"), tablist = $("[data-ga-tabs]"), dialog = overlay.querySelector("dialog"), toastBox = overlay.querySelector(".club-toast");

  // ---------- Feedback ----------
  function toast(message, tone = "success") {
    toastBox.innerHTML = `<span class="club-toast-mark ${tone}" aria-hidden="true">${tone === "success" ? '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.2 4.2L19 7"/></svg>' : icon("warning-circle")}</span><span>${E(message)}</span>`;
    // A manual popover sits in the top layer, so the toast stays readable above an open dialog.
    if (toastBox.showPopover) try { toastBox.hidePopover(); toastBox.showPopover(); } catch { /* not connected yet */ }
    toastBox.classList.remove("visible"); void toastBox.offsetWidth; toastBox.classList.add("visible");
    clearTimeout(timers.toast); timers.toast = setTimeout(() => toastBox.classList.remove("visible"), 4500);
  }
  function busy(on, button) {
    saving = on; setBusy(on);
    if (button) { button.disabled = on; button.classList.toggle("is-loading", on); button.setAttribute("aria-busy", String(on)); }
  }

  // ---------- Dialog ----------
  // One confirmation for the page. It names the object and the effect, takes the written reason when the server
  // requires one (5 to 300 characters, checked here first), and with `run` stays open while the request is in flight:
  // a server refusal is shown inside it, word for word, with the reason kept. Resolves true after success, null when
  // dismissed. Focus goes back to the opener, or to `fallback()` when the opener is gone after a repaint.
  function ask({ title, text, facts = "", confirm, cancel = "تراجع", tone = "danger", ic = "warning-circle", reason = null, run = null, fallback = () => body }) {
    return new Promise((resolve) => {
      const opener = document.activeElement, key = focusKey(opener);
      asking = true;
      dialog.innerHTML = `<form method="dialog" class="club-confirm-body ga-dialog-body" novalidate><span class="round-icon ${tone === "danger" ? "red" : tone}" aria-hidden="true">${icon(ic)}</span><h2 id="ga-dialog-title">${E(title)}</h2><p>${E(text)}</p>${facts}
        ${reason ? `<label class="field"><span>${E(reason.label)}</span><textarea name="reason" rows="3" maxlength="300" aria-label="${E(reason.label)}" aria-describedby="ga-reason-hint"></textarea><small class="field-hint ga-reason-hint" id="ga-reason-hint"><span>${E(reason.hint ?? "من 5 إلى 300 حرف.")}</span><span class="club-num" data-ga-counter>0/300</span></small><small class="club-field-error" role="alert" data-ga-reason-error hidden></small></label>` : ""}
        <p class="club-form-error" role="alert" data-ga-dialog-error hidden></p>
        <div class="club-confirm-actions"><button type="button" class="button secondary" data-answer="no">${E(cancel)}</button><button type="submit" class="button ${tone === "danger" ? "danger" : "primary"}" data-answer="yes">${E(confirm)}</button></div></form>`;
      const form = dialog.querySelector("form"), field = form.elements.reason, submit = form.querySelector('[data-answer="yes"]');
      const fieldError = form.querySelector("[data-ga-reason-error]"), serverError = form.querySelector("[data-ga-dialog-error]");
      let working = false;
      const done = (value) => {
        dialog.classList.add("is-leaving");
        setTimeout(() => {
          dialog.close(); dialog.classList.remove("is-leaving"); asking = false;
          const back = opener?.isConnected ? opener : (key && root.querySelector(key)) || fallback();
          back?.focus?.({ preventScroll: true });
          resolve(value);
        }, reduced() ? 0 : 140);
      };
      field?.addEventListener("input", () => {
        form.querySelector("[data-ga-counter]").textContent = `${N(field.value.trim().length)}/300`;
        if (!fieldError.hidden) { fieldError.hidden = true; field.removeAttribute("aria-invalid"); }
      });
      form.addEventListener("submit", async (event) => {
        event.preventDefault();
        if (working) return;
        const written = String(field?.value ?? "").trim();
        if (reason && (written.length < 5 || written.length > 300)) {
          fieldError.textContent = "اكتب السبب: من 5 إلى 300 حرف."; fieldError.hidden = false; field.setAttribute("aria-invalid", "true"); field.focus();
          return;
        }
        if (!run) return done(true);
        working = true; serverError.hidden = true; busy(true, submit); form.querySelector('[data-answer="no"]').disabled = true;
        try { await run(written); busy(false, submit); done(true); }
        catch (error) {
          working = false; busy(false, submit); form.querySelector('[data-answer="no"]').disabled = false;
          serverError.textContent = error.message || "تعذّر تنفيذ العملية. لم يتغير شيء."; serverError.hidden = false; (field ?? submit).focus();
        }
      });
      form.querySelector('[data-answer="no"]').addEventListener("click", () => { if (!working) done(null); });
      dialog.oncancel = (event) => { event.preventDefault(); if (!working) done(null); };
      dialog.onkeydown = (event) => trap(event);
      dialog.showModal();
      (field ?? form.querySelector('[data-answer="no"]')).focus();
    });
  }
  function trap(event) {
    if (event.key !== "Tab") return;
    const items = [...dialog.querySelectorAll(FOCUSABLE)].filter((el) => el.offsetParent !== null);
    if (!items.length) return;
    const first = items[0], last = items.at(-1);
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  }
  // How to find the same control again after the page repainted.
  const focusKey = (el) => !el?.dataset ? null
    : el.dataset.gaAct ? `[data-ga-act="${el.dataset.gaAct}"]${el.dataset.id ? `[data-id="${CSS.escape(el.dataset.id)}"]` : ""}${el.dataset.who ? `[data-who="${CSS.escape(el.dataset.who)}"]` : ""}`
    : el.dataset.gaFilter ? `[data-ga-filter="${el.dataset.gaFilter}"]`
    : el.dataset.gaSearch ? "[data-ga-search]"
    : el.name ? (el.type === "radio" ? `[name="${el.name}"][value="${CSS.escape(el.value)}"]` : `[name="${el.name}"]`) : null;

  // ---------- Loading ----------
  // The two reads are independent: a refused challenge list still leaves the switches readable, and the other way round.
  const reload = () => loading ?? (loading = load().finally(() => { loading = null; }));
  // After a decision the list is read again from the server (never patched here), and not by a read that started before it.
  async function fresh() { if (loading) await loading; return reload(); }
  async function load() {
    const first = st.list.state === "idle" || st.settings.state === "idle";
    st.refreshing = true;
    if (st.list.state !== "ready") st.list.state = "loading";
    if (st.settings.state !== "ready") st.settings.state = "loading";
    paintChrome(); if (first || st.list.state === "loading" || st.settings.state === "loading") paint();
    const [settings, challenges] = await Promise.allSettled([api.settings(), api.challenges()]);
    if (challenges.status === "fulfilled") Object.assign(st.list, challenges.value, { state: "ready", error: "" });
    else if (st.list.state !== "ready") Object.assign(st.list, { state: "error", error: challenges.reason?.message || "تعذّر تحميل التحدّيات." });
    if (settings.status === "fulfilled") takeSettings(settings.value);
    else if (st.settings.state !== "ready") Object.assign(st.settings, { state: "error", error: settings.reason?.message || "تعذّر تحميل الإعدادات." });
    st.refreshError = [settings, challenges].find((r) => r.status === "rejected")?.reason?.message ?? "";
    if (!st.refreshError) st.synced = new Date();
    st.refreshing = false;
    paintChrome(); paint();
  }
  // New settings from the server. Edits the admin has not saved yet stay in the form.
  function takeSettings(value) {
    const { usage, ...saved } = value ?? {};
    const keep = st.draft && st.settings.saved && V.isDirty(st.settings.saved, st.draft);
    Object.assign(st.settings, { state: "ready", saved, error: "" });
    if (usage) st.settings.usage = usage;
    if (!keep) st.draft = V.draftOf(saved);
    setDirty(dirty());
  }
  const dirty = () => !!(st.draft && st.settings.saved && V.isDirty(st.settings.saved, st.draft));
  // The latest switches the server told us about, whichever read brought them.
  const flagsNow = () => st.settings.saved ?? st.list.settings;

  // ---------- Painting ----------
  function paintChrome() {
    $("[data-ga-flags]").innerHTML = V.flags(flagsNow());
    const active = document.activeElement?.dataset?.gaTab;
    tablist.innerHTML = V.tabs(st.tab, { unsaved: dirty(), decisions: st.list.state === "ready" ? V.totals(st.list).shares : 0 });
    if (active) tablist.querySelector(`[data-ga-tab="${active}"]`)?.focus({ preventScroll: true });
    body.setAttribute("aria-labelledby", `ga-tab-${st.tab}`);
    $("[data-ga-line]").hidden = !st.refreshing;
    const sync = $("[data-ga-sync]"), mins = st.synced ? Math.floor((Date.now() - st.synced) / 6e4) : null;
    sync.textContent = st.refreshing ? "جارٍ التحديث…" : st.refreshError ? "تعذّر التحديث" : mins === null ? "" : mins < 1 ? "محدّث الآن" : `محدّث قبل ${N(mins)} د`;
    sync.className = `club-sync${st.refreshing ? " is-busy" : st.refreshError ? " is-error" : mins === null ? "" : " is-fresh"}`;
    if (st.refreshError) sync.title = st.refreshError; else sync.removeAttribute("title");
    $('[data-ga-act="refresh"]').setAttribute("aria-busy", String(st.refreshing));
  }
  function paint({ enter = false, dir = "fwd" } = {}) {
    const active = document.activeElement, key = body.contains(active) ? focusKey(active) : null;
    const caret = key && active && "selectionStart" in active && active.type !== "radio" && active.type !== "checkbox" ? [active.selectionStart, active.selectionEnd] : null;
    body.dataset.tab = st.tab;
    body.innerHTML = st.tab === "challenges" ? V.challenges(st) : V.settings(st);
    if (enter && !reduced()) { body.classList.remove("is-entering"); body.dataset.dir = dir; void body.offsetWidth; body.classList.add("is-entering"); }
    if (key) { const el = body.querySelector(key); if (el) { el.focus({ preventScroll: true }); if (caret && el.setSelectionRange) try { el.setSelectionRange(...caret); } catch { /* not a text field */ } } }
  }
  // Searching, filtering and opening a challenge repaint the rows only: the search field and the money strip stay.
  function paintList({ opened = false } = {}) {
    const box = body.querySelector("[data-ga-list]"); if (!box) return;
    const active = document.activeElement, key = box.contains(active) ? focusKey(active) : null;
    box.innerHTML = V.challengeList(st);
    for (const chip of body.querySelectorAll("[data-ga-filter]")) chip.setAttribute("aria-pressed", String(chip.dataset.gaFilter === st.filter));
    if (opened && !reduced()) box.querySelector("[data-ga-detail]")?.classList.add("is-opening");
    if (key) box.querySelector(key)?.focus({ preventScroll: true });
  }
  // The other tab's content arrives from its side only after a pointer chose it; a keyboard choice changes in place.
  function show(next, { focus = false } = {}) {
    if (!TAB_IDS.includes(next)) next = "challenges";
    const changed = next !== st.tab, dir = TAB_IDS.indexOf(next) > TAB_IDS.indexOf(st.tab) ? "fwd" : "back";
    st.tab = next;
    paintChrome();
    paint({ enter: changed && Date.now() - pointerAt < 800, dir });
    if (focus) body.focus({ preventScroll: true });
  }

  // ---------- Settings ----------
  const settingsForm = () => body.querySelector("[data-ga-form]");
  // The form is painted once; every change after that updates its parts in place, so the caret never moves.
  function readForm(form) {
    const d = st.draft, f = new FormData(form);
    for (const [key] of V.FLAGS) d[key] = f.has(key);
    for (const p of V.POLICIES) d[p.key] = String(f.get(p.key) ?? "");
    for (const key of ["challenge_settle_hours", "challenge_max_days", "challenge_max_prize"]) d[key] = String(f.get(key) ?? "");
    // No held prize without challenges and their three decisions: the switch goes off with whatever it depends on.
    if (!V.fundable(d)) d.challenge_funding_enabled = false;
  }
  function syncSettings(form) {
    const d = st.draft, saved = st.settings.saved, req = V.requirements(d), ready = V.fundable(d);
    const funding = form.elements.challenge_funding_enabled;
    funding.disabled = !ready; funding.checked = d.challenge_funding_enabled;
    for (const [key] of V.FLAGS) { const word = form.querySelector(`[data-ga-state-for="${key}"]`); word.textContent = d[key] ? "مفعّل" : "متوقف"; word.dataset.on = String(!!d[key]); }
    const why = form.querySelector("#ga-funding-why"); why.dataset.ready = String(ready);
    why.querySelector("[data-ga-why-lead]").textContent = ready ? "الشروط مكتملة: يمكن تفعيل حجز الجوائز." : "يتاح بعد:";
    for (const item of why.querySelectorAll("[data-requirement]")) { const ok = req[item.dataset.requirement]; item.dataset.done = String(ok); item.querySelector("[data-ga-done-word]").textContent = ok ? "، تم" : "، لم يتم بعد"; }
    why.querySelector("[data-ga-auto-off]").hidden = !(saved.challenge_funding_enabled && !ready);
    for (const chip of form.querySelectorAll("[data-decision-state]")) { const s = V.decisionState(saved, d, chip.dataset.decisionState); chip.textContent = s.text; chip.dataset.decided = String(s.decided); chip.dataset.unsaved = String(s.unsaved); }
    for (const p of V.POLICIES) form.querySelector(`[data-ga-act="undecide"][data-id="${p.key}"]`).hidden = !d[p.key];
    form.querySelector('[data-ga-preview="challenge_settle_hours"]').textContent = V.hoursPreview(d.challenge_settle_hours);
    form.querySelector('[data-ga-preview="challenge_max_prize"]').textContent = V.prizePreview(d.challenge_max_prize);
    form.querySelector("[data-ga-savebar]").dataset.dirty = String(dirty());
    setDirty(dirty());
    const dot = !!tablist.querySelector(".ga-tab-dot");
    if (dot !== dirty()) paintChrome();
  }
  function fieldErrors(form, errors) {
    form.querySelectorAll(".club-field-error").forEach((el) => el.remove());
    form.querySelectorAll("[aria-invalid]").forEach((el) => el.removeAttribute("aria-invalid"));
    for (const [name, message] of Object.entries(errors)) {
      const input = form.elements[name], note = document.createElement("small");
      note.className = "club-field-error"; note.id = `ga-error-${name}`; note.setAttribute("role", "alert"); note.textContent = message;
      input.setAttribute("aria-invalid", "true"); input.setAttribute("aria-describedby", note.id); input.closest(".field").append(note);
    }
    const first = Object.keys(errors)[0]; if (first) form.elements[first].focus();
  }
  async function saveSettings(form, button) {
    if (saving || asking) return;
    readForm(form);
    const errors = V.draftErrors(st.draft), box = form.querySelector("[data-ga-form-error]");
    fieldErrors(form, errors); box.hidden = true;
    if (Object.keys(errors).length) return;
    const changes = V.changes(st.settings.saved, st.draft);
    if (!Object.keys(changes).length) return syncSettings(form);
    const send = async () => {
      const saved = await api.saveSettings(changes);
      Object.assign(st.settings, { saved: { ...st.settings.saved, ...saved } });
      if (st.list.settings) st.list.settings = { ...st.list.settings, ...saved };
      st.draft = V.draftOf(st.settings.saved); setDirty(false);
    };
    const after = () => { paintChrome(); paint(); body.focus({ preventScroll: true }); toast("حُفظت الإعدادات."); };
    // Turning the money on is confirmed first, with the terms every new challenge will carry.
    if (changes.challenge_funding_enabled === true) {
      const ok = await ask({ title: "تفعيل حجز الجوائز؟", text: "من لحظة الحفظ، كل تحدٍّ تعلنه مشرفة يحجز جائزته كاملة من رصيدها المتاح، ويحمل هذه الشروط حتى نهايته:", facts: V.fundingFacts(st.draft),
        confirm: "تفعيل حجز الجوائز", cancel: "ليس الآن", tone: "amber", ic: "wallet", run: send, fallback: () => body });
      if (ok) after();
      return;
    }
    busy(true, button);
    try { await send(); busy(false, button); after(); }
    catch (error) { busy(false, button); box.textContent = error.message || "تعذّر حفظ الإعدادات. لم يتغير شيء."; box.hidden = false; }
  }
  body.addEventListener("input", (event) => {
    if (event.target.matches("[data-ga-search]")) { st.query = event.target.value; return paintList(); }
    const form = event.target.closest("[data-ga-form]"); if (!form) return;
    const field = event.target.closest(".field");
    if (field) { field.querySelector(".club-field-error")?.remove(); event.target.removeAttribute("aria-invalid"); }
    readForm(form); syncSettings(form);
  });
  body.addEventListener("change", (event) => { const form = event.target.closest("[data-ga-form]"); if (form) { readForm(form); syncSettings(form); } });
  body.addEventListener("submit", (event) => {
    const form = event.target.closest("[data-ga-form]"); if (!form) return;
    event.preventDefault();
    void saveSettings(form, event.submitter ?? form.querySelector('[type="submit"]'));
  });

  // ---------- Decisions on a challenge ----------
  const challenge = (id) => st.list.challenges.find((c) => c.id === id);
  const toggleOf = (id) => () => body.querySelector(`[data-ga-act="toggle"][data-id="${CSS.escape(id)}"]`) ?? body;
  const kpis = () => Object.fromEntries([...body.querySelectorAll("[data-kpi] strong")].map((el) => [el.closest("[data-kpi]").dataset.kpi, Number(el.dataset.value)]));
  // The money strip counts from what it showed to what the server now holds, so the admin sees the amount move.
  function countUp(before) {
    if (reduced()) return;
    for (const [key, from] of Object.entries(before)) {
      const el = body.querySelector(`[data-kpi="${key}"] strong`), to = Number(el?.dataset.value);
      if (!el || !Number.isFinite(from) || to === from) continue;
      const start = performance.now();
      const step = (now) => {
        const p = Math.min(1, (now - start) / 450);
        el.textContent = N(Math.round(from + (to - from) * (1 - (1 - p) ** 3)));
        if (p < 1 && el.isConnected) requestAnimationFrame(step);
      };
      el.textContent = N(from); requestAnimationFrame(step);
    }
  }
  // One decision: the dialog takes the written reason and stays open for the request and the fresh list, so what
  // the admin sees when it closes is what the server holds. `false` from the server means it was already decided.
  async function decide({ dialog: d, send, done, gone, glow }) {
    let changed = false;
    const before = kpis();
    const answered = await ask({ ...d, run: async (reason) => { changed = (await send(reason)) === true; await fresh(); } });
    if (!answered) return;
    if (!changed) return toast(gone, "info");
    countUp(before);
    if (!reduced()) glow()?.classList.add("is-settled");
    toast(done);
  }
  function decideShare(id, who, pay) {
    const c = challenge(id), row = list(c?.rows).find((r) => r.member_id === who);
    if (!c || !row || row.share_state !== "held") return;
    const sum = V.money(row.share), sponsor = c.sponsor ?? "المشرفة", reason = { label: "السبب (يُحفظ في سجل التحدّي)" };
    return decide({
      dialog: pay
        ? { title: `صرف حصة ${row.name}؟`, text: `تُضاف ${sum} إلى رصيد ${row.name} من جائزة «${c.title}» المحجوزة. لا تراجع بعد الصرف.`, confirm: `صرف ${sum}`, tone: "green", ic: "wallet", reason, fallback: toggleOf(id) }
        : { title: `إعادة حصة ${row.name} إلى المشرفة ${sponsor}؟`, text: `تعود ${sum} من جائزة «${c.title}» إلى رصيد ${sponsor}، ولا تُصرف إلى ${row.name}. لا تراجع بعد الإعادة.`, confirm: `إعادة ${sum}`, tone: "amber", ic: "clock-counter-clockwise", reason, fallback: toggleOf(id) },
      send: (text) => api.share(id, who, pay ? "pay" : "release", text),
      done: pay ? `صُرفت حصة ${row.name}: ${sum}.` : `أُعيدت حصة ${row.name} إلى ${sponsor}: ${sum}.`,
      gone: "لم تعد هذه الحصة محجوزة. حُدّثت القائمة.",
      glow: () => body.querySelector(`article[data-challenge="${CSS.escape(id)}"] tr[data-member="${CSS.escape(who)}"]`),
    });
  }
  function decideCancel(id) {
    const c = challenge(id);
    if (!c) return;
    const sponsor = c.sponsor ?? "المشرفة", prize = V.money(c.prize);
    return decide({
      dialog: { title: `إيقاف «${c.title}» استثنائياً؟`, text: `يُغلق التحدّي الآن، وتعود الجائزة كاملة ${prize} إلى رصيد المشرفة ${sponsor}. لا تُصرف أي حصة، ويصل المنضمّات إشعار بانتهاء التحدّي. لا تراجع بعد الإيقاف.`,
        confirm: "إيقاف التحدّي وإعادة الجائزة", reason: { label: "سبب الإيقاف (يُحفظ في سجل التحدّي)" }, fallback: toggleOf(id) },
      send: (text) => api.cancel(id, text),
      done: `أُوقف «${c.title}» وعادت الجائزة ${prize} إلى ${sponsor}.`,
      gone: "هذا التحدّي أُغلق من قبل. حُدّثت القائمة.",
      glow: () => body.querySelector(`article[data-challenge="${CSS.escape(id)}"]`),
    });
  }

  // ---------- Events ----------
  root.addEventListener("pointerdown", () => { pointerAt = Date.now(); }, true);
  root.addEventListener("click", (event) => {
    const tabButton = event.target.closest("[data-ga-tab]");
    if (tabButton) { if (!saving) show(tabButton.dataset.gaTab); return; }
    const chip = event.target.closest("[data-ga-filter]");
    if (chip) { st.filter = chip.dataset.gaFilter; return paintList(); }
    const button = event.target.closest("[data-ga-act]");
    if (!button || button.disabled) return;
    void action(button.dataset.gaAct, button.dataset.id ?? "", button);
  });
  // Tabs follow the tabs pattern: arrows move and choose, Home and End jump (the next tab sits to the left in RTL).
  tablist.addEventListener("keydown", (event) => {
    const i = TAB_IDS.indexOf(st.tab), rtl = getComputedStyle(tablist).direction === "rtl";
    const step = { ArrowLeft: rtl ? 1 : -1, ArrowRight: rtl ? -1 : 1 }[event.key];
    const next = event.key === "Home" ? 0 : event.key === "End" ? TAB_IDS.length - 1 : step ? (i + step + TAB_IDS.length) % TAB_IDS.length : -1;
    if (next < 0 || saving) return;
    event.preventDefault(); pointerAt = 0;
    show(TAB_IDS[next]); tablist.querySelector('[aria-selected="true"]')?.focus();
  });
  async function action(name, id, button) {
    if (saving && name !== "refresh") return;
    switch (name) {
      case "refresh": case "retry-challenges": case "retry-settings": return reload();
      case "tab": return show(id, { focus: true });
      // One challenge open at a time; the detail slides in only when a pointer opened it.
      case "toggle": st.open = st.open === id ? null : id; return paintList({ opened: st.open === id && Date.now() - pointerAt < 800 });
      case "clear-filters": st.query = ""; st.filter = "all"; paint(); return body.querySelector("[data-ga-search]")?.focus({ preventScroll: true });
      case "share-pay": case "share-release": return decideShare(id, button.dataset.who, name === "share-pay");
      case "cancel": return decideCancel(id);
      case "undo": st.draft = V.draftOf(st.settings.saved); setDirty(false); paintChrome(); paint(); return body.focus({ preventScroll: true });
      case "undecide": {
        const form = settingsForm();
        for (const radio of form.querySelectorAll(`[name="${id}"]`)) radio.checked = false;
        readForm(form); syncSettings(form);
        return form.querySelector(`[name="${id}"]`)?.focus();
      }
    }
  }

  return {
    element: root,
    mount(host) {
      // The mark's entrance plays once per session; later repaints show it settled.
      if (mounted) $("[data-ga-mark]")?.classList.remove("is-entering");
      mounted = true;
      host.replaceChildren(root);
      if (!overlay.isConnected) document.body.append(overlay);
      paintChrome();
      if (st.list.state === "idle") void reload();
    },
    show,
    reload,
    get tab() { return st.tab; },
    get busy() { return saving; },
    get dirty() { return dirty(); },
    destroy() { if (dialog.open) dialog.close(); overlay.remove(); root.remove(); setDirty(false); setBusy(false); },
  };
}
