import type { Submission } from "./model";
import type { PersonalPacket } from "./personalOrders";
import { withBasketGift } from "../../../../packages/naturecare-ui/src/basket.ts";
import { withRewardVoucher } from "./plus/rewardVoucherModel.ts";

type Packet = Submission | PersonalPacket;

export const needsPaymentCheck = (packet: Packet) =>
  "p_team" in packet || packet.p_options?.payment_method === "shamcash_prepaid";

// A lookup must match submission exactly, including line order, waiting consent, gift and voucher markers.
export function submissionBody({ basket_gift: gift, reward_voucher: voucher, ...packet }: Packet, supervisor: boolean) {
  return {
    ...packet,
    ...(!("p_team" in packet) && supervisor ? { p_options: packet.p_options ?? {} } : {}),
    p_items: withRewardVoucher(withBasketGift(packet.p_items, gift), voucher),
  };
}

export class UnconfirmedPayment extends Error {
  constructor() { super("لم يصل تأكيد الطلب بعد. تحققي من الإرسال نفسه."); }
}

/** Used only for an earlier, unconfirmed attempt. A failed lookup is never a refusal of the original order.
 * A server-confirmed absence allows only a deliberate retry of the exact packet. */
export async function recoverSubmission(
  packet: Packet, supervisor: boolean, lookupOnly: boolean,
  lookup: (name: string, args: Record<string, unknown>) => Promise<unknown>,
  submit: () => Promise<string>,
): Promise<string> {
  if (!needsPaymentCheck(packet)) return submit();
  const id = await lookup("seller_submission_result", { p_packet: submissionBody(packet, supervisor), p_supervisor: supervisor })
    .catch(() => { throw Error("تعذّر التحقق من الإرسال السابق. طلبك بانتظار التأكيد."); });
  if (typeof id === "string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) return id;
  if (id !== null) throw Error("تعذّر التحقق من رقم الطلب. طلبك بانتظار التأكيد.");
  if (lookupOnly) throw new UnconfirmedPayment();
  return submit();
}
