// «حصتي» on an order row (NC355-14, NC355-116, NC355-125). The server names the state of the order from its status and
// returned quantities, and the amounts from the ledger, by the rule of
// «أرباحي من الفريق»; the row never guesses a return from a zero credit:
//   open / awaiting_carrier  the estimate as expected (the second with the carrier money still owed);
//   credited                 what was credited, with a note when the team deputy took the whole share;
//   partly_returned          what stays credited after the return;
//   cancelled / returned     nothing owed, with the reason.
// When the team changed supervisor since the order (share_owner "other", NC355-119) the shares stay with the supervisor on
// the order snapshot: no amount of hers, the reason, and the state of the order.
// A server without the state keeps the estimate.
export type ShareState = "open" | "awaiting_carrier" | "cancelled" | "credited" | "partly_returned" | "returned";
export type ShareSource = { status: string; my_share: number; credited?: number | null; deputy_credited?: number | null; share_state?: ShareState | string | null; share_owner?: "me" | "other" | "none" | string | null };
/** amount null: nothing owed to her («لا حصة»), with the reason in note. */
export type ShareLine = { label: string; amount: number | null; note?: string };

const OTHER_STATE: Record<string, string> = { partly_returned: " · بعد مرتجع جزئي", returned: " · أُرجع الطلب", cancelled: " · أُلغي الطلب" };

export function shareLine({ my_share, credited, deputy_credited, share_state, share_owner }: ShareSource): ShareLine {
  const earned = Number(credited ?? 0);
  if (share_owner === "other" && share_state)
    return { label: "حصتي", amount: null, note: "الحصة لمشرفة الفريق وقت الطلب" + (OTHER_STATE[share_state] ?? "") };
  switch (share_state) {
    case "open": return { label: "حصتي المتوقعة", amount: Number(my_share) };
    case "awaiting_carrier": return { label: "حصتي المتوقعة", amount: Number(my_share), note: "سُلّم، بانتظار مبلغ شركة الشحن" };
    case "credited":
      return earned <= 0 && Number(deputy_credited ?? 0) > 0
        ? { label: "حصتي", amount: 0, note: "حصة الإشراف كلها لنائبة الفريق" }
        : { label: "حصتي", amount: earned };
    case "partly_returned": return { label: "حصتي", amount: earned, note: "بعد مرتجع جزئي" };
    case "cancelled": return { label: "حصتي", amount: null, note: "أُلغي الطلب" };
    case "returned": return { label: "حصتي", amount: null, note: "أُرجع الطلب" };
    default: return { label: "حصتي", amount: Number(my_share) };
  }
}
