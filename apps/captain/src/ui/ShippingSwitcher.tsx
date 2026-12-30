// «توصيل / شحن» for a captain who is also the shipping officer, plus the two motion pieces the shipping screens share: DirectionalSwap (a screen
// or step that enters from the side it came from) and Collapsible (a section that opens and closes by height). Right to left: the first part
// stands on the right, so going to the second slides the new screen in from the left. Reduced motion (the app's or the system's) swaps at once.
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Animated, Platform, View } from "react-native";
import { TitlePair, ease } from "@naturecare/ui";
import { landTiming } from "@naturecare/ui/src/landTiming";
import { useMotion } from "./primitives";
import { useAnimatedValue } from "./animation";
import RAnimated, { Easing as REasing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";

const native = Platform.OS !== "web";
export type OrdersMode = "delivery" | "shipping";

/** «توصيل / شحن» for the page of the delivery orders while it does not draw its own head; the shipping page draws the pair itself. A petal stands
 *  on «شحن» while a parcel waits for him. */
export function ShippingSwitcher({ mode, onChange, shippingUrgent = 0 }: { mode: OrdersMode; onChange: (m: OrdersMode) => void; deliveryCount?: number; shippingCount?: number; shippingUrgent?: number }) {
  return (
    <View testID="orders-switcher" style={{ flex: 1, minWidth: 0 }}>
      <TitlePair label="نوع الطلبات: توصيل أو شحن" value={mode} onChange={onChange} items={[{ key: "delivery", label: "توصيل", testID: "switch-delivery" }, { key: "shipping", label: "شحن", dot: shippingUrgent > 0, testID: "switch-shipping" }]} />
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
