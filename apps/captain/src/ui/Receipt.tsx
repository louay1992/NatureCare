// After a delivery: a success mark (circle then check, 470 ms, Motion UI 1) and a ticket-shaped receipt that drops in
// (Dqnamo Receipt Printer + Ticket + Stamp, 700 ms on the phone). Both appear only after the server confirmed.
import React, { useEffect } from "react";
import { Animated, Easing, Platform, Share, View } from "react-native";
import { Button, Icon, Text, useMotion, useTheme } from "./primitives";
import { useAnimatedValue } from "./animation";
import { adminPayment, cashDue, date, money } from "../domain/model";
import { orderOfferWage } from "../domain/offers";
import { landRun, orderOfferRows, readOrderOffer } from "@naturecare/ui";
import type { Order } from "../domain/types";

const native = Platform.OS !== "web";

export function SuccessCheck({ size = 72 }: { size?: number }) {
  const { colors } = useTheme();
  const motion = useMotion();
  const ring = useAnimatedValue(motion ? 0 : 1),
    tick = useAnimatedValue(motion ? 0 : 1);
  useEffect(() => {
    if (!motion) { ring.setValue(1); tick.setValue(1); return; }
    return landRun(Animated.sequence([
      Animated.timing(ring, { toValue: 1, duration: 200, easing: Easing.out(Easing.cubic), useNativeDriver: native }),
      Animated.spring(tick, { toValue: 1, useNativeDriver: native, speed: 18, bounciness: 10 }),
    ]), () => { ring.setValue(1); tick.setValue(1); }, 1200);
  }, [motion, ring, tick]);
  return (
    <Animated.View
      accessibilityLabel="تم بنجاح"
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: colors.successFill,
        alignItems: "center",
        justifyContent: "center",
        opacity: ring,
        transform: [{ scale: ring.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) }],
      }}
    >
      <Animated.View style={{ opacity: tick, transform: [{ scale: tick.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }) }] }}>
        <View style={{ width: size * 0.62, height: size * 0.62, borderRadius: size, backgroundColor: colors.action, alignItems: "center", justifyContent: "center" }}>
          <Icon name="check" size={size * 0.36} color="#fff" />
        </View>
      </Animated.View>
    </Animated.View>
  );
}

export function DeliveryReceipt({
  order,
  currency,
  captain,
  onNext,
  onClose,
  hasNext,
}: {
  order: Order;
  currency: string;
  captain: string;
  onNext: () => void;
  onClose: () => void;
  hasNext: boolean;
}) {
  const { colors, s } = useTheme();
  const motion = useMotion();
  const drop = useAnimatedValue(motion ? 0 : 1);
  useEffect(() => {
    if (!motion) { drop.setValue(1); return; }
    return landRun(Animated.timing(drop, { toValue: 1, duration: 700, delay: 300, easing: Easing.out(Easing.cubic), useNativeDriver: native }), () => drop.setValue(1), 1000);
  }, [motion, drop]);
  const at = order.delivered_at || new Date().toISOString();
  const row = (label: string, value: string, strong = false) => (
    <View style={[s.row, { justifyContent: "space-between" }]}>
      <Text style={s.muted}>{label}</Text>
      <Text style={{ fontWeight: strong ? "700" : "400", fontSize: strong ? 20 : 16, fontVariant: ["tabular-nums"] }}>{value}</Text>
    </View>
  );
  const notch = (side: "left" | "right") => (
    <View style={{ position: "absolute", top: "58%", [side]: -12, width: 24, height: 24, borderRadius: 12, backgroundColor: colors.bg }} />
  );
  return (
    <View style={{ gap: 16, alignItems: "stretch" }} testID="delivery-receipt">
      <View style={{ alignItems: "center", gap: 8 }}>
        <SuccessCheck />
        <Text accessibilityRole="header" style={s.heading}>
          تم التسليم
        </Text>
      </View>
      <Animated.View
        style={{
          opacity: drop,
          transform: [{ translateY: drop.interpolate({ inputRange: [0, 1], outputRange: [-24, 0] }) }],
        }}
      >
        <View style={{ backgroundColor: colors.card, borderRadius: 20, padding: 18, gap: 10, overflow: "hidden" }}>
          {notch("left")}
          {notch("right")}
          <View style={[s.row, { justifyContent: "space-between" }]}>
            <Text style={{ fontWeight: "700" }}>إيصال الطلب #{order.order_no}</Text>
            <View style={{ borderWidth: 2, borderColor: colors.green, borderRadius: 10, paddingHorizontal: 10, transform: [{ rotate: "-8deg" }] }}>
              <Text style={{ color: colors.green, fontWeight: "700", fontSize: 13 }}>تم التسليم</Text>
            </View>
          </View>
          <Text style={s.muted}>{order.customer_name}</Text>
          <View style={{ borderTopWidth: 1, borderStyle: "dashed", borderColor: colors.field, marginVertical: 4 }} />
          {adminPayment(order) && row("مدفوع للإدارة بشام كاش", money(order.total, currency))}
          {row("المبلغ المحصّل", money(cashDue(order), currency), true)}
          {/* The basket tier (stage C2): what the customer did not pay; the company bears it and his wage stays. */}
          {orderOfferRows(readOrderOffer(order)).map((r) => <React.Fragment key={r.key}>{row(r.label, money(-r.amount, currency))}</React.Fragment>)}
          {Number(order.delivery_fee) > 0 && row("أجرتك", money(order.delivery_fee, currency))}
          {!!orderOfferWage(order, currency) && <Text style={s.muted} testID="receipt-order-offer">{orderOfferWage(order, currency)}</Text>}
          {order.order_source === "personal_wallet" && <Text style={s.muted}>المنتجات والتوصيل مدفوعان من الرصيد. خُصمت أجرتك من المبلغ المستحق عليك للشركة.</Text>}
          {row("الوقت", date(at))}
        </View>
      </Animated.View>
      <Button icon={hasNext ? "truck" : "check"} label={hasNext ? "الطلب التالي" : "تم"} testID="receipt-next" onPress={hasNext ? onNext : onClose} />
      <Button
        outline
        icon="msg"
        label="مشاركة الإيصال"
        onPress={() =>
          void Share.share({
            message: `تم تسليم الطلب #${order.order_no} — ${order.customer_name}${adminPayment(order) ? "\nمدفوع للإدارة بشام كاش " + money(order.total, currency) : ""}\nالمبلغ المحصّل: ${money(cashDue(order), currency)}\nالكابتن: ${captain}\n${date(at)}`,
          }).catch(() => {})
        }
      />
    </View>
  );
}
