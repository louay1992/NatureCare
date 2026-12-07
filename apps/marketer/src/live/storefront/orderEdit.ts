// Editing or cancelling her own ordinary order before delivery starts (owner batch, 2 December 2026). The server
// decides (marketer_edit_order / marketer_cancel_order); this module only prepares the draft, the totals she sees
// before saving and the list of changes in her review. Pure, so it is tested without React Native.
import type { Customer, Order } from "../model";
import type { Change } from "./changes";
import { freeEditMin, freeLinesOf, soldLines } from "../../../../../packages/naturecare-ui/src/freeOffer.ts";

/** Statuses in which she may still change the order: waiting for a captain, or assigned but not out for delivery. */
export const editableStatuses = ["new", "assigned"] as const;
export const canChangeOrder = (o: Pick<Order, "status">) => (editableStatuses as readonly string[]).includes(o.status);

// Free-piece offers (phase 5): the free lines are never part of the draft. They are shown read-only (freeEditLines) and
// the server makes them follow the paid quantity; the paid pieces of an offer never go below its condition (`min`): to
// drop the offer she removes the product.
export type EditLine = { product_id: string; name: string; qty: number; unit_price: number; profit: number; min: number; max: number; removed: boolean };
export type EditDraft = { lines: EditLine[]; customer: Customer };

/** The order's lines an edit names: every line but the free pieces. */
const sold = (o: Pick<Order, "items">) => soldLines(o.items);

export function editDraft(o: Order, maxOf: (productId: string) => number | null | undefined = () => null): EditDraft {
  return {
    lines: sold(o).filter((i) => !!i.product_id).map((i) => ({
      product_id: i.product_id as string, name: i.name, qty: i.qty, unit_price: Number(i.unit_price), profit: Number(i.profit),
      min: freeEditMin(i),
      // The server allows keeping a quantity above a lowered maximum, never raising past it.
      max: Math.max(i.qty, maxOf(i.product_id as string) ?? 10000), removed: false,
    })),
    customer: { name: o.customer_name, phone: o.customer_phone, address: o.customer_address, note: o.customer_note ?? "" },
  };
}

/** The free pieces of the order, read-only in the edit: name, quantity and what brought them. */
export function freeEditLines(o: Pick<Order, "items">) {
  return freeLinesOf(o.items).map(({ line, note, offer }) => ({ key: `${offer.id}:${offer.for_product ?? line.product_id ?? line.name}`, product_id: line.product_id,
    name: line.name, qty: line.qty, note, offer }));
}

const cents = (n: number) => Math.round(n * 100) / 100;
/** The totals she sees before saving. An order with a basket tier's discount (stage C2) keeps its net total while the
 *  lines stay as they are; once they change the server recounts the tier at the console prices (it stays while the
 *  basket reaches its threshold, lapses below it, and an edit never adds one), so the total is null: «يحسبه النظام». */
export function editTotals(o: Pick<Order, "delivery_fee"> & Partial<Pick<Order, "items" | "discount" | "delivery_discount" | "offer">>, d: EditDraft) {
  const kept = d.lines.filter((l) => !l.removed);
  const items = cents(kept.reduce((a, l) => a + l.unit_price * l.qty, 0));
  const off = o.offer && typeof o.offer === "object" ? Number(o.discount ?? 0) + Number(o.delivery_discount ?? 0) : 0;
  const same = d.lines.every((l) => !l.removed && l.qty === sold({ items: o.items ?? [] }).find((i) => i.product_id === l.product_id)?.qty);
  return { items_total: items, total: off > 0 && !same ? null : cents(items + Number(o.delivery_fee) - off), profit: cents(kept.reduce((a, l) => a + l.profit * l.qty, 0)),
    pieces: kept.reduce((a, l) => a + l.qty, 0) };
}

const clean = (s: string) => s.trim().replace(/\s+/g, " ");
/** Every difference between the order and her draft, in reading order, for the review step and the save button. */
export function editChanges(o: Order, d: EditDraft): Change[] {
  const out: Change[] = [];
  for (const line of d.lines) {
    const before = sold(o).find((i) => i.product_id === line.product_id);
    if (!before) continue;
    if (line.removed) out.push({ key: "line:" + line.product_id, label: line.name, before: `× ${before.qty}`, after: "أُزيل" });
    else if (line.qty !== before.qty) out.push({ key: "line:" + line.product_id, label: line.name, before: `× ${before.qty}`, after: `× ${line.qty}` });
  }
  const fields: [keyof Customer, string, string][] = [
    ["name", "اسم الزبون", o.customer_name], ["phone", "رقم الزبون", o.customer_phone],
    ["address", "العنوان", o.customer_address], ["note", "الملاحظة", o.customer_note ?? ""],
  ];
  for (const [key, label, before] of fields) {
    const after = clean(d.customer[key]);
    if (after !== clean(before)) out.push({ key, label, before: clean(before) || "—", after: after || "—" });
  }
  return out;
}

/** Her draft with one reviewed change taken back (a product's quantity or removal, or one customer field). */
export function undoEdit(o: Order, d: EditDraft, key: string): EditDraft {
  if (key.startsWith("line:")) {
    const id = key.slice(5);
    const before = sold(o).find((i) => i.product_id === id);
    if (!before) return d;
    return { ...d, lines: d.lines.map((l) => (l.product_id === id ? { ...l, qty: before.qty, removed: false } : l)) };
  }
  const original = editDraft(o).customer;
  if (!(key in original)) return d;
  return { ...d, customer: { ...d.customer, [key]: original[key as keyof Customer] } };
}

export function editPayload(d: EditDraft) {
  return {
    items: d.lines.filter((l) => !l.removed).map((l) => ({ product_id: l.product_id, qty: l.qty })),
    customer: { name: clean(d.customer.name), phone: d.customer.phone.trim(), address: d.customer.address.trim(), note: d.customer.note.trim() },
  };
}

export const cancelReasons = ["الزبون ألغى الطلب", "خطأ في المنتجات أو الكميات", "خطأ في العنوان أو الرقم", "طلب مكرر"] as const;
export const otherReason = "سبب آخر";
