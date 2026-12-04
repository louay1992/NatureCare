// «إيداعات المحفظة» on the captain's side (investment section, server contract section 4). An investor asks to add
// cash to her investment wallet; the server assigns the request to her area's captain, who takes the cash and confirms
// what he actually received. The server credits her wallet with that amount and raises the captain's custody by the
// same amount, once, and answers with the receipt. The captain sees these requests only: nothing about participations
// or profits. Nothing here decides money: these rules read what the server sent, check what the captain typed before
// it is sent (a courtesy; the server checks again), and put refusals in his words.
// The opposite of a pickup request («طلب قبض»): there cash leaves his custody to a marketer, here cash enters it.
import { ascii, date, money } from "./model.ts";

export type InvestDepositStatus = "pending" | "confirmed" | "declined" | "cancelled";
export type InvestDepositState = "open" | "done";
export interface InvestDepositRow {
  id: string;
  deposit_no: number;
  reference: string;
  /** One of InvestDepositStatus today; a later server may add states, shown with their own `status_label`. */
  status: InvestDepositStatus | string;
  status_label: string;
  /** What the investor asked to deposit. */
  amount: number;
  currency: string;
  revision: number;
  created_at: string;
  name: string;
  phone?: string | null;
  area?: string | null;
  note?: string | null;
  /** What the captain actually took (confirmed rows). */
  received?: number | null;
  difference_reason?: string | null;
  custody_before?: number | null;
  custody_after?: number | null;
  confirmed_at?: string | null;
  decline_reason?: string | null;
  /** The administration corrected this confirmed deposit later: the row stays `confirmed`, and his custody ledger got
   *  an `invest_deposit_reversal` entry that took the amount out again. */
  reversed?: boolean | null;
}
export interface InvestDepositPage {
  custody: number;
  currency: string;
  counts: { open: number; done: number };
  total: number;
  offset: number;
  rows: InvestDepositRow[];
}
export interface InvestDepositReceipt {
  id: string;
  deposit_no: number;
  reference: string;
  name: string;
  requested: number;
  received: number;
  difference: number;
  difference_reason: string | null;
  currency: string;
  custody_before: number;
  custody_after: number;
  confirmed_at: string;
  /** Known only from a list row (the confirmation's own answer is always a standing receipt). */
  reversed?: boolean;
}

export const depositTabs: { key: InvestDepositState; label: string }[] = [
  { key: "open", label: "بانتظار الاستلام" },
  { key: "done", label: "المنتهية" },
];

const cents = (n: unknown) => Math.round(Number(n) * 100);
const finite = (n: unknown) => n !== null && n !== undefined && n !== "" && typeof n !== "boolean" && Number.isFinite(Number(n));

/** The list answer, only in the contract's shape; anything else is treated as «not available». */
export function validDepositPage(value: unknown): InvestDepositPage | undefined {
  const p = value as InvestDepositPage | null;
  if (!p || typeof p !== "object" || Array.isArray(p) || !Array.isArray(p.rows) || !finite(p.custody)) return undefined;
  if (!p.counts || !finite(p.counts.open) || !finite(p.counts.done)) return undefined;
  if (p.rows.some((r) => !r || typeof r.id !== "string" || !finite(r.amount))) return undefined;
  return {
    custody: Number(p.custody), currency: String(p.currency ?? ""), counts: { open: Number(p.counts.open), done: Number(p.counts.done) },
    total: finite(p.total) ? Number(p.total) : p.rows.length, offset: finite(p.offset) ? Number(p.offset) : 0, rows: p.rows,
  };
}
/** Tab counts from the server; unknown (not loaded, not available) is never shown as zero. */
export function depositCounts(page: InvestDepositPage | null | undefined) {
  return page ? { open: page.counts.open, done: page.counts.done } : null;
}
export const depositWaiting = (row: Pick<InvestDepositRow, "status">) => row.status === "pending";
/** What is still to collect: the waiting requests' amounts, only when every one of them is on this page. */
export function openTotal(page: InvestDepositPage | null | undefined): number | null {
  if (!page || page.offset !== 0 || page.rows.length !== page.total || page.rows.some((r) => !depositWaiting(r))) return null;
  return page.rows.reduce((sum, r) => sum + cents(r.amount), 0) / 100;
}

export type DepositTone = "info" | "success" | "warning" | "danger" | "neutral";
const looks: Record<InvestDepositStatus, { label: string; tone: DepositTone; icon: string }> = {
  pending: { label: "بانتظار الاستلام", tone: "info", icon: "hourglass" },
  confirmed: { label: "تم الاستلام", tone: "success", icon: "checkc" },
  declined: { label: "تعذّر الاستلام", tone: "warning", icon: "xc" },
  cancelled: { label: "أُلغي الطلب", tone: "neutral", icon: "x" },
};
/** A confirmed deposit the administration corrected afterwards. */
export const depositReversed = (row: Pick<InvestDepositRow, "status" | "reversed">) => row.status === "confirmed" && row.reversed === true;
/** The state's badge: the server's own word, with the app's meaning (four meanings only) and icon. A corrected
 *  deposit says so instead of «تم الاستلام»: the cash is no longer in his custody. */
export function depositLook(row: Pick<InvestDepositRow, "status" | "status_label" | "reversed">) {
  if (depositReversed(row)) return { label: "صحّحته الإدارة", tone: "warning" as DepositTone, icon: "undo" };
  const known = looks[row.status as InvestDepositStatus];
  if (!known) return { label: row.status_label || "حالة غير معروفة", tone: "neutral" as DepositTone, icon: "info" };
  return { ...known, label: row.status_label || known.label };
}

/** The typed amount as money: Arabic or Latin digits, optional thousands grouping, two decimals at most. */
export function parseAmount(text: string): number | null {
  const t = ascii(String(text ?? "")).replace(/[\s ‎‏]/g, "").replace(/٬/g, ",").replace(/٫/g, ".");
  if (!/^(\d+|\d{1,3}(,\d{3})+)(\.\d{1,2})?$/.test(t)) return null;
  const n = Number(t.replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
}
/** A server amount as the field's starting text: plain digits, no grouping. */
export const amountText = (n: number) => String(Math.round(Number(n) * 100) / 100);

export type ReceivedError = "empty" | "invalid" | "zero" | "more" | "reason" | "reason_long";
export interface ReceivedCheck {
  ok: boolean;
  received: number | null;
  /** received − requested, to the cent; negative when he took less. */
  difference: number;
  direction: "same" | "less" | "more";
  needsReason: boolean;
  /** What is sent as `p_reason`: the trimmed reason for a difference, null when the amounts match. */
  reason: string | null;
  error: ReceivedError | null;
  message: string;
}
const receivedMessages: Record<ReceivedError, string> = {
  empty: "اكتب المبلغ الذي استلمته.",
  invalid: "اكتب المبلغ بالأرقام، وبمنزلتين عشريتين على الأكثر.",
  zero: "لا يُسجَّل إيداع بمبلغ صفر. إن لم تستلم شيئاً فاختر «تعذّر الاستلام».",
  more: "المبلغ أكبر من المطلوب في الطلب. استلم المطلوب فقط؛ الزيادة تحتاج طلب إيداع جديداً من صاحبتها.",
  reason: "اكتب سبب الفرق بين المطلوب والمستلم.",
  reason_long: "سبب الفرق طويل؛ اختصره في 300 حرف.",
};
/** Before a confirmation is sent: what he typed as received, how it differs from the request, and whether the reason
 *  the server requires for a smaller amount is there. More than requested is refused here as the server refuses it. */
export function receivedCheck(row: Pick<InvestDepositRow, "amount">, text: string, reason: string): ReceivedCheck {
  const fail = (error: ReceivedError, received: number | null = null, difference = 0, direction: ReceivedCheck["direction"] = "same"): ReceivedCheck =>
    ({ ok: false, received, difference, direction, needsReason: direction !== "same", reason: null, error, message: receivedMessages[error] });
  if (!String(text ?? "").trim()) return fail("empty");
  const received = parseAmount(text);
  if (received === null) return fail("invalid");
  if (received <= 0) return fail("zero", received);
  const delta = cents(received) - cents(row.amount);
  const difference = delta / 100, direction = delta === 0 ? "same" : delta < 0 ? "less" : "more";
  // The server records the requested amount or less on this request, never more.
  if (direction === "more") return fail("more", received, difference, direction);
  const why = String(reason ?? "").trim();
  if (direction !== "same" && why.length < 3) return fail("reason", received, difference, direction);
  if (direction !== "same" && why.length > 300) return fail("reason_long", received, difference, direction);
  return { ok: true, received, difference, direction, needsReason: direction !== "same", reason: direction === "same" ? null : why, error: null, message: "" };
}
/** «أقل من المطلوب بـ 50,000 ل.س»: the difference with its direction, never a bare signed number. */
export function differenceWords(difference: number, currency: string) {
  const delta = cents(difference);
  if (!delta) return "مطابق للمبلغ المطلوب";
  return `${delta < 0 ? "أقل من" : "أكثر من"} المطلوب بـ ${money(Math.abs(delta) / 100, currency)}`;
}

/** How the receipt moved his custody, from the server's two figures. `matches` is false when the change is not the
 *  received amount: the figures are still shown as sent, never corrected here. */
export function custodyChange(receipt: Pick<InvestDepositReceipt, "custody_before" | "custody_after" | "received">) {
  const delta = cents(receipt.custody_after) - cents(receipt.custody_before);
  return {
    before: Number(receipt.custody_before), after: Number(receipt.custody_after), delta: delta / 100,
    direction: (delta > 0 ? "up" : delta < 0 ? "down" : "none") as "up" | "down" | "none", matches: delta === cents(receipt.received),
  };
}

/** The server's answer to a confirmation: a receipt only when it carries what the contract promises. */
export function confirmOutcome(result: unknown): InvestDepositReceipt | null {
  const r = result as Partial<InvestDepositReceipt> | null;
  if (!r || typeof r !== "object" || typeof r.id !== "string" || !r.confirmed_at) return null;
  if (![r.requested, r.received, r.custody_before, r.custody_after].every(finite)) return null;
  return {
    id: r.id, deposit_no: Number(r.deposit_no), reference: String(r.reference || "NC-DEP-" + r.deposit_no), name: String(r.name ?? ""),
    requested: Number(r.requested), received: Number(r.received),
    difference: finite(r.difference) ? Number(r.difference) : (cents(r.received) - cents(r.requested)) / 100,
    difference_reason: r.difference_reason ? String(r.difference_reason) : null, currency: String(r.currency ?? ""),
    custody_before: Number(r.custody_before), custody_after: Number(r.custody_after), confirmed_at: String(r.confirmed_at),
  };
}
/** The same receipt from a confirmed row (the «المنتهية» list, or a re-read after a lost reply). */
export function receiptOf(row: InvestDepositRow | null | undefined): InvestDepositReceipt | null {
  if (!row || row.status !== "confirmed" || !row.confirmed_at) return null;
  if (![row.received, row.custody_before, row.custody_after].every(finite)) return null;
  return {
    id: row.id, deposit_no: row.deposit_no, reference: row.reference || "NC-DEP-" + row.deposit_no, name: row.name,
    requested: Number(row.amount), received: Number(row.received), difference: (cents(row.received) - cents(row.amount)) / 100,
    difference_reason: row.difference_reason || null, currency: row.currency, custody_before: Number(row.custody_before),
    custody_after: Number(row.custody_after), confirmed_at: row.confirmed_at, reversed: depositReversed(row),
  };
}
/** The server answers a decline with the row as it now stands: only `declined` is a recorded decline. */
export function declineOutcome(row: InvestDepositRow | null | undefined): InvestDepositRow | null {
  return row && typeof row === "object" && row.status === "declined" ? row : null;
}
/** Ready reasons for «تعذّر الاستلام»; he can also write his own. */
export const declineReasons = ["لم تردّ على الاتصال", "طلبت تأجيل الموعد", "المبلغ غير جاهز معها", "العنوان غير واضح"];
/** Before «تعذّر الاستلام» is sent: the reason the server requires, trimmed. */
export function declineCheck(text: string): { ok: boolean; reason: string | null; message: string } {
  const why = String(text ?? "").trim();
  if (why.length < 3) return { ok: false, reason: null, message: "اكتب سبب تعذّر الاستلام." };
  if (why.length > 300) return { ok: false, reason: null, message: "السبب طويل؛ اختصره في 300 حرف." };
  return { ok: true, reason: why, message: "" };
}

/** Whether the app shows its ways into «إيداعات المحفظة» at all, and how many wait. An older server, a switched-off
 *  section, or a captain who never had a deposit: nothing new appears anywhere. */
export function depositEntry(page: InvestDepositPage | null | undefined): { visible: boolean; open: number } {
  if (!page) return { visible: false, open: 0 };
  const open = Math.max(0, Number(page.counts.open) || 0), done = Math.max(0, Number(page.counts.done) || 0);
  return { visible: open + done > 0, open };
}

/** The request as the server has it now, from freshly read lists. null: both lists were read in full and it is in
 *  neither (no longer his). undefined: not known (a list could not be read, or has more pages than were read). */
export function locateDeposit(id: string, open: InvestDepositPage | null | undefined, done: InvestDepositPage | null | undefined): InvestDepositRow | null | undefined {
  const found = open?.rows.find((r) => r.id === id) ?? done?.rows.find((r) => r.id === id);
  if (found) return found;
  const whole = (p: InvestDepositPage | null | undefined) => !!p && p.offset === 0 && p.rows.length >= p.total;
  return whole(open) && whole(done) ? null : undefined;
}

/** The receipt as text to send to the requester: what she asked for, what was taken, the difference and its reason.
 *  The captain's own custody is never part of it. */
export function receiptShareText(r: InvestDepositReceipt) {
  const lines = [
    `NatureCare · ${r.reference}`, "وصل استلام إيداع محفظة", `صاحبة الطلب: ${r.name}`,
    `المبلغ المطلوب: ${money(r.requested, r.currency)}`, `المبلغ المستلم: ${money(r.received, r.currency)}`,
  ];
  if (cents(r.difference)) {
    lines.push(`الفرق: ${differenceWords(r.difference, r.currency)}`);
    if (r.difference_reason) lines.push(`سبب الفرق: ${r.difference_reason}`);
  }
  const at = date(r.confirmed_at);
  if (at) lines.push(at);
  if (r.reversed) lines.push("صحّحت الإدارة هذا الإيداع بعد تسجيله.");
  return lines.join("\n");
}

/** What a captain can see change while he confirms, named for the stale notice («تغيّر: المبلغ المطلوب»). */
export const depositFieldNames: Record<string, string> = {
  amount: "المبلغ المطلوب", name: "اسم صاحبة الطلب", phone: "رقم الهاتف", area: "المنطقة", note: "ملاحظة الطلب",
};
export function depositChanges(before: Partial<InvestDepositRow>, after: Partial<InvestDepositRow>) {
  const text = (row: Partial<InvestDepositRow>, k: string) => (k === "amount" ? String(cents(row.amount ?? 0)) : String(row[k as keyof InvestDepositRow] ?? ""));
  return Object.keys(depositFieldNames).filter((k) => text(before, k) !== text(after, k));
}

export type DepositRefusal = {
  kind: "stale" | "gone" | "off" | "network" | "access" | "other";
  title: string;
  detail: string;
  /** resend: the same call again (safe, the server never records it twice). review: look at the request again and
   *  decide again. refresh: only reload the list. null: nothing to do here. */
  retry: "resend" | "review" | "refresh" | null;
};
type Failure = { code?: string; message?: string; network?: boolean; access?: boolean };
/** A refused or unanswered confirmation (or decline), in the captain's words. `now` is the request as the server has
 *  it after the refusal (null: no longer in his lists; undefined: not re-read). What the record says now comes first,
 *  whatever code the refusal carried: the server answers a request it moved to another captain with a plain «طلب
 *  الإيداع غير موجود», a cancelled one with NC409. Then NC403 (the section or the cash channel is off) and NC409 (it
 *  changed since he read it). Any other refusal shows the server's own Arabic message. */
export function depositRefusal(error: Failure, now?: InvestDepositRow | null, action: "confirm" | "decline" = "confirm"): DepositRefusal {
  const m = error.message || "", code = String(error.code ?? "");
  const nothing = action === "confirm" ? "لم يُسجَّل أي استلام ولم تتغيّر عهدتك" : "لم يُسجَّل شيء";
  if (error.network || /تعذّر الاتصال|network|fetch|timeout|connection/i.test(m))
    return {
      kind: "network", title: "لم يصل ردّ الخادم", retry: "resend",
      detail: action === "confirm"
        ? "لم نتأكد بعد من تسجيل الاستلام. أعد المحاولة؛ لن يُسجَّل الإيداع مرتين ولن تزيد عهدتك مرتين."
        : "لم نتأكد بعد من تسجيل «تعذّر الاستلام». أعد المحاولة؛ لن يتكرر التسجيل.",
    };
  if (error.access) return { kind: "access", title: "لا تملك صلاحية هذا الإجراء الآن", detail: m || "سجّل الدخول من جديد ثم حاول.", retry: null };
  if (now?.status === "cancelled")
    return { kind: "gone", title: "أُلغي طلب الإيداع", retry: "refresh",
      detail: `ألغته صاحبته أو الإدارة قبل أن يصل تأكيدك، و${nothing}. لا تستلم المبلغ؛ وإن كنت استلمته فأعده لها وراجع الإدارة.` };
  if (now?.status === "confirmed")
    return { kind: "gone", title: "هذا الإيداع مسجَّل من قبل", retry: "refresh",
      detail: "سُجّل استلامه لدى الخادم ولن يُسجَّل مرتين. تجده في «المنتهية» مع وصله." };
  if (now?.status === "declined")
    return { kind: "gone", title: "سُجّل تعذّر استلام هذا الطلب من قبل", retry: "refresh", detail: "لم يتغيّر شيء الآن. تجده في «المنتهية» مع سببه." };
  // The contract's answer for a request that is no longer his (section 5.6) is this plain message; it decides even
  // when his finished list is longer than what was re-read, so the record itself could not be looked up.
  if (now === null || (now === undefined && /طلب الإيداع غير موجود/.test(m)))
    return { kind: "gone", title: "لم يعد هذا الطلب معك", retry: "refresh",
      detail: `أُسند إلى كابتن آخر أو أُغلق لدى الإدارة، و${nothing} باسمك. لا تستلم المبلغ؛ وإن كنت استلمته فراجع الإدارة.` };
  if (code === "NC403")
    return { kind: "off", title: "استلام إيداعات المحفظة متوقف الآن", detail: m || "أوقفت الإدارة هذه الخدمة أو لم تعد متاحة لحسابك.", retry: null };
  if (code === "NC409") {
    if (now && depositWaiting(now))
      return { kind: "stale", title: "تغيّر طلب الإيداع", retry: "review",
        detail: `عُدّل الطلب بعد أن فتحته، و${nothing}. حُدّثت البيانات أمامك؛ راجعها ثم قرّر من جديد.` };
    return { kind: "stale", title: "تغيّر طلب الإيداع", retry: "refresh", detail: `تغيّر الطلب بعد أن فتحته، و${nothing}. حدّث القائمة ثم راجعه.` };
  }
  return {
    kind: "other", title: action === "confirm" ? "تعذّر تسجيل الاستلام" : "تعذّر تسجيل أنك لم تستلم المبلغ",
    detail: m || "حاول مرة أخرى بعد قليل.", retry: "review",
  };
}

/** Notifications about a wallet deposit request (a new one for him, a cancelled one). Nothing else from the
 *  investment section ever reaches the captain. */
export const investNoticeKind = (kind: string) => /^invest_deposit/.test(String(kind || ""));
