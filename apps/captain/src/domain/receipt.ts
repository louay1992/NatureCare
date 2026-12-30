// What a delivered order leaves the captain with: what he took and how, whose it is, and how far his round has come. The amounts are the
// ones the delivery was confirmed with; nothing is computed here beside them. Pure.
import { orderOfferRows, readOrderOffer } from "../../../../packages/naturecare-ui/src/orderOffer.ts";
import { countAr, ORDERS } from "./arabic.ts";
import { adminPayment, cashDue, date, money, prepaidPaid, walletPaid } from "./model.ts";
import { orderOfferWage } from "./offers.ts";
import type { Order } from "./types.ts";

export type ReceiptFact = { key: string; label: string; value: number };
export function receiptOf(o: Order, currency: string): { amount: number; how: string; facts: ReceiptFact[]; say: string; /** Who bears the administration's offer. */ offer: string | null } {
  const fee = Number(o.delivery_fee) || 0, admin = adminPayment(o), wallet = walletPaid(o), early = prepaidPaid(o);
  const how = admin ? "مدفوع للإدارة" : wallet ? "مدفوع من رصيد الزبون" : early ? "مدفوع مسبقاً بشام كاش" : o.payment_method === "shamcash_cod" ? "بشام كاش" : "نقداً";
  const say = admin ? "استلمت الإدارة قيمة الفاتورة، وأجرتك محفوظة."
    : wallet ? "المنتجات والتوصيل مدفوعان من الرصيد. خُصمت أجرتك من المبلغ المستحق عليك للشركة."
    : early ? "وصل المبلغ قبل التوصيل، فلا نقد في هذا الطلب."
    : "ثمن المنتجات على عهدتك للإدارة، وأجرتك لك.";
  return {
    amount: cashDue(o), how, say, offer: orderOfferWage(o, currency),
    facts: [
      ...(admin ? [{ key: "paid", label: "دفعه للإدارة بشام كاش", value: Number(o.total) }] : []),
      ...orderOfferRows(readOrderOffer(o)).map((r) => ({ key: r.key, label: r.label, value: -r.amount })),
      ...(fee > 0 ? [{ key: "fee", label: "أجرتك", value: fee }] : []),
    ],
  };
}

/** «طلبان من 8 في جولتك». A round of one order needs no word. */
export function roundWord({ delivered, all }: { delivered: number; all: number }): string {
  if (all <= 1 || delivered <= 0) return "";
  return delivered >= all ? "تفتّحت زهرة يومك كاملة" : `${countAr(delivered, ORDERS)} من ${all} في جولتك`;
}

export function receiptShare(o: Order, captain: string, currency: string): string {
  return [`إيصال الطلب ${o.order_no}`, `الزبون: ${o.customer_name}`, ...(adminPayment(o) ? [`مدفوع للإدارة بشام كاش: ${money(o.total, currency)}`] : []),
    `المبلغ المحصّل: ${money(cashDue(o), currency)}`, `الكابتن: ${captain}`, `سُلّم: ${date(o.delivered_at ?? undefined)}`].join("\n");
}

/** What the delivery did to what he owes. `before` and `after` are the server's own figures: a reason is given only when it adds up. */
export function custodyWord(o: Order, before: number, after: number, currency: string): string {
  const fee = Number(o.delivery_fee) || 0, moved = after - before, due = cashDue(o), yours = fee > 0 ? `أجرة التوصيل ${money(fee, currency)} لك` : "";
  if (moved < 0 && fee > 0 && moved === -fee) return `نقصت بأجرتك ${money(fee, currency)}، فتبقى معك`;
  const why = due > 0 && moved === due - fee ? `زادت بثمن المنتجات${o.payment_method === "shamcash_cod" ? "، والمال في حسابك بشام كاش" : ""}` : "";
  return [why, yours].filter(Boolean).join(". ");
}
