// The notification centre's rules, as pure functions over what the server returns (customer_notices, migration
// 20261227105000): the words of a notice (the server keeps the event and its facts, never a sentence), its place in the
// filters, the days it is listed under and where a tap leads. No React here, so node tests read it.
import { arDigits, damascusDay, plural } from "./format.ts";
import { appointmentWords, type Appointment, type StageIcon, type Tone } from "./orders.ts";
import type { Route } from "./route";

export type NoticeEvent = "on_the_way" | "missed" | "note" | "appointment" | "delivered" | "cancelled" | "returned" | "message";
export type Notice = {
  id: string; event: NoticeEvent; created_at: string; read_at: string | null;
  detail: { note?: string } & Partial<Appointment> | null;
  order_id: string | null; order_no: number | string | null; code: string | null; store: string | null;
};
/** A page of the server's list; a shorter answer is the last one. */
export const NOTICES_PAGE = 50;

export type NoticeKind = "orders" | "appointments" | "chat";
export type ReadFilter = "all" | "unread" | "read";
export const NOTICE_KINDS: Record<NoticeKind, string> = { orders: "الطلبات", appointments: "المواعيد", chat: "المحادثة" };
export const kindOfNotice = (n: Pick<Notice, "event">): NoticeKind => (n.event === "message" ? "chat" : n.event === "appointment" ? "appointments" : "orders");

export type NoticeWords = { heading: string; detail: string | null; icon: StageIcon | "note" | "chat"; tone: Tone };
export function noticeWords(n: Notice, now: Date = new Date()): NoticeWords {
  const order = n.order_no == null ? "طلبك" : `طلبك رقم ${arDigits(String(n.order_no))}`;
  switch (n.event) {
    case "on_the_way": return { heading: `${order} في الطريق إليك`, detail: "يتصل بك الكابتن قبل وصوله.", icon: "bike", tone: "info" };
    case "missed": return { heading: "لم يتمكّن الكابتن من الوصول إليك", detail: `${order}. افتحه لتخبره متى يناسبك.`, icon: "phone-missed", tone: "attention" };
    case "note": return { heading: "كتب لك الكابتن", detail: n.detail?.note ?? `ملاحظة على ${order}.`, icon: "note", tone: "info" };
    case "appointment": {
      const at = appointmentWords(n.detail?.kind ? { kind: n.detail.kind, from: n.detail.from ?? null, to: n.detail.to ?? null } : null, now);
      const sure = n.detail?.kind === "confirmed";
      return { heading: sure ? `تأكَّد موعد ${order}` : `موعد مقترح لـ${order}`, detail: at?.when ?? null, icon: sure ? "calendar-check" : "calendar-clock", tone: sure ? "done" : "attention" };
    }
    case "delivered": return { heading: `وصل ${order}`, detail: "إيصاله محفوظ في الطلب.", icon: "check", tone: "done" };
    case "cancelled": return { heading: `أُلغي ${order}`, detail: "افتحه لترى التفاصيل.", icon: "x", tone: "problem" };
    case "returned": return { heading: `أُرجع ${order}`, detail: "القطع والمبلغ في إيصاله.", icon: "undo", tone: "attention" };
    default: return { heading: n.store ? `رسالة جديدة من ${n.store}` : "رسالة جديدة", detail: "افتح المحادثة لتقرأها.", icon: "chat", tone: "info" };
  }
}

/** Where a tap leads; nothing for a notice whose order or store is no longer there (a tap only marks it read). */
export function noticeRoute(n: Notice): Route | null {
  if (n.event === "message") return n.code ? { kind: "chat", code: n.code } : null;
  return n.order_id ? { kind: "order", id: n.order_id } : null;
}

export const shownNotices = (list: Notice[], read: ReadFilter, kind: NoticeKind | null) =>
  list.filter((n) => (read === "all" || !!n.read_at === (read === "read")) && (!kind || kindOfNotice(n) === kind));

/** Newest first, one group for each day in Damascus. */
export function noticeDays(list: Notice[], now: Date = new Date()): { label: string; notices: Notice[] }[] {
  const days: { label: string; notices: Notice[] }[] = [];
  for (const n of list) {
    // «اليوم، الجمعة، ٢٥ …» is cut to its first word where it has one of its own.
    const words = damascusDay(n.created_at, now), near = /^(اليوم|أمس)،/.exec(words);
    const label = near ? near[1] : words, last = days[days.length - 1];
    if (last?.label === label) last.notices.push(n); else days.push({ label, notices: [n] });
  }
  return days;
}

/** The newest list with the older pages she loaded behind it, each notice once. */
export function joinNotices(fresh: Notice[], older: Notice[]) {
  const known = new Set(fresh.map((n) => n.id)), end = fresh[fresh.length - 1];
  // One that is newer than the fresh list's end and not in it was replaced or is gone.
  return [...fresh, ...older.filter((n) => !known.has(n.id) && (!end || n.created_at <= end.created_at))];
}

export const noticesText = (n: number) => plural(n, "إشعار واحد", "إشعاران", "إشعارات", "إشعاراً");
export const unreadText = (n: number) => (n === 0 ? "قرأت كل جديد" : n === 1 ? "إشعار واحد لم تقرأه" : n === 2 ? "إشعاران لم تقرأهما" : `${noticesText(n)} لم تقرأها`);
/** The bell's name for a screen reader. */
export const bellName = (n: number) => (n ? `الإشعارات، ${unreadText(n)}` : "الإشعارات");

export function noNotices(total: number, read: ReadFilter, kind: NoticeKind | null): { title: string; body: string; action: "shop" | "all" } {
  if (!total) return { title: "لا إشعارات بعد", body: "حين يتحرّك طلبك أو يصلك رد في المحادثة تجده هنا.", action: "shop" };
  if (read === "unread" && !kind) return { title: "قرأت كل إشعاراتك", body: "ما يصلك بعد الآن يظهر هنا أولاً.", action: "all" };
  return { title: "لا شيء بهذا الاختيار", body: kind ? `لا إشعارات ${read === "unread" ? "غير مقروءة " : read === "read" ? "مقروءة " : ""}في «${NOTICE_KINDS[kind]}».` : "لم تقرأ أي إشعار بعد.", action: "all" };
}
