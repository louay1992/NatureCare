// «طلباتي» and the order screen (docs/customer-app-plan.ar.md §4.4 and §5.1, phase 4), as pure rules over what the
// server returns (customer_my_orders, customer_order_view; migration 20261222120000): the words of a card, the one
// action a state offers, the delivery window told as proposed or confirmed in Damascus time, which answer is newer, the
// one sentence a change is announced with, and the receipt's lines and amounts (paid − returned = net). No React here,
// so node tests read it.
import { damascusDay, damascusTime, money, piecesText, plural } from "./format.ts";
import type { OrdersTab } from "./route.ts";

export type Stage =
  | "placed" | "awaiting_captain" | "preparing" | "scheduled" | "postponed" | "on_the_way" | "missed_call" | "phone_off" | "address_closed"
  | "in_progress" | "ship_waiting" | "ship_moving" | "ship_branch" | "ship_failed" | "delivered" | "returning" | "returned"
  | "cancelled";

export type Appointment = { kind: "proposed" | "confirmed"; from: string | null; to: string | null };

export type OrderCard = {
  id: string; order_no: number | string; created_at: string;
  stage: Stage; stage_label: string; tab: Exclude<OrdersTab, "all">;
  revision: number; updated_at: string;
  total: number; net: number; returns: "none" | "partial" | "full"; partly_returned: boolean;
  appointment: Appointment | null;
  summary: { pieces: number; lines: number; names: string[] };
  /** One picture for each product that has one (20261226210000); absent from an older server. */
  images?: string[];
};

export type OrdersPage = { tab: OrdersTab; orders: OrderCard[]; next: string | null };

export type OrderLine = {
  product_id: string; name: string | null; image: string | null; qty: number; returned_qty: number;
  unit_price: number; list_price: number | null; line_total: number; free: boolean;
};
export type DoorAddress = { street?: string; building?: string; floor?: string; apartment?: string; landmark?: string } | null;
export type OrderDetail = OrderCard & {
  seller: { name: string | null };
  courier: { name: string; phone: string | null } | null;
  recipient: { name: string; phone: string; contact_phone: string | null };
  delivery: { mode: "street" | "door" | null; kind: "delivery" | "shipping"; address: string | null; door_address: DoorAddress; shipping_stage: string | null };
  payment: { method: string | null; method_label: string | null };
  money: { items_total: number; discount: number; area_fee: number; door_fee: number; delivery_discount: number; total: number; returned: number; net: number };
  lines: OrderLine[];
  timeline: { stage: Stage; at: string; label: string }[];
  delivered_at: string | null;
  /** What her captain wrote for her to read (at most 200 characters), while the order is on its way. */
  public_note?: string | null;
  /** She already told the captain she is available for the current attempt (migration 20261224031000). */
  available?: AvailableRequest | null;
};
export type AvailableRequest = { requested_at: string; suits: { from: string; to: string } | null };
export type OrderView = { status: "not_found" } | { status: "ok"; order: OrderDetail };

/** The tabs' names. */
export const TAB_LABELS: Record<OrdersTab, string> = { all: "الكل", active: "الجارية", completed: "المكتملة", cancelled: "الملغاة" };

/** A page of the list. Ten cards fill a tall phone twice over; «تحميل المزيد» brings the next ten. */
export const PAGE = 10;

export type Tone = "done" | "attention" | "problem" | "info";
/** The picture of a stage (the app maps the key to its icon) and its meaning. A stage is always told in words beside
 *  them: the icon and the colour only repeat what the words say. */
export type StageIcon = "clock" | "package" | "calendar-check" | "calendar-clock" | "bike" | "phone-missed" | "phone-off" | "door-closed" | "truck"
  | "store" | "alert" | "check" | "undo" | "x" | "receipt";
export function stageLook(stage: Stage): { icon: StageIcon; tone: Tone } {
  switch (stage) {
    case "placed": return { icon: "receipt", tone: "info" };
    case "awaiting_captain": return { icon: "clock", tone: "info" };
    case "preparing": return { icon: "package", tone: "info" };
    case "scheduled": return { icon: "calendar-check", tone: "info" };
    case "postponed": return { icon: "calendar-clock", tone: "attention" };
    case "on_the_way": return { icon: "bike", tone: "info" };
    case "missed_call": return { icon: "phone-missed", tone: "attention" };
    case "phone_off": return { icon: "phone-off", tone: "attention" };
    case "address_closed": return { icon: "door-closed", tone: "attention" };
    case "ship_waiting": return { icon: "package", tone: "info" };
    case "ship_moving": return { icon: "truck", tone: "info" };
    case "ship_branch": return { icon: "store", tone: "attention" };
    case "ship_failed": return { icon: "alert", tone: "problem" };
    case "delivered": return { icon: "check", tone: "done" };
    case "returning": return { icon: "undo", tone: "attention" };
    case "returned": return { icon: "undo", tone: "problem" };
    case "cancelled": return { icon: "x", tone: "problem" };
    default: return { icon: "clock", tone: "info" };
  }
}

/** What is in the order, in one line: «كريم الورد وزيت الأرغان» or «كريم الورد و٣ منتجات أخرى». */
export function summaryText(summary: OrderCard["summary"]) {
  const [first, second] = summary.names;
  if (!first) return piecesText(summary.pieces);
  if (summary.lines <= 1) return first;
  if (summary.lines === 2 && second) return `${first} و${second}`;
  return `${first} و${plural(summary.lines - 1, "منتج آخر", "منتجان آخران", "منتجات أخرى", "منتجاً آخر")}`;
}

/** The same in the card's two lines: a product on each, and past two the second line counts the rest. */
export function summaryLines(summary: OrderCard["summary"]): [string, string | null] {
  const [first, second] = summary.names;
  if (!first) return [piecesText(summary.pieces), null];
  if (summary.lines <= 1) return [first, null];
  return [first, summary.lines === 2 && second ? second : `و${plural(summary.lines - 1, "منتج آخر", "منتجان آخران", "منتجات أخرى", "منتجاً آخر")}`];
}

/** The card's pictures in at most `room` tiles, whatever the order holds: when they do not all fit, the last tile counts
 *  what is not seen, over its own picture where there is one. */
export function cardTiles(images: string[], lines: number, room: number): { uri: string | null; more: number }[] {
  if (!images.length) return [{ uri: null, more: 0 }];
  const all = Math.max(lines, images.length);
  if (all <= images.length && all <= room) return images.map((uri) => ({ uri, more: 0 }));
  const clear = images.slice(0, room - 1);
  return [...clear.map((uri) => ({ uri, more: 0 })), { uri: images[clear.length] ?? null, more: all - clear.length }];
}

/** The stage as a tag: two or three words at a glance. The server's own sentence stays on the order's page, and on the card
 *  where it asks something of her (stageNote). */
const TAGS: Record<Stage, string> = {
  placed: "طلب جديد", awaiting_captain: "نعيّن كابتناً", preparing: "قيد التحضير", scheduled: "تحدّد موعده", postponed: "مؤجَّل", on_the_way: "في الطريق",
  missed_call: "لم نصل إليك", phone_off: "هاتفك مغلق", address_closed: "لم نجدك", in_progress: "قيد المتابعة", ship_waiting: "بانتظار الشحن",
  ship_moving: "في الشحن", ship_branch: "في الفرع", ship_failed: "تعذّر الاستلام", delivered: "وصلك", returning: "قيد الإرجاع", returned: "مُرجَع", cancelled: "ملغى",
};
export const stageTag = (card: Pick<OrderCard, "stage" | "stage_label">) => TAGS[card.stage] ?? card.stage_label;

/** What the tag leaves out and she should know: what to wait for, or why the captain did not reach her. */
export function stageNote(card: Pick<OrderCard, "stage" | "stage_label">): string | null {
  if (["missed_call", "phone_off", "address_closed", "ship_branch", "ship_failed", "in_progress"].includes(card.stage)) return card.stage_label;
  return card.stage_label.split(". ").slice(1).join(". ") || null;
}

/** How far an order on its way has come, of four: taken, prepared, on the road, with her. Null once it is over. */
export const STEPS = ["استلمناه", "التحضير", "الطريق", "وصلك"] as const;
export function stageStep(card: Pick<OrderCard, "tab" | "stage">): number | null {
  if (card.tab !== "active") return null;
  if (card.stage === "placed") return 1;
  return ["awaiting_captain", "preparing", "scheduled", "postponed", "ship_waiting", "in_progress"].includes(card.stage) ? 2 : 3;
}

/** The one thing a card offers, by where the order is. It opens the order (its tracking, or its receipt). */
export function cardAction(card: Pick<OrderCard, "tab" | "stage">) {
  if (card.tab === "active") return { label: "تتبّع الطلب", hint: "يفتح حالة الطلب وموعده" };
  if (card.tab === "completed") return { label: "عرض الإيصال", hint: "يفتح الطلب وإيصاله" };
  return { label: "تفاصيل الطلب", hint: "يفتح الطلب" };
}

/** A delivered order that came back stays in «المكتملة», with this badge. */
export function returnsBadge(card: Pick<OrderCard, "returns">) {
  return card.returns === "partial" ? "أُرجع جزء منه" : card.returns === "full" ? "أُرجع كاملاً" : null;
}

export const NO_APPOINTMENT = "لم يُحدّد وقت الوصول بعد";
/** Her captain is named, but his number has not reached us. */
export const NO_COURIER_PHONE = "لم يصلنا رقم الكابتن بعد.";

/** The delivery window, told apart: confirmed with her, or proposed by the captain and not yet agreed. Damascus time;
 *  never an hour the server did not give. */
export function appointmentWords(appointment: Appointment | null, now: Date = new Date()) {
  if (!appointment || !appointment.from) return null;
  const { from, to } = appointment;
  const when = `${damascusDay(from, now)}، ${to ? `من ${damascusTime(from)} إلى ${damascusTime(to)}` : `الساعة ${damascusTime(from)}`}`;
  return appointment.kind === "confirmed"
    ? { confirmed: true, title: "موعد التوصيل مؤكَّد", when, short: `موعد مؤكَّد: ${when}` }
    : { confirmed: false, title: "موعد مقترح من الكابتن، لم يُؤكَّد بعد", when, short: `موعد مقترح: ${when}` };
}

/** Whether an answer may replace what is shown: an order's revision only goes up, so an older answer (a slow request
 *  overtaken by a newer one) is ignored. The same revision may carry a later return, so it is taken. */
export function isNewer(current: Pick<OrderCard, "revision"> | null | undefined, incoming: Pick<OrderCard, "revision">) {
  return !current || Number(incoming.revision ?? 0) >= Number(current.revision ?? 0);
}

const sameAppointment = (a: Appointment | null, b: Appointment | null) =>
  (!a && !b) || (!!a && !!b && a.kind === b.kind && a.from === b.from && a.to === b.to);

/** The one sentence a refresh is announced with (role=status), or nothing when nothing she would care about changed:
 *  never bare numbers. */
export function changeSentence(prev: OrderDetail, next: OrderDetail, now: Date = new Date()): string | null {
  if (prev.stage !== next.stage) return `تغيّرت حالة طلبك: ${next.stage_label}.`;
  if (!sameAppointment(prev.appointment, next.appointment)) {
    const words = appointmentWords(next.appointment, now);
    if (!words) return `أُلغي الموعد السابق. ${NO_APPOINTMENT}.`;
    return words.confirmed ? `تأكَّد موعد التوصيل: ${words.when}.` : `اقترح الكابتن موعداً: ${words.when}.`;
  }
  if ((prev.courier?.name ?? null) !== (next.courier?.name ?? null)) {
    return next.courier ? `كابتن التوصيل لطلبك الآن: ${next.courier.name}.` : "لم يعد للطلب كابتن توصيل معيَّن، ونعيّن له كابتناً.";
  }
  if (prev.money.returned !== next.money.returned) return "تحدّث إيصال طلبك بالقطع المُرجعة.";
  if ((next.public_note ?? null) !== (prev.public_note ?? null) && next.public_note) return "كتب لك الكابتن ملاحظة.";
  return null;
}

/** «ماذا بعد؟»: what happens next, in one line under where the order is now. */
export function nextWords(order: Pick<OrderDetail, "stage" | "total" | "appointment" | "seller" | "courier"> & { available?: AvailableRequest | null }) {
  const pay = `المبلغ عند الاستلام ${money(order.total)}.`;
  // She already said when she can answer: what follows is his call, not another step of hers.
  if (order.available && MISSED.includes(order.stage)) return "يتصل بك الكابتن كما طلبت. إن تغيّر وقتك، اتصل به.";
  switch (order.stage) {
    case "awaiting_captain": return "نعيّن كابتن التوصيل، ثم يتصل بك لتحديد الموعد.";
    case "preparing": return `يتصل بك ${order.courier ? `الكابتن ${order.courier.name}` : "الكابتن"} ليتفق معك على موعد التوصيل.`;
    case "scheduled": return `يتصل بك الكابتن قبل الوصول. ${pay}`;
    case "postponed": return order.appointment?.kind === "proposed" ? "اتصل بالكابتن إن لم يناسبك الموعد المقترح." : "نوصل طلبك في الموعد الجديد.";
    case "on_the_way": return `أبقِ هاتفك قريباً، فالكابتن يتصل بك عند الوصول. ${pay}`;
    case "missed_call": case "phone_off": return "سيحاول الكابتن الاتصال بك مجدداً. أبقِ هاتفك متاحاً، أو اتصل به الآن.";
    case "address_closed": return "وصل الكابتن ولم يجد أحداً يستلم الطلب. أخبره متى تكون متاحاً، أو اتصل به.";
    case "ship_waiting": case "ship_moving": return "تتابع شركة الشحن طلبك، ونحدّث حالته هنا.";
    case "ship_branch": return "طلبك في فرع شركة الشحن، جاهز للاستلام.";
    case "ship_failed": return `تواصل مع ${order.seller.name ?? "مسوّقتك"} لترتيب الاستلام.`;
    case "delivered": return "وصلك الطلب، وإيصاله أدناه.";
    case "returning": return "الطلب في طريق العودة إلى المستودع.";
    case "returned": return "أُعيد الطلب، وإيصاله أدناه.";
    case "cancelled": return "لن يصلك هذا الطلب، ولا يُطلب منك أي مبلغ.";
    default: return "نتابع طلبك ونحدّث حالته هنا.";
  }
}

/** The steps so far, oldest first. The server's steps are the order's status changes, each at its own time. A window
 *  agreed or a postponement changes the stage without one, so the stage she reads now closes the list, with no time of
 *  its own (`at: null`): the order's last change may be something else, and a step is never given a time it did not have. */
export function timelineSteps(order: Pick<OrderDetail, "timeline" | "stage" | "stage_label">): { stage: Stage; at: string | null; label: string }[] {
  const steps: { stage: Stage; at: string | null; label: string }[] = [...order.timeline];
  const last = steps[steps.length - 1];
  if (!last || last.stage !== order.stage) steps.push({ stage: order.stage, at: null, label: order.stage_label });
  return steps;
}

/** The receipt's lines: what was delivered, a free piece marked as a gift, and each returned piece as its own line. */
export function receiptLines(lines: OrderLine[]) {
  const paid = lines.map((l, i) => ({ key: `${l.product_id}-${i}`, name: l.name ?? "منتج", image: l.image, qty: l.qty, unit: Number(l.unit_price),
    total: Number(l.line_total), free: l.free }));
  const returned = lines.flatMap((l, i) => (l.returned_qty > 0
    ? [{ key: `${l.product_id}-${i}-back`, name: l.name ?? "منتج", image: l.image, qty: l.returned_qty, unit: Number(l.unit_price),
      total: -Number(l.unit_price) * l.returned_qty, free: l.free }]
    : []));
  return { paid, returned };
}

export type MoneyRow = { key: string; label: string; amount: number; strong?: boolean; minus?: boolean };
/** The amounts under the lines, each named, discounts and returns as minus; with returns, paid − returned = net. */
export function moneyRows(order: Pick<OrderDetail, "money" | "delivery" | "tab">): MoneyRow[] {
  const m = order.money;
  const rows: MoneyRow[] = [{ key: "items", label: "المنتجات", amount: Number(m.items_total) }];
  if (Number(m.discount) > 0) rows.push({ key: "discount", label: "الخصم", amount: Number(m.discount), minus: true });
  rows.push({ key: "area", label: order.delivery.kind === "shipping" ? "أجرة الشحن" : "أجرة المنطقة", amount: Number(m.area_fee) });
  if (Number(m.door_fee) > 0) rows.push({ key: "door", label: "التوصيل إلى باب البيت", amount: Number(m.door_fee) });
  if (Number(m.delivery_discount) > 0) rows.push({ key: "delivery-discount", label: "خصم التوصيل", amount: Number(m.delivery_discount), minus: true });
  const delivered = order.tab === "completed";
  rows.push({ key: "total", label: delivered ? "المدفوع عند الاستلام" : order.tab === "cancelled" ? "الإجمالي" : "الإجمالي عند الاستلام", amount: Number(m.total), strong: true });
  if (Number(m.returned) > 0) {
    rows.push({ key: "returned", label: "ثمن القطع المُرجعة", amount: Number(m.returned), minus: true });
    rows.push({ key: "net", label: "الصافي بعد الإرجاع", amount: Number(m.net), strong: true });
  }
  return rows;
}

/** The return policy in one line (owner's decision, 22 December 2026), before buying and on the receipt. */
export const RETURN_POLICY = "عند الإرجاع يُعاد ثمن القطع المُرجعة، ولا تُعاد أجرة التوصيل. القطعة المجانية تُرجَع مع القطع التي استحقّتها.";

/** Where the order goes, in her words. */
export function deliveryWords(delivery: OrderDetail["delivery"]) {
  if (delivery.mode === "door" && delivery.door_address) {
    const d = delivery.door_address;
    const parts = [d.street && `شارع ${d.street}`, d.building && `بناء ${d.building}`, d.floor && `الطابق ${d.floor}`, d.apartment && `شقة ${d.apartment}`, d.landmark]
      .filter(Boolean).join("، ");
    return { title: "إلى باب البيت", body: parts || delivery.address || "" };
  }
  return { title: delivery.kind === "shipping" ? "شحن إلى" : "التسليم في الشارع", body: delivery.address ?? "" };
}

/** The order's own address, for its QR code and a shared link. */
export const orderLink = (origin: string, id: string) => `${origin.replace(/\/+$/, "")}/orders/${id}`;

/** A page appended to the list, without the cards it already holds (a newer order pushed one down a page). */
export function appendPage(shown: OrderCard[], page: OrderCard[]) {
  const seen = new Set(shown.map((o) => o.id));
  return [...shown, ...page.filter((o) => !seen.has(o.id))];
}

/** A refusal that means she is not signed in (no session, or one that ended). */
export const signedOutError = (code: string) => /CUSTOMER_REQUIRED|permission denied|JWT|not_authenticated/i.test(code);

/** Each tab's empty state, with a way forward. */
export function emptyWords(tab: OrdersTab, store: string | null) {
  const shop = store ? `تسوّق من ${store}` : "افتح معرضاً";
  switch (tab) {
    case "active": return { title: "لا طلبات جارية الآن", body: "حين تؤكد طلباً تجده هنا، وتتابع منه موعده وكابتن التوصيل.", action: shop, to: "shop" as const };
    case "completed": return { title: "لم يكتمل طلب بعد", body: "يظهر هنا كل طلب وصلك، بإيصاله.", action: "الطلبات الجارية", to: "active" as const };
    case "cancelled": return { title: "لا طلبات ملغاة", body: "لم يُلغَ أي طلب من طلباتك.", action: "كل الطلبات", to: "all" as const };
    default: return { title: "لا طلبات بعد", body: "اختر ما يعجبك وأكّد طلبك، فتجده هنا وتتابعه حتى يصلك.", action: shop, to: "shop" as const };
  }
}

/** The attempts that missed her: the captain called and she did not answer, her phone was off, or nobody was at the
 *  address. Only after one of them may she say she is available now. */
export const MISSED: readonly Stage[] = ["missed_call", "phone_off", "address_closed"];

/** «أنا متاح الآن»: offered on an order on its way, after a missed attempt, while it has a captain to tell; once she
 *  asked for this attempt, said as done instead (a newer attempt offers it again). */
export function availableOffer(order: Pick<OrderDetail, "tab" | "stage" | "courier" | "available">): "ask" | "asked" | null {
  if (order.tab !== "active" || !MISSED.includes(order.stage) || !order.courier) return null;
  return order.available ? "asked" : "ask";
}

/** A request already sent, in her words: when it suits her (Damascus time), or that he will call soon. */
export function availableWords(request: AvailableRequest, now: Date = new Date()) {
  const suits = request.suits
    ? `${damascusDay(request.suits.from, now)}، من ${keep(damascusTime(request.suits.from))} إلى ${keep(damascusTime(request.suits.to))}`
    : null;
  return {
    title: "أبلغنا الكابتن أنك متاح",
    body: suits ? `يتصل بك في الوقت الذي يناسبك: ${suits}.` : "يتصل بك في أقرب وقت. أبقِ هاتفك قريباً.",
    suits,
  };
}

/** An hour and its «ص/م» never break apart in a wrapped line. */
const keep = (time: string) => time.replace(/ /g, "\u00a0");
const HOUR = 3600000;
/** Damascus is UTC+3 all year (since 2022). */
const DAMASCUS_MS = 3 * HOUR;
const damascusIso = (ms: number) => `${new Date(ms + DAMASCUS_MS).toISOString().slice(0, 19)}+03:00`;

export type SuitsOption = { key: string; label: string; from: string | null; to: string | null;
  /** The two halves of the label: the hours (the choice's title) and the day (under it), so a narrow screen wraps less. */
  range?: string; day?: string };
/** The times she may offer: «الآن» first (no time), then two-hour windows the server accepts — within two days, between
 *  08:00 and 22:00 in Damascus, on one day: the next two of today, and tomorrow morning. Each end carries its offset. */
export function suitsOptions(now: Date = new Date()): SuitsOption[] {
  const options: SuitsOption[] = [{ key: "now", label: "الآن", from: null, to: null }];
  const local = now.getTime() + DAMASCUS_MS;
  const dayStart = Math.floor(local / (24 * HOUR)) * 24 * HOUR;
  const window = (startMs: number, key: string) => {
    const from = startMs - DAMASCUS_MS, to = from + 2 * HOUR;
    const fromIso = damascusIso(from), toIso = damascusIso(to);
    const range = `من ${keep(damascusTime(fromIso))} إلى ${keep(damascusTime(toIso))}`, day = damascusDay(fromIso, now);
    options.push({ key, label: `${day}، ${range}`, from: fromIso, to: toIso, range, day });
  };
  let start = Math.max(Math.ceil(local / HOUR) * HOUR, dayStart + 8 * HOUR);
  for (let i = 0; i < 2 && start + 2 * HOUR <= dayStart + 22 * HOUR; i++, start += 2 * HOUR) window(start, `today-${i}`);
  window(dayStart + 24 * HOUR + 10 * HOUR, "tomorrow");
  return options;
}

/** The server's answer to «أنا متاح الآن», in her words: done, or why not. */
export function availableFailure(code: string, detail?: string | null) {
  if (code === "SUITS") return detail || "اختر وقتاً صحيحاً يناسبك.";
  if (code === "not_now") return "تغيّرت حالة طلبك، فلم يعد ينتظر اتصالاً منك. حدّثنا الشاشة.";
  if (code === "not_found") return "لم نجد هذا الطلب في حسابك.";
  if (code === "offline") return "لا اتصال بالإنترنت. لم يصل طلبك إلى الكابتن، فأعد المحاولة.";
  return "تعذّر إبلاغ الكابتن الآن. أعد المحاولة بعد قليل.";
}
