// «حصتي» on an order row (NC355-14, NC355-116). The server names the state of her share for the order, by the rule of
// «أرباحي من الفريق»; the row never guesses a return from a zero credit:
//   open / awaiting_carrier  the estimate as expected (the second with the carrier money still owed);
//   credited                 what was credited, with a note when the team deputy took the whole share;
//   partly_returned          what stays credited after the return;
//   cancelled / returned     nothing owed, with the reason.
// A server without the state keeps the estimate.
export type ShareState = "open" | "awaiting_carrier" | "cancelled" | "credited" | "partly_returned" | "returned";
export type ShareSource = { status: string; my_share: number; credited?: number | null; deputy_credited?: number | null; share_state?: ShareState | string | null };
export type ShareLine = { label: string; amount: number | null; note?: string };

export function shareLine({ my_share, credited, deputy_credited, share_state }: ShareSource): ShareLine {
  const earned = Number(credited ?? 0);
  switch (share_state) {
    case "open": return { label: "حصتي المتوقعة", amount: Number(my_share) };
    case "awaiting_carrier": return { label: "حصتي المتوقعة", amount: Number(my_share), note: "سُلّم، بانتظار مبلغ شركة الشحن" };
    case "credited":
      return earned <= 0 && Number(deputy_credited ?? 0) > 0
        ? { label: "حصتي", amount: 0, note: "حصة الإشراف كلها لنائبة الفريق" }
        : { label: "حصتي", amount: earned };
    case "partly_returned": return { label: "حصتي", amount: earned, note: "بعد مرتجع جزئي" };
    case "cancelled": return { label: "حصتي", amount: null, note: "لا حصة: أُلغي الطلب" };
    case "returned": return { label: "حصتي", amount: null, note: "لا حصة: أُرجع الطلب" };
    default: return { label: "حصتي", amount: Number(my_share) };
  }
}
