import { prizeFields } from "./console-prize-config.js";
// The club centre's markup: pure functions from the centre's state to HTML. Behaviour lives in console-club-centre.js.
import { escapeHTML as E, number as N } from "./console-model.js";
import { icon, badge } from "./console-views.js";
import { damascusInput, damascusTime } from "./console-sales-programme.js";
import { pager, pageOf } from "./console-pager.js";
import { METRICS, participantName, voucherLabel } from "./console-goal-wizard.js";

export const SECTIONS = [
  ["overview", "نظرة عامة", "squares-four", "main"],
  ["store", "متجر النقاط", "star-four", "main"],
  ["claims", "طلبات الاستبدال", "package", "main"],
  ["vouchers", "القسائم", "ticket", "main"],
  ["members", "المسوّقات", "users-three", "main"],
  ["tiers", "المستويات", "stack", "setup"],
  ["campaigns", "حملات النقاط", "chart-line-up", "setup"],
  ["plus-draw", "أنشطة Plus", "ticket", "setup"],
  ["reward-wheels", "حملات الجوائز", "gift", "setup"],
  ["monthly-activities", "النشاط الشهري", "calendar-blank", "setup"],
  ["design-studio", "مصنع التصاميم", "image", "setup"],
  ["goals", "الأهداف", "target", "setup"],
  ["cards", "الإعلانات", "image", "more"],
  ["devices", "الأجهزة", "download-simple", "more"],
];
export const CLAIM_STAGES = {
  pending: ["قيد المراجعة", "gold"], preparing: ["قيد التجهيز", "palegold"], with_captain: ["مع الكابتن", "sage"],
  fulfilled: ["تم الاستلام", "green"], rejected: ["ألغي", "red"],
};
export const OPEN_STAGES = ["pending", "preparing", "with_captain"];
export const VOUCHER_STATUS = { active: ["فعّالة", "green"], used: ["مستخدمة", "sage"], expired: ["منتهية", "gray"], cancelled: ["ملغاة", "red"] };
export const OFFER_BADGES = { featured: ["مميّز", "gold"], new: ["جديد", "green"], limited: ["كمية محدودة", "amber"] };
export const KINDS = { cash: "رصيد مالي", product: "منتج", gift: "هدية أو خدمة", voucher:"قسيمة" };
export const CATEGORIES = { product: "منتجات NatureCare", sales: "أدوات البيع", cash: "رصيد مالي", gift: "هدايا وخدمات" };
const LOW_STOCK = 3, DAY = 864e5;

const money = (v) => `${N(v)} ل.س`;
// Arabic words with Latin digits everywhere in the console (owner's rule), one date format for the whole club.
export const LOCALE = "ar-SY-u-nu-latn";
const arDate = new Intl.DateTimeFormat(LOCALE, { timeZone: "Asia/Damascus", day: "numeric", month: "long" });
const arTime = new Intl.DateTimeFormat(LOCALE, { timeZone: "Asia/Damascus", hour: "numeric", minute: "2-digit" });
const arDay = new Intl.DateTimeFormat(LOCALE, { timeZone: "Asia/Damascus", weekday: "long", day: "numeric", month: "long" });
const arFull = new Intl.DateTimeFormat(LOCALE, { timeZone: "Asia/Damascus", day: "numeric", month: "long", year: "numeric", hour: "numeric", minute: "2-digit" });
// «16 كانون الأول 2026 في 1:56 م»: vouchers, goals, campaigns, cards, devices, reviews and date-field previews.
export const fullDate = (v) => (v && Number.isFinite(Date.parse(v)) ? arFull.format(new Date(v)) : "—");
// Arabic number agreement: 1 → the noun, 2 → the dual, 3–10 → plural, 11–99 → singular accusative, 100s → singular.
export const NOUNS = {
  day: ["يوم", ["يومان", "يومين"], "أيام", "يوماً", "يوم"], hour: ["ساعة", ["ساعتان", "ساعتين"], "ساعات", "ساعة", "ساعة"],
  minute: ["دقيقة", ["دقيقتان", "دقيقتين"], "دقائق", "دقيقة", "دقيقة"], voucher: ["قسيمة", ["قسيمتان", "قسيمتين"], "قسائم", "قسيمة", "قسيمة"],
  point: ["نقطة", ["نقطتان", "نقطتين"], "نقاط", "نقطة", "نقطة"], claim: ["طلب", ["طلبان", "طلبين"], "طلبات", "طلباً", "طلب"],
  offer: ["عرض", ["عرضان", "عرضين"], "عروض", "عرضاً", "عرض"], marketer: ["مسوّقة", ["مسوّقتان", "مسوّقتين"], "مسوّقات", "مسوّقة", "مسوّقة"],
};
export function arCount(n, noun, { kase = "nom", bare = false } = {}) {
  const f = NOUNS[noun], v = Math.abs(Math.trunc(Number(n) || 0)), r = v % 100;
  if (v === 1 && !bare) return f[0];
  if (v === 2 && !bare) return f[1][kase === "nom" ? 0 : 1];
  const word = v === 1 ? f[0] : v === 2 ? f[1][kase === "nom" ? 0 : 1] : r >= 3 && r <= 10 ? f[2] : r >= 11 ? f[3] : v === 0 ? f[3] : f[4];
  return `${N(v)} ${word}`;
}
// Compact for cards («18.5 ألف»); the exact value goes in the tooltip.
export function compactAr(v) {
  if (v === undefined || v === null || v === "" || !Number.isFinite(Number(v))) return "—";
  const n = Number(v), a = Math.abs(n), one = (x) => (Math.round(x * 10) / 10).toLocaleString("en-US");
  if (a >= 1e6) return `${one(n / 1e6)} مليون`;
  if (a < 1e4) return N(n);
  const k = Math.round((n / 1e3) * 10) / 10;
  return Number.isInteger(k) && Math.abs(k) >= 3 && Math.abs(k) <= 10 ? `${N(k)} آلاف` : `${one(k)} ألف`;
}
const dayKey = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Damascus", year: "numeric", month: "2-digit", day: "2-digit" });
const valid = (v) => v && Number.isFinite(Date.parse(v));
export const shortDate = (v) => (valid(v) ? arDate.format(new Date(v)) : "—");
export const ago = (v, now = Date.now()) => {
  if (!valid(v)) return "";
  const days = Math.floor((now - Date.parse(v)) / DAY);
  if (days <= 0) { const hours = Math.max(0, Math.floor((now - Date.parse(v)) / 36e5)); return hours < 1 ? "الآن" : `منذ ${arCount(hours, "hour", { kase: "gen" })}`; }
  return `منذ ${arCount(days, "day", { kase: "gen" })}`;
};
export const until = (v, now = Date.now()) => {
  if (!valid(v)) return "";
  const days = Math.ceil((Date.parse(v) - now) / DAY);
  return days <= 0 ? "ينتهي اليوم" : days === 1 ? "ينتهي غداً" : `ينتهي بعد ${arCount(days, "day", { kase: "gen" })}`;
};
const option = (value, label, current) => `<option value="${E(value)}"${String(value) === String(current ?? "") ? " selected" : ""}>${E(label)}</option>`;
// A date field shows its value as a sentence-free preview in the club's date format (the native control's display
// follows the browser's locale, so it is never the only reading).
export const datePreview = (local) => {
  try { return local ? fullDate(damascusTime(local)) : "لم يُحدَّد"; } catch { return "تاريخ غير صالح"; }
};
export const field = (name, label, value = "", attrs = "", hint = "") =>
  `<label class="field"><span>${E(label)}</span><input name="${name}" aria-label="${E(label)}" value="${E(value ?? "")}" ${attrs}>${/datetime-local/.test(attrs) ? `<small class="club-date-preview" data-date-preview aria-live="polite">${E(datePreview(value))}</small>` : ""}${hint ? `<small class="field-hint">${E(hint)}</small>` : ""}</label>`;
export const area = (name, label, value = "", attrs = "", hint = "") =>
  `<label class="field wide"><span>${E(label)}</span><textarea name="${name}" aria-label="${E(label)}" rows="3" ${attrs}>${E(value ?? "")}</textarea>${hint ? `<small class="field-hint">${E(hint)}</small>` : ""}</label>`;
export const select = (name, label, items, current = "", attrs = "") =>
  `<label class="field"><span>${E(label)}</span><select name="${name}" ${/aria-label=/.test(attrs) ? "" : `aria-label="${E(label)}"`} ${attrs}>${items.map(([v, t]) => option(v, t, current)).join("")}</select></label>`;
export const timeField = (name, label, value, attrs = "", hint = "") => field(name, label, damascusInput(value), `type="datetime-local" ${attrs}`, hint);
const check = (name, label, on, hint = "") =>
  `<label class="check-field"><input name="${name}" type="checkbox"${on ? " checked" : ""}><span>${E(label)}${hint ? `<small>${E(hint)}</small>` : ""}</span></label>`;
const dot = (label, tone) => `<span class="club-status ${tone}"><i aria-hidden="true"></i>${E(label)}</span>`;
const act = (label, name, id = "", style = "secondary", ic = "", extra = "") =>
  `<button type="button" class="button ${style}" data-club-act="${name}"${id !== "" ? ` data-id="${E(id)}"` : ""} ${extra}>${ic ? icon(ic) : ""}<span>${E(label)}</span></button>`;
const chips = (group, items, current, label) =>
  `<div class="club-chips" role="group" aria-label="${E(label)}">${items.map(([v, t, n]) =>
    `<button type="button" class="club-chip" data-club-filter="${group}" data-value="${E(v)}" aria-pressed="${String(v) === String(current)}">${E(t)}${n !== undefined ? `<b>${E(N(n))}</b>` : ""}</button>`).join("")}</div>`;
const search = (group, value, placeholder, label) =>
  `<label class="club-search"><span class="sr-only">${E(label)}</span>${icon("magnifying-glass")}<input type="search" data-club-search="${group}" value="${E(value)}" placeholder="${E(placeholder)}" aria-label="${E(label)}" autocomplete="off"></label>`;
const resultsHead = (title, total, extra = "") =>
  `<div class="club-results-head"><h2>${E(title)} <span class="club-count">${E(N(total))}</span></h2>${extra}</div>`;
export const emptyState = (title, text, action = "", ic = "leaf") =>
  `<div class="club-empty"><span class="club-empty-icon" aria-hidden="true">${icon(ic)}</span><h3>${E(title)}</h3><p>${E(text)}</p>${action}</div>`;
export const errorState = (message, retry = "retry", detail = "لم يتغير شيء. أعيدي المحاولة بعد التحقق من الاتصال.") =>
  `<div class="club-error" role="alert"><span class="round-icon red" aria-hidden="true">${icon("warning-circle")}</span><div class="grow"><h3>${E(message)}</h3><p>${E(detail)}</p></div>${act("إعادة المحاولة", retry, "", "secondary", "arrows-clockwise")}</div>`;

// Skeletons follow the real layout of each section so the page does not jump when data arrives.
export function skeleton(section) {
  const bar = (w = "70%", h = 14) => `<i style="width:${w};height:${h}px"></i>`;
  if (section === "store") return `<div class="club-skeleton club-offer-grid" aria-busy="true" aria-label="جارٍ تحميل العروض">${Array.from({ length: 6 }, () => `<div class="club-skel-card"><i class="club-skel-art"></i>${bar("40%", 10)}${bar("75%", 16)}${bar("35%", 18)}</div>`).join("")}</div>`;
  if (section === "overview") return `<div class="club-skeleton" aria-busy="true" aria-label="جارٍ تحميل مؤشرات NatureCare Plus"><div class="club-kpis">${Array.from({ length: 4 }, () => `<div class="club-skel-card">${bar("50%", 10)}${bar("60%", 30)}${bar("80%", 10)}</div>`).join("")}</div><div class="club-skel-card">${bar("30%", 12)}${bar("100%", 12)}${bar("60%", 10)}</div></div>`;
  return `<div class="club-skeleton" aria-busy="true" aria-label="جارٍ التحميل"><div class="club-skel-card club-skel-rows">${Array.from({ length: 5 }, () => `<div class="club-skel-row"><i class="club-skel-dot"></i><div>${bar("30%", 10)}${bar("65%", 14)}${bar("45%", 10)}</div></div>`).join("")}</div></div>`;
}

export function nav(current, counts) {
  let group = "";
  return SECTIONS.map(([id, label, ic, g]) => {
    const split = group && g !== group ? '<span class="club-nav-split" aria-hidden="true"></span>' : "";
    group = g;
    const n = counts[id];
    return `${split}<button type="button" class="club-tab" data-club-section="${id}"${id === current ? ' aria-current="page"' : ""}>${icon(ic)}<span>${E(label)}</span>${n ? `<b aria-hidden="true">${E(N(n))}</b>` : ""}</button>`;
  }).join("");
}

// Phones: one button names the current section and opens a grid of all sections (no sideways-scrolling tab strip).
export function navMenu(current, counts) {
  const [, label, ic] = SECTIONS.find((x) => x[0] === current) ?? SECTIONS[0];
  return `<details class="club-nav-menu"><summary><span class="club-nav-menu-current">${icon(ic)}<span>${E(label)}</span></span><span class="club-nav-menu-hint">الأقسام${counts.claims ? ` <b>${E(N(counts.claims))}</b>` : ""}</span>${icon("caret-down")}</summary>
    <div class="club-nav-grid">${SECTIONS.map(([id, t, i]) => `<button type="button" class="club-nav-cell" data-club-section="${id}"${id === current ? ' aria-current="page"' : ""}>${icon(i)}<span>${E(t)}</span>${counts[id] ? `<b aria-hidden="true">${E(N(counts[id]))}</b>` : ""}</button>`).join("")}</div></details>`;
}

// ---------- Overview ----------
export function offerState(item, now = Date.now()) {
  if (item.archived_at) return ["مؤرشف", "gray", "archived"];
  if (!item.active) return ["مسودة", "gray", "draft"];
  if (valid(item.ends_at) && Date.parse(item.ends_at) <= now) return ["انتهت مدته", "red", "ended"];
  if (Number(item.quantity) <= 0) return ["نفدت الكمية", "red", "out"];
  if (valid(item.starts_at) && Date.parse(item.starts_at) > now) return ["مجدول", "palegold", "scheduled"];
  return ["معروض للمسوّقات", "green", "live"];
}
// The overview answers one question: «هل NatureCare Plus بخير، وما الذي يحتاج تدخلي الآن؟». Five numbers, each with one baseline
// and, when something is wrong, an amber count that opens its rows in «يحتاج تدخلك», the one place to act.
// Problem rules: a claim pending more than 3 days; a live offer with 3 or fewer left; an active offer whose window has
// ended; a voucher expiring within 7 days. Period numbers come from the server only (redeemed_30d, redeemed_prev_30d,
// claims_by_stage); when it does not send them the screen says «—», never a client estimate.
export const compact = compactAr;
const exact = (v, unit = "") => (v === undefined || v === null || v === "" ? "لا توجد بيانات" : `${N(v)}${unit}`);
const num = (v) => (v === undefined || v === null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
export const PROBLEMS = {
  claim: ["طلبات متأخرة", "طلب ينتظر التجهيز أكثر من ثلاثة أيام"], low: ["عروض تقارب النفاد", "عرض معروض بقي منه 3 أو أقل"],
  ended: ["عروض انتهت مدتها", "عرض مفعّل انتهت فترته؛ لا تراه المسوّقات"], voucher: ["قسائم تنتهي قريباً", "قسيمة فعّالة تنتهي خلال سبعة أيام"],
};
export function clubHealth(st, now = Date.now()) {
  const m = st.programme?.metrics ?? {}, claims = st.programme?.claims ?? [], stage = (c) => c.stage ?? c.state;
  const byStage = m.claims_by_stage && typeof m.claims_by_stage === "object" ? m.claims_by_stage : null;
  const late = claims.filter((c) => stage(c) === "pending" && valid(c.created_at) && now - Date.parse(c.created_at) > 3 * DAY).sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
  const live = st.rewards.filter((r) => offerState(r, now)[2] === "live");
  const low = live.filter((r) => Number(r.quantity) <= LOW_STOCK).sort((a, b) => Number(a.quantity) - Number(b.quantity));
  const ended = st.rewards.filter((r) => offerState(r, now)[2] === "ended");
  const ov = st.overviewVouchers;
  const active = ov?.rows ?? (st.programme?.vouchers ?? []).filter((v) => v.status === "active");
  const expiring = active.filter((v) => v.status === "active" && valid(v.expires_at) && Date.parse(v.expires_at) - now < 7 * DAY).sort((a, b) => Date.parse(a.expires_at) - Date.parse(b.expires_at));
  return {
    available: num(m.available), earned: num(m.earned), redeemedTotal: num(m.redeemed), redeemed30: num(m.redeemed_30d), redeemedPrev: num(m.redeemed_prev_30d),
    started: m.club_started_at ?? null, byStage,
    pending: byStage ? num(byStage.pending) ?? 0 : null, open: byStage ? OPEN_STAGES.reduce((s, k) => s + (num(byStage[k]) ?? 0), 0) : null,
    late: num(m.late), lateClaims: late,
    vouchersActive: num(ov?.metrics?.active ?? st.programme?.voucher_metrics?.active), outstanding: num(ov?.metrics?.outstanding_fixed), expiring,
    live: live.length, low, ended,
  };
}
export function attentionGroups(st, now = Date.now()) {
  const h = clubHealth(st, now);
  return {
    claim: h.lateClaims.map((c) => ({ id: c.id, name: `#${c.request_no ?? "—"} · ${c.reward_name ?? ""}`, meta: participantName(c), chip: ago(c.created_at, now), act: ["مراجعة الطلب", "open-claim", c.id] })),
    low: h.low.map((r) => ({ id: r.id, name: r.name, meta: CATEGORIES[r.category] ?? KINDS[r.kind] ?? "", chip: Number(r.quantity) <= 0 ? "نفدت" : `متبقٍّ ${N(r.quantity)}`, act: ["تعديل الكمية", "edit-offer", r.id] })),
    ended: h.ended.map((r) => ({ id: r.id, name: r.name, meta: CATEGORIES[r.category] ?? KINDS[r.kind] ?? "", chip: `انتهى ${shortDate(r.ends_at)}`, act: ["أرشفة", "archive-offer", r.id] })),
    voucher: h.expiring.map((v) => ({ id: v.id, name: v.code, code: true, meta: participantName(v), chip: until(v.expires_at, now).replace("ينتهي ", ""), act: ["تمديد", "voucher-extend-from-overview", v.id] })),
  };
}
export function attentionList(st, now = Date.now()) {
  const g = attentionGroups(st, now);
  return Object.entries(g).flatMap(([kind, rows]) => rows.map((r) => ({ kind, ...r })));
}
export function overview(st, now = Date.now()) {
  const h = clubHealth(st, now), claims = st.programme?.claims ?? [], groups = attentionGroups(st, now);
  const chip = (kind, text) => `<button type="button" class="club-flag-chip" data-club-act="attention" data-id="${kind}" aria-controls="club-attention" title="${E(PROBLEMS[kind][1])}"><span class="club-flag">${icon("warning-circle")}${E(text)}</span></button>`;
  const tile = (label, ic, value, valueTip, baseline, chips = "", entity = "") =>
    `<article class="club-kpi${entity ? ` ${entity}` : ""}"><div class="club-kpi-top"><span>${E(label)}</span><span class="club-kpi-icon" aria-hidden="true">${icon(ic)}</span></div><strong title="${E(valueTip)}">${value}</strong><small class="club-kpi-base">${baseline}</small>${chips ? `<div class="club-kpi-chips">${chips}</div>` : ""}</article>`;
  const since = h.started ? `منذ انطلاق NatureCare Plus في ${shortDate(h.started)}` : "";
  let base30;
  if (h.redeemed30 === null) base30 = '<span class="club-was" title="لا يرسل الخادم رقم الثلاثين يوماً بعد">—</span>';
  else if (h.redeemedPrev === null) base30 = `<span class="club-was" title="${E(since ? `لا فترة سابقة للمقارنة؛ ${since}` : "لا فترة سابقة للمقارنة")}">— قبلها</span>`;
  else if (h.redeemedPrev < 100) base30 = `<span class="club-was" title="الثلاثون يوماً السابقة: ${E(N(h.redeemedPrev))} نقطة">كان ${E(compactAr(h.redeemedPrev))}</span>`;
  else { const d = Math.round(((h.redeemed30 - h.redeemedPrev) / h.redeemedPrev) * 100); base30 = `<span class="club-delta" title="الثلاثون يوماً السابقة: ${E(N(h.redeemedPrev))} نقطة">${d >= 0 ? "▲" : "▼"} ${E(N(Math.abs(d)))}% عن السابقة</span>`; }
  const lowShare = h.live ? h.low.length / h.live : 0;
  const kpis = `<section class="club-kpis club-ov-kpis" aria-label="حال NatureCare Plus">
    ${tile("النقاط المتاحة", "star-four", E(compactAr(h.available)), `${exact(h.available, " نقطة")}: تستطيع المسوّقات استبدالها الآن، وهي التزام على الشركة.`, h.earned === null ? "<span>—</span>" : `<span title="كل النقاط المكتسبة: ${E(exact(h.earned))}">من ${E(compactAr(h.earned))} مكتسبة</span>`, "", "points")}
    ${tile("مستبدلة · 30 يوماً", "package", E(compactAr(h.redeemed30)), h.redeemed30 === null ? "لا يرسل الخادم هذا الرقم بعد" : `${N(h.redeemed30)} نقطة في طلبات سُلّمت خلال آخر 30 يوماً. منذ البداية: ${exact(h.redeemedTotal)}.`, base30, "", "points")}
    ${tile("طلبات بانتظار التجهيز", "clock-counter-clockwise", E(h.pending === null ? "—" : N(h.pending)), "طلبات استبدال لم تُجهّز بعد", `<span>${h.open === null ? "—" : `${E(N(h.open))} مفتوحة`}</span>`, h.late ? chip("claim", `${N(h.late)} متأخر`) : "")}
    ${tile("القسائم الفعّالة", "ticket", E(compactAr(h.vouchersActive)), "قسائم يمكن استخدامها الآن", h.outstanding === null ? '<span title="تظهر قيمة القسائم الثابتة بعد تحميل القسائم">—</span>' : `<span class="club-money" title="قيمة القسائم الثابتة الفعّالة التي لم تُستخدم: ${E(N(h.outstanding))} ل.س">${E(compactAr(h.outstanding))} ل.س لم تُستخدم</span>`, groups.voucher.length ? chip("voucher", `${N(groups.voucher.length)} ${groups.voucher.length === 1 ? "تنتهي" : "تنتهي"} خلال أسبوع`) : "")}
    ${tile("عروض تقارب النفاد", "warning-circle", E(N(h.low.length)), "عروض معروضة بقي منها 3 أو أقل", `<span>من ${E(N(h.live))} معروضة</span><span class="club-bar small" role="img" aria-label="${E(N(h.low.length))} من ${E(N(h.live))}"><i style="--p:${lowShare}"></i></span>`,
      `${groups.low.length ? chip("low", `${N(groups.low.length)} ${groups.low.length === 1 ? "يقارب" : "تقارب"} النفاد`) : ""}${groups.ended.length ? chip("ended", `${N(groups.ended.length)} ${groups.ended.length === 1 ? "انتهت مدته" : "انتهت مدتها"}`) : ""}`)}
  </section>`;
  const filter = PROBLEMS[st.attentionKind] ? st.attentionKind : "";
  const total = Object.values(groups).reduce((s, g) => s + g.length, 0);
  const row = (kind, x) => `<li data-attention="${kind}"><div class="grow"><strong>${x.code ? `<span class="club-code" dir="ltr">${E(x.name)}</span>` : E(x.name)}</strong><small>${E(x.meta)}</small></div><span class="club-flag" title="${E(PROBLEMS[kind][1])}">${icon("warning-circle")}${E(x.chip)}</span>${act(x.act[0], x.act[1], x.act[2], "secondary")}</li>`;
  const list = Object.entries(groups).filter(([kind, rows]) => rows.length && (!filter || kind === filter)).map(([kind, rows]) => {
    const shown = filter ? rows : rows.slice(0, 3);
    return `<li class="club-attention-group"><h3>${E(PROBLEMS[kind][0])} <span class="club-count warm">${E(N(rows.length))}</span></h3></li>${shown.map((x) => row(kind, x)).join("")}${rows.length > shown.length ? `<li class="club-attention-more">${act(`عرض الباقي (${N(rows.length - shown.length)})`, "attention", kind, "text", "caret-down", 'aria-controls="club-attention"')}</li>` : ""}`;
  }).join("");
  const empty = !st.rewards.length && !claims.length;
  const attention = `<section class="panel club-panel club-attention-panel" id="club-attention" aria-labelledby="club-attention-title"><div class="club-panel-head"><h2 id="club-attention-title" tabindex="-1" title="كل ما يخالف قواعد NatureCare Plus الآن: طلب متأخر أكثر من ثلاثة أيام، عرض يقارب النفاد أو انتهت مدته، قسيمة تنتهي خلال سبعة أيام">يحتاج تدخلك <span class="club-count${total ? " warm" : ""}">${E(N(total))}</span></h2>${filter ? act("عرض الكل", "attention", "", "text", "x") : ""}</div>
    ${total ? `<ul class="club-attention">${list}</ul>`
      : empty ? emptyState("كل شيء جاهز لأول عرض في NatureCare Plus", "تظهر هنا الطلبات المتأخرة والعروض التي تقارب النفاد بعد أن تبدأ المسوّقات الاستبدال.", act("إنشاء أول عرض", "new-offer", "", "primary", "plus"), "star-four")
        : emptyState("لا شيء ينتظرك الآن", "لا طلبات متأخرة، ولا عروض تقارب النفاد، ولا قسائم تنتهي هذا الأسبوع.", "", "check-circle")}</section>`;
  const segments = Object.entries(CLAIM_STAGES).map(([k, [t, tone]]) => ({ k, t, tone, n: h.byStage ? num(h.byStage[k]) ?? 0 : null }));
  const stageTotal = h.byStage ? segments.reduce((s, x) => s + x.n, 0) : null;
  const bar = `<section class="panel club-panel club-ov-stage"><div class="club-panel-head"><h2 title="كل طلبات الاستبدال حسب مرحلتها، كما يعدّها الخادم. المحجوز يعود إلى الرصيد عند الإلغاء.">الطلبات حسب المرحلة <span class="club-count">${E(stageTotal === null ? "—" : N(stageTotal))}</span></h2>${act("فتح الطلبات", "go", "claims", "text", "arrow-left")}</div>
    ${stageTotal ? `<div class="club-segments" role="img" aria-label="${E(segments.map((s) => `${s.t} ${s.n}`).join("، "))}">${segments.filter((s) => s.n).map((s) => `<i class="${s.tone}" style="flex-grow:${s.n}" title="${E(s.t)}: ${E(N(s.n))} (${E(N(Math.round((s.n / stageTotal) * 100)))}%)"></i>`).join("")}</div>
    <ul class="club-legend">${segments.map((s) => `<li>${dot(s.t, s.tone)}<b>${E(N(s.n))}</b></li>`).join("")}</ul>
    <details class="club-table-toggle"><summary>عرض كجدول</summary><div class="table-scroll"><table><thead><tr><th>المرحلة</th><th class="num">الطلبات</th><th class="num">النسبة</th></tr></thead><tbody>${segments.map((s) => `<tr><td>${E(s.t)}</td><td class="num">${E(N(s.n))}</td><td class="num">${E(N(Math.round((s.n / stageTotal) * 100)))}%</td></tr>`).join("")}</tbody></table></div></details>`
      : `<p class="club-quiet">${stageTotal === 0 ? "لا طلبات بعد." : "—"}</p>`}</section>`;
  const leaders = (st.leaders ?? []).slice().sort((a, b) => Number(b.points) - Number(a.points)).slice(0, 6), top1 = Number(leaders[0]?.points ?? 0) || 1;
  const top = `<section class="panel club-panel club-ov-leaders"><div class="club-panel-head"><h2 title="القطع في الطلبات المسلّمة × جائزة القطعة وقت الطلب">نقاط بيع المنتجات</h2>${act("كل المسوّقات", "go", "members", "text", "arrow-left")}</div>
    ${leaders.length ? `<ol class="club-leaders">${leaders.map((r, i) => `<li style="--share:${Number(r.points) / top1}"><span class="club-rank">${E(N(i + 1))}</span><div class="grow"><strong>${E(r.name)}</strong><small>${r.role === "marketer" ? "مسوّقة" : "مشرفة"}</small></div><b title="${E(N(r.points))} نقطة">${E(compactAr(r.points))} <small>نقطة</small></b></li>`).join("")}</ol>`
      : `<p class="club-quiet">لا نقاط بيع بعد.</p>`}</section>`;
  return `<div class="club-overview">${kpis}${attention}${bar}${top}</div>`;
}

// ---------- Store ----------
export function storeFilter(st) {
  const f = st.store, q = f.query.trim().toLocaleLowerCase("ar");
  return st.rewards.filter((r) => {
    const s = offerState(r)[2];
    if (f.filter === "archived" ? s !== "archived" : s === "archived") return false;
    if (f.filter === "live" && s !== "live") return false;
    if (f.filter === "draft" && s !== "draft") return false;
    if (f.filter === "low" && !(Number(r.quantity) <= LOW_STOCK && s !== "draft")) return false;
    return !q || `${r.name} ${r.description ?? ""} ${KINDS[r.kind] ?? ""}`.toLocaleLowerCase("ar").includes(q);
  });
}
const kindIcon = (r) => (r.kind === "cash" ? "wallet" : r.kind === "product" ? "leaf" : "gift");
const hasImage = (r) => !!(r.image_url && /^https:\/\//.test(r.image_url));
export function offerArt(r, cls = "club-offer-art") {
  return hasImage(r)
    ? `<div class="${cls}"><img src="${E(r.image_url)}" alt="" loading="lazy" decoding="async" onerror="this.remove()"><span aria-hidden="true">${icon(kindIcon(r))}</span></div>`
    : `<div class="${cls} is-empty"><span aria-hidden="true">${icon(kindIcon(r))}</span></div>`;
}
// The words beside the switch agree with the badge: on but outside its window, scheduled or sold out says so.
export function switchState(r) {
  const key = offerState(r)[2];
  return !r.active ? "موقوف" : key === "ended" ? "مفعّل · خارج الفترة" : key === "scheduled" ? "مفعّل · مجدول" : key === "out" ? "مفعّل · نفد" : "متاح";
}
function offerCard(r, i, n, reorder, settled) {
  const [label, tone, key] = offerState(r), b = OFFER_BADGES[r.badge], image = hasImage(r);
  const qty = Number(r.quantity ?? 0), low = qty <= LOW_STOCK && key !== "draft" && key !== "archived";
  const window = valid(r.ends_at) ? `حتى ${shortDate(r.ends_at)}` : valid(r.starts_at) && Date.parse(r.starts_at) > Date.now() ? `يبدأ ${shortDate(r.starts_at)}` : "دون موعد انتهاء";
  const title = `<div class="club-offer-line">${b ? `<span class="club-word ${b[1]}">${E(b[0])}</span>` : `<span class="club-word muted">${E(CATEGORIES[r.category] ?? KINDS[r.kind] ?? "")}</span>`}${dot(label, tone)}</div>
      <h3 title="${E(r.name)}">${E(r.name)}</h3><small>${E(b ? CATEGORIES[r.category] ?? KINDS[r.kind] ?? "" : KINDS[r.kind] ?? "")} · ${E(window)}</small>`;
  return `<article class="club-offer${image ? " has-image" : ""}${key === "archived" ? " is-archived" : ""}${settled === r.id ? " is-settled" : ""}" data-offer="${E(r.id)}" style="--i:${Math.min(i, 8)}"${reorder ? ' draggable="true"' : ""} aria-label="${E(r.name)}">
    ${image ? offerArt(r) : ""}
    <div class="club-offer-body">
      ${image ? title : `<div class="club-offer-head"><span class="club-offer-tile" aria-hidden="true">${icon(kindIcon(r))}</span><div class="grow">${title}</div></div>`}
      <div class="club-offer-figures"><p class="club-offer-points"><b>${E(N(r.points))}</b> نقطة</p>
      <p class="club-stock${low ? " low" : ""}">${low ? icon("warning-circle") : ""}${qty <= 0 ? "نفدت الكمية" : `متبقٍّ ${E(N(qty))}`}${r.kind === "cash" && Number(r.cash) ? ` · ${E(money(r.cash))}` : ""}</p></div>
    </div>
    <div class="club-offer-actions">
      ${key === "archived" ? act("استعادة", "restore-offer", r.id, "secondary", "arrows-clockwise") : `${act("تعديل", "edit-offer", r.id, "secondary", "pencil-simple", `aria-label="تعديل ${E(r.name)}"`)}
      <label class="club-switch"><input type="checkbox" data-club-toggle="${E(r.id)}"${r.active ? " checked" : ""}><span class="sr-only">إتاحة ${E(r.name)} في المتجر</span><i aria-hidden="true"></i><span class="club-switch-state" aria-hidden="true">${switchState(r)}</span></label>`}
      <details class="club-menu"><summary class="button icon-button" aria-label="إجراءات ${E(r.name)}">${icon("dots-three")}</summary><div class="club-menu-list">
        ${act("تكرار العرض", "duplicate-offer", r.id, "plain", "copy")}
        ${key !== "archived" ? `${i > 0 ? act("نقل للأمام", "move-offer", r.id, "plain", "arrow-right", 'data-dir="-1"') : ""}${i < n - 1 ? act("نقل للخلف", "move-offer", r.id, "plain", "arrow-left", 'data-dir="1"') : ""}${act("أرشفة العرض", "archive-offer", r.id, "plain", "archive")}` : ""}
      </div></details>
    </div>
  </article>`;
}
export function store(st) {
  const f = st.store, rows = storeFilter(st), all = st.rewards;
  const counts = { all: all.filter((r) => !r.archived_at).length, live: all.filter((r) => offerState(r)[2] === "live").length, draft: all.filter((r) => offerState(r)[2] === "draft").length,
    low: all.filter((r) => !r.archived_at && r.active && Number(r.quantity) <= LOW_STOCK).length, archived: all.filter((r) => r.archived_at).length };
  const days = st.settings?.validity_days;
  const validity = `<form class="club-validity" data-programme-form="settings" data-unsaved><span class="round-icon" aria-hidden="true">${icon("clock-counter-clockwise")}</span><div class="grow"><h3>صلاحية النقاط الجديدة</h3><p>${days ? `تنتهي كل دفعة نقاط بعد ${N(days)} يوماً من اكتسابها.` : "لا تنتهي النقاط الجديدة حالياً."} لا يتغير ما اكتُسب سابقاً.</p></div>
    <label class="field compact"><span>عدد أيام الصلاحية</span><input name="days" type="number" min="1" max="1825" value="${E(days ?? "")}" placeholder="دون انتهاء"></label><button class="button secondary" type="submit">حفظ الصلاحية</button></form>`;
  const reorder = f.filter === "all" && !f.query.trim();
  const toolbar = `<div class="club-toolbar">${resultsHead("عروض المتجر", rows.length, act("عرض جديد", "new-offer", "", "primary", "plus"))}
    <div class="club-toolbar-row">${search("store", f.query, "ابحثي باسم العرض أو وصفه", "بحث في العروض")}${chips("store", [["all", "الكل", counts.all], ["live", "معروضة", counts.live], ["draft", "مسودات", counts.draft], ["low", "تقارب النفاد", counts.low], ["archived", "مؤرشفة", counts.archived]], f.filter, "تصفية العروض")}</div></div>`;
  let results;
  if (!all.length) results = emptyState("المتجر فارغ", "أنشئي أول عرض تستبدل به المسوّقات نقاطهن: منتج، أو رصيد مالي، أو هدية.", act("إنشاء أول عرض", "new-offer", "", "primary", "plus"), "star-four");
  else if (!rows.length) results = emptyState("لا عروض تطابق هذا العرض", f.query ? `لا نتائج لـ«${f.query}». جرّبي كلمة أقصر أو امسحي البحث.` : "لا عروض في هذا التصنيف الآن.", act("مسح البحث والتصفية", "clear-filters", "store", "secondary", "x"), "magnifying-glass");
  else results = `${reorder ? '<p class="club-hint club-drag-hint">اسحبي البطاقة لترتيب ظهورها في متجر المسوّقة، أو استعملي «نقل للأمام/للخلف» من قائمة البطاقة.</p>' : ""}<div class="club-offer-grid${st.store.animate ? " is-entering" : ""}" data-club-results="store">${rows.map((r, i) => offerCard(r, i, rows.length, reorder, st.settled)).join("")}</div>`;
  return `${validity}${toolbar}${results}`;
}

// The offer editor sits in the side panel with a live preview of the marketer's store card.
export function offerPreview(r) {
  const b = OFFER_BADGES[r.badge], qty = Number(r.quantity ?? 0), points = Number(r.points || 0);
  return `<div class="club-phone" aria-hidden="true"><div class="club-phone-bar"><span>متجر النقاط</span><small>رصيدك ${N(850)} نقطة</small></div>
    <div class="club-phone-card">${offerArt(r, "club-phone-art")}${b ? `<span class="club-word ${b[1]}">${E(b[0])}</span>` : ""}
    <strong>${E(r.name || "اسم العرض")}</strong><small>${E(CATEGORIES[r.category] ?? "")}</small>
    <b class="club-phone-points">${E(N(points))} نقطة</b>
    <small class="${qty <= 0 ? "warn" : ""}">${qty <= 0 ? "بانتظار عودة التوفر" : points <= 850 ? "متاحة برصيدك الآن" : `تحتاجين ${N(points - 850)} نقطة إضافية`}</small>
    <span class="club-phone-button">اكتشفي المكافأة</span></div></div>`;
}
export function offerForm(r, products) {
  const kind = r.kind ?? "cash";
  return `<form data-programme-form="reward" class="club-drawer-form" novalidate>
    ${drawerHead(r.name ? "تعديل العرض" : "عرض جديد", r.name ? r.name : "يظهر في متجر النقاط للمسوّقات والمشرفات عند إتاحته.", "STORE OFFER")}
    <div class="club-drawer-body club-offer-editor"><div class="form-grid">
      <p class="wide club-form-error" data-form-error role="alert" hidden></p>
      ${field("name", "اسم العرض", r.name, 'required maxlength="120" class="wide-input"')}
      ${select("kind", "نوع الجائزة", Object.entries(KINDS), kind, 'aria-label="نوع الجائزة"')}
      ${select("category", "قسم المتجر", Object.entries(CATEGORIES), r.category ?? "gift", 'aria-label="قسم المتجر"')}
      <div class="wide" data-kind-only="voucher"${kind==="voucher"?"":" hidden"}>${prizeFields({kind:r.voucher_kind,value:r.voucher_value,terms:r.voucher_terms},{products,provinces:r.voucher_provinces??[]},"voucher_",true)}</div>
      ${field("points", "تكلفة النقاط", r.points, 'required type="number" min="1" inputmode="numeric"')}
      ${field("quantity", "كمية الجوائز المخصصة", r.quantity ?? 0, 'required type="number" min="0" inputmode="numeric"', "يظهر تحذير حين يبقى 3 أو أقل.")}
      <div class="club-disclose wide" data-kind-only="cash"${kind === "cash" ? "" : " hidden"}>${field("cash", "مبلغ جائزة الرصيد (ل.س)", r.cash ?? 0, 'type="number" min="0" step="0.01"')}</div>
      <div class="club-disclose wide" data-kind-only="product"${kind === "product" ? "" : " hidden"}>${select("product_id", "منتج الجائزة", products, r.product_id ?? "")}</div>
      ${select("badge", "شارة العرض", [["", "دون شارة"], ["featured", "مميّز"], ["new", "جديد"], ["limited", "كمية محدودة"]], r.badge ?? "")}
      ${field("image_url", "رابط صورة الجائزة", r.image_url ?? "", 'type="url" pattern="https://.*" inputmode="url"', "رابط https لصورة مربعة.")}
      ${timeField("starts_at", "البداية بتوقيت دمشق", r.starts_at)}
      ${timeField("ends_at", "النهاية بتوقيت دمشق", r.ends_at)}
      ${area("description", "الوصف", r.description ?? "", 'maxlength="600"')}
      ${area("terms", "شروط الاستبدال", r.terms ?? "", 'maxlength="1000"')}
      ${field("delivery_method", "طريقة الاستلام (دون أجرة إضافية)", r.delivery_method ?? "تنسيق الاستلام دون أجرة إضافية", 'required maxlength="240"')}
      ${field("company_cost", "تكلفة الهدية على الشركة (ل.س)", r.company_cost ?? 0, 'type="number" min="0" step="0.01"', "لا تراها المسوّقة؛ تدخل في تكلفة الجوائز.")}
      ${check("active", "إتاحة العرض", r.active, "يظهر في المتجر ضمن فترته.")}
    </div><aside class="club-preview"><span class="eyebrow">معاينة في تطبيق المسوّقة</span><div data-offer-preview>${offerPreview(r)}</div></aside></div>
    ${drawerFoot("حفظ العرض")}</form>`;
}
export const drawerHead = (title, caption, eyebrow = "") =>
  `<div class="club-drawer-head"><div class="grow">${eyebrow ? `<span class="eyebrow">${E(eyebrow)}</span>` : ""}<h2 id="club-drawer-title" tabindex="-1">${E(title)}</h2>${caption ? `<p>${E(caption)}</p>` : ""}</div><button type="button" class="button icon-button" data-club-close aria-label="إغلاق اللوحة">${icon("x")}<span>إغلاق</span></button></div>`;
export const drawerFoot = (label, cancel = "رجوع", extra = "") =>
  `<div class="club-drawer-foot">${extra}<button type="button" class="button secondary" data-club-close>${E(cancel)}</button><button type="submit" class="button primary">${E(label)}</button></div>`;

// ---------- Claims ----------
export function claimMatches(c, f) {
  const stage = c.stage ?? c.state;
  if (f.stage === "open" ? !OPEN_STAGES.includes(stage) : f.stage !== "all" && stage !== f.stage) return false;
  const q = f.query.trim().toLocaleLowerCase("ar");
  return !q || `${c.request_no ?? ""} ${c.reward_name ?? ""} ${participantName(c)} ${c.phone ?? ""} ${c.recipient_name ?? ""}`.toLocaleLowerCase("ar").includes(q);
}
const CLAIM_ACTION = { pending: "تجهيز", preparing: "تسليم", with_captain: "متابعة" };
function claimCard(c, captains, settled, now, open) {
  const stage = c.stage ?? c.state, [label, tone] = CLAIM_STAGES[stage] ?? [stage, "gray"];
  const late = stage === "pending" && valid(c.created_at) && now - Date.parse(c.created_at) > 3 * DAY;
  const needsAddress = stage === "pending" && !String(c.address ?? "").trim() && !["cash","voucher"].includes(c.kind);
  const panelId = `claim-panel-${c.id}`, primary = c.state === "pending" && stage === "pending";
  const form = c.state === "pending" ? `<form data-programme-form="club_claim" data-claim="${E(c.id)}" data-revision="${E(c.revision ?? 0)}" class="club-claim-form" data-unsaved>
    ${stage === "pending" ? select("captain", "كابتن ومستودع التجهيز", captains, "", 'aria-label="كابتن ومستودع التجهيز"') : ""}
    ${needsAddress ? `<p class="wide club-note">${icon("warning-circle")}<span>لا يوجد عنوان استلام لهذا الطلب. أدخلي بيانات المستلمة قبل التجهيز.</span></p>${field("recipient_name", "اسم المستلمة", c.recipient_name ?? "", 'maxlength="120"')}${field("recipient_phone", "رقم المستلمة", c.phone ?? "", 'inputmode="tel" maxlength="20"')}${field("recipient_address", "عنوان الاستلام", "", 'maxlength="500"')}` : ""}
    ${field("note", "ملاحظة أو إثبات استلام الهدية المرتجعة", "", 'maxlength="300"')}
    <p class="wide club-form-error" data-form-error role="alert" hidden></p>
    <div class="button-row wide">${stage === "pending" && c.kind==="voucher"?'<button class="button primary" type="submit" value="approve">اعتماد وإصدار القسيمة</button>':stage === "pending" ? '<button class="button primary" type="submit" value="prepare">تجهيز وإسناد الجائزة</button>' : stage === "preparing" ? '<button class="button primary" type="submit" value="dispatch">تسليمها للكابتن</button>' : ""}
    <button class="button danger-quiet" type="submit" value="${stage === "with_captain" ? "returned" : "cancel"}">${stage === "with_captain" ? "إثبات استرجاع الهدية وإلغاء" : c.goal_id ? "إلغاء طلب الجائزة" : "إلغاء ورد النقاط"}</button></div></form>` : "";
  return `<article class="club-claim${open ? " is-open" : ""}${settled === c.id ? " is-settled" : ""}" data-claim="${E(c.id)}">
    <div class="club-claim-row"><div class="grow"><h3>#${E(c.request_no ?? "—")} · ${E(c.reward_name ?? "جائزة")}</h3><small class="club-meta">${E(participantName(c))} · ${E(ago(c.created_at, now))}</small></div>
      <span class="club-claim-chips">${dot(label, tone)}${late ? `<span class="club-flag">${icon("warning-circle")}متأخر</span>` : ""}</span>
      <b class="club-row-figure">${c.cost ? `${E(N(c.cost))}<small>نقطة</small>` : `<small>${c.goal_id ? "جائزة هدف" : "هدية تحدٍّ"}</small>`}</b>
      <button type="button" class="button ${primary ? "primary" : "secondary"} club-claim-toggle" data-club-act="toggle-claim" data-id="${E(c.id)}" aria-expanded="${open}" aria-controls="${panelId}">${E(CLAIM_ACTION[c.state === "pending" ? stage : ""] ?? "التفاصيل")}${icon("caret-down")}</button></div>
    ${open ? `<div class="club-claim-panel" id="${panelId}"><dl class="club-claim-facts"><div><dt>المستلمة</dt><dd>${E(c.recipient_name || "—")}</dd></div><div><dt>الهاتف</dt><dd dir="ltr">${E(c.phone || "—")}</dd></div><div><dt>العنوان</dt><dd>${E(c.address || "—")}</dd></div>${c.product ? `<div><dt>المنتج</dt><dd>${E(c.product)}</dd></div>` : ""}${c.captain ? `<div><dt>الكابتن</dt><dd>${E(c.captain)}</dd></div>` : ""}</dl>${form}</div>` : ""}</article>`;
}
export function claims(st, captains, now = Date.now()) {
  const f = st.claimsView, all = st.programme?.claims ?? [];
  const stageOf = (c) => c.stage ?? c.state;
  const count = (k) => all.filter((c) => stageOf(c) === k).length;
  const rows = all.filter((c) => claimMatches(c, f));
  const toolbar = `<div class="club-toolbar">${resultsHead("طلبات الاستبدال", rows.length)}
    <div class="club-toolbar-row">${search("claims", f.query, "رقم الطلب، الاسم، الجائزة أو الهاتف", "بحث في الطلبات")}${chips("claims", [["open", "المفتوحة", OPEN_STAGES.reduce((s, k) => s + count(k), 0)], ...Object.entries(CLAIM_STAGES).map(([k, [t]]) => [k, t, count(k)]), ["all", "الكل", all.length]], f.stage, "تصفية حسب المرحلة")}</div></div>`;
  if (!all.length) return toolbar + emptyState("لا طلبات استبدال بعد", "تظهر طلبات المسوّقات والمشرفات هنا لتجهيزها وإسنادها.", act("فتح متجر النقاط", "go", "store", "secondary", "star-four"), "package");
  if (!rows.length) return toolbar + emptyState("لا طلبات تطابق التصفية", f.query ? `لا نتائج لـ«${f.query}». جرّبي رقم الطلب أو رقم هاتف المستلمة.` : "لا طلبات في هذه المرحلة الآن.", act("مسح البحث والتصفية", "clear-filters", "claims", "secondary", "x"), "magnifying-glass");
  const groups = Object.keys(CLAIM_STAGES).map((k) => [k, rows.filter((c) => stageOf(c) === k)]).filter(([, list]) => list.length);
  return toolbar + `<div class="club-claim-groups" data-club-results="claims">${groups.map(([k, list]) => `<section class="club-claim-group"><h2 class="club-group-title">${dot(CLAIM_STAGES[k][0], CLAIM_STAGES[k][1])}<b>${E(N(list.length))}</b></h2>${list.map((c) => claimCard(c, captains, st.settled, now, st.claimsView.open === c.id)).join("")}</section>`).join("")}</div>`;
}

// ---------- Vouchers ----------
export const codeChip = (code) => `<button type="button" class="club-code-chip" data-club-act="copy-code" data-id="${E(code)}" aria-label="نسخ الرمز ${E(code)}" title="نسخ الرمز"><span class="club-code" dir="ltr">${E(code)}</span>${icon("copy")}</button>`;
export const tierName = (t) => (t && typeof t === "object" ? t.title : t) || "";
export const voucherValue = (v) => (v.kind === "percent" ? `${N(v.value)}%${Number(v.cap) ? ` حتى ${money(v.cap)}` : ""}${Number(v.min_order) ? ` · لطلب من ${money(v.min_order)}` : ""}` : v.kind === "fixed" ? money(v.value) : "");
function voucherRow(v, now, settled) {
  const [label, tone] = VOUCHER_STATUS[v.status] ?? [v.status, "gray"];
  const meta = [participantName(v), v.source === "manual" ? (v.reason ? `يدوية: ${v.reason}` : "يدوية") : v.goal ? `هدف «${v.goal}»` : "من هدف", voucherValue(v)].filter(Boolean).join(" · ");
  const detail = v.status === "used" ? `أُضيف ${money(v.amount)}${v.order_no ? ` · طلب #${v.order_no}` : ""}` : v.status === "active" ? `${until(v.expires_at, now)} · ${fullDate(v.expires_at)}` : v.status === "cancelled" ? (v.cancel_reason ? `سبب الإلغاء: ${v.cancel_reason}` : "أُلغيت") : `انتهت ${fullDate(v.expires_at)} دون استخدام`;
  return `<li class="club-row${settled === v.id ? " is-settled" : ""}" data-voucher="${E(v.id)}"><div class="grow"><div class="club-row-status">${dot(label, tone)}<small>${E(detail)}</small></div>
    <h3>${codeChip(v.code)}<span class="club-row-title">${E(v.title || "قسيمة")}</span></h3><small class="club-meta">${E(meta)}</small></div>
    ${(v.status === "active" || v.status === "expired") && v.id && !v.locked ? `<div class="club-row-actions">${act(v.status === "expired" ? "إعادة تفعيل" : "تمديد", "voucher-extend", v.id, "secondary", "calendar-blank")}${v.status === "active" ? act("إلغاء القسيمة", "voucher-cancel", v.id, "danger-quiet", "x") : ""}</div>` : `<b class="club-row-figure">${v.status === "used" ? E(N(v.amount)) + "<small>ل.س</small>" : ""}</b>`}</li>`;
}
export function vouchers(st, now = Date.now()) {
  const v = st.vouchersView, m = v.metrics ?? {};
  const tiles = [["issued", "صدرت"], ["active", "فعّالة"], ["used", "استُخدمت"], ["expired", "انتهت"], ["cancelled", "أُلغيت"]];
  // Metrics follow the search and the source but not the status, so they double as the status chips' counts.
  const metrics = `<section class="club-mini-kpis" aria-label="مؤشرات القسائم">${tiles.map(([k, t]) => `<div><small>${E(t)}</small><strong>${E(m[k] === undefined ? "—" : N(m[k]))}</strong></div>`).join("")}<div class="accent"><small>أُضيف إلى الأرصدة</small><strong>${E(m.credited === undefined ? "—" : money(m.credited))}</strong>${Number(m.outstanding_fixed) ? `<small>${E(money(m.outstanding_fixed))} قسائم ثابتة لم تُستخدم بعد</small>` : ""}</div></section>`;
  const fallback = v.fallback ? `<p class="club-banner">${icon("warning-circle")}<span>يعرض هذا القسم قسائم الأهداف فقط إلى أن يُحدَّث الخادم. الإصدار اليدوي والإلغاء والتمديد يعملان بعد التحديث.</span></p>` : "";
  const toolbar = `<div class="club-toolbar">${resultsHead("القسائم", v.total)}
    <div class="club-toolbar-row">${search("vouchers", v.query, "الرمز أو اسم صاحبة القسيمة", "بحث في القسائم")}${chips("vouchers", [["", "الكل", m.issued], ...Object.entries(VOUCHER_STATUS).map(([k, [t]]) => [k, t, m[k]])], v.status, "تصفية حسب الحالة")}
    ${select("source", "المصدر", [["", "كل المصادر"], ["goal", `من الأهداف${m.goal !== undefined && !v.source ? ` (${N(m.goal)})` : ""}`], ["manual", `يدوية${m.manual !== undefined && !v.source ? ` (${N(m.manual)})` : ""}`]], v.source, 'data-club-select="vouchers-source" class="compact"').replace('class="field"', 'class="field compact club-inline-field"')}</div></div>`;
  let results;
  if (v.state === "loading" && !v.rows.length) results = skeleton("vouchers");
  else if (v.state === "error") results = errorState(v.error || "تعذّر تحميل القسائم.", "retry-vouchers");
  else if (!v.rows.length) results = v.query || v.status || v.source ? emptyState("لا قسائم تطابق البحث", v.query ? `لا نتائج لـ«${v.query}». جرّبي آخر أربعة أحرف من الرمز أو اسم صاحبة القسيمة.` : "لا قسائم بهذه الحالة أو المصدر.", act("مسح البحث والتصفية", "clear-filters", "vouchers", "secondary", "x"), "magnifying-glass")
    : emptyState("لم تصدر قسائم بعد", "تصدر قسائم الأهداف للمسوّقات والمشرفات الفائزات. يقتصر الإصدار اليدوي على المسوّقات.", act("إصدار أول قسيمة", "issue", "", "primary", "plus"), "ticket");
  else results = `<ul class="club-rows${v.state === "loading" ? " is-refreshing" : ""}" data-club-results="vouchers">${v.rows.map((x) => voucherRow(x, now, st.settled)).join("")}</ul>${v.rows.length < v.total ? `<div class="club-more">${act(`عرض المزيد (${N(v.total - v.rows.length)})`, "more-vouchers", "", "secondary", "caret-down")}</div>` : ""}`;
  return `${fallback}${metrics}${toolbar}${results}`;
}

// The manual voucher issue journey: recipients, value, validity and reason, then a confirmation summary, then success.
export function issueForm(st, teams) {
  const d = st.issue, picked = d.picked;
  if (d.step === "done") return `<div class="club-drawer-form">${drawerHead("صدرت القسائم", "", "VOUCHERS")}<div class="club-drawer-body club-success">
    <div class="club-ticket-stack" aria-hidden="true"><span></span><span></span><span class="top">${icon("ticket")}</span></div>
    <span class="club-success-mark" aria-hidden="true"><svg viewBox="0 0 52 52"><circle cx="26" cy="26" r="24"/><path d="M15 27l7 7 15-16"/></svg></span>
    <h3>صدرت ${E(arCount(d.count, "voucher"))}</h3><p>تصل كل مسوّقة إشعاراً، وتظهر القسيمة في محفظتها حتى ${E(fullDate(d.expiresAt))}.</p>
    <ul class="club-issued">${d.issued.slice(0, 8).map((x) => `<li>${codeChip(x.code)}<small>${E(d.names[x.marketer_id] ?? "")}</small></li>`).join("")}${d.count > 8 ? `<li><small>و${E(arCount(d.count - 8, "voucher", { bare: true }))} أخرى</small></li>` : ""}</ul></div>
    <div class="club-drawer-foot"><button type="button" class="button secondary" data-club-act="issue-again">إصدار قسائم أخرى</button><button type="button" class="button primary" data-club-close>تم</button></div></div>`;
  if (d.step === "review") {
    const each = d.kind === "fixed" ? money(d.value) : `${N(d.value)}% من طلب قادم${d.cap ? `، حتى ${money(d.cap)}` : ""}`;
    return `<form class="club-drawer-form" data-club-form="issue-confirm">${drawerHead("راجعي قبل الإصدار", "لا يمكن التراجع عن الإصدار، لكن يمكن إلغاء كل قسيمة لاحقاً.", "VOUCHERS")}
      <div class="club-drawer-body"><div class="club-review"><div class="club-review-hero">${icon("ticket")}<div><strong>${E(arCount(d.total, "voucher"))}</strong><small>${E(each)}</small></div></div>
      <dl><div><dt>المستلمات</dt><dd>${d.mode === "team" ? `كل مسوّقات ${E(d.teamName)}` : `${E(d.recipients.slice(0, 4).map((id) => d.names[id]).filter(Boolean).join("، "))}${d.recipients.length > 4 ? ` و${E(N(d.recipients.length - 4))} أخريات` : ""}`}</dd></div>
      <div><dt>العنوان الظاهر للمسوّقة</dt><dd>${E(d.title || "قسيمة من NatureCare")}</dd></div><div><dt>الحد الأدنى للطلب</dt><dd>${d.minOrder ? E(money(d.minOrder)) : "دون حد"}</dd></div>
      <div><dt>تنتهي</dt><dd>${E(fullDate(d.expiresAt))}</dd></div><div><dt>السبب (يصل المسوّقة)</dt><dd>${E(d.reason)}</dd></div>
      ${d.kind === "fixed" ? `<div><dt>أقصى تكلفة</dt><dd>${E(money(d.value * d.total))}</dd></div>` : d.cap ? `<div><dt>أقصى تكلفة</dt><dd>${E(money(d.cap * d.total))}</dd></div>` : ""}</dl></div>
      <p class="club-form-error" data-form-error role="alert" hidden></p></div>
      ${drawerFoot(`إصدار ${arCount(d.total, "voucher", { kase: "gen" })}`, "رجوع للتعديل", "").replace('data-club-close>رجوع للتعديل', 'data-club-act="issue-back">رجوع للتعديل')}</form>`;
  }
  const mode = d.mode;
  const memberList = (d.results ?? []).map((m) => `<label class="club-pick"><input type="${mode === "one" ? "radio" : "checkbox"}" name="pick" value="${E(m.id)}" data-name="${E(m.name)}"${picked.has(m.id) ? " checked" : ""}><span class="grow"><strong>${E(m.name)}</strong><small>${E([m.team, m.phone].filter(Boolean).join(" · "))}</small></span><b>${E(N(m.available ?? 0))} <small>نقطة</small></b></label>`).join("");
  return `<form class="club-drawer-form" data-club-form="issue" novalidate>${drawerHead("إصدار قسيمة يدوية", "لمسوّقة واحدة، أو عدة مسوّقات، أو فريق كامل.", "VOUCHERS")}
    <div class="club-drawer-body"><p class="club-form-error" data-form-error role="alert" hidden></p>
    <fieldset class="club-fieldset"><legend>1. لمن؟</legend>
      <div class="club-segmented" role="radiogroup" aria-label="المستلمات">${[["one", "مسوّقة واحدة"], ["many", "عدة مسوّقات"], ["team", "فريق كامل"]].map(([v, t]) => `<label><input type="radio" name="mode" value="${v}"${mode === v ? " checked" : ""}><span>${t}</span></label>`).join("")}</div>
      ${mode === "team" ? `${select("team", "الفريق", [["", "اختاري الفريق"], ...teams], d.team, 'data-club-select="issue-team"')}<p class="club-hint" data-team-count>${d.teamState === "loading" ? "جارٍ عدّ مسوّقات الفريق…" : d.teamState === "error" ? "تعذّر جلب مسوّقات الفريق. أعيدي اختيار الفريق." : d.team ? `مسوّقات الفريق المفعّلات: ${N(d.teamCount)}` : ""}</p>`
        : `${search("issue", d.query, "اسم المسوّقة أو رقم هاتفها", "بحث عن مسوّقة")}<div class="club-picks" data-issue-results>${d.searchState === "loading" ? '<p class="club-hint">جارٍ البحث…</p>' : d.searchState === "error" ? `<p class="club-hint">تعذّر البحث. ${act("إعادة المحاولة", "issue-search", "", "text")}</p>` : memberList || `<p class="club-hint">${d.query ? "لا مسوّقات بهذا الاسم أو الرقم. جرّبي رقم الهاتف." : "ابدئي بكتابة الاسم أو الرقم."}</p>`}</div>
        ${picked.size ? `<p class="club-picked">${icon("check-circle")}<span>${mode === "one" ? "المختارة" : `المختارات (${N(picked.size)})`}: ${E([...picked.keys()].slice(0, 3).map((id) => d.names[id]).join("، "))}${picked.size > 3 ? "…" : ""}</span></p>` : ""}`}
    </fieldset>
    <fieldset class="club-fieldset"><legend>2. القيمة</legend>
      <div class="club-segmented" role="radiogroup" aria-label="نوع القسيمة">${[["fixed", "مبلغ ثابت"], ["percent", "نسبة من طلب"]].map(([v, t]) => `<label><input type="radio" name="kind" value="${v}"${d.kind === v ? " checked" : ""}><span>${t}</span></label>`).join("")}</div>
      <div class="form-grid">${field("value", d.kind === "percent" ? "النسبة %" : "المبلغ (ل.س)", d.value ?? "", `type="number" required min="1" ${d.kind === "percent" ? 'max="100"' : ""} inputmode="decimal"`)}
      ${d.kind === "percent" ? field("cap", "الحد الأعلى للخصم (ل.س)", d.cap ?? "", 'type="number" min="1" inputmode="decimal"', "اتركيه فارغاً دون حد.") + field("min_order", "الحد الأدنى للطلب (ل.س)", d.minOrder ?? "", 'type="number" min="0" inputmode="decimal"') : ""}</div>
    </fieldset>
    <fieldset class="club-fieldset"><legend>3. الصلاحية والسبب</legend><div class="form-grid">
      ${field("title", "العنوان الظاهر للمسوّقة", d.title ?? "", 'maxlength="120" placeholder="قسيمة من NatureCare"', "اختياري. مثال: شكراً لجهدك في رمضان")}
      ${field("expires_at", "تنتهي بتوقيت دمشق", d.expiresLocal, 'type="datetime-local" required')}
      ${area("reason", "سبب الإصدار (يصل المسوّقة)", d.reason ?? "", 'required minlength="3" maxlength="300"')}</div></fieldset></div>
    ${drawerFoot("مراجعة الإصدار")}</form>`;
}

// ---------- Members ----------
export function members(st, teams) {
  const v = st.membersView;
  const toolbar = `<div class="club-toolbar">${resultsHead("المسوّقات في NatureCare Plus", v.total)}
    <div class="club-toolbar-row">${search("members", v.query, "اسم المسوّقة أو رقم هاتفها", "بحث في المسوّقات")}
    ${select("team", "الفريق", [["", "كل الفرق"], ...teams], v.team, 'data-club-select="members-team"').replace('class="field"', 'class="field compact club-inline-field"')}</div></div>`;
  let results;
  if (v.state === "loading" && !v.rows.length) results = skeleton("members");
  else if (v.state === "error") results = errorState(v.error || "تعذّر تحميل المسوّقات.", "retry-members");
  else if (!v.rows.length) results = v.query || v.team ? emptyState("لا مسوّقات تطابق البحث", v.query ? `لا نتائج لـ«${v.query}». جرّبي رقم الهاتف أو جزءاً من الاسم.` : "لا مسوّقات في هذا الفريق بعد.", act("مسح البحث والتصفية", "clear-filters", "members", "secondary", "x"), "magnifying-glass")
    : emptyState("لا مسوّقات في NatureCare Plus بعد", "تنضم المسوّقة إلى NatureCare Plus تلقائياً حين تقبل المشرفة عضويتها.", "", "users-three");
  else results = `<div class="table-scroll club-table-wrap${v.state === "loading" ? " is-refreshing" : ""}"><table class="club-table" data-club-results="members"><thead><tr><th>المسوّقة</th><th>الفريق</th><th>النقاط المتاحة</th><th>المستوى</th><th>قسائم فعّالة</th><th>آخر نشاط</th><th><span class="sr-only">الإجراء</span></th></tr></thead><tbody>
    ${v.rows.map((m) => `<tr data-member-row="${E(m.id)}"><td data-label="المسوّقة"><b>${E(m.name)}</b>${m.status === "suspended" ? ` <span class="club-status gray"><i aria-hidden="true"></i>موقوفة</span>` : ""}<small dir="ltr">${E(m.phone ?? "")}</small></td><td data-label="الفريق">${E(m.team ?? "—")}</td><td data-label="النقاط المتاحة"><b class="club-num">${E(N(m.available ?? 0))}</b>${Number(m.debt) ? `<small class="club-debt">عجز ${E(N(m.debt))}</small>` : ""}</td><td data-label="المستوى">${tierName(m.tier) ? `<span class="club-tier">${E(tierName(m.tier))}</span>` : "—"}</td><td data-label="قسائم فعّالة">${E(N(m.active_vouchers ?? 0))}</td><td data-label="آخر نشاط">${E(m.last_activity ? ago(m.last_activity) : "—")}</td><td data-label="">${act("التفاصيل", "open-member", m.id, "secondary", "caret-left")}</td></tr>`).join("")}
    </tbody></table></div>${v.rows.length < v.total ? `<div class="club-more">${act(`عرض المزيد (${N(v.total - v.rows.length)})`, "more-members", "", "secondary", "caret-down")}</div>` : ""}`;
  return toolbar + results;
}
const HISTORY = {
  earned: ["leaf", "اكتساب"], campaign: ["chart-line-up", "حملة"], reversed: ["arrows-clockwise", "مرتجع"], expired: ["calendar-blank", "انتهاء صلاحية"],
  adjustment: ["note-pencil", "تعديل إداري"], redeemed: ["package", "استبدال"], released: ["arrows-clockwise", "إعادة نقاط طلب ملغى"],
  voucher_issued: ["ticket", "قسيمة صدرت"], voucher_used: ["check-circle", "قسيمة استُخدمت"], voucher_extended: ["calendar-blank", "قسيمة مُددت"],
  voucher_cancelled: ["x", "قسيمة أُلغيت"], voucher_expired: ["clock-counter-clockwise", "قسيمة انتهت"],
};
export function memberDrawer(st) {
  const d = st.member, m = d.row ?? {};
  const head = drawerHead(m.name ?? "المسوّقة", [m.team, m.phone].filter(Boolean).join(" · "), "MEMBER");
  if (d.state === "loading") return `<div class="club-drawer-form">${head}<div class="club-drawer-body">${skeleton("member")}</div></div>`;
  if (d.state === "error") return `<div class="club-drawer-form">${head}<div class="club-drawer-body">${errorState(d.error || "تعذّر تحميل سجل المسوّقة.", "retry-member")}</div></div>`;
  const s = d.summary ?? {};
  const next = s.next_tier && typeof s.next_tier === "object" ? s.next_tier : null, gap = Number(next?.gap ?? 0);
  const progress = next ? Math.max(0.03, Math.min(1, Number(s.level_points ?? 0) / Math.max(1, Number(next.threshold ?? 1)))) : 1;
  if (d.view === "adjust" || d.view === "confirm") return adjustForm(st, head);
  const groups = [];
  for (const h of d.history ?? []) {
    const key = valid(h.at) ? dayKey.format(new Date(h.at)) : "—";
    if (groups.at(-1)?.key !== key) groups.push({ key, label: valid(h.at) ? arDay.format(new Date(h.at)) : "دون تاريخ", rows: [] });
    groups.at(-1).rows.push(h);
  }
  return `<div class="club-drawer-form">${head}<div class="club-drawer-body">
    <section class="club-member-summary"><div class="club-member-balance"><small>النقاط المتاحة</small><strong data-member-available>${E(N(s.available ?? 0))}</strong>${tierName(s.tier) ? `<span class="club-tier">${E(tierName(s.tier))}</span>` : ""}</div>
      ${Number(s.debt) ? `<p class="club-note">${icon("warning-circle")}<span>عليها عجز ${E(N(s.debt))} نقطة يُسدَّد أولاً من نقاطها القادمة.</span></p>` : ""}
      ${next ? `<div class="club-tier-progress"><div class="club-bar" role="progressbar" aria-label="التقدم نحو ${E(next.title)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(progress * 100)}"><i style="--p:${progress}"></i></div><small>${E(N(s.level_points ?? 0))} نقطة مبيعات في آخر ${E(N(s.level_days ?? 30))} يوماً · يتبقى ${E(N(gap))} لمستوى «${E(next.title)}»</small></div>` : tierName(s.tier) ? '<small class="club-hint">في أعلى مستوى.</small>' : ""}
      <dl class="club-member-stats">${[["expected", "في الطريق"], ["reserved", "محجوزة"], ["redeemed", "مستبدلة"], ["expiring_30", "تنتهي خلال 30 يوماً"]].map(([k, t]) => `<div><dt>${t}</dt><dd>${E(N(s[k] ?? 0))}</dd></div>`).join("")}</dl>
      <div class="button-row">${act("تعديل النقاط", "adjust", "", "primary", "note-pencil")}${act("إصدار قسيمة لها", "issue-member", m.id, "secondary", "ticket")}</div></section>
    ${(d.vouchers ?? []).length ? `<section class="club-member-vouchers"><h3>قسائمها <span class="club-count">${E(N(d.vouchers.length))}</span></h3><ul class="club-rows">${d.vouchers.slice(0, 4).map((v) => `<li class="club-row"><div class="grow"><div class="club-row-status">${dot(VOUCHER_STATUS[v.status]?.[0] ?? v.status, VOUCHER_STATUS[v.status]?.[1] ?? "gray")}<small>${E(v.status === "active" ? `${until(v.expires_at)} · ${fullDate(v.expires_at)}` : fullDate(v.expires_at))}</small></div><h3><span class="club-code" dir="ltr">${E(v.code)}</span> · ${E(v.title || "قسيمة")}</h3><small class="club-meta">${E(voucherValue(v))}</small></div></li>`).join("")}</ul></section>` : ""}
    <section class="club-history"><h3>سجل النقاط</h3>${groups.length ? groups.map((g) => `<h4>${E(g.label)}</h4><ul>${g.rows.map((h) => {
      const [ic, kind] = HISTORY[h.kind] ?? ["star-four", h.kind ?? "حركة"], pts = Number(h.points ?? 0);
      return `<li><span class="club-history-icon" aria-hidden="true">${icon(ic)}</span><div class="grow"><strong>${E(h.title || kind)}</strong><small>${E([kind, h.reason, h.order_no ? `طلب #${h.order_no}` : ""].filter(Boolean).join(" · "))}</small></div><div class="club-history-figure">${h.points === null || h.points === undefined ? `<b class="club-history-money">${Number(h.amount) ? E(money(h.amount)) : ""}</b>` : `<b class="${pts > 0 ? "plus" : pts < 0 ? "minus" : ""}" dir="ltr">${pts > 0 ? "+" : pts < 0 ? "−" : ""}${E(N(Math.abs(pts)))}</b>`}<small>${E(valid(h.at) ? arTime.format(new Date(h.at)) : "")}</small></div></li>`;
    }).join("")}</ul>`).join("") : emptyState("لا حركات نقاط بعد", "تظهر هنا كل نقطة تُكتسب أو تُستبدل أو تنتهي، مع سببها.", "", "clock-counter-clockwise")}</section></div></div>`;
}
// The tier a level-points total reaches, from the programme tiers (thresholds ascending).
export function tierFor(tiersList, points) {
  const sorted = (tiersList ?? []).slice().sort((a, b) => Number(a.threshold) - Number(b.threshold));
  let found = sorted[0] ?? null;
  for (const t of sorted) if (Number(points) >= Number(t.threshold)) found = t;
  return found;
}
// Live result of an adjustment: balance after, and the tier before and after (manual points move the tier).
export function adjustPreview(st, signed) {
  const s = st.member?.summary ?? {}, now = Number(s.available ?? 0), level = Number(s.level_points ?? 0);
  const list = st.tiers?.length ? st.tiers : [s.tier, s.next_tier].filter((t) => t && typeof t === "object");
  const before = tierName(s.tier) || tierName(tierFor(list, level));
  const after = signed ? tierName(tierFor(list, Math.max(0, level + signed))) || before : before;
  return { now, after: now + signed, over: signed < 0 && -signed > now, before, tierAfter: after };
}
export function adjustPreviewLine(p) {
  return `الرصيد بعد التعديل: ${N(Math.max(0, p.after))} نقطة${p.before ? ` · المستوى: ${p.before}${p.tierAfter !== p.before ? ` ← ${p.tierAfter}` : ""}` : ""}`;
}
function adjustForm(st, head) {
  const d = st.member, a = d.adjust, m = d.row ?? {};
  if (d.view === "confirm") {
    const p = adjustPreview(st, a.points);
    return `<form class="club-drawer-form" data-club-form="adjust-confirm">${head}<div class="club-drawer-body"><div class="club-review ${a.points < 0 ? "is-minus" : "is-plus"}">
      <div class="club-review-hero">${icon(a.points < 0 ? "warning-circle" : "plus")}<div><strong>${a.points < 0 ? "خصم" : "إضافة"} ${E(arCount(Math.abs(a.points), "point", { kase: "gen" }))}</strong><small>${a.points < 0 ? "من" : "إلى"} رصيد ${E(m.name ?? "")}</small></div></div>
      <dl><div><dt>الرصيد الآن</dt><dd>${E(N(p.now))}</dd></div><div><dt>الرصيد بعد التعديل</dt><dd><b>${E(N(Math.max(0, p.after)))}</b></dd></div>
      ${p.before ? `<div><dt>المستوى</dt><dd>${p.tierAfter !== p.before ? `<span class="club-tier-change">${E(p.before)} ← <b>${E(p.tierAfter)}</b></span>` : `${E(p.before)} (دون تغيير)`}</dd></div>` : ""}
      <div><dt>السبب (يصلها مع الإشعار)</dt><dd>${E(a.reason)}</dd></div>${a.points > 0 ? `<div><dt>الصلاحية</dt><dd>${a.expiresAt ? E(fullDate(a.expiresAt)) : "صلاحية النقاط المعتادة"}</dd></div>` : ""}</dl></div>
      <p class="club-form-error" data-form-error role="alert" hidden></p></div>
      <div class="club-drawer-foot"><button type="button" class="button secondary" data-club-act="adjust-back">رجوع للتعديل</button><button type="submit" class="button ${a.points < 0 ? "danger" : "primary"}">${a.points < 0 ? "خصم" : "إضافة"} ${E(arCount(Math.abs(a.points), "point", { kase: "gen" }))}</button></div></form>`;
  }
  const amount = Math.trunc(Number(a.amount) || 0), signed = a.direction === "deduct" ? -amount : amount, p = adjustPreview(st, signed);
  return `<form class="club-drawer-form" data-club-form="adjust" novalidate>${head}<div class="club-drawer-body"><p class="club-form-error" data-form-error role="alert" hidden></p>
    <div class="club-segmented" role="radiogroup" aria-label="نوع التعديل">${[["add", "إضافة نقاط"], ["deduct", "خصم نقاط"]].map(([v, t]) => `<label><input type="radio" name="direction" value="${v}"${a.direction === v ? " checked" : ""}><span>${t}</span></label>`).join("")}</div>
    <div class="form-grid"><div class="club-points-field">${field("points", "عدد النقاط", a.amount ?? "", `type="number" required min="1" max="${a.direction === "deduct" ? Math.max(1, p.now) : 1000000}" inputmode="numeric"`)}
      <small class="club-field-error" id="club-adjust-over" data-adjust-over${p.over ? "" : " hidden"}>الرصيد المتاح ${E(N(p.now))} نقطة فقط</small>
      ${a.direction === "deduct" && p.now > 0 ? `<button type="button" class="club-chip" data-club-act="adjust-all">خصم الكل (${E(N(p.now))})</button>` : ""}</div>
    ${a.direction === "add" ? field("expires_at", "تنتهي بتوقيت دمشق (اختياري)", a.expiresLocal, 'type="datetime-local"', "فارغ: صلاحية النقاط المعتادة. بين يوم وخمس سنوات.") : ""}
    ${area("reason", "السبب (إلزامي)", a.reason ?? "", 'required minlength="3" maxlength="300"', "يصلها مع الإشعار. مثال: تعويض عن طلب تأخر تسليمه")}</div>
    <p class="club-adjust-preview" data-adjust-preview aria-live="polite">${E(adjustPreviewLine(p))}</p></div>
    <div class="club-drawer-foot"><button type="button" class="button secondary" data-club-act="adjust-cancel">رجوع</button><button type="submit" class="button primary" data-adjust-submit${p.over ? " disabled" : ""}>مراجعة التعديل</button></div></form>`;
}

// ---------- Setup sections ----------
export function tiers(st) {
  return `<section class="panel club-panel"><div class="club-panel-head"><div><h2>مستويات التقدير</h2><p>الاستبدال لا يخفض المستوى. المعيار صافي الاكتساب والمرتجعات ضمن الفترة، والمستوى لا يمنح صلاحية إدارية.</p></div></div>
    <form data-programme-form="level_settings" class="club-inline-form" data-unsaved>${field("level_days", "فترة احتساب الإنجاز بالأيام", st.settings?.level_days ?? 30, 'required type="number" min="7" max="366"')}<button type="submit" class="button secondary">حفظ فترة المستوى</button></form></section>
    ${st.tiers.length ? `<div class="club-tier-grid">${st.tiers.map((t, i) => `<form data-programme-form="tier" data-tier="${E(t.id)}" class="panel club-tier-card" data-unsaved style="--i:${i}"><div class="club-tier-step"><span>${E(N(i + 1))}</span><small>${i === 0 ? "مستوى البداية" : `من ${E(N(t.threshold))} نقطة`}</small></div>
      ${field("title", "اسم المستوى", t.title, "required")}${field("threshold", "صافي النقاط المطلوبة", t.threshold, `required type="number" min="0" ${t.id === 1 ? "readonly" : ""}`)}${area("benefits", "مزايا المستوى المعلنة", t.benefits, 'maxlength="600"')}
      <p class="club-form-error" data-form-error role="alert" hidden></p><button type="submit" class="button secondary">حفظ المستوى</button></form>`).join("")}</div>`
      : emptyState("لا مستويات معرّفة", "تُعرّف المستويات من الخادم عند تفعيل NatureCare Plus.", "", "stack")}`;
}
export function campaignState(c, now = Date.now()) {
  if (!c.active) return ["متوقفة", "gray"];
  if (valid(c.ends_at) && Date.parse(c.ends_at) <= now) return ["انتهت", "gray"];
  if (valid(c.starts_at) && Date.parse(c.starts_at) > now) return ["مجدولة", "palegold"];
  return ["جارية", "green"];
}
export function campaigns(st) {
  const head = `<div class="club-toolbar">${resultsHead("حملات نقاط المنتجات والمجموعات", st.campaigns.length, act("حملة جديدة", "new-campaign", "", "primary", "plus"))}<p class="club-hint">تُثبَّت النقاط الإضافية على بنود الطلب وقت إنشائه، ولا يتغير القديم بتعديل الحملة.</p></div>`;
  if (!st.campaigns.length) return head + emptyState("لا حملات نقاط", "أطلقي حملة تمنح نقاطاً إضافية لكل قطعة من منتج أو مجموعة خلال فترة محددة.", act("إطلاق أول حملة", "new-campaign", "", "primary", "plus"), "chart-line-up");
  return head + `<ul class="club-rows">${st.campaigns.map((c) => { const [t, tone] = campaignState(c); return `<li class="club-row${st.settled === c.id ? " is-settled" : ""}"><div class="grow"><div class="club-row-status">${dot(t, tone)}<small>${E(fullDate(c.starts_at))} – ${E(fullDate(c.ends_at))}</small></div><h3>${E(c.title)}</h3><small class="club-meta">+${E(arCount(c.extra_points, "point", { bare: true }))} لكل قطعة</small></div><div class="club-row-actions">${act("تعديل", "edit-campaign", c.id, "secondary", "pencil-simple")}</div></li>`; }).join("")}</ul>`;
}
export function campaignForm(c, products, collections, teams) {
  return `<form data-programme-form="campaign" class="club-drawer-form" novalidate>${drawerHead(c.title ? "تعديل الحملة" : "حملة جديدة", "نقاط إضافية لكل قطعة خلال الفترة.", "POINTS CAMPAIGN")}
    <div class="club-drawer-body"><div class="form-grid"><p class="wide club-form-error" data-form-error role="alert" hidden></p>
    ${field("title", "اسم الحملة", c.title ?? "", "required")}${field("extra_points", "نقاط إضافية لكل قطعة", c.extra_points ?? 1, 'required type="number" min="1" max="100000"')}
    ${select("product_id", "منتج محدد", products, c.product_id ?? "", 'aria-label="منتج محدد"')}${select("collection_id", "أو مجموعة محددة", collections, c.collection_id ?? "", 'aria-label="أو مجموعة محددة"')}
    ${select("team_id", "جمهور الحملة", teams, c.team_id ?? "", 'aria-label="جمهور الحملة"')}<span></span>
    ${timeField("starts_at", "البداية بتوقيت دمشق", c.starts_at, "required")}${timeField("ends_at", "النهاية بتوقيت دمشق", c.ends_at, "required")}
    ${check("active", "تفعيل الحملة", c.active)}</div></div>${drawerFoot("حفظ الحملة")}</form>`;
}
const WHEEL_CONDITIONS = { orders: "عدد الطلبات المسلّمة", product: "عدد قطع منتج محدد", sales: "قيمة المبيعات المؤكدة", goal: "إنجاز هدف" };
const WHEEL_STATES = { draft: ["مسودة", "gray"], active: ["مفعّلة", "green"], closed: ["مغلقة", "gray"] };
const WHEEL_PRIZES = { cash: "رصيد مالي", points: "نقاط", delivery_min: "توصيل مجاني بشرط قيمة المنتجات", gift_min: "منتج مجاني مع مشتريات", product_delivery: "منتج وتوصيل مجانيان دون مشتريات", invoice_percent: "خصم نسبة على فاتورة بحد أعلى", product_amount: "خصم مبلغ لمنتج بسعر أدنى", product_credit: "قسيمة قيمة لمنتج واحد من الرصيد" };
export const MAX_WHEEL_PRIZES = 12;
const wheelShare = new Intl.NumberFormat(LOCALE, { style: "percent", maximumFractionDigits: 2 });

const SEASONS = { classic: "NatureCare", ramadan: "رمضان", eid: "العيد", winter: "الشتاء" };
const MILESTONE = { grand: "الجائزة الكبرى", choice: "اختاري هديتكِ" };
const wheelColors = ["#1b856d", "#db8a6d", "#5673a6", "#9766a6", "#ad8332", "#5799a9", "#a94d6e", "#588951", "#69728b", "#aa683c", "#877ac9", "#d1ae5a"];
const cents = (v) => Math.max(0, Math.round(Number(v || 0) * 100));
const isGuaranteed = (draft) => draft.condition !== "goal" && Object.hasOwn(MILESTONE, draft.milestone);
export const byTurn = d => d.condition !== "goal" && d.milestone === "schedule";
const initialRates = ["0", "2.5", "25", "40"];
export function wheelRates(d) {
  if (!byTurn(d)) return [];
  return Array.from({length:Math.min(20, Math.max(0,Number(d.max_spins)||0))}, (_,i)=>{
    const value = role => i ? String(d.rates?.[i]?.[role] ?? initialRates[i] ?? "0") : "0";
    const grand=value("grand"), choice=value("choice");
    const valid = [grand,choice].every(x=>x!=="" && Number(x)>=0 && Number(x)<=100 && Number(Number(x).toFixed(2))===Number(x));
    const remaining = 10000 - cents(grand) - cents(choice);
    return { grand, choice, regular: valid && remaining>=0 ? remaining/100 : null };
  });
}
export function rateRows(d) {
  return wheelRates(d).map(({grand,choice,regular},i)=>{
    const input=(key,label,value)=>i ? `<input type="number" step="0.01" min="0" max="100" required dir="ltr" name="rate_${key}-${i}" value="${E(value)}" aria-label="${label} في الدورة ${i+1} (%)">` : '<bdi>0%</bdi>';
    return `<tr><th scope="row">${i+1}</th><td>${input("grand","الجائزة الكبرى",grand)}</td><td>${input("choice","اختاري هديتكِ",choice)}</td>
      <td><output dir="ltr" data-remainder="${i}">${regular===null?"—":regular+"%"}</output></td></tr>`;
  }).join("");
}
function rateTable(d) {
  return `<div class="wheel-rates"><p>الدورة الأولى عادية دائماً. عدّلي النسب المئوية من الدورة الثانية. إذا بلغ المجموع 100٪ تصبح إحدى الجائزتين مضمونة.</p>
    <table><thead><tr><th>الدورة</th><th>الكبرى ٪</th><th>اختاري هديتكِ ٪</th><th>العادية تلقائياً</th></tr></thead>
    <tbody data-rate-rows>${rateRows(d)}</tbody></table>
    <div role="status" data-rate-error></div>
    <p>يُحجز من كل فئة لها احتمال موجب عند كسب الدورة وفتح القرص، ويُحرّر غير الفائز عند السحب. عند وجود ضمان يُحجز المسار حتى آخر ضمان من أول استحقاق.</p>
    </div><div class="form-grid">${field("grand_qty","عدد الجوائز الكبرى",d.grand_qty,'type="number" min="0" max="1000000" step="1"')}
    ${field("choice_qty","عدد فرص اختيار الهدية",d.choice_qty,'type="number" min="0" max="1000000" step="1"', "كل فرصة تغطّي اختياراً واحداً من بديلين على الأقل.")}</div>`;
}

const isSpecial = (draft, prize) => isGuaranteed(draft) && prize.role === "special";
const hasCostField = (kind) => ["points", "product_delivery", "gift_min", "delivery_min"].includes(kind);

// The choice pool grants ONE item. Cash and full exposure can have different maxima.
// All totals are in minor units until serialisation. Reject totals beyond safe integer precision.
export function wheelFunding(draft) {
  const guaranteed = isGuaranteed(draft);
  let grand = 0, grandCash = 0, regular = 0, regularCash = 0, special = 0, specialCash = 0, stock = 0, options = 0;
  const items = draft.prizes.map((p) => {
    const role = byTurn(draft) && Object.hasOwn(MILESTONE,p.role) ? p.role : isSpecial(draft, p) ? draft.milestone : "regular";
    const quantity = Number((role === "regular" ? p.quantity : byTurn(draft) ? draft[role+"_qty"] : draft.guarantee_quantity) || 0);
    const cash = p.kind === "cash" ? cents(p.value) : 0;
    const profit = p.kind === "product_delivery" && p.wheel_stock === "yes" ? cents(p.sale_profit) * Number(p.units || 1) : 0;
    const cost = hasCostField(p.kind) ? Math.max(cents(p.unit_cost), profit)
      : p.kind === "invoice_percent" ? Math.round(cents(p.max_invoice) * cents(p.value) / 10000) : cents(p.value);
    if (role === "regular") {
      regular += cost * quantity;
      regularCash += cash * quantity;
      stock += quantity;
    } else if (role === "grand" && byTurn(draft)) {
      grand += cost * quantity;
      grandCash += cash * quantity;
    } else {
      special = Math.max(special, cost * quantity);
      specialCash = Math.max(specialCash, cash * quantity);
      options++;
    }
    return { role, quantity, unit_cost: cost / 100 };
  });
  special += grand; specialCash += grandCash;
  const total = regular + special + cents(draft.overhead);
  return { items, total, cash: regularCash + specialCash, stock, options, regular, special, guaranteed };
}

function wheelMilestoneText(b) {
  if (!b.guarantee_at) return "";
  return `الضمان في الدورة ${N(b.guarantee_at)}` + (b.early_percent ? ` · فرصة مبكرة ${N(b.early_percent)}% من الدورة ${N(b.early_from)} عند توفر فائض` : "");
}

function wheelReport(c, ended) {
  const b = c.bloom;
  if (!b) return "";
  const special = c.prizes?.find((p) => MILESTONE[p.role]);
  const total = c.budget_total ?? b.budget, spent = Number(c.spent_total ?? 0);
  const untilDraw = c.expires_at ?? new Date(Date.parse(c.ends_at) + Number(b.grace_days) * DAY).toISOString();
  const metrics = [["التدويرات المنفّذة", N(c.draws_count ?? 0)], [ended ? "دورات انتهت دون سحب" : "الدورات المحجوزة", N(c.reserved_spins ?? 0)],
    ["بانتظار اختيار الهدية", N(c.pending_count ?? 0)], ["التمويل النقدي", money(c.cash_budget)],
    ["ميزانية الحملة", money(b.budget)], ["تكلفة التغطية", money(total)], ["التكلفة المسجّلة", money(spent)], ["المتبقي من الميزانية", money(Number(b.budget) - spent)]];
  return `<div class="wheel-report">
    <div class="wheel-caption">${icon("gift")} <b>${E(SEASONS[b.season])}</b><span>دورة لكل إنجاز حتى ${E(N(b.max_spins))} · التدوير حتى ${E(fullDate(untilDraw))}</span></div>
    ${b.turn_odds ? `<details class="wheel-rates"><summary>نسب الفوز لكل دورة</summary>
      <table><thead><tr><th>الدورة</th><th>الكبرى</th><th>الاختيار</th><th>العادية</th></tr></thead>
      <tbody>${b.turn_odds.map(({grand,choice},i)=>`<tr><th>${i+1}</th><td>${E(N(grand))}%</td><td>${E(N(choice))}%</td><td>${E(N((10000-cents(grand)-cents(choice))/100))}%</td></tr>`).join("")}</tbody></table>
      ${!ended?`<p>المحجوز من المخزون · عادية ${N(c.regular_held)} · كبرى ${N(c.special_held)} · اختيار ${N(c.choice_held)}</p>`:""}</details>` : special ? `<p><strong>${E(MILESTONE[special.role])}</strong> · ${E(wheelMilestoneText(b))} · عدد الجوائز الخاصة المتبقية ${E(N(special.remaining))}</p>` : ""}
    ${!b.turn_odds && !ended && (c.special_held || c.regular_held) ? `<p>من المخزون المتبقي محجوز للمؤهلات · جوائز عادية ${E(N(c.regular_held))} · ضمانات ${E(N(c.special_held))}</p>` : ""}
    <dl>${metrics.map(([name, value]) => `<div><dt>${E(name)}</dt><dd>${E(value)}</dd></div>`).join("")}</dl>
  </div>`;
}

function wheelPrizeDetails(p, remaining) {
  const suffix = p.kind === "points" ? "نقطة" : p.kind === "invoice_percent" ? "%" : "ل.س";
  const description = WHEEL_PRIZES[p.kind] ?? "جائزة";
  const withValue = ["cash", "points", "invoice_percent", "product_amount", "product_credit"].includes(p.kind);
  const parts = [p.label, withValue ? `${description} ${N(p.value)} ${suffix}` : description];
  if (p.unit_cost) parts.push(`تكلفة الواحدة ${money(p.unit_cost)}`);
  if (p.terms?.wheel_stock) parts.push(`مخزون القرص بربح إضافي ${money(p.terms.sale_profit)} للقطعة`);
  parts.push(`${N(p.remaining)} من ${N(p.quantity)} متبقية`);
  if (MILESTONE[p.role]) parts.push(MILESTONE[p.role]);
  else if (remaining > 0) parts.push(`${wheelShare.format(Number(p.remaining) / remaining)} من المخزون العادي المتبقي`);
  return `<li><small class="club-meta">${E(parts.join(" · "))}</small></li>`;
}

function wheelRing(slices) {
  let start = 0;
  return `<span class="wheel-ring" aria-hidden="true">
    <svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="48" fill="none" stroke="currentColor" stroke-width="2"/>
    ${slices.map(({share, color}) => {
      const offset = -start;
      start += share * 100;
      return `<circle cx="50" cy="50" r="32" pathLength="100" fill="none" transform="rotate(-90 50 50)" stroke="${color}" stroke-width="26" stroke-dasharray="${share * 100} 100" stroke-dashoffset="${offset}"/>`;
    }).join("")}
    <circle cx="50" cy="50" r="19" fill="#fffbef" stroke="currentColor"/></svg>
    <img alt="" src="/console-assets/ads-flower.svg"></span>`;
}

export function wheelPreview(draft) {
  const f = wheelFunding(draft), stop = Number(draft.guarantee_at);
  const early = Number(draft.guarantee_quantity) > 1 && stop > Number(draft.early_from) && f.guaranteed && Number(draft.early_percent) > 0;
  const capacity = stop >= 2 ? Math.min(Number(draft.guarantee_quantity), Math.floor(f.stock / (stop - 1))) : 0;
  const phase = f.guaranteed && (draft.preview === "guarantee" || draft.preview === "early" && early) ? draft.preview : "normal";
  const rows=wheelRates(draft);
  const position=rows[Number(draft.preview)-1] ? Number(draft.preview) : 1;
  const row=rows[position-1];
  const chance = row ? (100-(row.regular??100))/100 : phase === "guarantee" ? 1 : phase === "early" ? Math.min(25, Math.max(0, Number(draft.early_percent))) / 100 : 0;
  const slices = f.items.flatMap((item, i) => item.role !== "regular" || item.quantity <= 0 || !f.stock || chance === 1 ? [] : [{
    label: draft.prizes[i].label.trim() || WHEEL_PRIZES[draft.prizes[i].kind], share: item.quantity / f.stock * (1 - chance), color: wheelColors[i],
  }]);
  if (row && row.regular!==null) {
    // The full category share is visible even before the prize editor has been filled.
    if (!f.stock && row.regular>0) slices.push({label:"جوائز عادية",share:row.regular/100,color:wheelColors[0]});
    if (+row.grand) slices.push({label:MILESTONE.grand,share:+row.grand/100,color:"#d29628"});
    if (+row.choice) slices.push({label:MILESTONE.choice,share:+row.choice/100,color:"#8755bc"});
  } else if(row) slices.length=0;
  else if (chance) slices.push({ label: MILESTONE[draft.milestone], share: chance, color: "#f5c354" });
  const phases = [["normal", "الأولى"], ...(early ? [["early", "المبكرة"]] : []), ["guarantee", "الضمان"]];
  const amount = (n) => Number.isSafeInteger(n) ? money(n / 100) : "راجعي الأرقام";
  const cap = draft.budget === "" ? f.total : cents(draft.budget);
  const at = stop * Number(draft.threshold);
  const units = { product: "قطعة", orders: "طلب", sales: "ل.س" };
  return `<div class="wheel-proof" data-season="${E(draft.season)}">
    <div class="wheel-intro">
      ${wheelRing(slices)}
      <div><span>${E(SEASONS[draft.season])} · معاينة الاحتمالات</span>
      <h3>${E(draft.title.trim() || "قرص الجوائز")}</h3>
      <p>${row ? "الدورة "+position+" من "+rows.length+(row.regular===0?" · جائزة خاصة مضمونة":"") : f.guaranteed ? E(MILESTONE[draft.milestone]) + " في الدورة " + E(N(stop)) + (at ? ` · عند بلوغ ${E(N(at))} ${E(units[draft.condition])}` : "") : "دورة عند كل إنجاز حتى السقف"}</p></div>
    </div>
    ${row ? `<div class="wheel-phases wheel-turn-tabs" role="group" aria-label="معاينة الدورات">${rows.map((_,i)=>act(String(i+1),"wheel-preview",String(i+1),"text","",`aria-label="معاينة الدورة ${i+1}" aria-pressed="${position===i+1}"`)).join("")}</div>` : f.guaranteed ? `<div class="wheel-phases" role="group" aria-label="معاينة دورة">${phases.map(([key, title]) => act(title, "wheel-preview", key, "text", "", `aria-pressed="${key === phase}"`)).join("")}</div>` : ""}
    <ul class="wheel-legend">${slices.map(({label, share, color}) => `<li><svg width="12" height="12" aria-hidden="true"><circle cx="6" cy="6" r="6" fill="${color}"/></svg><span>${E(label)}</span><b>${share && share < 0.00005 ? "أقل من 0.01%" : E(wheelShare.format(share))}</b></li>`).join("")}</ul>
    <p class="club-hint">${row ? (row.regular===null?"صححي نسب الدورة":"تتوزع الحصة العادية حسب الكميات المتبقية.") : phase === "guarantee" ? "المرحلة المضمونة تمنح جائزة خاصة واحدة." : phase === "early" ? "مثال بوجود فائض من الجوائز الخاصة، وإلا تُوزّع الفرص على العادية." : "بحسب الكميات عند بدء الحملة. تتغير الحصص بعد كل سحب."}</p>
    <div class="wheel-funding">
      <h3>تكلفة التغطية الكاملة</h3><output data-wheel-total>${E(amount(f.total))}</output>
      <dl>${[["جوائز عادية", f.regular], ...(row || f.guaranteed ? [["جوائز خاصة", f.special]] : []), ["تشغيل", cents(draft.overhead)], ["النقد ضمن الإجمالي", f.cash]].map(([key, value]) => `<div><dt>${key}</dt><dd>${E(amount(value))}</dd></div>`).join("")}</dl>
      ${f.guaranteed ? `<p>سعة الضمان الأولية حتى ${E(arCount(capacity, "marketer", { bare: true }))}. ${draft.milestone === "choice" ? "نموّل أغلى خيار لكل فائزة." : ""} قد يقلّ العدد مع الفوز المبكر أو السحبات بعد الضمان.</p>` : ""}
      ${row ? `<p>لتغطية مسار كامل · عادية ${rows.filter(r=>r.regular>0).length} · كبرى ${rows.filter(r=>+r.grand>0).length} · اختيار ${rows.filter(r=>+r.choice>0).length}</p>`:""}
      ${cap < f.total ? `<p class="wheel-short">ينقص السقف ${E(amount(f.total - cap))}</p>` : ""}
    </div>
  </div>`;
}

export const WHEEL_RULE = "يبدأ احتساب الطلبات من موعد بدء الحملة أو لحظة تفعيلها، أيّهما أحدث. يُحتسب فقط ما أُنشئ من تلك اللحظة وسُلّم خلال الحملة وسُوّي تحصيله.";
const wheelCutoff = date => date ? `<span class="wheel-cutoff">${icon("calendar-blank")} بداية احتساب الطلبات بتوقيت دمشق · ${E(fullDate(date))}</span>` : "";
const wheelWinner = row => `<bdi>${E(row.name || "الخصوصية مفعّلة")}</bdi>`;
const wheelMedal = rank => `<span class="wheel-medal"><span class="sr-only">المركز </span>${E(N(rank))}</span>`;
const wheelPlace = rank => [1, 2, 3].includes(rank) ? rank : 0;

function wheelPodium(leaders) {
  return `<ol class="wheel-podium" aria-label="متصدّرات الحملة">${leaders.map(row => `<li data-place="${wheelPlace(row.rank)}">
    <div class="wheel-rosette">${row.rank === 1 ? '<svg aria-hidden="true" viewBox="0 0 48 28"><path fill="currentColor" d="M7 22 3 6l12 7L24 1l9 12 12-7-4 16zM8 24h32v3H8z"/></svg>' : ""}
    ${wheelMedal(row.rank)}</div><strong>${wheelWinner(row)}</strong><span><bdi>${E(N(row.grade))}</bdi> درجة</span>
    </li>`).join("")}</ol>`;
}

function wheelWinnerRow(row) {
  const awards = row.paid > 0 && Array.isArray(row.awards) ? row.awards.filter(a => a.count > 0) : [];
  return `<li data-place="${wheelPlace(row.rank)}">${wheelMedal(row.rank)}<strong>${wheelWinner(row)}</strong>
    <dl>${[["الفرص", row.opportunities], ["التدويرات", row.spins], ["الجوائز المصروفة", row.paid], ["الدرجة", row.grade]].map(([label, n]) =>
      `<div><dt>${label}</dt><dd>${E(N(n))}</dd></div>`).join("")}</dl>
    ${awards.length ? `<div class="wheel-payouts">${awards.map(a =>
      `<span>${icon("gift")}<bdi>${E(a.label)}</bdi><bdi dir="ltr">× ${E(N(a.count))}</bdi></span>`).join("")}</div>` : ""}</li>`;
}

export function wheelLeaderboard({ campaign, page, pending, failed }) {
  const failure = "تعذّر تحميل سجل الفائزات.";
  const body = !page ? failed != null ? errorState(failure, "retry-wheel-board")
    : '<p class="club-quiet" role="status">جارٍ تحميل سجل الفائزات…</p>'
    : !page.total ? emptyState("لا فائزات بعد", "تظهر المشاركة في السجل بعد أول تدويرة لها في الحملة.", "", "gift")
    : `${wheelPodium(page.podium)}
      <div class="wheel-ranking-note"><strong>كل فرصة مكتسبة تمنح 100 درجة</strong>
      <p>يبدأ الظهور بعد أول تدويرة. الترتيب حسب الفرص المكتسبة فقط، وتتشارك المتعادلات المركز نفسه. نعرض الجوائز المصروفة فعلياً فقط.</p></div>
      <ol class="wheel-winners paged${pending != null ? " is-loading" : ""}" aria-busy="${pending != null}" aria-label="ترتيب الفائزات">${page.rows.map(wheelWinnerRow).join("")}</ol>`;
  return `<div class="club-drawer-form wheel-ranking">${drawerHead("سجل الفائزات", campaign.title, "NATURECARE PLUS")}
    <div class="club-drawer-body">${body}<div class="wheel-rule">${wheelCutoff(page?.eligible_from || campaign.eligible_from)}${E(WHEEL_RULE)}</div></div>
    ${page?.total ? pager({ total: page.total, offset: page.offset, size: page.limit, action: "wheel-board-page", compact: true, label: "صفحات سجل الفائزات",
      noun: "مشاركة", pending: pending == null ? null : pageOf(pending, page.limit), error: failed == null ? "" : "أعيدي المحاولة.", failed: failed == null ? null : pageOf(failed, page.limit) }) : ""}
    </div>`;
}

export function rewardWheels({ status, error, rows }, { editable, products, goals, now = Date.now() }) {
  if (status === "error") return errorState(error, "reload-reward-wheels");
  if (status !== "ready") return `<p class="club-quiet" role="status">جارٍ تحميل حملات الجوائز…</p>`;
  const head = `<div class="club-toolbar">${resultsHead("حملات قرص الجوائز", rows.length, editable ? act("حملة جديدة", "new-reward-wheel", "", "primary", "plus") : "")}<p class="club-hint">تشارك المسوّقة والمشرفة بمبيعات كلّ منهما الشخصية. لكل حملة شرط واحد. تتغير احتمالات الجوائز حسب مرحلة المشاركة والمخزون المتبقي.</p><p class="wheel-rule">${E(WHEEL_RULE)}</p></div>`;
  if (!rows.length) return head + emptyState("لا حملات جوائز", "تظهر الحملات هنا بعد حفظها في الخادم.", "", "gift");
  const displayName = (list, id) => list.find(([key]) => key === id)?.[1];
  return head + `<ul class="club-rows">${rows.map((c) => {
    const active = c.state === "active", expired = Date.parse(c.ends_at) <= now;
    const grace = active && expired && c.bloom && Date.parse(c.ends_at) + Number(c.bloom.grace_days) * DAY > now;
    const [label, tone] = grace ? ["مهلة التدوير", "palegold"] : active && expired ? ["انتهت", "gray"] : active && Date.parse(c.starts_at) > now ? ["مجدولة", "palegold"] : WHEEL_STATES[c.state] ?? ["غير معروفة", "gray"];
    const prizes = Array.isArray(c.prizes) ? c.prizes : [];
    const remaining = prizes.filter(p => !MILESTONE[p.role]).reduce((total, p) => total + (Number(p.remaining) || 0), 0);
    const subject = c.condition === "product" ? displayName(products, c.product_id) : c.condition === "goal" ? displayName(goals, c.goal_id) : null;
    const target = c.condition === "goal" ? "" : ` · ${N(c.threshold)}${c.condition === "sales" ? " ل.س" : ""}`;
    const ended = c.state === "closed" || (expired && !grace);
    const protectedSpins = c.bloom && (c.reserved_spins > 0 || c.special_held > 0 || c.choice_held > 0) && !ended;
    const ranking = active || c.state === "closed" ? act("سجل الفائزات", "wheel-ranking", c.id, "secondary", "chart-line-up") : "";
    const action = !editable ? "" : c.state === "draft" && !expired ? act("تفعيل الحملة", "activate-reward-wheel", c.id, "primary")
      : active && protectedSpins ? '<small class="club-hint">لا يمكن الإغلاق بوجود دورات أو ضمانات محفوظة.</small>' : active ? act("إغلاق الحملة", "close-reward-wheel", c.id) : "";
    return `<li class="club-row"><div class="grow"><div class="club-row-status">${dot(label, tone)}<small>${E(fullDate(c.starts_at))} – ${E(fullDate(c.ends_at))}</small></div><h3>${E(c.title)}</h3><p class="club-meta">${E((WHEEL_CONDITIONS[c.condition] ?? "شرط الحملة") + target + (subject ? ` · ${subject}` : ""))}</p>${wheelCutoff(c.eligible_from)}${c.bloom ? wheelReport(c, ended) : `<p class="club-meta">${E(N(c.spins_per_member))} دورة لكل مسوّقة مؤهلة · ${E(N(remaining))} جائزة متبقية${active && c.reserved_spins > 0 ? ` · ${E(N(c.reserved_spins))} دورة محجوزة` : ""}${Number(c.cash_budget) > 0 ? ` · سقف الجوائز المالية ${E(N(c.cash_budget))} ل.س` : ""}</p>`}
    ${prizes.length ? `<ul>${prizes.map((p) => wheelPrizeDetails(p, remaining)).join("")}</ul>` : ""}</div>${ranking || action ? `<div class="club-row-actions wheel-actions">${ranking}${action}</div>` : ""}</li>`;
  }).join("")}</ul>`;
}

export function rewardWheelForm(draft, products, goals, provinces = []) {
  const titles = { orders: "عدد الطلبات المطلوبة", product: "عدد القطع المطلوبة", sales: "قيمة المبيعات المطلوبة (ل.س)" };
  const step = draft.condition === "sales" ? "0.01" : "1";
  const conditionField = draft.condition === "goal" ? "" : field("threshold", titles[draft.condition], draft.threshold, `required type="number" min="${step}" max="1000000000" step="${step}"`);
  const targetField = draft.condition === "product" ? select("product_id", "المنتج المطلوب", [["", "اختاري منتجاً"], ...products], draft.product_id, "required")
    : draft.condition === "goal" ? select("goal_id", "الهدف المطلوب", [["", "اختاري هدفاً"], ...goals], draft.goal_id, "required") : "";
  const prizeRows = draft.prizes.map((p, index) => {
    const suffix = `-${index}`, cash = p.kind === "cash", points = p.kind === "points", voucher = !cash && !points;
    const product = ["gift_min", "product_delivery"].includes(p.kind), coverage = ["delivery_min", "product_delivery"].includes(p.kind);
    const bound = { delivery_min: ["min_products", "الحد الأدنى للمنتجات المدفوعة (ل.س)"], gift_min: ["min_products", "الحد الأدنى للمنتجات الأخرى (ل.س)"], invoice_percent: ["max_invoice", "الحد الأعلى لفاتورة المنتجات (ل.س)"], product_amount: ["min_unit", "الحد الأدنى لسعر المنتج الواحد (ل.س)"] }[p.kind];
    const value = cash || points || ["invoice_percent", "product_amount", "product_credit"].includes(p.kind);
    const valueLabel = cash ? "قيمة الجائزة (ل.س)" : points ? "عدد النقاط للجائزة" : p.kind === "invoice_percent" ? "نسبة الخصم (%)" : "قيمة القسيمة (ل.س)";
    return `<fieldset class="club-fieldset wheel-prize"><legend>الجائزة ${E(N(index + 1))}</legend><div class="form-grid">
      ${select(`prize_kind${suffix}`, "نوع الجائزة", Object.entries(WHEEL_PRIZES), p.kind, "required")}
      ${field(`prize_label${suffix}`, "الاسم الظاهر", p.label, 'required maxlength="90"')}
      ${value ? field(`prize_value${suffix}`, valueLabel, p.value, `required type="number" min="${points ? "1" : "0.01"}" max="${points ? "1000000" : p.kind === "invoice_percent" ? "100" : "9999999999.99"}" step="${points ? "1" : "0.01"}"`) : ""}
      ${byTurn(draft) ? select(`prize_role${suffix}`, "مكان الجائزة", [["regular","القرص العادي"],["grand","الجائزة الكبرى"],["choice","أحد خيارات الهدية"]],p.role) : isGuaranteed(draft) ? select(`prize_role${suffix}`, "مكان الجائزة", [["regular", "القرص العادي"], ["special", draft.milestone === "grand" ? "الجائزة الكبرى" : "أحد خيارات الهدية"]], p.role) : ""}
      ${byTurn(draft) && Object.hasOwn(MILESTONE,p.role) ? `<p class="wheel-special">${E(MILESTONE[p.role])} · الكمية من جدول الدورات</p>` : isSpecial(draft, p) ? `<p class="wheel-special">${icon("gift")} ${E(MILESTONE[draft.milestone])} · الكمية من إعدادات الضمان</p>` : field(`prize_quantity${suffix}`, "الكمية المخصصة", p.quantity, 'required type="number" min="1" max="1000000" step="1"')}
      ${hasCostField(p.kind) ? field(`prize_unit_cost${suffix}`, "تكلفة الجائزة الواحدة (ل.س)", p.unit_cost, 'required type="number" min="0.01" max="9999999999999.99" step="0.01"', ({
        product_delivery: "تكلفة كل القطع مع التوصيل. إذا كان ربح البيع الإضافي أكبر نرصد قيمته.",
        gift_min: "تكلفة جميع القطع المجانية في جائزة واحدة.",
        delivery_min: "أعلى تكلفة توصيل بين المحافظات المشمولة.",
        points: "كلفة استبدال كامل حزمة النقاط.",
      })[p.kind]) : ""}
      ${p.kind === "product_delivery" ? select(`prize_wheel_stock${suffix}`, "طريقة الاستفادة", [["no", "استلام مجاني فقط"], ["yes", "مخزون القرص · استلام أو بيع أو هدية"]], p.wheel_stock ?? "no")
        + (p.wheel_stock === "yes" ? field(`prize_sale_profit${suffix}`, "ربح البيع الإضافي للقطعة (ل.س)", p.sale_profit, 'required type="number" min="0.01" step="0.01" max="9999999999.99"', "يستحق عند التسليم ولا يتجاوز السعر الإداري.") : "") : ""}
      ${points ? field(`prize_days${suffix}`, "صلاحية النقاط بالأيام", p.points_days, 'required type="number" min="1" max="1825" step="1"') : ""}
      ${voucher ? field(`prize_valid_days${suffix}`, "صلاحية القسيمة من الفوز (بالأيام)", p.valid_days ?? "30", 'required type="number" min="1" max="365" step="1"') : ""}
      ${voucher && p.kind !== "product_delivery" && p.kind !== "product_credit" ? select(`prize_channel${suffix}`, "قناة الاستخدام", [["", "اختاري القناة"], ["customer", "طلب زبون"], ["personal", "طلب من الرصيد"], ["both", "الاثنان · استخدام واحد"]], p.channel ?? "", "required") : ""}
      ${bound ? field(`prize_${bound[0]}${suffix}`, bound[1], p[bound[0]] ?? "", 'required type="number" min="0.01" max="9999999999.99" step="0.01"', "بالسعر الإداري، دون الربح والتوصيل والهدية. حد الفاتورة للنسبة ليس سقف الخصم.") : ""}
      ${product ? select(`prize_product_id${suffix}`, "منتج الجائزة", [["", "اختاري المنتج"], ...products], p.product_id ?? "", "required") + field(`prize_units${suffix}`, "القطع في الجائزة الواحدة", p.units ?? "1", 'required type="number" min="1" max="100" step="1"') : ""}
      ${coverage ? `<fieldset class="club-fieldset wide wheel-areas"><legend>محافظات تغطية التوصيل المجاني</legend>${provinces.length ? provinces.map(([id, name]) => `<label class="club-check"><input type="checkbox" name="prize_provinces${suffix}" value="${E(id)}" ${(p.provinces ?? []).includes(id) ? "checked" : ""}> ${E(name)}</label>`).join("") : '<p role="status">أضيفي محافظة ومناطق توصيل بكابتن فعال أولاً.</p>'}</fieldset>` : ""}
      ${p.kind === "product_credit" ? select(`prize_scope${suffix}`, "نطاق المنتجات", [["", "كل المنتجات"], ...products], p.scope ?? "") : ""}
      </div>${voucher ? `<p class="club-hint">${p.kind === "product_delivery" ? p.wheel_stock === "yes" ? "حق واحد صالح حتى نهاية المهلة. إما استلام مجاني أو إضافة هدية لطلب أو بيع بربح إضافي، ولا يجتمع مع عروض المنتجات." : "المنتج وتوصيله على الشركة، دون مشتريات أو تحصيل. طلب الاستلام يحجز المخزون ويسند للكابتن." : p.kind === "product_credit" ? "شراء من الرصيد حصراً، لوحدة واحدة. يغطي سعر القطعة حتى قيمة القسيمة؛ يُخصم الفرق من الرصيد ويسقط المتبقي دون صرف نقدي." : "قسيمة واحدة لكل طلب، لا يمكن استخدامها في طلب يحتوي على عروض منتجات. تحفظ أرباح البيع وأجرة الكابتن. تعود بعد الإلغاء قبل التسليم إن بقيت صالحة؛ المرتجع بصافي المدفوع دون إعادة القسيمة."}</p>` : ""}${draft.prizes.length > 1 ? act("حذف الجائزة", "remove-reward-wheel-prize", String(index), "text") : ""}</fieldset>`;
  }).join("");
  const funded = draft.prizes.some((p) => p.kind === "cash");
  const guaranteed = isGuaranteed(draft), goal = draft.condition === "goal";
  const specialLabel = MILESTONE[draft.milestone];
  return `<form data-programme-form="reward-wheel" class="club-drawer-form wheel-editor" novalidate>${drawerHead("حملة قرص جديدة", "راجعي المراحل والتكلفة قبل حفظ المسودة. لا يبدأ التدوير إلا بعد التفعيل.", "NATURECARE PLUS")}
    <div class="club-drawer-body wheel-body"><div class="wheel-inputs">
    <p class="club-form-error" data-form-error role="alert" hidden></p>
    <fieldset class="club-fieldset"><legend>1 · هوية الحملة</legend><div class="form-grid">
    ${field("title", "اسم الحملة", draft.title, 'required maxlength="120"')}
    ${select("season", "مظهر القرص", Object.entries(SEASONS), draft.season, "required")}
    ${field("starts_at", "البداية بتوقيت دمشق", draft.starts_at, 'required type="datetime-local"')}
    ${field("ends_at", "النهاية بتوقيت دمشق", draft.ends_at, 'required type="datetime-local"')}
    </div><p class="wheel-rule">${E(WHEEL_RULE)}</p></fieldset>
    <fieldset class="club-fieldset"><legend>2 · كسب الدورات</legend><div class="form-grid">
    ${select("condition", "شرط كسب الدورة", Object.entries(WHEEL_CONDITIONS), draft.condition, "required")}${conditionField}${targetField}
    ${goal ? "" : field("max_spins", "أقصى عدد دورات لكل مشاركة", draft.max_spins, 'required type="number" min="1" max="20" step="1"')}
    ${field("grace_days", "مهلة التدوير بعد انتهاء الحملة بالأيام", draft.grace_days, 'required type="number" min="1" max="30" step="1"')}
    </div><p class="club-hint">${goal ? "تحقيق الهدف يمنح دورة واحدة فقط." : "تُضاف دورة في كل مرة يكتمل فيها الشرط حتى السقف."} الأولوية لفتح القرص بعد التأهل، ضمن الكمية المتاحة.</p></fieldset>
    ${goal ? "" : `<fieldset class="club-fieldset wheel-guarantee"><legend>3 · احتمالات الفوز والضمان</legend><div class="form-grid">
      ${select("milestone", "نوع الضمان", [["", "دون ضمان"], ["schedule","تخصيص النسب لكل دورة"], ...Object.entries(MILESTONE)], draft.milestone)}
      ${guaranteed ? field("guarantee_at", "رقم الدورة المضمونة", draft.guarantee_at, 'required type="number" min="2" max="20" step="1"')
        + field("guarantee_quantity", "عدد الجوائز الخاصة", draft.guarantee_quantity, 'required type="number" min="1" max="1000000" step="1"', "يشمل الفوز المبكر والمضمون.")
        + field("early_from", "أول دورة للفرصة المبكرة", draft.early_from, 'required type="number" min="2" max="20" step="1"', "تستمر حتى ما قبل الضمان عند توفر فائض.")
        + field("early_percent", "فرصة الفوز المبكر (%)", draft.early_percent, 'required type="number" min="0" max="25" step="1"', "ضعي 0 لإيقافها. الفوز المبكر لا يلغي الضمان.") : ""}
      </div>${byTurn(draft)?rateTable(draft):""}${guaranteed ? `<p class="club-hint">${draft.milestone === "choice" ? "عيّني خيارين أو أكثر أدناه. تختار الفائزة واحداً فقط من المجموعة." : "عيّني جائزة واحدة كبرى أدناه."} يُحجز الضمان عند أول استحقاق. بعده تعود الدورات العادية.</p>` : ""}</fieldset>`}
    <section class="wheel-items"><h3>${goal ? "3" : "4"} · الجوائز <span class="club-count">${N(draft.prizes.length)} / ${MAX_WHEEL_PRIZES}</span></h3>
    ${prizeRows}
    ${draft.prizes.length < MAX_WHEEL_PRIZES ? `<div class="wheel-buttons">${act("إضافة جائزة", "add-reward-wheel-prize", "", "secondary", "plus")}
      ${byTurn(draft) ? (draft.prizes.some(p=>p.role==="grand")?"":act("إضافة الجائزة الكبرى","add-reward-wheel-prize","grand","primary","gift"))+act("إضافة خيار هدية","add-reward-wheel-prize","choice","primary","gift") : ""}
      ${guaranteed && (draft.milestone === "choice" || !draft.prizes.some(p => isSpecial(draft, p))) ? act("إضافة " + (draft.milestone === "choice" ? "خيار هدية" : specialLabel), "add-reward-wheel-prize", "special", "primary", "gift") : ""}</div>` : ""}
    </section>
    <fieldset class="club-fieldset"><legend>${goal ? "4" : "5"} · التمويل والمراجعة</legend><div class="form-grid">
    ${field("overhead", "مصاريف التشغيل (ل.س)", draft.overhead, 'required type="number" min="0" step="0.01"')}
    ${field("budget", "سقف الحملة الكامل (ل.س)", draft.budget, 'type="number" min="0.01" step="0.01"', "اتركيه فارغاً لاعتماد تكلفة التغطية المحسوبة.")}
    ${funded ? field("cash_budget", "سقف الجوائز المالية المموّلة (ل.س)", draft.cash_budget, 'required type="number" min="0.01" step="0.01"', "يطابق المبلغ النقدي الظاهر في المعاينة.") : ""}
    </div></fieldset>
    </div><aside data-wheel-preview aria-label="معاينة الحملة">${wheelPreview(draft)}</aside>
    </div>${drawerFoot("حفظ كمسودة")}</form>`;
}

// Reaching the target and receiving a prize are separate. A gift and a
// voucher can belong to the same winner. The server counts that winner once.
function goalProgress(row, goal, winners) {
  const hasAward = !!(row.claim_id || row.voucher_status);
  const reached = row.eligible !== false && Number(row.progress) >= Number(row.target);
  const status = row.eligible === false ? "لم تبلغ حد المشاركة" : reached ? "بلغت الهدف"
    : hasAward ? "انخفض التقدّم عن الهدف" : "قيد التقدّم";
  const details = [`${N(row.progress)} من ${N(row.target)}`, status];
  if (!hasAward && reached && goal?.max_winners != null && winners >= goal.max_winners) details.push("اكتمل عدد الفائزات");
  if (row.voucher_status) details.push(`قسيمة ${VOUCHER_STATUS[row.voucher_status]?.[0] ?? row.voucher_status}`);
  if (row.prize_stage) details.push(`طلب الجائزة · ${CLAIM_STAGES[row.prize_stage]?.[0] ?? row.prize_stage}`);
  return `<div class="list-row"><div class="grow"><strong>${E(row.title)} · ${E(participantName(row))}</strong><small>${E(details.join(" · "))}</small></div>
    <div class="club-bar small" aria-hidden="true"><i style="--p:${Math.min(1, Number(row.progress) / Math.max(1, Number(row.target)))}"></i></div></div>`;
}
export function goals(st) {
  if (st.wizard) return `<section class="panel club-panel goal-wizard-block"><div class="club-panel-head"><div><h2>${E(st.wizardGoal?.title ? "تعديل الهدف" : "هدف جديد")}</h2></div></div><div class="goal-wizard-host" data-goal-wizard-host></div></section>`;
  const goalsById = new Map(st.goals.map(g => [g.id, g]));
  const page = st.goalPage;
  const pages = page && page.total > page.limit ? pager({
    total: page.total, offset: page.offset, size: page.limit, action: "club-goal-page", label: "صفحات تقدّم المشاركات",
    compact: typeof matchMedia === "function" && matchMedia("(max-width: 600px)").matches,
    pending: page.pending == null ? null : pageOf(page.pending, page.limit),
    failed: page.failed == null ? null : pageOf(page.failed, page.limit),
    error: page.failed == null ? "" : "بقيت الصفحة السابقة معروضة.",
  }) : "";
  const winnerCounts = st.programme?.goal_winner_counts ?? {};
  const winners = (g) => winnerCounts[g.id] == null ? "" : `<small>الفائزات ${E(N(winnerCounts[g.id]))}${g.max_winners ? ` من ${E(N(g.max_winners))}` : ""}</small>`;
  const gv = st.goalVouchers ?? { rows: [], metrics: {}, state: "idle" }, vm = gv.metrics ?? {}, issued = Number(vm.issued ?? gv.rows.length ?? 0);
  const rows = (list, row, none) => (list.length ? list.map(row).join("") : none ? `<p class="club-quiet">${E(none)}</p>` : "");
  const none = !st.goals.length && !issued ? "لا أهداف بعد. أنشئي هدفاً بقسيمة أو جائزة وسترين تكلفته قبل نشره." : !st.goals.length ? "لا أهداف حالية؛ القسائم أدناه من أهداف سابقة." : "";
  const tiles = [["issued", "صدرت"], ["active", "فعّالة"], ["used", "استُخدمت"], ["expired", "انتهت"]];
  return `<section class="panel club-panel goal-rows"><div class="club-panel-head"><div><h2>أهداف المبيعات</h2><p>تتنافس المسوّقات والمشرفات على الجوائز نفسها. تُحسب للمشرفة مبيعاتها الشخصية فقط ضمن فريقها الأساسي.</p></div><button type="button" class="button primary" data-new-programme="goal">${icon("target")}<span>هدف جديد</span></button></div>
    ${rows(st.goals, (g) => `<div class="list-row"><div class="grow"><strong>${E(g.title)}</strong><small>${E(N(g.target))} · ${E(METRICS[g.metric ?? "units"]?.[0] ?? "")} · حتى ${E(fullDate(g.ends_at))}</small>${winners(g)}${g.voucher_kind ? `<small class="goal-voucher-note">${E(voucherLabel(g))}</small>` : ""}</div>${badge(g.active ? "منشور" : "مسودة", g.active ? "green" : "gray")}<button class="button secondary" type="button" data-goal-edit="${E(g.id)}">تعديل</button></div>`, none)}</section>
    ${issued || gv.rows.length ? `<section class="panel club-panel goal-rows"><div class="club-panel-head"><div><h2>قسائم الأهداف</h2><p>الأرقام نفسها في «القسائم» عند اختيار مصدر الأهداف.</p></div>${act("كل القسائم", "go-goal-vouchers", "", "text", "arrow-left")}</div>
      <div class="club-mini-kpis club-goal-kpis">${tiles.map(([k, t]) => `<div><small>${E(t)}</small><strong>${E(vm[k] === undefined ? "—" : N(vm[k]))}</strong></div>`).join("")}<div class="accent"><small>أُضيف إلى الأرصدة</small><strong>${E(vm.credited === undefined ? "—" : money(vm.credited))}</strong></div></div>
      ${rows(gv.rows.slice(0, 8), (v) => `<div class="list-row"><div class="grow"><strong>${E(v.code)} · ${E(participantName(v))}</strong><small>${E(v.title)} · ${v.status === "used" ? `أُضيف ${E(money(v.amount))}${v.order_no ? ` · طلب #${E(v.order_no)}` : ""}` : `حتى ${E(fullDate(v.expires_at))}`}</small></div>${badge(VOUCHER_STATUS[v.status]?.[0] ?? v.status, { green: "green", red: "red" }[VOUCHER_STATUS[v.status]?.[1]] ?? "gray")}</div>`, "")}</section>` : ""}
    <section class="panel club-panel goal-rows" data-goal-progress><div class="club-panel-head"><div><h2>تقدم المشاركات</h2><p>الأهداف الجارية وما انتهى خلال أسبوعين.</p></div></div>
      ${page?.denied ? errorState("تعذّر عرض تقدّم المشاركات.", "retry", "راجعي صلاحية قراءة القسم.") :
        rows(page?.rows ?? st.programme?.goal_results ?? [], (r) => goalProgress(r, goalsById.get(r.goal_id), winnerCounts[r.goal_id]), "لا مشاركات في أهداف جارية.") + pages}</section>`;
}
export function cards(st) {
  const counts = st.programme?.cards ?? [];
  return `<section class="panel club-panel"><div class="club-panel-head"><div><h2>أداء إعلانات الرئيسية</h2><p>مرات الفتح والنقر لكل إعلان في تطبيق المسوّقة.</p></div><button type="button" class="button secondary" data-action="marketer-home-cards">${icon("image")}<span>إدارة الإعلانات</span></button></div>
    ${st.cards.length ? `<ul class="club-rows flat">${st.cards.map((c) => { const n = counts.find((x) => x.card_id === c.id); return `<li class="club-row"><div class="grow"><h3>${E(c.name)}</h3><small class="club-meta">${E(c.starts_at ? fullDate(c.starts_at) : "دون بداية محددة")} · ${E(c.ends_at ? fullDate(c.ends_at) : "دون نهاية محددة")}</small></div><b class="club-row-figure">${E(N(n?.opens ?? 0))}<small>فتح</small></b><b class="club-row-figure">${E(N(n?.clicks ?? 0))}<small>نقرة</small></b></li>`; }).join("")}</ul>` : `<p class="club-quiet">لا إعلانات بعد.</p>`}</section>`;
}
// One row per installation: the Android app or the marketer web (20261207170000_marketer_web_installations.sql). A web
// marketer is no longer lumped with «الإصدار غير معروف», which now means only an installation that never reported.
const DEVICE_FILTERS = {
  manual: (d) => d.platform !== "web" && d.version === "1.1.0",
  web: (d) => d.platform === "web",
  android: (d) => !!d.version && d.platform !== "web",
  unknown: (d) => !d.version,
};
function deviceBuild(d) {
  if (!d.version) return `<span class="club-meta">الإصدار غير معروف</span>`;
  if (d.platform === "web") return `${badge("الويب", "blue")}<span class="club-meta" dir="ltr">${E(d.version)}${d.source_commit ? " · " + E(String(d.source_commit).slice(0, 7)) : ""}</span>`;
  return `${badge("أندرويد", "green")}<span class="club-meta" dir="ltr">${E(d.version)} · ${E(d.build)}</span>`;
}
export function devices(st) {
  const all = st.programme?.devices ?? [], keep = DEVICE_FILTERS[st.deviceFilter];
  const list = keep ? all.filter(keep) : all;
  const web = all.filter(DEVICE_FILTERS.web).length;
  return `<section class="panel club-panel"><div class="club-panel-head"><div><h2>آخر بلاغ لكل جهاز</h2><p>إصدار تطبيق المسوّقة على كل جهاز: تطبيق أندرويد أو نسخة الويب${web ? ` (${N(web)} على الويب)` : ""}.</p></div>${select("device_filter", "تصفية الأجهزة", [["", "كل الأجهزة"], ["android", "تطبيق أندرويد"], ["web", "نسخة الويب"], ["manual", "يحتاج تثبيتاً يدوياً"], ["unknown", "الإصدار غير معروف"]], st.deviceFilter, 'data-club-select="devices"').replace('class="field"', 'class="field compact club-inline-field"')}</div>
    ${list.length ? `<ul class="club-rows flat">${list.map((d) => `<li class="club-row"><div class="grow"><h3>${E(d.marketer)}</h3><small class="club-meta">${d.seen_at ? E(fullDate(d.seen_at)) : "لم يصل بلاغ بعد"}</small></div><span class="club-device-build">${deviceBuild(d)}</span></li>`).join("")}</ul>` : `<p class="club-quiet">لا أجهزة في هذا العرض.</p>`}</section>`;
}
