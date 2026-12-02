// The switch between «طلبات التوصيل» and «طلبات الشحن» for a captain who is also the shipping officer, plus the two motion
// pieces the shipping screens share: DirectionalSwap (a screen or step that enters from the side it came from) and
// Collapsible (a section that opens and closes by height). Right to left: the first segment sits on the right, going to the
// second one slides the new screen in from the left. Reduced motion (app preference or system) swaps at once.
import React, { useEffect, useRef, useState } from "react";
import { Animated, Platform, Pressable, View } from "react-native";
import * as Haptics from "expo-haptics";
import { ease } from "@naturecare/ui";
import { Icon, RollingNumber, Text, UiContext, useMotion, useTheme } from "./primitives";
import { useAnimatedValue } from "./animation";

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
 * A group that opens and closes by height (open 260ms, close 200ms, opacity with it). Closed groups are not mounted, so a
 * long finished list costs nothing. The first time it opens the content is measured while hidden, then it grows. When
 * settled it lays out freely (its content may change height). Reduced motion toggles at once.
 */
export function Collapsible({ open, children, testID, keepMounted = false }: { open: boolean; children: React.ReactNode; testID?: string; keepMounted?: boolean }) {
  const motion = useMotion();
  const [h, setH] = useState<number | null>(null);
  const [phase, setPhase] = useState<"open" | "closed" | "measure" | "anim">(open ? "open" : "closed");
  const v = useAnimatedValue(open ? 1 : 0);
  const was = useRef(open);
  const phaseRef = useRef(phase);
  useEffect(() => { phaseRef.current = phase; }, [phase]);
  // Only whether the content was measured matters to the animation, so a later height change never cuts it short.
  const measured = h !== null;
  useEffect(() => {
    const changed = was.current !== open;
    was.current = open;
    if (!motion) { v.setValue(open ? 1 : 0); queueMicrotask(() => setPhase(open ? "open" : "closed")); return; }
    if (open) {
      if (!measured) { if (phaseRef.current === "closed") queueMicrotask(() => setPhase("measure")); else if (phaseRef.current !== "measure") queueMicrotask(() => setPhase("open")); return; }
      if (!changed && phaseRef.current !== "measure") return;
      v.setValue(0);
      queueMicrotask(() => setPhase("anim"));
      const run = Animated.timing(v, { toValue: 1, duration: 260, easing: ease.out, useNativeDriver: false });
      run.start(({ finished }) => { if (finished) setPhase("open"); });
      return () => run.stop();
    }
    if (!changed) return;
    if (!measured || phaseRef.current === "closed") { queueMicrotask(() => setPhase("closed")); return; }
    queueMicrotask(() => setPhase("anim"));
    const run = Animated.timing(v, { toValue: 0, duration: 200, easing: ease.in, useNativeDriver: false });
    run.start(({ finished }) => { if (finished) setPhase("closed"); });
    return () => run.stop();
  }, [open, measured, motion, v]);
  if (phase === "closed" && !keepMounted) return null;
  // One structure in every phase (only the style changes), so the content is never remounted while it opens or closes;
  // with `keepMounted` it also stays mounted, hidden, when closed (an unapproved edit inside survives folding).
  const style = phase === "closed" ? { display: "none" as const } : phase === "measure" ? { opacity: 0 } : phase === "open" ? null
    : { overflow: "hidden" as const, opacity: v, height: h === null ? undefined : v.interpolate({ inputRange: [0, 1], outputRange: [0, h] }) };
  return (
    <Animated.View style={style} pointerEvents={phase === "measure" || phase === "closed" ? "none" : "auto"}>
      <View testID={testID} onLayout={(e) => { const next = Math.ceil(e.nativeEvent.layout.height); if (next > 0) setH((was0) => (was0 === next ? was0 : next)); }}>{children}</View>
    </Animated.View>
  );
}
