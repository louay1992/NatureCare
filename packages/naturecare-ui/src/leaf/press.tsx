// How the parts of the design answer a finger: at once, under it. A button gives a little and comes back; a line is never squeezed, it is
// lit, with the leaf's corners and a little past its words. Without motion both only change their light.
import React, { useEffect, useRef } from "react";
import { Animated, Easing, Pressable, View, type PressableProps, type StyleProp, type ViewStyle } from "react-native";
import { native } from "../motion";
import { useReduceMotion } from "../theme";
import { useLeaf } from "./colors";
import { leaf, type LeafSize } from "./shape";

const BACK = Easing.bezier(0.25, 1.25, 0.4, 1);

/** The answer of a button: the scale to put on what is drawn, and the two handlers. A locked button lets go by itself. */
export function useSqueeze(locked = false, to = 0.97) {
  const reduced = useReduceMotion();
  const scale = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (locked || reduced) { scale.stopAnimation(); scale.setValue(1); }
    return () => scale.stopAnimation();
  }, [locked, reduced, scale]);
  const go = (value: number, ms: number, easing: (t: number) => number) =>
    Animated.timing(scale, { toValue: value, duration: ms, easing, useNativeDriver: native, isInteraction: false }).start();
  return {
    scale,
    reduced,
    onPressIn: () => { if (!reduced && !locked) go(to, 70, Easing.linear); },
    onPressOut: () => { if (!reduced) go(1, 220, BACK); },
  };
}

/** A button's body: whatever it draws gives under the finger. `style` places it, `face` is drawn. */
export function Squeeze({ children, style, face, to, disabled, ...props }: Omit<PressableProps, "style" | "children"> & {
  children: React.ReactNode; style?: StyleProp<ViewStyle>; face?: StyleProp<ViewStyle>; to?: number;
}) {
  const press = useSqueeze(!!disabled, to);
  return (
    <Pressable {...props} disabled={disabled} style={style}
      onPressIn={(event) => { press.onPressIn(); props.onPressIn?.(event); }} onPressOut={(event) => { press.onPressOut(); props.onPressOut?.(event); }}>
      {({ pressed }) => <Animated.View style={[face, { transform: [{ scale: press.scale }] }, press.reduced && pressed && { opacity: 0.86 }]}>{children}</Animated.View>}
    </Pressable>
  );
}

/** A line that opens something: its light. `past` is how far it reaches beyond the line's own box on each side. */
export function Lit({ children, style, past = 10, shape = "small", ground, disabled, ...props }: Omit<PressableProps, "style" | "children"> & {
  children: React.ReactNode; style?: StyleProp<ViewStyle>; past?: number; shape?: LeafSize; ground?: string;
}) {
  const c = useLeaf(), light = useRef(new Animated.Value(0)).current;
  useEffect(() => () => light.stopAnimation(), [light]);
  const go = (value: number, ms: number) => Animated.timing(light, { toValue: value, duration: ms, easing: Easing.linear, useNativeDriver: native, isInteraction: false }).start();
  return (
    <Pressable {...props} disabled={disabled} style={style}
      onPressIn={(event) => { go(1, 40); props.onPressIn?.(event); }} onPressOut={(event) => { go(0, 280); props.onPressOut?.(event); }}>
      <Animated.View pointerEvents="none" style={[{ position: "absolute", top: 0, bottom: 0, left: -past, right: -past, backgroundColor: ground ?? c.pressed, opacity: light }, leaf(shape)]} />
      {children}
    </Pressable>
  );
}

/** A box that stands where a pressable one would, and tells instead of asking. */
export function Still({ children, style, testID }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; testID?: string }) {
  return <View style={style} testID={testID}>{children}</View>;
}
