export type OrderReply = {
  approval: "pending" | "confirmed" | "dispute" | "unknown";
  first_opened: string | null;
  last_opened: string | null;
  decision_at: string | null;
  issue: "both" | "items" | "price" | null;
  review: boolean;
  can_share: boolean;
  consent: boolean;
  required: boolean;
  revision: number;
};
export type ReplyList = Record<string, OrderReply>;
export type OrderLink = { ticket: string } | { phone: string; message: string };
export type LinkMode = "seller" | "captain" | "whatsapp";

export function replyLabel(reply: OrderReply) {
  switch (reply.approval) {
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
        ? "فُتحت الصفحة · بانتظار تأكيد الزبون"
        : "بانتظار تأكيد الزبون · لم يُسجَّل فتح الصفحة";
  }
}
export function replyTime(reply: OrderReply) {
  const at = reply.decision_at || reply.last_opened;
  if (!at) return "";
  return (
    (reply.decision_at
      ? reply.approval === "pending"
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
