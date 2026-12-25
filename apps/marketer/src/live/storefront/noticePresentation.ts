import { statuses } from "../model.ts";
import type { Notice, NoticeKind } from "./activity.ts";

/** What the inbox keeps while she opens a notice or closes the centre: the filters and the row she was reading. */
export type NoticeViewMemory = {
  filter: "all" | "unread" | "read";
  kind?: Notice["kind"];
  /** The row she opened or was reading (its time finds the nearest remaining row when it has left the filter). */
  anchor?: { id: string; at: string };
  offset?: number;
};

export const noticeKinds: Record<NoticeKind, string> = { team: "الفريق", order: "طلبات", pickup: "قبض", points: "نقاط", offer: "عروض", update: "تحديثات", system: "النظام", product: "منتجات" };

/** Preserve the wire kind for push and links, including existing join requests. */
export function noticeCategory(n: Notice): NoticeKind {
  return n.kind === "system" && (n.team_route || n.chat_thread || n.team_announcement) ? "team" : n.kind;
}

export function noticeStatus(notice: Notice) {
  if (notice.kind !== "order") return undefined;
  return Object.entries(statuses).find(([, label]) => notice.body.trim() === label)?.[0];
}

// The ad notices written by ads_member_notice (20261204120000 and later). Older rows carry no destination; the server
// marks them once (20261206170000) and an app on an older server still recognises them by their title.
const adPageTitles = new Set(["صفحتكِ بانتظار الموافقة", "صفحتكِ جاهزة للإعلان", "تعذّر تفعيل صفحتكِ", "تم سحب تفويض الصفحة"]);
const adCampaignTitles = new Set(["تعديل مطلوب لإعلانكِ", "تعذّر قبول الإعلان", "عرض إعلانكِ جاهز", "تم تشغيل إعلانكِ",
  "تم إيقاف الإعلان مؤقتًا", "انتهى التشغيل", "إيصال تسوية الإعلان جاهز", "رد على استفسار الإعلان", "حُجز تمويل إعلانكِ",
  "إعلانكِ يحتاج موافقة جديدة"]);
const offerTitle = "عرض إعلانكِ جاهز";

const pickupEvents: Record<string, (no: string) => string> = {
  "تم صرف الطلب": (no) => `صُرف طلب القبض ${no}`,
  "أُسند للكابتن": (no) => `أُسند طلب القبض ${no} للكابتن`,
  "بانتظار الإسناد": (no) => `طلب القبض ${no} بانتظار الإسناد`,
  "الكابتن في الطريق": (no) => `الكابتن في الطريق لطلب القبض ${no}`,
  "لم يتم الرد": (no) => `لم يتم الرد · طلب القبض ${no}`,
  "تعذّر الوصول": (no) => `تعذّر الوصول · طلب القبض ${no}`,
  "أضاف الكابتن ملاحظة": (no) => `ملاحظة من الكابتن · طلب القبض ${no}`,
  "أُغلق طلب القبض": (no) => `أُغلق طلب القبض ${no}`,
};
const orderNumber = (title: string) => title.match(/(\d+)\s*$/)?.[1];

export type NoticeView = {
  /** The event first, then the record it is about. */
  heading: string;
  /** The pieces or the message, when the event has more to say. */
  detail?: string;
  /** Its documented effect (on her profit, on the order). */
  effect?: string;
};

/** How a notice reads in the inbox: «صُرف طلب القبض 11»، «مرتجع جزئي للطلب 20»، «تم التسليم · طلب 11». */
export function presentNotice(notice: Notice): NoticeView {
  const body = notice.body.trim();
  if (notice.kind === "order") {
    if (noticeStatus(notice)) return { heading: `${body} · ${notice.title}` };
    const partial = body.match(/^مرتجع جزئي:\s*(.+?)\.\s*(.*)$/s);
    if (partial) {
      const no = orderNumber(notice.title);
      const rest = partial[2].trim().replace(/[.،]\s*$/, "");
      const kept = /بقي الطلب مسلّماً/.test(rest);
      const effect = rest.replace(/[،,]?\s*وبقي الطلب مسلّماً/, "").trim();
      return { heading: no ? `مرتجع جزئي للطلب ${no}` : `مرتجع جزئي · ${notice.title}`, detail: partial[1].trim(),
        effect: [effect, kept ? "بقية القطع مسلّمة" : ""].filter(Boolean).join(" · ") || undefined };
    }
    return { heading: notice.title, detail: body || undefined };
  }
  if (notice.kind === "pickup") {
    const no = orderNumber(notice.title), event = pickupEvents[body];
    if (no && event) return { heading: event(no) };
  }
  return { heading: notice.title, detail: body || undefined };
}

/** Kept for the home attention cards and older callers: the heading alone. */
export function noticeHeading(notice: Notice) {
  return presentNotice(notice).heading;
}

export type TeamRoute = { kind: "team"; page: "requests" | "account" | "decision" | "order"; record?: string; team?: string; applicant?: string };
export type NoticeTarget =
  | TeamRoute
  | { kind: "announcement"; revision: string }
  | { kind: "chat"; thread: string; member?: string; team?: string }
  | { kind: "order"; id: string }
  | { kind: "pickup"; id: string }
  | { kind: "points" }
  /** A product notice (server 20261213100000): the product, re-checked at the governorate it was about. */
  | { kind: "product"; id: string; province?: string }
  | { kind: "ads_campaign"; campaign: string; quote?: string; version?: number }
  | { kind: "ads" }
  | { kind: "ads_pages" }
  /** Her showcase (20261215170000): products left unpublished for want of a profit. */
  | { kind: "showcase" }
  /** A customer wrote to her store (20261225203000): that conversation. */
  | { kind: "customerChat"; room?: string };

/** Where a notice leads. Ad destinations only when «إعلاناتي» is open to her account (`ads`). */
export function noticeTarget(notice: Notice, { ads = false }: { ads?: boolean } = {}): NoticeTarget | undefined {
  if (notice.kind === "system" && notice.team_announcement) return { kind: "announcement", revision: notice.team_announcement };
  if (notice.kind === "system" && notice.chat_thread) {
    if (notice.team_route === "chat" && notice.team_id && notice.chat_member)
      return { kind: "chat", thread: notice.chat_thread, member: notice.chat_member, team: notice.team_id };
    if (!notice.team_route) return { kind: "chat", thread: notice.chat_thread };
  }
  if (notice.kind === "system" && notice.team_route === "order" && notice.team_id && notice.team_order_id)
    return { kind: "team", page: "order", team: notice.team_id, record: notice.team_order_id };
  if (notice.kind === "system" && notice.team_route === "decision")
    return { kind: "team", page: "decision", team: notice.team_id ?? undefined, record: notice.id };
  if (notice.pickup_id) return { kind: "pickup", id: notice.pickup_id };
  if (notice.order_id) return { kind: "order", id: notice.order_id };
  if (notice.kind === "points") return { kind: "points" };
  if (notice.kind === "product" && notice.product_id) return { kind: "product", id: notice.product_id, ...(notice.province_id ? { province: notice.province_id } : {}) };
  if (notice.kind === "system" && (notice.team_route === "account" || notice.team_route === "requests")) {
    return { kind: "team", page: notice.team_route, team: notice.team_id ?? undefined,
      applicant: notice.team_id && notice.team_route === "requests" ? notice.applicant_id ?? undefined : undefined };
  }
  if (notice.kind === "system" && notice.target === "showcase") return { kind: "showcase" };
  if (notice.kind === "system" && notice.target === "customer_chat") return { kind: "customerChat", room: notice.customer_room ?? undefined };
  if (!ads || notice.kind !== "system") return undefined;
  if (notice.target === "ads_campaign" && notice.ads_campaign_id) {
    return { kind: "ads_campaign", campaign: notice.ads_campaign_id, quote: notice.ads_quote_id ?? undefined, version: notice.ads_quote_version ?? undefined };
  }
  if (notice.target === "ads_pages" || (!notice.target && adPageTitles.has(notice.title))) return { kind: "ads_pages" };
  if (notice.target === "ads" || (!notice.target && adCampaignTitles.has(notice.title))) return { kind: "ads" };
  return undefined;
}

/** The words of the row's action (also what TalkBack announces as its hint). */
export function noticeActionLabel(target: NoticeTarget | undefined, notice: Notice) {
  if (!target) return undefined;
  switch (target.kind) {
    case "ads_campaign": return target.quote || notice.title === offerTitle ? "مراجعة العرض" : "فتح الحملة";
    case "ads": return "فتح إعلاناتي";
    case "ads_pages": return "فتح صفحاتي الإعلانية";
    case "announcement": return "فتح إعلان الفريق";
    case "chat": return "فتح المحادثة";
    case "team": return target.page === "decision" ? "عرض التفاصيل" : target.page === "order" ? "متابعة الطلب" : target.page === "requests" ? "مراجعة طلبات الانضمام" : "فتح إدارة الفريق";
    case "pickup": return "فتح طلب القبض";
    case "product": return "فتح المنتج والتحقق من التوفّر";
    case "showcase": return "فتح معرض الزبائن";
    case "customerChat": return "فتح المحادثة";
    default: return "فتح التفاصيل";
  }
}

export function hasNoticeDestination(notice: Notice) {
  return !!((notice.kind === "system" && (notice.team_route || notice.chat_thread || notice.team_announcement)) || notice.order_id || notice.pickup_id || notice.kind === "points" || (notice.kind === "product" && notice.product_id));
}

/** «إشعار واحد»، «إشعاران»، «6 إشعارات»، «11 إشعاراً»، «100 إشعار». */
export function noticeCount(n: number) {
  const v = Math.max(0, Math.round(Number(n) || 0));
  if (v === 0) return "لا إشعارات";
  if (v === 1) return "إشعار واحد";
  if (v === 2) return "إشعاران";
  const tail = v % 100;
  return `${v} ${tail >= 3 && tail <= 10 ? "إشعارات" : tail >= 11 && tail <= 99 ? "إشعاراً" : "إشعار"}`;
}

/** Amounts in a notice's words, hidden when she hides amounts (on screen and in what TalkBack reads). */
export function maskAmounts(text: string, hidden: boolean) {
  if (!hidden) return text;
  return text.replace(/-?\d[\d,٬.]*\s*(ل\.س|ليرة|SYP|USD|\$)/g, "•••• $1").replace(/(قيمة|بمبلغ|مبلغ)\s+-?\d[\d,٬.]*/g, "$1 ••••");
}

/** The time of a row (Damascus time); the full date stays in the details and in the day heading above it. */
export function noticeTime(value: string) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  // Syria keeps UTC+3 all year (since 2022).
  const local = new Date(date.getTime() + 3 * 3600000);
  return `${String(local.getUTCHours()).padStart(2, "0")}:${String(local.getUTCMinutes()).padStart(2, "0")}`;
}

/** The row to come back to: the one she left when it is still listed, else the nearest one after it in time. */
export function restoreRow(entries: Pick<Notice, "id" | "created_at">[], anchor?: NoticeViewMemory["anchor"]) {
  if (!anchor || !entries.length) return -1;
  const same = entries.findIndex((entry) => entry.id === anchor.id);
  if (same >= 0) return same;
  const at = Date.parse(anchor.at);
  if (!Number.isFinite(at)) return 0;
  const next = entries.findIndex((entry) => Date.parse(entry.created_at) <= at);
  return next >= 0 ? next : entries.length - 1;
}

const emptyKinds: Record<NoticeKind, string> = { team: "إشعارات فريق", order: "طلبات", pickup: "إشعارات قبض", points: "إشعارات نقاط", offer: "عروض", update: "تحديثات", system: "إشعارات نظام", product: "إشعارات منتجات" };
export type InboxEmpty = { title: string; body: string; action: "all" | "clear" | "retry" | "refresh" };
/** Why the list is empty, and what helps: everything read, nothing of this type, or no connection. */
export function inboxEmpty({ failed, filter, kind, total }: { failed: boolean; filter: NoticeViewMemory["filter"]; kind?: NoticeKind; total: number }): InboxEmpty {
  if (failed) return { title: "تعذّر تحميل الإشعارات", body: "تحققي من الاتصال ثم أعيدي المحاولة.", action: "retry" };
  if (!total) return { title: "لا إشعارات بعد", body: "تصلكِ هنا تحديثات الطلبات والقبض والنقاط والإعلانات.", action: "refresh" };
  if (kind) return { title: `لا توجد ${emptyKinds[kind]} ضمن هذا الفلتر`, body: filter === "all" ? "اختاري نوعاً آخر أو اعرضي كل الأنواع." : "جرّبي «الكل» أو امسحي فلتر النوع.", action: "clear" };
  if (filter === "unread") return { title: "قرأتِ كل إشعاراتك", body: "تصلكِ الإشعارات الجديدة هنا أولاً.", action: "all" };
  if (filter === "read") return { title: "لا إشعارات مقروءة بعد", body: "ما تفتحينه أو تعلّمينه مقروءاً يظهر هنا.", action: "all" };
  return { title: "لا إشعارات بعد", body: "تصلكِ هنا تحديثات الطلبات والقبض والنقاط والإعلانات.", action: "refresh" };
}
