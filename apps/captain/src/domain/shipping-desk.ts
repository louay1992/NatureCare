// The shipping officer's desk (owner's approved design, 30 December 2026): what each parcel needs from him, in one word;
// what he can do from his place (calls), what he does in one visit to each company, what waits for a payment, what walks
// alone at the companies and what has ended. One line of the row says what to do and one small line says why. Pure, so it
// is tested without a screen; the stages, the moves and the due dates stay those of ./shipping.
import type { Order } from "./types.ts";
import type { AreaName } from "./operations34.ts";
import { ORDERS, countAr, type CountForms } from "./arabic.ts";
import { companyStages, isShipping, sectionOfOrder, shippingAmounts, shippingOps, type ShippingDueMap, type ShippingSectionKey } from "./shipping.ts";
import { applySectionFilter, sectionFilterOptions, type FilterOption } from "./shipping-filters.ts";

export const PARCELS: CountForms = { one: "طرد واحد", two: "طردان", few: "طرود", many: "طرداً" };
/** After a verb: «سلّم طردين». */
const parcelsAfter: CountForms = { one: "طرداً", two: "طردين", few: "طرود", many: "طرداً" };
export const DAYS: CountForms = { one: "يوم", two: "يومين", few: "أيام", many: "يوماً" };

export type DeskContext = {
  due: ShippingDueMap; reminded: ReadonlySet<string>; matches: ReadonlySet<string>;
  /** Company names by id. */
  companies: Record<string, string>; areas: AreaName[]; provinces: { id: string; name: string }[]; now: number;
  /** What the companies still owe him (his accounts with them): the orders known so far, and how many at each company. */ unpaid?: { ids: ReadonlySet<string>; companies: Record<string, number> };
};
/** What a parcel needs from him now; null: nothing, it walks alone or has ended. */
export type Need = "confirm" | "again" | "wait" | "hand" | "rename" | "collect" | "recall" | "failed" | "remind";

/** Its customer cancelled it. A parcel that came back, or that another customer took, is closed as cancelled too, and says its own word. */
export const wasCancelled = (o: Pick<Order, "status" | "shipping_stage">) => o.status === "cancelled" && o.shipping_stage !== "return_received" && o.shipping_stage !== "reassigned";
const awaitsPayment = (o: Order) => { const a = shippingAmounts(o); return a.prepaid && !a.paid; };

/** The amount moved after he agreed to it: the server lets nothing out before he agrees to the new one. */
export const changedTotal = (o: Pick<Order, "shipping_confirmed_total"> & { total?: number }) => o.shipping_confirmed_total != null && o.total != null && Number(o.shipping_confirmed_total) !== Number(o.total);

export function needOf(o: Order, ctx: Pick<DeskContext, "due" | "reminded">): Need | null {
  const stage = o.shipping_stage;
  if (!stage || wasCancelled(o)) return null;
  // The parcel still carries the name of the customer it was taken from: nobody can receive it until that changes.
  if (o.receipt_update_pending && (companyStages.includes(stage) || stage === "return_started")) return "rename";
  if (stage === "awaiting_confirmation") return "confirm";
  if (stage === "awaiting_handoff") return changedTotal(o) ? "again" : awaitsPayment(o) ? "wait" : "hand";
  if (stage === "return_started") return "collect";
  if (!companyStages.includes(stage)) return null;
  const due = ctx.due[o.id]?.state;
  if (due === "return") return "recall";
  if (stage === "delivery_failed") return "failed";
  return due === "pickup" && !ctx.reminded.has(o.id) ? "remind" : null;
}

export type DeskSort = "old" | "new" | "amount";
export const deskSorts: { key: DeskSort; label: string }[] = [
  { key: "old", label: "الأقدم أولاً" }, { key: "new", label: "الأحدث أولاً" }, { key: "amount", label: "الأعلى مبلغاً" },
];
/** `state` is one of the filters of a stage, as "section" or "section:chip" (see ./shipping-filters). */
export type DeskFilter = { sort?: DeskSort; company?: string; province?: string; area?: string; state?: string };
export type DeskGroup = { company: string; orders: Order[] };
export type DoneKey = "delivered" | "returned" | "reassigned" | "cancelled";
export type Desk = {
  calls: Order[]; visits: DeskGroup[]; waiting: Order[]; away: DeskGroup[]; done: { key: DoneKey; orders: Order[] }[];
  /** Before the filter: what the names above the list say. */
  counts: { yours: number; away: number; done: number };
};

const amountOf = (o: Order) => shippingAmounts(o).total;
const created = (o: Order) => Date.parse(o.created_at) || 0;
const moved = (o: Order) => Date.parse(o.delivered_at ?? o.status_at ?? o.created_at) || 0;
const callRank: Partial<Record<Need, number>> = { again: 0, confirm: 1, remind: 2, failed: 3 };
const visitRank: Partial<Record<Need, number>> = { collect: 0, recall: 1, hand: 2, rename: 3 };
const noCompany = "";

/** Province and area as he reads them on the row. */
export function areaOf(o: Order, ctx: Pick<DeskContext, "areas" | "provinces">): { province: string; area: string } {
  const a = o.area_id ? ctx.areas.find((x) => x.id === o.area_id) : undefined;
  return { province: a?.province || ctx.provinces.find((p) => p.id === o.province_id)?.name || o.governorate || "", area: a?.name || "" };
}

const filterContext = (ctx: DeskContext) => ({ ...ctx, reminded: new Set(ctx.reminded) });

function applyDeskFilter(orders: Order[], f: DeskFilter, ctx: DeskContext): Order[] {
  let rows = orders;
  // A choice nobody has any more (the parcels moved on) hides nothing.
  const keep = (test: (o: Order) => boolean) => { if (orders.some(test)) rows = rows.filter(test); };
  if (f.company) keep((o) => o.shipping_company_id === f.company);
  if (f.province) keep((o) => areaOf(o, ctx).province === f.province);
  if (f.area) keep((o) => o.area_id === f.area);
  if (f.state) {
    const [key, chip] = f.state.split(":") as [ShippingSectionKey, string | undefined];
    const of = (list: Order[]) => applySectionFilter(key, list.filter((o) => sectionOfOrder(o, ctx.due[o.id]) === key), { chip }, filterContext(ctx));
    if (of(orders).length) rows = of(rows);
  }
  return rows;
}

export function deskOf(all: Order[], ctx: DeskContext, filter: DeskFilter = {}): Desk {
  const orders = all.filter((o) => isShipping(o) && o.shipping_stage);
  const place = (o: Order): "calls" | "visits" | "waiting" | "away" | DoneKey => {
    if (wasCancelled(o)) return "cancelled";
    const need = needOf(o, ctx);
    if (need) return need === "wait" ? "waiting" : callRank[need] != null ? "calls" : "visits";
    return o.shipping_stage === "delivered_by_carrier" ? "delivered" : o.shipping_stage === "return_received" ? "returned" : o.shipping_stage === "reassigned" ? "reassigned" : "away";
  };
  const counts = { yours: 0, away: 0, done: 0 };
  for (const o of orders) { const p = place(o); counts[p === "away" ? "away" : ["calls", "visits", "waiting"].includes(p) ? "yours" : "done"]++; }
  const shown = applyDeskFilter(orders, filter, ctx), sort = filter.sort ?? "old";
  const days = (o: Order) => ctx.due[o.id]?.days ?? 0;
  const compare = (a: Order, b: Order) => sort === "new" ? created(b) - created(a) || b.order_no - a.order_no
    : sort === "amount" ? amountOf(b) - amountOf(a) || a.order_no - b.order_no
      : days(b) - days(a) || created(a) - created(b) || a.order_no - b.order_no;
  const ranked = (rank: Partial<Record<Need, number>>) => (a: Order, b: Order) => (rank[needOf(a, ctx)!] ?? 9) - (rank[needOf(b, ctx)!] ?? 9) || compare(a, b);
  const at = (key: ReturnType<typeof place>) => shown.filter((o) => place(o) === key);
  const byCompany = (list: Order[]): DeskGroup[] => {
    const groups = new Map<string, Order[]>();
    for (const o of list) { const k = o.shipping_company_id || noCompany; groups.set(k, [...(groups.get(k) ?? []), o]); }
    const name = (id: string) => ctx.companies[id] ?? "";
    return [...groups].map(([company, rows]) => ({ company, orders: rows }))
      .sort((a, b) => b.orders.length - a.orders.length || name(a.company).localeCompare(name(b.company), "ar") || a.company.localeCompare(b.company));
  };
  const finished = (a: Order, b: Order) => sort === "amount" ? compare(a, b) : sort === "new" || !filter.sort ? moved(b) - moved(a) || b.order_no - a.order_no : moved(a) - moved(b) || a.order_no - b.order_no;
  return {
    calls: at("calls").sort(ranked(callRank)),
    visits: byCompany(at("visits").sort(ranked(visitRank))),
    waiting: at("waiting").sort(compare),
    away: byCompany(at("away").sort(compare)),
    done: (["delivered", "returned", "reassigned", "cancelled"] as DoneKey[]).map((key) => ({ key, orders: at(key).sort(finished) })).filter((g) => g.orders.length),
    counts,
  };
}

/** The choices of the window «العرض والتصفية»: each only when it offers two or more. */
export function deskOptions(all: Order[], ctx: DeskContext, province?: string) {
  const orders = all.filter((o) => isShipping(o) && o.shipping_stage), full = filterContext(ctx);
  const provinces = new Map<string, number>();
  for (const o of orders) { const p = areaOf(o, ctx).province; if (p) provinces.set(p, (provinces.get(p) ?? 0) + 1); }
  // The areas of the province he chose; without one, a name alone would not say where it is.
  const inProvince = province ? orders.filter((o) => areaOf(o, ctx).province === province) : [];
  const { companies } = sectionFilterOptions("arrived", orders, full), { areas } = sectionFilterOptions("arrived", inProvince, full);
  const states: FilterOption[] = (["confirm", "ready", "pickup_due", "return_due", "at_company", "delivered"] as ShippingSectionKey[]).flatMap((key) =>
    sectionFilterOptions(key, orders.filter((o) => !wasCancelled(o) && sectionOfOrder(o, ctx.due[o.id]) === key), full).chips.map((c) => ({ ...c, key: key + ":" + c.key, label: stateNames[key + ":" + c.key] ?? c.label })));
  return { companies, areas, states, provinces: provinces.size > 1 ? [...provinces].map(([key, count]) => ({ key, label: key, count })).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, "ar")) : [] };
}
/** The same filters as before, each named so that it is clear outside its own part of the list. */
const stateNames: Record<string, string> = {
  "confirm:fresh": "لم تتصل به بعد", "confirm:no_answer": "لم يرد", "confirm:closed": "هاتفه مغلق", "confirm:other": "عليه ملاحظة تواصل",
  "ready:match": "له طرد مطابق", "ready:no_match": "جاهز دون مطابقة", "pickup_due:todo": "لم تذكّره اليوم", "pickup_due:done": "ذكّرته اليوم",
  "return_due:back": "في طريق الرجوع", "return_due:still": "حان استرداده", "at_company:handed": "سلّمته للشركة", "at_company:transit": "في الطريق", "at_company:notice": "إشعاره بالاسم القديم",
  "delivered:today": "استُلم اليوم", "delivered:week": "استُلم آخر 7 أيام",
};

// ---- the words of a row ----

export type RowTone = "" | "warn" | "bad" | "info" | "quiet";
export type RowWords = {
  stub: "" | "free" | "stop" | "done" | "off";
  say: { icon: string; text: string; tone: RowTone };
  why: { icon: string; text: string; tone: RowTone } | null;
};
const dayNo = (t: number) => Math.floor((t + 3 * 3_600_000) / 86_400_000); // the calendar day in Damascus
/** «اليوم», «أمس», «قبل 4 أيام». */
export function dayWord(iso: string | null | undefined, now: number): string {
  const t = Date.parse(iso || "");
  if (!Number.isFinite(t)) return "";
  const n = Math.max(0, dayNo(now) - dayNo(t));
  return n === 0 ? "اليوم" : n === 1 ? "أمس" : "قبل " + countAr(n, DAYS);
}
/** The same within a day: «قبل قليل», «قبل 3 ساعات». */
export function sinceWord(iso: string | null | undefined, now: number): string {
  const hours = Math.floor((now - Date.parse(iso || "")) / 3_600_000);
  if (!Number.isFinite(hours) || dayNo(now) !== dayNo(Date.parse(iso!))) return dayWord(iso, now);
  return hours < 1 ? "قبل قليل" : "قبل " + countAr(hours, { one: "ساعة", two: "ساعتين", few: "ساعات", many: "ساعة" });
}
const contactWord = { no_answer: "لم يرد", closed: "كان هاتفه مغلقاً", other: "تواصلت معه" } as const;

/** What to do with this parcel, and one small line why. `money` writes an amount (and hides it when he hid amounts). */
export function rowWords(o: Order, ctx: DeskContext, money: (n: number) => string): RowWords {
  const company = ctx.companies[o.shipping_company_id ?? ""] || "شركة الشحن", a = shippingAmounts(o), days = ctx.due[o.id]?.days;
  const collects = { icon: "cash", text: a.prepaid ? "دفعه الزبون للإدارة، لا تحصّل الشركة شيئاً" : "تحصّل الشركة " + money(a.due), tone: "quiet" as const };
  const since = days != null ? { icon: "clock", text: "عند الشركة منذ " + countAr(days, DAYS), tone: "quiet" as const } : null;
  const slip = o.waybill_no ? { icon: "receipt", text: "بوليصة " + o.waybill_no, tone: "quiet" as const } : null;
  const place = areaOf(o, ctx).province;
  if (wasCancelled(o)) return { stub: "off", say: { icon: "x", text: "ألغاه الزبون" + (o.captain_note ? "، " + o.captain_note.trim() : ""), tone: "quiet" }, why: null };
  switch (needOf(o, ctx)) {
    case "confirm": {
      const c = o.shipping_contact ? contactWord[o.shipping_contact] : null;
      return { stub: "", say: { icon: "phone", text: "أكّد مع الزبون " + money(a.total), tone: "" }, why: c ? { icon: "phoneoff", text: (c + " " + sinceWord(o.status_at, ctx.now)).trim(), tone: "warn" } : null };
    }
    case "again": return { stub: "stop", say: { icon: "phone", text: "أكّد المبلغ الجديد " + money(a.total), tone: "bad" }, why: { icon: "cash", text: "وافق على " + money(Number(o.shipping_confirmed_total)), tone: "quiet" } };
    case "wait": return { stub: "stop", say: { icon: "flag", text: "لا تسلّمه للشركة", tone: "bad" }, why: { icon: "wallet", text: "لم يصل دفعه " + money(a.total), tone: "quiet" } };
    case "hand": return { stub: "", say: { icon: "box", text: "سلّمه إلى " + company, tone: "" }, why: collects };
    case "rename": return { stub: "", say: { icon: "tag", text: "غيّر اسم المستلم", tone: "" }, why: slip ?? since };
    case "collect": return { stub: "free", say: { icon: "undo", text: "استلم الطرد الراجع", tone: "" }, why: slip ?? since };
    case "recall": return { stub: "free", say: { icon: "undo", text: "اطلب إرجاعه إليك", tone: "" }, why: since ?? slip };
    case "failed": return { stub: "free", say: { icon: "phone", text: "اتصل به، " + (o.captain_note?.trim() || "تعذّر تسليمه"), tone: "" }, why: since ?? slip };
    case "remind": return { stub: "free", say: { icon: "bell", text: "ذكّر الزبون باستلام طرده", tone: "" }, why: since ?? slip };
  }
  switch (o.shipping_stage) {
    case "delivered_by_carrier":
      if (ctx.unpaid?.ids.has(o.id)) return { stub: "done", say: { icon: "check", text: "لم تقبض ثمنه من الشركة", tone: "" }, why: slip };
      return { stub: "done", say: { icon: "check", text: "استلمه الزبون" + (a.prepaid ? "، ودفعه للإدارة" : ""), tone: "" }, why: null };
    case "return_received": return { stub: "off", say: { icon: "undo", text: "رجع إلى مخزونك", tone: "quiet" }, why: null };
    case "reassigned": return { stub: "off", say: { icon: "swap", text: "أُعطي طرده لزبون آخر", tone: "quiet" }, why: null };
  }
  const told = ctx.reminded.has(o.id) ? { icon: "check", text: "ذكّرته اليوم", tone: "info" as const } : null;
  const say = o.shipping_stage === "arrived" ? { icon: "pin", text: place ? "في فرع " + place + "، ينتظر الزبون" : "في فرع الشركة، ينتظر الزبون" }
    : o.shipping_stage === "in_transit" ? { icon: "truck", text: "في الطريق" + (place ? " إلى " + place : "") } : { icon: "store", text: "عند " + company };
  return { stub: "free", say: { ...say, tone: "info" }, why: told ?? slip ?? since };
}

/** What he does at one company, in one sentence: «سلّم طردين، استلم الراجع، غيّر اسم مستلم». `unpaid`: orders the company has not paid him for. */
export function visitWords(orders: Order[], ctx: Pick<DeskContext, "due" | "reminded">, unpaid = 0): string {
  const n = { hand: 0, collect: 0, recall: 0, rename: 0 };
  for (const o of orders) { const need = needOf(o, ctx); if (need && need in n) n[need as keyof typeof n]++; }
  return [
    n.hand ? "سلّم " + countAr(n.hand, parcelsAfter) : "",
    n.collect ? "استلم " + (n.collect === 1 ? "الراجع" : countAr(n.collect, parcelsAfter) + (n.collect === 2 ? " راجعين" : n.collect <= 10 ? " راجعة" : " راجعاً")) : "",
    n.recall ? "اطلب إرجاع " + (n.recall === 1 ? "طرد" : countAr(n.recall, parcelsAfter)) : "",
    n.rename ? "غيّر " + (n.rename === 1 ? "اسم مستلم" : "أسماء " + (n.rename === 2 ? "مستلمين" : n.rename + " مستلمين")) : "",
    unpaid ? "اقبض ثمن " + countAr(unpaid, { ...ORDERS, two: "طلبين" }) : "",
  ].filter(Boolean).join("، ");
}

// ---- the next step ----

export type StepAct = "call" | "confirm" | "handoff" | "payment" | "receipt" | "receive_return" | "remind" | "events" | "restore";
export type NextStep = { label: string; act: StepAct; second?: { label: string; act: StepAct } };
const events = { label: "سجّل ما حدث للطرد", act: "events" } as const;

/** The main button of a parcel, and the second way beside it. Null when nothing is left to do or the server allows no move. */
export function nextStep(o: Order, ctx: Pick<DeskContext, "due" | "reminded">): NextStep | null {
  if (wasCancelled(o) || o.shipping_stage === "return_received") return { label: "أعده إلى العمل", act: "restore" };
  const need = needOf(o, ctx), phone = !!o.customer_phone;
  if (need === "rename") return { label: "صوّر الإشعار بالاسم الجديد", act: "receipt" };
  if (!shippingOps(o).length) return null;
  switch (need) {
    case "confirm": return phone ? { label: "اتصل وأكّد مع الزبون", act: "call", second: { label: "وافق؟ سجّل موافقته", act: "confirm" } } : { label: "سجّل موافقته", act: "confirm" };
    case "again": return phone ? { label: "اتصل وأكّد المبلغ الجديد", act: "call", second: { label: "وافق على المبلغ الجديد", act: "confirm" } } : { label: "وافق على المبلغ الجديد", act: "confirm" };
    case "hand": return { label: "سلّم الطرد للشركة", act: "handoff" };
    // The server does not stop this hand-over, so it stays possible; it just does not lead.
    case "wait": return { label: "تابع دفع الزبون للإدارة", act: "payment", second: { label: "سلّم الطرد للشركة", act: "handoff" } };
    case "collect": return { label: "استلم الطرد الراجع", act: "receive_return" };
    case "recall": return { label: "رجع إليّ، أعده إلى مخزوني", act: "receive_return", second: events };
    case "remind": return phone ? { label: "ذكّر الزبون باستلامه", act: "remind", second: events } : events;
    case "failed": return phone ? { label: "اتصل بالزبون", act: "call", second: events } : events;
    default: return events;
  }
}

// ---- the page of one parcel ----

export type LeadWords = { icon: string; title: string; say: string; /** The leaf under it. */ tone: "" | "wait" | "stop" | "free" | "done" | "off" };
const dateIn = (days: number, now: number) => { const d = new Date(now + days * 86_400_000 + 3 * 3_600_000); return `${d.getUTCDate()}/${d.getUTCMonth() + 1}`; };
/** The stages that move by themselves on the server (20261202130000). */
export function autoStageWords(stage: Order["shipping_stage"]): string | null {
  if (stage === "handed_to_carrier") return "تصير «في الطريق» تلقائياً بعد 24 ساعة من التسليم للشركة، ويمكنك تسجيلها قبل ذلك.";
  if (stage === "in_transit") return "تصير «تم الوصول» تلقائياً بعد أيام الاستلام المحددة لهذه المنطقة في إعدادات الشحن، ويمكنك تسجيلها قبل ذلك.";
  return null;
}

/** What the green part of its page says: what now, and one sentence about it. */
export function leadWords(o: Order, ctx: DeskContext, money: (n: number) => string): LeadWords {
  const { say: s } = rowWords(o, ctx, money), need = needOf(o, ctx), due = ctx.due[o.id], say = (text: string, tone: LeadWords["tone"], title = s.text): LeadWords => ({ icon: s.icon, title, say: text, tone });
  if (wasCancelled(o)) return say("ألغي قبل تسليمه للشركة. قطعه بقيت في مخزونك.", "off");
  switch (need) {
    case "confirm": return say("يبدأ بعد أن يوافق الزبون على معلوماته والمبلغ.", "");
    case "again": return say("تغيّر المبلغ بعد موافقته، والشركة تحصّل الجديد. اتفق معه عليه قبل أن تسلّم الطرد.", "stop");
    case "hand": return say("الطرد معك حتى تسلّمه لموظف الشركة.", "");
    case "wait": return say("اختار الزبون الدفع المسبق بشام كاش، ولم تؤكد الإدارة وصول الدفع بعد.", "stop");
    case "rename": return say("أخذ هذا الطلب طرداً كان لزبون آخر، واسم المستلم على الإشعار ما زال القديم.", "wait");
    case "collect": return say("بدأت الشركة إرجاعه إليك. افحص قطعه حين تستلمه.", "wait");
    case "recall": return say(`مضى عليه ${countAr(due?.days ?? 0, DAYS)} عند الشركة، وانتهت مهلة استلامه.`, "wait");
    case "failed": return say("لم تستطع الشركة تسليمه. اتصل به واتفق معه، ثم سجّل ما حدث.", "wait");
    case "remind": return say(due && due.return_days > due.days ? `إن لم يستلمه الزبون حتى ${dateIn(due.return_days - due.days, ctx.now)}، تسترده من الشركة.` : "ينتظره في فرع الشركة.", "wait");
  }
  switch (o.shipping_stage) {
    case "delivered_by_carrier": return say(ctx.unpaid?.ids.has(o.id) ? "سجّل ما تقبضه من الشركة في حساب شركات الشحن." : "وصل إلى آخر الطريق، ولا شيء عليك فيه.", "done");
    case "return_received": return say("لم يستلمه الزبون، وعادت قطعه إلى مخزونك.", "off");
    case "reassigned": return say("أخذ زبون آخر هذا الطرد عند الشركة بدل أن يرجع إليك.", "off");
  }
  return say(autoStageWords(o.shipping_stage) ?? (ctx.reminded.has(o.id) ? "ذكّرته اليوم. ينتظره في فرع الشركة." : "ينتظره في فرع الشركة."), "free");
}

/** `start`: it has not begun; `now`: the last thing that happened to it. */
export type RoadPoint = { name: string; state: "start" | "done" | "now" | "next" | "bad" };
/** The five leaves of its road, and where it stands on them. A parcel nobody took turns back to his stock. */
export function roadOf(o: Pick<Order, "shipping_stage" | "shipping_confirmed_total"> & { total?: number }): RoadPoint[] {
  const stage = o.shipping_stage === "awaiting_handoff" && changedTotal(o) ? "awaiting_confirmation" : o.shipping_stage, back = stage === "return_started" || stage === "return_received", failed = stage === "delivery_failed";
  const names = back ? ["التأكيد", "الشركة", "لم يُستلم", "راجع إليك", "مخزونك"] : ["التأكيد", "الشركة", "الطريق", failed ? "تعذّر" : "الوصول", "الاستلام"];
  const past = { awaiting_confirmation: 0, awaiting_handoff: 1, handed_to_carrier: 2, in_transit: 3, arrived: 4, delivery_failed: 4, return_started: 4, delivered_by_carrier: 5, return_received: 5, reassigned: 2 }[stage ?? "awaiting_confirmation"];
  return names.map((name, i) => ({ name, state: past === 5 || i < past - 1 ? "done" : i === past - 1 ? (failed ? "bad" : "now") : past === 0 && i === 0 ? "start" : "next" }));
}

const stageNow: Record<NonNullable<Order["shipping_stage"]>, string> = {
  awaiting_confirmation: "بانتظار تأكيد الزبون", awaiting_handoff: "مؤكد، والكيس معك", handed_to_carrier: "عند الشركة", in_transit: "في الطريق", arrived: "وصل فرع الشركة", delivery_failed: "تعذّر تسليمه",
  delivered_by_carrier: "استلمه الزبون", return_started: "راجع إليك", return_received: "رجع إلى مخزونك", reassigned: "أُعطي لزبون آخر",
};
/** Where it stands, in the head of its page. */
export const stageWord = (o: Order) => (wasCancelled(o) ? "ألغاه الزبون" : stageNow[o.shipping_stage!]);

/** What he does next at the same company, while he stands there. */
export function nextAt(o: Order, all: Order[], ctx: DeskContext): { order: Order; label: string } | null {
  const words: Partial<Record<Need, string>> = { collect: "استلم الراجع", hand: "سلّم", rename: "غيّر اسم" }, rank = (x: Order) => visitRank[needOf(x, ctx)!] ?? 9;
  const [order] = all.filter((x) => x.id !== o.id && isShipping(x) && x.shipping_company_id === o.shipping_company_id && words[needOf(x, ctx)!]).sort((a, b) => rank(a) - rank(b) || a.order_no - b.order_no);
  const company = (ctx.companies[o.shipping_company_id ?? ""] || "الشركة").split(/\s+/)[0];
  return order ? { order, label: `التالي عند ${company}: ${words[needOf(order, ctx)!]} ${order.order_no}` } : null;
}

/** «ل» before a name: «لرنا», «للأمل للشحن». */
export const forName = (name: string) => (name.startsWith("ال") ? "لل" + name.slice(2) : "ل" + name);
