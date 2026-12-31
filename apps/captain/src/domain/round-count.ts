// Closing a round is the captain's own check of his cash and his work (owner, 29 December 2026): what must be with him, what he
// counted, and where a difference may come from. Pure rules over the server's statement. When he closes, the server works out the
// same sum again and refuses a count that was made against an older one.
import { cashDue, money, openStatuses, statusLook } from "./model.ts";
import { clock, damascusDay, dayLabel, when, type Followup, type Round, type RoundCash, type RoundLine, type RoundSummary, type RoundWages } from "./operations34.ts";
import { actualCount, followupReview } from "./round-review.ts";
import { isShipping } from "./shipping.ts";
import type { Order, Withdrawal } from "./types.ts";

/** The notes he counts by, the largest first. */
export const cashNotes = [5000, 2000, 1000, 500, 200, 100, 50] as const;
const NOTES_MAX = 100000;
const cents = (n: number) => Math.round(Number(n) * 100);

/** A count in the making. It stays on his phone until he closes the round. */
export interface CountDraft {
  /** The beginning of its round: when that one is closed, the count is of no use. */
  from: string;
  by: "notes" | "sum";
  notes: Record<string, number>;
  /** Written as one sum. */
  sum: string;
  /** What he found in his Sham Cash account; null until he writes it, and the sum the statement expects stands there. */
  sham: string | null;
  /** His own money is counted with the administration's («مع أجوري»). */
  own: boolean;
  /** When he compared it, and the sum it was compared with. */
  done: { at: string; expected: number } | null;
}
export function newCount(from: string): CountDraft {
  return { from, by: "notes", notes: {}, sum: "", sham: null, own: false, done: null };
}
/** A count kept on the phone, for its own round only: what can be read of it. */
export function restoreCount(saved: unknown, from: string): CountDraft | null {
  if (!saved || typeof saved !== "object") return null;
  const v = saved as Record<string, unknown>, done = v.done as Record<string, unknown> | null | undefined;
  if (v.from !== from) return null;
  const notes = Object.entries((v.notes && typeof v.notes === "object" ? v.notes : {}) as Record<string, unknown>)
    .filter(([note, n]) => cashNotes.includes(Number(note) as (typeof cashNotes)[number]) && Number.isInteger(n) && Number(n) > 0 && Number(n) <= NOTES_MAX);
  return {
    from, by: v.by === "sum" ? "sum" : "notes", notes: Object.fromEntries(notes) as Record<string, number>,
    sum: typeof v.sum === "string" ? v.sum : "", sham: typeof v.sham === "string" ? v.sham : null, own: v.own === true,
    done: typeof done?.at === "string" && typeof done.expected === "number" ? { at: done.at, expected: done.expected } : null,
  };
}

/** His own money in the same drawer, in words, and what it holds beside his wages. */
export function ownMoney(round: Pick<RoundSummary, "cash" | "wages">) {
  const sales = Number(round.wages?.sales ?? 0), before = round.wages ? (cents(round.cash?.own ?? 0) - cents(round.wages.total) - cents(sales)) / 100 : 0;
  return { words: sales > 0 ? "أجورك وربح بيعك الخاص" : "أجورك", sales, before: Math.max(before, 0) };
}
/** What the count is compared with: all that must be with him, and his own money when it is counted together. Below zero when the
 *  administration owes him, as the server has it. */
export function mustHave(cash: RoundCash, own: boolean) {
  return (cents(cash.held) + (own ? cents(cash.own) : 0)) / 100;
}
/** What his Sham Cash account should hold of it. */
export function shamExpected(round: Pick<RoundSummary, "cash" | "wages">, own: boolean) {
  return (cents(round.cash?.sham ?? 0) + (own ? cents(round.wages?.sham ?? 0) : 0)) / 100;
}
export const notesTotal = (notes: CountDraft["notes"]) => Object.entries(notes).reduce((n, [note, count]) => n + Number(note) * count, 0);

export type Comparison = { cash: number; sham: number; total: number; expected: number; gap: number };
/** null until he has written something that can be read (zero is a count), and on a server that does not say what must be with him. */
export function comparison(round: Pick<RoundSummary, "cash" | "wages">, count: CountDraft): Comparison | null {
  if (!round.cash) return null;
  const byNotes = notesTotal(count.notes);
  const cash = count.by === "sum" ? actualCount(count.sum) : byNotes || (count.sham === null ? null : 0);
  const sham = count.sham === null ? shamExpected(round, count.own) : count.sham.trim() ? actualCount(count.sham) : 0;
  if (cash === null || sham === null) return null;
  const total = cents(cash) + cents(sham), expected = Math.max(cents(mustHave(round.cash, count.own)), 0);
  return { cash, sham, total: total / 100, expected: expected / 100, gap: (total - expected) / 100 };
}
/** The part of the sum that the records put in his Sham Cash account, while he has not looked in it: 0 once he did. */
export function shamUnseen(round: Pick<RoundSummary, "cash" | "wages">, count: CountDraft) {
  return count.sham === null ? Math.max(shamExpected(round, count.own), 0) : 0;
}
/** A sum as he types it, without the separators the app itself writes: a digit more leaves it readable. */
export const sumTyped = (text: string) => text.replace(/[,،٬\s]/g, "");
/** While he counts: the cash in his hand, the part of the sum that is not in his Sham Cash account, and what is still to find of it
 *  (below zero when there is more). */
export function countProgress(round: Pick<RoundSummary, "cash" | "wages">, count: CountDraft) {
  const cash = count.by === "sum" ? actualCount(count.sum) ?? 0 : notesTotal(count.notes);
  const sham = count.sham === null ? shamExpected(round, count.own) : actualCount(count.sham) ?? 0;
  const left = Math.max(cents(round.cash ? mustHave(round.cash, count.own) : 0), 0) - cents(sham);
  return { cash, target: Math.max(left, 0) / 100, rest: (left - cents(cash)) / 100 };
}
/** Out of date only when the sum that must be with him changed since: a movement that adds nothing leaves the count as it is. */
export function countState(round: Pick<RoundSummary, "cash" | "wages">, count: CountDraft): "none" | "started" | "compared" | "stale" {
  if (!round.cash || !comparison(round, count)) return "none";
  if (!count.done) return "started";
  return cents(count.done.expected) === cents(mustHave(round.cash, count.own)) ? "compared" : "stale";
}
/** `p_count` of captain_close_round. */
export function countPayload(round: Pick<RoundSummary, "cash" | "wages">, count: CountDraft) {
  const c = comparison(round, count);
  if (!c || !round.cash) return null;
  const notes = Object.fromEntries(Object.entries(count.notes).filter(([, n]) => n > 0));
  return { ...(count.by === "sum" ? { cash: c.cash } : { notes }), sham: c.sham, ...(shamUnseen(round, count) > 0 ? { sham_seen: false } : {}), own: count.own, expected: mustHave(round.cash, count.own) };
}

/** The first number of the statement. */
export function moneyWith(round: Pick<RoundSummary, "cash" | "money">): { kind: "held" | "none" | "owed"; value: number } {
  const held = Number(round.cash ? round.cash.held : round.money.closing);
  return { kind: held > 0 ? "held" : held < 0 ? "owed" : "none", value: Math.abs(held) };
}
/** From what he owes to what must be with him. */
export function heldLines(cash: RoundCash): RoundLine[] {
  return [
    { key: "handed", label: "سدّدتها وتنتظر التأكيد", value: -Number(cash.handed) },
    { key: "given", label: "سلّمتها لكابتن ولم يؤكدها", value: -Number(cash.given) },
    { key: "shipping", label: "نقد الشحن، يُعدّ وحده", value: -Number(cash.shipping) },
  ].filter((line) => line.value);
}
/** «من 9:10 ص حتى الآن» · «اليوم، من 9:10 ص إلى 4:33 م» · «من أمس، 8:10 م إلى اليوم، 8:33 م». `to` is null while the round is open. */
export function roundPeriod(from: string, to: string | null, now: number = Date.now()) {
  if (!to) return `من ${damascusDay(from) === damascusDay(now) ? clock(from) : when(from, now)} حتى الآن`;
  return damascusDay(from) === damascusDay(to) ? `${dayLabel(to, now)}، من ${clock(from)} إلى ${clock(to)}` : `من ${when(from, now)} إلى ${when(to, now)}`;
}
/** What he earned in the round, line by line; whatever a later server adds is told as «أجور أخرى». */
export function wageLines(wages: RoundWages): RoundLine[] {
  const lines: RoundLine[] = [
    { key: "orders", label: "أجور توصيل الطلبات", value: Number(wages.orders) },
    { key: "pickups", label: "أجور طلبات القبض", value: Number(wages.pickups) },
    { key: "gifts", label: "أجور توصيل الجوائز", value: Number(wages.gifts) },
    { key: "exchanges", label: "أجور التبديل", value: Number(wages.exchanges) },
    { key: "incentives", label: "حافز التوصيل الشهري", value: Number(wages.incentives) },
  ];
  const rest = (cents(wages.total) - lines.reduce((n, l) => n + cents(l.value), 0)) / 100;
  return [...lines, { key: "rest", label: "أجور أخرى", value: rest }].filter((line) => line.value);
}
/** What stays in his round when he closes it, beside what the statement itself holds: the orders still to deliver, and the ones that
 *  wait for a follow-up. The shipping orders have their own accounts. */
export function stillInRound(round: Pick<RoundSummary, "postponed" | "delivered" | "returns">, orders: Order[], followups: Followup[]) {
  const mine = orders.filter((o) => !isShipping(o)), later = followupReview(round, mine, followups);
  const told = new Set([...round.postponed, ...round.returns].map((x) => x.order_id).concat(later.map((o) => o.id)));
  return { later, open: mine.filter((o) => openStatuses.includes(o.status) && !told.has(o.id)) };
}
/** A closed statement in the list, whichever server wrote it; null where it does not say. */
export function roundFacts(r: Round) {
  return {
    delivered: r.counts?.delivered ?? r.snapshot.delivered?.length ?? 0,
    wages: r.snapshot.wages?.total ?? null,
    must: r.snapshot.cash ? Math.max(Number(r.snapshot.cash.held), 0) : null,
    owed: Number(r.snapshot.money.closing),
    gap: r.cash_count?.gap ?? null,
  };
}
const moved = (round: Pick<RoundSummary, "money" | "operations_count">) =>
  (round.operations_count ?? (cents(round.money.closing) === cents(round.money.opening) ? 0 : 1)) > 0;
/** Whether money that waits for an answer is counted with his cash now; nothing about stock. */
export function pendingCount(p: NonNullable<RoundSummary["pendingPeer"]>[number]) {
  if (p.kind !== "cash") return "";
  if (p.direction === "in") return p.handed_over ? "لم تؤكد استلامه بعد، فلا تعدّه مع نقدك" : "لم يصلك بعد";
  return p.handed_over ? "سلّمته، فلا تعدّه مع نقدك" : "ما زال معك حتى تسلّمه، فعدّه مع نقدك";
}
/** Closed today, and nothing happened since: his day is done until something new comes. */
export function closedToday(round: Pick<RoundSummary, "delivered" | "money" | "operations_count" | "previous">, now: number = Date.now()) {
  return !!round.previous && !round.delivered.length && !moved(round) && damascusDay(round.previous.at) === damascusDay(now);
}
/** The day's end on «اليوم»: how many orders he delivered today, once none is left to deliver and one of them came after his last
 *  closing; 0 while there is nothing to offer. */
export function dayToClose(orders: Order[], closedAt: string | null, now: number = Date.now()) {
  if (orders.some((o) => o.status === "assigned" || o.status === "in_delivery")) return 0;
  const today = orders.filter((o) => o.status === "delivered" && o.delivered_at && damascusDay(o.delivered_at) === damascusDay(now));
  return !closedAt || today.some((o) => Date.parse(o.delivered_at!) > Date.parse(closedAt)) ? today.length : 0;
}
/** Nothing happened in it and nothing must be with him: there is no statement to keep yet. */
export function nothingToClose(round: Pick<RoundSummary, "delivered" | "money" | "operations_count" | "cash">) {
  return !round.delivered.length && !moved(round) && moneyWith(round).kind === "none";
}
/** What changed in the statement since he read it. «closed»: its round was closed meanwhile, on his other phone or by an answer that
 *  never reached this one, and this is the next. */
export function roundChange(read: RoundSummary, now: RoundSummary): { kind: "closed"; no: number | null } | { kind: "sum"; was: number; now: number } | { kind: "moved" } | null {
  if (read.from !== now.from) return { kind: "closed", no: now.previous?.round_no ?? null };
  const sum = (r: RoundSummary) => Math.max(Number(r.cash ? r.cash.held : r.money.closing), 0);
  if (cents(sum(read)) !== cents(sum(now))) return { kind: "sum", was: sum(read), now: sum(now) };
  return read.last_seq === now.last_seq ? null : { kind: "moved" };
}
/** What he is asked once before the round closes for good; null when it can close at once. «counted»: he found the whole sum and has
 *  not compared it yet. */
export function beforeClosing(round: RoundSummary, count: CountDraft, open: Order[]): "none" | "started" | "counted" | "stale" | "open" | null {
  const state = countState(round, count);
  if (state === "started" && countProgress(round, count).rest <= 0) return "counted";
  if (state === "started" || state === "stale") return state;
  if (state === "none" && Number(round.cash?.held ?? 0) > 0) return "none";
  return open.length ? "open" : null;
}

export type GapReason = { key: string; title: string; detail: string; go:
  | { to: "order"; id: string } | { to: "round"; id: string } | { to: "peer"; id: string } | { to: "pickups" } | { to: "payments" }
  | { to: "own" } | { to: "count" } | null };
const digits = (n: number) => money(n, "");
/** Where a difference may come from, out of the records of the round itself: the three likeliest, the strongest first. They are
 *  questions for him to check, never a verdict. `gap` is what he counted less what must be with him. */
export function gapReasons(round: RoundSummary, gap: number, count: CountDraft, orders: Order[],
  pickups: Pick<Withdrawal, "id" | "request_no" | "net" | "amount">[] = []): GapReason[] {
  const d = cents(gap), cash = round.cash;
  if (!d || !cash) return [];
  const over = d > 0, size = Math.abs(gap), wrote = count.sham !== null, sum = (n: number) => money(Math.abs(n), round.currency);
  const is = (...values: number[]) => values.some((v) => cents(v) !== 0 && cents(v) === d);
  const found: (GapReason & { weight: number; order?: string })[] = [];
  const add = (weight: number, key: string, title: string, detail: string, go: GapReason["go"], order?: string) => found.push({ weight, key, title, detail, go, order });

  const previous = round.previous;
  if (previous && is(Number(previous.gap ?? 0)))
    add(0, "previous", "الفرق نفسه من جولتك السابقة", `أغلقت الكشف رقم ${previous.round_no} ${over ? "بزيادة" : "بنقص"} ${sum(gap)}`,
      previous.id ? { to: "round", id: previous.id } : null);

  // His own money, or money that is counted apart, among the administration's.
  const shamWages = Number(round.wages?.sham ?? 0);
  if (!count.own && is(wrote ? cash.own : cash.own - shamWages))
    add(1, "own", `${ownMoney(round).words} ما زالت مع نقد الإدارة؟`, `لك في هذه الجولة ${sum(cash.own)}. اختر «مع أجوري» لتعدّهما معاً`, { to: "own" });
  if (!count.own && wrote && is(shamWages))
    add(1, "own_sham", "أجورك ضمن ما كتبته في شام كاش؟", `وصل منها ${sum(shamWages)} إلى حسابك مع قيمة الطلبات`, { to: "count" });
  if (is(cash.shipping_held))
    add(1, "shipping", "نقد الشحن مع نقد جولتك؟", `معك ${sum(cash.shipping_held)} من شركات الشحن، وتُعدّ وحدها`, { to: "count" });
  // Money on its way between hands.
  for (const p of round.pendingPeer ?? [])
    if (p.kind === "cash" && p.direction === "in" && p.handed_over && is(Number(p.amount ?? 0)))
      add(1, "peer_" + p.id, `نقد ${p.party || "كابتن آخر"} الذي لم تؤكده بعد؟`, `سلّمك ${sum(gap)}، ولا يدخل عهدتك حتى تؤكد استلامه`, { to: "peer", id: p.id });
  for (const p of round.pendingPayments ?? [])
    if (p.scope === "delivery" && is(Number(p.amount)))
      add(1, "payment_" + p.id, `الدفعة رقم ${p.request_no} ما زالت معك؟`, `سجّلت ${p.label} بقيمة ${sum(gap)}، وهي تنتظر التأكيد وخارج المطلوب`, { to: "payments" });
  for (const p of pickups)
    if (is(-Number(p.net), -Number(p.amount)))
      add(1, "pickup_" + p.id, `دفعت طلب القبض ${p.request_no} ولم تسجّله؟`, `ما زال مفتوحاً، والمبلغ الذي يُسلَّم فيه ${sum(Number(p.net))}`, { to: "pickups" });
  // Orders: delivered and never recorded, paid another way than recorded, changed or returned after he collected.
  for (const o of orders) {
    const due = cashDue(o);
    if (due > 0 && openStatuses.includes(o.status) && is(due, due - Number(o.delivery_fee || 0)))
      add(1, "open_" + o.id, `سلّمت الطلب ${o.order_no} ولم تسجّله؟`, `ما زال «${statusLook(o).label}»، وقيمته ${sum(due)}`, { to: "order", id: o.id }, o.id);
  }
  const bills = new Map(orders.map((o) => [o.id, o]));
  for (const x of round.delivered ?? []) {
    const go = { to: "order", id: x.order_id } as const, value = Number(x.amount), fee = Number(x.fee ?? 0);
    if (x.method === "admin" || x.method === "wallet") {
      const total = Number(bills.get(x.order_id)?.total ?? 0);
      if (total > 0 && is(total, total - fee))
        add(1, "paid_" + x.order_id, `استلمت نقداً قيمة الطلب ${x.order_no}؟`, `سُجّل أنه ${x.method === "admin" ? "دُفع للإدارة" : "مدفوع من الرصيد"}، وقيمته ${sum(total)}`, go, x.order_id);
    } else if (x.method === "sham") {
      if (!wrote && is(value, value + fee))
        add(1, "cash_" + x.order_id, `دفع زبون الطلب ${x.order_no} نقداً لا بشام كاش؟`, "سُجّل بشام كاش. اكتب ما تجده في حسابك", { to: "count" }, x.order_id);
      if (is(-value, -(value + fee)))
        add(wrote ? 1 : 2, "sham_" + x.order_id, `تحويل الطلب ${x.order_no} لم يصل إلى حسابك؟`, `دُفع بشام كاش، وقيمة منتجاته ${sum(value)}`, go, x.order_id);
    } else if (x.method === "cash") {
      if (is(-value) || (count.own && is(-(value + fee))))
        add(2, "order_" + x.order_id, `نقد الطلب ${x.order_no} في مكان آخر؟`, `الفرق يساوي ${is(-value) ? "قيمة منتجاته" : "ما حصّلته منه"}`, go, x.order_id);
      else if (!count.own && is(fee) && !found.some((f) => f.key === "wage"))
        add(2, "wage", "أجرة طلب واحد مع نقد الإدارة؟", `أجرة التوصيل ${sum(fee)}، مثل أجرة الطلب ${x.order_no}`, go);
    }
  }
  const back = new Set((round.operations ?? []).filter((x) => x.kind === "collection_reversal").map((x) => x.order_id));
  for (const x of round.operations ?? []) {
    if (!x.order_id || !is(-Number(x.amount))) continue;
    const go = { to: "order", id: x.order_id } as const;
    if (x.kind === "collection_reversal" && over)
      add(1, "back_" + x.order_id, `لم تُعد نقد الطلب ${x.order_no} إلى زبونه؟`, `أُرجع بعد تسليمه، وقيمة منتجاته ${sum(gap)}`, go, x.order_id);
    else if (x.kind === "collection_adjust" && !back.has(x.order_id))
      add(1, "edit_" + x.order_id, `حصّلت القيمة القديمة للطلب ${x.order_no}؟`, `${Number(x.amount) < 0 ? "نقصت" : "زادت"} قيمته ${sum(gap)} بعد تسليمه`, go, x.order_id);
  }
  // One note more or less, and last, two orders together.
  const note = Object.entries(count.by === "notes" ? count.notes : {}).find(([v, n]) => n > 0 && cents(Number(v)) === cents(size));
  if (note) add(3, "note", `ورقة ${digits(size)} واحدة ${over ? "زائدة" : "ناقصة"}؟`, `عددت ${digits(note[1])} من هذه الفئة. أعد عدّها وحدها`, { to: "count" });
  if (!found.length && !over) {
    const paid = (round.delivered ?? []).filter((x) => x.method === "cash");
    pairs: for (let i = 0; i < paid.length; i++) for (let j = i + 1; j < paid.length; j++)
      if (is(-(Number(paid[i].amount) + Number(paid[j].amount)))) {
        add(3, "pair", `نقد الطلبين ${paid[i].order_no} و${paid[j].order_no} في مكان آخر؟`, "الفرق يساوي قيمة منتجاتهما معاً", { to: "order", id: paid[i].order_id });
        break pairs;
      }
  }
  const named = new Set<string>();
  return found.map((f, i) => ({ f, i })).sort((a, b) => a.f.weight - b.f.weight || a.i - b.i)
    .filter(({ f }) => !f.order || (!named.has(f.order) && !!named.add(f.order))).slice(0, 3)
    .map(({ f: { key, title, detail, go } }) => ({ key, title, detail, go }));
}
