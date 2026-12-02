// The club centre's markup: pure functions from the centre's state to HTML. Behaviour lives in console-club-centre.js.
import { escapeHTML as E, number as N } from "./console-model.js";
import { icon, badge } from "./console-views.js";
import { damascusInput } from "./console-sales-programme.js";
import { METRICS, voucherLabel } from "./console-goal-wizard.js";

export const SECTIONS = [
  ["overview", "نظرة عامة", "squares-four", "main"],
  ["store", "متجر النقاط", "star-four", "main"],
  ["claims", "طلبات الاستبدال", "package", "main"],
  ["vouchers", "القسائم", "ticket", "main"],
  ["members", "المسوّقات", "users-three", "main"],
  ["tiers", "المستويات", "stack", "setup"],
  ["campaigns", "حملات النقاط", "chart-line-up", "setup"],
  ["goals", "الأهداف", "target", "setup"],
  ["cards", "الإعلانات", "image", "more"],
  ["devices", "الأجهزة", "download-simple", "more"],
];
export const CLAIM_STAGES = {
  pending: ["قيد المراجعة", "amber"], preparing: ["قيد التجهيز", "blue"], with_captain: ["مع الكابتن", "blue"],
  fulfilled: ["تم الاستلام", "green"], rejected: ["ألغي", "red"],
};
export const OPEN_STAGES = ["pending", "preparing", "with_captain"];
export const VOUCHER_STATUS = { active: ["فعّالة", "green"], used: ["مستخدمة", "blue"], expired: ["منتهية", "gray"], cancelled: ["ملغاة", "red"] };
export const OFFER_BADGES = { featured: ["مميّز", "gold"], new: ["جديد", "green"], limited: ["كمية محدودة", "amber"] };
export const KINDS = { cash: "رصيد مالي", product: "منتج", gift: "هدية أو خدمة" };
export const CATEGORIES = { product: "منتجات NatureCare", sales: "أدوات البيع", cash: "رصيد مالي", gift: "هدايا وخدمات" };
const LOW_STOCK = 3, DAY = 864e5;

const money = (v) => `${N(v)} ل.س`;
const arDate = new Intl.DateTimeFormat("ar-SY", { timeZone: "Asia/Damascus", day: "numeric", month: "long" });
const arTime = new Intl.DateTimeFormat("ar-SY", { timeZone: "Asia/Damascus", hour: "numeric", minute: "2-digit" });
const arDay = new Intl.DateTimeFormat("ar-SY", { timeZone: "Asia/Damascus", weekday: "long", day: "numeric", month: "long" });
const dayKey = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Damascus", year: "numeric", month: "2-digit", day: "2-digit" });
const valid = (v) => v && Number.isFinite(Date.parse(v));
export const shortDate = (v) => (valid(v) ? arDate.format(new Date(v)) : "—");
export const ago = (v, now = Date.now()) => {
  if (!valid(v)) return "";
  const days = Math.floor((now - Date.parse(v)) / DAY);
  if (days <= 0) { const hours = Math.max(0, Math.floor((now - Date.parse(v)) / 36e5)); return hours < 1 ? "الآن" : `منذ ${N(hours)} ساعة`; }
  return days === 1 ? "منذ يوم" : days === 2 ? "منذ يومين" : `منذ ${N(days)} أيام`;
};
const until = (v, now = Date.now()) => {
  if (!valid(v)) return "";
  const days = Math.ceil((Date.parse(v) - now) / DAY);
  return days <= 0 ? "ينتهي اليوم" : days === 1 ? "ينتهي غداً" : `ينتهي بعد ${N(days)} أيام`;
};
const option = (value, label, current) => `<option value="${E(value)}"${String(value) === String(current ?? "") ? " selected" : ""}>${E(label)}</option>`;
export const field = (name, label, value = "", attrs = "", hint = "") =>
  `<label class="field"><span>${E(label)}</span><input name="${name}" aria-label="${E(label)}" value="${E(value ?? "")}" ${attrs}>${hint ? `<small class="field-hint">${E(hint)}</small>` : ""}</label>`;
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
  if (section === "overview") return `<div class="club-skeleton" aria-busy="true" aria-label="جارٍ تحميل مؤشرات النادي"><div class="club-kpis">${Array.from({ length: 4 }, () => `<div class="club-skel-card">${bar("50%", 10)}${bar("60%", 30)}${bar("80%", 10)}</div>`).join("")}</div><div class="club-skel-card">${bar("30%", 12)}${bar("100%", 12)}${bar("60%", 10)}</div></div>`;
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
  if (valid(item.starts_at) && Date.parse(item.starts_at) > now) return ["مجدول", "blue", "scheduled"];
  return ["معروض للمسوّقات", "green", "live"];
}
// The overview answers one question: «هل النادي بخير، وما الذي يحتاج تدخلي الآن؟». Five numbers, each with one baseline;
// problems are flagged on the tile and on the item itself with the action beside them; explanations live in tooltips.
// Problem rules: a claim pending more than 3 days; a live offer with 3 or fewer left; a voucher expiring within 7 days;
// an active offer whose window has ended.
const compactFmt = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });
export const compact = (v) => (v === undefined || v === null || v === "" ? "—" : Math.abs(Number(v)) >= 10000 ? compactFmt.format(Number(v)) : N(v));
const exact = (v, unit = "") => (v === undefined || v === null || v === "" ? "لا توجد بيانات" : `${N(v)}${unit}`);
export function clubHealth(st, now = Date.now()) {
  const m = st.programme?.metrics ?? {}, claims = st.programme?.claims ?? [], stage = (c) => c.stage ?? c.state;
  const inWindow = (c, from, to) => valid(c.created_at) && now - Date.parse(c.created_at) >= from * DAY && now - Date.parse(c.created_at) < to * DAY;
  const fulfilled = claims.filter((c) => stage(c) === "fulfilled");
  const redeemed30 = fulfilled.filter((c) => inWindow(c, 0, 30)).reduce((s, c) => s + Number(c.cost ?? 0), 0);
  const redeemedPrev = fulfilled.filter((c) => inWindow(c, 30, 60)).reduce((s, c) => s + Number(c.cost ?? 0), 0);
  const pending = claims.filter((c) => stage(c) === "pending");
  const late = pending.filter((c) => valid(c.created_at) && now - Date.parse(c.created_at) > 3 * DAY).sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
  const live = st.rewards.filter((r) => offerState(r, now)[2] === "live");
  const low = live.filter((r) => Number(r.quantity) <= LOW_STOCK);
  const ended = st.rewards.filter((r) => offerState(r, now)[2] === "ended");
  const ov = st.overviewVouchers;
  const active = ov?.rows ?? (st.programme?.vouchers ?? []).filter((v) => v.status === "active");
  const expiring = active.filter((v) => v.status === "active" && valid(v.expires_at) && Date.parse(v.expires_at) - now < 7 * DAY).sort((a, b) => Date.parse(a.expires_at) - Date.parse(b.expires_at));
  return {
    available: m.available, earned: m.earned, redeemedTotal: m.redeemed, redeemed30, redeemedPrev,
    pending: pending.length, open: claims.filter((c) => OPEN_STAGES.includes(stage(c))).length,
    late: Math.max(Number(m.late ?? 0), late.length), lateClaims: late,
    vouchersActive: ov?.metrics?.active ?? st.programme?.voucher_metrics?.active, outstanding: ov?.metrics?.outstanding_fixed, expiring,
    live: live.length, low, ended,
  };
}
export function attentionList(st, now = Date.now()) {
  const h = clubHealth(st, now), rows = [];
  for (const c of h.lateClaims.slice(0, 3)) rows.push({ kind: "claim", name: `#${c.request_no ?? "—"} · ${c.reward_name ?? ""}`, meta: c.marketer ?? "", chip: ago(c.created_at, now), tip: "طلب ينتظر التجهيز أكثر من ثلاثة أيام", act: ["مراجعة الطلبات", "go", "claims"] });
  for (const r of h.low.slice(0, 3)) rows.push({ kind: "offer", name: r.name, meta: CATEGORIES[r.category] ?? KINDS[r.kind] ?? "", chip: Number(r.quantity) <= 0 ? "نفد" : `متبقٍّ ${N(r.quantity)}`, tip: "عرض معروض بقي منه 3 أو أقل", act: ["تعديل الكمية", "edit-offer", r.id] });
  for (const r of h.ended.slice(0, 3)) rows.push({ kind: "offer", name: r.name, meta: CATEGORIES[r.category] ?? KINDS[r.kind] ?? "", chip: `انتهى ${shortDate(r.ends_at)}`, tip: "عرض مفعّل انتهت فترته؛ لا تراه المسوّقات", act: ["أرشفة", "archive-offer", r.id] });
  for (const v of h.expiring.slice(0, 3)) rows.push({ kind: "voucher", name: v.code, code: true, meta: v.marketer ?? "", chip: until(v.expires_at, now).replace("ينتهي ", ""), tip: "قسيمة فعّالة تنتهي خلال سبعة أيام", act: ["عرض القسائم", "go", "vouchers"] });
  return rows;
}
export function overview(st, now = Date.now()) {
  const h = clubHealth(st, now), claims = st.programme?.claims ?? [];
  const flag = (text, tip, action) => `<div class="club-flag-row"><span class="club-flag" title="${E(tip)}">${icon("warning-circle")}${E(text)}</span>${action}</div>`;
  const tile = (label, ic, value, valueTip, baseline, extra = "", entity = "") =>
    `<article class="club-kpi${entity ? ` ${entity}` : ""}"><div class="club-kpi-top"><span>${E(label)}</span><span class="club-kpi-icon" aria-hidden="true">${icon(ic)}</span></div><strong title="${E(valueTip)}">${value}</strong><small class="club-kpi-base">${baseline}</small>${extra}</article>`;
  const prevSmall = h.redeemedPrev < 100;
  const delta = h.redeemedPrev && !prevSmall ? Math.round(((h.redeemed30 - h.redeemedPrev) / h.redeemedPrev) * 100) : null;
  const deltaHtml = delta === null ? `<span class="club-was" title="آخر 30 يوماً السابقة">كان ${E(compact(h.redeemedPrev))}</span>` : `<span class="club-delta" title="مقارنة بالثلاثين يوماً السابقة: ${E(N(h.redeemedPrev))}">${delta >= 0 ? "▲" : "▼"} ${E(N(Math.abs(delta)))}% عن السابقة</span>`;
  const lowShare = h.live ? h.low.length / h.live : 0;
  const kpis = `<section class="club-kpis" aria-label="حال النادي">
    ${tile("النقاط المتاحة", "star-four", E(compact(h.available)), `${exact(h.available, " نقطة")}: تستطيع المسوّقات استبدالها الآن، وهي التزام على الشركة.`, `<span title="كل النقاط المكتسبة منذ البداية: ${E(exact(h.earned))}">من ${E(compact(h.earned))} مكتسبة</span>`, "", "points")}
    ${tile("مستبدلة · 30 يوماً", "package", E(compact(h.redeemed30)), `تقديري: نقاط الطلبات المسلّمة التي أُنشئت خلال آخر 30 يوماً من آخر ${N(claims.length)} طلب (${N(h.redeemed30)} نقطة). منذ البداية: ${exact(h.redeemedTotal)}.`, deltaHtml, "", "points")}
    ${tile("طلبات بانتظار التجهيز", "clock-counter-clockwise", E(N(h.pending)), "طلبات استبدال لم تُجهّز بعد", `<span>${E(N(h.open))} مفتوحة</span>`, h.late ? flag(`${N(h.late)} متأخر`, "أكثر من ثلاثة أيام دون تجهيز", act("مراجعة الطلبات", "go", "claims", "text")) : "")}
    ${tile("القسائم الفعّالة", "ticket", E(compact(h.vouchersActive)), "قسائم يمكن استخدامها الآن", h.outstanding === undefined ? '<span title="القيمة القائمة للقسائم الثابتة تظهر بعد تحميل القسائم">—</span>' : `<span class="club-money" title="قيمة القسائم الثابتة الفعّالة التي لم تُستخدم: ${E(N(h.outstanding))} ل.س">${E(compact(h.outstanding))} ل.س لم تُستخدم</span>`, h.expiring.length ? flag(`${N(h.expiring.length)} تنتهي خلال 7 أيام`, "قسائم فعّالة تقترب من نهايتها", act("عرض القسائم", "go", "vouchers", "text")) : "")}
    ${tile("عروض تقارب النفاد", "warning-circle", E(N(h.low.length)), "عروض معروضة بقي منها 3 أو أقل", `<span>من ${E(N(h.live))} معروضة</span><span class="club-bar small" role="img" aria-label="${E(N(h.low.length))} من ${E(N(h.live))}"><i style="--p:${lowShare}"></i></span>`,
      `${h.low.length ? flag(`${N(h.low.length)} ≤ 3 قطع`, "كمية العرض في المتجر 3 أو أقل", act("تعديل الكمية", "store-low", "", "text")) : ""}${h.ended.length ? flag(`${N(h.ended.length)} انتهت مدته`, "عرض مفعّل انتهت فترته ولا تراه المسوّقات", act("أرشفة", "archive-offer", h.ended[0].id, "text")) : ""}`)}
  </section>`;
  const rows = attentionList(st, now);
  const empty = !st.rewards.length && !claims.length;
  const attention = `<section class="panel club-panel club-attention-panel"><div class="club-panel-head"><h2 title="كل ما يخالف قواعد النادي الآن: طلب متأخر، عرض يقارب النفاد أو انتهت مدته، قسيمة تنتهي خلال سبعة أيام">يحتاج تدخلك <span class="club-count${rows.length ? " warm" : ""}">${E(N(rows.length))}</span></h2></div>
    ${rows.length ? `<ul class="club-attention">${rows.map((x) => `<li data-attention="${x.kind}"><div class="grow"><strong>${x.code ? `<span class="club-code" dir="ltr">${E(x.name)}</span>` : E(x.name)}</strong><small>${E(x.meta)}</small></div><span class="club-flag" title="${E(x.tip)}">${icon("warning-circle")}${E(x.chip)}</span>${act(x.act[0], x.act[1], x.act[2], "secondary")}</li>`).join("")}</ul>`
      : empty ? emptyState("النادي جاهز لأول عرض", "تظهر هنا الطلبات المتأخرة والعروض التي تقارب النفاد بعد أن تبدأ المسوّقات الاستبدال.", act("إنشاء أول عرض", "new-offer", "", "primary", "plus"), "star-four")
        : emptyState("لا شيء ينتظرك الآن", "لا طلبات متأخرة، ولا عروض تقارب النفاد، ولا قسائم تنتهي هذا الأسبوع.", "", "check-circle")}</section>`;
  const stageCount = Object.fromEntries(Object.keys(CLAIM_STAGES).map((k) => [k, claims.filter((c) => (c.stage ?? c.state) === k).length]));
  const segments = Object.entries(CLAIM_STAGES).map(([k, [t, tone]]) => ({ k, t, tone, n: stageCount[k] }));
  const total = claims.length;
  const bar = `<section class="panel club-panel"><div class="club-panel-head"><h2 title="آخر ${E(N(total))} طلب استبدال حسب مرحلته. المحجوز يعود إلى الرصيد عند الإلغاء.">الطلبات حسب المرحلة <span class="club-count">${E(N(total))}</span></h2>${act("فتح الطلبات", "go", "claims", "text", "arrow-left")}</div>
    ${total ? `<div class="club-segments" role="img" aria-label="${E(segments.map((s) => `${s.t} ${s.n}`).join("، "))}">${segments.filter((s) => s.n).map((s) => `<i class="${s.tone}" style="flex-grow:${s.n}" title="${E(s.t)}: ${E(N(s.n))} (${E(N(Math.round((s.n / total) * 100)))}%)"></i>`).join("")}</div>
    <ul class="club-legend">${segments.map((s) => `<li>${dot(s.t, s.tone)}<b>${E(N(s.n))}</b></li>`).join("")}</ul>
    <details class="club-table-toggle"><summary>عرض كجدول</summary><div class="table-scroll"><table><thead><tr><th>المرحلة</th><th class="num">الطلبات</th><th class="num">النسبة</th></tr></thead><tbody>${segments.map((s) => `<tr><td>${E(s.t)}</td><td class="num">${E(N(s.n))}</td><td class="num">${E(N(Math.round((s.n / total) * 100)))}%</td></tr>`).join("")}</tbody></table></div></details>`
      : `<p class="club-quiet">لا طلبات بعد.</p>`}</section>`;
  const leaders = (st.leaders ?? []).slice().sort((a, b) => Number(b.points) - Number(a.points)).slice(0, 6), top1 = Number(leaders[0]?.points ?? 0) || 1;
  const top = `<section class="panel club-panel"><div class="club-panel-head"><h2 title="القطع في الطلبات المسلّمة × جائزة القطعة وقت الطلب">نقاط بيع المنتجات</h2>${act("كل المسوّقات", "go", "members", "text", "arrow-left")}</div>
    ${leaders.length ? `<ol class="club-leaders">${leaders.map((r, i) => `<li style="--share:${Number(r.points) / top1}"><span class="club-rank">${E(N(i + 1))}</span><div class="grow"><strong>${E(r.name)}</strong><small>${r.role === "marketer" ? "مسوّقة" : "مشرفة"}</small></div><b title="${E(N(r.points))} نقطة">${E(compact(r.points))} <small>نقطة</small></b></li>`).join("")}</ol>`
      : `<p class="club-quiet">لا نقاط بيع بعد.</p>`}</section>`;
  return `${kpis}<div class="club-columns">${attention}<div class="club-stack">${bar}${top}</div></div>`;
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
export function offerArt(r, cls = "club-offer-art") {
  return r.image_url && /^https:\/\//.test(r.image_url)
    ? `<div class="${cls}"><img src="${E(r.image_url)}" alt="" loading="lazy" decoding="async" onerror="this.remove()"><span aria-hidden="true">${icon(r.kind === "cash" ? "wallet" : r.kind === "product" ? "leaf" : "gift")}</span></div>`
    : `<div class="${cls} is-empty"><span aria-hidden="true">${icon(r.kind === "cash" ? "wallet" : r.kind === "product" ? "leaf" : "gift")}</span></div>`;
}
function offerCard(r, i, n, reorder, settled) {
  const [label, tone, key] = offerState(r), b = OFFER_BADGES[r.badge];
  const qty = Number(r.quantity ?? 0), low = qty <= LOW_STOCK && key !== "draft" && key !== "archived";
  const window = valid(r.ends_at) ? `حتى ${shortDate(r.ends_at)}` : valid(r.starts_at) && Date.parse(r.starts_at) > Date.now() ? `يبدأ ${shortDate(r.starts_at)}` : "دون موعد انتهاء";
  return `<article class="club-offer${key === "archived" ? " is-archived" : ""}${settled === r.id ? " is-settled" : ""}" data-offer="${E(r.id)}" style="--i:${Math.min(i, 8)}"${reorder ? ' draggable="true"' : ""} aria-label="${E(r.name)}">
    ${offerArt(r)}
    <div class="club-offer-body">
      <div class="club-offer-line">${b ? `<span class="club-word ${b[1]}">${E(b[0])}</span>` : `<span class="club-word muted">${E(CATEGORIES[r.category] ?? KINDS[r.kind] ?? "")}</span>`}${dot(label, tone)}</div>
      <h3>${E(r.name)}</h3>
      <small>${E(b ? CATEGORIES[r.category] ?? KINDS[r.kind] ?? "" : KINDS[r.kind] ?? "")} · ${E(window)}</small>
      <p class="club-offer-points"><b>${E(N(r.points))}</b> نقطة</p>
      <p class="club-stock${low ? " low" : ""}">${low ? icon("warning-circle") : ""}${qty <= 0 ? "نفدت الكمية" : `متبقٍّ ${E(N(qty))}`}${r.kind === "cash" && Number(r.cash) ? ` · ${E(money(r.cash))}` : ""}</p>
    </div>
    <div class="club-offer-actions">
      ${key === "archived" ? act("استعادة", "restore-offer", r.id, "secondary", "arrows-clockwise") : `${act("تعديل", "edit-offer", r.id, "secondary", "pencil-simple")}
      <label class="club-switch"><input type="checkbox" data-club-toggle="${E(r.id)}"${r.active ? " checked" : ""}><span class="sr-only">إتاحة ${E(r.name)} في المتجر</span><i aria-hidden="true"></i></label>`}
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
  const validity = `<form class="club-validity" data-programme-form="settings"><span class="round-icon" aria-hidden="true">${icon("clock-counter-clockwise")}</span><div class="grow"><h3>صلاحية النقاط الجديدة</h3><p>${days ? `تنتهي كل دفعة نقاط بعد ${N(days)} يوماً من اكتسابها.` : "لا تنتهي النقاط الجديدة حالياً."} لا يتغير ما اكتُسب سابقاً.</p></div>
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
  return `<div class="club-phone" aria-hidden="true"><div class="club-phone-bar"><span>متجر النقاط</span><small>رصيدك ٨٥٠ نقطة</small></div>
    <div class="club-phone-card">${offerArt(r, "club-phone-art")}${b ? `<span class="club-word ${b[1]}">${E(b[0])}</span>` : ""}
    <strong>${E(r.name || "اسم العرض")}</strong><small>${E(CATEGORIES[r.category] ?? "")}</small>
    <b class="club-phone-points">${E(points.toLocaleString("ar-SY"))} نقطة</b>
    <small class="${qty <= 0 ? "warn" : ""}">${qty <= 0 ? "بانتظار عودة التوفر" : points <= 850 ? "متاحة برصيدك الآن" : `تحتاجين ${(points - 850).toLocaleString("ar-SY")} نقطة إضافية`}</small>
    <span class="club-phone-button">اكتشفي المكافأة</span></div></div>`;
}
export function offerForm(r, products) {
  const kind = r.kind ?? "cash";
  return `<form data-programme-form="reward" class="club-drawer-form" novalidate>
    ${drawerHead(r.name ? "تعديل العرض" : "عرض جديد", r.name ? r.name : "يظهر في متجر النقاط لدى المسوّقات حين يُتاح.", "STORE OFFER")}
    <div class="club-drawer-body club-offer-editor"><div class="form-grid">
      <p class="wide club-form-error" data-form-error role="alert" hidden></p>
      ${field("name", "اسم العرض", r.name, 'required maxlength="120" class="wide-input"')}
      ${select("kind", "نوع الجائزة", Object.entries(KINDS), kind, 'aria-label="نوع الجائزة"')}
      ${select("category", "قسم المتجر", Object.entries(CATEGORIES), r.category ?? "gift", 'aria-label="قسم المتجر"')}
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
  `<div class="club-drawer-head"><div class="grow">${eyebrow ? `<span class="eyebrow">${E(eyebrow)}</span>` : ""}<h2 id="club-drawer-title">${E(title)}</h2>${caption ? `<p>${E(caption)}</p>` : ""}</div><button type="button" class="button icon-button" data-club-close aria-label="إغلاق اللوحة">${icon("x")}<span>إغلاق</span></button></div>`;
export const drawerFoot = (label, cancel = "إلغاء", extra = "") =>
  `<div class="club-drawer-foot">${extra}<button type="button" class="button secondary" data-club-close>${E(cancel)}</button><button type="submit" class="button primary">${E(label)}</button></div>`;

// ---------- Claims ----------
export function claimMatches(c, f) {
  const stage = c.stage ?? c.state;
  if (f.stage === "open" ? !OPEN_STAGES.includes(stage) : f.stage !== "all" && stage !== f.stage) return false;
  const q = f.query.trim().toLocaleLowerCase("ar");
  return !q || `${c.request_no ?? ""} ${c.reward_name ?? ""} ${c.marketer ?? ""} ${c.phone ?? ""} ${c.recipient_name ?? ""}`.toLocaleLowerCase("ar").includes(q);
}
function claimCard(c, captains, settled, now) {
  const stage = c.stage ?? c.state, [label, tone] = CLAIM_STAGES[stage] ?? [stage, "gray"];
  const late = stage === "pending" && valid(c.created_at) && now - Date.parse(c.created_at) > 3 * DAY;
  const needsAddress = stage === "pending" && !String(c.address ?? "").trim() && c.kind !== "cash";
  const form = c.state === "pending" ? `<form data-programme-form="club_claim" data-claim="${E(c.id)}" data-revision="${E(c.revision ?? 0)}" class="club-claim-form">
    ${stage === "pending" ? select("captain", "كابتن ومستودع التجهيز", captains, "", 'aria-label="كابتن ومستودع التجهيز"') : ""}
    ${needsAddress ? `<p class="wide club-note">${icon("warning-circle")}<span>لا يوجد عنوان استلام لهذا الطلب. أدخلي بيانات المستلمة قبل التجهيز.</span></p>${field("recipient_name", "اسم المستلمة", c.recipient_name ?? "", 'maxlength="120"')}${field("recipient_phone", "رقم المستلمة", c.phone ?? "", 'inputmode="tel" maxlength="20"')}${field("recipient_address", "عنوان الاستلام", "", 'maxlength="500"')}` : ""}
    ${field("note", "ملاحظة أو إثبات استلام الهدية المرتجعة", "", 'maxlength="300"')}
    <p class="wide club-form-error" data-form-error role="alert" hidden></p>
    <div class="button-row wide">${stage === "pending" ? '<button class="button primary" type="submit" value="prepare">تجهيز وإسناد الجائزة</button>' : stage === "preparing" ? '<button class="button primary" type="submit" value="dispatch">تسليمها للكابتن</button>' : ""}
    <button class="button danger-quiet" type="submit" value="${stage === "with_captain" ? "returned" : "cancel"}">${stage === "with_captain" ? "إثبات استرجاع الهدية وإلغاء" : "إلغاء ورد النقاط"}</button></div></form>` : "";
  return `<article class="club-claim${settled === c.id ? " is-settled" : ""}" data-claim="${E(c.id)}">
    <div class="club-claim-head"><div class="grow"><div class="club-row-status">${dot(label, tone)}${late ? `<span class="club-late">${icon("warning-circle")}متأخر</span>` : ""}<small>${E(ago(c.created_at, now))}</small></div>
      <h3>#${E(c.request_no ?? "—")} · ${E(c.reward_name ?? "جائزة")}</h3>
      <small class="club-meta">${E(c.marketer ?? "")} · ${c.cost ? `${E(N(c.cost))} نقطة` : "جائزة تحدٍّ دون خصم نقاط"}${c.product ? ` · ${E(c.product)}` : ""}</small></div>
      <b class="club-row-figure">${c.cost ? `${E(N(c.cost))}<small>نقطة</small>` : `<small>هدية</small>`}</b></div>
    <dl class="club-claim-facts"><div><dt>المستلمة</dt><dd>${E(c.recipient_name || "—")}</dd></div><div><dt>الهاتف</dt><dd dir="ltr">${E(c.phone || "—")}</dd></div><div class="wide"><dt>العنوان</dt><dd>${E(c.address || "—")}</dd></div>${c.captain ? `<div><dt>الكابتن</dt><dd>${E(c.captain)}</dd></div>` : ""}</dl>
    ${form}</article>`;
}
export function claims(st, captains, now = Date.now()) {
  const f = st.claimsView, all = st.programme?.claims ?? [];
  const stageOf = (c) => c.stage ?? c.state;
  const count = (k) => all.filter((c) => stageOf(c) === k).length;
  const rows = all.filter((c) => claimMatches(c, f));
  const toolbar = `<div class="club-toolbar">${resultsHead("طلبات الاستبدال", rows.length)}
    <div class="club-toolbar-row">${search("claims", f.query, "رقم الطلب، المسوّقة، الجائزة أو الهاتف", "بحث في الطلبات")}${chips("claims", [["open", "المفتوحة", OPEN_STAGES.reduce((s, k) => s + count(k), 0)], ...Object.entries(CLAIM_STAGES).map(([k, [t]]) => [k, t, count(k)]), ["all", "الكل", all.length]], f.stage, "تصفية حسب المرحلة")}</div></div>`;
  if (!all.length) return toolbar + emptyState("لا طلبات استبدال بعد", "حين تستبدل مسوّقة نقاطها من المتجر يظهر طلبها هنا لتجهيزه وإسناده.", act("فتح متجر النقاط", "go", "store", "secondary", "star-four"), "package");
  if (!rows.length) return toolbar + emptyState("لا طلبات تطابق التصفية", f.query ? `لا نتائج لـ«${f.query}». جرّبي رقم الطلب أو رقم هاتف المستلمة.` : "لا طلبات في هذه المرحلة الآن.", act("مسح البحث والتصفية", "clear-filters", "claims", "secondary", "x"), "magnifying-glass");
  const groups = Object.keys(CLAIM_STAGES).map((k) => [k, rows.filter((c) => stageOf(c) === k)]).filter(([, list]) => list.length);
  return toolbar + `<div class="club-claim-groups" data-club-results="claims">${groups.map(([k, list]) => `<section class="club-claim-group"><h2 class="club-group-title">${dot(CLAIM_STAGES[k][0], CLAIM_STAGES[k][1])}<b>${E(N(list.length))}</b></h2>${list.map((c) => claimCard(c, captains, st.settled, now)).join("")}</section>`).join("")}</div>`;
}

// ---------- Vouchers ----------
export const codeChip = (code) => `<button type="button" class="club-code-chip" data-club-act="copy-code" data-id="${E(code)}" aria-label="نسخ الرمز ${E(code)}" title="نسخ الرمز"><span class="club-code" dir="ltr">${E(code)}</span>${icon("copy")}</button>`;
export const tierName = (t) => (t && typeof t === "object" ? t.title : t) || "";
export const voucherValue = (v) => (v.kind === "percent" ? `${N(v.value)}%${Number(v.cap) ? ` حتى ${money(v.cap)}` : ""}${Number(v.min_order) ? ` · لطلب من ${money(v.min_order)}` : ""}` : v.kind === "fixed" ? money(v.value) : "");
function voucherRow(v, now, settled) {
  const [label, tone] = VOUCHER_STATUS[v.status] ?? [v.status, "gray"];
  const meta = [v.marketer, v.source === "manual" ? (v.reason ? `يدوية: ${v.reason}` : "يدوية") : v.goal ? `هدف «${v.goal}»` : "من هدف", voucherValue(v)].filter(Boolean).join(" · ");
  const detail = v.status === "used" ? `أُضيف ${money(v.amount)}${v.order_no ? ` · طلب #${v.order_no}` : ""}` : v.status === "active" ? `${until(v.expires_at, now)} · ${shortDate(v.expires_at)}` : v.status === "cancelled" ? (v.cancel_reason ? `سبب الإلغاء: ${v.cancel_reason}` : "أُلغيت") : `انتهت ${shortDate(v.expires_at)} دون استخدام`;
  return `<li class="club-row${settled === v.id ? " is-settled" : ""}" data-voucher="${E(v.id)}"><div class="grow"><div class="club-row-status">${dot(label, tone)}<small>${E(detail)}</small></div>
    <h3>${codeChip(v.code)}<span class="club-row-title">${E(v.title || "قسيمة")}</span></h3><small class="club-meta">${E(meta)}</small></div>
    ${(v.status === "active" || v.status === "expired") && v.id && !v.locked ? `<div class="club-row-actions">${act(v.status === "expired" ? "إعادة تفعيل" : "تمديد", "voucher-extend", v.id, "secondary", "calendar-blank")}${v.status === "active" ? act("إلغاء", "voucher-cancel", v.id, "danger-quiet", "x") : ""}</div>` : `<b class="club-row-figure">${v.status === "used" ? E(N(v.amount)) + "<small>ل.س</small>" : ""}</b>`}</li>`;
}
export function vouchers(st, now = Date.now()) {
  const v = st.vouchersView, m = v.metrics ?? {};
  const tiles = [["issued", "صدرت"], ["active", "فعّالة"], ["used", "استُخدمت"], ["expired", "انتهت"], ["cancelled", "أُلغيت"]];
  // Metrics follow the search and the source but not the status, so they double as the status chips' counts.
  const metrics = `<section class="club-mini-kpis" aria-label="مؤشرات القسائم">${tiles.map(([k, t]) => `<div><small>${E(t)}</small><strong>${E(m[k] === undefined ? "—" : N(m[k]))}</strong></div>`).join("")}<div class="accent"><small>أُضيف إلى الأرصدة</small><strong>${E(m.credited === undefined ? "—" : money(m.credited))}</strong>${Number(m.outstanding_fixed) ? `<small>${E(money(m.outstanding_fixed))} قسائم ثابتة لم تُستخدم بعد</small>` : ""}</div></section>`;
  const fallback = v.fallback ? `<p class="club-banner">${icon("warning-circle")}<span>يعرض هذا القسم قسائم الأهداف فقط إلى أن يُحدَّث الخادم. الإصدار اليدوي والإلغاء والتمديد يعملان بعد التحديث.</span></p>` : "";
  const toolbar = `<div class="club-toolbar">${resultsHead("القسائم", v.total)}
    <div class="club-toolbar-row">${search("vouchers", v.query, "الرمز أو اسم المسوّقة", "بحث في القسائم")}${chips("vouchers", [["", "الكل", m.issued], ...Object.entries(VOUCHER_STATUS).map(([k, [t]]) => [k, t, m[k]])], v.status, "تصفية حسب الحالة")}
    ${select("source", "المصدر", [["", "كل المصادر"], ["goal", `من الأهداف${m.goal !== undefined && !v.source ? ` (${N(m.goal)})` : ""}`], ["manual", `يدوية${m.manual !== undefined && !v.source ? ` (${N(m.manual)})` : ""}`]], v.source, 'data-club-select="vouchers-source" class="compact"').replace('class="field"', 'class="field compact club-inline-field"')}</div></div>`;
  let results;
  if (v.state === "loading" && !v.rows.length) results = skeleton("vouchers");
  else if (v.state === "error") results = errorState(v.error || "تعذّر تحميل القسائم.", "retry-vouchers");
  else if (!v.rows.length) results = v.query || v.status || v.source ? emptyState("لا قسائم تطابق البحث", v.query ? `لا نتائج لـ«${v.query}». جرّبي آخر أربعة أحرف من الرمز أو اسم المسوّقة.` : "لا قسائم بهذه الحالة أو المصدر.", act("مسح البحث والتصفية", "clear-filters", "vouchers", "secondary", "x"), "magnifying-glass")
    : emptyState("لم تصدر قسائم بعد", "تصدر القسائم تلقائياً عند بلوغ هدف، أو يدوياً لمسوّقة أو فريق كامل.", act("إصدار أول قسيمة", "issue", "", "primary", "plus"), "ticket");
  else results = `<ul class="club-rows${v.state === "loading" ? " is-refreshing" : ""}" data-club-results="vouchers">${v.rows.map((x) => voucherRow(x, now, st.settled)).join("")}</ul>${v.rows.length < v.total ? `<div class="club-more">${act(`عرض المزيد (${N(v.total - v.rows.length)})`, "more-vouchers", "", "secondary", "caret-down")}</div>` : ""}`;
  return `${fallback}${metrics}${toolbar}${results}`;
}

// The manual voucher issue journey: recipients, value, validity and reason, then a confirmation summary, then success.
export function issueForm(st, teams) {
  const d = st.issue, picked = d.picked;
  if (d.step === "done") return `<div class="club-drawer-form">${drawerHead("صدرت القسائم", "", "VOUCHERS")}<div class="club-drawer-body club-success">
    <div class="club-ticket-stack" aria-hidden="true"><span></span><span></span><span class="top">${icon("ticket")}</span></div>
    <span class="club-success-mark" aria-hidden="true"><svg viewBox="0 0 52 52"><circle cx="26" cy="26" r="24"/><path d="M15 27l7 7 15-16"/></svg></span>
    <h3>صدرت ${E(N(d.count))} قسيمة</h3><p>تصل كل مسوّقة إشعاراً، وتظهر القسيمة في محفظتها حتى ${E(shortDate(d.expiresAt))}.</p>
    <ul class="club-issued">${d.issued.slice(0, 8).map((x) => `<li>${codeChip(x.code)}<small>${E(d.names[x.marketer_id] ?? "")}</small></li>`).join("")}${d.count > 8 ? `<li><small>و${E(N(d.count - 8))} أخرى</small></li>` : ""}</ul></div>
    <div class="club-drawer-foot"><button type="button" class="button secondary" data-club-act="issue-again">إصدار قسائم أخرى</button><button type="button" class="button primary" data-club-close>تم</button></div></div>`;
  if (d.step === "review") {
    const each = d.kind === "fixed" ? money(d.value) : `${N(d.value)}% من طلب قادم${d.cap ? `، حتى ${money(d.cap)}` : ""}`;
    return `<form class="club-drawer-form" data-club-form="issue-confirm">${drawerHead("راجعي قبل الإصدار", "لا يمكن التراجع عن الإصدار، لكن يمكن إلغاء كل قسيمة لاحقاً.", "VOUCHERS")}
      <div class="club-drawer-body"><div class="club-review"><div class="club-review-hero">${icon("ticket")}<div><strong>${E(N(d.total))} قسيمة</strong><small>${E(each)}</small></div></div>
      <dl><div><dt>المستلمات</dt><dd>${d.mode === "team" ? `كل مسوّقات ${E(d.teamName)}` : `${E(d.recipients.slice(0, 4).map((id) => d.names[id]).filter(Boolean).join("، "))}${d.recipients.length > 4 ? ` و${E(N(d.recipients.length - 4))} أخريات` : ""}`}</dd></div>
      <div><dt>العنوان الظاهر للمسوّقة</dt><dd>${E(d.title || "قسيمة من NatureCare")}</dd></div><div><dt>الحد الأدنى للطلب</dt><dd>${d.minOrder ? E(money(d.minOrder)) : "دون حد"}</dd></div>
      <div><dt>تنتهي</dt><dd>${E(damascusInput(d.expiresAt).replace("T", " "))} بتوقيت دمشق</dd></div><div><dt>السبب (يصل المسوّقة)</dt><dd>${E(d.reason)}</dd></div>
      ${d.kind === "fixed" ? `<div><dt>أقصى تكلفة</dt><dd>${E(money(d.value * d.total))}</dd></div>` : d.cap ? `<div><dt>أقصى تكلفة</dt><dd>${E(money(d.cap * d.total))}</dd></div>` : ""}</dl></div>
      <p class="club-form-error" data-form-error role="alert" hidden></p></div>
      ${drawerFoot(`إصدار ${N(d.total)} قسيمة`, "رجوع للتعديل", "").replace('data-club-close>رجوع للتعديل', 'data-club-act="issue-back">رجوع للتعديل')}</form>`;
  }
  const mode = d.mode;
  const memberList = (d.results ?? []).map((m) => `<label class="club-pick"><input type="${mode === "one" ? "radio" : "checkbox"}" name="pick" value="${E(m.id)}" data-name="${E(m.name)}"${picked.has(m.id) ? " checked" : ""}><span class="grow"><strong>${E(m.name)}</strong><small>${E([m.team, m.phone].filter(Boolean).join(" · "))}</small></span><b>${E(N(m.available ?? 0))} <small>نقطة</small></b></label>`).join("");
  return `<form class="club-drawer-form" data-club-form="issue" novalidate>${drawerHead("إصدار قسيمة يدوية", "لمسوّقة واحدة، أو عدة مسوّقات، أو فريق كامل.", "VOUCHERS")}
    <div class="club-drawer-body"><p class="club-form-error" data-form-error role="alert" hidden></p>
    <fieldset class="club-fieldset"><legend>1. لمن؟</legend>
      <div class="club-segmented" role="radiogroup" aria-label="المستلمات">${[["one", "مسوّقة واحدة"], ["many", "عدة مسوّقات"], ["team", "فريق كامل"]].map(([v, t]) => `<label><input type="radio" name="mode" value="${v}"${mode === v ? " checked" : ""}><span>${t}</span></label>`).join("")}</div>
      ${mode === "team" ? `${select("team", "الفريق", [["", "اختاري الفريق"], ...teams], d.team, 'data-club-select="issue-team"')}<p class="club-hint" data-team-count>${d.teamState === "loading" ? "جارٍ عدّ مسوّقات الفريق…" : d.teamState === "error" ? "تعذّر جلب مسوّقات الفريق. أعيدي اختيار الفريق." : d.team ? `ستصل القسيمة إلى ${N(d.teamCount)} مسوّقة مفعّلة في الفريق.` : ""}</p>`
        : `${search("issue", d.query, "اسم المسوّقة أو رقم هاتفها", "بحث عن مسوّقة")}<div class="club-picks" data-issue-results>${d.searchState === "loading" ? '<p class="club-hint">جارٍ البحث…</p>' : d.searchState === "error" ? `<p class="club-hint">تعذّر البحث. ${act("إعادة المحاولة", "issue-search", "", "text")}</p>` : memberList || `<p class="club-hint">${d.query ? "لا مسوّقات بهذا الاسم أو الرقم. جرّبي رقم الهاتف." : "ابدئي بكتابة الاسم أو الرقم."}</p>`}</div>
        ${picked.size ? `<p class="club-picked">${icon("check-circle")}<span>${mode === "one" ? "المختارة" : `${N(picked.size)} مختارة`}: ${E([...picked.keys()].slice(0, 3).map((id) => d.names[id]).join("، "))}${picked.size > 3 ? "…" : ""}</span></p>` : ""}`}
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
  const toolbar = `<div class="club-toolbar">${resultsHead("المسوّقات في النادي", v.total)}
    <div class="club-toolbar-row">${search("members", v.query, "اسم المسوّقة أو رقم هاتفها", "بحث في المسوّقات")}
    ${select("team", "الفريق", [["", "كل الفرق"], ...teams], v.team, 'data-club-select="members-team"').replace('class="field"', 'class="field compact club-inline-field"')}</div></div>`;
  let results;
  if (v.state === "loading" && !v.rows.length) results = skeleton("members");
  else if (v.state === "error") results = errorState(v.error || "تعذّر تحميل المسوّقات.", "retry-members");
  else if (!v.rows.length) results = v.query || v.team ? emptyState("لا مسوّقات تطابق البحث", v.query ? `لا نتائج لـ«${v.query}». جرّبي رقم الهاتف أو جزءاً من الاسم.` : "لا مسوّقات في هذا الفريق بعد.", act("مسح البحث والتصفية", "clear-filters", "members", "secondary", "x"), "magnifying-glass")
    : emptyState("لا مسوّقات في النادي بعد", "تنضم المسوّقة إلى النادي تلقائياً حين تقبل المشرفة عضويتها.", "", "users-three");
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
    ${(d.vouchers ?? []).length ? `<section class="club-member-vouchers"><h3>قسائمها <span class="club-count">${E(N(d.vouchers.length))}</span></h3><ul class="club-rows">${d.vouchers.slice(0, 4).map((v) => `<li class="club-row"><div class="grow"><div class="club-row-status">${dot(VOUCHER_STATUS[v.status]?.[0] ?? v.status, VOUCHER_STATUS[v.status]?.[1] ?? "gray")}<small>${E(v.status === "active" ? until(v.expires_at) : shortDate(v.expires_at))}</small></div><h3><span class="club-code" dir="ltr">${E(v.code)}</span> · ${E(v.title || "قسيمة")}</h3><small class="club-meta">${E(voucherValue(v))}</small></div></li>`).join("")}</ul></section>` : ""}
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
      <div class="club-review-hero">${icon(a.points < 0 ? "warning-circle" : "plus")}<div><strong>${a.points < 0 ? "خصم" : "إضافة"} ${E(N(Math.abs(a.points)))} نقطة</strong><small>${a.points < 0 ? "من" : "إلى"} رصيد ${E(m.name ?? "")}</small></div></div>
      <dl><div><dt>الرصيد الآن</dt><dd>${E(N(p.now))}</dd></div><div><dt>الرصيد بعد التعديل</dt><dd><b>${E(N(Math.max(0, p.after)))}</b></dd></div>
      ${p.before ? `<div><dt>المستوى</dt><dd>${p.tierAfter !== p.before ? `<span class="club-tier-change">${E(p.before)} ← <b>${E(p.tierAfter)}</b></span>` : `${E(p.before)} (دون تغيير)`}</dd></div>` : ""}
      <div><dt>السبب (يصلها مع الإشعار)</dt><dd>${E(a.reason)}</dd></div>${a.points > 0 ? `<div><dt>الصلاحية</dt><dd>${a.expiresAt ? E(damascusInput(a.expiresAt).replace("T", " ")) : "صلاحية النقاط المعتادة"}</dd></div>` : ""}</dl></div>
      <p class="club-form-error" data-form-error role="alert" hidden></p></div>
      <div class="club-drawer-foot"><button type="button" class="button secondary" data-club-act="adjust-back">رجوع للتعديل</button><button type="submit" class="button ${a.points < 0 ? "danger" : "primary"}">${a.points < 0 ? "خصم" : "إضافة"} ${E(N(Math.abs(a.points)))} نقطة</button></div></form>`;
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
    <form data-programme-form="level_settings" class="club-inline-form">${field("level_days", "فترة احتساب الإنجاز بالأيام", st.settings?.level_days ?? 30, 'required type="number" min="7" max="366"')}<button type="submit" class="button secondary">حفظ فترة المستوى</button></form></section>
    ${st.tiers.length ? `<div class="club-tier-grid">${st.tiers.map((t, i) => `<form data-programme-form="tier" data-tier="${E(t.id)}" class="panel club-tier-card" style="--i:${i}"><div class="club-tier-step"><span>${E(N(i + 1))}</span><small>${i === 0 ? "مستوى البداية" : `من ${E(N(t.threshold))} نقطة`}</small></div>
      ${field("title", "اسم المستوى", t.title, "required")}${field("threshold", "صافي النقاط المطلوبة", t.threshold, `required type="number" min="0" ${t.id === 1 ? "readonly" : ""}`)}${area("benefits", "مزايا المستوى المعلنة", t.benefits, 'maxlength="600"')}
      <p class="club-form-error" data-form-error role="alert" hidden></p><button type="submit" class="button secondary">حفظ المستوى</button></form>`).join("")}</div>`
      : emptyState("لا مستويات معرّفة", "تُعرّف المستويات من الخادم عند تفعيل النادي.", "", "stack")}`;
}
export function campaignState(c, now = Date.now()) {
  if (!c.active) return ["متوقفة", "gray"];
  if (valid(c.ends_at) && Date.parse(c.ends_at) <= now) return ["انتهت", "gray"];
  if (valid(c.starts_at) && Date.parse(c.starts_at) > now) return ["مجدولة", "blue"];
  return ["جارية", "green"];
}
export function campaigns(st) {
  const head = `<div class="club-toolbar">${resultsHead("حملات نقاط المنتجات والمجموعات", st.campaigns.length, act("حملة جديدة", "new-campaign", "", "primary", "plus"))}<p class="club-hint">تُثبَّت النقاط الإضافية على بنود الطلب وقت إنشائه، ولا يتغير القديم بتعديل الحملة.</p></div>`;
  if (!st.campaigns.length) return head + emptyState("لا حملات نقاط", "أطلقي حملة تمنح نقاطاً إضافية لكل قطعة من منتج أو مجموعة خلال فترة محددة.", act("إطلاق أول حملة", "new-campaign", "", "primary", "plus"), "chart-line-up");
  return head + `<ul class="club-rows">${st.campaigns.map((c) => { const [t, tone] = campaignState(c); return `<li class="club-row${st.settled === c.id ? " is-settled" : ""}"><div class="grow"><div class="club-row-status">${dot(t, tone)}<small>${E(shortDate(c.starts_at))} – ${E(shortDate(c.ends_at))}</small></div><h3>${E(c.title)}</h3><small class="club-meta">+${E(N(c.extra_points))} نقطة لكل قطعة</small></div><div class="club-row-actions">${act("تعديل", "edit-campaign", c.id, "secondary", "pencil-simple")}</div></li>`; }).join("")}</ul>`;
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
export function goals(st) {
  if (st.wizard) return `<section class="panel club-panel goal-wizard-block"><div class="club-panel-head"><div><h2>${E(st.wizardGoal?.title ? "تعديل الهدف" : "هدف جديد")}</h2></div></div><div class="goal-wizard-host" data-goal-wizard-host></div></section>`;
  const vm = st.programme?.voucher_metrics, rows = (list, row, none) => (list.length ? list.map(row).join("") : `<p class="club-quiet">${E(none)}</p>`);
  return `<section class="panel club-panel goal-rows"><div class="club-panel-head"><div><h2>أهداف المبيعات</h2><p>معالج من خمس خطوات يحاكي النتيجة على الطلبات المسلّمة قبل النشر.</p></div><button type="button" class="button primary" data-new-programme="goal">${icon("target")}<span>هدف جديد</span></button></div>
    ${rows(st.goals, (g) => `<div class="list-row"><div class="grow"><strong>${E(g.title)}</strong><small>${E(N(g.target))} · ${E(METRICS[g.metric ?? "units"]?.[0] ?? "")} · حتى ${E(damascusInput(g.ends_at).replace("T", " "))}</small>${g.voucher_kind ? `<small class="goal-voucher-note">${E(voucherLabel(g))}</small>` : ""}</div>${badge(g.active ? "منشور" : "مسودة", g.active ? "green" : "gray")}<button class="button secondary" type="button" data-goal-edit="${E(g.id)}">تعديل</button></div>`, "لا أهداف بعد. أنشئي هدفاً بقسيمة أو جائزة وسترين تكلفته قبل نشره.")}</section>
    ${vm ? `<section class="panel club-panel goal-rows"><div class="club-panel-head"><div><h2>قسائم الأهداف</h2><p>آخر ما صدر. الإدارة الكاملة في «القسائم».</p></div>${act("كل القسائم", "go", "vouchers", "text", "arrow-left")}</div><div class="goal-sim-tiles compact">${[["issued", "صدرت"], ["active", "فعّالة"], ["used", "استُخدمت"], ["expired", "انتهت"]].map(([k, t]) => `<div><small>${E(t)}</small><strong>${E(N(vm[k] ?? 0))}</strong></div>`).join("")}<div><small>أُضيف إلى الأرصدة</small><strong>${E(money(vm.credited ?? 0))}</strong></div></div>
      ${rows((st.programme.vouchers ?? []).slice(0, 8), (v) => `<div class="list-row"><div class="grow"><strong>${E(v.code)} · ${E(v.marketer)}</strong><small>${E(v.title)} · ${v.status === "used" ? `أُضيف ${E(money(v.amount))}${v.order_no ? ` · طلب #${E(v.order_no)}` : ""}` : `حتى ${E(damascusInput(v.expires_at).replace("T", " "))}`}</small></div>${badge(VOUCHER_STATUS[v.status]?.[0] ?? v.status, VOUCHER_STATUS[v.status]?.[1] ?? "gray")}</div>`, "لم تصدر قسائم أهداف بعد.")}</section>` : ""}
    <section class="panel club-panel goal-rows"><div class="club-panel-head"><div><h2>تقدم المشاركات</h2><p>الأهداف الجارية وما انتهى خلال أسبوعين.</p></div></div>${rows(st.programme?.goal_results ?? [], (r) => `<div class="list-row"><div class="grow"><strong>${E(r.title)} · ${E(r.marketer)}</strong><small>${E(N(r.progress))} / ${E(N(r.target))} · ${r.eligible === false ? "لم تبلغ حد المشاركة" : "مشاركة مؤهلة"}</small></div><div class="club-bar small" aria-hidden="true"><i style="--p:${Math.min(1, Number(r.progress) / Math.max(1, Number(r.target)))}"></i></div></div>`, "لا مشاركات في أهداف جارية.")}</section>`;
}
export function cards(st) {
  const counts = st.programme?.cards ?? [];
  return `<section class="panel club-panel"><div class="club-panel-head"><div><h2>أداء إعلانات الرئيسية</h2><p>مرات الفتح والنقر لكل إعلان في تطبيق المسوّقة.</p></div><button type="button" class="button secondary" data-action="marketer-home-cards">${icon("image")}<span>إدارة الإعلانات</span></button></div>
    ${st.cards.length ? `<ul class="club-rows flat">${st.cards.map((c) => { const n = counts.find((x) => x.card_id === c.id); return `<li class="club-row"><div class="grow"><h3>${E(c.name)}</h3><small class="club-meta">${E(damascusInput(c.starts_at).replace("T", " ") || "دون بداية محددة")} · ${E(damascusInput(c.ends_at).replace("T", " ") || "دون نهاية محددة")}</small></div><b class="club-row-figure">${E(N(n?.opens ?? 0))}<small>فتح</small></b><b class="club-row-figure">${E(N(n?.clicks ?? 0))}<small>نقرة</small></b></li>`; }).join("")}</ul>` : `<p class="club-quiet">لا إعلانات بعد.</p>`}</section>`;
}
export function devices(st) {
  const list = (st.programme?.devices ?? []).filter((d) => !st.deviceFilter || (st.deviceFilter === "manual" ? d.version === "1.1.0" : !d.version));
  return `<section class="panel club-panel"><div class="club-panel-head"><div><h2>آخر بلاغ لكل جهاز</h2><p>إصدار تطبيق المسوّقة على كل جهاز.</p></div>${select("device_filter", "تصفية الأجهزة", [["", "كل الأجهزة"], ["manual", "يحتاج تثبيتاً يدوياً"], ["unknown", "الإصدار غير معروف"]], st.deviceFilter, 'data-club-select="devices"').replace('class="field"', 'class="field compact club-inline-field"')}</div>
    ${list.length ? `<ul class="club-rows flat">${list.map((d) => `<li class="club-row"><div class="grow"><h3>${E(d.marketer)}</h3><small class="club-meta">${d.seen_at ? E(damascusInput(d.seen_at).replace("T", " ")) : "لم يصل بلاغ بعد"}</small></div><span class="club-meta" dir="ltr">${d.version ? E(d.version) + " · " + E(d.build) : "الإصدار غير معروف"}</span></li>`).join("")}</ul>` : `<p class="club-quiet">لا أجهزة في هذا العرض.</p>`}</section>`;
}
