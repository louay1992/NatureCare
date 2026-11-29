export type InvoiceProduct = { id: string; name: string; code: string };
export type InvoiceStatus = "pending" | "approved" | "rejected";
export type StockInvoice = {
  id: string;
  invoice_no?: number;
  reference: string;
  warehouse_name: string;
  source: string;
  received_on: string;
  status: InvoiceStatus;
  decision_note: string;
  submitted_by_admin?: boolean;
  lines: number;
};
export type StockInvoiceDetails = StockInvoice & {
  note: string;
  items: { product_id: string; name: string; qty: number }[];
};
export type InvoiceDraft = {
  id: string;
  reference: string;
  source: string;
  receivedOn: string;
  note: string;
  items: (InvoiceProduct & { quantity: string })[];
};

export const invoiceStatusLabels: Record<InvoiceStatus, string> = {
  pending: "بانتظار الاعتماد",
  approved: "معتمدة",
  rejected: "مرفوضة",
};

export function digits(value: string) {
  return value.replace(/[٠-٩۰-۹]/g, digit =>
    String(digit.charCodeAt(0) - (digit.charCodeAt(0) >= 1776 ? 1776 : 1632)),
  );
}

export function inventoryDate() {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Damascus",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export function invoicePayload(draft: InvoiceDraft, warehouse: string) {
  const reference = draft.reference.trim(), source = draft.source.trim(), note = draft.note.trim();
  if (!reference || reference.length > 60 || !source || source.length > 100 || note.length > 500)
    throw Error("أدخل مرجع الفاتورة ومصدر البضاعة وتحقق من طول الملاحظة.");
  const day = draft.receivedOn.trim();
  const parsed = new Date(day);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(parsed.valueOf()) ||
    parsed.toISOString().slice(0,10)!==day || day>inventoryDate())
    throw Error("أدخل تاريخ استلام صحيحاً بصيغة سنة-شهر-يوم.");
  if (!draft.items.length || draft.items.length > 200)
    throw Error("أضف من منتج واحد إلى 200 منتج.");
  if (new Set(draft.items.map(item => item.id)).size !== draft.items.length)
    throw Error("أضف كل منتج مرة واحدة.");
  const items = draft.items.map(item => {
    const qty = Number(item.quantity);
    if (!/^\d+$/.test(item.quantity) || !Number.isSafeInteger(qty) || qty < 1 || qty > 2147483647)
      throw Error("أدخل كمية صحيحة للمنتج " + item.name);
    return { product_id: item.id, qty };
  });
  return { p_id: draft.id, p_warehouse: warehouse, p_reference: reference, p_source: source,
    p_received_on: day, p_note: note, p_items: items };
}
