// One order at its customer: which step comes next, what he took, whether the customer may see the amount yet, and the words for it. What stops
// an order stands above everything; the delivery itself comes last, and never with less than the bill. Pure.
import type { GroundTone } from "../../../../packages/naturecare-ui/src/leaf/Ground";
import { adminPayment, awaitingPayment, cashDue, openStatuses, walletPaid } from "./model.ts";
import { unseen } from "./operations34.ts";
import { payName } from "./order-page.ts";
import { isShipping } from "./shipping.ts";
import { take, type Known } from "./stand.ts";
import type { Order } from "./types.ts";

/** What he wrote or saw at one customer. Kept on this phone only, until the order leaves his hands. */
export type Hand = {
  /** The cash the customer gave him. */ took?: number; /** The transfer he saw in his own account. */ saw?: number; /** A figure far above the bill that he said is right. */ odd?: number; /** This is the bag in his hand. */ bag?: boolean;
  /** Pieces he checked before handing over. */ seen?: string[]; /** When the delivery was sent, while no answer has come. */ sent?: string; /** Handed over without a connection: still to be recorded. */ memo?: string;
};
export type Hands = Record<string, Hand>;
export type Gate = "unsure" | "done" | "off" | "stop" | "hold" | "start" | "bag" | "late" | "edit" | "out" | "short" | "pay" | "code" | "mine" | "lack" | "odd" | "give";
export type Bagged = { /** Pieces that must leave the bag. */ out: number; /** Pieces it misses; none when he never packed it here. */ short: number; /** Another bag has nearly the same name. */ alike: boolean; /** Put off to a day that has not come. */ away: boolean; /** It is no longer what he read when he came to the customer, and nobody said who changed it. */ moved?: boolean; /** A fast order whose time ended on the way: its amount goes back to the ordinary one first. */ late?: boolean };

const letters = (name?: string | null) => (name ?? "").replace(/[ًٌٍَُِّْـ]/g, "").replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/\s+/g, " ").trim();
/** How many letters must change to read one as the other; more than two is simply another name. */
function apart(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 2) return 3;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}
/** Others he carries now whose name the eye may take for this one. */
export function alikeOf(o: Order, orders: Order[]) {
  const own = letters(o.customer_name);
  if (own.length < 3) return [];
  return orders.filter((x) => x.id !== o.id && x.status === "in_delivery" && !isShipping(x) && (letters(x.customer_name) === own || (own.length > 5 && apart(own, letters(x.customer_name)) <= 2)));
}

export type CashAnswer = { typed: boolean; got: number; miss: number; back: number; /** Far more than the bill: a slip of the finger, or a mistake. */ odd: boolean };
export function cashAnswer(due: number, hand: Hand): CashAnswer {
  const got = Number(hand.took) || 0;
  if (due <= 0 || got <= 0) return { typed: false, got: 0, miss: 0, back: 0, odd: false };
  const back = Math.max(0, got - due);
  return { typed: true, got, miss: Math.max(0, due - got), back, odd: back >= due && back >= 100_000 && hand.odd !== got };
}

/** An order as he read it when he came to its customer. */
export type Read = { id: string; total: number; /** Its pieces and their prices. */ items: string; /** Who pays how, and into whose wallet. */ way: string; /** The words for that. */ pay: string; /** Who takes it, and where. */ who: string };
export const asRead = (o: Order): Read => ({
  id: o.id, total: Number(o.total), items: o.order_items.map((i) => `${i.id}:${i.product_id}x${i.qty}@${i.unit_price}`).sort().join(), way: `${o.payment_method || "cash"}${adminPayment(o) ? "+" : ""}`, pay: payName(o),
  who: [o.captain_id, o.customer_name, o.customer_address, o.fulfillment_type, o.fulfillment_warehouse_id].join("|"),
});
/** Something he would do otherwise changed under his eyes. A payment that arrives is no such change: the page has a step of its own for it. */
export function changedSince(read: Read | null, o: Order) {
  const now = asRead(o);
  return !!read && read.id === now.id && (read.total !== now.total || read.items !== now.items || read.way !== now.way || read.who !== now.who);
}

/** The step he is at. */
export function gateOf(o: Order, known: Known, hand: Hand, at: Bagged): Gate {
  if (o.status === "delivered") return "done";
  if (known.unsure) return "unsure";
  if (!openStatuses.includes(o.status)) return "off";
  const it = take(o, known.reply);
  if (it.kind === "stop") return "stop";
  if (known.hold || known.wait?.length) return "hold";
  if (o.status !== "in_delivery" || at.away) return "start";
  if (at.alike && !hand.bag && it.kind !== "wait") return "bag";
  if (at.late) return "late";
  if (unseen(known.revision) || at.moved) return "edit";
  if (at.out) return "out";
  if (at.short) return "short";
  if (awaitingPayment(o)) return "pay";
  if (known.reply?.pin_required && !known.reply.verified) return "code";
  if (it.sham && hand.saw !== it.due) return "mine";
  const cash = cashAnswer(it.sham ? 0 : it.due, hand);
  return cash.miss ? "lack" : cash.odd ? "odd" : "give";
}
/** Without a connection he may still do everything up to the record itself. */
export const waitsForNet = (gate: Gate) => ["code", "mine", "lack", "odd", "give"].includes(gate);

/** The customer's screen shows an amount only when it is the final one: nothing changed, nothing missing, nothing stopped. */
export function mayShow(gate: Gate, o: Order, hand: Hand) {
  if (gate === "mine") return !hand.saw;
  if (gate === "pay") return !adminPayment(o);
  return ["code", "lack", "odd", "give", "done"].includes(gate);
}
const HIDDEN: Partial<Record<Gate, string>> = {
  off: "أُلغي الطلب، فأخفينا المبلغ. أعد الهاتف إليك.", stop: "توقف الطلب، فأخفينا المبلغ. أعد الهاتف إليك.", edit: "تغيّر الطلب، فأخفينا المبلغ. راجع التعديل أولاً.", out: "في الكيس قطعة زائدة. أخرجها، ثم يظهر المبلغ.",
  late: "انتهت مهلة السريع، وقد يتغيّر المبلغ. حدّثه أولاً، ثم يظهر.", short: "الكيس ناقص. أكمله، ثم يظهر المبلغ.", bag: "تأكد أولاً أي كيس في يدك، ثم يظهر المبلغ.", hold: "الطلب ينتظر المخزون، فلا مبلغ يُعرض بعد.", start: "ابدأ التوصيل أولاً، ثم يظهر المبلغ.",
  pay: "يدفع الزبون للإدارة، ومبلغه في صفحة الدفع.", mine: "وصلك منه مبلغ قبل الآن. تأكّد منه أولاً، ثم يظهر المبلغ.", unsure: "نتيجة التسليم لم تتضح بعد، فأخفينا المبلغ حتى لا يُدفع مرتين.",
};
export const whyHidden = (gate: Gate) => HIDDEN[gate] ?? "لم يعد المبلغ نهائياً، فأخفيناه. أعد الهاتف إليك.";

/** The leaf's own colour for this order. */
export function leafTone(o: Order, known: Known, gate: Gate, face: "order" | "customer"): GroundTone {
  if (gate === "done") return "done";
  if (gate === "off") return "off";
  if (gate === "stop") return "stop";
  if (["unsure", "hold", "pay", "late"].includes(gate) || (gate === "short" && face === "customer")) return "wait";
  const kind = isShipping(o) ? "free" : take(o, known.reply).kind;
  return kind === "free" ? "free" : kind === "wait" ? "wait" : "";
}

/** What the button that records it says: the order, and the money. */
export function confirmWords(o: Order, hand: Hand, money: (n: number) => string, hidden: boolean): { label: string; back: string } {
  const it = take(o), cash = cashAnswer(it.sham ? 0 : it.due, hand), sum = hidden ? "مبلغه" : money(it.due);
  return { label: `سلّمت ${o.order_no} ${it.due > 0 ? `${it.sham ? "ووصلني" : "وحصّلت"} ${sum}` : "دون تحصيل"}`, back: cash.back ? `وأعدت ${money(cash.back)}` : "" };
}
/** The money of this order in one sentence: where it goes, and what the delivery does to his custody. */
export function moneySay(o: Order, money: (n: number) => string) {
  const total = Number(o.total) || 0, fee = Number(o.delivery_fee) || 0, goods = Number(o.items_total ?? total - fee) || 0, off = `أجرتك ${money(fee)} تُخصم مما عليك عند التسليم، فتبقى معك.`;
  if (walletPaid(o)) return `قيمة الفاتورة ${money(total)} مدفوعة من رصيده. ${off}`;
  if (adminPayment(o)) return o.payment_status === "paid" ? `قيمة الفاتورة ${money(total)} عند الإدارة، ولا تدخل عهدتك. ${off}` : "يحوّل الزبون إلى محفظة الإدارة. لا تستلم نقداً ولا تحويلاً على حسابك.";
  if (awaitingPayment(o)) return `يحوّل الزبون ${money(total)} إلى حسابك أنت. لا تسلّم قبل أن ترى المبلغ في حسابك.`;
  if (cashDue(o) > 0) return `منتجات ${money(goods)}، توصيل ${money(fee)}`;
  return o.payment_method === "shamcash_prepaid" ? `وصل ${money(total)} إلى حسابك. عند التسليم يدخل ثمن المنتجات ${money(goods)} عهدتك، وأجرتك ${money(fee)} لك.` : "لا مبلغ على هذا الطلب.";
}

/** What is still worth keeping, asked when the app opens and after a delivery: whatever is not delivered yet, because what a customer gave for an
 *  order that was cancelled has to go back to them; and a delivery whose answer is missing or that is still to be recorded. */
export function keepHands(hands: Hands, orders: Order[]): Hands {
  const open = new Set(orders.filter((o) => o.status !== "delivered").map((o) => o.id)), gone = Object.keys(hands).filter((id) => !open.has(id) && !(hands[id].memo && !orders.some((o) => o.id === id)) && !(hands[id].sent && !orders.some((o) => o.id === id)));
  if (!gone.length) return hands;
  return Object.fromEntries(Object.entries(hands).filter(([id]) => !gone.includes(id)));
}
