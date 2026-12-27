// Goal creation wizard: basics, target and period, audience, reward with an optional voucher, then a review that shows
// the server's simulation over recent history before the goal is saved as a draft or published.
// One step is rendered at a time from the wizard state, so every value survives moving back and forth.
import { escapeHTML as E, money, number, counted, span } from "./console-model.js";
import { damascusInput, damascusTime } from "./console-sales-programme.js";
import { arabicError, arabicFailure } from "./console-errors.js";
import { checkForm, showFieldErrors, tellForm } from "./console-feedback.js";

export const GOAL_STEPS = [
  ["basics", "الأساس"],
  ["target", "الرقم والفترة"],
  ["audience", "الجمهور"],
  ["reward", "الجائزة"],
  ["review", "المراجعة"],
];
export const METRICS = {
  units: ["قطع مسلّمة", "عدد القطع المطلوبة"],
  orders: ["طلبات مسلّمة", "عدد الطلبات المطلوبة"],
  repeat: ["عودة زبون", "عدد الطلبات من عملاء عائدين"],
  variety: ["تنوع المنتجات", "عدد المنتجات المختلفة"],
  improvement: ["طلبات إضافية مقابل الفترة السابقة", "عدد الطلبات الإضافية"],
  team_orders: ["طلبات الفريق", "عدد طلبات الفريق"],
  points: ["نقاط مكتسبة", "عدد النقاط"],
};
const BUCKETS = {
  none: "لم تبدأ",
  quarter: "أقل من الربع",
  half: "حتى النصف",
  three: "حتى ثلاثة أرباع",
  near: "قريبات من الهدف",
  reached: "يبلغن الهدف",
};
const DAY = 86400000;

// Claims and vouchers use "marketer" for the display name for backward compatibility.
export function participantName(row) {
  const name = row.marketer ?? row.name ?? "";
  if (row.role === "supervisor" || row.leader === true) {
    return name.endsWith(" · مشرفة") ? name : name ? `${name} · مشرفة فريق` : "مشرفة فريق";
  }
  return name && row.role === "marketer" ? `${name} · مسوّقة` : name;
}

/** The saved row for a wizard state; also the simulation input. Throws a readable message on an invalid value. */
export function goalRow(s) {
  const voucher = s.voucher_kind || null;
  const row = {
    id: s.id, title: String(s.title ?? "").trim(), reward: String(s.reward ?? "").trim(), reward_id: s.reward_id || null,
    metric: s.metric || "units", product_id: s.product_id || null, collection_id: s.collection_id || null,
    team_id: s.team_id || null, minimum_contribution: Number(s.minimum_contribution) || 1, target: Number(s.target),
    starts_at: s.starts_local ? damascusTime(s.starts_local) : null, ends_at: s.ends_local ? damascusTime(s.ends_local) : null,
    max_winners: s.max_winners ? Number(s.max_winners) : null, active: !!s.active,
    voucher_kind: voucher, voucher_value: voucher ? Number(s.voucher_value) : null,
    voucher_cap: voucher === "percent" ? Number(s.voucher_cap) : null, voucher_days: voucher ? Number(s.voucher_days) : null,
  };
  if (!row.reward) row.reward = voucherLabel(row) || "";
  return row;
}
export function voucherLabel(g) {
  if (g.voucher_kind === "fixed") return `قسيمة ${money(g.voucher_value)} تُضاف إلى الرصيد`;
  if (g.voucher_kind === "percent") return `قسيمة ${number(g.voucher_value)}% من قيمة المنتجات المؤهلة قبل الربح، حتى ${money(g.voucher_cap)}`;
  return "";
}
/** The first step whose values are incomplete, or -1 when the goal can be reviewed. */
export function firstIncomplete(s) {
  if (!String(s.title ?? "").trim()) return 0;
  if (!(Number(s.target) > 0) || !s.starts_local || !s.ends_local) return 1;
  try { if (Date.parse(damascusTime(s.ends_local)) <= Date.parse(damascusTime(s.starts_local))) return 1; } catch { return 1; }
  if (s.metric === "team_orders" && !(Number(s.minimum_contribution) >= 1)) return 2;
  if (s.voucher_kind && (!(Number(s.voucher_value) > 0) || !(Number(s.voucher_days) >= 1))) return 3;
  if (s.voucher_kind === "percent" && (Number(s.voucher_value) > 100 || !(Number(s.voucher_cap) > 0))) return 3;
  if (!String(s.reward ?? "").trim() && !s.voucher_kind) return 3;
  return -1;
}

const option = (value, label, current) => `<option value="${E(value)}"${String(value) === String(current ?? "") ? " selected" : ""}>${E(label)}</option>`;
// A hint sits outside the label and is linked with aria-describedby, so the control's name stays the label alone.
// Labels point at their control with for/id, so a select's name is never mixed with its selected option.
const wrap = (name, label, control, hint) =>
  `<div class="field"><label for="goal-${name}">${E(label)}</label>${control(`id="goal-${name}"${hint ? ` aria-describedby="goal-${name}-hint"` : ""}`)}${hint ? `<small class="field-hint" id="goal-${name}-hint">${E(hint)}</small>` : ""}</div>`;
const select = (name, label, items, current, hint = "") =>
  wrap(name, label, (extra) => `<select name="${name}" ${extra}>${items.map(([v, t]) => option(v, t, current)).join("")}</select>`, hint);
const input = (name, label, value, attrs = "", hint = "") =>
  wrap(name, label, (extra) => `<input name="${name}" value="${E(value ?? "")}" ${attrs} ${extra}>`, hint);
const check = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" pathLength="1"/></svg>`;

export function createGoalWizard({ backend, goal, rewards = [], products = [], teams = [], collections = [], onSaved, onCancel, setDirty, setBusy }) {
  const editing = !!goal?.title;
  const s = {
    id: goal?.id ?? crypto.randomUUID(), title: goal?.title ?? "", reward: goal?.reward ?? "", reward_id: goal?.reward_id ?? "",
    metric: goal?.metric ?? "units", product_id: goal?.product_id ?? "", collection_id: goal?.collection_id ?? "",
    team_id: goal?.team_id ?? "", minimum_contribution: goal?.minimum_contribution ?? 1, target: goal?.target ?? "",
    starts_local: damascusInput(goal?.starts_at), ends_local: damascusInput(goal?.ends_at), max_winners: goal?.max_winners ?? "",
    active: !!goal?.active, voucher_kind: goal?.voucher_kind ?? "", voucher_value: goal?.voucher_value ?? "",
    voucher_cap: goal?.voucher_cap ?? "", voucher_days: goal?.voucher_days ?? 14,
  };
  let step = editing ? GOAL_STEPS.length - 1 : 0, reached = editing ? GOAL_STEPS.length - 1 : 0, direction = "forward";
  let simulation = { key: "", state: "idle", data: null, error: "" }, saving = false, saved = null, host = null, mounted = null;

  // The stepper is painted in place: the line fill transitions toward the current step and a check is drawn only on
  // the step that has just been completed.
  function stepItem(index) {
    const [, label] = GOAL_STEPS[index];
    const state = index < step || (saved && index <= step) ? "done" : index === step ? "current" : index <= reached ? "visited" : "upcoming";
    const jump = index <= reached && index !== step && !saved;
    const content = `<span class="goal-step-dot">${state === "done" ? check : `<b>${index + 1}</b>`}</span><span class="goal-step-label">${E(label)}</span>`;
    return { key: state + (jump ? ":jump" : ""), state, html: jump
      ? `<button type="button" data-goal-jump="${index}" aria-label="الخطوة ${index + 1}: ${E(label)}${state === "done" ? "، مكتملة" : ""}">${content}</button>`
      : `<span ${index === step ? 'aria-current="step"' : ""}>${content}</span>` };
  }
  function paintStepper() {
    let wrap = host.querySelector(".goal-stepper-wrap");
    if (!wrap) {
      host.insertAdjacentHTML("afterbegin", `<div class="goal-stepper-wrap"><span class="goal-stepper-track" aria-hidden="true"><span class="goal-stepper-fill"></span></span>
        <ol class="goal-stepper" aria-label="خطوات إنشاء الهدف">${GOAL_STEPS.map(([id], index) => `<li class="goal-step" data-step="${id}" data-index="${index}"></li>`).join("")}</ol></div>`);
      wrap = host.querySelector(".goal-stepper-wrap");
    }
    wrap.style.setProperty("--goal-progress", String(step / (GOAL_STEPS.length - 1)));
    for (const li of wrap.querySelectorAll(".goal-step")) {
      const item = stepItem(Number(li.dataset.index));
      if (li.dataset.key === item.key) continue;
      li.dataset.key = item.key; li.className = "goal-step " + item.state; li.innerHTML = item.html;
    }
  }

  function fields() {
    const metricItems = Object.entries(METRICS).map(([id, [title]]) => [id, title]);
    const productItems = [["", "كل المنتجات"], ...products.map((p) => [p.id, p.name])];
    const collectionItems = [["", "دون مجموعة"], ...collections.map((c) => [c.id, c.name])];
    const teamItems = [["", "كل الفرق"], ...teams.map((t) => [t.id, t.name])];
    const id = GOAL_STEPS[step][0];
    if (id === "basics") return `<div class="form-grid">
      ${input("title", "اسم الهدف كما تراه المشاركة", s.title, 'required maxlength="120" autocomplete="off"')}
      ${select("metric", "معيار الهدف", metricItems, s.metric, "يُحتسب من الطلبات المسلّمة بعد معالجة المرتجعات.")}
      ${select("product_id", "منتج محدد (اختياري)", productItems, s.product_id)}
      ${select("collection_id", "أو مجموعة منتجات (اختياري)", collectionItems, s.collection_id)}</div>`;
    if (id === "target") {
      const presets = [[7, "أسبوع"], [14, "أسبوعان"], [30, "شهر"]];
      return `<div class="form-grid">
      ${input("target", METRICS[s.metric]?.[1] ?? "العدد المطلوب", s.target, 'required type="number" min="1" step="1" inputmode="numeric"')}
      <div class="field goal-presets"><span>مدة سريعة من البداية</span><div class="goal-chip-row">${presets.map(([days, label]) =>
        `<button type="button" class="goal-chip" data-goal-days="${days}">${E(label)}</button>`).join("")}</div></div>
      ${input("starts_local", "البداية بتوقيت دمشق", s.starts_local, 'required type="datetime-local"')}
      ${input("ends_local", "النهاية بتوقيت دمشق", s.ends_local, 'required type="datetime-local"')}</div>`;
    }
    if (id === "audience") return `<div class="form-grid">
      ${select("team_id", "الفريق", teamItems, s.team_id, "يشمل الهدف المسوّقات المفعّلات ومشرفات الفرق المؤهّلات. تشارك المشرفة ضمن فريقها الأساسي بمبيعاتها الشخصية فقط.")}
      ${input("max_winners", "الحد الأقصى للفائزات (اختياري)", s.max_winners, 'type="number" min="1" step="1" inputmode="numeric"', "الحد مشترك بين المسوّقات والمشرفات. تُحسب الفائزة مرة واحدة حتى لو جمعت القسيمة والجائزة.")}
      ${s.metric === "team_orders" ? input("minimum_contribution", "الحد الأدنى للطلبات الشخصية", s.minimum_contribution, 'required type="number" min="1" step="1"', "تحتاج كل مسوّقة إلى هذه المساهمة من طلبات الفريق. للمشرفة تُحسب طلباتها الشخصية وحدها للهدف وللحد الأدنى.") : ""}</div>`;
    if (id === "reward") {
      const kinds = [["", "دون قسيمة"], ["fixed", "مبلغ ثابت إلى الرصيد"], ["percent", "نسبة من طلب قادم"]];
      return `<div class="form-grid">
      <fieldset class="goal-segment wide"><legend>قسيمة الهدف</legend>${kinds.map(([value, label]) =>
        `<label><input type="radio" name="voucher_kind" value="${value}"${s.voucher_kind === value ? " checked" : ""}><span>${E(label)}</span></label>`).join("")}</fieldset>
      ${s.voucher_kind ? `${input("voucher_value", s.voucher_kind === "fixed" ? "قيمة القسيمة (ل.س)" : "النسبة من قيمة المنتجات المؤهلة (%)", s.voucher_value,
        `required type="number" min="1" ${s.voucher_kind === "percent" ? 'max="100"' : ""} step="${s.voucher_kind === "percent" ? "0.5" : "1"}" inputmode="decimal"`,
        s.voucher_kind === "percent" ? "تُحسب من سعر المسوّقة أو سعر الإدارة للمشرفة، دون الربح الشخصي أو التوصيل." : "")}
      ${s.voucher_kind === "percent" ? input("voucher_cap", "الحد الأعلى للقسيمة (ل.س)", s.voucher_cap, 'required type="number" min="1" step="1" inputmode="numeric"') : ""}
      ${input("voucher_days", "مدة الصلاحية بالأيام من الإصدار", s.voucher_days, 'required type="number" min="1" max="365" step="1" inputmode="numeric"')}
      <div class="goal-ticket wide" aria-live="polite"><span class="goal-ticket-mark" aria-hidden="true">${s.voucher_kind === "percent" ? "%" : '<svg class="icon"><use href="/console-assets/icons.svg#wallet"></use></svg>'}</span><div><strong>${E(ticketTitle())}</strong>
        <small>${E(ticketNote())}</small></div></div>` : ""}
      ${select("reward_id", "جائزة عينية من المتجر (اختياري)", [["", "دون جائزة عينية"], ...rewards.filter((r) => r.kind !== "cash").map((r) => [r.id, r.name])], s.reward_id)}
      ${input("reward", "الجائزة وشروطها كما تراها المشاركة", s.reward, `maxlength="240" ${s.voucher_kind ? "" : "required"}`, s.voucher_kind ? "إن تُرك فارغًا يُكتب وصف القسيمة." : "")}</div>`;
    }
    return review();
  }
  function ticketTitle() { return voucherLabel(goalPreview()) || "قسيمة الهدف"; }
  function ticketNote() { return `تُصدر تلقائيًا للفائزة، وتُستخدم مرة واحدة خلال ${span(Number(s.voucher_days) || 0, "يوم")} من إصدارها.`; }
  function goalPreview() {
    return { voucher_kind: s.voucher_kind, voucher_value: Number(s.voucher_value) || 0, voucher_cap: Number(s.voucher_cap) || 0 };
  }
  function review() {
    let row;
    try { row = goalRow(s); } catch (error) { return `<p role="alert">${E(arabicError(error))}</p>`; }
    const team = teams.find((t) => t.id === row.team_id)?.name ?? "كل الفرق";
    const product = products.find((p) => p.id === row.product_id)?.name;
    const collection = collections.find((c) => c.id === row.collection_id)?.name;
    const prize = rewards.find((r) => r.id === row.reward_id)?.name;
    const section = (index, title, lines) => `<section class="goal-summary"><div class="goal-summary-head"><h4>${E(title)}</h4>
      <button type="button" class="button plain" data-goal-jump="${index}">تعديل<span class="sr-only"> ${E(title)}</span></button></div>
      <dl>${lines.filter(Boolean).map(([k, v]) => `<div><dt>${E(k)}</dt><dd>${E(v)}</dd></div>`).join("")}</dl></section>`;
    return `<div class="goal-review">
      <section class="goal-simulation" aria-labelledby="goal-simulation-title" aria-busy="${simulation.state === "loading"}">${simulationSection()}</section>
      <div class="goal-summaries">
      ${section(0, "الأساس", [["الاسم", row.title], ["المعيار", METRICS[row.metric]?.[0]], product && ["المنتج", product], collection && ["المجموعة", collection]])}
      ${section(1, "الرقم والفترة", [["المطلوب", number(row.target)], ["من", damascusInput(row.starts_at).replace("T", " ")], ["إلى", damascusInput(row.ends_at).replace("T", " ")]])}
      ${section(2, "الجمهور", [["الفريق", team], ["المشاركات", "المسوّقات والمشرفات"], ["مبيعات المشرفة", "الشخصية فقط ضمن فريقها الأساسي"], row.max_winners && ["الحد المشترك للفائزات", number(row.max_winners)], row.metric === "team_orders" && ["حد المشاركة", number(row.minimum_contribution)]])}
      ${section(3, "الجائزة", [["القسيمة", voucherLabel(row) || "دون قسيمة"], row.voucher_kind && ["الصلاحية", counted(row.voucher_days, "يوم") + " من الإصدار"], prize && ["جائزة عينية", prize], ["ما تراه المشاركة", row.reward]])}
      </div></div>`;
  }
  function simulationSection() {
    return `<div class="goal-summary-head"><h4 id="goal-simulation-title">المحاكاة قبل النشر</h4>
      ${simulation.state === "ready" ? '<button type="button" class="button plain" data-goal-simulate>إعادة الحساب</button>' : ""}</div>${simulationBody()}`;
  }
  function simulationBody() {
    if (simulation.state === "loading" || simulation.state === "idle") return `<div class="goal-sim-skeleton" aria-label="جارٍ حساب المحاكاة">
      <div class="goal-sim-tiles">${"<span></span>".repeat(3)}</div>${'<span class="bar"></span>'.repeat(4)}</div>`;
    if (simulation.state === "error") return `<div class="goal-sim-error" role="alert"><p>${E(simulation.error)}</p>
      <button type="button" class="button secondary" data-goal-simulate>إعادة المحاولة</button></div>`;
    const d = simulation.data, max = Math.max(1, ...d.distribution.map((b) => b.count));
    const voucherNote = s.voucher_kind === "percent" ? `<small>الحد الأعلى ${E(money(d.voucher_max))} إن استُخدمت كل القسائم بحدها.</small>` : "";
    return `<p class="goal-sim-caption">لو أُطلق هذا الهدف خلال آخر ${span(d.window.days, "يوم")} من الطلبات المسلّمة:</p>
      <div class="goal-sim-tiles">
        <div><small>الفائزات المتوقّعات</small><strong>${E(number(d.winners))} <span>من ${E(number(d.audience))}</span></strong>${d.capped ? `<small>بلغته ${E(number(d.reached))}، ويحدّه عدد الفائزات</small>` : ""}</div>
        <div><small>التكلفة المتوقعة للجوائز</small><strong>${E(money(d.total_cost))}</strong>${voucherNote}</div>
        <div><small>الوسيط من الهدف</small><strong>${E(number(d.median))} <span>من ${E(number(Number(s.target)))}</span></strong></div>
      </div>
      ${d.marketers != null && d.supervisors != null ? `<p class="goal-sim-caption">المسوّقات ${E(number(d.marketers))} · مشرفات الفرق ${E(number(d.supervisors))}</p>` : ""}
      <div class="goal-sim-bars" role="list" aria-label="توزيع المشاركات حسب التقدم">${d.distribution.map((b, index) =>
        `<div role="listitem" class="goal-sim-row${b.key === "reached" ? " reached" : ""}" style="--share:${b.count / max};--delay:${index * 70}ms">
          <span>${E(BUCKETS[b.key] ?? b.key)}</span><span class="goal-sim-bar" aria-hidden="true"><i></i></span><b>${E(number(b.count))}</b></div>`).join("")}</div>
      ${d.leaders.length ? `<details class="goal-sim-leaders"><summary>الأقرب إلى الهدف</summary><ol>${d.leaders.map((l) =>
        `<li><span>${E(participantName(l))}</span><b>${E(number(l.progress))}</b></li>`).join("")}</ol></details>` : ""}
      <p class="goal-sim-note">المحاكاة من السجل الفعلي وليست وعدًا بالنتيجة. ${d.audience ? "" : "لا توجد مشاركات مؤهّلات ضمن هذا النطاق."}</p>`;
  }
  function footer() {
    if (saved) return "";
    const last = step === GOAL_STEPS.length - 1;
    return `<div class="goal-wizard-footer">
      <button type="button" class="button secondary" data-goal-nav="${step ? "back" : "cancel"}">${step ? "السابق" : "رجوع"}</button>
      <span class="goal-wizard-count">الخطوة ${step + 1} من ${GOAL_STEPS.length}</span>
      ${last ? `<div class="button-row"><button type="submit" class="button secondary" value="draft"${saving ? " disabled" : ""}>حفظ كمسودة</button>
        <button type="submit" class="button primary" value="publish"${saving || simulation.state !== "ready" ? " disabled" : ""}>${saving ? "جارٍ الحفظ…" : editing && s.active ? "حفظ ونشر" : "نشر الهدف"}</button></div>`
        : `<button type="submit" class="button primary" value="next">التالي</button>`}</div>`;
  }
  function render(focus = false) {
    if (!host?.isConnected) return;
    paintStepper();
    let body = host.querySelector(".goal-body-slot");
    if (!body) { host.insertAdjacentHTML("beforeend", '<div class="goal-body-slot"></div>'); body = host.querySelector(".goal-body-slot"); }
    if (saved) {
      body.innerHTML = `<div class="goal-saved" role="status"><span class="goal-saved-mark" aria-hidden="true">${check}</span>
        <h3 tabindex="-1">${saved === "publish" ? "نُشر الهدف" : "حُفظت المسودة"}</h3>
        <p>${saved === "publish" ? "يظهر للمسوّقات والمشرفات المشمولات في «أهدافي» خلال فترة الهدف." : "تظهر المسودة للإدارة فقط حتى تنشريها."}</p>
        <button type="button" class="button primary" data-goal-nav="done">العودة إلى الأهداف</button></div>`;
      body.querySelector("h3")?.focus({ preventScroll: true });
      return;
    }
    body.innerHTML = `<form class="goal-wizard-form" novalidate>
      <div class="goal-step-body ${direction}" data-goal-step="${GOAL_STEPS[step][0]}">
      <h3 class="goal-step-title" tabindex="-1">${E(GOAL_STEPS[step][1])}</h3>
      <p class="sr-only" role="status">الخطوة ${step + 1} من ${GOAL_STEPS.length}: ${E(GOAL_STEPS[step][1])}</p>
      <p data-goal-error role="alert" class="goal-error" hidden></p>${fields()}</div>${footer()}</form>`;
    // Only a step change slides; later repaints of the same step (simulation, saving) stay still.
    direction = "none";
    if (focus) body.querySelector(".goal-step-title")?.focus({ preventScroll: true });
  }
  /** Repaints the simulation and the footer of the review in place, or the whole step elsewhere. */
  function paintReview() {
    const section = host?.querySelector(".goal-simulation"), bar = host?.querySelector(".goal-wizard-footer");
    if (!section || !bar || GOAL_STEPS[step][0] !== "review") { render(); return; }
    section.setAttribute("aria-busy", String(simulation.state === "loading"));
    section.innerHTML = simulationSection();
    bar.outerHTML = footer();
  }
  function read(form) {
    for (const element of form.elements) {
      if (!element.name || !(element.name in s)) continue;
      if (element.type === "radio") { if (element.checked) s[element.name] = element.value; } else s[element.name] = element.value;
    }
  }
  function go(index) {
    direction = index >= step ? "forward" : "back";
    step = Math.max(0, Math.min(GOAL_STEPS.length - 1, index));
    reached = Math.max(reached, step);
    render(true);
    if (GOAL_STEPS[step][0] === "review") void simulate();
  }
  function fail(form, message) {
    const alert = form.querySelector("[data-goal-error]");
    alert.hidden = false; tellForm(alert, message);
  }
  async function simulate(force = false) {
    let row;
    try { row = goalRow(s); } catch (error) { simulation = { key: "", state: "error", data: null, error: error.message }; paintReview(); return; }
    const key = JSON.stringify({ ...row, title: "", reward: "", active: false });
    if (!force && simulation.key === key && simulation.state === "ready") { paintReview(); return; }
    simulation = { key, state: "loading", data: null, error: "" };
    paintReview();
    try {
      const data = await backend.rpc("admin_goal_simulation", { p_goal: row });
      if (simulation.key !== key) return;
      simulation = { key, state: "ready", data, error: "" };
    } catch (error) {
      if (simulation.key !== key) return;
      simulation = { key, state: "error", data: null, error: arabicError(error, "تعذّر حساب المحاكاة.") };
    }
    if (GOAL_STEPS[step][0] === "review") paintReview();
  }
  async function submit(form, action) {
    read(form);
    if (action === "next") {
      if (!checkForm(form)) return;
      if (GOAL_STEPS[step][0] === "target") {
        try {
          if (Date.parse(damascusTime(s.ends_local)) <= Date.parse(damascusTime(s.starts_local))) return void showFieldErrors(form, [[form.elements.ends_local, "يلزم جعل النهاية بعد البداية."]]);
        } catch (error) { return fail(form, error.message); }
      }
      go(step + 1);
      return;
    }
    const missing = firstIncomplete(s);
    if (missing >= 0) { go(missing); return; }
    let row;
    try { row = { ...goalRow(s), active: action === "publish" }; } catch (error) { return fail(form, error.message); }
    saving = true; setBusy?.(true); paintReview();
    try {
      const response = await backend.client.from("marketer_sales_goals").upsert(row, { onConflict: "id" });
      if (response.error) throw arabicFailure(response.error, "تعذّر حفظ الهدف. يمكن إعادة المحاولة.");
      s.active = row.active; saved = action; setDirty?.(false);
      onSaved?.(row);
    } catch (error) {
      saving = false; paintReview();
      const current = host.querySelector("form");
      if (current) fail(current, arabicError(error, "تعذّر حفظ الهدف."));
      return;
    } finally { setBusy?.(false); }
    saving = false; render();
  }

  return {
    get step() { return step; },
    mount(element) {
      mounted?.abort();
      host = element; mounted = new AbortController(); host.innerHTML = "";
      const { signal } = mounted;
      host.addEventListener("click", (event) => {
        const target = event.target.closest("[data-goal-jump],[data-goal-nav],[data-goal-days],[data-goal-simulate]");
        if (!target || saving) return;
        const form = host.querySelector("form");
        if (form) read(form);
        if (target.dataset.goalJump) go(Number(target.dataset.goalJump));
        else if (target.dataset.goalNav === "back") go(step - 1);
        else if (target.dataset.goalNav === "cancel" || target.dataset.goalNav === "done") onCancel?.(target.dataset.goalNav);
        else if (target.dataset.goalDays) {
          const start = s.starts_local || damascusInput(new Date().toISOString());
          s.starts_local = start;
          s.ends_local = damascusInput(new Date(Date.parse(damascusTime(start)) + Number(target.dataset.goalDays) * DAY).toISOString());
          setDirty?.(true); render();
          host.querySelector('[name="ends_local"]')?.focus({ preventScroll: true });
        } else if (target.hasAttribute("data-goal-simulate")) void simulate(true);
      }, { signal });
      host.addEventListener("input", (event) => {
        const form = event.target.closest("form");
        if (!form) return;
        read(form); setDirty?.(true);
        if (event.target.name === "voucher_value" || event.target.name === "voucher_cap" || event.target.name === "voucher_days") {
          const ticket = host.querySelector(".goal-ticket");
          if (ticket) { ticket.querySelector("strong").textContent = ticketTitle(); ticket.querySelector("small").textContent = ticketNote(); }
        }
      }, { signal });
      host.addEventListener("change", (event) => {
        const form = event.target.closest("form");
        if (!form) return;
        read(form);
        // Choices that change which fields exist re-render the step in place.
        if (event.target.name === "voucher_kind" || event.target.name === "metric") {
          if (event.target.name === "voucher_kind" && s.voucher_kind === "percent" && Number(s.voucher_value) > 100) s.voucher_value = "";
          direction = "none"; render();
          host.querySelector(`[name="${event.target.name}"]${event.target.type === "radio" ? ":checked" : ""}`)?.focus({ preventScroll: true });
        }
      }, { signal });
      host.addEventListener("submit", (event) => {
        event.preventDefault();
        event.stopPropagation();
        if (saving) return;
        void submit(event.target, event.submitter?.value || "next");
      }, { signal });
      render();
      if (GOAL_STEPS[step][0] === "review" && simulation.state !== "ready") void simulate();
    },
    destroy() { mounted?.abort(); host = null; },
  };
}
