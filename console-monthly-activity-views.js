import { prizeFields, PRIZE_TYPES, prizeDescription } from "./console-prize-config.js";
// The monthly activity follows the same drawer, feedback and keyboard patterns as the Plus centre.
import { escapeHTML as E, number as N, money, longDateTime, shortDate, counted } from "./console-model.js";
import { latinDigits } from "./console-catalogue.js";
import { icon,noRows } from "./console-views.js";
import { datePreview, drawerFoot, drawerHead, emptyState, errorState, skeleton } from "./console-club-views.js";
import { resultOf } from "./console-results.js";

export const MONTHLY_METRICS = {
  orders: { label: "عدد الطلبات المسلّمة", unit: "طلب" },
  product: { label: "عدد قطع منتج مسلّمة", unit: "قطعة", product: true },
  value: { label: "قيمة طلب مسلّم واحد", unit: "ل.س" },
  province: { label: "تسليم طلبات في محافظة", unit: "طلب", province: true },
  product_province: { label: "تسليم منتج في محافظة", unit: "قطعة", product: true, province: true },
  offers: { label: "تسليم طلبات فيها عروض مختارة", unit: "طلب", offers: true },
};
const FILTERS = [["all", "الكل"], ["draft", "المسودات"], ["active", "المنشورة"], ["closed", "المغلقة"]];
const OFFER_STATUS = { active: "فعّال", scheduled: "مجدول", draft: "مسودة", ended: "منتهٍ" };
const fmt = (amount) => `<bdi>${E(N(amount))}</bdi>`;
const action = (text, id, value = "", variant = "secondary", glyph = "", disabled = false) =>
  `<button type="button" class="button ${variant}" data-club-act="monthly-${id}"${value !== "" ? ` data-id="${E(value)}"` : ""}${disabled ? " disabled" : ""}>${glyph ? icon(glyph) : ""}<span>${E(text)}</span></button>`;

function stateLabel(row, now) {
  if (row.state === "closed") return ["مغلقة", "gray"];
  if (row.state === "draft") return ["مسودة", "gray"];
  if (Date.parse(row.starts_at) > now) return ["مجدولة", "palegold"];
  if (Date.parse(row.ends_at) <= now) return [Date.parse(row.claim_until) > now ? "مهلة استلام الجائزة" : "منتهية", "sage"];
  return ["نشطة", "green"];
}
const status = (row, now) => {
  const [text, tone] = stateLabel(row, now);
  return `<span class="club-status ${tone}"><i aria-hidden="true"></i>${text}</span>`;
};

// A voucher's internal value can be 1 even when it represents a multi-unit gift.
function prizeHeadline(row) {
  const kind = row.reward_kind ?? "points";
  if (kind === "points") {
    const points = Number(row.reward_points);
    if (points === 1) return "نقطة واحدة";
    if (points === 2) return "نقطتان";
    return `${fmt(points)} ${points >= 3 && points <= 10 ? "نقاط" : "نقطة"}`;
  }
  if (kind === "cash") return `رصيد مالي · ${fmt(row.reward_value)} ل.س`;
  if (kind === "invoice_percent") return `خصم ${fmt(row.reward_value)}% من الفاتورة`;
  if (kind === "product_amount" || kind === "product_credit") return `${E(PRIZE_TYPES[kind])} · ${fmt(row.reward_value)} ل.س`;
  return E(PRIZE_TYPES[kind]);
}

function campaignCard(row, editable, now, settled) {
  const inTime = Date.parse(row.ends_at) > now;
  return `<article class="monthly-card${settled === row.id ? " is-settled" : ""}">
    <div class="monthly-card-heading"><span class="round-icon green" aria-hidden="true">${icon("calendar-blank")}</span><div class="monthly-grow"><h3>${E(row.title)}</h3><p>${E(shortDate(row.starts_at))} ← ${E(shortDate(row.ends_at))}</p></div>${status(row, now)}</div>
    <dl class="monthly-card-facts"><div><dt>المهمات</dt><dd>${fmt(row.steps?.length ?? 0)}</dd></div>
      <div><dt>جائزة الإكمال</dt><dd>${prizeHeadline(row)}</dd></div>
      <div><dt>الملتحقات</dt><dd>${fmt(row.enrolled ?? 0)} من ${fmt(row.capacity)}</dd></div>
      <div><dt>استلمن الجائزة</dt><dd>${fmt(row.claimed ?? 0)}</dd></div></dl>
    <div class="monthly-card-actions">${action("تفاصيل النشاط", "detail", row.id)}
      ${editable && row.state === "draft" ? action("تعديل المسودة", "edit", row.id, "secondary", "note-pencil") : ""}
      ${editable && row.state === "active" && inTime ? action("إيقاف النشاط", "close", row.id, "danger-quiet") : ""}
    </div></article>`;
}

export function monthlyList({ rows, state, error, filter, editable, settled }, now = Date.now()) {
  if (state === "idle" || state === "loading") return skeleton("monthly-activities");
  if (state === "error") return errorState(error, "monthly-reload", "يمكن إعادة تحميل الأنشطة الشهرية.");
  const results = rows.filter((r) => filter === "all" || r.state === filter);
  return `<section class="monthly-workspace" aria-labelledby="monthly-heading">
    <header class="monthly-heading"><div><h2 id="monthly-heading">النشاط الشهري</h2><p>مهمات متتابعة تُختتم بنقاط أو رصيد مالي أو منتج أو قسيمة.</p></div>${editable ? action("نشاط جديد", "new", "", "primary", "plus") : ""}</header>
    <div class="club-chips" role="group" aria-label="فلاتر الأنشطة">${FILTERS.map(([key, label]) => `<button type="button" class="club-chip" data-club-act="monthly-filter" data-id="${key}" aria-pressed="${filter === key}">${label}</button>`).join("")}</div>
    ${results.length ? `<div class="monthly-card-grid"${resultOf(results.length, "نشاط")}>${results.map((row) => campaignCard(row, editable, now, settled)).join("")}</div>`
      : noRows({ filtered: !!rows.length, clear: action("مسح البحث والفلاتر", "filter", "all", "secondary", "x"), title: "لا أنشطة بعد",
        text: editable ? "يبدأ النشاط بمسودة فيها فترته وجائزته وترتيب مهماته." : "تظهر الأنشطة الشهرية هنا بعد إعدادها.", icon: "calendar-blank", draw: emptyState })}
  </section>`;
}

const field = (name, label, value, attributes = "", hint = "") => `<label class="field"><span>${E(label)}</span><input name="${name}" value="${E(value ?? "")}" ${attributes}>${hint ? `<small>${E(hint)}</small>` : ""}</label>`;
const area = (name, label, value, attributes = "") => `<label class="field"><span>${E(label)}</span><textarea name="${name}" rows="2" ${attributes}>${E(value ?? "")}</textarea></label>`;
const dateField = (name, label, value) => `<label class="field monthly-date"><span>${E(label)}</span><input required type="datetime-local" name="${name}" value="${E(value ?? "")}"><small class="club-date-preview" data-date-preview aria-live="polite">${E(datePreview(value))}</small></label>`;
const option = (id, label, value) => `<option value="${E(id)}"${String(id) === String(value) ? " selected" : ""}>${E(label)}</option>`;
function select(name, label, choices, value, required = false) {
  const missing = value && !choices.some(([id]) => id === value);
  return `<label class="field"><span>${E(label)}</span><select name="${name}"${required ? " required" : ""}>
    ${option("", "اختيار…", value)}${missing ? option(value, "الخيار المحفوظ لم يعد في القائمة", value) : ""}
    ${choices.map(([id, title]) => option(id, title, value)).join("")}</select></label>`;
}
const selectedName = (items, id, fallback = "") => items.find(([key]) => key === id)?.[1] || fallback;
const offerName = (options, step, id) => options.offers.find((o) => o.id === id)?.title || step.offer_labels?.[id] || "عرض محدّد";

function offersField(step, i, options) {
  const picked = step.offer_ids ?? [];
  const unavailable = picked.filter((id) => !options.offers.some((o) => o.id === id));
  const loading = options.offerState === "loading" || options.offerState === "idle";
  const wait = loading ? `<p class="monthly-field-note" role="status"><span class="monthly-load-mark" aria-hidden="true">${icon("leaf")}</span>جارٍ تحميل عروض المنتجات…</p>` :
    options.offerState === "error" ? `<p class="monthly-field-note" role="alert">تعذّر تحميل عروض المنتجات.</p>${action("إعادة تحميل العروض", "offers-retry")}` : "";
  const choices = options.offers.length ? `<ul class="monthly-picker-list">${options.offers.map((o) =>
    `<li><label class="monthly-choice"><input type="checkbox" name="offer_ids-${i}" value="${E(o.id)}"${picked.includes(o.id) ? " checked" : ""}><span>${E(o.title)}<small>${E(OFFER_STATUS[o.status] ?? "عرض محفوظ")}${o.ends_at ? ` · ${E(shortDate(o.ends_at))}` : ""}</small></span></label></li>`).join("")}</ul>`
    : options.offerState === "ready" ? '<p class="monthly-field-note">لا توجد عروض منتجات متاحة للاختيار حاليًا.</p>' : "";
  const stale = unavailable.length ? `<div class="monthly-picker-stale">${unavailable.map((id) =>
    `<label class="monthly-choice"><input type="checkbox" name="offer_ids-${i}" value="${E(id)}" checked><span>${E(offerName(options, step, id))}<small>اختيار محفوظ</small></span></label>`).join("")}</div>` : "";
  return `<fieldset class="monthly-offers wide" data-monthly-offers="${i}"><legend>العروض المؤهلة</legend><p class="monthly-field-note">يلزم اختيار عرضين على الأقل. يكفي وجود أحدها في الطلب المؤهل، ويجب أن تتقاطع مدة العرض مع فترة النشاط عند نشره.</p>
    ${choices ? `<label class="field monthly-offer-search"><span>البحث في العروض</span><input type="search" data-monthly-offer-search="${i}" autocomplete="off" placeholder="اسم العرض"></label>` : ""}
    <output class="monthly-selection" data-monthly-offer-count="${i}" aria-live="polite">${counted(picked.length, "عرض", "محدد")}</output>
    ${wait}${choices}${stale}<p class="monthly-field-note" data-monthly-offer-empty hidden>لا توجد عروض مطابقة للبحث.</p>
    <p class="club-form-error" role="alert" tabindex="-1" data-monthly-offer-error hidden></p>
  </fieldset>`;
}

function pathFields(step, i, options, limits) {
  const type = MONTHLY_METRICS[step.metric] ?? MONTHLY_METRICS.orders;
  return `${field(`step_title-${i}`, "عنوان المهمة", step.title, `required maxlength="${limits.stepTitle}"`)}
      ${select(`metric-${i}`, "المقياس", Object.entries(MONTHLY_METRICS).map(([key, metric]) => [key, metric.label]), step.metric, true)}
      ${field(`target-${i}`, type === MONTHLY_METRICS.value ? "الحد الأدنى لطلب واحد (ل.س)" : `الحد المطلوب (${type.unit})`, step.target, `required inputmode="${step.metric === "value" ? "decimal" : "numeric"}" dir="ltr"`, step.metric === "value" ? "قيمة منتجات الطلب بعد الخصومات والمرتجعات، دون التوصيل." : "")}
      ${type.product ? select(`product_id-${i}`, "المنتج", options.products, step.product_id, true) : ""}
      ${type.province ? select(`province_id-${i}`, "المحافظة", options.provinces, step.province_id, true) : ""}
      ${type.offers ? offersField(step, i, options) : ""}
      <div class="wide">${area(`step_description-${i}`, "وصف المهمة في التطبيق", step.description, `maxlength="${limits.stepDescription}"`)}</div>`;
}

function missionEditor(step, i, draft, options, limits) {
  const count = draft.steps.length;
  const pinned = !!draft.steps[1]?.alternative;
  const paired = !!step.alternative;
  const type = MONTHLY_METRICS[step.metric] ?? MONTHLY_METRICS.orders;
  const expanded = draft.open === i;
  const summary = paired ? `مساران · ${type.label} أو ${MONTHLY_METRICS[step.alternative.metric]?.label ?? "اختيار المقياس"}` : type.label;
  return `<article class="monthly-mission${expanded ? " is-open" : ""}">
    <div class="monthly-mission-heading">
      <button type="button" class="monthly-mission-toggle" data-club-act="monthly-step" data-id="${i}" aria-expanded="${expanded}" aria-controls="monthly-mission-${i}">
        <span class="monthly-step-number">${E(N(i + 1))}</span><span class="monthly-mission-summary"><strong>${E(step.title || `المهمة ${N(i + 1)}`)}</strong><small>${E(summary)}</small></span>${icon("caret-down")}
      </button>
      <div class="monthly-reorder" aria-label="ترتيب المهمة ${N(i + 1)}">
        <button type="button" class="button icon-button" data-club-act="monthly-up" data-id="${i}" aria-label="تقديم المهمة ${N(i + 1)}"${i === 0 || (i === 1 && pinned) ? " disabled" : ""}>${icon("caret-up")}</button>
        <button type="button" class="button icon-button" data-club-act="monthly-down" data-id="${i}" aria-label="تأخير المهمة ${N(i + 1)}"${i === count - 1 || (i === 0 && pinned) ? " disabled" : ""}>${icon("caret-down")}</button>
      </div>
    </div>
    <div class="form-grid monthly-mission-fields" id="monthly-mission-${i}"${expanded ? "" : " hidden"}>
      ${paired ? `
        <p class="monthly-route-note wide">تختار المشاركة مسارًا واحدًا. يبدأ الاحتساب عند تأكيده، وتبقى الجائزة واحدة.</p>
        <fieldset class="monthly-route wide"><legend>المسار الأول</legend><div class="form-grid">${pathFields(step, i, options, limits)}</div></fieldset>
        <fieldset class="monthly-route wide"><legend>المسار الثاني</legend><div class="form-grid">${pathFields(step.alternative, `alt-${i}`, options, limits)}</div>
          ${action("إزالة المسار الثاني", "remove-route", String(i), "danger-quiet")}
        </fieldset>` : pathFields(step, i, options, limits)}
      ${i === 0 && pinned ? '<p class="monthly-field-note wide">يجب أن تبدأ الحملة بمسار واحد. لتغيير ترتيب هذه المهمة أو إزالتها، يلزم جعل المهمة الثانية بمسار واحد أولًا.</p>' : ""}
      ${count > limits.minSteps ? `<div class="wide monthly-mission-actions">
        ${i > 0 && options.choices && !paired ? action("إضافة مسار ثانٍ", "add-route", String(i), "secondary", "plus") : ""}
        ${action(paired ? "إزالة المهمة بمساريها" : "إزالة المهمة من المسودة", "remove", String(i), "danger-quiet", "", i === 0 && pinned)}
      </div>` : ""}
    </div>
  </article>`;
}

export function monthlyForm(draft, options, limits) {
  return `<form data-programme-form="monthly-activity" class="club-drawer-form monthly-editor" novalidate>
    ${drawerHead(draft.id ? "تعديل مسودة النشاط" : "إعداد نشاط شهري", "تُفتح المهمات للمسوّقة بالترتيب بعد اعتماد المهمة السابقة.")}
    <div class="club-drawer-body">
      <section class="monthly-editor-section">
        <h3>الفترة وبيانات النشاط</h3>
        <div class="form-grid">
          <div class="wide">${field("title", "عنوان النشاط", draft.title, `required maxlength="${limits.title}"`)}</div>
          <div class="wide">${area("description", "وصف النشاط في التطبيق", draft.description, `maxlength="${limits.description}"`)}</div>
          ${dateField("starts_at", "بداية النشاط بتوقيت دمشق", draft.starts_at)}
          ${dateField("ends_at", "نهاية احتساب المهمات", draft.ends_at)}
          ${dateField("claim_until", "آخر موعد لاستلام الجائزة", draft.claim_until)}
          ${field("capacity", "أقصى عدد من الملتحقات", draft.capacity, 'required inputmode="numeric" dir="ltr"', "يُحجز مقعد لكل مشاركة عند بدء النشاط.")}
        </div>
      </section>
      <section class="monthly-editor-section">
        <h3>جائزة الإكمال</h3>
        <div class="form-grid">
          <div class="wide">${field("reward_label", "اسم الجائزة", draft.reward_label, `required maxlength="${limits.title}"`)}</div>
          ${prizeFields({kind:draft.reward_kind,value:draft.reward_value,terms:draft.reward_terms},options)}
          ${field("reward_points", "النقاط لكل مشاركة", draft.reward_points, 'required inputmode="numeric" dir="ltr"')}
          ${field("reward_days", "صلاحية النقاط بعد استلامها (يوم)", draft.reward_days, 'required inputmode="numeric" dir="ltr"')}
          <p class="monthly-field-note wide" data-monthly-points-preview aria-live="polite">${E(rewardPreview(draft))}</p>
        </div>
      </section>
      <section class="monthly-editor-section">
        <div class="monthly-subhead"><div><h3>ترتيب المهمات <span class="club-count">${E(N(draft.steps.length))}</span></h3><p>${options.choices ? "يمكن إتاحة مسارين للمهمة بدءًا من المهمة الثانية." : "تتقدّم المشاركة مهمة واحدة في كل مرة."}</p></div>
          ${action("إضافة مهمة", "add", "", "secondary", "plus", draft.steps.length >= limits.maxSteps)}</div>
        <div class="monthly-missions">${draft.steps.map((step, i) => missionEditor(step, i, draft, options, limits)).join("")}</div>
      </section>
      <p class="club-form-error" data-form-error role="alert" tabindex="-1" hidden></p>
    </div>
    ${drawerFoot("معاينة قبل الحفظ")}
  </form>`;
}

export function rewardPreview(draft) {
  if (draft.reward_kind === "cash") {
    const capacity = Number(latinDigits(draft.capacity).replaceAll(",", ""));
    const total = Math.round(Number(draft.reward_value) * 100) * capacity / 100;
    return total > 0 && Number.isFinite(total)
      ? `سقف الالتزام ${money(total)} عند استلام جميع الجوائز.`
      : "يظهر سقف الالتزام عند إدخال الرصيد وعدد الملتحقات.";
  }
  if (draft.reward_kind && draft.reward_kind !== "points") return `${PRIZE_TYPES[draft.reward_kind]} · حق واحد لكل مشاركة مكتملة، وفق شروط الجائزة.`;
  const values = [draft.reward_points, draft.capacity].map((value) => latinDigits(value).trim());
  const valid = values.every((value) => /^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(value));
  const total = valid ? Number(values[0].replaceAll(",", "")) * Number(values[1].replaceAll(",", "")) : NaN;
  return total > 0 && Number.isFinite(total) ? `سقف الحملة ${counted(total, "نقطة")} عند استلام جميع الجوائز.` : "يظهر سقف نقاط الحملة عند إدخال الجائزة وعدد الملتحقات.";
}

function requirement(step, options) {
  const type = MONTHLY_METRICS[step.metric] ?? MONTHLY_METRICS.orders;
  const n = Number(step.target);
  if (step.metric === "value") return `صافي منتجات طلب واحد بقيمة ${money(n)} على الأقل بعد الخصومات والمرتجعات، دون التوصيل.`;
  const count = type.product
    ? n === 1 ? "قطعة واحدة" : n === 2 ? "قطعتان" : `${N(n)} ${n <= 10 ? "قطع" : "قطعة"}`
    : n === 1 ? "طلب واحد" : n === 2 ? "طلبان" : `${N(n)} ${n <= 10 ? "طلبات" : "طلب"}`;
  const parts = [count];
  if (type.product) parts.push(selectedName(options.products, step.product_id, step.product_name || "المنتج المحدد"));
  if (type.province) parts.push(selectedName(options.provinces, step.province_id, step.province_name || "المحافظة المحددة"));
  if (type.offers) {
    const offers = step.offer_names ?? (step.offer_ids ?? []).map((id) => offerName(options, step, id));
    parts.push(`يكفي أن يتضمّن كل طلب أحد هذه العروض · ${offers.join("، ")}`);
  }
  return `${type.label} · ${parts.join(" · ")}`;
}
function routeSummary(step, options) {
  return `<strong>${E(step.title)}</strong><p>${E(requirement(step, options))}</p>${step.description ? `<p>${E(step.description)}</p>` : ""}`;
}

function missionSummary(steps, options) {
  return `<ol class="monthly-preview-steps">${steps.map((step, index) => `<li><span class="monthly-step-number" aria-hidden="true">${E(N(index + 1))}</span><div>
    ${routeSummary(step, options)}
    ${step.alternative ? `<span class="monthly-route-or">أو</span>${routeSummary(step.alternative, options)}` : ""}
  </div></li>`).join("")}</ol>`;
}

function routePreview(step, options, index, mode) {
  const second = mode.endsWith("-second");
  const chosen = second ? step.alternative : step;
  const title = second ? "المسار الثاني" : "المسار الأول";
  if (mode === "preview") {
    return `<div class="monthly-route-note"><strong>المهمة ${N(index + 1)} · اختاري مساركِ</strong>
      <p>يبدأ احتساب مسار واحد عند تأكيده. يمكنكِ مراجعة الشرطين قبل التثبيت.</p></div>
      <div class="monthly-route-options">${[step, step.alternative].map((path, i) => `
        <div>${routeSummary(path, options)}
          ${action(i ? "اختيار المسار الثاني" : "اختيار المسار الأول", i ? "choose-second" : "choose-first", String(index))}
        </div>`).join("")}</div>`;
  }
  const confirmed = mode.startsWith("confirm-");
  return `<div class="monthly-route-note"><strong>${title} · ${confirmed ? "تمّ التثبيت في المعاينة" : "راجعي اختياركِ"}</strong>
      <div>${routeSummary(chosen, options)}</div>
      ${confirmed ? "" : "<p>بعد التأكيد سيُحتسب هذا المسار وحده من وقت التثبيت.</p>"}</div>
    <div class="monthly-ticket-next">
      ${confirmed ? action("محاكاة إتمام المهمة", "cover", String(index + 1), "secondary", "check-circle")
        : action("تثبيت المسار في المعاينة", second ? "confirm-second" : "confirm-first", String(index))}
      ${action(confirmed ? "إعادة تجربة الاختيار" : "مراجعة المسارين", "preview", String(index))}
    </div>`;
}

// Use the validated draft or the read-only campaign. Never model a real enrolment or claim.
export function monthlyTicket(row, options, index, mode = "preview") {
  const count = row.steps.length;
  const prize = index === count;
  const step = row.steps[index];
  const covered = mode === "cover";
  if (!covered && step?.alternative) return routePreview(step, options, index, mode);
  const label = covered ? `اكتملت المهمة ${N(index)} من ${N(count)}` : prize ? "جائزة الإكمال" : `المهمة ${N(index + 1)} من ${N(count)}`;
  const title = covered ? (prize ? "اكشفي جائزتكِ" : "اكتشفي المهمة التالية") : (prize ? row.reward_label : step.title);
  const body = covered ? "في التطبيق، امسحي 60% من الغطاء أو اضغطي زر الكشف."
    : prize ? prizeDescription(row, options) : requirement(step, options);
  const next = covered ? action(prize ? "كشف الجائزة" : "كشف المهمة", "preview", String(index), "secondary", "star-four")
    : prize ? action("إعادة التجربة", "preview", "0", "secondary", "clock-counter-clockwise")
    : action("محاكاة إتمام المهمة", "cover", String(index + 1), "secondary", "check-circle");
  return `<div class="monthly-ticket${covered ? " is-covered" : ""}">
    <div class="monthly-ticket-stub" aria-hidden="true">${prize ? icon("gift") : `<bdi>${String(index + 1).padStart(2, "0")}</bdi>${icon("leaf")}`}</div>
    <div class="monthly-ticket-face">
      <strong>${label}</strong>
      <h4>${E(title)}</h4>
      ${prize && !covered ? `<strong>${prizeHeadline(row)}</strong>` : ""}
      <p>${E(body)}</p>
      ${!covered && !prize && step.description ? `<p>${E(step.description)}</p>` : ""}
      ${!covered && prize && row.reward_kind === "product_delivery" ? "<p>بعد تثبيت الجائزة، تطلب المشاركة استلام المنتج من «قسائمي».</p>" : ""}
    </div>
  </div><div class="monthly-ticket-next">${next}</div>`;
}

function journeyPreview(row, options) {
  if (!row.steps?.length) return "";
  const stations = [...row.steps, null].map((step, index) =>
    `<button type="button" class="monthly-station" data-club-act="monthly-preview" data-id="${index}" aria-pressed="${index === 0}"
      aria-controls="monthly-ticket" aria-label="${step ? `معاينة المهمة ${N(index + 1)}` : "معاينة الجائزة"}">${step ? N(index + 1) : icon("gift")}</button>`
  ).join("");
  return `<section class="monthly-simulation" aria-labelledby="monthly-simulation-title">
    <div><h3 id="monthly-simulation-title">يمكن تجربة مسار المشاركة</h3>
      <p>اختيار محطة أو حاكي إتمام المهام. لا تُسجّل المعاينة أي إنجاز ولا تصرف جائزة.</p></div>
    <div class="monthly-stations" role="group" aria-label="محطات النشاط">${stations}</div>
    <div id="monthly-ticket" aria-live="polite" aria-atomic="true">${monthlyTicket(row, options, 0)}</div>
  </section>`;
}

export function monthlyDetails(row, options, editable, now, review = false) {
  const canActivate = editable && row.state === "draft" && Date.parse(row.ends_at) > now;
  const canClose = editable && row.state === "active" && Date.parse(row.ends_at) > now;
  return `<${review ? 'form data-programme-form="monthly-activity-review"' : 'div'} class="club-drawer-form monthly-editor">
    ${drawerHead(review ? "معاينة المسودة" : "تفاصيل النشاط", review ? "يلزم مراجعة المهمات والجائزة ومواعيدها قبل حفظ المسودة." : "")}
    <div class="club-drawer-body">
      <section class="monthly-preview">
        <div class="monthly-preview-title"><div class="monthly-grow"><h3>${E(row.title)}</h3>${row.description ? `<p>${E(row.description)}</p>` : ""}</div>${status(row, now)}</div>
        <dl class="monthly-preview-data"><div><dt>بداية النشاط</dt><dd>${E(longDateTime(row.starts_at))}</dd></div>
          <div><dt>نهاية احتساب المهمات</dt><dd>${E(longDateTime(row.ends_at))}</dd></div>
          <div><dt>آخر موعد لاستلام الجائزة</dt><dd>${E(longDateTime(row.claim_until))}</dd></div>
          <div><dt>الملتحقات</dt><dd>${fmt(row.enrolled ?? 0)} من ${fmt(row.capacity)}</dd></div></dl>
        <div class="monthly-reward-summary"><span class="round-icon gold" aria-hidden="true">${icon("gift")}</span><div class="monthly-grow"><strong>${E(row.reward_label)} · ${prizeHeadline(row)}</strong><p>${E(rewardPreview(row))}</p><p>${E(prizeDescription(row,options))}</p></div></div>
      </section>
      ${journeyPreview(row, options)}
      ${editable && row.state === "draft" && row.steps?.some((step) => step.alternative) ? `
        <aside class="monthly-route-note">
          <strong>قبل نشر المسارين</strong>
          <p>يلزم مقارنة توفر المنتجات وتغطية المحافظات والجهد وهامش الربح في المسارين.</p>
          <p>عند ثبوت النفاد، يتطلّب الانتقال إلى البديل المتاح تأكيد المشاركة وخلوّ المهمة من التقدّم والطلبات المعلّقة. يلزم مراجعة الحالات الأخرى مع الحفاظ على تقدّمها.</p>
        </aside>` : ""}
      <div><h3 class="monthly-details-heading">ترتيب المهمات وشروطها</h3>${missionSummary(row.steps ?? [], options)}</div>
      <p class="club-form-error" data-form-error role="alert" tabindex="-1" hidden></p>
    </div>
    ${review ? `<div class="club-drawer-foot">${action("رجوع للتعديل", "back")}<button type="submit" class="button primary">حفظ كمسودة</button></div>`
      : `<div class="club-drawer-foot"><button type="button" class="button secondary" data-club-close>رجوع للقائمة</button>
        ${editable && row.state === "draft" ? action("تعديل المسودة", "edit", row.id) : ""}
        ${canActivate ? action("نشر النشاط", "publish", row.id, "primary") : ""}
        ${canClose ? action("إيقاف النشاط", "close", row.id, "danger-quiet") : ""}</div>`}
  </${review ? "form" : "div"}>`;
}
