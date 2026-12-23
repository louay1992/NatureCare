import { formatMoney, formatQty, isolateLtr } from "../../design/format.ts";

export type OrderFollowup = {
  /** A postponement with its window; false when the only open follow-up is her customer's request to be called. */
  postponed: boolean;
  deliver_from: string | null;
  deliver_to: string | null;
  confirmed: boolean;
  shared_note: string | null;
  call_at: string | null;
  /** Her customer said she is available now (20261223235000) and that call is due; with the time that suits her. */
  customer_available: boolean;
  suits_from: string | null;
  suits_to: string | null;
};
export type RevisionChange = { field: string; before: unknown; after: unknown };
export type OrderRevision = {
  revision: number | null;
  actor_kind: string;
  actor_name: string | null;
  reason: string | null;
  at: string | null;
  changes: RevisionChange[];
};
export type OrderRevisions = { revision: number | null; revisions: OrderRevision[] };
export type RevisionLine = { label: string; before: string; after: string; money?: boolean };

const object = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
const text = (value: unknown): string | null => typeof value === "string" && value.trim() ? value.trim() : null;
const number = (value: unknown): number | null =>
  (typeof value === "number" || typeof value === "string" && /^-?\d+(?:\.\d+)?$/.test(value)) && Number.isFinite(Number(value)) ? Number(value) : null;
const instant = (value: unknown): string | null => typeof value === "string" && /T.*(?:Z|[+-]\d{2}:?\d{2})$/i.test(value) && Number.isFinite(Date.parse(value)) ? value : null;

// Only the shared contract fields enter the UI. Internal captain notes are never copied.
export function readOrderFollowup(value: unknown): OrderFollowup | null {
  const row = object(value);
  const available = row?.customer_available === true;
  if (!row || (row.postponed !== true && !available)) return null;
  const postponed = row.postponed === true;
  return { postponed, deliver_from: postponed ? instant(row.deliver_from) : null, deliver_to: postponed ? instant(row.deliver_to) : null,
    confirmed: postponed && row.confirmed === true, shared_note: postponed ? text(row.shared_note) : null, call_at: instant(row.call_at),
    customer_available: available, suits_from: available ? instant(row.suits_from) : null, suits_to: available ? instant(row.suits_to) : null };
}
/** «الزبون متاح الآن», with the time that suits her when she gave one (Damascus time); never the order's window. */
export function customerAvailableWords(followup: OrderFollowup): string | null {
  if (!followup.customer_available) return null;
  const from = damascusParts(followup.suits_from), to = damascusParts(followup.suits_to);
  if (!from || !to) return "الزبون متاح الآن ليتصل به الكابتن";
  return `الزبون متاح، ويناسبه ${from.day} ${isolateLtr(`${from.time}–${to.time}`)}`;
}

export function readOrderRevisions(value: unknown): OrderRevisions | null {
  const result = object(value);
  if (!result || !Array.isArray(result.revisions)) return null;
  const revisions = result.revisions.flatMap((item) => {
    const row = object(item);
    if (!row || !Array.isArray(row.changes)) return [];
    const changes = row.changes.flatMap((item) => {
      const change = object(item), field = text(change?.field);
      return change && field ? [{ field, before: change.before, after: change.after }] : [];
    });
    // The first stored snapshot is a baseline, not an edit.
    if (!changes.length) return [];
    return [{ revision: number(row.revision), actor_kind: text(row.actor_kind) ?? "unknown",
      actor_name: text(row.actor_name), reason: text(row.reason), at: instant(row.at), changes }];
  });
  revisions.sort((a, b) => (b.revision ?? 0) - (a.revision ?? 0) || Date.parse(b.at ?? "") - Date.parse(a.at ?? ""));
  return { revision: number(result.revision), revisions };
}

const weekdays: Record<string, string> = { Sunday: "الأحد", Monday: "الاثنين", Tuesday: "الثلاثاء", Wednesday: "الأربعاء", Thursday: "الخميس", Friday: "الجمعة", Saturday: "السبت" };
function damascusParts(value: string | null) {
  if (!value || !instant(value)) return null;
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Damascus", year: "numeric", month: "2-digit", day: "2-digit",
    weekday: "long", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(value));
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? "";
  return { day: weekdays[get("weekday")] ?? "", date: `${get("year")}/${get("month")}/${get("day")}`, time: `${get("hour")}:${get("minute")}` };
}
export function deliveryWindow(followup: OrderFollowup): string {
  const from = damascusParts(followup.deliver_from), to = damascusParts(followup.deliver_to);
  if (!from) return "موعد التوصيل لم يُحدد بعد";
  // An absent/invalid end is not a two-hour window. Never invent one.
  if (!to || Date.parse(followup.deliver_to!) <= Date.parse(followup.deliver_from!)) return `التوصيل ${from.day} ${isolateLtr(from.time)}`;
  // Keep the complete numeric range together; RTL text otherwise renders its endpoints backwards.
  if (from.date === to.date) return `التوصيل ${from.day} ${isolateLtr(`${from.time}–${to.time}`)}`;
  return `التوصيل ${from.day} ${isolateLtr(from.time)}–${to.day} ${isolateLtr(to.time)}`;
}
export function followupConfirmation(followup: OrderFollowup): string {
  return followup.confirmed ? "مؤكد مع الزبون" : "موعد مقترح — يحتاج تنسيقاً";
}
export function reviewDate(value: string | null): string {
  const parts = damascusParts(value);
  return parts ? `${parts.date} · ${parts.time}` : "الوقت غير متاح";
}
export function revisionActor(revision: OrderRevision): string {
  const roles: Record<string, string> = { admin: "الإدارة", marketer: "المسوّقة", captain: "الكابتن", system: "النظام" };
  const role = Object.hasOwn(roles, revision.actor_kind) ? roles[revision.actor_kind] : "مستخدم";
  return revision.actor_name ? `${revision.actor_name} · ${role}` : role;
}

const fields: Record<string, string> = { address: "العنوان", map_url: "الموقع", governorate: "المحافظة", province: "المحافظة",
  area: "المنطقة", total: "المطلوب", items_total: "قيمة المنتجات", delivery_fee: "الأجرة", items: "المنتجات" };
const moneyFields = new Set(["total", "items_total", "delivery_fee"]);
const absent = "غير محدد";
function scalar(value: unknown, money: boolean): string {
  if (value == null || value === "") return absent;
  if (money) { const parsed = number(value); return parsed === null ? "غير متاح" : formatMoney(parsed); }
  if (typeof value === "boolean") return value ? "نعم" : "لا";
  return typeof value === "string" || typeof value === "number" ? String(value) : "قيمة غير مدعومة";
}
type RevisionItem = { key: string; name: string; qty: number | null; price: number | null };
function items(value: unknown): RevisionItem[] {
  if (!Array.isArray(value)) return [];
  const seen = new Map<string, number>();
  return value.flatMap((value) => {
    const row = object(value);
    if (!row) return [];
    const name = text(row.name) ?? "منتج", id = text(row.product_id);
    const identity = id ? `id:${id}` : `name:${name}`;
    const occurrence = seen.get(identity) ?? 0;
    seen.set(identity, occurrence + 1);
    return [{ key: `${identity}:${occurrence}`, name, qty: number(row.qty), price: number(row.unit_price) }];
  });
}
const itemSummary = (item: RevisionItem) => `${item.qty === null ? "كمية غير متاحة" : `${formatQty(item.qty)} قطعة`} · ${item.price === null ? "سعر غير متاح" : formatMoney(item.price)}`;
export function revisionLines(change: RevisionChange): RevisionLine[] {
  if (change.field !== "items") {
    const money = moneyFields.has(change.field);
    return [{ label: Object.hasOwn(fields, change.field) ? fields[change.field] : "حقل إضافي", before: scalar(change.before, money), after: scalar(change.after, money), money }];
  }
  if (!Array.isArray(change.before) || !Array.isArray(change.after)) {
    return [{ label: "المنتجات", before: "تفاصيل المقارنة غير متاحة", after: "تفاصيل المقارنة غير متاحة" }];
  }
  const before = items(change.before), after = items(change.after);
  const next = new Map(after.map((item) => [item.key, item]));
  const old = new Set(before.map((item) => item.key));
  return [
    ...before.flatMap((item): RevisionLine[] => {
      const updated = next.get(item.key);
      if (!updated) return [{ label: `حُذف · ${item.name}`, before: itemSummary(item), after: "غير موجود", money: true }];
      const lines: RevisionLine[] = [];
      if (item.name !== updated.name) lines.push({ label: "تغيّر اسم المنتج", before: item.name, after: updated.name });
      if (item.qty !== updated.qty) lines.push({ label: `تغيّرت الكمية · ${updated.name}`, before: item.qty === null ? absent : formatQty(item.qty), after: updated.qty === null ? absent : formatQty(updated.qty) });
      if (item.price !== updated.price) lines.push({ label: `تغيّر السعر · ${updated.name}`, before: item.price === null ? absent : formatMoney(item.price), after: updated.price === null ? absent : formatMoney(updated.price), money: true });
      return lines;
    }),
    ...after.filter((item) => !old.has(item.key)).map((item) => ({ label: `أضيف · ${item.name}`, before: "غير موجود", after: itemSummary(item), money: true })),
  ];
}

export type OptionalOrderResponse = { data: unknown; error: { code?: string } | null };
export async function optionalOrderResult<T>(request: () => PromiseLike<OptionalOrderResponse>, read: (value: unknown) => T | null): Promise<T | null> {
  const result = await request();
  if (result.error?.code === "PGRST202") return null;
  if (result.error) throw Error("تعذّر تحديث تفاصيل الطلب. أعيدي المحاولة.");
  return read(result.data);
}
