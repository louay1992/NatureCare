// Swipe actions on a list card (owner's request, 8 December 2026: the order card ideas). The card travels with the
// finger 1:1 on the UI thread and uncovers a coloured action behind it:
//   - A finger moving left (forward in Arabic) uncovers the action on the left edge; moving right, the one on the right.
//   - The action's icon grows from 0.7 to 1 as the pull nears the threshold and a light haptic marks crossing it, so
//     the captain knows before letting go. Past the threshold, or flung, it commits; short of it, it springs home.
//   - The gesture only starts on a clear horizontal pull (16dp) and gives way to a vertical one (10dp), so the list
//     still scrolls and a tap still reaches the card.
//   - A side without an action barely moves (a 10dp rubber band), which says "nothing here" without a dead stop.
// Every action here must also be a button or a menu item on the card: the gesture is a shortcut, never the only way.
// Reduced motion: the card still follows the finger; the return and the icon settle at once, without springs.
// Needs react-native-gesture-handler and react-native-reanimated (the captain app); imported from its own path, as
// SwipeConfirm is, so the marketer app never bundles it.
import React, { useState } from "react";
import { Platform, StyleSheet, View, type LayoutChangeEvent } from "react-native";
import Animated, { interpolate, Extrapolation, useAnimatedReaction, useAnimatedStyle, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import * as Haptics from "expo-haptics";
import { useReduceMotion } from "./theme";
import { T } from "./internal";
import { swipeOffset, swipeRelease, swipeThreshold, type SwipeSide } from "./swipeActions";

export type SwipeAction = {
  label: string;
  icon: React.ReactNode;
  /** The fill behind the card; the label and icon are white on it. */
  color: string;
  onAction: () => void;
};

const native = Platform.OS !== "web";

export function SwipeActions({
  forward,
  back,
  enabled = true,
  radius = 16,
  testID,
  children,
}: {
  /** Uncovered by a pull to the left (forward in Arabic). */
  forward?: SwipeAction;
  /** Uncovered by a pull to the right. */
  back?: SwipeAction;
  enabled?: boolean;
  radius?: number;
  testID?: string;
  children: React.ReactNode;
}) {
  const reduce = useReduceMotion();
  const [width, setWidth] = useState(0);
  const x = useSharedValue(0);
  const start = useSharedValue(0);
  const armed = useSharedValue(0);
  const w = useSharedValue(0);
  const sides = { forward: !!forward, back: !!back };
  const live = enabled && (sides.forward || sides.back) && width > 0;

  const tick = () => { if (native) void Haptics.selectionAsync().catch(() => undefined); };
  const commit = (side: SwipeSide) => {
    if (native) void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
    (side === "forward" ? forward : back)?.onAction();
  };

  // A light tick each time the pull crosses the threshold, either way.
  useAnimatedReaction(
    () => (Math.abs(x.value) >= swipeThreshold(w.value) ? 1 : 0),
    (now, before) => {
      if (before !== null && now !== before) {
        armed.value = now;
        if (now === 1) scheduleOnRN(tick);
      }
    },
  );

  const home = (vx = 0) => {
    "worklet";
    x.value = reduce ? withTiming(0, { duration: 0 }) : withSpring(0, { damping: 22, stiffness: 260, velocity: vx });
  };

  const pan = Gesture.Pan()
    .enabled(live)
    .activeOffsetX([-16, 16])
    .failOffsetY([-10, 10])
    .onBegin(() => { start.value = x.value; })
    .onUpdate((e) => { x.value = swipeOffset(start.value + e.translationX, w.value, sides); })
    .onEnd((e) => {
      const side = swipeRelease(x.value, e.velocityX / 1000, w.value, sides);
      home(e.velocityX);
      if (side) scheduleOnRN(commit, side);
    })
    .onFinalize(() => { if (x.value !== 0 && Math.abs(x.value) < 1) x.value = 0; });

  const card = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  const reveal = (sign: 1 | -1) => () => {
    "worklet";
    const t = swipeThreshold(w.value);
    const d = Math.max(0, sign * x.value);
    return {
      opacity: d > 2 ? 1 : 0,
      transform: [{ scale: reduce ? (d >= t ? 1 : 0.85) : interpolate(d, [0, t], [0.7, 1], Extrapolation.CLAMP) }],
    };
  };
  const forwardStyle = useAnimatedStyle(reveal(-1));
  const backStyle = useAnimatedStyle(reveal(1));
  const fillForward = useAnimatedStyle(() => ({ opacity: x.value < -2 ? 1 : 0 }));
  const fillBack = useAnimatedStyle(() => ({ opacity: x.value > 2 ? 1 : 0 }));

  const onLayout = (e: LayoutChangeEvent) => { setWidth(e.nativeEvent.layout.width); w.value = e.nativeEvent.layout.width; };

  return (
    <View testID={testID} onLayout={onLayout}>
      {live && (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: "hidden" }]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          {forward && (
            <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: forward.color, alignItems: "flex-start", justifyContent: "center", paddingHorizontal: 22 }, fillForward]}>
              <Animated.View style={[{ alignItems: "center", gap: 4 }, forwardStyle]}>
                {forward.icon}
                <T style={{ color: "#fff", fontSize: 12, fontWeight: "700" }}>{forward.label}</T>
              </Animated.View>
            </Animated.View>
          )}
          {back && (
            <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: back.color, alignItems: "flex-end", justifyContent: "center", paddingHorizontal: 22 }, fillBack]}>
              <Animated.View style={[{ alignItems: "center", gap: 4 }, backStyle]}>
                {back.icon}
                <T style={{ color: "#fff", fontSize: 12, fontWeight: "700" }}>{back.label}</T>
              </Animated.View>
            </Animated.View>
          )}
        </View>
      )}
      <GestureDetector gesture={pan}>
        <Animated.View style={card}>{children}</Animated.View>
      </GestureDetector>
    </View>
  );
}
