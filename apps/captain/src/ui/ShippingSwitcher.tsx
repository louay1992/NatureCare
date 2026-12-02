// The switch between «طلبات التوصيل» and «طلبات الشحن» for a captain who is also the shipping officer, plus the two motion
// pieces the shipping screens share: DirectionalSwap (a screen or step that enters from the side it came from) and
// Collapsible (a section that opens and closes by height). Right to left: the first segment sits on the right, going to the
// second one slides the new screen in from the left. Reduced motion (app preference or system) swaps at once.
import React, { useEffect, useState } from "react";
import { Animated, Platform, Pressable, View } from "react-native";
import * as Haptics from "expo-haptics";
import { ease } from "@naturecare/ui";
import { Icon, RollingNumber, Text, UiContext, useMotion, useTheme } from "./primitives";
import { useAnimatedValue } from "./animation";
import RAnimated, { Easing as REasing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

const native = Platform.OS !== "web";
export type OrdersMode = "delivery" | "shipping";

/** One segment of the switch: label, live count and an optional «needs you» dot. */
function Segment({ on, label, icon, count, urgent, onPress, testID }: {
  on: boolean; label: string; icon: string; count: number; urgent: number; onPress: () => void; testID: string;
}) {
  const { colors, s } = useTheme();
  const motion = useMotion();
  const dot = useAnimatedValue(urgent ? 1 : 0);
  useEffect(() => {
    if (motion) Animated.spring(dot, { toValue: urgent ? 1 : 0, speed: 20, bounciness: 14, useNativeDriver: native }).start();
    else dot.setValue(urgent ? 1 : 0);
  }, [urgent, motion, dot]);
  const ink = on ? colors.primary : colors.muted;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="tab"
      accessibilityLabel={`${label}: ${count} طلب${urgent ? "، " + urgent + " تحتاج متابعة" : ""}`}
      accessibilityState={{ selected: on }}
      onPress={onPress}
      style={[s.row, { flex: 1, minHeight: 48, justifyContent: "center", gap: 7, paddingHorizontal: 6 }]}
    >
      <Icon name={icon} size={18} color={ink} />
      <Text numberOfLines={1} style={{ fontSize: 14, fontWeight: "700", color: on ? colors.text : colors.muted, flexShrink: 1 }}>{label}</Text>
      <View style={{ minWidth: 24, borderRadius: 12, paddingHorizontal: 6, backgroundColor: on ? colors.soft : "transparent" }}>
        <RollingNumber value={count} format={(n) => String(n)} style={{ fontSize: 13, lineHeight: 22, fontWeight: "700", textAlign: "center", color: ink }} />
      </View>
      <Animated.View
        pointerEvents="none"
        style={{ position: "absolute", top: 7, end: 10, width: 9, height: 9, borderRadius: 5, backgroundColor: colors.accent, borderWidth: 1.5, borderColor: colors.card, opacity: dot, transform: [{ scale: dot }] }}
      />
    </Pressable>
  );
}

/**
 * The orders-area switch: «طلبات التوصيل» (first, on the right) and «طلبات الشحن». The thumb slides with a spring (native
 * driver) and counts roll. `urgent` is how many shipping orders need the officer now (due for pickup or return, failed).
 */
export function ShippingSwitcher({ mode, onChange, deliveryCount, shippingCount, shippingUrgent = 0 }: {
  mode: OrdersMode; onChange: (m: OrdersMode) => void; deliveryCount: number; shippingCount: number; shippingUrgent?: number;
}) {
  const { colors } = useTheme();
  const motion = useMotion();
  const { prefs } = React.useContext(UiContext);
  const [width, setWidth] = useState(0);
  const pos = useAnimatedValue(0);
  const slot = width / 2;
  const index = mode === "delivery" ? 0 : 1;
  useEffect(() => {
    const to = slot * (1 - index);
    if (motion) Animated.spring(pos, { toValue: to, damping: 24, stiffness: 230, useNativeDriver: native }).start();
    else pos.setValue(to);
  }, [slot, index, motion, pos]);
  const choose = (m: OrdersMode) => {
    if (m === mode) return;
    if (prefs.haptics && native) void Haptics.selectionAsync().catch(() => {});
    onChange(m);
  };
  return (
    <View
      testID="orders-switcher"
      accessibilityRole="tablist"
      accessibilityLabel="نوع الطلبات: توصيل أو شحن"
      onLayout={(e) => setWidth(e.nativeEvent.layout.width - 8)}
      style={{ flexDirection: "row-reverse", backgroundColor: colors.soft, borderRadius: 20, padding: 4 }}
    >
      {width > 0 && (
        <Animated.View
          pointerEvents="none"
          style={{ position: "absolute", top: 4, bottom: 4, left: 4, width: slot, borderRadius: 16, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, transform: [{ translateX: pos }] }}
        />
      )}
      <Segment testID="switch-delivery" on={mode === "delivery"} label="طلبات التوصيل" icon="truck" count={deliveryCount} urgent={0} onPress={() => choose("delivery")} />
      <Segment testID="switch-shipping" on={mode === "shipping"} label="طلبات الشحن" icon="box" count={shippingCount} urgent={shippingUrgent} onPress={() => choose("shipping")} />
    </View>
  );
}

/**
 * A screen, step or card that arrives from the side it came from: a higher `index` than before enters from the left
 * (forward in RTL), a lower one from the right. 280ms, opacity and translateX only (native driver). The first render
 * does not animate.
 */
export function DirectionalSwap({ index, children, distance = 28, flex = false }: { index: number; children: React.ReactNode; distance?: number; flex?: boolean }) {
  const motion = useMotion();
  const v = useAnimatedValue(1);
  const [seen, setSeen] = useState({ index, dir: 0 });
  if (seen.index !== index) setSeen({ index, dir: index > seen.index ? -1 : 1 });
  useEffect(() => {
    if (!seen.dir || !motion) return;
    v.setValue(0);
    const run = Animated.timing(v, { toValue: 1, duration: 280, easing: ease.out, useNativeDriver: native });
    run.start();
    return () => run.stop();
  }, [seen, motion, v]);
  return (
    <Animated.View style={[flex ? { flex: 1 } : null, { opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0.15, 1] }), transform: [{ translateX: v.interpolate({ inputRange: [0, 1], outputRange: [seen.dir * distance, 0] }) }] }]}>
      {children}
    </Animated.View>
  );
}

/** The orders area's own swap: delivery is step 0, shipping step 1. */
export const ModeStage = ({ mode, children }: { mode: OrdersMode; children: React.ReactNode }) => (
  <DirectionalSwap flex index={mode === "delivery" ? 0 : 1} distance={36}>{children}</DirectionalSwap>
);

/**
 * A group that opens and closes by height, on the UI thread (Reanimated): open 180 ms, close 150 ms, both with the strong
 * ease-out, opacity with it. The content is measured where it lies (an absolutely placed inner view), so a later change
 * of its height (a band added, text at 200 %) is followed at once, never cut. Closed groups are unmounted unless
 * `keepMounted` (then they stay mounted, hidden, so an unapproved edit inside survives folding). Reduced motion (the
 * system's or the app's own setting) toggles at once. The frequency is tens a day, hence the short durations.
 */
const EASE_OUT = REasing.bezier(0.23, 1, 0.32, 1);
export function Collapsible({ open, children, testID, keepMounted = false }: { open: boolean; children: React.ReactNode; testID?: string; keepMounted?: boolean }) {
  const motion = useMotion();
  const reduced = useReducedMotion();
  const instant = !motion || reduced;
  const [mounted, setMounted] = useState(open || keepMounted);
  // Adjusted during render: it mounts as soon as it opens, and without motion it also leaves at once.
  if ((open || keepMounted) && !mounted) setMounted(true);
  if (!open && !keepMounted && mounted && instant) setMounted(false);
  const height = useSharedValue(0);
  const progress = useSharedValue(open ? 1 : 0);
  useEffect(() => {
    if (instant) { progress.set(open ? 1 : 0); return; }
    progress.set(withTiming(open ? 1 : 0, { duration: open ? 180 : 150, easing: EASE_OUT }, (finished) => {
      if (finished && !open && !keepMounted) scheduleOnRN(setMounted, false);
    }));
  }, [open, instant, keepMounted, progress]);
  const style = useAnimatedStyle(() => ({ height: height.get() * progress.get(), opacity: progress.get() }));
  if (!mounted) return null;
  return (
    <RAnimated.View style={[{ overflow: "hidden" }, style]} pointerEvents={open ? "box-none" : "none"}
      accessibilityElementsHidden={!open} importantForAccessibility={open ? "auto" : "no-hide-descendants"}>
      <View testID={testID} style={{ position: "absolute", top: 0, left: 0, right: 0 }} onLayout={(e) => height.set(e.nativeEvent.layout.height)}>{children}</View>
    </RAnimated.View>
  );
}
