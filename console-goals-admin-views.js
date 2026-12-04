// «أهدافي وتحدّي الفريق»: the workspace's markup, as pure functions from its state to HTML. Behaviour lives in
// console-goals-admin.js. Money is whole Syrian pounds; dates read in Damascus time with the club's formats.
import { escapeHTML as E, number as N, matches } from "./console-model.js";
import { icon } from "./console-views.js";
import { arCount, fullDate, shortDate, until } from "./console-club-views.js";

export const TABS = [
  ["challenges", "المتابعة", "eye"],
  ["settings", "التفعيل والسياسات", "sliders-horizontal"],
];
export const FLAGS = [
  ["personal_goals_enabled", "أهدافي"],
  ["team_challenges_enabled", "تحدّي الفريق"],
  ["challenge_funding_enabled", "حجز الجوائز"],
];
export const NO_MONEY = "لا شيء مالي يعمل قبل تفعيل حجز الجوائز.";
export const money = (v) => `${N(v)} ل.س`;
export { fullDate, shortDate, arCount };

// Arabic number agreement for the nouns this page counts (same rule as the club's arCount).
const FORMS = {
  share: ["حصة", "حصتان", "حصص", "حصة", "حصة"],
  challenge: ["تحدٍّ", "تحدّيان", "تحدّيات", "تحدّياً", "تحدٍّ"],
  order: ["طلب", "طلبان", "طلبات", "طلباً", "طلب"],
  unit: ["قطعة", "قطعتان", "قطع", "قطعة", "قطعة"],
  note: ["ملاحظة", "ملاحظتان", "ملاحظات", "ملاحظة", "ملاحظة"],
};
export function counted(n, noun) {
  const f = FORMS[noun], v = Math.abs(Math.trunc(Number(n) || 0)), r = v % 100;
  if (v === 1) return f[0];
  if (v === 2) return f[1];
  return `${N(v)} ${r >= 3 && r <= 10 ? f[2] : r >= 11 || v === 0 ? f[3] : f[4]}`;
}

export const act = (label, name, { id = "", style = "secondary", ic = "", attrs = "" } = {}) =>
  `<button type="button" class="button ${style}" data-ga-act="${name}"${id !== "" ? ` data-id="${E(id)}"` : ""} ${attrs}>${ic ? icon(ic) : ""}<span>${E(label)}</span></button>`;
export const emptyState = (title, text, action = "", ic = "leaf") =>
  `<div class="club-empty"><span class="club-empty-icon" aria-hidden="true">${icon(ic)}</span><h3>${E(title)}</h3><p>${E(text)}</p>${action}</div>`;
export const errorState = (message, retry, detail = "لم يتغير شيء. تحقق من الاتصال ثم أعد المحاولة.") =>
  `<div class="club-error" role="alert"><span class="round-icon red" aria-hidden="true">${icon("warning-circle")}</span><div class="grow"><h3>${E(message)}</h3><p>${E(detail)}</p></div>${act("إعادة المحاولة", retry, { ic: "arrows-clockwise" })}</div>`;

// ---------- Chrome: the three switches at a glance, and the two tabs ----------
export function flags(settings) {
  return FLAGS.map(([key, label]) => {
    const known = settings && typeof settings[key] === "boolean", on = known && settings[key];
    return `<li data-flag="${key}" data-on="${known ? on : ""}"><span>${E(label)}</span> <b>${known ? (on ? "مفعّل" : "متوقف") : "—"}</b></li>`;
  }).join("");
}
export function tabs(current, { decisions = 0, unsaved = false } = {}) {
  return TABS.map(([id, label, ic]) =>
    `<button type="button" role="tab" id="ga-tab-${id}" class="ga-tab" data-ga-tab="${id}" aria-selected="${id === current}" aria-controls="ga-panel" tabindex="${id === current ? 0 : -1}">${icon(ic)}<span>${E(label)}</span>${
      id === "challenges" && decisions ? `<b class="ga-tab-count" title="حصص تنتظر قرار الإدارة">${E(N(decisions))}</b>` : ""}${
      id === "settings" && unsaved ? '<i class="ga-tab-dot" title="تغييرات غير محفوظة"></i><span class="sr-only">، فيها تغييرات غير محفوظة</span>' : ""}</button>`).join("");
}

// ---------- Following the challenges ----------
// Skeleton in the shape of what is coming: the money strip, then rows.
export function challengesSkeleton() {
  const bar = (w, h = 12) => `<i style="width:${w};height:${h}px"></i>`;
  return `<div class="club-skeleton" aria-busy="true" aria-label="جارٍ تحميل التحدّيات"><div class="ga-kpis is-skeleton">${Array.from({ length: 4 }, () => `<div class="club-skel-card">${bar("50%", 10)}${bar("70%", 28)}${bar("60%", 10)}</div>`).join("")}</div>
    <div class="club-skel-card club-skel-rows">${Array.from({ length: 4 }, () => `<div class="club-skel-row"><div>${bar("35%", 14)}${bar("60%", 10)}</div><div>${bar("80%", 8)}${bar("40%", 10)}</div></div>`).join("")}</div></div>`;
}
export function challenges(st) {
  const list = st.list;
  if (list.state === "idle" || list.state === "loading") return challengesSkeleton();
  if (list.state === "error") return errorState(list.error, "retry-challenges", "لم تُحمّل التحدّيات. لم يتغير شيء على الخادم.");
  const s = list.settings ?? {};
  if (!list.challenges.length) {
    const off = !s.team_challenges_enabled, unfunded = !s.challenge_funding_enabled;
    return `<section class="panel club-panel ga-first">${emptyState("لا تحدّيات معلنة بعد",
      off ? "تحدّي الفريق متوقف، فلا شيء معلن ولا شيء محجوز. التفعيل والقرارات الثلاثة في تبويب «التفعيل والسياسات»."
        : unfunded ? "تحدّي الفريق مفعّل، لكن لا تحدّي يُعلن قبل تفعيل حجز الجوائز."
          : "تظهر هنا كل جائزة تحجزها مشرفة لتحدّي فريقها: أين هي الآن، وكل ما جرى عليها.",
      `${unfunded ? `<p class="ga-money-note">${icon("shield-check")}<span>${E(NO_MONEY)}</span></p>` : ""}${off || unfunded ? act("فتح التفعيل والسياسات", "tab", { id: "settings", style: "primary", ic: "sliders-horizontal" }) : ""}`, "target")}</section>`;
  }
  return `${where(list)}
    <section class="panel club-panel ga-list-panel" aria-labelledby="ga-list-title"><div class="club-panel-head"><div><h2 id="ga-list-title">التحدّيات المعلنة</h2><p>الأحدث أولاً، والجارية قبل المنتهية.</p></div></div>
      <div class="ga-toolbar"><label class="club-search">${icon("magnifying-glass")}<input type="search" data-ga-search="1" aria-label="بحث في التحدّيات" placeholder="تحدٍّ، فريق، مشرفة أو مسوّقة" value="${E(st.query)}" autocomplete="off"></label>
        <div class="club-chips" role="group" aria-label="تصفية التحدّيات" data-ga-chips>${chips(list.challenges, st.filter)}</div></div>
      <div class="ga-list" data-ga-list>${challengeList(st)}</div></section>`;
}

// The questions this tab answers: where is every challenge's prize, and does anything wait for the administration?
// Money that is still held is the one gold accent; paid is forest; returned is grey.
const METRIC = { orders: "order", sales_value: null, product_orders: "order", product_units: "unit" };
const rowsOf = (c) => (Array.isArray(c.rows) ? c.rows : []);
export const heldShares = (c) => rowsOf(c).filter((r) => r.share_state === "held");
export const amount = (c, v) => (c.metric === "sales_value" ? money(v) : counted(v, METRIC[c.metric] ?? "order"));
export function targetText(c) {
  const product = c.product?.name ? `«${c.product.name}»` : "المنتج";
  if (c.metric === "sales_value") return `مبيعات بقيمة ${money(c.target)}`;
  if (c.metric === "product_units") return `${counted(c.target, "unit")} من ${product}`;
  if (c.metric === "product_orders") return `${counted(c.target, "order")} من ${product}${Number(c.min_qty) > 1 ? ` (${counted(c.min_qty, "unit")} على الأقل في الطلب)` : ""}`;
  return counted(c.target, "order");
}
const progressText = (c) => (c.metric === "sales_value" ? `${N(c.total)} من ${money(c.target)}` : `${N(c.total)} من ${counted(c.target, METRIC[c.metric] ?? "order")}`);
// The ledger's three numbers for one challenge. `held` is what was held at publication, so what is still held is
// what neither reached a marketer nor went back: prize = still held + paid + returned.
export function holdOf(c) {
  const h = c.hold ?? {}, held = Number(h.held) || 0, paid = Number(h.paid) || 0, released = Number(h.released) || 0, prize = Number(c.prize) || 0;
  return { still: held - paid - released, paid, released, prize, balanced: !!c.hold && held === prize && held - paid - released >= 0 };
}
export function status(c) {
  if (c.state === "settled") return ["وُزّعت الجائزة", "green"];
  if (c.state === "failed") return [c.close_reason === "no_members" ? "لم ينضم أحد" : "لم يكتمل", "gray"];
  if (c.state === "cancelled") return [c.close_reason === "sponsor_before_join" ? "ألغته المشرفة" : "أوقفته الإدارة", "red"];
  if (c.state === "reached") return ["بانتظار التثبيت", "amber"];
  return { joining: ["باب الانضمام مفتوح", "blue"], waiting: ["بانتظار البدء", "blue"], running: ["جارٍ", "blue"], closing: ["انتهت المدة", "blue"] }[c.phase] ?? ["معلن", "gray"];
}
const timeText = (c) => c.state === "reached" ? `تُصرف الحصص ${shortDate(c.settle_due_at)}`
  : c.state !== "open" ? `أُغلق ${shortDate(c.closed_at)}`
    : c.phase === "joining" ? `يُغلق الانضمام ${shortDate(c.join_closes_at)}`
      : c.phase === "waiting" ? `يبدأ ${shortDate(c.starts_at)}`
        : c.phase === "running" ? until(c.ends_at) : `انتهت ${shortDate(c.ends_at)}`;
const waitingText = (n) => (n === 2 ? "حصتان تنتظران قرارك" : `${counted(n, "share")} تنتظر قرارك`);
// Where the prize is, as a shape: held, paid, returned, in that order.
const split = (still, paid, released, label) => {
  const total = Math.max(1, still + paid + released), part = (name, v) => (v > 0 ? `<i data-part="${name}" style="flex-grow:${v / total}"></i>` : "");
  return `<span class="ga-split" role="img" aria-label="${E(label)}">${part("held", still)}${part("paid", paid)}${part("released", released)}</span>`;
};
const splitLabel = (still, paid, released) => `محجوزة ${money(still)}، مصروفة ${money(paid)}، عائدة ${money(released)}`;
function whereText(c, h) {
  if (!c.hold) return "—";
  if (h.still === h.prize) return "محجوزة كاملة";
  if (h.released === h.prize) return "عادت كاملة إلى المشرفة";
  if (h.paid === h.prize) return "صُرفت كاملة";
  return [h.still > 0 && `محجوزة ${N(h.still)}`, h.paid > 0 && `صُرفت ${N(h.paid)}`, h.released > 0 && `عادت ${N(h.released)}`].filter(Boolean).join(" · ");
}

export const FILTERS = [
  ["all", "الكل", () => true],
  ["decide", "تحتاج قرارك", (c) => heldShares(c).length > 0],
  ["live", "جارية", (c) => c.state === "open"],
  ["settling", "بانتظار التثبيت", (c) => c.state === "reached"],
  ["done", "منتهية", (c) => !["open", "reached"].includes(c.state)],
];
export function visible(challenges, filter, query) {
  const test = FILTERS.find((f) => f[0] === filter)?.[2] ?? FILTERS[0][2], q = String(query ?? "").trim();
  return challenges.filter((c) => test(c) && (!q || matches(q, c.title, c.team, c.sponsor, c.product?.name ?? "", ...rowsOf(c).map((r) => r.name))));
}
// The page's known totals. Held comes from the ledger (the server's held_total); paid and returned are added over the
// challenges shown, so the three must add up to their prizes: when they do not, the strip says so instead of hiding it.
export function totals(list) {
  const t = { held: Number(list.heldTotal) || 0, paid: 0, released: 0, prizes: 0, shares: 0, sharesValue: 0, holding: 0 };
  for (const c of list.challenges) {
    const h = holdOf(c);
    t.paid += h.paid; t.released += h.released; t.prizes += h.prize; if (h.still > 0) t.holding += 1;
    for (const r of heldShares(c)) { t.shares += 1; t.sharesValue += Number(r.share) || 0; }
  }
  return { ...t, balanced: t.held + t.paid + t.released === t.prizes };
}
function where(list) {
  const t = totals(list);
  const tile = (key, label, ic, value, base, cls = "") => `<div class="ga-kpi ${cls}" data-kpi="${key}"><span class="ga-kpi-top">${E(label)}<span class="ga-kpi-icon" aria-hidden="true">${icon(ic)}</span></span><strong class="club-num" data-value="${E(value)}">${E(N(value))}</strong><small>${base}</small></div>`;
  return `<section class="ga-where" aria-label="أين جوائز التحدّيات">
    <div class="ga-kpis">
      ${tile("held", "محجوزة الآن", "wallet", t.held, `ل.س${t.holding ? ` · في ${E(t.holding === 1 ? "تحدٍّ واحد" : counted(t.holding, "challenge"))}` : ""}`, "is-held")}
      ${tile("paid", "صُرفت للمسوّقات", "check-circle", t.paid, "ل.س")}
      ${tile("released", "عادت للمشرفات", "clock-counter-clockwise", t.released, "ل.س")}
      ${tile("decisions", "حصص تنتظر قرارك", "warning-circle", t.shares, t.shares ? `بقيمة ${E(money(t.sharesValue))}` : "لا شيء ينتظر", t.shares ? "is-waiting" : "")}
    </div>
    <div class="ga-total" data-balanced="${t.balanced}"><span class="ga-total-label">كل الجوائز المعلنة <b class="club-num" data-kpi-total>${E(N(t.prizes))}</b> ل.س</span>
      ${split(t.held, t.paid, t.released, splitLabel(t.held, t.paid, t.released))}
      <ul class="ga-legend" aria-hidden="true"><li data-part="held">محجوزة</li><li data-part="paid">مصروفة</li><li data-part="released">عائدة</li></ul>
      ${t.balanced ? "" : `<p class="ga-total-off">${icon("warning-circle")}<span>مجموع المحجوز والمصروف والعائد لا يساوي الجوائز المعروضة. راجع سجل كل تحدٍّ.</span></p>`}</div>
  </section>`;
}
const chips = (challenges, filter) => FILTERS.map(([id, label, test]) =>
  `<button type="button" class="club-chip" data-ga-filter="${id}" aria-pressed="${id === filter}">${E(label)} <b>${E(N(challenges.filter(test).length))}</b></button>`).join("");

// ----- One challenge -----
const SHARE = { paid: ["مصروفة", "green"], held: ["محجوزة", "amber"], released: ["أُعيدت", "gray"], none: ["لا حصة", "gray"] };
const CLOSE = { at_target: "إغلاق عند بلوغ الهدف", at_end: "احتساب حتى نهاية المدة" };
const BASIS = { company_price: "سعر الشركة", marketer_price: "سعر المسوّقة", customer_invoice: "فاتورة العميل" };
function shares(c) {
  const rows = rowsOf(c), live = ["open", "reached"].includes(c.state);
  if (!rows.length) return `<p class="club-hint ga-d-empty">لم تنضم أي مسوّقة.</p>`;
  return `<div class="ga-shares-wrap"><table class="club-table ga-shares"><thead><tr><th>المسوّقة</th><th class="num">المساهمة</th><th class="num">الحصة</th><th>حالة الحصة</th><th><span class="sr-only">قرار الإدارة</span></th></tr></thead><tbody>${rows.map((r) => {
    const state = SHARE[r.share_state], estimate = live && r.estimated_share !== null && r.estimated_share !== undefined, held = r.share_state === "held";
    return `<tr data-member="${E(r.member_id)}" data-share-state="${E(r.share_state ?? "")}"><td><b>${E(r.name)}</b></td>
      <td class="num" data-label="المساهمة">${E(amount(c, r.contribution))}</td>
      <td class="num" data-label="الحصة">${estimate ? `<span class="club-num">${E(money(r.estimated_share))}</span> <small class="ga-estimate">تقديرية</small>` : state ? `<b class="club-num">${E(money(r.share))}</b>` : "—"}</td>
      <td data-label="حالة الحصة">${state ? `<span class="club-status ${state[1]}"><i></i>${E(state[0])}</span>` : estimate ? '<span class="club-hint">لم تُصرف بعد</span>' : "—"}</td>
      <td data-label="">${held ? `<span class="ga-share-actions">${act("صرف للمسوّقة", "share-pay", { id: c.id, style: "primary", attrs: `data-who="${E(r.member_id)}"` })}${act("إعادة للمشرفة", "share-release", { id: c.id, attrs: `data-who="${E(r.member_id)}"` })}</span>` : ""}</td></tr>`;
  }).join("")}</tbody></table></div>`;
}
function signalText(c, s) {
  if (s.code === "returned_after_settlement") return `طلبات احتُسبت ثم أُرجعت بعد صرف الحصص: ${N(s.count)}`;
  if (s.code === "one_marketer_most") return `مسوّقة واحدة نالت معظم الجائزة: ${money(s.share)} من ${money(c.prize)}`;
  if (s.code === "share_held") return `حصص لم تُصرف وتنتظر قرار الإدارة: ${N(s.count)}`;
  return String(s.code ?? "");
}
function eventText(c, e) {
  const d = e.data ?? {}, name = rowsOf(c).find((r) => r.member_id === d.member_id)?.name ?? "مسوّقة", sponsor = c.sponsor ?? "المشرفة";
  const reason = d.reason === "not_reached" ? "لم يكتمل الهدف في المدة" : d.reason === "no_members" ? "لم تنضم أي مسوّقة" : d.reason === "sponsor_before_join" ? "ألغته المشرفة قبل انضمام أحد" : d.reason;
  const back = d.released ? `عادت ${money(d.released)} إلى ${sponsor}` : "";
  switch (e.kind) {
    case "published": return ["أُعلن التحدّي", d.held ? `حُجزت ${money(d.held)} من رصيد ${sponsor}` : "", ""];
    case "reached": return ["اكتمل الهدف", d.total !== undefined ? `المجموع ${amount(c, d.total)}` : "", ""];
    case "reopened": return ["عاد دون الهدف بعد مرتجع", d.total !== undefined ? `المجموع ${amount(c, d.total)}` : "", ""];
    case "settled": return ["ثُبّتت النتائج وصُرفت الحصص", d.total !== undefined ? `المجموع ${amount(c, d.total)}` : "", ""];
    case "failed": return ["أُغلق دون جائزة", back, reason ?? ""];
    case "cancelled": return [d.reason === "sponsor_before_join" ? "ألغته المشرفة" : "أوقفته الإدارة", back, reason ?? ""];
    case "share_pay": return [`صُرفت حصة ${name}`, d.share !== undefined ? money(d.share) : "", reason ?? ""];
    case "share_release": return [`أُعيدت حصة ${name} إلى ${sponsor}`, d.share !== undefined ? money(d.share) : "", reason ?? ""];
    default: return [String(e.kind ?? ""), "", reason ?? ""];
  }
}
export function detail(c) {
  const h = holdOf(c), t = c.terms ?? {}, signals = Array.isArray(c.signals) ? c.signals : [], events = Array.isArray(c.events) ? c.events : [], live = ["open", "reached"].includes(c.state);
  const num = (key, label, value) => `<div data-hold="${key}" data-value="${E(value)}"><dt>${E(label)}</dt><dd class="club-num">${E(N(value))} <small>ل.س</small></dd></div>`;
  const term = (label, value) => (value ? `<div><dt>${E(label)}</dt><dd>${E(value)}</dd></div>` : "");
  const adminReason = c.state === "cancelled" && c.close_reason && c.close_reason !== "sponsor_before_join" ? c.close_reason : "";
  return `<div class="ga-detail" id="ga-detail-${E(c.id)}" data-ga-detail>
    <div class="ga-d-main">
      ${adminReason ? `<p class="ga-d-reason">${icon("note-pencil")}<span><b>سبب الإيقاف:</b> ${E(adminReason)}</span></p>` : ""}
      <section class="ga-d-block" aria-label="المساهمات والحصص"><h4>المساهمات والحصص</h4>${shares(c)}
        ${live && rowsOf(c).length ? `<p class="club-hint">الحصص تقديرية حتى تثبيت النتائج: تُوزَّع الجائزة بنسبة مساهمة كل مسوّقة.</p>` : ""}</section>
      <section class="ga-d-block"><h4>سجل التحدّي</h4><ol class="ga-events" aria-label="سجل التحدّي">${events.map((e) => { const [title, fact, reason] = eventText(c, e);
        return `<li data-event="${E(e.kind)}"><span class="ga-event-dot" aria-hidden="true"></span><div><b>${E(title)}</b>${fact ? ` <span class="club-num">${E(fact)}</span>` : ""}${reason ? `<q>${E(reason)}</q>` : ""}<small>${E(fullDate(e.at))} · ${E(e.actor ? e.actor : "تلقائياً")}</small></div></li>`; }).join("")}</ol></section>
    </div>
    <div class="ga-d-side">
      <section class="ga-d-block ga-d-hold" aria-label="أين جائزة هذا التحدّي"><h4>أين الجائزة</h4>
        <dl class="ga-hold">${num("held", "محجوزة الآن", h.still)}${num("paid", "صُرفت للمسوّقات", h.paid)}${num("released", `عادت إلى ${c.sponsor ?? "المشرفة"}`, h.released)}</dl>
        ${split(Math.max(0, h.still), h.paid, h.released, splitLabel(h.still, h.paid, h.released))}
        <p class="ga-conservation" data-conservation data-balanced="${h.balanced}">${h.balanced ? `<svg class="ga-check" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.5"/><path d="M5 8.3l2.1 2.1L11.2 6"/></svg>` : icon("warning-circle")}<span>${h.balanced
          ? `الجائزة <b class="club-num">${E(money(h.prize))}</b> = محجوزة + مصروفة + عائدة`
          : `الجائزة <b class="club-num">${E(money(h.prize))}</b> لا تساوي مجموع المحجوز والمصروف والعائد. راجع السجل.`}</span></p></section>
      ${signals.length ? `<section class="ga-d-block ga-d-notes"><h4>ملاحظات للمراجعة</h4><ul class="ga-notes" aria-label="ملاحظات للمراجعة">${signals.map((s) => `<li data-signal="${E(s.code)}">${E(signalText(c, s))}</li>`).join("")}</ul>
        <p class="club-hint">دليل للمراجعة وليس حكماً: لا شيء هنا يوقف صرفاً أو يسترد مالاً من مسوّقة.</p></section>` : ""}
      <section class="ga-d-block"><h4>شروط الإعلان</h4><dl class="ga-terms">${term("الهدف", targetText(c))}${term("إغلاق التحدّي", CLOSE[t.close_policy])}${c.metric === "sales_value" ? term("قيمة المبيعات", BASIS[t.value_basis]) : ""}${term("مهلة التثبيت", t.settle_hours === null || t.settle_hours === undefined ? "" : arCount(t.settle_hours, "hour", { bare: true }))}${term("أُعلن", fullDate(c.published_at))}${term("الانضمام حتى", fullDate(c.join_closes_at))}${term("المدة", `${shortDate(c.starts_at)} – ${shortDate(c.ends_at)}`)}${c.reached_at ? term("اكتمل الهدف", fullDate(c.reached_at)) : ""}${c.state === "reached" ? term("تُصرف الحصص", fullDate(c.settle_due_at)) : ""}${c.closed_at ? term("أُغلق", fullDate(c.closed_at)) : ""}</dl></section>
      ${live ? `<section class="ga-d-block ga-d-stop"><h4>إيقاف استثنائي</h4><p class="club-hint">يُغلق التحدّي الآن وتعود الجائزة كاملة إلى ${E(c.sponsor ?? "المشرفة")}. يُسجَّل السبب في السجل.</p>${act("إيقاف التحدّي", "cancel", { id: c.id, style: "danger-quiet", ic: "x" })}</section>` : ""}
    </div>
  </div>`;
}
function challengeRow(c, open) {
  const [word, tone] = status(c), h = holdOf(c), waiting = heldShares(c).length, notes = Array.isArray(c.signals) ? c.signals.length : 0, p = Math.max(0, Math.min(100, Number(c.percent) || 0));
  return `<article class="ga-ch" data-challenge="${E(c.id)}" data-open="${open}" data-state="${E(c.state)}">
    <div class="ga-ch-row">
      <div class="ga-ch-main"><h3>${E(c.title)}</h3><p class="ga-ch-meta">${E(c.team ?? "—")} · المشرفة ${E(c.sponsor ?? "—")}</p>
        <div class="ga-ch-flags"><span class="club-status ${tone}"><i></i>${E(word)}</span>${waiting ? `<span class="club-flag">${icon("warning-circle")}${E(waitingText(waiting))}</span>` : ""}${notes ? `<span class="ga-note-count">${E(counted(notes, "note"))}</span>` : ""}</div></div>
      <div class="ga-ch-progress"><div class="ga-ch-progress-top"><span>${E(progressText(c))}</span><b class="club-num">${E(N(p))}%</b></div>
        <div class="club-bar${c.state === "failed" || c.state === "cancelled" ? " is-off" : ""}" role="img" aria-label="التقدّم ${E(N(p))}%"><i style="--p:${p / 100}"></i></div><small>${E(timeText(c))}</small></div>
      <div class="ga-ch-prize"><span class="ga-ch-prize-top">الجائزة</span><strong class="club-num">${E(N(c.prize))} <small>ل.س</small></strong>
        ${c.hold ? split(Math.max(0, h.still), h.paid, h.released, splitLabel(h.still, h.paid, h.released)) : ""}<small>${E(whereText(c, h))}</small></div>
      <button type="button" class="button secondary ga-ch-toggle" data-ga-act="toggle" data-id="${E(c.id)}" aria-expanded="${open}"${open ? ` aria-controls="ga-detail-${E(c.id)}"` : ""}><span>التفاصيل</span><span class="sr-only">: ${E(c.title)}</span>${icon("caret-down")}</button>
    </div>${open ? detail(c) : ""}</article>`;
}
export function challengeList(st) {
  const all = st.list.challenges, shown = visible(all, st.filter, st.query);
  if (shown.length) return shown.map((c) => challengeRow(c, c.id === st.open)).join("");
  const clear = act("مسح البحث والتصفية", "clear-filters", { ic: "x" });
  if (String(st.query ?? "").trim()) return emptyState("لا تحدّي يطابق البحث", "جرّب اسم التحدّي أو الفريق أو المشرفة أو إحدى المسوّقات.", clear, "magnifying-glass");
  if (st.filter === "decide") return emptyState("لا حصة تنتظر قرارك", "كل الحصص صُرفت أو أُعيدت.", clear, "check-circle");
  return emptyState("لا تحدّيات في هذه الحالة", "اختر حالة أخرى أو اعرض الكل.", clear, "target");
}

// ---------- Switches and policies ----------
// The three policies are decisions the administration still has to take: nothing is preselected, and each option is
// described by what the server does with it (challenge_counted, challenge_rows and challenge_advance in the migration).
export const POLICIES = [
  { key: "challenge_close_policy", legend: "متى يُغلق التحدّي؟", hint: "يحدد أي الطلبات تدخل في حساب الهدف والحصص.", options: [
    ["at_target", "إغلاق عند بلوغ الهدف", "يتوقف الاحتساب عند الطلب الذي يُكمل الهدف. ما يُسلَّم بعده لا يغيّر الحصص."],
    ["at_end", "استمرار الاحتساب حتى نهاية المدة", "تُحتسب كل الطلبات المسلّمة حتى نهاية المدة، وتُوزَّع الجائزة بحسب المجموع النهائي إن بلغ الهدف."],
  ] },
  { key: "challenge_value_basis", legend: "كيف تُحسب قيمة المبيعات؟", hint: "يخص التحدّيات التي معيارها قيمة المبيعات. أجرة التوصيل لا تدخل في الحالتين.", options: [
    ["company_price", "سعر الشركة", "قيمة المنتجات في الطلب بسعر الشركة المعتمد لكل منتج."],
    ["marketer_price", "سعر المسوّقة", "قيمة المنتجات بسعر المسوّقة، دون الربح الذي تضيفه هي."],
    ["customer_invoice", "فاتورة العميل", "ما يدفعه العميل ثمناً للمنتجات: سعر المسوّقة مع ربحها. رفع المسوّقة لربحها يرفع مساهمتها."],
  ] },
];
export const policyLabel = (key, value) => POLICIES.find((p) => p.key === key)?.options.find((o) => o[0] === value)?.[1] ?? "لم تُحسم بعد";
export const REQUIREMENTS = [
  ["challenges", "تفعيل تحدّي الفريق"],
  ["close", "اعتماد سياسة الإغلاق"],
  ["value", "اعتماد أساس قيمة المبيعات"],
  ["hours", "تحديد مهلة تثبيت النتائج"],
];
export const FUNDING_ON = "حجز الجوائز مفعّل: كل تحدٍّ يُعلن يحجز جائزته كاملة من رصيد المشرفة.";

// Digits typed on an Arabic keyboard count as digits; separators in an amount are ignored.
const digits = (text) => String(text ?? "").replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d)).replace(/[\s,٬،]/g, "");
function whole(text, min, max) {
  const t = digits(text);
  if (t === "") return { empty: true, valid: true, value: null };
  const value = /^\d{1,12}$/.test(t) ? Number(t) : NaN;
  return { empty: false, valid: value >= min && value <= max, value };
}
export const hoursOf = (text) => whole(text, 0, 720);
// The editable copy of the settings: switches as booleans, policies as '' or their value, numbers as typed.
export const draftOf = (s = {}) => ({
  personal_goals_enabled: !!s.personal_goals_enabled, team_challenges_enabled: !!s.team_challenges_enabled, challenge_funding_enabled: !!s.challenge_funding_enabled,
  challenge_close_policy: s.challenge_close_policy ?? "", challenge_value_basis: s.challenge_value_basis ?? "",
  challenge_settle_hours: s.challenge_settle_hours === null || s.challenge_settle_hours === undefined ? "" : String(s.challenge_settle_hours),
  challenge_max_days: String(s.challenge_max_days ?? 31),
  challenge_max_prize: s.challenge_max_prize === null || s.challenge_max_prize === undefined ? "" : String(s.challenge_max_prize),
});
export function requirements(d) {
  const hours = hoursOf(d.challenge_settle_hours);
  return { challenges: !!d.team_challenges_enabled, close: !!d.challenge_close_policy, value: !!d.challenge_value_basis, hours: !hours.empty && hours.valid };
}
export const fundable = (d) => Object.values(requirements(d)).every(Boolean);
export function draftErrors(d) {
  const errors = {}, hours = hoursOf(d.challenge_settle_hours), days = whole(d.challenge_max_days, 1, 92), prize = whole(d.challenge_max_prize, 1, 999999999999);
  if (!hours.valid) errors.challenge_settle_hours = "مهلة التثبيت رقم صحيح بين 0 و720 ساعة.";
  if (days.empty || !days.valid) errors.challenge_max_days = "أقصى مدة للتحدّي رقم صحيح بين 1 و92 يوماً.";
  if (!prize.valid) errors.challenge_max_prize = "سقف الجائزة رقم صحيح أكبر من صفر، أو يُترك فارغاً بلا سقف.";
  return errors;
}
// What the draft would store, in the server's own shape (call only when draftErrors() is empty).
export const settingsOf = (d) => ({
  personal_goals_enabled: !!d.personal_goals_enabled, team_challenges_enabled: !!d.team_challenges_enabled, challenge_funding_enabled: !!d.challenge_funding_enabled,
  challenge_close_policy: d.challenge_close_policy || null, challenge_value_basis: d.challenge_value_basis || null,
  challenge_settle_hours: hoursOf(d.challenge_settle_hours).value, challenge_max_days: whole(d.challenge_max_days, 1, 92).value, challenge_max_prize: whole(d.challenge_max_prize, 1, 999999999999).value,
});
// Only the keys that differ from what is saved are sent: the server changes nothing else.
export function changes(saved, d) {
  const next = settingsOf(d), base = settingsOf(draftOf(saved)), out = {};
  for (const key of Object.keys(next)) if (next[key] !== base[key]) out[key] = next[key];
  return out;
}
export const isDirty = (saved, d) => { const a = draftOf(saved); return Object.keys(a).some((key) => (typeof a[key] === "boolean" ? a[key] !== !!d[key] : digits(a[key]) !== digits(d[key]))); };
export function hoursPreview(text) {
  const h = hoursOf(text);
  if (h.empty) return "فارغة = لم تُحسم بعد";
  if (!h.valid) return "";
  if (h.value === 0) return "0 = تُصرف الحصص دون انتظار";
  const days = Math.floor(h.value / 24), rest = h.value % 24;
  if (!days) return arCount(h.value, "hour");
  return `${N(h.value)} ساعة = ${arCount(days, "day")}${rest ? ` و${arCount(rest, "hour")}` : ""}`;
}
export function prizePreview(text) {
  const p = whole(text, 1, 999999999999);
  return p.empty ? "فارغ = بلا سقف" : p.valid ? money(p.value) : "";
}
export const decisionState = (saved, d, key) => {
  const decided = key === "challenge_settle_hours" ? requirements(d).hours : !!d[key];
  const unsaved = digits(draftOf(saved)[key]) !== digits(d[key]);
  return { decided, unsaved: decided && unsaved, text: !decided ? "لم تُحسم بعد" : unsaved ? "اختيار غير محفوظ" : "محسومة" };
};
const mark = '<svg class="ga-check" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.5"/><path d="M5 8.3l2.1 2.1L11.2 6"/></svg>';
const stateChip = (saved, d, key) => { const s = decisionState(saved, d, key); return `<span class="ga-decision-state" data-decision-state="${key}" data-decided="${s.decided}" data-unsaved="${s.unsaved}">${E(s.text)}</span>`; };

export function settingsSkeleton() {
  const bar = (w, h = 12) => `<i style="width:${w};height:${h}px"></i>`;
  return `<div class="club-skeleton ga-settings" aria-busy="true" aria-label="جارٍ تحميل الإعدادات">${[3, 3].map((n) => `<div class="club-skel-card">${bar("30%", 16)}${Array.from({ length: n }, () => `${bar("45%", 12)}${bar("90%", 10)}`).join("")}</div>`).join("")}</div>`;
}
export function settings(st) {
  const box = st.settings;
  if (box.state === "idle" || box.state === "loading") return settingsSkeleton();
  if (box.state === "error") return errorState(box.error, "retry-settings", "لم تُحمّل الإعدادات. لم يتغير شيء على الخادم.");
  const saved = box.saved, d = st.draft, usage = box.usage, req = requirements(d), ready = fundable(d), dirty = isDirty(saved, d);
  const switchRow = (key, title, text, extra = "", attrs = "") =>
    `<div class="ga-switch-row" data-switch="${key}"><div class="grow"><h3>${E(title)}</h3><p>${E(text)}</p>${extra}</div>
      <span class="ga-switch-state" data-ga-state-for="${key}" data-on="${!!d[key]}">${d[key] ? "مفعّل" : "متوقف"}</span>
      <label class="club-switch"><input type="checkbox" role="switch" name="${key}" aria-label="${E(title)}"${d[key] ? " checked" : ""} ${attrs}><i></i></label></div>`;
  const stat = (key, label) => `<div data-usage="${key}"><dd class="club-num">${usage ? E(N(usage[key])) : "—"}</dd><dt>${E(label)}</dt></div>`;
  const personal = `<dl class="ga-usage" aria-label="استخدام أهدافي">${stat("goals", "أهداف قائمة")}${stat("owners", "حسابات لها هدف")}${stat("support_open", "طلبات دعم مفتوحة")}</dl>
    <p class="ga-privacy">${icon("shield-check")}<span>الإدارة ترى الأعداد فقط: اسم الهدف وسببه ورقمه خاصة بصاحبته ولا تُعرض هنا.</span></p>`;
  const why = `<div class="ga-why" id="ga-funding-why" data-ready="${ready}"><p data-ga-why-lead>${ready ? "الشروط مكتملة: يمكن تفعيل حجز الجوائز." : "يتاح بعد:"}</p>
    <ul class="ga-reasons" aria-label="شروط تفعيل حجز الجوائز">${REQUIREMENTS.map(([key, label]) => `<li data-requirement="${key}" data-done="${req[key]}">${mark}<span>${E(label)}</span><span class="sr-only" data-ga-done-word>${req[key] ? "، تم" : "، لم يتم بعد"}</span></li>`).join("")}</ul>
    <p class="ga-why-off" data-ga-auto-off ${saved.challenge_funding_enabled && !ready ? "" : "hidden"}>يُوقَف حجز الجوائز مع هذا التغيير عند الحفظ: لا حجز دون تحدّي الفريق وقراراته الثلاثة. التحدّيات المعلنة تكتمل بشروطها.</p></div>`;
  const policy = (p) => `<section class="ga-decision" data-decision="${p.key}"><div class="ga-decision-head"><h3 id="ga-d-${p.key}">${E(p.legend)}</h3>${stateChip(saved, d, p.key)}</div><p class="club-hint">${E(p.hint)}</p>
    <div class="ga-options" role="radiogroup" aria-labelledby="ga-d-${p.key}">${p.options.map(([value, title, text]) => `<label class="ga-option"><input type="radio" name="${p.key}" value="${value}"${d[p.key] === value ? " checked" : ""}><span><b>${E(title)}</b> <small>${E(text)}</small></span></label>`).join("")}</div>
    <button type="button" class="button text ga-undecide" data-ga-act="undecide" data-id="${p.key}" aria-label="إرجاع «${E(p.legend)}» إلى غير محسوم"${d[p.key] ? "" : " hidden"}>${icon("x")}<span>إرجاع إلى غير محسوم</span></button></section>`;
  const number = (key, label, aria, hint, preview, attrs = "") => `<label class="field ga-number"><span>${E(label)}</span><input name="${key}" type="text" inputmode="numeric" autocomplete="off" dir="ltr" aria-label="${E(aria)}" value="${E(d[key])}" ${attrs}>
    <small class="ga-preview" data-ga-preview="${key}" aria-live="polite">${E(preview)}</small><small class="field-hint">${E(hint)}</small></label>`;
  return `<form class="ga-settings" data-ga-form novalidate>
    <p class="ga-money-note ga-settings-note${saved.challenge_funding_enabled ? " is-on" : ""}" data-ga-funding-note>${icon(saved.challenge_funding_enabled ? "check-circle" : "shield-check")}<span>${E(saved.challenge_funding_enabled ? FUNDING_ON : NO_MONEY)}</span></p>
    <div class="ga-settings-col">
      <section class="panel club-panel ga-switches" aria-labelledby="ga-switches-title"><div class="club-panel-head"><div><h2 id="ga-switches-title">مفاتيح التشغيل</h2><p>كل مفتاح متوقف حتى تفعّله الإدارة، ولا يعمل شيء في التطبيقات قبل ذلك.</p></div></div>
        ${switchRow("personal_goals_enabled", "أهدافي", "هدف شخصي يكتبه صاحب الحساب لنفسه ويُحسب تقدّمه من أرباحه وطلباته المسجّلة. لا يحجز مالاً ولا يغيّر رصيداً.", personal)}
        ${switchRow("team_challenges_enabled", "تحدّي الفريق", "تجهّز المشرفة تحدّياً لمسوّقات فريقها وتموّل جائزته من رصيدها. لا يُعلن تحدٍّ قبل تفعيل حجز الجوائز.")}
        ${switchRow("challenge_funding_enabled", "حجز الجوائز", "عند إعلان التحدّي تُحجز جائزته كاملة من رصيد المشرفة، ثم تُصرف حصصاً للمسوّقات عند النجاح أو تعود إليها كاملة.", why, `aria-describedby="ga-funding-why"${ready ? "" : " disabled"}`)}
      </section>
      <section class="panel club-panel ga-limits" aria-labelledby="ga-limits-title"><div class="club-panel-head"><div><h2 id="ga-limits-title">حدود التحدّي</h2><p>تُطبَّق على كل تحدٍّ قبل إعلانه.</p></div></div>
        <div class="ga-limit-grid">${number("challenge_max_days", "أقصى مدة للتحدّي بالأيام", "أقصى مدة للتحدّي بالأيام", "من يوم إلى 92 يوماً.", "")}
        ${number("challenge_max_prize", "سقف الجائزة (ل.س)", "سقف الجائزة بالليرة السورية", "أعلى جائزة تحجزها مشرفة لتحدٍّ واحد.", prizePreview(d.challenge_max_prize), 'placeholder="بلا سقف"')}</div>
      </section>
    </div>
    <section class="panel club-panel ga-decisions" aria-labelledby="ga-decisions-title"><div class="club-panel-head"><div><h2 id="ga-decisions-title">قرارات تحدّي الفريق</h2><p>ثلاثة قرارات تنتظر الإدارة. لا خيار محدد مسبقاً، وحجز الجوائز لا يُفعَّل قبل حسمها.</p></div></div>
      ${POLICIES.map(policy).join("")}
      <section class="ga-decision" data-decision="challenge_settle_hours"><div class="ga-decision-head"><h3>مهلة تثبيت النتائج</h3>${stateChip(saved, d, "challenge_settle_hours")}</div>
        <p class="club-hint">الوقت بين اكتمال الهدف وصرف الحصص. خلاله يُنقص المرتجعُ النتيجة قبل أن تصبح الحصص نهائية.</p>
        ${number("challenge_settle_hours", "المهلة بالساعات", "مهلة تثبيت النتائج بالساعات", "من 0 إلى 720 ساعة (30 يوماً).", hoursPreview(d.challenge_settle_hours))}</section>
      <p class="ga-terms-note">${icon("file-text")}<span>تغيير القرارات لا يمسّ تحدّياً أُعلن: كل تحدٍّ يحمل الشروط التي أُعلن بها حتى نهايته.</span></p>
    </section>
    <p class="club-hint ga-saved-at">آخر حفظ للإعدادات: ${E(fullDate(saved.updated_at))}</p>
    <div class="ga-savebar" data-ga-savebar data-dirty="${dirty}"><p class="club-form-error" role="alert" data-ga-form-error hidden></p>
      <div class="ga-savebar-row"><span class="ga-savebar-note"><i aria-hidden="true"></i>تغييرات غير محفوظة</span><button type="button" class="button secondary" data-ga-act="undo">تراجع</button><button type="submit" class="button primary">${icon("check")}<span>حفظ الإعدادات</span></button></div></div>
  </form>`;
}
// What turning the money on starts, for the confirmation.
export function fundingFacts(d) {
  const row = (label, value) => `<div><dt>${E(label)}</dt><dd>${E(value)}</dd></div>`;
  const prize = whole(d.challenge_max_prize, 1, 999999999999);
  return `<dl class="ga-facts">${row("إغلاق التحدّي", policyLabel("challenge_close_policy", d.challenge_close_policy))}${row("قيمة المبيعات", policyLabel("challenge_value_basis", d.challenge_value_basis))}${row("مهلة التثبيت", arCount(hoursOf(d.challenge_settle_hours).value, "hour", { bare: true }))}${row("أقصى مدة", arCount(whole(d.challenge_max_days, 1, 92).value, "day", { bare: true }))}${row("سقف الجائزة", prize.empty ? "بلا سقف" : money(prize.value))}</dl>`;
}
