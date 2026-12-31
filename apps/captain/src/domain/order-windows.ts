// The rules and words of the windows that open over one order: what a postponement or a price still lacks, when a reminder rings, what an
// edit asks him to take out of the bag. Pure, so that a window says a thing once and the button that waits says the same.
import { damascus, fieldLabels, type CaptainSettings, type Change, type PostponeReason } from "./operations34.ts";
import { amount } from "./model.ts";
import { countAr, ORDERS } from "./arabic.ts";
import type { HandoffCandidate, Order, Status } from "./types.ts";
import type { OrderReply } from "../../../../packages/naturecare-ui/src/orderConfirmation";

/** The one thing that is missing, where it stands in the window, and what the pale button says until it is there. */
export type Need = { at: string; say: string } | null;

export function postponeNeeds(v: { reason: PostponeReason | null; note: string; from: Date | null; to: Date | null; remind: Date | null }, now: number = Date.now()): Need {
  if (!v.reason) return { at: "reason", say: "اختر السبب" };
  if (v.reason === "other" && !v.note.trim()) return { at: "note", say: "اكتب السبب" };
  if (!v.from || !v.to) return { at: "slot", say: "اختر موعد التوصيل" };
  if (v.from.getTime() <= now) return { at: "slot", say: "فات هذا الموعد، اختر موعداً لاحقاً" };
  if (!v.remind) return { at: "remind", say: "اختر موعد التذكير" };
  if (v.remind.getTime() <= now) return { at: "remind", say: "اختر تذكيراً لم يفت وقته" };
  if (v.remind.getTime() > v.from.getTime()) return { at: "remind", say: "اختر تذكيراً يسبق الموعد" };
  return null;
}
/** His working hours never refuse a reminder he chose; the window only tells him that it is outside them. */
export function offHours(at: Date, settings: Pick<CaptainSettings, "work_start" | "work_end">) {
  if (!settings.work_start || !settings.work_end) return false;
  const p = damascus(at), minutes = (hm: string) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3)), now = p.h * 60 + p.min;
  return now < minutes(settings.work_start) || now > minutes(settings.work_end);
}
/** Minutes count from the moment the result is saved; a time he chose is that time. */
export type Reminder = number | string;
export const reminderMoment = (reminder: Reminder, now: number = Date.now()) => new Date(typeof reminder === "number" ? now + reminder * 60_000 : reminder);

export type ResultKey = "no_answer" | "address_closed" | "closed" | "other" | "cancelled";
/** What can have happened, in the words of the window. The order's own name for the state stays what it is elsewhere. */
export const results: Record<ResultKey, { status: Status; title: string; note: string; icon: string; short: string }> = {
  no_answer: { status: "no_answer", title: "لم يرد على الاتصال", note: "اتصلت ولم يجب", icon: "phoneoff", short: "لم يرد" },
  address_closed: { status: "no_answer", title: "العنوان مغلق", note: "وصلت ولم أجد من يستلم", icon: "door", short: "العنوان مغلق" },
  closed: { status: "closed", title: "هاتفه مغلق", note: "مغلق أو خارج التغطية", icon: "lock", short: "هاتفه مغلق" },
  other: { status: "other", title: "سبب آخر يؤخره", note: "تكتبه في الملاحظة", icon: "note", short: "سبب آخر" },
  cancelled: { status: "cancelled", title: "إلغاء الطلب", note: "يخرج من جولتك، والسبب مطلوب", icon: "xc", short: "ملغى" },
};
export function statusSaved(no: number | string, status: Status, attempt?: "address_closed" | null) {
  if (status === "other") return `حُفظ سبب تأخّر الطلب ${no}`;
  const key = status === "no_answer" && attempt === "address_closed" ? "address_closed" : status;
  return key in results ? `سُجّل «${results[key as ResultKey].short}» للطلب ${no}` : "تم حفظ الحالة";
}

/** What a call can have come to. Each answer opens the window where it is written, or does the one thing it names. */
export type CallAnswer = "settle" | "ack" | "start" | "plan" | "kept" | "resume" | "missed" | "no_answer" | "closed" | "postpone" | "remind";
export function callAnswers(o: Pick<Order, "status">, it: { reply?: OrderReply; postpone?: { deliver_from?: string | null }; /** The server keeps his follow-ups. */ canPlan: boolean; now?: number }): CallAnswer[] {
  const r = it.reply, stopped = !!r && (r.review || r.approval === "dispute" || r.approval === "unknown"), when = Date.parse(it.postpone?.deliver_from ?? "");
  if (it.postpone && !stopped) return [...(when > (it.now ?? Date.now()) ? ["kept" as const] : []), "resume", "postpone", "missed"];
  return [
    ...(r?.approval === "dispute" && !r.review && r.can_settle !== false ? ["settle" as const] : []),
    ...(r?.readiness === "call" && !r.ready_seen ? ["ack" as const] : []),
    o.status === "assigned" ? "start" : "plan", "no_answer", "closed",
    ...(it.canPlan ? ["postpone" as const, "remind" as const] : []),
  ];
}

type Item = { product_id?: string; name?: string; qty: number };
const list = (v: unknown): Item[] | null => (Array.isArray(v) ? v.filter((i) => i && typeof i === "object" && Number.isFinite(Number((i as Item).qty))) as Item[] : null);
/** Pieces to take out of his bag and pieces to put in, from the items before and after an edit. */
export function bagWork(before: unknown, after: unknown): { out: { name: string; qty: number }[]; in: { name: string; qty: number }[] } {
  const was = list(before), is = list(after), work = { out: [] as { name: string; qty: number }[], in: [] as { name: string; qty: number }[] };
  if (!was || !is) return work;
  const sum = new Map<string, { name: string; qty: number }>();
  const add = (i: Item, sign: 1 | -1) => { const key = i.product_id ?? i.name ?? "", e = sum.get(key) ?? { name: i.name || "منتج", qty: 0 }; e.qty += sign * Number(i.qty); if (i.name) e.name = i.name; sum.set(key, e); };
  was.forEach((i) => add(i, -1));
  is.forEach((i) => add(i, 1));
  for (const { name, qty } of sum.values()) if (qty) (qty < 0 ? work.out : work.in).push({ name, qty: Math.abs(qty) });
  return work;
}
export type Revision = { revision: number; actor_kind: string; actor_name: string; reason?: string | null; changes: Change[]; at: string };
const actors: Record<string, [name: string, verb: string]> = { admin: ["الإدارة", "عدّلت"], marketer: ["المسوّقة", "عدّلت"], captain: ["أنت", "عدّلت"] };
export const actorOf = (kind: string) => actors[kind]?.[0] ?? "النظام";
function show(v: unknown, money: (n: number) => string): string {
  if (v === null || v === undefined || v === "") return "لا شيء";
  if (typeof v === "number") return money(v);
  const items = list(v);
  return items ? items.map((i) => `${i.name || "منتج"} ×${i.qty}`).join("، ") || "لا شيء" : String(v);
}
/** What changed since he last looked: each field from what he knew to what stands now, who did it, why, and the work it leaves in his hands. */
export function revisionFacts(data: { revision: number; seen: number | null; revisions: Revision[] }, money: (n: number) => string) {
  const unread = data.revisions.filter((r) => r.revision > (data.seen ?? 0)), merged = new Map<string, Change>();
  for (const r of [...unread].reverse()) for (const c of r.changes) merged.set(c.field, { field: c.field, before: merged.has(c.field) ? merged.get(c.field)!.before : c.before, after: c.after });
  const items = merged.get("items"), last = unread[0], kinds = new Set(unread.map((r) => r.actor_kind));
  const who = last && kinds.size === 1 ? actors[last.actor_kind] : undefined;
  return {
    fresh: data.revision > (data.seen ?? 0), at: last?.at ?? null, by: who ? `${who[0]} ${who[1]} الطلب` : "تغيّر الطلب",
    reasons: [...new Set(unread.map((r) => r.reason?.trim()).filter((x): x is string => !!x))],
    facts: [...merged.values()].map((c) => ({ field: c.field, label: fieldLabels[c.field] || c.field, before: show(c.before, money), after: show(c.after, money) })),
    bag: items ? bagWork(items.before, items.after) : { out: [], in: [] },
  };
}

/** The same refusals as before, in the same order for each of the two ways, said on the button that waits. */
export function priceNeeds(v: { mode: "request" | "direct"; total: string; now: number; marketer: boolean; reason: string; changed: number; bad: boolean }): Need {
  if (v.mode === "direct") {
    if (v.bad) return { at: "prices", say: "اكتب السعر بالأرقام" };
    if (!v.changed) return { at: "prices", say: "لم تغيّر أي سعر" };
  } else {
    const asked = amount(v.total);
    if (asked === null) return { at: "total", say: "اكتب الإجمالي المطلوب" };
    if (v.marketer && asked >= v.now) return { at: "total", say: "يمكن طلب تخفيض الإجمالي فقط بعد مراجعة الإدارة" };
  }
  return v.reason.trim() ? null : { at: "reason", say: "اكتب السبب" };
}
export function askedPrice(asked: number | null, now: number, money: (n: number) => string) {
  if (asked === null) return "";
  const gap = Math.round((asked - now) * 100) / 100;
  return gap === 0 ? "الإجمالي نفسه" : `${gap < 0 ? "أقل" : "أكثر"} من الآن بـ ${money(Math.abs(gap))}`;
}

/** One reviewed change of the products in a few words: «1 ← 2», «يُزال», «جديد ×2». */
export function changeSays({ key, before, after }: { key: string; before: string; after: string }) {
  const n = (words: string) => words.replace(/^.*×\s*/, "");
  if (key === "gifts") return after;
  if (after === "أُزيل") return Number(n(before)) > 1 ? "تُزال كلها" : "يُزال";
  return after.startsWith("جديد") ? `جديد ×${n(after)}` : `${n(before)} ← ${n(after)}`;
}
/** Under the name of a captain he may hand an order to: what makes him the right one, then how much he carries. */
export function candidateNote(c: HandoffCandidate) {
  return [c.covers_area && "يغطي منطقة الطلب", c.same_warehouse ? "مستودعك نفسه" : c.warehouse && (/^مستودع/.test(c.warehouse) ? c.warehouse : `مستودع ${c.warehouse}`), c.open_orders ? `${countAr(c.open_orders, ORDERS)} معه الآن` : "لا طلبات معه الآن"].filter(Boolean).join("، ");
}
