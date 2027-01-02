import React, { useEffect } from "react";
import { View, useWindowDimensions } from "react-native";
import Svg, { Circle } from "react-native-svg";
import Animated, {
  useAnimatedProps,
  useSharedValue,
  withTiming,
  useAnimatedStyle,
  interpolate,
  Easing,
} from "react-native-reanimated";
import { useJasmine, usePalette } from "../Theme";
import { JasmineIcon } from "../JasmineIcon";
import { Txt } from "../kit";
import { useReducedMotionSetting } from "../motion";
import { rewardProgress } from "./values";

const Arc = Animated.createAnimatedComponent(Circle);
const circumference = 72 * Math.PI;
export function RewardRing({ have, want }: { have: number; want: number }) {
  const result = rewardProgress(have, want, true),
    ratio = result?.ratio ?? 0;
  const { width } = useWindowDimensions(),
    small = width <= 365;
  const size = small ? 61 : 80,
    accent = useJasmine() ? "#bb8130" : "#238769",
    color = usePalette();
  const reduce = useReducedMotionSetting();
  const progress = useSharedValue(0);
  useEffect(() => {
    progress.set(reduce ? 1 : withTiming(1, { duration: 880, easing: Easing.bezier(0.21, 0.78, 0.2, 1) }));
  }, [progress, reduce]);
  const arc = useAnimatedProps(() => ({ strokeDashoffset: circumference * (1 - progress.get() * ratio) }));
  const gift = useAnimatedStyle(() => ({
    transform: [
      { scale: interpolate(progress.get(), [0, 0.64, 1], [0.8, 1.13, 1]) },
      { rotate: interpolate(progress.get(), [0, 0.64, 1], [-8, 4, 0]) + "deg" },
    ],
  }));
  const point = useAnimatedProps(() => ({
    cx: 42 + 36 * Math.sin(progress.get() * ratio * 2 * Math.PI),
    cy: 42 - 36 * Math.cos(progress.get() * ratio * 2 * Math.PI),
  }));
  if (!result) return null;
  return (
    <View
      pointerEvents="none"
      style={{
        width: size,
        height: size,
        position: "absolute",
        left: small ? 10 : 15,
        top: small ? 26 : 17,
        alignItems: "center",
        justifyContent: "center",
      }}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel="تقدّم مكافأتي"
      accessibilityValue={{ min: 0, max: want, now: result.earned, text: result.label }}
    >
      <Svg width={size} height={size} viewBox="0 0 84 84" style={{ position: "absolute" }}>
        <Circle cx={42} cy={42} r={30} stroke={accent} strokeOpacity={0.45} fill={color.surface} strokeWidth={0.7} />
        <Circle cx={42} cy={42} r={36} stroke={color.line} strokeWidth={6} fill="none" />
        <Arc
          cx={42}
          cy={42}
          r={36}
          stroke={accent}
          strokeWidth={5.5}
          strokeLinecap="round"
          strokeDasharray={[circumference, circumference]}
          fill="none"
          transform="rotate(-90 42 42)"
          animatedProps={arc}
        />
        {ratio > 0 && <Arc r={4.7} cx={42} cy={6} fill={accent} stroke="#fff" strokeWidth={1.75} animatedProps={point} />}
      </Svg>
      <Animated.View style={gift}>
        <JasmineIcon name="gift" size={small ? 21 : 27} />
      </Animated.View>
      <Txt numeric kind="caption" tone="brand" maxFontSizeMultiplier={1.1}>
        {result.percent}%
      </Txt>
    </View>
  );
}
