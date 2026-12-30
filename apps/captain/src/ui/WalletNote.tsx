import { L, Note, useLeaf } from "@naturecare/ui";
import { money, walletPaid } from "../domain/model";
import type { Order } from "../domain/types";

/** #91: a purchase paid from the buyer's balance. Said in words, not by colour: nothing is collected at the customer's, and the captain's wage
 *  is taken off what he owes the administration, so he keeps it. */
export function WalletPaidNote({ order, currency, testID }: {
  order: Pick<Order, "order_source" | "delivery_fee" | "status">;
  currency: string;
  testID?: string;
}) {
  const c = useLeaf();
  if (!walletPaid(order)) return null;
  const fee = money(order.delivery_fee, currency);
  return (
    <Note testID={testID} icon="wallet" tone="info" title="لا تحصّل، مدفوع من رصيد الزبون">
      <L size={14} color={c.muted}>{order.status === "delivered" ? `خُصمت أجرتك ${fee} مما عليك للإدارة، فبقيت معك.` : `أجرتك ${fee} تُخصم مما عليك للإدارة عند التسليم، فتبقى معك.`}</L>
    </Note>
  );
}
