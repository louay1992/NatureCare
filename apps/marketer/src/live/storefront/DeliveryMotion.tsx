import React, { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import { DoorClosed, PackageCheck, PhoneCall, PhoneOff, Shuffle, StickyNote, Undo2, type LucideIcon } from "lucide-react-native";
import { CircleX, MapPin, Motorbike, Package, Truck, UserCheck } from "../../design/icons/pathGlyphs";
import Animated, { cancelAnimation, ReduceMotion, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence } from "react-native-reanimated";
import { timing, useReducedMotionSetting } from "../../design/motion";
import type { ShippingStop, TrackingStatus } from "./orderTracking";
import type { ShippingStage } from "./shipping";

export const deliveryIcons = { new: Package, assigned: UserCheck, in_delivery: Motorbike, no_answer: PhoneOff,
  closed: DoorClosed, other: StickyNote, delivered: PackageCheck, cancelled: CircleX, returned: Undo2 };
/** The stops of a shipping route (orderTracking's shippingRoute): a truck for the company, never the delivery motorbike. */
export const routeIcons: Record<TrackingStatus | ShippingStop, LucideIcon> = { ...deliveryIcons,
  confirm: PhoneCall, carrier: Truck, transit: Truck, arrived: MapPin, failed: PhoneOff, back: Undo2, moved: Shuffle };
/** A shipping stage drawn with the delivery motion vocabulary: which motion it moves with, and its own symbol. */
export function shippingMotion(stage: ShippingStage): { status: TrackingStatus; icon: LucideIcon } {
  switch (stage) {
    case "awaiting_confirmation": return { status: "assigned", icon: PhoneCall };
    case "awaiting_handoff": return { status: "assigned", icon: Package };
    case "handed_to_carrier": case "in_transit": return { status: "in_delivery", icon: Truck };
    case "arrived": return { status: "assigned", icon: MapPin };
    case "delivery_failed": return { status: "no_answer", icon: PhoneOff };
    case "delivered_by_carrier": return { status: "delivered", icon: PackageCheck };
    case "reassigned": return { status: "other", icon: Shuffle };
    default: return { status: "returned", icon: Undo2 };
  }
}
export function DeliveryMotion({ status, ink, size = 58, icon }: { status: TrackingStatus; ink: string; size?: number; icon?: LucideIcon }) {
  const reduced = useReducedMotionSetting();
  const phase = useSharedValue(0);
  useEffect(() => {
    phase.set(0);
    if (!reduced) {
      if (status === "in_delivery") phase.set(withRepeat(withSequence(ReduceMotion.System, timing(1, 850), timing(0, 850), withDelay(2300, timing(0, 1))), -1));
      else if (["no_answer", "closed", "other"].includes(status))
        phase.set(withRepeat(withSequence(ReduceMotion.System, timing(1, 220), timing(-1, 220), timing(0, 220), withDelay(2300, timing(0, 1))), -1));
      else phase.set(timing(1, 350));
    }
    return () => cancelAnimation(phase);
  }, [phase, reduced, status]);
  const symbol = useAnimatedStyle(() => ({ transform: [
    { translateX: status === "in_delivery" ? phase.get() * -6 : 0 },
    { translateY: status === "in_delivery" ? phase.get() * -2 : 0 },
    { rotate: `${status === "no_answer" ? phase.get() * -8 : status === "closed" ? phase.get() * 3 : 0}deg` },
  ] }));
  const road = useAnimatedStyle(() => ({ transform: [{ translateX: phase.get() * 12 }], opacity: 0.4 + Math.abs(phase.get()) * 0.3 }));
  const Icon = icon ?? deliveryIcons[status];
  return <View style={[styles.stage, { width: size + 22, height: size + 22 }]} accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" pointerEvents="none">
    <View style={[styles.halo, { borderColor: ink }]} />
    <Animated.View style={symbol}><Icon size={size} strokeWidth={1.35} color={ink} /></Animated.View>
    {status === "in_delivery" && <Animated.View style={[styles.road, road]}>{[0, 1, 2].map((i) => <View key={i} style={[styles.dash, { backgroundColor: ink }]} />)}</Animated.View>}
  </View>;
}
const styles = StyleSheet.create({
  stage: { alignItems: "center", justifyContent: "center" },
  halo: { ...StyleSheet.absoluteFill, borderWidth: 1, opacity: 0.15, borderRadius: 24 },
  road: { position: "absolute", bottom: 3, flexDirection: "row", gap: 7 }, dash: { height: 2, width: 9, borderRadius: 1 },
});
