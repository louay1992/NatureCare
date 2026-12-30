import { useCallback } from "react";
import { Platform, View } from "react-native";
import * as Haptics from "expo-haptics";
import { SwipeConfirm } from "@naturecare/ui/src/SwipeConfirm";
import { HoldButton, type HapticHandler } from "@naturecare/ui";
import { Button, Card, Icon, Text, useTheme } from "./primitives";
import { adminPayment, cashDue, money, prepaidPaid, walletPaid } from "../domain/model";
import { orderOfferLine, orderOfferWage } from "../domain/offers";
import { freeItemsLabel } from "../domain/operations";
import { WalletPaidNote } from "./WalletNote";
import type { Order } from "../domain/types";
import type { Preferences } from "../domain/preferences";

export function DeliveryConfirm({
  order,
  currency,
  prefs,
  pending,
  onConfirm,
  onCancel,
  error,
}: {
  order: Order;
  currency: string;
  prefs: Preferences;
  pending: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  error: string;
}) {
  const { colors, s } = useTheme();
  const wallet = walletPaid(order);
  const gifts = freeItemsLabel(order);
  return (
    <View style={{ gap: 12 }}>
      <Card style={{ backgroundColor: colors.soft, gap: 8 }}>
        <View style={s.row}>
          <Icon name="checkc" size={26} />
          <Text style={{ flex: 1, fontWeight: "700" }}>
            {order.customer_name} · #{order.order_no}
          </Text>
        </View>
        <Text style={s.muted}>المبلغ المحصّل</Text>
        <Text testID="confirm-delivery-amount" style={{ fontWeight: "700", fontSize: 24, lineHeight: 32 }}>
          {money(cashDue(order), currency)}
        </Text>
      </Card>
      <WalletPaidNote order={order} currency={currency} testID="confirm-delivery-wallet" />
      {!!gifts && (
        <View testID="confirm-delivery-gifts" style={[s.row, { backgroundColor: colors.soft, borderRadius: 12, padding: 10, gap: 8 }]}>
          <Icon name="gift" size={20} color={colors.primary} />
          <Text style={{ flex: 1, fontWeight: "700" }}>سلّم الهدايا مع الطلب: {gifts}</Text>
        </View>
      )}
      {!!orderOfferLine(order, currency) && (
        <View testID="confirm-delivery-offer" style={{ backgroundColor: colors.soft, borderRadius: 12, padding: 10, gap: 4 }}>
          <Text style={{ fontWeight: "700", color: colors.green }}>{orderOfferLine(order, currency)}</Text>
          <Text style={s.muted}>{orderOfferWage(order, currency)}</Text>
        </View>
      )}
      {adminPayment(order) && <View testID="confirm-delivery-admin" style={{ backgroundColor: colors.soft, borderRadius: 12, padding: 10, gap: 4 }}>
        <Text style={{ fontWeight: "700" }}>مدفوع للإدارة · لا تحصيل عند الباب</Text>
        <Text style={s.muted}>لن تُضاف قيمة الطلب إلى عهدتك. أجرتك {money(order.delivery_fee, currency)} محفوظة.</Text>
      </View>}
      {!adminPayment(order) && prepaidPaid(order) && (
        <View testID="confirm-delivery-prepaid" style={{ backgroundColor: colors.soft, borderRadius: 12, padding: 10, gap: 4 }}>
          <Text style={{ fontWeight: "700" }}>مدفوع مسبقاً بشام كاش · لا تحصيل عند الباب</Text>
          <Text style={s.muted}>يبقى ثمن المنتجات على عهدتك للإدارة كالمعتاد، وأجرتك {money(order.delivery_fee, currency)} لك.</Text>
        </View>
      )}
      {!adminPayment(order) && order.payment_method === "shamcash_cod" && <Text testID="confirm-delivery-cod" style={{ fontWeight: "700", color: colors.primary }}>يُحصّل المبلغ بشام كاش عند التسليم.</Text>}
      <Text style={s.muted}>
        {wallet || adminPayment(order) || prepaidPaid(order)
          ? "أكّد بعد تسليم الطلب للمستلمة. بعدها تُسجّل العملية في كشف حسابك ويُحدّث الجرد."
          : "أكّد بعد تسليم الطلب واستلام المبلغ. بعدها تُسجّل العملية في كشف حسابك ويُحدّث الجرد."}
      </Text>
      {!!error && (
        <Text accessibilityRole="alert" style={{ color: colors.red }}>
          {error}
        </Text>
      )}
      <HoldToConfirm
        prefs={prefs}
        pending={pending}
        onConfirm={onConfirm}
        action="تأكيد التسليم"
        pendingLabel="جارٍ تسجيل التسليم…"
        testID="confirm-delivery-hold"
      />
      <Button label="إلغاء" outline onPress={onCancel} disabled={pending} />
    </View>
  );
}

/** A deliberate confirmation: hold for the captain's chosen 2/3/5 seconds, or a plain button when he chose "tap".
 *  TalkBack and keyboards confirm with the accessibility action. */
export function HoldToConfirm({
  prefs,
  pending,
  onConfirm,
  action,
  pendingLabel,
  label,
  disabled = false,
  testID,
  icon = "checkc",
  onWhy,
}: {
  prefs: Preferences;
  pending: boolean;
  onConfirm: () => void;
  action: string;
  pendingLabel: string;
  /** What the hold button is called when its action alone does not say it. */
  label?: string;
  /** Pressed while something is still missing: leads to it. */
  onWhy?: () => void;
  disabled?: boolean;
  testID?: string;
  /** The button's mark: the check for a hand-over; another meaning (cash coming in) names its own. */
  icon?: string;
}) {
  const holdSeconds = prefs.deliveryHold === "tap" ? 0 : Number(prefs.deliveryHold), off = pending || disabled;
  // The swipe's haptics through the captain's own preference (the kit's HapticHandler contract): a click as the thumb
  // crosses the point of no return, a firm one on the confirm.
  const swipeHaptic = useCallback<HapticHandler>((kind) => {
    if (!prefs.haptics || Platform.OS === "web") return;
    void (kind === "selection" ? Haptics.selectionAsync() : Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)).catch(() => {});
  }, [prefs.haptics]);
  if (prefs.deliveryHold === "swipe")
    // An extra 8 points below keep a slipping thumb clear of «إلغاء» under it (16 in all with the parent's gap).
    return (
      <View style={{ marginBottom: 8 }}>
        <SwipeConfirm
          testID={testID}
          label={"اسحب ل" + action}
          pendingLabel={pendingLabel}
          pending={pending}
          disabled={disabled}
          onHaptic={swipeHaptic}
          onConfirm={onConfirm}
        />
      </View>
    );
  if (!holdSeconds)
    return (
      <Button
        label={pending ? pendingLabel : action}
        icon={icon}
        onPress={() => { if (!off) onConfirm(); }}
        disabled={off}
        testID={testID}
      />
    );
  return (
    <HoldButton testID={testID} label={label ?? action} busyLabel={pendingLabel} seconds={holdSeconds} icon={icon} busy={pending} disabled={disabled} onDone={onConfirm} onWhy={onWhy}
      onHaptic={(kind) => { if (prefs.haptics && Platform.OS !== "web") void (kind === "ready" ? Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium) : Haptics.selectionAsync()).catch(() => {}); }} />
  );
}
