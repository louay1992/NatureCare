import React, { useEffect } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { ArrowLeft, Check, CircleAlert, PackageCheck, Truck } from "lucide-react-native";
import Animated, { FadeIn, ReduceMotion, useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { Txt } from "../../design/kit";
import { SuccessCheck } from "../../design/SuccessCheck";
import { formatDate, formatMoney } from "../../design/format";
import { font, radius, space, touch } from "../../design/tokens";
import { themedStyles, usePalette } from "../../design/Theme";
import { timing } from "../../design/motion";
import { rtlRow } from "./controls";
import { trackingPresentation, trackingSteps, type OrderTracking } from "./orderTracking";

/** Rendered inside WelcomeCarousel's existing announcement card, never as a second home banner. */
export function OrderTrackingCard({ order, hidden, stale, open }: {
  order: OrderTracking; hidden: boolean; stale: boolean; open: () => void;
}) {
  const color = usePalette(), styles = useStyles();
  const state = trackingPresentation(order);
  const progress = useSharedValue(state.step / 3);
  useEffect(() => { progress.set(timing(state.step / 3, 350)); }, [progress, state.step]);
  const progressStyle = useAnimatedStyle(() => ({ width: `${progress.get() * 100}%` }));
  const Icon = state.exception || (state.terminal && !state.success) ? CircleAlert : state.success ? PackageCheck : Truck;
  return <View style={styles.card} testID="order-tracking-card">
    <View style={styles.top}>
      <View style={styles.symbol} accessible={false}>{state.success ? <SuccessCheck size={34} ink={color.goldSoft} /> : <Icon color={color.goldSoft} size={26} />}</View>
      <View style={styles.flex}>
        <Txt kind="caption" tone="onHero" style={styles.muted}>متابعة طلبك · #{order.order_no}</Txt>
        <Animated.View key={order.status} entering={FadeIn.duration(260).reduceMotion(ReduceMotion.System)}>
          <Txt kind="title" tone="onHero" accessibilityRole="header" accessibilityLiveRegion="polite">{state.title}</Txt>
        </Animated.View>
      </View>
    </View>
    {!(state.terminal && !state.success) && <View accessible accessibilityRole="progressbar"
      accessibilityLabel={`مراحل الطلب ${order.order_no}`} accessibilityValue={{ min: 0, max: 3, now: state.step, text: trackingSteps[state.step] }}>
      <View style={styles.track}><Animated.View style={[styles.fill, progressStyle]} /></View>
      <View style={styles.steps}>{trackingSteps.map((label, index) => <View key={label} style={styles.step}>
        <View style={[styles.dot, index <= state.step && styles.done]}>{index < state.step || state.success
          ? <Check size={12} color={color.heroFrom} /> : <View style={[styles.dotCore, index === state.step && styles.dotCurrent]} />}</View>
        <Txt kind="caption" tone="onHero" style={index > state.step ? styles.muted : styles.bold}>{label}</Txt>
      </View>)}</View>
    </View>}
    <View style={styles.result}>
      <Txt kind="small" tone="onHero" style={styles.flex}>{state.detail}</Txt>
      {state.success && <Txt kind="heading" tone="onHero" testID="tracking-profit">{hidden ? "••••" : order.profit == null ? "بانتظار التحقق" : formatMoney(order.profit)}</Txt>}
    </View>
    <View style={styles.footer}>
      <Txt kind="caption" tone="onHero" style={[styles.flex, styles.muted]}>{stale ? "دون اتصال · آخر حالة محفوظة" : `آخر تحديث ${formatDate(order.updated_at)}`}</Txt>
      <Pressable accessibilityRole="button" accessibilityLabel={`تفاصيل الطلب ${order.order_no}`} onPress={open}
        style={({ pressed }) => [styles.action, pressed && { opacity: 0.7 }]}>
        <Txt kind="small" style={styles.actionText}>التفاصيل</Txt><ArrowLeft size={16} color={color.heroFrom} />
      </Pressable>
    </View>
  </View>;
}
const useStyles = themedStyles((color) => StyleSheet.create({
  card: { padding: space.md, gap: space.md, minHeight: 220 },
  top: { ...rtlRow, gap: space.sm }, flex: { flex: 1, minWidth: 0 },
  symbol: { width: 48, height: 48, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.10)" },
  muted: { color: color.heroMuted }, bold: { fontFamily: font.bold },
  track: { height: 4, borderRadius: 2, marginHorizontal: 12, backgroundColor: "rgba(255,255,255,0.22)", alignItems: "flex-end", overflow: "hidden" },
  fill: { height: 4, borderRadius: 2, backgroundColor: color.goldSoft },
  steps: { ...rtlRow, alignItems: "flex-start", marginTop: -10 },
  step: { flex: 1, alignItems: "center", gap: 5 },
  dot: { width: 18, height: 18, borderRadius: 9, backgroundColor: color.heroFrom, borderWidth: 2, borderColor: color.heroMuted, alignItems: "center", justifyContent: "center" },
  done: { backgroundColor: color.goldSoft, borderColor: color.goldSoft },
  dotCore: { width: 5, height: 5, borderRadius: 3, backgroundColor: color.heroMuted }, dotCurrent: { backgroundColor: color.heroFrom },
  result: { ...rtlRow, flexWrap: "wrap", gap: space.sm, borderRadius: radius.md, backgroundColor: "rgba(255,255,255,0.08)", padding: space.sm },
  footer: { ...rtlRow, flexWrap: "wrap", gap: space.sm },
  action: { ...rtlRow, minHeight: touch, gap: space.xs, paddingHorizontal: space.md, borderRadius: radius.pill, backgroundColor: color.onHero },
  actionText: { color: color.heroFrom, fontFamily: font.bold },
}));
