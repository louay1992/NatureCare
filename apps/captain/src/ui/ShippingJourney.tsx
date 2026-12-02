// The four-point journey bar of a shipping order (docs/design/captain-shipping-ui.ar.md 3.5-h): the fill grows from the
// right edge (the start, in right-to-left) to the left over 400ms, the new point pulses, points passed turn into a drawn
// check, and a failed attempt or the way back takes the warning tone (the way back bends into a curve). The width of the
// fill and the stroke of the checks are the only JS-driven values; the pulse is transform-only on the native driver.
// Reduced motion (app preference or system) shows the final bar at once.
import React, { useEffect, useRef, useState } from "react";
import { Animated, Platform, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { ease, useReduceMotion } from "@naturecare/ui";
import { useAnimatedValue } from "./animation";
import { Text, toneColors, useMotion, useTheme } from "./primitives";
import { shippingMotion } from "./ShippingMotion";
import { isReturnPath, journeyLabels, journeyPoint, journeyTone, shippingStages, type JourneyPoint } from "../domain/shipping";
import type { ShippingStage } from "../domain/types";

export { journeyPoint };
export type { JourneyPoint };

const native = Platform.OS !== "web";
const AnimatedPath = Animated.createAnimatedComponent(Path);
const CHECK = "M2.4 5.2L4.4 7.2L7.8 3";

export function ShippingJourney({ stage, compact = false, animate = true, testID = "shipping-journey" }: {
  stage: ShippingStage; compact?: boolean; animate?: boolean; testID?: string;
}) {
  const { colors } = useTheme();
  const motion = useMotion();
  const kitStill = useReduceMotion();
  const still = !motion || kitStill;
  const point = journeyPoint(stage);
  const back = isReturnPath(stage);
  const tone = toneColors(colors, journeyTone(stage));
  // On the way back the straight fill stops at the road point and a curve carries it on.
  const straight = back ? Math.min(point, 1) : point;
  const bar = compact ? 4 : 6, dot = compact ? 8 : 12;
  const [trackW, setTrackW] = useState(0);
  const prev = useRef<{ stage: ShippingStage; point: number } | null>(animate ? null : { stage, point });
  const fill = useAnimatedValue(animate ? 0 : straight);
  const curve = useAnimatedValue(!animate && back ? 1 : 0);
  const pulse = useAnimatedValue(1);
  const reveal = useAnimatedValue(1);
  const [from, setFrom] = useState<number>(animate ? -1 : point);

  useEffect(() => {
    const before = prev.current;
    prev.current = { stage, point };
    const settle = () => { fill.setValue(straight); curve.setValue(back ? 1 : 0); pulse.setValue(1); reveal.setValue(1); setFrom(point); };
    if (still || (before && before.stage === stage)) { settle(); return; }
    setFrom(before ? before.point : -1);
    fill.stopAnimation(); curve.stopAnimation(); reveal.setValue(0); pulse.setValue(0.85);
    const grow = Animated.timing(fill, { toValue: straight, duration: shippingMotion.journey, easing: ease.inOut, useNativeDriver: false });
    const bend = Animated.timing(curve, { toValue: back ? 1 : 0, duration: back ? shippingMotion.journey : 0, easing: ease.inOut, useNativeDriver: false });
    const run = Animated.parallel([
      grow, bend,
      Animated.timing(reveal, { toValue: 1, duration: shippingMotion.journey, easing: ease.out, useNativeDriver: false }),
      Animated.timing(pulse, { toValue: 1, duration: shippingMotion.stage.in, delay: shippingMotion.journey * 0.6, easing: ease.pop, useNativeDriver: native }),
    ]);
    run.start();
    return () => run.stop();
    // fill, curve, pulse and reveal are stable animated values
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, still]);

  const label = `مسار الشحنة: ${shippingStages[stage].label}، النقطة ${point + 1} من 4`;
  const cx = (i: number) => trackW - (i / 3) * trackW; // x of a point on the track, counted from the right
  const colorAt = (i: number) => (back && i >= 2 ? toneColors(colors, "warning").ink : tone.ink);
  const arcD = trackW ? `M ${cx(1)} 14 Q ${(cx(1) + cx(point)) / 2} 0 ${cx(Math.max(point, 1.001))} 14` : "";
  const arcLen = Math.max(1, Math.abs(cx(1) - cx(Math.max(point, 1))) * 1.2);

  return (
    <View testID={testID} accessible accessibilityRole="progressbar" accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 3, now: point }} accessibilityLiveRegion={compact ? "none" : "polite"}
      style={{ alignSelf: "stretch", paddingVertical: compact ? 2 : 6 }}>
      <View style={{ height: dot + (back && !compact ? 14 : 0), justifyContent: "flex-end" }}>
        <View style={{ height: dot, justifyContent: "center" }}>
          {/* the track runs between the centres of the first and last point: 12.5% inset on both sides */}
          <View onLayout={(e) => setTrackW(e.nativeEvent.layout.width)}
            style={{ position: "absolute", right: "12.5%", left: "12.5%", height: bar, borderRadius: bar / 2, backgroundColor: colors.border, overflow: "hidden" }}>
            {/* right-to-left: the fill is anchored to the right edge and grows towards the left */}
            <Animated.View style={{ position: "absolute", right: 0, top: 0, bottom: 0, borderRadius: bar / 2, backgroundColor: tone.ink,
              width: fill.interpolate({ inputRange: [0, 3], outputRange: [0, trackW], extrapolate: "clamp" }) }} />
          </View>
          {back && !compact && trackW > 0 ? (
            <View pointerEvents="none" style={{ position: "absolute", right: "12.5%", left: "12.5%", top: -14 - dot / 2 + 2, height: 16 }}>
              <Svg width={trackW} height={16}>
                <AnimatedPath d={arcD} fill="none" stroke={toneColors(colors, "warning").ink} strokeWidth={2.2} strokeLinecap="round"
                  strokeDasharray={`${arcLen} ${arcLen}`} strokeDashoffset={curve.interpolate({ inputRange: [0, 1], outputRange: [arcLen, 0] })} />
              </Svg>
            </View>
          ) : null}
          {journeyLabels.map((_, i) => {
            const done = i < point, now = i === point, ink = colorAt(i);
            const fresh = done && i >= from; // passed during this change: its check draws
            return (
              <Animated.View key={i} style={{ position: "absolute", right: `${(i + 0.5) * 25}%`, marginRight: -dot / 2, width: dot, height: dot,
                borderRadius: dot / 2, alignItems: "center", justifyContent: "center", borderWidth: 2,
                borderColor: done || now ? ink : colors.border, backgroundColor: done || now ? ink : colors.card,
                transform: now ? [{ scale: pulse }] : [] }}>
                {done && !compact ? (
                  <Svg width={dot - 4} height={dot - 4} viewBox="0 0 10 10">
                    <AnimatedPath d={CHECK} fill="none" stroke="#fff" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round"
                      strokeDasharray="9 9" strokeDashoffset={fresh ? reveal.interpolate({ inputRange: [0, 1], outputRange: [9, 0] }) : 0} />
                  </Svg>
                ) : null}
              </Animated.View>
            );
          })}
        </View>
      </View>
      {!compact ? (
        <View style={{ flexDirection: "row-reverse", marginTop: 6 }} importantForAccessibility="no-hide-descendants">
          {journeyLabels.map((t, i) => (
            <View key={t} style={{ flex: 1, alignItems: "center" }}>
              <Text numberOfLines={2} style={{ fontSize: 12, lineHeight: 20, textAlign: "center", fontWeight: i === point ? "700" : "400",
                color: i === point ? colorAt(i) : colors.muted }}>{back && i === 2 ? "الرجوع" : t}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}
