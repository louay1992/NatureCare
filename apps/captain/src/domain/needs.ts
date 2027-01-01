// «ينتظرك»: whatever in the app waits for him, said once on the round's page. One thing is called by its name and several by their count; the
// most pressing stands first. Pure: the page turns each into a line and the app knows where it leads.
import { countAr, ORDERS, PIECES, PRODUCTS } from "./arabic.ts";
import { kinds } from "./goods.ts";
import { clock, customerAsked, type Followup } from "./operations34.ts";
import { ago, timeOf } from "./stand.ts";
import type { TransferRow } from "./transfers.ts";
import type { Order } from "./types.ts";

export type NeedKey = "memo" | "postponed" | "handoffs" | "calls" | "replies" | "ready" | "exchanges" | "peers" | "withdrawals" | "deposits" | "shipping" | "waiting" | "held" | "later" | "transfers" | "stock";
export type Need = { key: NeedKey; icon: string; tone?: "warn" | "info"; title: string; note?: string; /** The one order it is about. */ order?: Order; /** The one offer it is about. */ offer?: string; /** The one transfer it is about. */ transfer?: string; /** The part of his stock it is about. */ part?: "out" | "low" };
export type NeedsInput = {
  /** Handed over without a connection, and not recorded yet: the custody and his fee wait for it. */ memos?: { order: Order; at: string }[];
  postponedDue: { order: Order; postpone: Followup }[]; incoming: { id: string; order_no: number; from: string }[]; calls: { order: Order; call: Followup }[]; /** Its goods just arrived. */ ready: Order[]; /** Customers who asked for something from the order's own page, each with what he asked. */ replies?: { order: Order; words: string }[];
  /** Orders whose products come from elsewhere, and how many products he fetches for them. */ waiting: number; products?: number; /** Orders his own warehouse does not cover. */ held: number;
  exchanges?: number; peers?: number; withdrawals?: number; deposits?: number; /** Parcels that wait for a step of his, where shipping has its own page. */ shipping?: number;
  /** On their way from the company, with pieces he has not counted. */ transfers?: readonly Pick<TransferRow, "id" | "transfer_no" | "remaining" | "status">[]; /** His products by name: what he cannot give any more, and what is about to end. */ stock?: { out: string[]; low: string[] };
  /** Put off to a time that has not come yet. */ later?: { today: number; tomorrow: number }; now: number;
};
const nos = (orders: Order[]) => {
  const all = orders.map((o) => String(o.order_no));
  if (all.length === 2) return `الطلبان ${all[0]} و${all[1]}`;
  return `الطلبات ${all.slice(0, 3).join("، ")}${all.length > 3 ? ` و${countAr(all.length - 3, { one: "طلب آخر", two: "طلبان آخران", few: "غيرها", many: "غيرها" })}` : ""}`;
};

const some = (names: string[]) => (names.length === 2 ? names.join(" و") : names.slice(0, 2).join("، ") + ` و${countAr(names.length - 2, { one: "صنف آخر", two: "صنفان آخران", few: "أصناف أخرى", many: "صنفاً آخر" })}`);

export function needsOf(it: NeedsInput): Need[] {
  const out: Need[] = [], { now } = it;
  if (it.memos?.length === 1) out.push({ key: "memo", icon: "clock", tone: "warn", title: `سجّل تسليم الطلب ${it.memos[0].order.order_no}`, note: `علّمت أنك سلّمته ${ago(it.memos[0].at, now)}`, order: it.memos[0].order });
  else if (it.memos?.length) out.push({ key: "memo", icon: "clock", tone: "warn", title: `سجّل ${countAr(it.memos.length, { one: "تسليم", two: "تسليمين", few: "تسليمات", many: "تسليماً" })}`, note: `${nos(it.memos.map((x) => x.order))}، سلّمتها بلا اتصال`, order: it.memos[0].order });
  if (it.postponedDue.length === 1) {
    const { order, postpone } = it.postponedDue[0], to = postpone.deliver_to ?? postpone.deliver_from;
    out.push({ key: "postponed", icon: "calendar", tone: "warn", title: `حان موعد الطلب ${order.order_no}`, note: order.customer_name + (to ? `، ${postpone.deliver_to ? "حتى" : "الساعة"} ${clock(to)}` : ""), order });
  } else if (it.postponedDue.length) out.push({ key: "postponed", icon: "calendar", tone: "warn", title: `حان موعد ${countAr(it.postponedDue.length, { one: "طلب", two: "طلبين", few: "طلبات", many: "طلباً" })}`, note: "استأنف توصيلها أو غيّر موعدها" });
  if (it.incoming.length === 1) out.push({ key: "handoffs", icon: "user", tone: "warn", title: `${it.incoming[0].from} يعرض عليك الطلب ${it.incoming[0].order_no}`, note: "اقبله أو ارفضه بعد أن تراجعه", offer: it.incoming[0].id });
  else if (it.incoming.length) out.push({ key: "handoffs", icon: "user", tone: "warn", title: it.incoming.length === 2 ? "طلبان معروضان عليك" : `${countAr(it.incoming.length, ORDERS)} معروضة عليك`, note: "اقبل كل طلب أو ارفضه بعد أن تراجعه" });
  if (it.calls.length === 1) {
    const { order, call } = it.calls[0], asked = customerAsked(call, now);
    out.push(asked ? { key: "calls", icon: "phone", tone: "warn", title: `اتصل بـ ${order.customer_name}`, note: `الطلب ${order.order_no}، ${asked.suits ? `يناسبه ${asked.suits}` : `طلب اتصالاً ${ago(call.requested_at ?? call.due_at, now)}`}`, order }
      : { key: "calls", icon: "phone", tone: "warn", title: `حان الاتصال: ${order.customer_name}`, note: `الطلب ${order.order_no}، كان موعده ${timeOf(call.due_at, now)}`, order });
  } else if (it.calls.length) out.push({ key: "calls", icon: "phone", tone: "warn", title: it.calls.length === 2 ? "اتصالان حان موعدهما" : `${countAr(it.calls.length, { one: "اتصال", two: "اتصالان", few: "اتصالات", many: "اتصالاً" })} حان موعدها`, note: nos(it.calls.map((x) => x.order)) });
  if (it.replies?.length === 1) out.push({ key: "replies", icon: "msg", tone: "warn", title: `ردّ على ${it.replies[0].order.customer_name}`, note: `الطلب ${it.replies[0].order.order_no}، ${it.replies[0].words}` });
  else if (it.replies?.length) out.push({ key: "replies", icon: "msg", tone: "warn", title: countAr(it.replies.length, { one: "", two: "زبونان ينتظران ردّاً منك", few: "زبائن ينتظرون ردّاً منك", many: "زبوناً ينتظرون ردّاً منك" }), note: "من صفحات طلباتهم" });
  if (it.ready.length === 1) out.push({ key: "ready", icon: "checkc", title: `وصلت منتجات الطلب ${it.ready[0].order_no}`, note: "تستطيع بدء توصيله الآن", order: it.ready[0] });
  else if (it.ready.length) out.push({ key: "ready", icon: "checkc", title: `وصلت منتجات ${countAr(it.ready.length, { one: "طلب", two: "طلبين", few: "طلبات", many: "طلباً" })}`, note: nos(it.ready) });
  if (it.exchanges) out.push({ key: "exchanges", icon: "swap", title: `${countAr(it.exchanges, { one: "مهمة واحدة", two: "مهمتان", few: "مهام", many: "مهمة" })} في التبديل والإرجاع`, note: it.exchanges === 1 ? "افتحها لتعرف ما تستلم وما تسلّم" : "افتحها لتعرف ما تستلم وما تسلّم من كل زبون" });
  if (it.shipping) out.push({ key: "shipping", icon: "truck", title: countAr(it.shipping, { one: "عمل شحن واحد", two: "عملا شحن", few: "أعمال شحن", many: "عمل شحن" }), note: "سلّم للشركة أو تابع ما أرسلته" });
  const sent = it.transfers ?? [];
  if (sent.length === 1) {
    const [t] = sent, left = countAr(t.remaining, PIECES), begun = t.status === "partial";
    out.push({ key: "transfers", icon: "truck", tone: "warn", title: begun ? `أكمل مطابقة المناقلة ${t.transfer_no}` : `المناقلة ${t.transfer_no}: طابقها عند وصولها`, note: begun ? `بقي ${left}` : left, transfer: t.id });
  } else if (sent.length) out.push({ key: "transfers", icon: "truck", tone: "warn", title: `${countAr(sent.length, { one: "", two: "مناقلتان", few: "مناقلات", many: "مناقلة" })} بانتظار المطابقة`, note: "طابق كل واحدة عند وصولها" });
  if (it.peers) out.push({ key: "peers", icon: "swap", title: `${countAr(it.peers, { one: "عملية واحدة", two: "عمليتان", few: "عمليات", many: "عملية" })} من زملائك ${it.peers === 2 ? "تنتظرانك" : "تنتظرك"}`, note: "راجع القطع أو المبلغ ثم اقبل أو ارفض" });
  if (it.withdrawals) out.push({ key: "withdrawals", icon: "cash", title: it.withdrawals === 1 ? "طلب قبض واحد معك" : `${countAr(it.withdrawals, { one: "", two: "طلبا قبض", few: "طلبات قبض", many: "طلب قبض" })} معك`, note: it.withdrawals === 1 ? "سلّم صاحبه المبلغ نقداً وأثبت التسليم" : "سلّم كل صاحب طلب مبلغه نقداً وأثبت التسليم" });
  if (it.deposits) out.push({ key: "deposits", icon: "walletin", title: `${countAr(it.deposits, { one: "إيداع محفظة واحد", two: "إيداعا محفظة", few: "إيداعات محفظة", many: "إيداع محفظة" })} تستلمها`.replace(/^(إيداع محفظة واحد) تستلمها$/, "$1 تستلمه").replace(/^(إيداعا محفظة) تستلمها$/, "$1 تستلمهما"), note: "استلم المبلغ نقداً ثم أكّده" });
  if (it.waiting) out.push({ key: "waiting", icon: "hourglass", title: `${countAr(it.waiting, ORDERS)} بانتظار التوفّر`, note: it.products ? `${countAr(it.products, PRODUCTS)} ${it.products === 1 ? "تستلمه" : "تستلمها"}. اعرف من أين` : "اعرف ما ينقص ومن أين يصل" });
  if (it.held) out.push({ key: "held", icon: "boxes", title: `${countAr(it.held, ORDERS)} ${it.held === 1 ? "ينقصه" : it.held === 2 ? "ينقصهما" : "ينقصها"} مخزون`, note: "اعرف ما ينقص واطلبه من التوريد" });
  const { out: gone = [], low = [] } = it.stock ?? {}, ends = `${kinds(low.length)} ${low.length === 1 ? "قارب" : low.length === 2 ? "قاربا" : "قاربت"} على النفاد`;
  if (gone.length) out.push({ key: "stock", icon: "boxes", title: gone.length === 1 ? `${gone[0]}: لا متاح منه` : `${kinds(gone.length)}: لا متاح ${gone.length === 2 ? "منهما" : "منها"}`, note: [gone.length > 1 && some(gone), low.length > 0 && `و${ends}`].filter(Boolean).join("، ") || undefined, part: "out" });
  else if (low.length) out.push({ key: "stock", icon: "boxes", title: low.length === 1 ? `${low[0]} قارب على النفاد` : ends, note: low.length > 1 ? some(low) : undefined, part: "low" });
  const { today = 0, tomorrow = 0 } = it.later ?? {}, all = today + tomorrow;
  if (all) out.push({ key: "later", icon: "calendar", title: `${countAr(all, ORDERS)} ${all === 1 ? "مؤجل" : all === 2 ? "مؤجلان" : "مؤجلة"} ${today && tomorrow ? "لليوم وغد" : today ? "لهذا اليوم" : "ليوم غد"}` });
  return out;
}
