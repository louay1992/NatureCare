import { useState } from "react";
import { Animated } from "react-native";
// react-native-web does not export RN 0.88's useAnimatedValue yet.
export function useAnimatedValue(initial: number) {
  const [value] = useState(() => new Animated.Value(initial));
  return value;
}
