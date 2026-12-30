// The switch between «طلبات التوصيل» and «طلبات الشحن» for a captain who is also the shipping officer, plus the two motion
// pieces the shipping screens share: DirectionalSwap (a screen or step that enters from the side it came from) and
// Collapsible (a section that opens and closes by height). Right to left: the first segment sits on the right, going to the
// second one slides the new screen in from the left. Reduced motion (app preference or system) swaps at once.
import { countAr, ORDERS } from "../domain/arabic";
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Animated, Platform, Pressable, View } from "react-native";
import * as Haptics from "expo-haptics";
import { ease } from "@naturecare/ui";
import { landTiming } from "@naturecare/ui/src/landTiming";
import { Icon, RollingNumber, Text, UiContext, useMotion, useTheme } from "./primitives";
import { useAnimatedValue } from "./animation";
import RAnimated, { Easing as REasing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";

const native = Platform.OS !== "web";
export type OrdersMode = "delivery" | "shipping";

/** One segment of the switch: label, live count and an optional «needs you» dot. */
function Segment({ on, label, icon, count, urgent, onPress, testID }: {
  on: boolean; label: string; icon: string; count: number; urgent: number; onPress: () => void; testID: string;
}) {
  const { colors } = useTheme();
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
      accessibilityLabel={`${label}: ${countAr(count, ORDERS)}${urgent ? "، " + urgent + " تحتاج متابعة" : ""}`}
      accessibilityState={{ selected: on }}
      onPress={onPress}
      style={({ pressed }) => ({
        flex: 1, minWidth: 0, minHeight: 48, paddingVertical: 3, paddingHorizontal: 3,
        alignItems: "center", alignContent: "center", justifyContent: "center", flexDirection: "row-reverse", flexWrap: "wrap", columnGap: 4,
        borderRadius: 12, opacity: pressed ? 0.72 : 1,
      })}
    >
      <View accessible={false} importantForAccessibility="no-hide-descendants" style={{ flexDirection: "row-reverse", alignItems: "center", gap: 4 }}>
        <Icon name={icon} size={18} color={ink} />
        <Text style={{ fontSize: 13, fontWeight: "700", color: on ? colors.text : colors.muted }}>{label}</Text>
      </View>
      {/* Both counts in the same pill (owner's review, 8 December 2026): only its colours tell the chosen one. */}
      <View style={{ minWidth: 20, borderRadius: 10, paddingHorizontal: 3, backgroundColor: on ? colors.soft : colors.bg }}>
        <RollingNumber value={count} format={(n) => n > 99 ? "99+" : String(n)} style={{ fontSize: 11, fontWeight: "700", textAlign: "center", color: ink, fontVariant: ["tabular-nums"] }} />
      </View>
      <Animated.View
        pointerEvents="none"
        style={{ position: "absolute", top: 3, end: 4, width: 8, height: 8, borderRadius: 4, backgroundColor: colors.accent, borderWidth: 1.5, borderColor: colors.paper, opacity: dot, transform: [{ scale: dot }] }}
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
  const previousSlot = useRef(0);
  useLayoutEffect(() => {
    const to = mode === "delivery" ? slot : 0;
    const resized = previousSlot.current !== slot;
    previousSlot.current = slot;
    if (!motion || resized) {
      pos.setValue(to);
      return;
    }
    const run = Animated.spring(pos, { toValue: to, damping: 27, stiffness: 310, useNativeDriver: native });
    run.start();
    return () => run.stop();
  }, [slot, mode, motion, pos]);
  const choose = (m: OrdersMode) => {
    if (m !== mode && prefs.haptics && native) void Haptics.selectionAsync().catch(() => {});
    // Forward every tap: another tap can still be queued against the last rendered mode.
    onChange(m);
  };
  return (
    <View
      testID="orders-switcher"
      accessibilityRole="tablist"
      accessibilityLabel="نوع الطلبات: توصيل أو شحن"
      onLayout={(e) => setWidth(Math.max(0, e.nativeEvent.layout.width - 6))}
      style={{ flex: 1, minWidth: 0, flexDirection: "row-reverse", backgroundColor: colors.soft, borderRadius: 15, padding: 3 }}
    >
      {width > 0 && (
        <Animated.View
          pointerEvents="none"
          style={{ position: "absolute", top: 3, bottom: 3, left: 3, width: slot, borderRadius: 12, backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.primary, transform: [{ translateX: pos }] }}
        />
      )}
      <Segment testID="switch-delivery" on={mode === "delivery"} label="توصيل" icon="motorcycle" count={deliveryCount} urgent={0} onPress={() => choose("delivery")} />
      <Segment testID="switch-shipping" on={mode === "shipping"} label="شحن" icon="box" count={shippingCount} urgent={shippingUrgent} onPress={() => choose("shipping")} />
    </View>
  );
}

/**
 * A screen, step or card that arrives from the side it came from: a higher `index` than before enters from the left
 * (forward in RTL), a lower one from the right. 220ms, opacity and translateX only (native driver). The first render
 * does not animate.
 */
export function DirectionalSwap({ index, children, distance = 28, flex = false }: { index: number; children: React.ReactNode; distance?: number; flex?: boolean }) {
  const motion = useMotion();
  const v = useAnimatedValue(1);
  const [seen, setSeen] = useState({ index, dir: 0 });
  if (seen.index !== index) setSeen({ index, dir: index > seen.index ? -1 : 1 });
  const previous = useRef(index);
  useLayoutEffect(() => {
    const changed = previous.current !== index;
    previous.current = index;
    if (!motion || !changed) {
      v.setValue(1);
      return;
    }
    v.setValue(0);
    const run = Animated.timing(v, { toValue: 1, duration: 220, easing: ease.out, useNativeDriver: native, isInteraction: false });
    run.start();
    return () => run.stop();
  }, [index, motion, v]);
  return (
    <Animated.View style={[flex ? { flex: 1 } : null, motion ? { opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0.88, 1] }), transform: [{ translateX: v.interpolate({ inputRange: [0, 1], outputRange: [seen.dir * distance, 0] }) }] } : null]}>
      {children}
    </Animated.View>
  );
}

/** The orders area's own swap: delivery is step 0, shipping step 1. */
export const ModeStage = ({ mode, children }: { mode: OrdersMode; children: React.ReactNode }) => (
  <DirectionalSwap flex index={mode === "delivery" ? 0 : 1} distance={14}>{children}</DirectionalSwap>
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
    if (open || keepMounted) { progress.set(withTiming(open ? 1 : 0, { duration: open ? 180 : 150, easing: EASE_OUT })); return; }
    // Unmounted after it has folded, and even if that end is never told. Opened again meanwhile, it stays.
    return landTiming(progress, 0, { duration: 150, easing: EASE_OUT }, () => setMounted(false));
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
