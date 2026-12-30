// The words and figures of one order's page: how it is paid, what its bill is made of, what a delivery does to his custody, what changed and
// who changed it. Pure: the page draws them.
import type { OrderReply } from "../../../../packages/naturecare-ui/src/orderConfirmation";
import { adminPayment, paymentLabels, statuses, walletPaid } from "./model.ts";
import { decisionReasons, fieldLabels, unseen, type Decision, type RevisionAlert } from "./operations34.ts";
import { isShipping } from "./shipping.ts";
import { ago } from "./stand.ts";
import type { Order } from "./types.ts";

export function payName(o: Order) {
  if (walletPaid(o)) return "رصيد الزبون";
  if (adminPayment(o)) return o.payment_status === "paid" ? "مدفوع للإدارة" : o.tsa_review ? "شام كاش للإدارة، قيد التحقق" : "شام كاش للإدارة، بانتظار الدفع";
  const method = o.payment_method || "cash";
  if (method === "shamcash_prepaid") return o.payment_status === "paid" ? "مدفوع مسبقاً بشام كاش" : "شام كاش مسبقاً، بانتظار الدفع";
  return method === "shamcash_cod" ? "شام كاش عند الاستلام" : method === "cash" ? "نقداً عند الاستلام" : paymentLabels[method];
}

/** What the bill is made of. `off` is what was taken off the sum of its parts; below zero, what was added. */
export function billOf(o: Order) {
  const goods = Number(o.items_total) || 0, fee = Number(o.delivery_fee) || 0, collection = isShipping(o) ? Number(o.collection_fee) || 0 : 0;
  return { goods, fee, door: Number(o.door_fee) || 0, collection, off: goods + fee + collection - (Number(o.total) || 0) };
}

/** What a delivery adds to what he owes the administration: the price of the goods, or his own fee taken off when the money never passed through him. */
export function custodyOf(o: Order, owed?: number) {
  if (walletPaid(o) || adminPayment(o)) return -(Number(o.delivery_fee) || 0);
  return owed ?? (Number(o.items_total) || 0);
}
export function custodySay(o: Order, change: number, money: (n: number) => string) {
  const fee = money(Number(o.delivery_fee) || 0);
  if (change < 0) return `نقصت بأجرتك ${fee}، فتبقى معك. ${walletPaid(o) ? "الزبون دفع من رصيده." : "الزبون دفع للإدارة."}`;
  return `زادت بثمن المنتجات${(o.payment_method ?? "cash") === "cash" ? "" : "، والمال في حسابك بشام كاش"}. أجرة التوصيل ${fee} لك.`;
}

const FREE = "التأكيد اختياري ولا يمنع التسليم";
export function replyWord(r?: OrderReply): { title: string; note?: string } | null {
  if (!r) return null;
  if (r.review) return { title: "قيد المراجعة", note: "تراجعه الإدارة" };
  if (r.approval === "dispute") return { title: "اعترض الزبون", note: "لا تسلّم قبل أن يُحل" };
  if (r.approval === "unknown") return { title: "نفى الزبون الطلب", note: "القرار للإدارة وحدها" };
  if (r.approval === "confirmed") return { title: "أكّد الزبون الطلب" };
  if (r.approval === "resolved") return { title: "حُلّ الاعتراض" };
  return { title: r.first_opened ? "فتح الزبون صفحة الطلب" : "لم يفتح الزبون صفحة الطلب", note: FREE };
}

type Piece = { product_id?: string; name?: string; qty: number };
const pieces = (v: unknown): Piece[] | null => (Array.isArray(v) ? (v.filter((i) => i && typeof i === "object" && Number.isFinite(Number((i as Piece).qty))) as Piece[]) : null);
/** What left the order and what came in, piece by piece. */
function moved(before: unknown, after: unknown) {
  const was = pieces(before), is = pieces(after), sum = new Map<string, { name: string; qty: number }>();
  if (!was || !is) return null;
  const add = (i: Piece, sign: 1 | -1) => { const key = i.product_id ?? i.name ?? "", e = sum.get(key) ?? { name: i.name || "منتج", qty: 0 }; e.qty += sign * Number(i.qty); sum.set(key, e); };
  was.forEach((i) => add(i, -1)); is.forEach((i) => add(i, 1));
  const all = [...sum.values()], say = (list: typeof all) => list.map((e) => `${e.name} ×${Math.abs(e.qty)}`).join("، ");
  return { out: say(all.filter((e) => e.qty < 0)), in: say(all.filter((e) => e.qty > 0)) };
}
export type ChangeFact = { label: string; was?: string; is: string };
const WHO: Record<string, string> = { admin: "الإدارة عدّلت الطلب", marketer: "المسوّقة عدّلت الطلب", captain: "عدّلت الطلب" };
/** What changed since he last looked. */
export function changeBox(alert: RevisionAlert | undefined, money: (n: number) => string, now: number): { title: string; facts: ChangeFact[] } | null {
  if (!alert || !unseen(alert)) return null;
  const facts: ChangeFact[] = [], last = alert.latest, word = (v: unknown) => (v === null || v === undefined || v === "" ? "لا شيء" : typeof v === "number" ? money(v) : String(v));
  const rank = ["total", "items", "delivery_fee"], changes = [...alert.changes].sort((a, b) => (rank.indexOf(a.field) + 1 || 9) - (rank.indexOf(b.field) + 1 || 9));
  for (const c of changes) {
    if (c.field === "items") {
      const work = moved(c.before, c.after);
      if (work?.out) facts.push({ label: "حُذف", is: work.out });
      if (work?.in) facts.push({ label: "أُضيف", is: work.in });
      if (!work || (!work.out && !work.in)) facts.push({ label: "المنتجات", is: "تغيّرت" });
    } else if (c.field === "map_url") facts.push({ label: "الموقع", is: "تغيّر على الخريطة" });
    else if (c.field !== "items_total") facts.push({ label: c.field === "total" ? "المبلغ" : fieldLabels[c.field] ?? (c.field === "note" ? "الملاحظة" : "تفصيل"), was: word(c.before), is: word(c.after) });
  }
  if (last?.reason?.trim()) facts.push({ label: "السبب", is: last.reason.trim() });
  return { title: [WHO[last?.actor_kind ?? ""] ?? "تغيّر الطلب", last?.at ? ago(last.at, now) : ""].filter(Boolean).join(" "), facts };
}

/** What he asked of the administration and where it stands. `stands`: still his to follow, so the order's page says it above everything else. */
export function decisionWord(ask: Decision | undefined, now: number) {
  if (!ask) return null;
  const open = ask.status === "open", about = decisionReasons.find(([key]) => key === ask.reason)?.[1] ?? "أمر آخر";
  return { title: open ? `قرار الإدارة مطلوب: ${about}` : "ردّت الإدارة", text: open ? `أُرسل ${ago(ask.created_at, now)}، ولم يصل رد بعد.` : ask.answer?.trim() || "أُغلق السؤال دون رد مكتوب.", stands: open || !ask.seen };
}

export const historyWord = (status: string) => statuses[status as Order["status"]]?.label ?? "تحديث على الطلب";
