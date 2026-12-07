import React, { useEffect, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { ArrowLeft, Check, StickyNote } from "lucide-react-native";
import Animated, { FadeIn, ReduceMotion, useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { Txt } from "../../design/kit";
import { formatMoney } from "../../design/format";
import { font, radius, space, touch } from "../../design/tokens";
import { themedStyles, usePalette } from "../../design/Theme";
import { timing } from "../../design/motion";
import { rtlRow } from "./controls";
import { trackingPresentation, trackingRoute, type OrderTracking } from "./orderTracking";
import { DeliveryMotion, routeIcons, shippingMotion } from "./DeliveryMotion";

export function OrderTrackingCard({ order, hidden, stale, open, selector, navigation }: {
  order: OrderTracking; hidden: boolean; stale: boolean; open: () => void; selector?: React.ReactNode; navigation?: React.ReactNode;
}) {
  const color = usePalette(), styles = useStyles();
  // A shipping order follows its own stages (confirm, the company, the road, the branch), drawn with a truck.
  const stage = order.shipping_stage, motion = stage ? shippingMotion(stage) : null;
  const state = trackingPresentation(order), route = trackingRoute(order.status, stage);
  const [expandedNote, expandNote] = useState<string>();
  const progressValue = route.current / (route.stops.length - 1);
  const progress = useSharedValue(progressValue);
  useEffect(() => { progress.set(timing(progressValue, 350)); }, [progress, progressValue]);
  const progressStyle = useAnimatedStyle(() => ({ width: `${progress.get() * 100}%` }));
  // A parcel that came back or went to another order is a calm outcome, not a cancellation: amber, never red.
  const calm = stage === "return_received" || stage === "reassigned";
  const ink = order.status === "cancelled" && !calm ? "#FFC4BE" : state.exception || calm || order.status === "returned" ? "#FFE3B0" : state.success ? "#B7EACF" : color.onHero;
  const time = new Intl.DateTimeFormat("ar-SY", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", numberingSystem: "latn" }).format(new Date(order.updated_at));
  return <View style={styles.card} testID="order-tracking-card">
    <View style={styles.top}>
      <View style={styles.flex}><Txt kind="caption" tone="onHero">متابعة طلبك · #{order.order_no}</Txt><Txt kind="caption" tone="onHero" style={styles.muted}>آخر تحديث {time}{stale ? " · دون اتصال" : ""}</Txt></View>
      {selector}
    </View>
    <Animated.View key={stage ?? order.status} entering={FadeIn.duration(220).reduceMotion(ReduceMotion.System)} style={styles.summary}>
      <DeliveryMotion status={motion?.status ?? order.status} icon={motion?.icon} ink={ink} size={48} />
      <View style={styles.flex}>
        <Txt kind="title" tone="onHero" style={styles.title} accessibilityRole="header" accessibilityLiveRegion="polite">{state.title}</Txt>
        {(stage ? !state.success : state.exception && order.status !== "other" && !state.success) && <Txt kind="caption" tone="onHero" style={styles.muted}>{state.detail}</Txt>}
      </View>
    </Animated.View>
    <View accessible accessibilityRole="progressbar" accessibilityLabel={`مراحل الطلب ${order.order_no}`}
      accessibilityValue={{ min: 0, max: route.stops.length - 1, now: route.current, text: route.stops[route.current].label }} style={styles.journey}>
      <View style={styles.track}><Animated.View style={[styles.fill, { backgroundColor: ink }, progressStyle]} /></View>
      <View style={styles.stops}>{route.stops.map((stop) => {
        const Icon = routeIcons[stop.kind];
        return <View key={stop.kind} style={styles.stop}>
          <View style={[styles.dot, (stop.complete || stop.active) && { borderColor: ink }, stop.complete && { backgroundColor: ink }]}>
            {stop.complete ? <Check size={13} color={color.heroFrom} /> : <Icon size={14} color={stop.active ? ink : color.heroMuted} />}
          </View>
          <Txt kind="caption" tone="onHero" style={[styles.stopLabel, stop.active ? { color: ink, fontFamily: font.bold } : !stop.complete && styles.muted]}>{stop.label}</Txt>
        </View>;
      })}</View>
    </View>
    {order.status === "other" && !stage && <View style={styles.note}>
      <View style={styles.top}><StickyNote size={17} color={ink} /><Txt kind="caption" tone="onHero" style={styles.flex}>ملاحظة التوصيل</Txt></View>
      <Txt kind="small" tone="onHero" numberOfLines={expandedNote === order.id ? undefined : 3}>{state.detail}</Txt>
      {(order.status_note?.length ?? 0) > 80 && <Pressable accessibilityRole="button" accessibilityLabel={expandedNote === order.id ? "طي ملاحظة التوصيل" : "قراءة ملاحظة التوصيل كاملة"}
        accessibilityState={{ expanded: expandedNote === order.id }} onPress={() => expandNote(expandedNote === order.id ? undefined : order.id)}
        style={({ pressed }) => [styles.noteAction, pressed && styles.pressed]}>
        <Txt kind="caption" tone="onHero" style={styles.bold}>{expandedNote === order.id ? "عرض أقل" : "قراءة الملاحظة كاملة"}</Txt>
      </Pressable>}
    </View>}
    {state.success && <View style={styles.result}>
      <Txt kind="small" tone="onHero" style={styles.flex}>{state.detail}</Txt>
      <Txt kind="heading" tone="onHero" testID="tracking-profit">{hidden ? "••••" : order.profit == null ? "بانتظار التحقق" : formatMoney(order.profit)}</Txt>
    </View>}
    <View style={styles.footer}>
      {navigation ?? <Txt kind="caption" tone="onHero" style={styles.muted}>{stage ? "رحلة شحنتك" : "رحلة طلبك"}</Txt>}
      <Pressable accessibilityRole="button" accessibilityLabel={`تفاصيل الطلب ${order.order_no}`} onPress={open}
        style={({ pressed }) => [styles.action, pressed && { opacity: 0.7 }]}>
        <Txt kind="small" style={styles.actionText}>التفاصيل</Txt><ArrowLeft size={16} color={color.onHero} />
      </Pressable>
    </View>
  </View>;
}
const useStyles = themedStyles((color) => StyleSheet.create({
  card: { padding: space.md, gap: space.sm },
  top: { ...rtlRow, gap: space.sm }, summary: { ...rtlRow, gap: space.md },
  flex: { flex: 1, minWidth: 0 }, title: { flexShrink: 1 },
  muted: { color: color.heroMuted }, bold: { fontFamily: font.bold },
  journey: { paddingTop: 2 },
  track: { position: "absolute", top: 14, right: "10%", left: "10%", height: 3, backgroundColor: "rgba(255,255,255,0.22)", alignItems: "flex-end", overflow: "hidden" },
  fill: { height: 3 }, stops: { ...rtlRow, alignItems: "flex-start" },
  stop: { flex: 1, minWidth: 0, alignItems: "center", gap: 6 }, stopLabel: { textAlign: "center", width: "100%", paddingHorizontal: 2 },
  dot: { width: 27, height: 27, borderRadius: 14, backgroundColor: color.heroFrom, borderWidth: 1.5, borderColor: color.heroMuted, alignItems: "center", justifyContent: "center" },
  note: { gap: space.xs, padding: space.sm, borderRadius: radius.md, backgroundColor: "rgba(255,255,255,0.10)" },
  noteAction: { minHeight: touch, justifyContent: "center" },
  pressed: { opacity: 0.7 },
  result: { ...rtlRow, flexWrap: "wrap", gap: space.sm, borderRadius: radius.md, backgroundColor: "rgba(255,255,255,0.10)", padding: space.sm },
  footer: { ...rtlRow, justifyContent:"space-between", gap: space.sm, marginTop:space.xs },
  action: { ...rtlRow, minHeight: touch, gap: space.xs, paddingHorizontal: space.md, borderRadius: radius.pill, backgroundColor: "rgba(255,255,255,0.10)" },
  actionText: { color: color.onHero, fontFamily: font.bold },
}));
