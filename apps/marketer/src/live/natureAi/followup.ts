import type { Order, Product } from "../model.ts";
import type { PricingRequest } from "../storefront/fulfilment.ts";
import type { Followup } from "../storefront/activity.ts";
import { expiredDiscount } from "../storefront/offers.ts";
import { available } from "./review.ts";
import { normalize } from "./message.ts";

export type Topic =
  "orders.followup" | "sales.pricing" | "sales.delivery" | "products.usage" | "products.warnings";
export type Tone = "short" | "warm";
export type Group = "sales" | "practice" | "orders" | "account";
export type Rules = { provider: "manual" | "local"; limit: number; timeout: number };
export type Board = {
  ok: true;
  version: number;
  tone: Tone | null;
  synced: boolean;
  routes: Record<Group, Rules>;
  articles: { topic: Topic; version: number; until: string; source: string; text: string }[];
};
export type BoardAction =
  | { action: "desk" }
  | { action: "tone"; version: number; tone: Tone | null }
  | { action: "report"; target: Topic; reason: "missing" | "inaccurate" };
export type Thread = {
  id: string;
  title: string;
  group: Group;
  product?: string;
  order?: string;
  pinned?: boolean;
  draft?: string;
  when: number;
};
export type Book = import("./expansion").WorkspaceBook & {
  threads: Thread[];
  tone?: Tone;
  memoryOf?: string;
  writing?: import("./writingMemory").WritingRecord;
  auto?: boolean;
  disabled?: boolean;
  muted: Record<string, number>;

  cards: Record<
    string,
    {
      preference: "نهاراً" | "مساءً" | "رسالة فقط";
      note: "تأكيد الموعد" | "متابعة التوصيل" | "متابعة بعد البيع";
      related: string[];
    }
  >;
};
export const newBook = (): Book => ({ threads: [], muted: {}, cards: {} });
export function removeThread(book: Book, id: string, forget: boolean) {
  return {
    ...book,
    threads: book.threads.filter((t) => t.id !== id),
    ...(forget && book.memoryOf === id ? { tone: undefined, memoryOf: undefined, auto: false } : {}),
  };
}
export function validTitle(title: string) {
  return /^[\p{L} ]{2,32}$/u.test(title.trim());
}
export function sellable(p: Product, now = Date.now()) {
  return available(p) && !expiredDiscount(p, now) && Number.isFinite(p.price) && p.price >= 0;
}
export function related(p: Product, index: Map<string, Product>, kind: "alternatives" | "complements") {
  return Array.from(new Set(p[kind] ?? [])).flatMap((id) => {
    const row = index.get(id);
    return row && row.id !== p.id && sellable(row) ? [row] : [];
  });
}
export function amount(value: string) {
  const n = normalize(value);
  return /^[1-9][0-9]{0,8}$/.test(n) && /^[0-9٠-٩۰-۹]+$/.test(value.trim()) ? Number(n) : 0;
}
export function withinBudget(total: number, cap: number) {
  return Number.isFinite(total) && total >= 0 && cap > 0 && Math.ceil(total * 100) <= cap * 100;
}
export const terminal = (status: string) =>
  ["cancelled", "delivered", "returned", "rejected", "ended"].includes(status);
export type SaleRecord = Pick<
  Order,
  "id" | "order_no" | "status" | "created_at" | "status_at" | "delivered_at"
> & {
  items: Pick<Order["items"][number], "product_id" | "name" | "qty" | "unit_price">[];
  pricing?: Pick<PricingRequest, "id" | "order_id" | "created_at" | "status" | "items">;
  slot?: { at?: string; count?: number };
  callback?: Followup;
  contact_at?: string;
  payment?: Pick<NonNullable<Order["payment"]>, "status" | "fulfillment" | "changed_at">;
  cod?: string;
};
export type Priority = { key: string; id: string; reason: string; at: string; number: number };
export function priorities(
  orders: SaleRecord[],
  requests: NonNullable<SaleRecord["pricing"]>[],
  followups: Followup[],
  muted: Book["muted"],
  now = Date.now(),
) {
  const byId = new Map(orders.filter((o) => !terminal(o.status)).map((o) => [o.id, o]));
  const list: Priority[] = [];
  function add(id: string, key: string, reason: string, at: string) {
    const row = byId.get(id);
    if (!row || !Number.isFinite(Date.parse(at)) || muted[key] > now || list.some((p) => p.id === id)) return;
    list.push({ key, id, number: row.order_no, reason, at });
  }
  for (const p of requests)
    if (p.status === "pending")
      add(p.order_id, "price." + p.id, "الكابتن بانتظار تسعير القطع المضافة", p.created_at);
  for (const f of followups)
    if (byId.get(f.order_id)?.status === "no_answer")
      add(f.order_id, "answer." + f.id, "ما وصل ردّ من الزبونة", f.opened_at);
  for (const row of byId.values()) {
    const at = row.status_at || row.created_at;
    if (row.slot || row.status === "postponed")
      add(row.id, "slot." + row.id + (row.slot?.at || at), "راجعي الموعد الجديد", row.slot?.at || at);
    else if (row.payment?.status === "awaiting")
      add(
        row.id,
        "payment." + row.id + (row.payment.changed_at || at),
        "الدفعة بانتظار التأكيد",
        row.payment.changed_at || at,
      );
  }
  return list.sort((a, b) => Date.parse(a.at) - Date.parse(b.at)).slice(0, 3);
}
export function afterContact(orders: SaleRecord[]) {
  return orders.filter(
    (o) =>
      o.status === "delivered" &&
      o.delivered_at &&
      o.contact_at &&
      Date.parse(o.delivered_at) >= Date.parse(o.contact_at),
  ).length;
}
export function objection(kind: "expensive" | "later", tone: Tone) {
  if (kind === "later")
    return tone === "short"
      ? "خدي وقتك، شو بتحبّي وضّحلك؟"
      : "أكيد يا غالية، خدي راحتك. إذا في تفصيل محيّرك فيني ساعدك فيه.";
  return tone === "short"
    ? "شو الميزانية اللي بتناسبك مع التوصيل؟"
    : "بتفهّمك يا غالية، خلّينا نشوف شو بيناسب حاجتك. قديش حابّة تكون الميزانية مع التوصيل؟";
}
export function coaching(text: string) {
  const risk = /خصم|اخر قطعه|مضمون|اكيد رح|بشفي/.test(normalize(text));
  return [
    risk
      ? "تجنّبي وعود أو حسم ما تأكّدنا منه."
      : /بتفهم|راحتك|معك حق/.test(normalize(text))
        ? "بلّشتي بتفهّم حيرتها."
        : "بلّشي بجملة بتبيّن إنك فهمتي تردّدها.",
    text.length > 140
      ? "قصّري الردّ لفكرتين خفاف."
      : /[؟?]/.test(text)
        ? "سؤالك بيفتح مجال تكمّل الحكي."
        : "اختمي بسؤال عن حاجتها أو ميزانيتها.",
  ];
}
