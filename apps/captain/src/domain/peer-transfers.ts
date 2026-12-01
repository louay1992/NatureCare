import { digits } from "./inventory.ts";

export type PeerKind = "cash" | "stock";
export type PeerStatus = "pending" | "disputed" | "accepted" | "rejected" | "cancelled" | "reversed";
export type PeerAction = "send" | "handover" | "accept" | "dispute" | "reject" | "cancel" | "correct";
export type PeerDirection = "incoming" | "outgoing" | "history" | "all";
export type PeerCaptain = { id: string; name: string; warehouse_name: string; favorite?: boolean };
export type PeerPreferences = { favorites: string[] };
export type PeerProduct = { id: string; name: string; image?: string | null; on_hand: number; reserved: number; available: number };
export type PeerContext = {
  enabled: boolean; currency: string; custody: number; reserved: number; available: number;
  currency_mismatch?: boolean; warning?: string;
  products_total?: number;
  daily_limit?: number | null; daily_used?: number | null; daily_remaining?: number | null;
  cash: { balance: number; held: number; available: number }; max_amount: number | null;
  me: { id: string; name: string; warehouse_id: string; warehouse_name: string; province_id: string };
  reminder_hours: number | null; escalation_hours: number | null;
  captains: PeerCaptain[]; products: PeerProduct[];
};
export type PeerFilters = {
  kind?: PeerKind | "all"; direction?: PeerDirection; status?: PeerStatus | "all"; captain_id?: string;
  search?: string; from?: string; to?: string;
};
export type PeerTransfer = {
  id: string; reference: string; transfer_no: number; kind: PeerKind; status: PeerStatus; revision: number;
  sender_id: string; receiver_id: string; sender_name: string; receiver_name: string;
  source_name: string; destination_name: string; amount: number | null; currency: string;
  item_count: number; units: number; note: string | null; handed_over: boolean;
  created_at: string; updated_at: string; me_role: string; is_sender: boolean; actions: string[];
};
export type PeerDetails = PeerTransfer & {
  items: { product_id: string; name: string; image?: string | null; qty: number; source_before?: number; source_after?: number; destination_before?: number; destination_after?: number }[];
  events: { action: string; actor: string; date: string; note?: string | null; revision: number; payload?: { actual_amount?: number | string; items?: { product_id: string; qty: number }[] } | null }[];
  own_balance_before: number | null; own_balance_after: number | null;
};
export type PeerPage = { rows: PeerTransfer[]; total: number; attention: number; incoming_count: number; stats: { pending: number; disputed: number; overdue: number } };
export type PeerDraft = {
  id: string; request: string; kind: PeerKind; receiverId: string; amount: string;
  quantities: Record<string, number>; note: string;
};
export type PeerPayload = {
  kind: PeerKind; receiver_id: string; note: string; amount?: string; currency?: string;
  items?: { product_id: string; qty: number }[];
};
export type PeerSubmission = { id: string; request: string; revision: number; action: PeerAction; payload: Record<string, unknown> };
export type SavedPeerDraft = { schema: 1; owner: string; draft: PeerDraft; pending?: PeerSubmission; repeat_source?: string };

export const peerStatus: Record<PeerStatus, { label: string; icon: string; tone: "warning" | "success" | "danger" | "neutral" }> = {
  pending: { label: "بانتظار الاستلام", icon: "hourglass", tone: "warning" },
  disputed: { label: "بحاجة للمطابقة", icon: "note", tone: "warning" },
  accepted: { label: "تم الاستلام", icon: "checkc", tone: "success" },
  rejected: { label: "مرفوضة", icon: "xc", tone: "danger" },
  cancelled: { label: "ملغاة", icon: "x", tone: "neutral" },
  reversed: { label: "معكوسة بقيد", icon: "undo", tone: "neutral" },
};
export const peerActionLabel: Record<string, string> = {
  send: "إرسال وحجز", handover: "تسليم فعلي", accept: "تأكيد الاستلام", dispute: "إبلاغ عن اختلاف",
  reject: "رفض قبل الاستلام", cancel: "إلغاء قبل التسليم", correct: "تصحيح وإعادة المراجعة",
  admin_return: "إثبات الإرجاع", admin_accept: "مطابقة الإدارة", reverse: "عكس موثق",
  remind: "تذكير", escalate: "تصعيد للإدارة",
};

/** Fixed decimal parsing: never silently accepts exponent notation, mixed separators or fractions beyond cents. */
export function peerAmount(value: string): string {
  const raw = digits(value.trim()).replace(/٫/g, ".");
  if (!/^\d{1,10}(?:\.\d{1,2})?$/.test(raw)) throw Error("أدخل مبلغاً موجباً، حتى منزلتين عشريتين، دون فواصل آلاف.");
  const [whole, fraction = ""] = raw.split(".");
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (!Number.isSafeInteger(cents) || cents < 1 || cents > 999999999999) throw Error("أدخل مبلغاً بين 0.01 و9,999,999,999.99.");
  return `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, "0")}`;
}
export function peerMoneyPreview(value: string): number {
  try { return Number(peerAmount(value)); } catch { return 0; }
}
export function peerActualAmount(value: string): string {
  const raw = digits(value.trim()).replace(/٫/g, ".");
  if (/^0+(?:\.0{1,2})?$/.test(raw)) return "0.00";
  return peerAmount(value);
}
export function peerUnits(draft: PeerDraft): number { return Object.values(draft.quantities).reduce((sum, value) => sum + value, 0); }
export function peerDraftKey(owner: string): string { return `private:${owner}:peer-draft`; }

/** Validate locally for helpful feedback. The transaction repeats every balance, stock and scope check. */
export function peerPayload(draft: PeerDraft, context: PeerContext, options: { correcting?: boolean } = {}): PeerPayload {
  const note = draft.note.trim();
  if (note.length > 500) throw Error("الملاحظة لا تتجاوز 500 حرف.");
  if (!options.correcting && !context.enabled) throw Error("هذه الخدمة غير مفعلة حالياً. يمكنك متابعة العمليات السابقة.");
  if (!draft.receiverId || draft.receiverId === context.me.id || !context.captains.some(c => c.id === draft.receiverId))
    throw Error("اختر كابتناً متاحاً في محافظتك.");
  if (draft.kind === "cash") {
    const amount = peerAmount(draft.amount);
    if (!options.correcting && Number(amount) > Number(context.cash.available)) throw Error("المبلغ يتجاوز المتاح للتحويل بعد الحجوزات.");
    if (context.max_amount != null && Number(amount) > Number(context.max_amount)) throw Error("المبلغ يتجاوز حد التحويل المحدد من الإدارة.");
    if (!options.correcting && context.daily_remaining != null && Number(amount) > Number(context.daily_remaining))
      throw Error("المبلغ يتجاوز المتبقي من حد التحويل اليومي. قلّل المبلغ أو راجع التحويل في يوم لاحق.");
    return { kind: "cash", receiver_id: draft.receiverId, amount, currency: context.currency, note };
  }
  if (Object.values(draft.quantities).some(qty => !Number.isSafeInteger(qty) || qty < 0 || qty > 2147483647)) throw Error("أدخل كميات صحيحة موجبة فقط.");
  const items = Object.entries(draft.quantities).filter(([, qty]) => qty > 0).map(([product_id, qty]) => {
    if (!Number.isSafeInteger(qty) || qty > 2147483647) throw Error("أدخل كميات صحيحة موجبة فقط.");
    const product = context.products.find(p => p.id === product_id);
    if (!product || (!options.correcting && qty > Number(product.available))) throw Error(`الكمية غير متاحة للمنتج ${product?.name || "المحدد"}.`);
    return { product_id, qty };
  }).sort((a, b) => a.product_id.localeCompare(b.product_id));
  if (!items.length || items.length > 150) throw Error("اختر من منتج واحد إلى 150 منتجاً للمناقلة.");
  return { kind: "stock", receiver_id: draft.receiverId, items, note };
}

/** Only this account's validated document can restore into this session; unresolved writes retain exact arguments. */
export function restorePeerDraft(raw: string | null, owner: string): SavedPeerDraft | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as SavedPeerDraft;
    const d = value.draft;
    const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
    if (value.schema !== 1 || value.owner !== owner || !d || !uuid.test(d.id) || !uuid.test(d.request) ||
      !["cash", "stock"].includes(d.kind) || typeof d.receiverId !== "string" || typeof d.amount !== "string" ||
      typeof d.note !== "string" || d.note.length > 500 || !d.quantities || Array.isArray(d.quantities) ||
      Object.entries(d.quantities).some(([id, qty]) => !uuid.test(id) || !Number.isSafeInteger(qty) || qty < 0 || qty > 2147483647)) return null;
    if (value.pending && (!uuid.test(value.pending.id) || !uuid.test(value.pending.request) || value.pending.id !== d.id || value.pending.request !== d.request ||
      !Number.isSafeInteger(value.pending.revision) || value.pending.revision < 0 ||
      !["send", "correct"].includes(value.pending.action) || !value.pending.payload || typeof value.pending.payload !== "object" || Array.isArray(value.pending.payload))) return null;
    if (value.repeat_source && !uuid.test(value.repeat_source)) return null;
    return value;
  } catch { return null; }
}

export function peerPeriod(value: "all" | "today" | "week" | "month", today: string): Pick<PeerFilters, "from" | "to"> {
  if (value === "all") return {};
  const date = new Date(`${today}T12:00:00Z`);
  if (value === "week") date.setUTCDate(date.getUTCDate() - 6);
  if (value === "month") date.setUTCDate(1);
  return { from: date.toISOString().slice(0, 10), to: today };
}

export type StockRequestStatus = "requested" | "fulfilled" | "rejected" | "cancelled";
export type StockRequestProduct = { id: string; name: string; image?: string | null };
export type StockRequestContext = { enabled: boolean; me: { id: string; name: string }; providers: PeerCaptain[]; products: StockRequestProduct[]; products_total: number };
export type StockRequestRow = {
  id: string; request_no: number; reference: string; requester_id: string; provider_id: string; requester_name: string; provider_name: string;
  status: StockRequestStatus; revision: number; note: string | null; created_at: string; updated_at: string; item_count: number; units: number;
  transfer_id: string | null; me_role: "requester" | "provider" | "admin"; actions: string[];
};
export type StockRequestDetails = StockRequestRow & {
  items: { product_id: string; name: string; image?: string | null; qty: number; available?: number; on_hand?: number; reserved?: number }[];
  events: { action: string; actor: string; date: string; note?: string | null; revision: number; payload?: { actual_amount?: number | string; items?: { product_id: string; qty: number }[] } | null }[];
};
export type StockRequestPage = { rows: StockRequestRow[]; total: number; incoming_count: number };
export const stockRequestStatus: Record<StockRequestStatus, string> = {
  requested: "بانتظار الكابتن المزوّد", fulfilled: "حُوّل إلى مناقلة", rejected: "مرفوض", cancelled: "ملغى",
};
export const stockRequestDraftKey = (owner: string) => `private:${owner}:peer-stock-request-draft`;
export function peerStockRequestPayload(draft: PeerDraft, context: StockRequestContext) {
  if (!context.enabled) throw Error("طلب البضاعة غير مفعّل حالياً.");
  if (!context.providers.some(c => c.id === draft.receiverId) || draft.receiverId === context.me.id) throw Error("اختر كابتناً مزوّداً في محافظتك.");
  if (draft.note.trim().length > 500) throw Error("الملاحظة لا تتجاوز 500 حرف.");
  if (Object.values(draft.quantities).some(qty => !Number.isSafeInteger(qty) || qty < 0 || qty > 2147483647)) throw Error("أدخل كميات صحيحة موجبة فقط.");
  const items = Object.entries(draft.quantities).filter(([, qty]) => qty > 0).map(([product_id, qty]) => {
    if (!context.products.some(p => p.id === product_id)) throw Error("أعد مراجعة المنتجات المختارة من الكتالوج.");
    return { product_id, qty };
  }).sort((a, b) => a.product_id.localeCompare(b.product_id));
  if (!items.length || items.length > 150) throw Error("اختر من منتج واحد إلى 150 منتجاً.");
  return { provider_id: draft.receiverId, items, note: draft.note.trim() };
}

/** Repeat is a new local draft, never a second submission of the historical transaction. */
export function peerRepeatDraft(original: PeerDetails, id: string, request: string): PeerDraft {
  if (original.kind !== "stock" || !original.is_sender) throw Error("تتاح إعادة المناقلة للمرسل من سجل مناقلاته.");
  if (id === original.id || id === request) throw Error("تحتاج إعادة المناقلة مراجع جديدة.");
  return { id, request, kind: "stock", receiverId: original.receiver_id, amount: "", quantities: Object.fromEntries(original.items.map(item => [item.product_id, item.qty])), note: "" };
}

/** What the receiver reported in a dispute (actual cash or counts), for the sender and the receiver to see. */
export function disputeSummary(event: PeerDetails["events"][number], items: { product_id: string; name: string }[], money: (n: number) => string): string {
  if (event.action !== "dispute" || !event.payload) return "";
  if (event.payload.actual_amount != null && event.payload.actual_amount !== "") return "المبلغ المستلم فعلياً: " + money(Number(event.payload.actual_amount));
  const counts = event.payload.items || [];
  if (!counts.length) return "";
  return "الكميات المستلمة فعلياً: " + counts.map(c => `${items.find(i => i.product_id === c.product_id)?.name || "منتج"} × ${c.qty}`).join("، ");
}
