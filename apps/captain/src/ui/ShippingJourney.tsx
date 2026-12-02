// The five-point journey bar of a shipping order (docs/design/captain-shipping-ui.ar.md 3.5-h, updated for the v2 journey):
// confirm, hand-over to the company, on the road, arrived, delivered. The fill grows from the right edge (the start, in
// right-to-left) to the left over 400ms, the new point pulses, passed points turn into a drawn check. A failed attempt
// stays on the road in the warning tone; the way back is a curve (warning) that leaves the road point and lands on the last
// point, half drawn while the parcel is on its way back and complete once received. The fill width and the strokes are the
// only JS-driven values; the pulse is transform-only on the native driver. Reduced motion shows the final bar at once.
import React, { useEffect, useRef, useState } from "react";
import { Animated, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { ease } from "@naturecare/ui";
import { useAnimatedValue } from "./animation";
import { Text, toneColors, useTheme } from "./primitives";
import { native, useStill } from "./ShippingKit";
import { shippingMotion } from "./ShippingMotion";
import { isReturnPath, journeyLabels, journeyPoint, journeyTone, shippingStages, type JourneyPoint } from "../domain/shipping";
import { curveProgress, endLabel } from "../domain/shipping-flow";
import type { ShippingStage } from "../domain/types";

export { journeyPoint };
export type { JourneyPoint };

const AnimatedPath = Animated.createAnimatedComponent(Path);
const CHECK = "M2.4 5.2L4.4 7.2L7.8 3";
const LAST = 4;
export { curveProgress, endLabel };

export function ShippingJourney({ stage, compact = false, animate = true, testID = "shipping-journey" }: {
  stage: ShippingStage; compact?: boolean; animate?: boolean; testID?: string;
}) {
  const { colors } = useTheme();
  const still = useStill();
  const point = journeyPoint(stage);
  const back = isReturnPath(stage);
  const tone = toneColors(colors, journeyTone(stage));
  const warn = toneColors(colors, "warning").ink;
  // On the way back the straight fill stops at the road point; the curve carries the rest.
  const straight = back ? Math.min(point, 2) : point;
  const bar = compact ? 4 : 6, dot = compact ? 8 : 12;
  const [trackW, setTrackW] = useState(0);
  const prev = useRef<{ stage: ShippingStage; point: number } | null>(animate ? null : { stage, point });
  const fill = useAnimatedValue(animate ? 0 : straight);
  const curve = useAnimatedValue(animate ? 0 : curveProgress(stage));
  const pulse = useAnimatedValue(1);
  const reveal = useAnimatedValue(1);
  const [from, setFrom] = useState<number>(animate ? -1 : point);

  useEffect(() => {
    const before = prev.current;
    prev.current = { stage, point };
    const settle = () => { fill.setValue(straight); curve.setValue(curveProgress(stage)); pulse.setValue(1); reveal.setValue(1); setFrom(point); };
    if (still || (before && before.stage === stage)) { settle(); return; }
    setFrom(before ? before.point : -1);
    fill.stopAnimation(); curve.stopAnimation(); reveal.setValue(0); pulse.setValue(0.85);
    const run = Animated.parallel([
      Animated.timing(fill, { toValue: straight, duration: shippingMotion.journey, easing: ease.inOut, useNativeDriver: false }),
      Animated.timing(curve, { toValue: curveProgress(stage), duration: shippingMotion.journey, easing: ease.inOut, useNativeDriver: false }),
      Animated.timing(reveal, { toValue: 1, duration: shippingMotion.journey, easing: ease.out, useNativeDriver: false }),
      Animated.timing(pulse, { toValue: 1, duration: shippingMotion.stage.in, delay: shippingMotion.journey * 0.6, easing: ease.pop, useNativeDriver: native }),
    ]);
    run.start();
    return () => run.stop();
    // fill, curve, pulse and reveal are stable animated values
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, still]);

  const label = `مسار الشحنة: ${shippingStages[stage].label}، النقطة ${point + 1} من 5`;
  const cx = (i: number) => trackW - (i / LAST) * trackW; // x of a point on the track, counted from the right
  // the curve lifts above the track from the road point (2) to the last point (4), skipping the arrival point
  const arcD = trackW ? `M ${cx(2)} 14 Q ${cx(3)} -2 ${cx(LAST)} 14` : "";
  const arcLen = Math.max(1, Math.abs(cx(2) - cx(LAST)) * 1.25);
  const colorAt = (i: number) => (back && i >= 2 ? warn : tone.ink);
  const skipped = (i: number) => back && i === 3; // the arrival point is passed over on the way back

  return (
    <View testID={testID} accessible accessibilityRole="progressbar" accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: LAST, now: point }} accessibilityLiveRegion={compact ? "none" : "polite"}
      style={{ alignSelf: "stretch", paddingVertical: compact ? 2 : 6 }}>
      <View style={{ height: dot + (back && !compact ? 14 : 0), justifyContent: "flex-end" }}>
        <View style={{ height: dot, justifyContent: "center" }}>
          {/* the track runs between the centres of the first and last point: 10% inset on both sides */}
          <View onLayout={(e) => setTrackW(e.nativeEvent.layout.width)}
            style={{ position: "absolute", right: "10%", left: "10%", height: bar, borderRadius: bar / 2, backgroundColor: colors.border, overflow: "hidden" }}>
            {/* right-to-left: the fill is anchored to the right edge and grows towards the left */}
            <Animated.View style={{ position: "absolute", right: 0, top: 0, bottom: 0, borderRadius: bar / 2, backgroundColor: tone.ink,
              width: fill.interpolate({ inputRange: [0, LAST], outputRange: [0, trackW], extrapolate: "clamp" }) }} />
          </View>
          {back && !compact && trackW > 0 ? (
            <View pointerEvents="none" style={{ position: "absolute", right: "10%", left: "10%", top: -14 - dot / 2 + 2, height: 16 }}>
              <Svg width={trackW} height={16}>
                <AnimatedPath d={arcD} fill="none" stroke={warn} strokeWidth={2.2} strokeLinecap="round"
                  strokeDasharray={`${arcLen} ${arcLen}`} strokeDashoffset={curve.interpolate({ inputRange: [0, 1], outputRange: [arcLen, 0] })} />
              </Svg>
            </View>
          ) : null}
          {journeyLabels.map((_, i) => {
            const done = i < point && !skipped(i), now = i === point, ink = colorAt(i);
            const fresh = done && i >= from; // passed during this change: its check draws
            return (
              <Animated.View key={i} style={{ position: "absolute", right: `${(i + 0.5) * 20}%`, marginRight: -dot / 2, width: dot, height: dot,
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
                color: i === point ? colorAt(i) : colors.muted, opacity: skipped(i) ? 0.55 : 1 }}>{i === LAST ? endLabel(stage) : t}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}
