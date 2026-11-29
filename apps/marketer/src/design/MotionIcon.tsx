import React from "react";
import type { LucideIcon, LucideProps } from "lucide-react-native";
import Animated, { useAnimatedStyle, withTiming } from "react-native-reanimated";
import { ReduceMotion } from "./motion";

export function MotionIcon({ icon: Icon, pressed = false, selected = false, ...props }: {
  icon: LucideIcon;
  pressed?: boolean;
  selected?: boolean;
} & LucideProps) {
  const style = useAnimatedStyle(() => {
    const transition = { duration: 160, reduceMotion: ReduceMotion.System };
    return { transform: [
      { scale: withTiming(pressed ? 0.83 : selected ? 1.09 : 1, transition) },
      { rotate: withTiming(pressed ? "-9deg" : "0deg", transition) },
    ] };
  }, [pressed, selected]);
  return (
    <Animated.View accessible={false} pointerEvents="none" style={style}>
      <Icon {...props} />
    </Animated.View>
  );
}
