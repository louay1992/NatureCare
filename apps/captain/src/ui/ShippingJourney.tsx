// The road of a parcel as five leaves on the green leaf: what is behind it carries a tick, where it stands is gold. A parcel nobody took turns
// back: the last leaves become its way to his stock. The line behind them grows when a step is recorded; nothing moves when the page opens.
import React, { useEffect } from "react";
import { Animated, View, useWindowDimensions } from "react-native";
import { L, LeafIcon, ease, leaf, useGutter, useLeaf, useLetters } from "@naturecare/ui";
import { shippingStages } from "../domain/shipping";
import { roadOf } from "../domain/shipping-desk";
import type { Order } from "../domain/types";
import { useAnimatedValue } from "./animation";
import { native, useStill } from "./ShippingKit";
import { shippingMotion } from "./ShippingMotion";

const DIM = "rgba(255,255,255,0.2)";

export function ShippingJourney({ order, testID = "shipping-journey" }: { order: Pick<Order, "shipping_stage" | "shipping_confirmed_total" | "total">; testID?: string }) {
  const c = useLeaf(), still = useStill(), points = roadOf(order), stage = order.shipping_stage ?? "awaiting_confirmation";
  // Five names side by side: the longest of them, in heavy letters, fits its fifth of the leaf at any letter size.
  const letters = useLetters(), { width } = useWindowDimensions(), gutter = useGutter(), size = Math.min(13, (Math.min(520, width - gutter * 2) / 5) * 0.94 / 3.55 / letters);
  const at = points.reduce((last, p, i) => (p.state === "next" || p.state === "start" ? last : i), -1), reach = Math.max(0, at) / 4;
  const line = useAnimatedValue(reach);
  useEffect(() => {
    if (still) { line.setValue(reach); return; }
    const run = Animated.timing(line, { toValue: reach, duration: shippingMotion.journey, easing: ease.inOut, useNativeDriver: native });
    run.start();
    return () => run.stop();
  }, [line, reach, still]);
  return (
    <View testID={testID} accessible accessibilityRole="progressbar" accessibilityLabel={`مسار الشحنة: ${shippingStages[stage].label}، النقطة ${Math.max(1, at + 1)} من 5`} accessibilityValue={{ min: 0, max: 5, now: at + 1 }}
      accessibilityLiveRegion="polite" style={{ width: "100%", maxWidth: 520, alignSelf: "center", marginTop: 18, marginBottom: 10 }}>
      <View style={{ position: "absolute", top: 12, left: "10%", right: "10%", height: 4, borderRadius: 2, overflow: "hidden", backgroundColor: "rgba(255,255,255,0.24)" }}>
        <Animated.View style={{ height: 4, borderRadius: 2, backgroundColor: c.ivory, transformOrigin: "right", transform: [{ scaleX: line }] }} />
      </View>
      <View style={{ flexDirection: "row-reverse" }}>
        {points.map((p) => {
          const now = p.state === "now" || p.state === "bad";
          return (
            <View key={p.name} style={{ flex: 1, alignItems: "center", gap: 6 }}>
              <View style={[{ width: 30, height: 28, alignItems: "center", justifyContent: "center", backgroundColor: p.state === "done" ? c.ivory : now ? c.accent : DIM }, p.state === "start" && { borderWidth: 2, borderColor: c.ivory }, leaf("check")]}>
                {p.state === "done" && <LeafIcon name="check" size={16} color={c.onIvory} stroke={2.6} />}
                {p.state === "bad" && <LeafIcon name="x" size={15} color={c.onAccent} stroke={2.6} />}
              </View>
              <L size={size} center weight={now ? 700 : 400} color="#FFFFFF" maxFontSizeMultiplier={1.15} style={{ opacity: now ? 1 : 0.86 }}>{p.name}</L>
            </View>
          );
        })}
      </View>
    </View>
  );
}
