// The page of one parcel, without a screen: what can have happened to it, what a step still waits for, and the words to its customer.
import { changedTotal, forName } from "./shipping-desk.ts";
import { atCompanyStages, latinDigits, normalizeWaybill, parseLoss, shippingAmounts, shippingOps, waybillOk, whatsappNoticeLink, type ShippingOp, type StepFields } from "./shipping.ts";
import type { Order } from "./types";

export type EventTone = "plain" | "good" | "warn" | "bad";
export type ParcelEvent = { op: ShippingOp; title: string; note?: string; icon: string; tone: EventTone };

/** «ماذا حدث؟»: one row for every step the server allows now. `matched`: an order wants the same products (or a parcel of them stands at the company). */
export function eventsOf(o: Order, matched: boolean): ParcelEvent[] {
  const allowed = shippingOps(o), stage = o.shipping_stage, there = atCompanyStages.includes(stage!), { prepaid } = shippingAmounts(o);
  const rows: (ParcelEvent | false)[] = [
    { op: "confirm", title: "وافق على المعلومات والمبلغ", note: "تصير جاهزة لتسليم الشركة", icon: "check", tone: "good" },
    { op: "contact_no_answer", title: "لم يرد", icon: "phoneoff", tone: "warn" },
    { op: "contact_closed", title: "هاتفه مغلق", icon: "lock", tone: "warn" },
    { op: "contact_other", title: "ملاحظة أخرى", note: "اتفقتما على شيء، أو طلب وقتاً", icon: "note", tone: "warn" },
    { op: "handoff", title: "سلّمته لموظف الشركة", note: "صورة الإشعار ورقم البوليصة", icon: "truck", tone: "good" },
    stage === "return_started" && { op: "receive_return", title: "استلمت الطرد الراجع", note: "تعود قطعه إلى مخزونك", icon: "unpack", tone: "good" },
    { op: "deliver", title: "استلمه الزبون من الشركة", note: prepaid ? "دفعه للإدارة مسبقاً" : "يدخل ثمن المنتجات رصيد الشحن", icon: "checkc", tone: "good" },
    stage !== "in_transit" && { op: "in_transit", title: "في الطريق", note: stage === "handed_to_carrier" ? "يُسجَّل وحده بعد 24 ساعة" : "عاد إلى الطريق نحو الزبون", icon: "truck", tone: "plain" },
    stage !== "arrived" && { op: "arrived", title: "وصل إلى فرع الزبون", note: stage === "delivery_failed" ? "ينتظره هناك من جديد" : "يُسجَّل وحده في موعد منطقته", icon: "store", tone: "plain" },
    { op: "delivery_failed", title: stage === "delivery_failed" ? "تعذّر تسليمه مرة أخرى" : "تعذّر تسليمه", note: "الزبون رفض أو لم يحضر", icon: "unavailable", tone: "warn" },
    matched && { op: "reassign", title: there ? "أعطه لزبون آخر" : "أعطه طرداً عند الشركة", note: "استبدال المستلم، بالمنتجات نفسها", icon: "tag", tone: "plain" },
    { op: "start_return", title: "بدأت الشركة إرجاعه", note: "تستلمه منها حين يصل", icon: "undo", tone: "warn" },
    stage !== "return_started" && { op: "receive_return", title: "رجع إليّ وهو معي الآن", note: "تعود قطعه إلى مخزونك", icon: "unpack", tone: "plain" },
    { op: "reopen", title: "يحتاج تأكيداً من جديد", note: "يعود إلى «أكّد مع الزبون»، والسبب مطلوب", icon: "undo", tone: "warn" },
    { op: "cancel_by_customer", title: "ألغى الزبون الطلب", note: "قبل التسليم للشركة، والسبب مطلوب", icon: "xc", tone: "bad" },
  ];
  return rows.filter((r): r is ParcelEvent => !!r && allowed.includes(r.op));
}

/** The first thing a step still waits for, in the words beside its button; null: it can be saved. `paid`: whether he paid the company for a return. */
export function stepLeft(op: ShippingOp, f: StepFields & { paid?: boolean | null }): string | null {
  switch (op) {
    case "handoff": return f.receiptId === null ? "صوّر إشعار الشركة أولاً" : !f.waybill.trim() ? "اكتب رقم البوليصة" : waybillOk(f.waybill) ? null : "رقم البوليصة 3 خانات على الأقل";
    case "receive_return":
      if (f.paid == null) return "قل هل دفعت للشركة مقابل الإرجاع";
      return !f.paid ? null : !f.loss.trim() || parseLoss(f.loss) === 0 ? "اكتب المبلغ الذي دفعته" : parseLoss(f.loss) === null ? "صحّح المبلغ الذي دفعته" : null;
    case "delivery_failed": case "cancel_by_customer": return f.note.trim() ? null : "اختر السبب أو اكتبه";
    case "contact_other": return f.note.trim() ? null : "اكتب ما جرى معه";
    case "reopen": return f.note.trim() ? null : "اكتب لماذا تعيد التأكيد";
    case "confirm": return f.infoOk && f.amountOk ? null : "علّم على الاثنين بعد أن يوافق";
  }
  return null;
}
/** The fee of a return as he types it: digits only, in Latin. */
export const feeText = (value: string) => latinDigits(value.replace(/ل\.?\s*س\.?|[٬،,\s]/g, "")).replace(/[^\d.]/g, "").slice(0, 13);

export type ParcelMessage = { key: "confirm" | "failed" | "notice" | "remind" | "free"; label: string; text: string };
export type MessageOptions = {
  company?: string; trackingTemplate?: string | null; /** His own reminder text, empty for the usual one. */ template: string; days?: number;
  /** Null when he hides amounts on this phone. */ amount: string | null; place?: string;
};
const textOf = (url: string | null) => (url ? decodeURIComponent(url.split("?text=")[1] ?? "") : "");

/** The messages he can start from; the first one fits where the parcel stands. */
export function messagesOf(o: Order, x: MessageOptions): ParcelMessage[] {
  // The words of the two standing messages come from the one place that has always written them; the number does not matter here.
  const written = (purpose: "notice" | "pickup_reminder") => textOf(whatsappNoticeLink({ ...o, customer_phone: "0900000000" }, null, { company: x.company || null, trackingTemplate: x.trackingTemplate, purpose, template: x.template, days: x.days }));
  const hello = `السلام عليكم ${o.customer_name}، `, free: ParcelMessage = { key: "free", label: "نص آخر", text: `${hello}بخصوص طلبك رقم ${o.order_no}: ` };
  if (!o.waybill_no) {
    const { prepaid } = shippingAmounts(o), company = x.company || "شركة الشحن";
    const pays = x.amount ? `المبلغ ${x.amount}، ${prepaid ? "تدفعه للإدارة بشام كاش قبل الشحن" : "تدفعه لشركة الشحن عند الاستلام"}. ` : "";
    return [{ key: "confirm", label: "تأكيد الطلب", text: `${hello}طلبك رقم ${o.order_no} من NatureCare يُشحن${x.place ? " إلى " + x.place : ""} مع ${company}، وتستلمه من فرعها.\n${pays}هل المعلومات صحيحة؟` }, free];
  }
  const failed: ParcelMessage = { key: "failed", label: "تعذّر تسليمه", text: `${hello}تعذّر تسليم طردك رقم ${o.order_no}${x.company ? " في فرع " + x.company : ""}. هل ما زلت تريده؟` };
  return [
    ...(o.shipping_stage === "delivery_failed" ? [failed] : []),
    { key: "notice", label: "البوليصة", text: written("notice") },
    ...(atCompanyStages.includes(o.shipping_stage!) && o.shipping_stage !== "return_started" ? [{ key: "remind" as const, label: "تذكير بالاستلام", text: written("pickup_reminder") }] : []),
    free,
  ];
}

// ---- a step that was sent ----

const landsOn: Partial<Record<ShippingOp, (o: Order) => boolean>> = {
  contact_no_answer: (o) => o.status === "no_answer", contact_closed: (o) => o.status === "closed", contact_other: (o) => o.status === "other",
  confirm: (o) => o.shipping_stage !== "awaiting_confirmation", cancel_by_customer: (o) => o.status === "cancelled", reopen: (o) => o.shipping_stage === "awaiting_confirmation",
  handoff: (o) => o.shipping_stage !== "awaiting_handoff" && !!o.waybill_no, in_transit: (o) => o.shipping_stage === "in_transit", arrived: (o) => o.shipping_stage === "arrived",
  reassign: (o) => !!o.waybill_no && o.status === "in_delivery", delivery_failed: (o) => o.shipping_stage === "delivery_failed", deliver: (o) => o.shipping_stage === "delivered_by_carrier", start_return: (o) => o.shipping_stage === "return_started", receive_return: (o) => o.shipping_stage === "return_received",
};
/** Its answer never came: whether the order, read again, shows that the step was written. The same outcome twice differs only in its time or its words. */
export function stepLanded(op: ShippingOp, before: Order, after: Order): boolean {
  const there = landsOn[op];
  if (!there?.(after)) return false;
  return !there(before) || before.status_at !== after.status_at || before.captain_note !== after.captain_note;
}

export type HandOverBlock = { /** What he does first. */ act: "payment" | "confirm"; title: string; say: string; keep: string; label: string };
/** Why the server would refuse this hand-over now; null: it can be given. */
export function handOverBlock(o: Order, money: (n: number) => string): HandOverBlock | null {
  const a = shippingAmounts(o);
  if (a.prepaid && !a.paid) return { act: "payment", title: "لم يصل دفع الزبون إلى الإدارة", say: `اختار شام كاش مسبقاً، والمبلغ ${money(a.total)}. إن سلّمت الطرد الآن يصل إليه دون ثمن.`, keep: "يبقى الطلب في «عليك» حتى ينتهي هذا، ثم تسلّمه للشركة.", label: "تابع دفع الزبون" };
  if (changedTotal(o)) return { act: "confirm", title: "تغيّر المبلغ بعد موافقته", say: `وافق على ${money(Number(o.shipping_confirmed_total))} وصار ${money(a.total)}. تحصّل الشركة الجديد، فأكّده معه أولاً.`, keep: "لا يُسلَّم للشركة قبل أن يوافق الزبون على المبلغ الجديد.", label: "سجّل موافقته على المبلغ الجديد" };
  return null;
}

/** The green part of the page right after a step that changes where the parcel is for him; null: the page itself says it already. */
export function didWords(op: ShippingOp, o: Order, x: { company: string; amount: string; clock: string }): { icon: string; title: string; say: string } | null {
  const first = o.customer_name.trim().split(/\s+/)[0], { prepaid } = shippingAmounts(o);
  switch (op) {
    case "handoff": return { icon: "check", title: "استلمته " + x.company, say: `البوليصة ${o.waybill_no ?? ""}، ${x.clock}. لم يدخل رصيد الشحن شيء بعد.` };
    case "deliver": return { icon: "check", title: `استلم ${first} طرده`, say: prepaid ? "دفعه للإدارة، فلم يدخل رصيد الشحن شيء." : "دفع للشركة، وبقي أن تقبض منها." };
    case "receive_return": return { icon: "check", title: "عادت القطع إلى مخزونك", say: "لم يستلمه الزبون، وانتهى طريق هذا الطرد." };
    case "reassign": return { icon: "tag", title: "الطرد صار للطلب " + o.order_no, say: "بقي عملان عند الشركة، وهما محفوظان في «عليك» حتى تنهيهما." };
    case "confirm": return { icon: "check", title: "سُجّلت موافقته على " + x.amount, say: `الخطوة التالية أن تسلّم الطرد ${forName(x.company)}.` };
  }
  return null;
}
/** One line after any other step. */
export const saidOf = (op: ShippingOp, no: number): string => ({
  contact_no_answer: "سُجّل أنه لم يرد", contact_closed: "سُجّل أن هاتفه مغلق", contact_other: "سُجّلت الملاحظة", confirm: "سُجّلت موافقته", cancel_by_customer: `أُلغي الطلب ${no}. تجده في «انتهت»`,
  reopen: "عاد إلى تأكيد الزبون", handoff: "استلمته الشركة", in_transit: "الطرد في الطريق", arrived: "سُجّل وصول الطرد", delivery_failed: "سُجّل أنه تعذّر. الطرد ما زال عند الشركة", deliver: "سُجّل استلام الزبون",
  start_return: "سُجّل بدء الإرجاع. تستلمه من الشركة حين يصل", receive_return: "عادت القطع إلى مخزونك", reassign: "صار الطرد لزبون آخر",
}[op]);

// ---- the money of one parcel ----

export type BillLine = { label: string; value: number | null; /** Instead of a figure. */ words?: string };
export type ParcelBill = {
  title: string; lines: BillLine[]; total: { label: string; value: number }; /** What becomes of the sum. */ rest?: BillLine[]; note: string;
  /** What its delivery put on his balance, when the server has said it. */ owed: number | null;
};
/** Its line in his account with the company (./carrier-accounts), once it was delivered. */
export type ParcelAccount = { fee: number | null; net: number; owed: number; paid: boolean };
/** «من يدفع ولمن»: null once the parcel has turned back, was given away or was cancelled. Nothing here is computed for the server. */
export function billOf(o: Order, x: { company: string; place: string; account?: ParcelAccount | null }): ParcelBill | null {
  const stage = o.shipping_stage, a = shippingAmounts(o), at = x.account;
  if (o.status === "cancelled" || stage === "return_started" || stage === "return_received" || stage === "reassigned") return null;
  if (stage === "delivered_by_carrier" && !a.prepaid) {
    const fee = at ? at.fee : a.collection ?? null, net = at ? at.net : a.total - (fee ?? 0), owed = at ? at.owed : o.owed_amount == null ? null : Number(o.owed_amount);
    return {
      title: "حساب هذا الطلب", lines: [{ label: "دفع الزبون للشركة", value: a.total }, { label: !at ? "رسوم تحصيلها المتوقعة" : at.paid ? "أخذت الشركة رسومها" : "تأخذ الشركة رسومها", value: fee == null ? null : -fee, words: fee == null ? "لم تُحدَّد لهذه الشركة" : undefined }],
      total: { label: at?.paid ? "دفعت لك الشركة" : "تدفع لك الشركة", value: net }, rest: owed == null ? undefined : [{ label: "منها ثمن المنتجات للإدارة", value: owed }, { label: "ويبقى لك", value: Math.round((net - owed) * 100) / 100 }],
      note: "ثمن المنتجات صار عليك للإدارة في «رصيد الشحن» حين استلم الزبون طرده.", owed,
    };
  }
  return {
    title: stage === "delivered_by_carrier" ? "حساب هذا الطلب" : "من يدفع ولمن", owed: null,
    lines: [{ label: "المنتجات", value: a.products }, { label: "أجرة الشحن" + (x.place ? " إلى " + x.place : ""), value: a.shipping },
      { label: "رسوم تحصيل " + x.company, value: a.prepaid ? null : a.collection, words: a.prepaid ? "لا رسوم مع الدفع المسبق" : a.collection == null ? "لم تُحدَّد لهذه الشركة" : undefined }],
    total: { label: !a.prepaid ? "يدفعه الزبون للشركة" : a.paid ? "دفعه الزبون للإدارة" : "يحوّله الزبون للإدارة", value: a.total },
    note: a.prepaid ? "لا تحصّل الشركة ولا أنت شيئاً، ولا يدخل رصيد الشحن شيء من هذا الطلب." : "لا تحصّل أنت شيئاً. عندما يستلم الزبون طرده تدفع لك الشركة، ويصير ثمن المنتجات عليك للإدارة في «رصيد الشحن».",
  };
}

/** The number he typed already stands on another parcel at the same company (the server refuses it too). */
export function waybillTaken(value: string, o: Order, all: Order[]): string {
  const code = normalizeWaybill(value).replace(/\s+/g, "");
  const other = code && all.find((x) => x.id !== o.id && x.shipping_company_id === o.shipping_company_id && x.shipping_stage !== "reassigned" && normalizeWaybill(x.waybill_no ?? "") === code);
  return other ? `هذا الرقم مسجّل على الطلب ${other.order_no} (${other.customer_name}) عند الشركة نفسها. راجع الوصل.` : "";
}
