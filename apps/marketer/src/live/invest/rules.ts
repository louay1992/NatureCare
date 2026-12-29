// Client-side courtesy rules of the investment section. Pure, no React (tests/invest-rules.test.ts).
// Every check here only saves a round trip: the server repeats all of them and its answer is the one shown.
import { localPhone } from "../model.ts";
import type { Campaign, Direction, InvestProduct } from "./types.ts";

// ---- Amounts ----------------------------------------------------------------------------------------------
/** The plain figure of an amount field («50000» or «50000.5»), or null while it is empty or not a number. */
export function parseAmount(raw: string): number | null {
  if (!raw || !/^\d+(\.\d{0,2})?$/.test(raw)) return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}

const money = (n: number) => String(Math.round(n * 100) / 100).replace(/\B(?=(\d{3})+(?!\d))/g, ",");

/** Why this amount cannot be previewed yet, or "" (the server still decides). `touched`: she has typed something. */
export function amountProblem(amount: number | null, limits: { min?: number | null; max?: number | null; available?: number; availableName?: string }, currency: string, touched = true): string {
  if (amount == null) return touched ? "اكتبي المبلغ بالأرقام." : "";
  if (amount <= 0) return "اكتبي مبلغاً أكبر من صفر.";
  if (limits.min != null && amount < limits.min) return `أقل مبلغ ${money(limits.min)} ${currency}.`;
  if (limits.max != null && amount > limits.max) return `أعلى مبلغ ${money(limits.max)} ${currency}.`;
  if (limits.available != null && amount > limits.available) return `المبلغ أكبر من المتاح في ${limits.availableName ?? "الحساب"} (${money(limits.available)} ${currency}).`;
  return "";
}

/** The allowed range of a deposit as a hint; the server may set no upper limit (`max: null`). */
export function rangeHint(limits: { min?: number | null; max?: number | null }, currency: string): string {
  const min = limits.min != null && limits.min > 0 ? `${money(limits.min)} ${currency}` : "", max = limits.max != null ? `${money(limits.max)} ${currency}` : "";
  return min && max ? `من ${min} إلى ${max}` : min ? `أقل مبلغ ${min}` : max ? `أعلى مبلغ ${max}` : "";
}

/** The other direction of a transfer. */
export const flip = (direction: Direction): Direction => (direction === "to_invest" ? "to_wallet" : "to_invest");

// ---- Writes: what a failed call means for its pending draft --------------------------------------------------
export type WriteProblem = { definitive?: boolean; connection?: boolean; code?: string; status?: number; message?: string };
/**
 * - `moved` (NC409): the record or its terms changed since she read them. The draft is dropped; reload and let her decide again.
 * - `off` (NC403): the section or the channel was switched off, or the account is no longer eligible. The draft is dropped.
 * - `refused`: the server said no for good. The draft is dropped; its message is shown.
 * - `lost`: no answer arrived. Nothing is known: the draft is KEPT and the same call repeats with the same UUID.
 */
export type WriteOutcome = "moved" | "off" | "refused" | "lost";
export function writeOutcome(problem: WriteProblem): WriteOutcome {
  if (problem.code === "NC409") return "moved";
  if (problem.code === "NC403") return "off";
  return problem.definitive ? "refused" : "lost";
}
export const keepsDraft = (outcome: WriteOutcome) => outcome === "lost";

/** Said while nothing is known. The check that follows only READS by the operation's own number; it sends nothing. */
export const lostReplyNote = "لم يصلنا ردّ الخادم، فلا نعرف بعد هل نُفِّذت العملية. التحقق يسأل الخادم عنها برقمها فقط، ولا ينفّذ شيئاً.";
/** The check answered: the server has no such operation. Only her explicit choice sends it now. */
export const absentNote = "سألنا الخادم: هذه العملية لم تُنفَّذ. لن تُرسل إلا إذا اخترتِ تنفيذها الآن.";
/** No read exists for this operation: the only way to know is to send it again under its own number. */
export const uncheckableNote = "لم يصلنا ردّ الخادم، فلا نعرف بعد هل نُفِّذت العملية. إرسالها من جديد يستعمل رقمها نفسه: إن كانت نُفِّذت يعيد الخادم نتيجتها دون تكرار.";
export const oldDraftNote = "مضى على هذه المحاولة أكثر من يوم. لن تُنفَّذ إلا إذا طلبتِ ذلك الآن.";
export const checkFailedNote = "تعذّر التحقق الآن. تحققي من الإنترنت وأعيدي المحاولة.";
export const localSaveNote = "تعذّر حفظ العملية على الهاتف، لم يُرسل شيء.";

/** A draft older than a day is never sent again on its own: it is only offered. */
export const DRAFT_MAX_AGE_MS = 24 * 60 * 60 * 1000;
export const draftIsOld = (draft: { at: number }, now: number) => !Number.isFinite(draft.at) || now - draft.at > DRAFT_MAX_AGE_MS;
/**
 * What the pending screen offers. `checkable`: a read by the operation's own number exists. `absent`: that read
 * answered that the server has no such operation.
 * - "check": only the read-only check is offered (nothing is sent).
 * - "ask": she is asked plainly «نفّذيها الآن / لا أريدها»; sending is her explicit choice.
 */
export const pendingStep = (checkable: boolean, absent: boolean): "check" | "ask" => (checkable && !absent ? "check" : "ask");
/** What a failed read-only check means: the server answered that it has no such operation, or nothing is known. */
export const checkOutcome = (problem: WriteProblem): "absent" | "unknown" => (problem.definitive && !problem.connection ? "absent" : "unknown");

/** Only the transfer receipt RPC's precise "missing" answer permits an explicit choice.
 * Missing endpoints, policy failures and other application errors leave the receipt unknown. */
export const transferNotFound = (problem: WriteProblem) =>
  problem.definitive === true && !problem.connection && problem.status === 400 &&
  problem.code === "P0001" && /^التحويل غير موجود[.]?$/.test(problem.message ?? "");
export const movedNote = "تغيّرت البيانات منذ عرضها. حدّثنا الصفحة بآخر ما لدى الخادم؛ راجعيها ثم قرّري من جديد.";
export const offNote = "هذه الخدمة غير متاحة الآن.";

/** A pending write kept on the phone until its answer arrives: the UUID never changes for the same intent. */
export type PendingWrite<T> = { id: string; at: number } & T;
export const draftKey = (owner: string, kind: "transfer" | "cash" | "shamcash" | "shamcashSubmit" | "selected" | "collective" | "collectiveCancel" | "basket" | "depositCancel") =>
  `invest.pending.${kind}.${owner}`;
/** A stored draft as written, or null when the value is not one (older or damaged). */
export function readDraft<T>(raw: unknown, valid: (value: Record<string, unknown>) => boolean): PendingWrite<T> | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Record<string, unknown>;
  if (typeof value.id !== "string" || !/^[0-9a-f-]{36}$/i.test(value.id)) return null;
  return valid(value) ? (value as PendingWrite<T>) : null;
}

// ---- Pieces and shares ---------------------------------------------------------------------------------------
export type Bounds = { min: number; max: number; possible: boolean };
/** How many pieces she may choose now: at least the minimum, at most what her cap and the fundable quantity leave. */
export function pieceBounds(product: Pick<InvestProduct, "min_pieces" | "cap_remaining" | "fundable" | "can_invest">): Bounds {
  const min = Math.max(1, Math.floor(product.min_pieces || 1));
  const max = Math.max(0, Math.floor(Math.min(product.cap_remaining, product.fundable)));
  return { min, max, possible: product.can_invest && max >= min };
}
/** How many shares she may ask for: the campaign's own limits and what is left (the server decides her total). */
export function shareBounds(campaign: Pick<Campaign, "min_shares" | "max_shares" | "remaining_shares" | "status">): Bounds {
  const min = Math.max(1, Math.floor(campaign.min_shares || 1));
  const max = Math.max(0, Math.floor(Math.min(campaign.max_shares, campaign.remaining_shares)));
  return { min, max, possible: campaign.status === "open" && max >= min };
}
export const clampCount = (value: number, bounds: Bounds) => Math.min(Math.max(Math.round(value), bounds.min), Math.max(bounds.min, bounds.max));
/** A typed count (Latin, Arabic-Indic or Persian digits), or null while the box is empty. */
export function parseCount(text: string): number | null {
  const digits = text.replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 1632)).replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 1776)).replace(/\D/g, "");
  if (!digits) return null;
  return Math.min(Number(digits), 99999);
}
export function countProblem(value: number | null, bounds: Bounds, unit: "pieces" | "shares"): string {
  const one = unit === "pieces" ? "قطعة" : "حصة";
  if (value == null) return `اكتبي عدد ${unit === "pieces" ? "القطع" : "الحصص"}.`;
  if (value < bounds.min) return `أقل عدد ${bounds.min} ${one}.`;
  if (value > bounds.max) return `أكثر ما يمكن الآن ${bounds.max} ${one}.`;
  return "";
}

// ---- Deposit forms -------------------------------------------------------------------------------------------
export type CashForm = { amount: number | null; area: string; name: string; phone: string; note: string };
export function cashProblems(form: CashForm, limits: { min: number; max: number | null }, currency: string): Partial<Record<"amount" | "area" | "name" | "phone" | "note", string>> {
  const out: Partial<Record<"amount" | "area" | "name" | "phone" | "note", string>> = {};
  const amount = amountProblem(form.amount, limits, currency);
  if (amount) out.amount = amount;
  if (!form.area) out.area = "اختاري منطقة التسليم.";
  if (form.name.trim().replace(/\s+/g, " ").length < 2) out.name = "اكتبي اسم من يسلّم المبلغ.";
  if (!/^09\d{8}$/.test(localPhone(form.phone))) out.phone = "اكتبي رقماً سورياً من 10 خانات يبدأ بـ 09.";
  if (form.note.length > 300) out.note = "الملاحظة أطول من 300 حرف.";
  return out;
}

/** The transfer reference as she copied it from Sham Cash: trimmed, inner spaces kept single. */
export const cleanReference = (text: string) => text.trim().replace(/\s+/g, " ");
export function referenceProblem(text: string): string {
  const value = cleanReference(text);
  if (!value) return "اكتبي رقم عملية التحويل كما يظهر في شام كاش.";
  if (value.length < 4) return "رقم العملية أقصر من المتوقع. راجعيه.";
  if (value.length > 80) return "رقم العملية أطول من المتوقع. راجعيه.";
  return "";
}

// ---- Proof files (private bucket invest-deposit-proofs) ------------------------------------------------------
export const PROOF_BUCKET = "invest-deposit-proofs";
export const PROOF_MAX_BYTES = 5 * 1024 * 1024;
// Exactly what the bucket accepts (HEIC is not among them).
const proofTypes: Record<string, string> = { "image/jpeg": "jpg", "image/jpg": "jpg", "image/png": "png", "image/webp": "webp", "application/pdf": "pdf" };
export function proofProblem(file: { size?: number | null; mime?: string | null }): string {
  if (!file.mime || !(file.mime.toLowerCase() in proofTypes)) return "اختاري صورة JPG أو PNG أو WebP لإشعار التحويل.";
  if (file.size != null && file.size > PROOF_MAX_BYTES) return "حجم الملف أكبر من 5 ميغابايت. اختاري صورة أصغر.";
  if (file.size === 0) return "الملف فارغ. اختاري صورة أخرى.";
  return "";
}
/** `<auth user id>/<deposit id>/<file name>`: the only folder the owner may write. The name carries no personal text. */
export function proofPath(user: string, deposit: string, mime: string, now: number): string {
  return `${user}/${deposit}/proof-${now}.${proofTypes[mime.toLowerCase()] ?? "jpg"}`;
}
