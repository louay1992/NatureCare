// Financial requests use the server's aggregate and per-scope holds. Electronic Sham Cash requests
// are verified against the inbound transfer. Legacy receipt rules apply to other request types.
import { ascii, money } from "./model.ts";

export type RequestKind = "transfer" | "expense";
export type TransferMethod = "cash" | "postal" | "shamcash";
export type RequestStatus = "pending" | "approved" | "rejected" | "cancelled";
export type RequestScope = "delivery" | "shipping";
export type RequestTone = "warning" | "success" | "danger" | "neutral";

export interface PaymentProof { id: string; bucket: string; path: string; mime_type?: string | null }
export interface PaymentRequestRow {
  id: string;
  request_no: number;
  kind: RequestKind;
  method: TransferMethod | null;
  label: string;
  amount: number;
  scope: RequestScope;
  note: string | null;
  /** One of RequestStatus today; an unknown later state is shown neutrally. */
  status: RequestStatus | string;
  created_at: string;
  decided_at?: string | null;
  reason?: string | null;
  balance_at_submit?: number | null;
  proof?: PaymentProof | null;
  tsa_managed?: boolean;
  tsa_review?: boolean;
}
export interface PaymentRequestsBalance { total: number; shipping: number; delivery: number; pending: number; pending_delivery?: number; pending_shipping?: number }
export interface PaymentRequestsPage { tsa_primary?: string; tsa_link?: string; tsa_enabled?: boolean; tsa_online?: boolean; balance: PaymentRequestsBalance; rows: PaymentRequestRow[] }

export const requestKinds: { key: RequestKind; label: string; hint: string; icon: string }[] = [
  { key: "transfer", label: "تحويل للشركة", hint: "دفعة سدّدتها مما عليك", icon: "cash" },
  { key: "expense", label: "مصاريف عمل", hint: "شيء اشتريته أو دفعته لإتمام العمل", icon: "receipt" },
];
export const transferMethods: { key: TransferMethod; label: string; hint: string; icon: string }[] = [
  { key: "cash", label: "نقدي", hint: "سلّمتها يداً بيد", icon: "cash" },
  { key: "postal", label: "حوالة بريدية", hint: "مع صورة الإيصال", icon: "receipt" },
  { key: "shamcash", label: "شام كاش", hint: "مع صورة الإشعار", icon: "wallet" },
];
export const scopeLabels: Record<RequestScope, string> = { delivery: "رصيد التوصيل", shipping: "رصيد الشحن" };

const states: Record<RequestStatus, { label: string; tone: RequestTone; text: string }> = {
  pending: { label: "قيد التأكيد", tone: "warning", text: "بانتظار موافقة الإدارة. لم يُخصم من رصيدك بعد." },
  approved: { label: "معتمد", tone: "success", text: "وافقت الإدارة وخُصم المبلغ من رصيدك." },
  rejected: { label: "مرفوض", tone: "danger", text: "رفضته الإدارة ولم يُخصم شيء من رصيدك." },
  cancelled: { label: "ألغيته", tone: "neutral", text: "ألغيت الطلب ولم يُخصم شيء من رصيدك." },
};
export function requestState(status: string) {
  return states[status as RequestStatus] ?? { label: "حالة أخرى", tone: "neutral" as RequestTone, text: "" };
}
export function rowState(row: PaymentRequestRow) {
  if (row.tsa_managed && row.status === "pending") return {
    tone: "warning" as const, label: row.tsa_review ? "قيد المراجعة" : "بانتظار الحوالة",
    text: row.tsa_review ? "تراجع الإدارة الحوالة. لا تُعد التحويل." : "تابع بالرمز نفسه. إذا أرسلت المبلغ فلا تُعد التحويل.",
  };
  if (row.tsa_managed && row.status === "approved") return {
    tone: "success" as const, label: "مدفوع", text: "وصلت الحوالة وخُصمت من عهدتك.",
  };
  return requestState(row.status);
}
export const requestTabs: { key: "pending" | "all"; label: string }[] = [
  { key: "pending", label: "قيد التأكيد" },
  { key: "all", label: "كل الطلبات" },
];

const finite = (n: unknown) => n !== null && n !== undefined && n !== "" && typeof n !== "boolean" && Number.isFinite(Number(n));

/** The list answer, only in the contract's shape; anything else is «not available» (never zero balances). */
export function validRequestsPage(value: unknown): PaymentRequestsPage | undefined {
  const p = value as PaymentRequestsPage | null;
  if (!p || typeof p !== "object" || Array.isArray(p) || !p.balance || !Array.isArray(p.rows)) return undefined;
  const b = p.balance;
  if (![b.total, b.shipping, b.delivery, b.pending].every(finite)) return undefined;
  if (p.rows.some((r) => !r || typeof r.id !== "string" || !finite(r.amount) || !finite(r.request_no))) return undefined;
  const scoped = finite(b.pending_delivery) && finite(b.pending_shipping)
    && Number(b.pending_delivery) >= 0 && Number(b.pending_shipping) >= 0
    && Math.abs(Number(b.pending_delivery) + Number(b.pending_shipping) - Number(b.pending)) < 0.001;
  return {
    tsa_primary: typeof p.tsa_primary === "string" ? p.tsa_primary : undefined,
    tsa_link: typeof p.tsa_link === "string" ? p.tsa_link : undefined,
    tsa_enabled: p.tsa_enabled === true, tsa_online: p.tsa_online === true,
    balance: { total: Number(b.total), shipping: Number(b.shipping), delivery: Number(b.delivery), pending: Number(b.pending),
      ...(scoped ? { pending_delivery: Number(b.pending_delivery), pending_shipping: Number(b.pending_shipping) } : {}) },
    rows: p.rows.map((r) => ({ ...r, amount: Number(r.amount), request_no: Number(r.request_no), scope: r.scope === "shipping" ? "shipping" : "delivery" })),
  };
}

/** What is photographed: required for a postal transfer and Sham Cash, optional for an expense, none for cash. */
export function proofNeed(kind: RequestKind, method: TransferMethod | null, electronic = false): "required" | "optional" | "none" {
  if (kind === "expense") return "optional";
  return method === "postal" || (method === "shamcash" && !electronic) ? "required" : "none";
}
export function proofSubject(kind: RequestKind, method: TransferMethod | null) {
  if (kind === "expense") return "فاتورة المصروف";
  return method === "shamcash" ? "إشعار التحويل" : "إيصال التحويل";
}
export function proofHint(kind: RequestKind, method: TransferMethod | null) {
  if (kind === "expense") return "ضع الفاتورة كاملة داخل الإطار، واجعل المبلغ والتاريخ واضحَين.";
  return method === "shamcash"
    ? "صوّر إشعار شام كاش أو اختر لقطة الشاشة، واجعل المبلغ ورقم العملية واضحَين."
    : "ضع إيصال الحوالة كاملاً داخل الإطار، واجعل المبلغ ورقم الحوالة واضحَين.";
}
/** A note is required for cash (to whom and where) and for an expense (what and why); optional otherwise. */
export function noteNeed(kind: RequestKind, method: TransferMethod | null): "required" | "optional" {
  return kind === "expense" || method === "cash" ? "required" : "optional";
}
export function noteLabel(kind: RequestKind, method: TransferMethod | null) {
  if (kind === "expense") return "تفاصيل المصروف";
  return method === "cash" ? "ملاحظة: لمن سلّمتها وأين" : "ملاحظة";
}
export function notePlaceholder(kind: RequestKind, method: TransferMethod | null) {
  if (kind === "expense") return "مثال: وقود للسيارة لجولة القدسية";
  return method === "cash" ? "مثال: سلّمتها لموظف المستودع صباح السبت" : "رقم العملية أو أي تفصيل يساعد الإدارة";
}

/** The amount as typed (Arabic or Latin digits, thousands commas); positive with at most two decimals, else null. */
export function parseAmount(text: string): number | null {
  const clean = ascii(String(text ?? "").trim()).replace(/[,٬\s]/g, "").replace("٫", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return null;
  const n = Number(clean);
  return n > 0 && n <= 9999999999.99 ? n : null;
}

/** What he can still declare on one balance: what he owes there, less what already waits for confirmation. */
export function requestRoom(balance: PaymentRequestsBalance, scope: RequestScope = "delivery") {
  const part = scope === "shipping" ? balance.shipping : balance.delivery;
  const held = scope === "shipping" ? balance.pending_shipping : balance.pending_delivery;
  // Old responses had only one hold. In that case conservatively reserve it in both limits.
  return Math.max(0, Math.round(100 * Math.min(balance.total - balance.pending, part - (held ?? balance.pending))) / 100);
}
/** The balance chooser shows only when he owes on the shipping balance too. */
export const showScope = (balance: PaymentRequestsBalance) => balance.shipping > 0 && balance.delivery > 0;

export function applicableScope(balance: PaymentRequestsBalance, choice: RequestScope) {
  if (showScope(balance)) return choice;
  return balance.shipping > 0 ? "shipping" : "delivery";
}

export interface RequestDraft { kind: RequestKind; method: TransferMethod | null; amount: string; note: string; proof: boolean; scope: RequestScope }
export type DraftField = "method" | "amount" | "note" | "proof";

/** The first problem per field, in the server's words, so what he reads here is what the server would say. */
export function draftErrors(d: RequestDraft, balance?: PaymentRequestsBalance, electronic = false): Partial<Record<DraftField, string>> {
  const out: Partial<Record<DraftField, string>> = {};
  const method = d.kind === "transfer" ? d.method : null;
  if (d.kind === "transfer" && !method) out.method = "اختر نوع العملية: نقدي أو حوالة بريدية أو شام كاش";
  const value = parseAmount(d.amount);
  if (!d.amount.trim()) out.amount = "اكتب قيمة الدفعة";
  else if (value === null) out.amount = "المبلغ غير صالح";
  else if (balance) {
    const room = requestRoom(balance, d.scope);
    if (value > room) out.amount = balance.pending > 0
      ? "المبلغ يتجاوز ما بقي عليك بعد الطلبات قيد التأكيد (" + money(room) + ")"
      : "المبلغ يتجاوز رصيدك المطلوب حالياً (" + money(room) + ")";
  }
  const note = d.note.trim();
  if (note.length > 500) out.note = "الملاحظة أطول من 500 حرف";
  else if (noteNeed(d.kind, method) === "required" && note.length < 3)
    out.note = d.kind === "expense" ? "اكتب تفاصيل المصروف: ماذا اشتريت أو دفعت ولماذا" : "اكتب ملاحظة عن الدفعة النقدية: لمن سلّمتها وأين";
  if (method && proofNeed(d.kind, method, electronic) === "required" && !d.proof)
    out.proof = method === "postal" ? "ارفع صورة إيصال الحوالة البريدية" : "ارفع صورة إشعار التحويل من شام كاش";
  return out;
}
export const draftFieldOrder: DraftField[] = ["method", "amount", "proof", "note"];
export const firstDraftError = (errors: Partial<Record<DraftField, string>>) => draftFieldOrder.find((f) => errors[f]);

/** What is sent: the method only for a transfer, the trimmed note or null, the proof only where it belongs. */
export function submitPayload(id: string, d: RequestDraft, proofId: string | null) {
  const method = d.kind === "transfer" ? d.method : null;
  return {
    p_id: id, p_kind: d.kind, p_method: method, p_amount: parseAmount(d.amount),
    p_note: d.note.trim() || null, p_proof: proofNeed(d.kind, method) === "none" ? null : proofId, p_scope: d.scope,
  };
}

export const requestTitle = (r: Pick<PaymentRequestRow, "request_no" | "label">) => "#" + r.request_no + " · " + r.label;
export const pendingRows = (rows: PaymentRequestRow[]) => rows.filter((r) => r.status === "pending");
export function visibleRows(rows: PaymentRequestRow[], tab: "pending" | "all") {
  return tab === "pending" ? pendingRows(rows) : rows;
}

/** After a submit: what happened, and that nothing moved yet. */
export function submittedText(r: Pick<PaymentRequestRow, "amount" | "kind">) {
  return (r.kind === "expense" ? "سُجّل المصروف " : "سُجّلت الدفعة ") + money(r.amount) + " وتنتظر تأكيد الإدارة. لن يُخصم من رصيدك قبل الموافقة.";
}

/** A photo's file name, readable in the console. */
export function proofFileName(kind: RequestKind, method: TransferMethod | null, mime: string, now: number = Date.now()) {
  const what = kind === "expense" ? "expense" : method ?? "transfer";
  return `payment-${what}-${now}.${mime === "image/png" ? "png" : "jpg"}`;
}

/** A refusal in his words: the server's Arabic message as is, a lost connection as a retry, anything else generic. */
export function requestRefusal(error: unknown) {
  const message = error instanceof Error ? error.message : String((error as { message?: string })?.message ?? "");
  if (/network|fetch|timeout|connection|STALLED/i.test(message)) return "تعذّر الاتصال بالخادم. تحقق من الإنترنت ثم أعد المحاولة؛ لن يُسجَّل الطلب مرتين.";
  if (/[؀-ۿ]/.test(message)) return message;
  return "تعذّر حفظ الطلب. أعد المحاولة.";
}
/** The answer never came: the request may have reached the administration, so it is asked about with the same reference. */
export function lostReply(error: unknown) {
  const message = error instanceof Error ? error.message : String((error as { message?: string })?.message ?? "");
  return /تعذّر الاتصال|network|fetch|timeout|connection|STALLED/i.test(message);
}
/** His list answers for a request whose own answer never came: the request itself, or the transfer that stands now on that custody (the server
 *  keeps one, under a number of its own). Nothing there: it is still not known. */
export function foundAmong(rows: PaymentRequestRow[], asked: { id: string; electronic: boolean; scope: RequestScope }) {
  return rows.find((r) => r.id === asked.id) ?? (asked.electronic ? rows.find((r) => r.tsa_managed && r.status === "pending" && r.scope === asked.scope) : undefined);
}
/** The pickups he still has to pay come out of the same custody: what they need, and what he can settle and still pay them. */
export function keepForPickups(room: number, amounts: number[]) {
  const need = Math.round(100 * amounts.reduce((sum, n) => sum + Number(n), 0)) / 100;
  return { need, free: Math.max(0, Math.round(100 * (room - need)) / 100) };
}
