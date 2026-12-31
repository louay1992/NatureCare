import { followTasks, type OrderReply } from "../../../../packages/naturecare-ui/src/orderConfirmation.ts";
import { openStatuses } from "./model.ts";
import { clock as hour, dayLabel } from "./operations34.ts";
import type { Order } from "./types";

export type ReplySummary = {
  number: number;
  total: number;
  paid: boolean;
  area?: string | null;
  order?: Order;
  currency?: string;
  /** A fast order: its products and its price change at the administration only. */
  locked?: boolean;
};
export type WatchedOrder = {
  readonly: true;
  number: number;
  amount: number;
  paid: boolean;
  revision: number;
  until_at: string;
  products: { line: string; name: string; qty: number; image?: string; thumb?: string; gift?: boolean }[];
};

const local = "Asia/Damascus";
const clock = new Intl.DateTimeFormat("ar-SY-u-nu-latn", {
  timeZone: local,
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});
const day = new Intl.DateTimeFormat("en-GB", {
  timeZone: local,
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});
export function replyClock(at?: string | null, withDay = false, now = Date.now()) {
  if (!at || !Number.isFinite(Date.parse(at))) return "";
  const time = Date.parse(at);
  return (withDay && day.format(time) !== day.format(now) ? day.format(time) + " · " : "") + clock.format(time);
}
export function replyStamp(r: OrderReply) {
  const decision = replyClock(r.resolved_at || r.decision_at);
  if (r.approval === "unknown" || r.approval === "dispute")
    return {
      icon: "lock",
      tone: "danger",
      title:
        r.approval === "unknown"
          ? "الطلب لا يخصّ المستلم"
          : r.issue === "items"
            ? "اعتراض على المنتجات أو الكميات"
            : r.issue === "price"
              ? "اعتراض على المبلغ"
              : r.issue === "both"
                ? "اعتراض على المنتجات والمبلغ"
                : "اعتراض على الطلب",
      sub: "التنفيذ والتحصيل موقوفان",
    } as const;
  if (r.review)
    return { icon: "replyWait", tone: "warning", title: "قيد المراجعة", sub: "بانتظار قرار الإدارة" } as const;
  if (r.approval === "resolved")
    return { icon: "checkc", tone: "success", title: "تم حل الاعتراض", sub: decision } as const;
  if (r.approval === "confirmed" || r.decision_at)
    return {
      icon: "checkc",
      tone: "success",
      title: r.approval === "confirmed" ? "أكّد الزبون" : "تأكيد هاتفي موثّق",
      sub: decision ? "الساعة " + decision : "المنتجات والكميات والمبلغ",
    } as const;
  if (r.first_opened || r.last_opened)
    return {
      icon: "eye",
      tone: "info",
      title: "التأكيد اختياري",
      sub: ["فُتحت الصفحة", replyClock(r.last_opened || r.first_opened)].filter(Boolean).join(" · "),
    } as const;
  return { icon: "replyPage", tone: "info", title: "التأكيد اختياري", sub: "لم تُفتح الصفحة" } as const;
}

export function whatsappBlock(r: OrderReply, order?: Order) {
  if (r.approval === "unknown" || r.approval === "dispute") return "تأكيد واتساب متوقف حتى ينتهي فحص الاعتراض.";
  if (r.approval === "resolved") return "تم حل الاعتراض. لا حاجة إلى طلب تأكيد جديد.";
  if (r.review) return "الطلب بانتظار مراجعة الإدارة.";
  if (r.approval === "confirmed" || r.decision_at)
    return "وصل تأكيد الزبون على هذه النسخة. لا حاجة إلى طلب تأكيد جديد.";
  if (order && order.status !== "new" && order.status !== "assigned")
    return "تجهيز رابط التأكيد متاح للطلبات الجديدة فقط.";
  return r.can_share ? "" : "لا يمكن تجهيز رابط التأكيد حالياً. حدّث الطلب وتحقّق من المهلة.";
}
/** What stands first in the menu of an order its customer has not confirmed yet: the act he chose, or his reply and its log where that act cannot be done now. */
export function firstAct(order: Order, r: OrderReply | undefined, quick: "log" | "whatsapp" | "page") {
  if (!r || r.approval !== "pending" || r.decision_at || r.review || !openStatuses.includes(order.status)) return undefined;
  return (quick === "page" && whatsappBlock(r, order)) || (quick === "whatsapp" && !order.customer_phone) ? "log" : quick;
}

export function validReminder(reason: string) {
  const n = Array.from(reason.trim()).length;
  return n >= 4 && n <= 160;
}

// Keep this in sync with express_order_link. Only that RPC can issue the private URL.
export function draftText(info: ReplySummary) {
  const total = Number(info.total).toLocaleString("en-US", {
    minimumFractionDigits: Number.isInteger(Number(info.total)) ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return (
    "مرحباً، معك كابتن توصيل NatureCare.\nطلبك رقم " +
    info.number +
    ".\nإجمالي الفاتورة " +
    total +
    " ل.س شامل التوصيل." +
    (info.paid ? " تم الدفع مسبقاً. لا تدفع عند الاستلام." : "") +
    "\nيمكنك مراجعة المنتجات والكميات والإجمالي وإبلاغنا بأي اختلاف عبر رابط طلبك. التأكيد اختياري."
  );
}

// Keep the entire customer session in memory only while the sheet is visible.
export function checkWatch(value: WatchedOrder, revision: number, expected: number, now = Date.now()) {
  if (
    value?.readonly !== true ||
    value.revision !== revision ||
    !Number.isFinite(value.amount) ||
    value.amount < 0 ||
    !value.number ||
    value.number !== expected ||
    !(Date.parse(value.until_at) > now) ||
    typeof value.paid !== "boolean" ||
    !Array.isArray(value.products) ||
    value.products.some((p) => !p?.line || !p.name || !Number.isFinite(p.qty) || p.qty <= 0)
  )
    throw new Error("تعذّر التحقق من نسخة الطلب.");
  return value;
}

export type ReplyEvent = { at: string; icon: string; title: string; detail?: string };
const names: Record<string, string> = {
  ack: "متابعة الكابتن",
  registered: "تسجيل الطلب",
  seller_whatsapp_draft: "جهّزت المسوّقة رسالة",
  whatsapp_draft: "تجهيز رسالة التأكيد",
  opened: "فتح الصفحة",
  dispute: "اعتراض",
  confirmed: "أكّد الزبون الطلب",
  accepted: "قبول الطلب",
  price: "تعديل الفاتورة",
  offered: "عرض على الكابتن",
  departed: "انطلاق",
  nearby: "تقدير الوصول",
  door: "وصول",
  located: "مشاركة الموقع",
  upgrade: "صار توصيلاً سريعاً",
  verified: "تحقّق الاستلام",
  resolved: "تم حل الاعتراض",
  help_admin: "تصعيد للإدارة",
  help_supervisor: "تصعيد للمشرفة",
  unknown: "الطلب لا يخصّ المستلم",
  recipient: "تصحيح رقم المستلم",
  override: "تذكير استثنائي",
};
export function timeline(r: OrderReply) {
  const rows: ReplyEvent[] = [];
  const add = (at: string | null | undefined, icon: string, title: string, detail?: string) => {
    if (at && Number.isFinite(Date.parse(at))) rows.push({ at, icon, title, detail });
  };
  const identical = (a?: string | null, b?: string | null) => !!a && !!b && Date.parse(a) === Date.parse(b);
  add(r.first_opened, "replyPage", "أول فتح للصفحة");
  if (!identical(r.last_opened, r.first_opened)) add(r.last_opened, "replyHistory", "آخر فتح للصفحة");
  if (r.decision_at && !(r.approval === "resolved" && r.timeline?.some(row => row.event === "resolved"))) {
    const stamp = replyStamp(r);
    add(
      r.decision_at,
      stamp.icon,
      stamp.title,
      r.approval === "confirmed" ? "المنتجات والكميات والمبلغ" : stamp.tone === "danger" ? stamp.sub : undefined,
    );
  }
  for (const { event, at } of r.timeline || []) {
    if (event === "opened" && (identical(at, r.first_opened) || identical(at, r.last_opened))) continue;
    if (["confirmed", "unknown", "dispute"].includes(event) && identical(at, r.decision_at)) continue;
    const label =
      names[event] ||
      (event.startsWith("auto_") ? "محاولة إرسال آلي" : event.startsWith("ready_") ? "تحديث الجاهزية" : null);
    if (!label || typeof label !== "string") continue;
    const draft = event.endsWith("whatsapp_draft");
    add(
      at,
      draft ? "wa" : event === "registered" ? "box" : event === "opened" ? "replyPage" : "replyHistory",
      label,
      draft ? "لا يثبت إرسال الرسالة." : undefined,
    );
  }
  return rows.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}
export type ReplySaying = { icon: string; tone: "bad" | "warn" | "good" | "plain"; title: string; text: string };
/** The customer's answer on its page: what he said, and what the captain does now. */
export function replySay(r: OrderReply, order?: Pick<Order, "status">): ReplySaying {
  const at = replyClock(r.resolved_at || r.decision_at, true);
  if (r.approval === "unknown") return { icon: "unavailable", tone: "bad", title: "قال إن الطلب لا يخصّه", text: "القرار للإدارة وحدها. لا تسلّم ولا تحصّل أي مبلغ." };
  if (r.approval === "dispute") return { icon: "unavailable", tone: "bad", title: replyStamp(r).title, text: r.can_settle ? "لا تسلّم ولا تحصّل الآن. اتصل بالزبون واتفق معه، ثم سجّل كيف حُلّ." : "تراجعه الإدارة. لا تسلّم ولا تحصّل قبل ردها." };
  if (r.review) return { icon: "unavailable", tone: "bad", title: "الطلب قيد المراجعة", text: "تراجعه الإدارة. لا تسلّم ولا تحصّل قبل ردها." };
  if (r.approval === "resolved") return { icon: "checkc", tone: "good", title: "حُلّ الاعتراض", text: at ? `سُجّل الحل ${at}، والتسليم متاح.` : "سُجّل الحل، والتسليم متاح." };
  if (r.approval === "confirmed" || r.decision_at) return { icon: "checkc", tone: "good", title: r.approval === "confirmed" ? "أكّد الزبون الطلب" : "تأكيد هاتفي موثّق", text: ["المنتجات والكميات والمبلغ", at].filter(Boolean).join("، ") + "." };
  const late = order && order.status !== "new" && order.status !== "assigned" ? " رابط الطلب يُرسل قبل بدء التوصيل فقط." : "";
  return { icon: r.first_opened || r.last_opened ? "eye" : "replyPage", tone: "plain", title: r.first_opened || r.last_opened ? "فتح صفحة الطلب ولم يؤكد" : "لم يفتح صفحة الطلب بعد", text: "التأكيد اختياري، ولا يمنع عدمه التسليم." + late };
}

export type Ask = "issue" | "call" | "ready" | "later";
/** The one thing he asks for that nobody has answered. */
export function askOf(reply?: OrderReply): Ask | undefined {
  const tasks = followTasks(reply);
  return (["issue", "call", "ready", "later"] as const).find((key) => tasks.includes(key) && !(key === "later" && reply?.ready_seen) && !(key === "ready" && reply?.ready_seen && reply.readiness !== "now"));
}
/** In his own words, as they stand on the round's page. */
export function askWords(reply: OrderReply, now: number): string {
  const day = reply.ready_at ? dayLabel(reply.ready_at, now) : "";
  return reply.readiness === "call" ? "الزبون يريد اتصالاً منك" : reply.readiness === "now" ? "الزبون جاهز لاستلامه الآن" : reply.readiness === "waiting" ? "الزبون بانتظارك" : reply.readiness === "hour" ? `الزبون يريده بعد ساعة${reply.ready_at ? `، قرابة ${hour(reply.ready_at)}` : ""}`
    : reply.readiness === "schedule" && reply.ready_at ? `الزبون يطلبه ${day} ${hour(reply.ready_at)}` : "الزبون يحتاج وقتاً إضافياً";
}
/** Why the order may not be handed over, in the fewest words: what he objects to, or that the administration decides. */
export const objection = (reply?: OrderReply) => (reply?.approval === "dispute" && reply.issue ? replyStamp(reply).title : "القرار عند الإدارة");
