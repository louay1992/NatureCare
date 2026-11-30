// The NatureCare captain logo, animated (3.4): a ring draws itself around the real logo while it settles in, then a
// slow breath while the app waits. Reusable for start-up and long waits; static with reduced motion.
import React, { useEffect } from "react";
import { Animated, Easing, Image, Platform, View } from "react-native";
import Svg, { Circle } from "react-native-svg";
import { useAnimatedValue } from "./animation";
import { useMotion } from "./primitives";

const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const native = Platform.OS !== "web";

export function AnimatedLogo({ size = 112, ring = "#E8C27A", testID }: { size?: number; ring?: string; testID?: string }) {
  const motion = useMotion();
  const draw = useAnimatedValue(motion ? 0 : 1), enter = useAnimatedValue(motion ? 0 : 1), breathe = useAnimatedValue(0);
  const r = size / 2 + 10, c = 2 * Math.PI * r, box = size + 28;
  useEffect(() => {
    if (!motion) return;
    Animated.parallel([
      Animated.timing(draw, { toValue: 1, duration: 1100, easing: Easing.inOut(Easing.cubic), useNativeDriver: false }),
      Animated.spring(enter, { toValue: 1, speed: 8, bounciness: 9, useNativeDriver: native }),
    ]).start(() => {
      Animated.loop(Animated.sequence([
        Animated.timing(breathe, { toValue: 1, duration: 1300, easing: Easing.inOut(Easing.sin), useNativeDriver: native }),
        Animated.timing(breathe, { toValue: 0, duration: 1300, easing: Easing.inOut(Easing.sin), useNativeDriver: native }),
      ])).start();
    });
    return () => { breathe.stopAnimation(); };
  }, [motion, draw, enter, breathe]);
  return (
    <View testID={testID} accessible accessibilityLabel="شعار كابتن التوصيل" style={{ width: box, height: box, alignItems: "center", justifyContent: "center" }}>
      <Svg width={box} height={box} style={{ position: "absolute" }}>
        <Circle cx={box / 2} cy={box / 2} r={r} stroke="rgba(255,255,255,.14)" strokeWidth={3} fill="none" />
        <AnimatedCircle cx={box / 2} cy={box / 2} r={r} stroke={ring} strokeWidth={3} fill="none" strokeLinecap="round"
          strokeDasharray={`${c} ${c}`} strokeDashoffset={draw.interpolate({ inputRange: [0, 1], outputRange: [c, 0] })}
          transform={`rotate(-90 ${box / 2} ${box / 2})`} />
      </Svg>
      <Animated.View style={{ opacity: enter, transform: [
        { scale: enter.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) },
        { scale: breathe.interpolate({ inputRange: [0, 1], outputRange: [1, 1.04] }) },
      ] }}>
        <Image source={require("../../assets/captain-512.png")} style={{ width: size, height: size, borderRadius: size / 4 }} />
      </Animated.View>
    </View>
  );
}
