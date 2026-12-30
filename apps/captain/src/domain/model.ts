import type { Balance, Order, Payment, PaymentMethod, Status, Snapshot } from "./types";
export type Tone = "info" | "success" | "warning" | "danger" | "neutral";
/** Four meanings only (Design Motion): info, success, warning, danger. Colours come from the active theme. */
export const statuses: Record<Status, { label: string; tone: Tone; icon: string }> = {
  new: { label: "جديد", tone: "info", icon: "inbox" },
  assigned: { label: "جديد", tone: "info", icon: "inbox" },
  in_delivery: { label: "قيد التوصيل", tone: "info", icon: "truck" },
  no_answer: { label: "لم يتم الرد", tone: "warning", icon: "phoneoff" },
  closed: { label: "الهاتف مغلق", tone: "warning", icon: "lock" },
  other: { label: "ملاحظة", tone: "warning", icon: "note" },
  delivered: { label: "مُسلَّم", tone: "success", icon: "checkc" },
  cancelled: { label: "ملغى", tone: "danger", icon: "xc" },
  returned: { label: "مرتجع", tone: "danger", icon: "undo" },
};
/** The order's state as the captain reads it: an attempt at a closed address says so («العنوان مغلق») and not «لم يتم
 *  الرد»; `closed` is the customer's phone, so it says «الهاتف مغلق» (owner's decision, 23 December 2026). */
export function statusLook(o: Pick<Order, "status" | "attempt_result">): { label: string; tone: Tone; icon: string } {
  if (o.status === "no_answer" && o.attempt_result === "address_closed") return { label: "العنوان مغلق", tone: "warning", icon: "door" };
  return statuses[o.status];
}
export const statusFilters: Status[] = [
  "assigned",
  "in_delivery",
  "no_answer",
  "closed",
  "other",
  "delivered",
  "cancelled",
  "returned",
];
export const followupStatuses: Status[] = ["no_answer", "closed", "other"];
export type OrderFilter = Status | "followup" | "postponed";
export const openStatuses: Status[] = [
  "assigned",
  "in_delivery",
  "no_answer",
  "closed",
  "other",
];
export const statusActions: Status[] = [
  "in_delivery",
  "delivered",
  "no_answer",
  "closed",
  "other",
  "cancelled",
];
export function orderActionAllowed(order: Order, target: Status) {
  // Private sales cannot come back after a cancel; marketer orders can be restored (3.1.0).
  if (target === "assigned") return order.shipping_stage !== "reassigned"
    && !["captain_sale", "personal_wallet"].includes(order.order_source ?? "");
  if (!["marketer_app","personal_wallet"].includes(order.order_source ?? "")) return true;
  return target !== "delivered" || Boolean(order.fulfillment_warehouse_id);
}
export function ascii(value: string) {
  return value
    .replace(/[٠-٩]/g, (c) => String("٠١٢٣٤٥٦٧٨٩".indexOf(c)))
    .replace(/[۰-۹]/g, (c) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(c)));
}
export function loginId(value: string) {
  let v = ascii(value.trim());
  if (v.includes("@")) return v.toLowerCase();
  let d = v.replace(/\D/g, "");
  if (d.startsWith("00963")) d = "0" + d.slice(5);
  else if (d.startsWith("963")) d = "0" + d.slice(3);
  else if (d.length === 9 && d[0] === "9") d = "0" + d;
  return d + "@captain.local";
}
export function amount(text: string): number | null {
  const v = Number(ascii(text.trim()).replaceAll(",", ""));
  return text.trim() !== "" && Number.isFinite(v) && v >= 0 ? v : null;
}
/** A purchase paid in full from the buyer's earnings balance (#91): nothing is collected from the recipient, and the
 *  delivery fee settles against what the captain owes the company. */
export function walletPaid(order: Pick<Order, "order_source">) { return order.order_source === "personal_wallet"; }
type OrderPayment = Partial<Pick<Order, "payment_method" | "payment_status" | "tsa_managed" | "tsa_review">>;
/** Only the server marks an order as payable directly to the administration. */
export function adminPayment(o: OrderPayment) {
  return o.tsa_managed === true && (o.payment_method === "shamcash_prepaid" || o.payment_method === "shamcash_cod");
}
export function paymentAction(o: OrderPayment) {
  return adminPayment(o) ? o.payment_status === "paid" ? "عرض الإيصال" : "متابعة الدفع" : "تأكيد الدفع";
}
export function adminPaymentNote(o: OrderPayment) {
  if (o.tsa_review && o.payment_status !== "paid") return "الحوالة قيد مراجعة الإدارة. لا تُعد التحويل ولا تدفع نقداً.";
  return o.payment_status === "paid" ? "دُفع للإدارة عبر شام كاش. لا مبلغ يُدفع عند الاستلام." :
    "الدفع عبر شام كاش للإدارة مباشرة. إذا أُرسل المبلغ فلا تُعد التحويل.";
}
/** An electronic order has a price but never adds to the captain's collectible amount, even while under review. */
export function cashDue(order: Pick<Order,"order_source"|"total"> & OrderPayment & Partial<Pick<Order,"fulfillment_type">>) {
  return walletPaid(order) || order.fulfillment_type === "shipping" || prepaidPaid(order) || adminPayment(order) ? 0 : Number(order.total);
}
// ── Door delivery and Sham Cash (20261202150000) ──
export const paymentLabels: Record<PaymentMethod, string> = {
  cash: "نقداً عند الاستلام", shamcash_cod: "شام كاش عند الاستلام", shamcash_prepaid: "شام كاش مسبقاً",
};
export function prepaidPaid(o: Partial<Pick<Order, "payment_method" | "payment_status">>) { return o.payment_method === "shamcash_prepaid" && o.payment_status === "paid"; }
/** Delivery waits for either server reconciliation, or the pre-existing manual prepaid flow. */
export function awaitingPayment(o: OrderPayment & Partial<Pick<Order, "status">>) {
  return (adminPayment(o) || o.payment_method === "shamcash_prepaid") && o.payment_status !== "paid" && !["delivered", "cancelled", "returned"].includes(o.status ?? "");
}
/** The captain may change the method while the order is open and not paid in advance; a shipping order only until it is
 *  handed to the company, which takes it with its amount (server 20261202210000). */
export function canChangePayment(o: Pick<Order, "status" | "order_source"> & Partial<Pick<Order, "payment_method" | "payment_status" | "fulfillment_type" | "shipping_stage" | "tsa_managed">>) {
  if (adminPayment(o)) return false;
  if (o.fulfillment_type === "shipping" && !["awaiting_confirmation", "awaiting_handoff"].includes(o.shipping_stage ?? "")) return false;
  return !!o.payment_method && openStatuses.includes(o.status) && !["personal_wallet", "captain_sale"].includes(o.order_source ?? "") && !prepaidPaid(o);
}
/** «تأكيد الدفع» is the captain's for a payment to his own account; a shipping order is paid to the administration's code,
 *  so the administration confirms it. */
export function officerConfirms(o: OrderPayment & Partial<Pick<Order, "status" | "fulfillment_type">>) {
  return !adminPayment(o) && awaitingPayment(o) && o.fulfillment_type !== "shipping";
}
export function canOpenPayment(o: Order) {
  if (!adminPayment(o)) return officerConfirms(o);
  return o.payment_status === "paid" || (awaitingPayment(o)
    && (o.fulfillment_type !== "shipping" || ["awaiting_confirmation", "awaiting_handoff"].includes(o.shipping_stage ?? "")));
}
/** The line under the amount on a card. */
export function collectLabel(o: Pick<Order, "order_source" | "status"> & OrderPayment, open: boolean) {
  if (walletPaid(o)) return "مدفوع من الرصيد";
  if (adminPayment(o)) return o.payment_status === "paid" ? "مدفوع للإدارة · لا تحصيل" : o.tsa_review ? "قيد المراجعة · لا تحصّل" : "الدفع للإدارة · لا تحصّل";
  if (prepaidPaid(o)) return "مدفوع مسبقاً · لا تحصيل";
  if (!open) return "إجمالي الطلب";
  if (o.payment_method === "shamcash_prepaid") return "بانتظار الدفع المسبق";
  if (o.payment_method === "shamcash_cod") return "للتحصيل بشام كاش";
  return "للتحصيل";
}
export type PaymentPill = { key: string; label: string; tone: "info" | "warning" | "success"; icon: string };
/** Door delivery and the payment method with its state, for cards and details (nothing for street cash). */
export function paymentPills(o: OrderPayment & Partial<Pick<Order, "delivery_mode">>): PaymentPill[] {
  const out: PaymentPill[] = [];
  if (o.delivery_mode === "door") out.push({ key: "door", label: "توصيل إلى المنزل", tone: "info", icon: "home" });
  if (adminPayment(o)) out.push(o.payment_status === "paid"
    ? { key: "paid", label: "مدفوع للإدارة · لا تحصيل", tone: "success", icon: "checkc" }
    : { key: "awaiting", label: o.tsa_review ? "قيد المراجعة · لا تحصّل" : "شام كاش للإدارة", tone: "warning", icon: "hourglass" });
  else if (o.payment_method === "shamcash_prepaid") out.push(o.payment_status === "paid"
    ? { key: "paid", label: "تم الدفع · شام كاش", tone: "success", icon: "checkc" }
    : { key: "awaiting", label: "بانتظار الدفع · شام كاش", tone: "warning", icon: "hourglass" });
  else if (o.payment_method === "shamcash_cod") out.push({ key: "cod", label: "شام كاش عند الاستلام", tone: "info", icon: "wallet" });
  return out;
}
/** The home address of a door order as one line for the captain. */
export function doorLine(d: Order["door_address"]) {
  if (!d) return "";
  return [d.street, d.building && "بناء " + d.building, d.floor && "الطابق " + d.floor, d.apartment && "شقة " + d.apartment].filter(Boolean).join("، ")
    + (d.landmark ? " — " + d.landmark : "");
}
/** A wallet order's fee recorded against the captain's due: never a cash payment to the administration. */
export function walletFee(payment: Pick<Payment, "kind">) { return payment.kind === "wallet_fee"; }
/** Cash paid to the administration. A server before the wallet-fee split (20261201005000) counted fees in paid_total. */
export function cashPaid(balance: Pick<Balance, "paid_total" | "wallet_fees_total"> | null | undefined, payments: Pick<Payment, "kind" | "amount">[]) {
  const paid = Number(balance?.paid_total || 0);
  if (balance?.wallet_fees_total != null) return paid;
  return paid - payments.filter(walletFee).reduce((n, p) => n + (Number(p.amount) || 0), 0);
}
/** Keep the internal campaign reference out of the captain's delivery instructions. */
export function fulfillmentNote(order: Pick<Order, "note" | "order_source">) {
  return order.order_source === "marketer_app"
    ? order.note?.replace(/\bADS-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, "").trim()
    : order.note;
}

/** Text of «مشاركة ملخص الطلب»: the amount to collect, never the wallet total. */
export function orderShareText(order: Pick<Order, "order_no" | "customer_name" | "order_items" | "order_source" | "total"> & OrderPayment, currency: string) {
  if (adminPayment(order)) return `طلب #${order.order_no}\n${order.customer_name}\n${order.order_items.map((i) => i.products.name + " × " + i.qty).join("\n")}\nالإجمالي: ${money(order.total, currency)}\n${adminPaymentNote(order)}`;
  return `طلب #${order.order_no}\n${order.customer_name}\n${order.order_items.map((i) => i.products.name + " × " + i.qty).join("\n")}\nالمطلوب: ${money(cashDue(order), currency)}`
    + (walletPaid(order) ? "\nمدفوع من الرصيد شاملاً التوصيل؛ لا تحصيل نقدي من المستلمة." : "")
    + (prepaidPaid(order) ? "\nمدفوع مسبقاً بشام كاش؛ لا مبلغ يُدفع عند الاستلام." : order.payment_method === "shamcash_cod" ? "\nالدفع بشام كاش عند الاستلام." : "");
}
export function money(value: unknown, currency = "ل.س") {
  return (
    Number(value || 0).toLocaleString("en-US", { maximumFractionDigits: 2 }) +
    // A no-break space keeps the currency with its number on narrow screens.
    (currency ? "\u00A0" + currency : "")
  );
}
export function date(value?: string) {
  if (!value) return "";
  const d = new Date(value);
  return Number.isFinite(d.getTime())
    ? d.toLocaleString("ar-SY-u-nu-latn", { dateStyle: "short", timeStyle: "short" })
    : "";
}
export function phone(value: string, country = "963") {
  let d = ascii(value).replace(/\D/g, "");
  if (d.startsWith("00")) return d.slice(2);
  if (d.startsWith("0") && country) d = country.replace(/\D/g, "") + d.slice(1);
  return d;
}
export function whatsapp(
  order: Order,
  captain: string,
  business: string,
  currency: string,
  country: string,
) {
  const text = adminPayment(order) ? `السلام عليكم ${order.customer_name}، أنا ${captain}، كابتن توصيل طلبك رقم #${order.order_no}. إجمالي الطلب ${money(order.total, currency)}. ${adminPaymentNote(order)}` : `السلام عليكم ${order.customer_name}، أنا ${captain}${business ? " من " + business : ""}، كابتن توصيل طلبك رقم #${order.order_no}. المبلغ المطلوب: ${money(cashDue(order), currency)}.${order.order_source === "personal_wallet" ? " الطلب مدفوع من الرصيد شاملاً التوصيل، لا تدفعي نقداً." : prepaidPaid(order) ? " الطلب مدفوع مسبقاً بشام كاش، لا مبلغ عند الباب." : order.payment_method === "shamcash_cod" ? " الدفع بشام كاش عند الاستلام." : ""}`;
  return (
    "https://wa.me/" +
    phone(order.customer_phone, country) +
    "?text=" +
    encodeURIComponent(text)
  );
}
export function mapLink(order: Order) {
  try {
    const u = new URL(
      order.map_url ||
        "https://www.google.com/maps/search/?api=1&query=" +
          encodeURIComponent(order.customer_address || ""),
    );
    return /^https?:$/.test(u.protocol) ? u.href : null;
  } catch {
    return null;
  }
}
export function filterOrders(
  orders: Order[],
  status: OrderFilter,
  query: string,
  sort = "newest",
) {
  const q = ascii(query.trim()).toLowerCase();
  return orders
    .filter((o) =>
      q
        ? [o.customer_name, ascii(o.customer_phone), String(o.order_no)].some(
            (v) => v.toLowerCase().includes(q),
          )
        : status === "followup"
          ? followupStatuses.includes(o.status)
          : o.status === status,
    )
    .slice()
    .sort((a, b) =>
      sort === "area"
        ? (a.customer_address || "").localeCompare(
            b.customer_address || "",
            "ar",
          )
        : sort === "oldest"
          ? Date.parse(a.created_at) - Date.parse(b.created_at)
          : Date.parse(b.created_at) - Date.parse(a.created_at),
    );
}
/** «ملاحظة» and cancelling need a written note (owner, 2 December 2026: a cancellation always says why). */
export function statusNoteRequired(status: Status): boolean {
  return status === "other" || status === "cancelled";
}
export function primaryAction(status: Status): Status | null {
  return status === "assigned" ||
    ["no_answer", "closed", "other"].includes(status)
    ? "in_delivery"
    : status === "in_delivery"
      ? "delivered"
      : status === "cancelled"
        ? "assigned"
        : null;
}
export function validatePriceRequest(
  order: Order,
  text: string,
  reason: string,
) {
  const value = amount(text);
  if (value === null) throw Error("اكتب مبلغًا صحيحًا");
  // A waived delivery (a basket tier's free delivery, 20261207150000) is not the customer's to pay: the floor is what he pays of it.
  if (value < Number(order.delivery_fee) - Number(order.delivery_discount ?? 0))
    throw Error("المبلغ أقل من أجرة التوصيل");
  if (value === Number(order.total))
    throw Error("المبلغ مطابق للإجمالي الحالي");
  if (!reason.trim()) throw Error("اكتب سبب طلب التعديل");
  return { p_order: order.id, p_new_total: value, p_reason: reason.trim() };
}
export function readableOffline(
  snapshot: Snapshot,
  owner: string,
  now = Date.now(),
  elapsedMonotonic = 0,
) {
  const s = snapshot.subscription,
    server = Date.parse(s.checked_at),
    deviceElapsed = now - snapshot.savedAt,
    expiry = s.configured ? Date.parse(s.expires_at || "") : Infinity;
  return (
    snapshot.owner === owner &&
    snapshot.captain.active === true &&
    s.schema === 1 &&
    s.allowed === true &&
    deviceElapsed >= 0 &&
    Number.isFinite(server) &&
    (!s.configured || Number.isFinite(expiry)) &&
    server + Math.max(deviceElapsed, elapsedMonotonic) <
      Math.min(snapshot.tokenUntil, expiry, server + 4 * 60 * 60 * 1000)
  );
}
/** How old the phone's own copy may be when it opens a launch. Older, the launch waits for the server as on a new phone. */
export const LAUNCH_COPY_MS = 24 * 60 * 60 * 1000;
/** The phone's copy as a launch may show it, read-only, while the full load reads: only once the server confirmed this
 *  session, its subscription and this captain now, and only for the same account, captain and warehouse. It carries the
 *  access of now and keeps the time its lists were last confirmed (keptAt). null: wait for the load. */
export function launchCopy(
  saved: Snapshot,
  confirmed: Pick<Snapshot, "owner" | "captain" | "subscription" | "tokenUntil">,
  now = Date.now(),
): Snapshot | null {
  const age = now - saved.savedAt;
  if (!Array.isArray(saved.orders) || !(age >= 0 && age <= LAUNCH_COPY_MS)) return null;
  if (saved.owner !== confirmed.owner || saved.captain?.id !== confirmed.captain.id ||
    (saved.captain.warehouse_id ?? null) !== (confirmed.captain.warehouse_id ?? null) ||
    saved.orders.some((o) => o.captain_id !== confirmed.captain.id)) return null;
  const copy: Snapshot = { ...saved, ...confirmed, savedAt: now, keptAt: saved.keptAt ?? saved.savedAt };
  return readableOffline(copy, confirmed.owner, now) ? copy : null;
}
export function localSubscriptionExpired(
  snapshot: Snapshot,
  now = Date.now(),
  elapsedMonotonic = 0,
) {
  const subscription = snapshot.subscription;
  const serverTime = Date.parse(subscription.checked_at);
  const expiry = Date.parse(subscription.expires_at || "");
  return (
    subscription.configured &&
    Number.isFinite(expiry) &&
    serverTime + Math.max(now - snapshot.savedAt, elapsedMonotonic) >= expiry
  );
}
export function leaseClock(
  savedAt: number,
  wall = Date.now(),
  monotonic = performance.now(),
) {
  return { start: monotonic, savedAt, elapsed: Math.max(0, wall - savedAt) };
}
export function leaseAge(
  clock: { start: number; elapsed: number },
  monotonic = performance.now(),
) {
  return Math.max(0, monotonic - clock.start) + clock.elapsed;
}
export function subscriptionTitle(reason?: string) {
  return reason === "maintenance"
    ? "توقف مؤقت لصيانة البيانات"
    : reason === "session_refresh"
      ? "يلزم تسجيل دخول جديد"
      : reason === "upcoming"
        ? "لم يبدأ اشتراك الشركة بعد"
        : "انتهى اشتراك الشركة";
}

const stageWord: Partial<Record<Status, string>> = {
  new: "أُسند", assigned: "أُسند", in_delivery: "بدأ التوصيل", no_answer: "لم يتم الرد", closed: "الهاتف مغلق",
  other: "حالة أخرى", delivered: "سُلّم", cancelled: "أُلغي", returned: "أُرجع",
};
/** A time on a card: the time alone today, the short date and time before. */
export function cardTime(value: string | undefined, now = Date.now()) {
  if (!value) return "";
  const d = new Date(value);
  if (!Number.isFinite(d.getTime())) return "";
  return d.toDateString() === new Date(now).toDateString()
    ? d.toLocaleTimeString("ar-SY-u-nu-latn", { hour: "numeric", minute: "2-digit" })
    : date(value);
}
/** The card's times, each named (owner's review, 8 December 2026: «أُنشئ 12:28 · 12:28» said nothing about the second).
 *  A status set within two minutes of the creation is said once. */
export function cardTimes(o: Pick<Order, "created_at" | "status_at" | "status">, now = Date.now()) {
  const created = new Date(o.created_at).getTime(), changed = new Date(o.status_at || "").getTime();
  const word = stageWord[o.status] || "آخر تغيير";
  if (!Number.isFinite(changed) || Math.abs(changed - created) < 120_000)
    return [{ label: word === "أُسند" ? "أُنشئ وأُسند" : "أُنشئ", text: cardTime(o.created_at, now) }];
  return [
    { label: "أُنشئ", text: cardTime(o.created_at, now) },
    { label: word, text: cardTime(o.status_at, now) },
  ];
}
/** How old an order is on its card: «الآن», «منذ 14 د» within the hour, then its time (and date before today). */
export function cardAge(value: string | undefined, now = Date.now()) {
  if (!value) return "";
  const at = new Date(value).getTime();
  if (!Number.isFinite(at)) return "";
  const minutes = Math.floor((now - at) / 60_000);
  if (minutes >= 0 && minutes < 1) return "الآن";
  if (minutes >= 1 && minutes < 60) return `منذ ${minutes} د`;
  return cardTime(value, now);
}
