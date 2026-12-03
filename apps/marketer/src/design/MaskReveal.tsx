// Reveals a whole word or phrase behind a moving edge, so Arabic letters stay joined (never split into letters).
// `progress` (0..1, a shared value driven elsewhere) moves the edge from the right, where Arabic starts, to the left;
// the text itself never moves. The window slides right by the hidden share while its content slides back by the same
// amount, so the content stays put and only the window's right part is uncovered. Before the width is known the text is
// simply shown.
import React from "react";
import { type StyleProp, type ViewStyle } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, type DerivedValue, type SharedValue } from "react-native-reanimated";

export function MaskReveal({ progress, children, style }: { progress: SharedValue<number> | DerivedValue<number>; children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const width = useSharedValue(0);
  const window = useAnimatedStyle(() => ({ transform: [{ translateX: (1 - progress.get()) * width.get() }] }));
  const content = useAnimatedStyle(() => ({ transform: [{ translateX: -(1 - progress.get()) * width.get() }] }));
  return <Animated.View style={[{ overflow: "hidden" }, style, window]} onLayout={(event) => width.set(event.nativeEvent.layout.width)}>
    <Animated.View style={content}>{children}</Animated.View>
  </Animated.View>;
}
