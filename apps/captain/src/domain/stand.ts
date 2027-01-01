// How one order stands for the captain, in the words of the approved design: what he takes there, what stops him, what he does next, and what
// else he must know before he goes up. The round's page, the lists, the order's own page and «من الكيس» all say it from here. Pure.
import type { NumberTone } from "../../../../packages/naturecare-ui/src/leaf/Numbers";
import type { OrderReply } from "../../../../packages/naturecare-ui/src/orderConfirmation";
import { countAr } from "./arabic.ts";
import { askOf, askWords, objection } from "./customerReply.ts";
import { adminPayment, awaitingPayment, cashDue, fulfillmentNote, openStatuses, statusLook, walletPaid } from "./model.ts";
import { clock, customerAsked, dayLabel, isDue, unseen, windowLabel, type Decision, type Followup, type RevisionAlert } from "./operations34.ts";
import { isShipping, shippingActionLabel } from "./shipping.ts";
import { canRestore } from "./operations.ts";
import { routeShort, type OrderWaitLine } from "./wait-supply.ts";
import type { Order } from "./types.ts";

/** What the app knows about an order beside the order itself. */
export type Known = {
  reply?: OrderReply; /** His warehouse does not hold all of it. */ hold?: boolean; wait?: OrderWaitLine[]; /** Its goods just arrived. */ ready?: boolean;
  revision?: RevisionAlert; call?: Followup; postpone?: Followup; decision?: Decision; express?: "offered" | "rapid"; /** Its own time in words. */ fast?: string; /** It was sold as a fast delivery: its price, products and captain change only at the office. */ locked?: boolean; /** Something about it is being saved now. */ saving?: boolean; /** Its delivery was sent and no answer came: neither delivered nor not. */ unsure?: boolean;
  /** Pieces in its bag, when he has begun it. */ bag?: { have: number; all: number }; /** He keeps amounts to himself. */ hidden?: boolean; /** His cards show the order's note. */ note?: boolean; /** What stops it is said under its name. */ why?: boolean; now?: number;
};
export type Take = { kind: "cash" | "free" | "wait" | "stop"; due: number; say: string; why: string; sham: boolean };
const no = (kind: "free" | "wait" | "stop", why: string, say = "لا تحصّل"): Take => ({ kind, due: 0, say, why, sham: false });
const stop = (why: string) => no("stop", why, "لا تسلّم");

/** What he takes from the customer: an amount, or the plain word that there is none and why. A stop stands above every payment. */
export function take(o: Order, reply?: OrderReply): Take {
  if (isShipping(o)) return no("free", "مرسل مع شركة الشحن");
  if (reply?.approval === "dispute") return stop("اعتراض مفتوح");
  if (reply?.approval === "unknown") return stop("الزبون نفى الطلب، القرار للإدارة");
  if (reply?.review) return stop("الطلب قيد المراجعة");
  if (walletPaid(o)) return no("free", "مدفوع من رصيد الزبون");
  if (adminPayment(o)) return o.payment_status === "paid" ? no("free", "مدفوع للإدارة") : no("wait", o.tsa_review ? "حوالة الزبون قيد التحقق عند الإدارة" : "الزبون يدفع للإدارة بشام كاش");
  if (o.payment_method === "shamcash_prepaid") return o.payment_status === "paid" ? no("free", "مدفوع مسبقاً بشام كاش") : no("wait", "بانتظار دفع الزبون المسبق", "لا تحصّل بعد");
  const due = cashDue(o), sham = o.payment_method === "shamcash_cod";
  return due > 0 ? { kind: "cash", due, say: "حصّل", why: sham ? "بشام كاش عند الاستلام" : "نقداً", sham } : no("free", "لا مبلغ على هذا الطلب");
}

const over: Partial<Record<Order["status"], string>> = { cancelled: "ملغى", returned: "مرتجع" };
/** The word at the end of its row: the amount alone, or the word that stands for it. */
export function amountOf(o: Order, known: Known, money: (n: number) => string): { text: string; tone: NumberTone } {
  const gone = over[o.status];
  if (gone) return { text: gone, tone: "off" };
  if (o.status === "delivered") { const got = cashDue(o); return { text: got > 0 ? (known.hidden ? HIDDEN : money(got)) : "سُلّم", tone: "done" }; }
  const it = take(o, known.reply);
  if (known.unsure) return { text: it.due ? "لا تحصّل الآن" : "لا تكرّره", tone: "wait" };
  return it.kind === "cash" ? { text: known.hidden ? HIDDEN : money(it.due), tone: "" } : { text: it.say, tone: it.kind };
}
export const HIDDEN = "•••••";
/** The tone of its number. */
export function rowTone(o: Order, known: Known): NumberTone {
  if (o.status === "delivered") return "done";
  if (over[o.status]) return "off";
  if (known.unsure) return "wait";
  const it = take(o, known.reply).kind;
  return it === "stop" ? "stop" : known.hold || known.wait?.length || it === "wait" ? "wait" : it === "free" ? "free" : "";
}

export type ActKey = "check" | "offer" | "stopped" | "call" | "resume" | "hold" | "review" | "payment" | "start" | "retry" | "customer" | "ship" | "receipt" | "restore";
export type Act = { key: ActKey; label: string; icon: string };
const act = (key: ActKey, label: string, icon: string): Act => ({ key, label, icon });
/** The one thing to do next with it. What stops the order comes first, then what cannot wait, then the way to the customer. */
export function actOf(o: Order, known: Known): Act | undefined {
  const now = known.now ?? Date.now();
  if (o.status === "delivered") return act("receipt", "الإيصال", "receipt");
  if (known.unsure) return act("check", "تحقّق من النتيجة", "refresh");
  if (o.status === "cancelled") return canRestore(o) ? act("restore", "استرجاع الطلب", "undo") : undefined;
  if (!openStatuses.includes(o.status)) return undefined;
  if (known.express === "offered") return act("offer", "راجع العرض السريع", "flash");
  if (take(o, known.reply).kind === "stop") return act("stopped", "اعرض سبب الإيقاف", "unavailable");
  if (known.postpone) return isDue(known.postpone, now) ? act("call", "اتصل الآن", "phone") : act("resume", "استأنف التوصيل الآن", "motorcycle");
  if (known.hold || known.wait?.length) return act("hold", "راجع النقص", "hourglass");
  if (isShipping(o)) return act("ship", shippingActionLabel(o) ?? "متابعة الشحن", "truck");
  if (isDue(known.call, now)) return act("call", "اتصل الآن", "phone");
  if (unseen(known.revision)) return act("review", "راجع التعديل", "edit");
  if (o.status === "assigned") return act("start", "ابدأ التوصيل", "motorcycle");
  if (o.status !== "in_delivery") return act("retry", "أعد المحاولة", "motorcycle");
  if (awaitingPayment(o)) return act("payment", "تحقّق من الدفع", "wallet");
  return act("customer", "أنا عند الزبون", "user");
}

const MINUTES = { one: "دقيقة", two: "دقيقتين", few: "دقائق", many: "دقيقة" }, HOURS = { one: "ساعة", two: "ساعتين", few: "ساعات", many: "ساعة" }, DAYS = { one: "يوم", two: "يومين", few: "أيام", many: "يوماً" };
/** «قبل 9 دقائق»: time that has passed, in whole words. */
export function ago(at: string | number | Date, now: number = Date.now()) {
  const minutes = Math.floor((now - new Date(at).getTime()) / 60_000);
  if (minutes < 1) return "الآن";
  if (minutes < 60) return "قبل " + countAr(minutes, MINUTES);
  const hours = Math.round(minutes / 60);
  if (hours < 24) return "قبل " + countAr(hours, HOURS);
  return dayLabel(at, now) === "أمس" ? "أمس" : "قبل " + countAr(Math.round(hours / 24), DAYS);
}
/** «4:45 م» today, with its day on any other. */
export const timeOf = (at: string, now: number) => (dayLabel(at, now) === "اليوم" ? clock(at) : `${dayLabel(at, now)} ${clock(at)}`);
/** His own time for this customer is close, or has gone by. */
export function etaWord(o: Pick<Order, "captain_eta">, now: number) {
  const at = Date.parse(o.captain_eta || "");
  return !at || at - now > 15 * 60_000 ? "" : `${at < now ? "فات موعده" : "اقترب موعده"} ${clock(at)}`;
}

export type Line = { key: string; icon: string; text: string; tone?: "warn" | "quiet" | "bad" | "info"; /** The part of the words that no longer holds, to be struck through. */ was?: string };
/** What changed on the order since he last looked, in one line. */
export function changeLine(o: Order, known: Known, money: (n: number) => string): Line | null {
  const now = known.now ?? Date.now(), it = known.revision;
  if (!it || !unseen(it)) return null;
  const at = it.latest?.at, since = at ? ago(at, now) : "", total = it.changes.find((c) => c.field === "total"), before = typeof total?.before === "number" ? total.before : null;
  const say = (text: string, sep = " ") => ({ key: "revision", icon: "edit", text: since ? text + sep + since : text });
  if (before !== null && before !== Number(o.total)) return known.hidden ? say("تغيّر المبلغ") : { ...say("كان " + money(before), "، "), was: money(before) };
  const has = (...fields: string[]) => it.changes.some((c) => fields.includes(c.field));
  return say(has("address", "map_url", "area", "province") ? "تغيّر العنوان" : has("items") ? "تغيّرت المنتجات" : has("delivery_fee") ? "تغيّرت الأجرة" : "تغيّر الطلب");
}
/** What his last attempt came to, and when: «للمتابعة» gathers three states, and a closed address is not «لم يتم الرد». */
export function lastAttempt(o: Order, now: number = Date.now()) {
  if (!["no_answer", "closed", "other"].includes(o.status)) return "";
  const at = o.attempt_at ?? o.status_at;
  return at ? `${statusLook(o).label} ${ago(at, now)}` : statusLook(o).label;
}
/** What else is to be known about it, under its name, in the order he needs it. */
export function linesOf(o: Order, known: Known, money: (n: number) => string): Line[] {
  const now = known.now ?? Date.now(), out: Line[] = [], open = openStatuses.includes(o.status);
  const add = (key: string, icon: string, text: string, tone?: Line["tone"]) => out.push(tone ? { key, icon, text, tone } : { key, icon, text });
  if (!open) return out;
  if (known.unsure) add("unsure", "hourglass", "أُرسل تسليمه ولم يصل الردّ");
  if (known.saving) add("saving", "hourglass", "يُحفظ الآن", "quiet");
  const change = changeLine(o, known, money);
  if (change) out.push(change);
  if (known.fast || known.express) add("express", "flash", known.fast || (known.reply?.risk ? "توصيل سريع، اقتربت مهلته" : "توصيل سريع"), known.reply?.risk ? "bad" : undefined);
  if (known.decision && known.decision.status !== "open" && !known.decision.seen) add("decision", "msg", "ردّت الإدارة على طلبك", "info");
  else if (known.decision?.status === "open") add("decision", "msg", "بانتظار قرار الإدارة", "quiet");
  const last = lastAttempt(o, now);
  if (last) add("attempt", statusLook(o).icon, last);
  const later = known.postpone;
  if (later) add("postpone", "calendar", isDue(later, now) ? "مؤجّل، وحان وقت التواصل معه" : `مؤجّل: ${later.deliver_from ? windowLabel(later.deliver_from, later.deliver_to, now) : timeOf(later.due_at, now)}${later.confirmed ? "" : "، موعد مقترح"}`, isDue(later, now) ? undefined : "info");
  else if (known.call) {
    const asked = customerAsked(known.call, now);
    if (asked) add("call", "phone", asked.suits ? `الزبون يريد اتصالاً منك، يناسبه ${asked.suits}` : "الزبون يريد اتصالاً منك");
    else if (isDue(known.call, now)) add("call", "phone", "حان الاتصال، " + timeOf(known.call.due_at, now));
    else add("call", "phone", "اتصل به " + timeOf(known.call.due_at, now), "quiet");
  }
  const reply = known.reply, stopped = take(o, reply).kind === "stop", ask = askOf(reply);
  if (stopped) { if (known.why) add("why", "unavailable", objection(reply)); }
  else if (reply && ask && ask !== "issue" && !(ask === "call" && out.some((line) => line.key === "call"))) add("wish", ask === "call" ? "phone" : ask === "ready" ? "checkc" : reply.readiness === "hour" ? "clock" : reply.readiness === "schedule" ? "calendar" : "hourglass", askWords(reply, now));
  if (known.wait?.length) add("wait", "hourglass", "بانتظار التوفّر: " + known.wait.slice(0, 2).map(routeShort).join("، "));
  else if (known.hold) add("hold", "hourglass", "ينقصه مخزون من مستودعك");
  else if (known.ready) add("ready", "checkc", "وصلت منتجاته إلى مستودعك", "info");
  if (known.bag && known.bag.have > 0 && known.bag.have < known.bag.all) add("bag", "bag", `في الكيس ${known.bag.have} من ${known.bag.all}`);
  const twins = (o.duplicates ?? []).map((d) => d.order_no).filter(Boolean);
  if (twins.length) add("duplicate", "copy", `يشبه الطلب ${twins.join(" و")}: الهاتف نفسه والمنتجات نفسها`);
  if (o.captain_eta || o.captain_note) add("plan", "clock", [o.captain_eta && timeOf(o.captain_eta, now), o.captain_note?.trim()].filter(Boolean).join("، "), "quiet");
  if (o.delivery_mode === "door") add("door", "home", "توصيل إلى المنزل", "quiet");
  const note = known.note ? fulfillmentNote(o)?.trim() : "";
  if (note) add("note", "note", note, "quiet");
  return out;
}

export type Sum = { /** Money he takes, in cash and to his own Sham Cash. */ total: number; cash: number; sham: number; inside: Order[]; outside: Order[]; /** What the bills outside it come to. */ outsideTotal: number };
/** What the round comes to: only what he himself takes. */
export function roundSum(orders: Order[], replies?: Record<string, OrderReply>): Sum {
  const sum: Sum = { total: 0, cash: 0, sham: 0, inside: [], outside: [], outsideTotal: 0 };
  for (const o of orders) {
    const it = take(o, replies?.[o.id]);
    if (it.kind !== "cash") { sum.outside.push(o); sum.outsideTotal += Number(o.total) || 0; continue; }
    sum.inside.push(o); sum.total += it.due; sum[it.sham ? "sham" : "cash"] += it.due;
  }
  return sum;
}

const plain = (text?: string | null) => (text ?? "").replace(/\s+/g, " ").trim();
/** Others he carries to the very same building. */
export function sameBuilding(o: Order, orders: Order[]) {
  const key = (x: Order) => { const at = x.door_address, building = plain(at?.building); return building ? [x.area_id ?? "", plain(at?.street), building].join("|") : ""; };
  const mine = key(o);
  return mine ? orders.filter((x) => x.id !== o.id && key(x) === mine) : [];
}
