import { useAppearance } from "../theme/AppearanceProvider";
import React, { useEffect, useState } from "react";
import {
  AccessibilityInfo,
  Animated,
  Platform,
  AppState,
  Easing,
  Pressable,
  type ViewStyle,
} from "react-native";
export function useReducedMotion() {
  const { preferences } = useAppearance();
  const [reduce, setReduce] = useState(true);
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled()
      .then(setReduce)
      .catch(() => setReduce(true));
    const sub = AccessibilityInfo.addEventListener(
      "reduceMotionChanged",
      setReduce,
    );
    return () => sub.remove();
  }, []);
  return reduce || preferences.motion === "reduced";
}
export function Reveal({
  children,
  index = 0,
  style,
}: {
  children: React.ReactNode;
  index?: number;
  style?: ViewStyle;
}) {
  const reduce = useReducedMotion(),
    v = useState(() => new Animated.Value(0))[0];
  useEffect(() => {
    v.setValue(reduce ? 1 : 0);
    const a = Animated.timing(v, {
      toValue: 1,
      duration: reduce ? 0 : 460,
      delay: reduce ? 0 : Math.min(index * 65, 260),
      easing: Easing.out(Easing.cubic),
      useNativeDriver: Platform.OS !== "web",
    });
    a.start();
    return () => a.stop();
  }, [reduce, v, index]);
  return (
    <Animated.View
      style={[
        style,
        {
          opacity: v,
          transform: [
            {
              translateY: v.interpolate({
                inputRange: [0, 1],
                outputRange: [22, 0],
              }),
            },
          ],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}
export function Tactile({
  children,
  onPress,
  label,
  style,
  testID,
  disabled = false,
}: {
  children: React.ReactNode;
  onPress: () => void;
  label: string;
  style?: ViewStyle;
  testID?: string;
  disabled?: boolean;
}) {
  const v = useState(() => new Animated.Value(1))[0],
    reduce = useReducedMotion();
  const animate = (toValue: number) => {
    Animated.spring(v, {
      toValue: reduce ? 1 : toValue,
      useNativeDriver: Platform.OS !== "web",
      speed: 36,
      bounciness: 8,
    }).start();
  };
  return (
    <Animated.View style={[style, { transform: [{ scale: v }] }]}>
      <Pressable
        disabled={disabled}
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={onPress}
        onPressIn={() => animate(0.965)}
        onPressOut={() => animate(1)}
        style={{ opacity: disabled ? 0.5 : 1 }}
      >
        {children}
      </Pressable>
    </Animated.View>
  );
}
export function Float({ children }: { children: React.ReactNode }) {
  const v = useState(() => new Animated.Value(0))[0],
    reduce = useReducedMotion();
  useEffect(() => {
    if (reduce) {
      v.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(v, {
          toValue: 1,
          duration: 2400,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: Platform.OS !== "web",
          isInteraction: false,
        }),
        Animated.timing(v, {
          toValue: 0,
          duration: 2400,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: Platform.OS !== "web",
          isInteraction: false,
        }),
      ]),
    );
    loop.start();
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") loop.start();
      else loop.stop();
    });
    return () => {
      loop.stop();
      sub.remove();
    };
  }, [reduce, v]);
  return (
    <Animated.View
      style={{
        transform: [
          {
            translateY: v.interpolate({
              inputRange: [0, 1],
              outputRange: [0, -9],
            }),
          },
          {
            rotate: v.interpolate({
              inputRange: [0, 1],
              outputRange: ["-4deg", "1deg"],
            }),
          },
        ],
      }}
    >
      {children}
    </Animated.View>
  );
}
