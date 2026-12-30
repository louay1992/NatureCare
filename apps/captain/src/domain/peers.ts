// The words and the order of what moves between captains (the captain app's design, approved 29 December 2026): goods, money of the custody and
// requests are told as one list, from his side. Nothing here changes an amount or decides what is allowed: the server says that in `actions`.
import { dayWord, pieces, piecesOf } from "./goods.ts";
import { activePeerFilters } from "./filter-chips.ts";
import { peerAmount, peerUnits, type PeerContext, type PeerDraft, type PeerFilters, type PeerStatus, type PeerTransfer, type StockRequestRow } from "./peer-transfers.ts";

/** A product he came with: from its own page, to give it or to ask for it. */
export type Wanted = { id: string; name: string; image?: string | null };
export type DealState = "wait" | "diff" | "done" | "off";
export type Deal = {
  id: string; no: number; kind: "cash" | "stock" | "ask"; /** It comes to him, or it is asked of him. */ in: boolean; who: string; state: DealState; status: string; handed: boolean;
  amount: number; currency: string; units: number; kinds: number; at: string; moved: string; /** The transfer a request became. */ link: string | null; can: string[];
};
const states: Record<PeerStatus, DealState> = { pending: "wait", disputed: "diff", accepted: "done", rejected: "off", cancelled: "off", reversed: "off" };
export const dealOf = (x: PeerTransfer): Deal => ({
  id: x.id, no: x.transfer_no, kind: x.kind, in: !x.is_sender, who: x.is_sender ? x.receiver_name : x.sender_name, state: states[x.status] ?? "wait", status: x.status, handed: x.handed_over,
  amount: Number(x.amount) || 0, currency: x.currency, units: Number(x.units) || 0, kinds: Number(x.item_count) || 0, at: x.created_at, moved: x.updated_at, link: null, can: x.actions,
});
export const dealOfRequest = (x: StockRequestRow): Deal => ({
  id: x.id, no: x.request_no, kind: "ask", in: x.me_role === "provider", who: x.me_role === "provider" ? x.requester_name : x.provider_name, state: x.status === "requested" ? "wait" : x.status === "fulfilled" ? "done" : "off", status: x.status, handed: false,
  amount: 0, currency: "", units: Number(x.units) || 0, kinds: Number(x.item_count) || 0, at: x.created_at, moved: x.updated_at, link: x.transfer_id, can: x.actions,
});

/** Money is «المبلغ» and goods are «القطع»: the words around them follow. */
const isCash = (d: Pick<Deal, "kind">) => d.kind === "cash";
const them = (d: Pick<Deal, "kind">) => (isCash(d) ? "ه" : "ها");
const thing = (d: Pick<Deal, "kind">) => (isCash(d) ? "المبلغ" : "القطع");
const held = (d: Deal) => (isCash(d) ? "محجوز له، وما زال معك" : "محجوزة له، وما زالت معك");
export const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;
/** «لعمر», and «للحاج عمر». A name that only looks like it has «ال» («الياس») keeps its letters. */
export const toName = (name: string) => (/^ال(حاج|شيخ|أستاذ|استاذ|دكتور|سيد|مهندس|كابتن)/.test(name) ? "لل" + name.slice(2) : "ل" + name);

export function dealTitle(d: Deal, what: string) {
  if (d.kind === "ask") return d.in ? `${d.who} يطلب منك ${what}` : `طلبت من ${d.who} ${what}`;
  return d.in ? `${d.who} ${d.state === "done" ? "أعطاك" : "يعطيك"} ${what}` : `${d.state === "done" ? "أعطيت" : "تعطي"} ${d.who} ${what}`;
}
export function dealSays(d: Deal, today?: string) {
  const it = them(d);
  if (d.kind === "ask") {
    if (d.state === "wait") return d.in ? "راجع المتاح عندك ثم جهّزها" : "بانتظار رده";
    if (d.state === "done") return "صارت مناقلة";
    return d.status === "rejected" ? (d.in ? "اعتذرت عنها" : "اعتذر عنها") : d.in ? "ألغى طلبه" : "ألغيت طلبك";
  }
  if (d.state === "wait") return d.in ? (d.handed ? `سلّمك ${thing(d)}. عدّ${it} ثم أكّد` : `حجز${it} لك، ولم يسلّم${it} بعد`) : d.handed ? `سلّمت${it}، بانتظار أن يعدّ${it}` : held(d);
  if (d.state === "diff") return d.can.includes("correct") ? `أبلغ عن فرق. صحّح ${isCash(d) ? "المبلغ" : "العدد"}` : "فرق مسجّل، والقرار للإدارة";
  if (d.state === "done") return `تم الاستلام ${dayWord(damascus(d.moved), today)}`;
  if (d.status === "reversed") return `عكست${it} الإدارة بقيد`;
  return d.status === "rejected" ? `${d.in ? `رفضت${it}، ولم تستلم` : `رفض${it}، ولم يستلم`} شيئاً` : isCash(d) ? "أُلغي" : "أُلغيت";
}
const damascus = (at: string) => new Date(new Date(at).getTime() + 3 * 3_600_000).toISOString().slice(0, 10);

export const waitsOnMe = (d: Deal) => (d.state === "wait" && d.in) || (d.state === "diff" && d.can.includes("correct"));
export const splitDeals = (all: readonly Deal[]) => ({ me: all.filter(waitsOnMe), sent: all.filter((x) => !waitsOnMe(x)) });
export const mergeDeals = (transfers: readonly PeerTransfer[], requests: readonly StockRequestRow[]) => [...transfers.map(dealOf), ...requests.map(dealOfRequest)].sort((a, b) => (a.moved < b.moved ? 1 : a.moved > b.moved ? -1 : 0));

export type Segment = "me" | "sent" | "log";
/** Where a chosen state is to be looked for: what is over stands under «انتهت», what is not never does. Nothing: the page decides. */
export function segmentFor(status: string | undefined, now: Segment | undefined): Segment | undefined {
  if (!status || status === "all") return now;
  if (status === "pending" || status === "disputed") return now === "log" ? undefined : now;
  return "log";
}

/** The first sentence of an operation's page, and what it means for him. For money, `word` is what the figure under it is. */
export function dealLead(d: Deal): { word: string; sentence?: string } {
  const it = them(d), mine = isCash(d) ? "عهدتك" : "مخزونك", f = isCash(d) ? "" : "ت";
  if (d.state === "wait") {
    if (d.in) return isCash(d) ? { word: `كتب ${d.who} أنه ${d.handed ? "سلّمك" : "يعطيك"}` } : { word: `عُدّ ${piecesOf(d.units)}`, sentence: "علّم ما وصل كاملاً، أو المس الصنف لتكتب ما وصلك." };
    return d.handed ? { word: `بانتظار أن يعدّ${it} ${d.who}`, sentence: `${isCash(d) ? "يبقى على عهدتك" : "تبقى في رصيدك"} حتى يؤكد، ولا تستطيع إلغاء${it} وحدك بعد التسليم.` } : { word: held(d), sentence: `سجّل التسليم حين تعطيه ${thing(d)} بيدك.` };
  }
  if (d.state === "diff") return { word: `وصل ${isCash(d) ? "مبلغ" : "عدد"} مختلف`, sentence: d.can.includes("correct") ? `الحجز قائم حتى تصحّح ${isCash(d) ? "المبلغ" : "العدد"}.` : "الحجز قائم حتى تطابق الإدارة ما سجّلتماه. لم يتغيّر رصيد أي منكما." };
  if (d.state === "done") return { word: d.in ? `دخل${f} ${mine}` : `خرج${f} من ${mine}` };
  if (d.status === "reversed") return { word: "عكست الإدارة العملية", sentence: "سُجّل قيد معاكس لها، وعاد كل رصيد إلى ما كان قبلها." };
  return { word: d.status === "rejected" ? (d.in ? `رفضت${it} قبل الاستلام` : `رفض${it} ${d.who}`) : "أُلغيت العملية", sentence: "لم يتغيّر رصيد أي منكما." };
}

type Counted = { product_id: string; qty: number };
/** What he counted himself against what was sent. Nothing is agreed until every line is counted. */
export function countDeal(items: readonly Counted[], counts: Record<string, number>) {
  const done = items.filter((x) => counts[x.product_id] != null), off = done.filter((x) => counts[x.product_id] !== x.qty).map((x) => x.product_id), all = done.length === items.length;
  return { counted: done.length, of: items.length, all, same: all && !off.length, off, came: done.reduce((n, x) => n + counts[x.product_id], 0) };
}
/** How much of what a captain asks for is with him now. */
export function requestStanding(items: readonly { qty: number; available?: number }[]) {
  const of = items.reduce((n, x) => n + x.qty, 0), has = items.reduce((n, x) => n + Math.min(x.qty, Math.max(0, Number(x.available) || 0)), 0), whole = has === of;
  return { has, of, whole, word: whole ? "عندك كل ما طلبه" : has ? `عندك ${has} من ${of}` : "لا يتوفر عندك شيء منه" };
}

/** What stops an amount, said by its own limit while he writes. `peerPayload` stays the guard before anything is sent. */
export function cashWrong(value: string, context: Pick<PeerContext, "cash" | "max_amount" | "daily_remaining">, money: (n: number) => string, correcting = false) {
  if (!value.trim()) return "";
  let n: number;
  try { n = Number(peerAmount(value)); } catch (e) { return (e as Error).message; }
  if (!correcting && n > Number(context.cash.available)) return `المتاح للتحويل ${money(Number(context.cash.available))}`;
  if (context.max_amount != null && n > Number(context.max_amount)) return `الحد في المرة الواحدة ${money(Number(context.max_amount))}`;
  if (!correcting && context.daily_remaining != null && n > Number(context.daily_remaining)) return `بقي من حدك اليوم ${money(Number(context.daily_remaining))}`;
  return "";
}

/** One line of what happened. The one who gives sends, hands over, corrects and cancels; the one who receives counts, reports and refuses. */
export function dealEvent(d: Deal, action: string) {
  const it = them(d), out = !d.in;
  if (d.kind === "ask") return ({ request: d.in ? "طلب منك" : "طلبت منه", fulfill: d.in ? "جهّزت الطلب" : "جهّز طلبك", reject: d.in ? "اعتذرت عن الطلب" : "اعتذر عن الطلب", cancel: d.in ? "ألغى طلبه" : "ألغيت طلبك" } as Record<string, string>)[action] ?? "حُدّث الطلب";
  return ({
    send: out ? `أرسلت${it} وحجزت${it}` : `حجز${it} لك`, handover: out ? `سلّمت${it} بيدك` : `سجّل أنه سلّم${it}`, accept: out ? `عدّ${it} واستلم${it}` : `عددت${it} واستلمت${it}`, dispute: out ? "أبلغ عن فرق" : "أبلغت عن فرق",
    reject: out ? `رفض${it} قبل الاستلام` : `رفضت${it} قبل الاستلام`, cancel: out ? `ألغيت${it} قبل التسليم` : `ألغا${it} قبل التسليم`, correct: out ? `صحّحت${it} وأعدت إرسال${it}` : `صحّح${it} وأعاد إرسال${it}`,
    admin_return: "أثبتت الإدارة الإرجاع", admin_accept: `طابقت${it} الإدارة`, reverse: `عكست${it} الإدارة بقيد`, remind: "وصل تذكير بالعملية", escalate: "رُفعت إلى الإدارة",
  } as Record<string, string>)[action] ?? "حُدّثت العملية";
}
/** Who did it: the two captains are told apart by the action, the administration by its name. */
export const didIt = (d: Deal, action: string) => (d.kind === "ask" ? (["request", "cancel"].includes(action) ? !d.in : d.in) : ["send", "handover", "correct", "cancel"].includes(action) ? !d.in : ["accept", "dispute", "reject"].includes(action) && d.in);

/** The reason he chose and what he added, as the one note the server keeps. */
export const disputeNote = (why: string, more: string) => [why, more.trim()].filter(Boolean).join("، ").slice(0, 500);

export function draftSays(draft: PeerDraft, who: string | undefined, money: (n: number) => string) {
  const units = peerUnits(draft), amount = Number(draft.amount) || 0, what = draft.kind === "cash" ? (amount ? money(amount) : "") : units ? pieces(units) : "";
  return [who, what].filter(Boolean).join("، ") || "لم تختر شيئاً بعد";
}

export type DealFilters = { kind: "all" | "stock" | "cash" | "ask"; status: PeerStatus | "all"; captain_id?: string; from?: string; to?: string };
export const everyDeal: DealFilters = { kind: "all", status: "all" };
export const dealKinds: Record<DealFilters["kind"], string> = { all: "الكل", stock: "بضاعة", cash: "نقد", ask: "طلبات بضاعة" };
export const dealStates: Record<DealFilters["status"], string> = { all: "الكل", pending: "بانتظار", disputed: "فيها فرق", accepted: "تمت", rejected: "رُفضت", cancelled: "أُلغيت", reversed: "عُكست" };
const askedAs: Partial<Record<DealFilters["status"], string>> = { pending: "requested", accepted: "fulfilled", rejected: "rejected", cancelled: "cancelled" };
const stillOpen = (status: DealFilters["status"]) => status === "pending" || status === "disputed";
/** What the server is asked for: what is still open, or what is over. The two kinds of operation are two lists there. `open` is both of its open
 *  states at once. Nothing is asked where what he chose cannot stand. */
export function dealAsk(f: DealFilters, part: "open" | "log", search: string): { transfers?: Omit<PeerFilters, "status"> & { status: PeerStatus | "open" | "all" }; requests?: Record<string, unknown> } {
  if (f.status !== "all" && stillOpen(f.status) !== (part === "open")) return {};
  const some = { ...(f.captain_id ? { captain_id: f.captain_id } : {}), ...(f.from ? { from: f.from } : {}), ...(f.to ? { to: f.to } : {}) }, direction = part === "open" ? "all" as const : "history" as const, whole = part === "open" ? "open" as const : "all" as const;
  const asked = f.status === "all" ? whole : askedAs[f.status];
  return {
    ...(f.kind === "ask" ? {} : { transfers: { kind: f.kind, direction, status: f.status === "all" ? whole : f.status, ...some, search } }),
    ...(f.kind === "stock" || f.kind === "cash" || !asked ? {} : { requests: { direction, status: asked, ...some, search } }),
  };
}
/** The two lists as one, only as far down as nothing unread can stand between two lines. */
export function knownDeals(transfers: readonly PeerTransfer[], requests: readonly StockRequestRow[], more: { transfers?: boolean; requests?: boolean }) {
  const ends = [more.transfers && transfers.at(-1)?.updated_at, more.requests && requests.at(-1)?.updated_at].filter(Boolean) as string[], end = ends.sort().at(-1);
  return mergeDeals(transfers, requests).filter((x) => !end || x.moved >= end);
}
export type DealFilterKey = "kind" | "status" | "period" | "captain";
/** What is on, in the order of the window. The captain and the days say themselves as they do elsewhere. */
export function dealChips(f: DealFilters, captains: readonly { id: string; name: string }[], today: string): { key: DealFilterKey; label: string }[] {
  const rest = activePeerFilters({ from: f.from, to: f.to, captain_id: f.captain_id }, captains, today).map(({ key, label }) => ({ key, label }));
  return [...(f.kind === "all" ? [] : [{ key: "kind" as const, label: dealKinds[f.kind] }]), ...(f.status === "all" ? [] : [{ key: "status" as const, label: dealStates[f.status] }]), ...rest];
}
export function clearDeal(f: DealFilters, key: DealFilterKey | "all"): DealFilters {
  if (key === "all") return everyDeal;
  const next = { ...f };
  if (key === "kind") next.kind = "all";
  if (key === "status") next.status = "all";
  if (key === "period") { delete next.from; delete next.to; }
  if (key === "captain") delete next.captain_id;
  return next;
}
