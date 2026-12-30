import type { Order, ShippingStage } from "./types";
import { countAr, type CountForms } from "./arabic.ts";
import { money, phone } from "./model.ts";

/** A shipping order is delivered and paid for by a shipping company; the captain only hands it over and follows it. */
export const isShipping = (o: Pick<Order, "fulfillment_type">) => o.fulfillment_type === "shipping";

type Tone = "info" | "success" | "warning" | "danger" | "neutral";

/** Arabic label and colour meaning of each stage. */
export const shippingStages: Record<ShippingStage, { label: string; tone: Tone }> = {
  awaiting_confirmation: { label: "بانتظار التأكيد", tone: "warning" },
  awaiting_handoff: { label: "جاهزة للتسليم", tone: "info" },
  handed_to_carrier: { label: "تم التسليم للشركة", tone: "info" },
  in_transit: { label: "في الطريق", tone: "info" },
  arrived: { label: "تم الوصول", tone: "info" },
  delivery_failed: { label: "محاولة فاشلة", tone: "warning" },
  delivered_by_carrier: { label: "تم التسليم", tone: "success" },
  return_started: { label: "قيد الرجوع", tone: "warning" },
  return_received: { label: "رجعت الشحنة", tone: "neutral" },
  reassigned: { label: "حُوّلت لطلب آخر", tone: "neutral" },
};

/** Every move the officer can make on a shipping order (the server enforces the same rules). */
export type ShippingOp =
  | "contact_no_answer" | "contact_closed" | "contact_other" | "confirm" | "cancel_by_customer" | "reopen"
  | "handoff" | "in_transit" | "arrived" | "delivery_failed" | "deliver" | "start_return" | "receive_return" | "reassign";

/** Stages where the parcel is with the company (the same set the server calls at_company; status is in_delivery). */
export const companyStages: ShippingStage[] = ["handed_to_carrier", "in_transit", "arrived", "delivery_failed"];
/** Company stages plus the way back: where `reassign` may be offered (the UI asks the server for candidates first). */
export const atCompanyStages: ShippingStage[] = [...companyStages, "return_started"];
const preHandStatuses = ["assigned", "no_answer", "closed", "other"];

/** A shipping company from `api.shippingCompanies()`. */
export type ShippingCompany = { id: string; name: string; tracking_url: string | null; return_loss_bearer?: "naturecare" | "captain" };
/** The outcomes `api.shippingContact` accepts. */
export type ShippingContactOutcome = "no_answer" | "closed" | "other" | "confirmed" | "reopen" | "cancel";

/** The moves a stage allows, mirroring shipping_contact / shipping_handoff / shipping_progress / shipping_deliver /
 *  shipping_start_return / shipping_receive_return / shipping_reassign; the first one is the main action. `reassign`
 *  is only a possibility: show it when `api.shippingReassignCandidates(order)` returns rows. */
export function shippingOps(o: Pick<Order, "shipping_stage" | "status">): ShippingOp[] {
  switch (o.shipping_stage) {
    case "awaiting_confirmation":
      return preHandStatuses.includes(o.status)
        ? ["confirm", "contact_no_answer", "contact_closed", "contact_other", "cancel_by_customer"] : [];
    case "awaiting_handoff":
      if (!preHandStatuses.includes(o.status)) return [];
      // A reassign target must be exactly status assigned.
      return o.status === "assigned" ? ["handoff", "reopen", "reassign", "cancel_by_customer"] : ["handoff", "reopen", "cancel_by_customer"];
    case "handed_to_carrier":
    case "in_transit":
    case "arrived":
    case "delivery_failed":
      return o.status === "in_delivery" ? ["deliver", "in_transit", "arrived", "delivery_failed", "start_return", "receive_return", "reassign"] : [];
    case "return_started":
      return o.status === "in_delivery" ? ["receive_return", "reassign"] : [];
    default:
      return [];
  }
}

export const shippingOpLabels: Record<ShippingOp, string> = {
  contact_no_answer: "لم يرد الزبون",
  contact_closed: "هاتف الزبون مغلق",
  contact_other: "ملاحظة عن التواصل",
  confirm: "أكّد الزبون المعلومات والمبلغ",
  cancel_by_customer: "ألغى الزبون الطلب",
  reopen: "إعادة التواصل مع الزبون",
  handoff: "سلّمت الشحنة للشركة",
  in_transit: "الشحنة في الطريق",
  arrived: "الشحنة وصلت",
  delivery_failed: "محاولة تسليم فاشلة",
  deliver: "استلمها الزبون ودفع للشركة",
  start_return: "بدأ رجوع الشحنة",
  receive_return: "رجعت الشحنة إليّ",
  reassign: "حوّل الشحنة إلى طلب آخر",
};

/** The label of the card's main button for a shipping order (null: resting or no move allowed). */
export function shippingActionLabel(o: Pick<Order, "shipping_stage" | "status">): string | null {
  if (shippingOps(o).length === 0) return null;
  switch (o.shipping_stage) {
    case "awaiting_confirmation": return "تواصل وأكّد مع الزبون";
    case "awaiting_handoff": return "سلّم الشحنة للشركة";
    // From the company on, the button names the next likely step (the sheet still offers every allowed move).
    case "handed_to_carrier": return "سجّل خروجها للطريق";
    case "in_transit": return "سجّل وصول الشحنة";
    case "arrived": return "سجّل استلام الزبون";
    case "delivery_failed": return "تابع المحاولة الفاشلة";
    case "return_started": return "استلم الشحنة الراجعة";
    default: return "تفاصيل الشحنة";
  }
}

export function trackingLink(template: string | null | undefined, waybill: string | null | undefined) {
  return template && waybill ? template.replace("{waybill}", encodeURIComponent(waybill)) : null;
}

// ---- The journey bar (pure, so it is tested without a screen) ----

/** The five points of the journey bar: confirm, hand-over to the company, on the road, arrived, delivered. */
export type JourneyPoint = 0 | 1 | 2 | 3 | 4;

/** The last point a stage has reached. A failed attempt stays on the road; a return branches off the road and ends at the
 *  last point (finished); awaiting_confirmation is point 0 still in progress, awaiting_handoff has completed it. */
export function journeyPoint(stage: ShippingStage): JourneyPoint {
  switch (stage) {
    case "awaiting_confirmation":
    case "awaiting_handoff":
      return 0;
    case "handed_to_carrier":
      return 1;
    case "in_transit":
    case "delivery_failed":
    case "return_started":
      return 2;
    case "arrived":
      return 3;
    default:
      return 4; // delivered_by_carrier, return_received, reassigned
  }
}

/** The colour meaning of the journey for a stage: a failed attempt and the way back warn, delivery is success. */
export function journeyTone(stage: ShippingStage): "info" | "success" | "warning" | "neutral" {
  if (stage === "delivery_failed" || stage === "return_started") return "warning";
  if (stage === "delivered_by_carrier") return "success";
  return stage === "return_received" || stage === "reassigned" ? "neutral" : "info";
}

/** True on the way back (the bar bends into a return branch from the road point). */
export const isReturnPath = (stage: ShippingStage) => stage === "return_started" || stage === "return_received";

export const journeyLabels = ["تأكيد", "تسليم للشركة", "في الطريق", "وصل", "تم التسليم"] as const;

/** Digits typed on an Arabic or Persian keyboard become Latin ones; Arabic decimal and comma marks become a dot. */
export function latinDigits(value: string): string {
  return value
    .replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 1776))
    .replace(/[٫٬،]/g, ".");
}

/** A waybill as stored: Latin digits, upper case, trimmed. */
export const normalizeWaybill = (value: string) => latinDigits(value).trim().toUpperCase();

export const waybillOk = (value: string) => {
  const n = normalizeWaybill(value).length;
  return n >= 3 && n <= 60;
};

/** The return-loss amount typed by the captain: empty means 0; Arabic digits are accepted; at most two decimals. */
export function parseLoss(input: string): number | null {
  const raw = latinDigits(input).replace(/\s/g, "");
  if (raw === "") return 0;
  if (!/^\d{1,10}(\.\d{1,2})?$/.test(raw)) return null;
  return Number(raw);
}

/** Who bears a return loss when the captain has not chosen: the company's default, else NatureCare. */
export const defaultBearer = (company?: { return_loss_bearer?: "naturecare" | "captain" } | null): "naturecare" | "captain" =>
  company?.return_loss_bearer ?? "naturecare";

/** How each move behaves: its form, whether it ends the order's road (needs a confirm step), and what the card says. */
export const shippingOpRules: Record<ShippingOp, { form: "waybill" | "reason" | "return" | "note" | "contact" | "confirm" | "cancel" | "reassign"; final: boolean; hint: string; glyph: "truck" | "parcel" | "check" | "return" | "fail"; tone: "info" | "success" | "warning" | "danger" }> = {
  contact_no_answer: { form: "contact", final: false, hint: "اتصلت ولم يرد الزبون؛ يبقى الطلب بانتظار التأكيد", glyph: "fail", tone: "warning" },
  contact_closed: { form: "contact", final: false, hint: "هاتف الزبون مغلق؛ يبقى الطلب بانتظار التأكيد", glyph: "fail", tone: "warning" },
  contact_other: { form: "contact", final: false, hint: "اكتب ما جرى مع الزبون", glyph: "parcel", tone: "warning" },
  confirm: { form: "confirm", final: false, hint: "أكّد مع الزبون المعلومات والمبلغ معاً", glyph: "check", tone: "success" },
  cancel_by_customer: { form: "cancel", final: true, hint: "الزبون لا يريد الطلب؛ اكتب السبب", glyph: "fail", tone: "danger" },
  reopen: { form: "note", final: false, hint: "رجع الطلب إلى بانتظار التأكيد؛ اكتب السبب", glyph: "parcel", tone: "warning" },
  handoff: { form: "waybill", final: false, hint: "اكتب رقم البوليصة وصوّر إشعار الشحن", glyph: "parcel", tone: "info" },
  in_transit: { form: "note", final: false, hint: "الشحنة ما زالت عند الشركة في الطريق", glyph: "truck", tone: "info" },
  arrived: { form: "note", final: false, hint: "الشحنة وصلت إلى فرع الشركة عند الزبون", glyph: "parcel", tone: "info" },
  delivery_failed: { form: "reason", final: false, hint: "الشركة لم تسلّم الشحنة، اذكر السبب", glyph: "fail", tone: "warning" },
  deliver: { form: "note", final: true, hint: "الزبون استلم ودفع للشركة", glyph: "check", tone: "success" },
  start_return: { form: "note", final: false, hint: "الشركة بدأت إرجاع الشحنة", glyph: "return", tone: "warning" },
  receive_return: { form: "return", final: true, hint: "الشحنة وصلتك، حدّد من يتحمل الخسارة", glyph: "return", tone: "danger" },
  reassign: { form: "reassign", final: true, hint: "أعطِ الشحنة لطلب مؤكّد بالمنتجات نفسها بدل إرجاعها", glyph: "return", tone: "info" },
};

export const failureReasons = ["لا رد", "العنوان غير صحيح", "رفض الاستلام", "طلب التأجيل"] as const;

/** What the captain typed for a move. `infoOk`/`amountOk` are for `confirm`; `receiptId` is for `handoff`: pass the confirmed
 *  receipt id, or null when no photo is uploaded yet (undefined skips the photo check: legacy callers only). */
export type StepFields = { waybill: string; note: string; loss: string; infoOk?: boolean; amountOk?: boolean; receiptId?: string | null };
export type StepIssue = { field: "waybill" | "reason" | "loss" | "note" | "confirm" | "receipt"; message: string };

/** The first thing wrong with what the captain typed for a move, or null. */
export function stepIssue(op: ShippingOp, f: StepFields): StepIssue | null {
  if (op === "handoff") {
    if (!waybillOk(f.waybill)) return { field: "waybill", message: "اكتب رقم البوليصة (3 خانات على الأقل)." };
    if (f.receiptId === null) return { field: "receipt", message: "صوّر إشعار الشحن وارفعه قبل تأكيد التسليم." };
  }
  if (op === "delivery_failed" && !f.note.trim()) return { field: "reason", message: "اكتب سبب فشل المحاولة." };
  if (op === "receive_return" && parseLoss(f.loss) === null) return { field: "loss", message: "مبلغ الخسارة غير صالح." };
  if (op === "contact_other" && !f.note.trim()) return { field: "note", message: "اكتب الملاحظة." };
  if (op === "cancel_by_customer" && !f.note.trim()) return { field: "note", message: "اكتب سبب إلغاء الزبون." };
  if (op === "reopen" && !f.note.trim()) return { field: "note", message: "اكتب سبب إعادة التواصل مع الزبون." };
  if (op === "confirm" && !(f.infoOk && f.amountOk)) return { field: "confirm", message: "أكّد مع الزبون المعلومات والمبلغ معاً." };
  return null;
}

/** Why no move is offered, in a short Arabic line. */
export function noOpsReason(o: Pick<Order, "fulfillment_type" | "shipping_stage" | "status">): string {
  if (!o.shipping_stage || o.fulfillment_type !== "shipping") return "هذا الطلب ليس طلب شحن.";
  if (o.shipping_stage === "delivered_by_carrier" || o.shipping_stage === "return_received") return "الشحنة وصلت مرحلتها الأخيرة ولا خطوات بعدها.";
  if (o.shipping_stage === "reassigned") return "حُوّلت شحنة هذا الطلب إلى طلب آخر ولا خطوات بعدها.";
  if (o.shipping_stage === "awaiting_confirmation" || o.shipping_stage === "awaiting_handoff")
    return o.status === "cancelled" ? "الطلب ملغى؛ أعده من حالة الطلب أولاً." : "حالة الطلب الآن لا تسمح بتأكيد الشحنة أو تسليمها للشركة.";
  return "الطلب ليس قيد التوصيل الآن، فلا تُسجَّل خطوات الشحن عليه.";
}

// ---- The «طلبات الشحن» screen: sections and grouping (pure) ----

export type ShippingSectionKey = "confirm" | "ready" | "return_due" | "pickup_due" | "at_company" | "arrived" | "failed" | "delivered" | "returned" | "reassigned";
export type ShippingSection = { key: ShippingSectionKey; title: string; /** What the officer does with this group, in one line. */ hint: string; stages: ShippingStage[]; empty: string; tone: Tone; /** Time-driven group (server due state). */ due?: "pickup" | "return" };

/** The server's derived due state per open shipping order (captain_shipping_due): `pickup` = with the company at least
 *  pickup_days and not received; `return` = at least return_days (or stage return_started). `days` = days since hand-over. */
export type ShippingDue = { order_id: string; state: "pickup" | "return"; days: number; pickup_days: number; return_days: number };
export type ShippingDueMap = Record<string, ShippingDue>;
/** Rows of api.captainShippingDue() as a lookup by order id. */
export const dueMapOf = (rows: ShippingDue[] | null | undefined): ShippingDueMap => Object.fromEntries((rows ?? []).map((r) => [r.order_id, r]));

/** The sections in screen order. An order sits in exactly one: the due groups take company-stage orders whose due state is
 *  pickup/return (stage return_started is always «return_due»); the other sections go by stage. */
export const shippingSections: ShippingSection[] = [
  { key: "confirm", hint: "اتصل بالزبون وأكّد المعلومات والمبلغ قبل الشحن", title: "بانتظار التأكيد مع الزبون", stages: ["awaiting_confirmation"], empty: "لا طلبات بانتظار التأكيد.", tone: "warning" },
  { key: "ready", hint: "سلّمها للشركة وصوّر إشعار الشحن", title: "جاهزة للتسليم للشركة", stages: ["awaiting_handoff"], empty: "لا شحنات جاهزة للتسليم.", tone: "info" },
  { key: "return_due", hint: "تابع الشركة حتى تعيد الشحنة إليك", title: "حان موعد استردادها", stages: [...atCompanyStages], empty: "لا شحنات حان موعد استردادها من الشركة.", tone: "danger", due: "return" },
  { key: "pickup_due", hint: "ذكّر الزبون بالذهاب لاستلامها", title: "جاهزة للاستلام", stages: [...companyStages], empty: "لا شحنات جاهزة لاستلام الزبون.", tone: "warning", due: "pickup" },
  { key: "at_company", hint: "تابع حالتها حتى تصل", title: "عند الشركة / في الطريق", stages: ["handed_to_carrier", "in_transit"], empty: "لا شحنات عند الشركة.", tone: "info" },
  { key: "arrived", hint: "وصلت لفرع الشركة وتنتظر الزبون", title: "وصلت", stages: ["arrived"], empty: "لا شحنات وصلت وتنتظر الزبون.", tone: "info" },
  { key: "failed", hint: "تواصل مع الزبون أو ابدأ الرجوع", title: "تعذّر تسليمها", stages: ["delivery_failed"], empty: "لا محاولات فاشلة.", tone: "warning" },
  { key: "delivered", hint: "تنتظر تحويل المبلغ من الشركة", title: "مُسلَّمة", stages: ["delivered_by_carrier"], empty: "لا شحنات مُسلَّمة بعد.", tone: "success" },
  { key: "returned", hint: "الزبون لم يستلم وعادت الشحنة", title: "تم إرجاعها · الزبون لم يستلم", stages: ["return_received"], empty: "لا شحنات أُرجعت بعد.", tone: "neutral" },
  { key: "reassigned", hint: "أُعطيت شحنتها لطلب آخر", title: "حُوّلت لطلب آخر", stages: ["reassigned"], empty: "لا شحنات محوّلة.", tone: "neutral" },
];

const stageSection: Record<ShippingStage, ShippingSectionKey> = {
  awaiting_confirmation: "confirm", awaiting_handoff: "ready", handed_to_carrier: "at_company", in_transit: "at_company", arrived: "arrived",
  delivery_failed: "failed", delivered_by_carrier: "delivered", return_started: "return_due", return_received: "returned", reassigned: "reassigned",
};
/** The section of a stage ignoring due state (return_started is always «return_due»). */
export const sectionOfStage = (stage: ShippingStage): ShippingSectionKey => stageSection[stage];

/** The section of a shipping order; `due` is that order's entry of the due map (if any). */
export function sectionOfOrder(o: Pick<Order, "shipping_stage">, due?: Pick<ShippingDue, "state"> | null): ShippingSectionKey | null {
  const st = o.shipping_stage;
  if (!st) return null;
  if (due && companyStages.includes(st)) return due.state === "return" ? "return_due" : "pickup_due";
  return stageSection[st];
}

/** True when a shipping order belongs to the section. */
export function orderMatchesSection(o: Pick<Order, "fulfillment_type" | "shipping_stage">, key: ShippingSectionKey, due?: Pick<ShippingDue, "state"> | null): boolean {
  return o.fulfillment_type === "shipping" && sectionOfOrder(o, due) === key;
}

/** The second chip of a card in a due group (the stage chip stays): warning for pickup, danger for return. */
export function dueBadge(due: Pick<ShippingDue, "state"> | null | undefined, stage?: ShippingStage | null): { label: string; tone: "warning" | "danger" } | null {
  if (due?.state === "return" || stage === "return_started") return { label: "حان موعد استردادها", tone: "danger" };
  if (due?.state === "pickup") return { label: "حان وقت الاستلام", tone: "warning" };
  return null;
}

const stamp = (v?: string | null) => { const t = v ? Date.parse(v) : NaN; return Number.isFinite(t) ? t : 0; };
/** When the order started waiting in its current stage (best available timestamp). */
const waitingSince = (o: Order) => stamp(o.shipping_stage === "awaiting_handoff" ? o.shipping_confirmed_at ?? o.status_at ?? o.created_at : o.shipping_stage === "awaiting_confirmation" ? o.created_at : o.status_at ?? o.created_at);

export type GroupedShippingSection = ShippingSection & { orders: Order[]; count: number };
export type GroupedShipping = { sections: GroupedShippingSection[]; counts: Record<ShippingSectionKey, number>; total: number };

/** Groups shipping orders into the sections (non-shipping orders are ignored). Due groups: most overdue (days) first.
 *  Active sections: oldest waiting first, a failed attempt first. Finished sections (delivered, returned, reassigned): newest first. */
export function groupShippingOrders(orders: Order[], dueMap: ShippingDueMap = {}): GroupedShipping {
  const counts = Object.fromEntries(shippingSections.map((x) => [x.key, 0])) as Record<ShippingSectionKey, number>;
  const sections = shippingSections.map((sec) => {
    const mine = orders.filter((o) => orderMatchesSection(o, sec.key, dueMap[o.id]));
    const finished = ["delivered", "returned", "reassigned"].includes(sec.key);
    mine.sort((a, b) => {
      if (sec.due) return (dueMap[b.id]?.days ?? 0) - (dueMap[a.id]?.days ?? 0) || waitingSince(a) - waitingSince(b) || a.order_no - b.order_no;
      const fa = a.shipping_stage === "delivery_failed" ? 0 : 1, fb = b.shipping_stage === "delivery_failed" ? 0 : 1;
      if (fa !== fb) return fa - fb;
      const d = waitingSince(a) - waitingSince(b);
      return (finished ? -d : d) || a.order_no - b.order_no;
    });
    counts[sec.key] = mine.length;
    return { ...sec, orders: mine, count: mine.length };
  });
  return { sections, counts, total: sections.reduce((n, x) => n + x.count, 0) };
}

const DAY: CountForms = { one: "يوم", two: "يومين", few: "أيام", many: "يوماً" };
/** Editable pickup-reminder message; placeholders {name} {company} {waybill} {days}. Stored in the captain's preferences. */
export const defaultPickupReminderTemplate =
  "السلام عليكم {name}، شحنتك وصلت إلى شركة الشحن {company} (بوليصة {waybill}) منذ {days} أيام وتنتظر استلامك. نرجو استلامها في أقرب وقت.";

/** Fills {name} {company} {waybill} {days} in a template; unknown placeholders are left as typed, missing values become empty. The word after the
 *  days follows their number («{days} أيام» gives «يومين» and «15 يوماً»). */
export function renderTemplate(template: string, vars: Partial<Record<"name" | "company" | "waybill" | "days", string | number | null | undefined>>): string {
  const days = Number(vars.days ?? NaN);
  const counted = Number.isInteger(days) && days > 0 ? template.replace(/\{days\} (?:أيام|يوماً|يومًا|يوم)(?![\u0621-\u0652])/g, () => countAr(days, DAY)) : template;
  return counted.replace(/\{(name|company|waybill|days)\}/g, (_, k: "name" | "company" | "waybill" | "days") => String(vars[k] ?? ""));
}

/** A wa.me link to the customer's phone. Purpose "notice" (default): shipping details; purpose "pickup_reminder": the editable template (opts.template, default `defaultPickupReminderTemplate`) with opts.days.
 *  Shipping details (company, waybill, tracking link, notice photo link).
 *  Returns null when the order has no usable phone. `opts.country` is the dial code (default 963); `opts.trackingTemplate`
 *  is the company's tracking template with {waybill}. */
export function whatsappNoticeLink(
  o: Pick<Order, "customer_name" | "customer_phone" | "order_no" | "waybill_no">,
  noticeUrl?: string | null,
  opts: { company?: string | null; trackingTemplate?: string | null; country?: string; purpose?: "notice" | "pickup_reminder"; template?: string | null; days?: number } = {},
): string | null {
  const to = phone(o.customer_phone || "", opts.country ?? "963");
  if (!to) return null;
  const track = trackingLink(opts.trackingTemplate, o.waybill_no);
  if (opts.purpose === "pickup_reminder") {
    const text = renderTemplate(opts.template?.trim() ? opts.template : defaultPickupReminderTemplate, { name: o.customer_name, company: opts.company, waybill: o.waybill_no, days: opts.days });
    return "https://wa.me/" + to + "?text=" + encodeURIComponent(text + (track ? "\nرابط التتبّع: " + track : ""));
  }
  const lines = [
    `السلام عليكم ${o.customer_name}، شحنة طلبك رقم #${o.order_no} سُلّمت لشركة الشحن${opts.company ? " " + opts.company : ""}.`,
    ...(o.waybill_no ? [`رقم البوليصة: ${o.waybill_no}`] : []),
    ...(track ? [`رابط التتبّع: ${track}`] : []),
    ...(noticeUrl ? [`صورة إشعار الشحن: ${noticeUrl}`] : []),
  ];
  return "https://wa.me/" + to + "?text=" + encodeURIComponent(lines.join("\n"));
}

/** Every amount of a shipping order for its officer (20261202210000). Cash: the customer pays the company the total, the
 *  collection fee included (computed on products and shipping together). Sham Cash in advance: paid to the
 *  administration's code and confirmed by it, so the company collects nothing. */
export type ShippingAmounts = { products: number; shipping: number; collection: number | null; total: number; due: number;
  method: string; headline: string; prepaid: boolean; paid: boolean };
export function shippingAmounts(o: Pick<Order, "items_total" | "delivery_fee" | "total" | "collection_fee" | "payment_method" | "payment_status">): ShippingAmounts {
  const products = Number(o.items_total) || 0, shipping = Number(o.delivery_fee) || 0;
  const collection = o.collection_fee == null ? null : Number(o.collection_fee);
  const total = o.total == null ? products + shipping + (collection ?? 0) : Number(o.total);
  const prepaid = o.payment_method === "shamcash_prepaid", paid = o.payment_status === "paid";
  return { products, shipping, collection, total, due: prepaid ? 0 : total, prepaid, paid,
    method: prepaid ? "شام كاش مسبقاً · تؤكده الإدارة" : "نقداً لشركة الشحن عند الاستلام",
    headline: !prepaid ? "يدفعه الزبون للشركة" : paid ? "دفعه الزبون مسبقاً بشام كاش" : "بانتظار دفع الزبون المسبق بشام كاش" };
}

/** The collection-fee line of a shipping order: 0 with a reason for Sham Cash prepaid (owner, 2 December 2026: «رسوم
 *  التحصيل لطريقة الدفع شام كاش مسبقا لطلبات الشحن تساوي 0، مع إظهار هذا الأمر وتوضيحه»), none for a company without bands. */
export function collectionLine(o: Pick<Order, "collection_fee" | "payment_method">): { amount: number; note: string } | null {
  if (o.payment_method === "shamcash_prepaid") return { amount: 0, note: "لا رسوم تحصيل مع الدفع المسبق بشام كاش" };
  if (o.collection_fee == null) return null;
  return { amount: Number(o.collection_fee), note: "على قيمة المنتجات وأجرة الشحن معاً" };
}

/** A shipping order's methods in the officer's words, each with its lit note on the collection fee. */
export const shippingMethodTitles: Record<"cash" | "shamcash_cod" | "shamcash_prepaid", string> = {
  cash: "نقداً لشركة الشحن", shamcash_cod: "شام كاش عند الاستلام", shamcash_prepaid: "شام كاش مسبقاً",
};
export const shippingMethodGlow = {
  cash: { text: "تُضاف رسوم تحصيل للطلب", tone: "gold" as const },
  shamcash_prepaid: { text: "لا تُحسب رسوم تحصيل للطلب", tone: "success" as const },
};

/** What the server says a change of method would do (captain_payment_method_quote, 20261202220000). */
export type MethodQuote = { method: string; shipping: boolean; collection_before: number | null; collection_after: number | null;
  total_before: number; total_after: number; reconfirm: boolean };
export type MethodChange = { fee: "added" | "removed" | "changed" | null; headline: string; confirm: string; done: string;
  rows: [string, string, string][]; reconfirm: string | null };
/** The officer's confirmation of a change of method: the fee it adds or removes and the total it leaves. */
export function methodChange(q: MethodQuote, currency?: string): MethodChange {
  const before = Number(q.collection_before) || 0, after = Number(q.collection_after) || 0;
  const fee = before === after ? null : before === 0 ? "added" : after === 0 ? "removed" : "changed";
  const m = (n: number) => money(n, currency);
  const told = "أُبلغت المسوّقة والإدارة";
  const rows: [string, string, string][] = fee ? [["رسوم التحصيل", m(before), m(after)], ["الإجمالي", m(Number(q.total_before)), m(Number(q.total_after))]] : [];
  return {
    fee, rows,
    headline: fee === "added" ? "تُضاف رسوم تحصيل بقيمة " + m(after)
      : fee === "removed" ? "تُلغى رسوم التحصيل (" + m(before) + "): الدفع المسبق بشام كاش بلا رسوم تحصيل"
      : fee === "changed" ? "تتغيّر رسوم التحصيل من " + m(before) + " إلى " + m(after)
      : "لا تتغيّر رسوم التحصيل ولا الإجمالي",
    confirm: fee === "added" ? "تأكيد التغيير وإضافة " + m(after) : fee === "removed" ? "تأكيد التغيير وإلغاء الرسوم" : "تأكيد التغيير",
    done: fee === "added" ? "تغيّرت طريقة الدفع وأُضيفت رسوم تحصيل " + m(after) + "؛ " + told
      : fee === "removed" ? "تغيّرت طريقة الدفع وأُلغيت رسوم التحصيل؛ " + told
      : fee === "changed" ? "تغيّرت طريقة الدفع ورسوم التحصيل؛ " + told
      : "تغيّرت طريقة الدفع وأُبلغت الإدارة والمسوّقة",
    reconfirm: q.reconfirm ? "يعود الطلب لخطوة تأكيد الزبون: أكّد معه الإجمالي الجديد " + m(Number(q.total_after)) + " قبل تسليم الشحنة." : null,
  };
}
