export const resolutionReasons = {
  clarified: "توضيح سوء فهم",
  price: "تصحيح السعر",
  items: "تصحيح المنتجات أو الكميات",
  both: "تصحيح المنتجات والسعر",
  mistake: "اعتراض بالخطأ",
  other: "حل آخر بالاتفاق مع الزبون",
};
export type ResolutionReason = keyof typeof resolutionReasons;
export type OrderReply = {
  /** He sent his place from the page of his order (captains only). */ located?: boolean;
  can_settle?: boolean;
  can_correct?: boolean;
  resolved_at?: string | null;
  approval: "pending" | "confirmed" | "dispute" | "unknown" | "resolved";
  first_opened: string | null;
  last_opened: string | null;
  decision_at: string | null;
  issue: "both" | "items" | "price" | null;
  review: boolean;
  can_share: boolean;
  consent: boolean;
  required: boolean;
  revision: number;
  ready_seen?: string | null;
  readiness?: string | null;
  ready_at?: string | null;
  eta?: string | null;
  risk?: boolean;
  timeline?: { event: string; at: string; role?: string; reason?: ResolutionReason }[];
  assistance?: string;
  contact_by?: string;
  cool_until?: string;
  door?: string;
  pin_required?: boolean;
  verified?: boolean;
};
export type ReplyList = Record<string, OrderReply>;
export type OrderLink = { ticket: string } | { phone: string; message: string };
export type LinkMode = "seller" | "captain" | "whatsapp";

export function replyLabel(reply: OrderReply) {
  switch (reply.approval) {
    case "resolved":
      return "تم حل الاعتراض";
    case "confirmed":
      return "أكّد الزبون المنتجات والكميات والمبلغ";
    case "unknown":
      return "الطلب لا يخصّ المستلم · التنفيذ موقوف";
    case "dispute":
      return (
        "اعتراض على " +
        (reply.issue === "items"
          ? "المنتجات أو الكميات"
          : reply.issue === "price"
            ? "المبلغ"
            : "المنتجات والمبلغ") +
        " · التنفيذ موقوف"
      );
    default:
      if (reply.review) return "بانتظار مراجعة الإدارة";
      if (reply.decision_at) return "تأكيد هاتفي موثّق من الإدارة";
      return reply.first_opened
        ? "فُتحت صفحة الزبون · التأكيد اختياري"
        : "لم تُفتح صفحة الزبون · التأكيد اختياري";
  }
}
export function replyTime(reply: OrderReply) {
  const at = reply.resolved_at || reply.decision_at || reply.last_opened;
  if (!at) return "";
  return (
    (reply.resolved_at || reply.decision_at
      ? reply.approval === "resolved" ? "وقت الحل " : reply.approval === "pending"
        ? "وقت التوثيق "
        : "وقت الردّ "
      : "آخر فتح ") +
    new Date(at).toLocaleString("ar-SY", {
      timeZone: "Asia/Damascus",
      day: "numeric",
      month: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }) +
    " · دمشق"
  );
}
export function orderLinkUrl(mode: LinkMode, link: OrderLink) {
  if (
    mode === "whatsapp" &&
    "phone" in link &&
    /^9639[0-9]{8}$/.test(link.phone) &&
    /\nhttps:\/\/order\.nature-care\.net\/#[-0-9a-f]{36}$/.test(link.message)
  ) {
    return (
      "https://wa.me/" +
      link.phone +
      "?text=" +
      encodeURIComponent(link.message)
    );
  }
  if (
    mode !== "whatsapp" &&
    "ticket" in link &&
    /^[0-9a-f-]{36}$/.test(link.ticket)
  ) {
    return "https://order.nature-care.net/#watch/" + link.ticket;
  }
  throw new Error("تعذر تجهيز رابط الطلب");
}
export const followLabels = {
  risk: "Express · اقتربت المهلة",
  issue: "اعتراض",
  call: "طلب اتصال",
  ready: "جاهز الآن",
  later: "تأجيل أو موعد",
  opened: "فتح بلا تأكيد",
  unopened: "لم تُفتح الصفحة",
};
export type FollowKey = keyof typeof followLabels;
export function followTasks(r?: OrderReply): FollowKey[] {
  if (!r) return [];
  const tasks: FollowKey[] = [];
  if (r.risk) tasks.push("risk");
  if (r.review || r.approval === "unknown" || r.approval === "dispute")
    tasks.push("issue");
  else if (r.approval === "pending" && !r.decision_at)
    tasks.push(r.first_opened ? "opened" : "unopened");
  else if (r.readiness === "call") {
    if (!r.ready_seen) tasks.push("call");
  } else if (
    ["now", "waiting"].includes(r.readiness || "") ||
    (!!r.ready_at && Date.parse(r.ready_at) <= Date.now())
  )
    tasks.push("ready");
  else if (r.readiness) tasks.push("later");
  return tasks;
}
export function readyText(r: OrderReply) {
  const words: Record<string, string> = {
    now: "جاهز الآن",
    hour: "بعد ساعة",
    schedule: "موعد مقترح",
    waiting: "بانتظار الكابتن",
    later: "يحتاج وقتاً إضافياً",
    call: "يريد اتصالاً",
  };
  return [
    words[r.readiness || ""],
    r.ready_seen
      ? r.readiness === "call"
        ? "تم الاتصال"
        : "وافق الكابتن"
      : "",
    r.ready_at &&
      new Date(r.ready_at).toLocaleString("ar-SY", {
        timeZone: "Asia/Damascus",
        dateStyle: "short",
        timeStyle: "short",
      }),
  ]
    .filter(Boolean)
    .join(" · ");
}
export function cooldown(r: OrderReply, role: string) {
  return (
    !!r.cool_until &&
    Date.parse(r.cool_until) > Date.now() &&
    r.contact_by !== role
  );
}
export function historyLines(r: OrderReply) {
  const labels: Record<string, string> = {
    ack: "متابعة الكابتن",
    registered: "تسجيل",
    seller_whatsapp_draft: "جهّزت المسوّقة رسالة",
    whatsapp_draft: "جهّز الكابتن رسالة",
    opened: "فتح الرابط",
    dispute: "اعتراض",
    resolved: "تم حل الاعتراض",
    confirmed: "تأكيد",
    accepted: "قبول",
    price: "تعديل الفاتورة",
    offered: "عرض على الكابتن",
    departed: "انطلاق",
    nearby: "تقدير الوصول",
    door: "وصول",
    located: "مشاركة الموقع",
    upgrade: "ترقية Express",
    verified: "تحقّق الاستلام",
    help_admin: "تصعيد للإدارة",
    help_supervisor: "تصعيد للمشرفة",
    unknown: "رقم غير صحيح",
    recipient: "تصحيح رقم المستلم",
    override: "تذكير استثنائي",
  };
  return (r.timeline ?? [])
    .map((row) => {
      const label =
        labels[row.event] ||
        (row.event.startsWith("auto_")
          ? "محاولة إرسال آلي"
          : row.event.startsWith("ready_")
            ? "تحديث الجاهزية"
            : "");
      return label
        ? label +
            " · " +
            new Date(row.at).toLocaleString("ar-SY", {
              timeZone: "Asia/Damascus",
              dateStyle: "short",
              timeStyle: "short",
            })
        : "";
    })
    .filter(Boolean);
}
