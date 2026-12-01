import { View } from "react-native";
import { Text, useTheme } from "./primitives";
import { money, walletPaid } from "../domain/model";
import type { Order } from "../domain/types";

/** #91: a purchase paid from the buyer's balance. Said in words, not by colour: nothing is collected from the
 *  recipient, and the captain's fee is taken off what he owes the company (he keeps it). */
export function WalletPaidNote({ order, currency, testID }: {
  order: Pick<Order, "order_source" | "delivery_fee" | "status">;
  currency: string;
  testID?: string;
}) {
  const { colors, s } = useTheme();
  if (!walletPaid(order)) return null;
  const fee = money(order.delivery_fee, currency);
  return (
    <View testID={testID} style={{ backgroundColor: colors.soft, borderRadius: 12, padding: 10, gap: 4 }}>
      <Text style={{ fontWeight: "700" }}>لا تحصيل نقدي من المستلمة</Text>
      <Text style={s.muted}>
        {order.status === "delivered"
          ? `خُصمت أجرتك ${fee} من المستحق عليك للشركة، لتحتفظ بها.`
          : `أجرتك ${fee} تخصم من المستحق عليك للشركة عند التسليم، لتحتفظ بها.`}
      </Text>
    </View>
  );
}
