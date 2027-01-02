// Swipe actions on a list card (owner's request, 8 December 2026: the order card ideas). The card travels with the
// finger 1:1 on the UI thread and uncovers a coloured action behind it:
//   - A finger moving left (forward in Arabic) uncovers the action on the right edge; moving right, the one on the left.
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
import Animated, { type AnimatedRef, measure, interpolate, Extrapolation, useAnimatedReaction, useAnimatedStyle, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import * as Haptics from "expo-haptics";
import { useReduceMotion } from "./theme";
import { T } from "./internal";
import { L, LeafIcon } from "./leaf/text";
import { swipeOffset, swipeRelease, swipeThreshold, type SwipeSide } from "./swipeActions";

export type SwipeAction = {
  label: string;
  icon: React.ReactNode;
  /** The fill behind the card; the label and icon are white on it. */
  color: string;
  onAction: () => void;
  /** The leaf design: a drop of a pale colour grows out from under the line, and takes the full one with its word once letting go acts. */
  drop?: { icon: string; fill: string; ink: string; ready: string; onReady: string };
};

const native = Platform.OS !== "web";

export function SwipeActions({
  forward,
  back,
  enabled = true,
  haptics = true,
  quick = true,
  guardEdges = 0,
  protectedGroup,
  radius = 16,
  testID,
  children,
}: {
  /** Uncovered by a pull to the left (forward in Arabic). */
  forward?: SwipeAction;
  /** Uncovered by a pull to the right. */
  back?: SwipeAction;
  enabled?: boolean;
  haptics?: boolean;
  quick?: boolean;
  guardEdges?: number;
  /** Ignore gestures starting on a row of shortcuts without disabling the whole card. */
  protectedGroup?: AnimatedRef<View>;
  radius?: number;
  testID?: string;
  children: React.ReactNode;
}) {
  const reduce = useReduceMotion();
  // What lies behind the card is drawn once it is pulled: a list of many cards is not made to draw it for each.
  const [pulled, setPulled] = useState(false);
  const draw = () => setPulled(true);
  const x = useSharedValue(0);
  const start = useSharedValue(0);
  const armed = useSharedValue(0);
  const guarded = useSharedValue(false);
  const w = useSharedValue(0);
  const sides = { forward: !!forward, back: !!back };
  const live = enabled && (sides.forward || sides.back);

  const tick = () => { if (native && haptics) void Haptics.selectionAsync().catch(() => undefined); };
  const commit = (side: SwipeSide) => {
    if (native && haptics) void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
    (side === "forward" ? forward : back)?.onAction();
  };

  // One tick per gesture, even when the finger hovers at the threshold.
  useAnimatedReaction(
    () => (Math.abs(x.value) >= swipeThreshold(w.value) ? 1 : 0),
    (now, before) => {
      if (before !== null && now !== before) {
        if (now === 1 && !armed.value) { armed.value = 1; scheduleOnRN(tick); }
      }
    },
  );

  const home = (vx = 0) => {
    "worklet";
    x.value = reduce ? withTiming(0, { duration: 0 }) : withSpring(0, { damping: 22, stiffness: 260, velocity: vx });
  };

  const pan = Gesture.Pan()
    .enabled(live)
    .maxPointers(1)
    .hitSlop({ left: -guardEdges, right: -guardEdges })
    .activeOffsetX([-16, 16])
    .failOffsetY([-10, 10])
    .onBegin((e) => {
      armed.value = 0;
      start.value = x.value;
      // Remember the original hit target even after the pointer has left it.
      // Failing a touches-down handler alone does not cancel every web pan.
      const rect = protectedGroup ? measure(protectedGroup) : null;
      guarded.value = !!protectedGroup && (!rect || (
        e.absoluteX >= rect.pageX && e.absoluteX <= rect.pageX + rect.width &&
        e.absoluteY >= rect.pageY && e.absoluteY <= rect.pageY + rect.height
      ));
    })
    .onStart(() => { if (!pulled) scheduleOnRN(draw); })
    .onUpdate((e) => {
      if (guarded.value || !w.value) return;
      if(Math.abs(e.translationY)>16 && Math.abs(e.translationY)>Math.abs(e.translationX)){
        guarded.value=true;home();return;
      }
      x.value = swipeOffset(start.value + e.translationX, w.value, sides);
    })
    .onEnd((e, success) => {
      if (!success || guarded.value || !w.value) return;
      const side = swipeRelease(x.value, quick || Math.abs(x.value)>=swipeThreshold(w.value) ? e.velocityX / 1000 : 0, w.value, sides);
      home(e.velocityX);
      if (side) scheduleOnRN(commit, side);
    })
    .onFinalize((_event, success) => { if (!success && x.value) home(); });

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
  const readiness = useAnimatedStyle(() => ({
    opacity: Math.abs(x.value) >= swipeThreshold(w.value) ? 1 : 0,
  }));
  const progress=useAnimatedStyle(()=>({
    transform:[{scaleX:Math.min(1,Math.abs(x.value)/swipeThreshold(w.value))}],
  }));
  const hint = <><Animated.View style={[{height:3,width:44,borderRadius:2,backgroundColor:"#fff"},progress]}/><Animated.View style={readiness}><T style={{fontWeight:"700", fontSize:11,color:"#fff"}}>أفلت الآن</T></Animated.View></>;
  const forwardStyle = useAnimatedStyle(reveal(-1));
  const backStyle = useAnimatedStyle(reveal(1));
  const fillForward = useAnimatedStyle(() => ({ opacity: x.value < -2 ? 1 : 0 }));
  const fillBack = useAnimatedStyle(() => ({ opacity: x.value > 2 ? 1 : 0 }));

  const dropBox = useAnimatedStyle(() => { const d = Math.max(0, Math.abs(x.value) - 10); return { width: d, height: Math.min(56, d), marginTop: -Math.min(56, d) / 2 }; });
  const dropIcon = useAnimatedStyle(() => ({ transform: [{ scale: 0.45 + 0.55 * Math.min(1, Math.abs(x.value) / swipeThreshold(w.value)) }] }));
  const waiting = useAnimatedStyle(() => ({ opacity: Math.abs(x.value) >= swipeThreshold(w.value) ? 0 : 1 }));
  const drop = (side: SwipeSide, action: SwipeAction) => {
    const look = action.drop!, call = side === "back", corners = call ? { borderBottomLeftRadius: 10, borderBottomRightRadius: 28 } : { borderBottomLeftRadius: 28, borderBottomRightRadius: 10 };
    const inside = (ink: string, word: boolean) => <>
      <Animated.View style={word ? undefined : dropIcon}><LeafIcon name={look.icon} size={24} color={ink} /></Animated.View>
      {word && <L selectable={false} numberOfLines={1} weight={700} color={ink}>{action.label}</L>}
    </>;
    return (
      <Animated.View key={side} style={[{ position: "absolute", top: "50%", overflow: "hidden", borderTopLeftRadius: 28, borderTopRightRadius: 28, backgroundColor: look.fill }, call ? { left: 5 } : { right: 5 }, corners, call ? fillBack : fillForward, dropBox]}>
        <Animated.View style={[StyleSheet.absoluteFill, { alignItems: "center", justifyContent: "center" }, waiting]}>{inside(look.ink, false)}</Animated.View>
        <Animated.View style={[StyleSheet.absoluteFill, { flexDirection: "row-reverse", gap: 8, alignItems: "center", justifyContent: "center", backgroundColor: look.ready }, readiness]}>{inside(look.onReady, true)}</Animated.View>
      </Animated.View>
    );
  };

  const onLayout = (e: LayoutChangeEvent) => { w.value = e.nativeEvent.layout.width; };

  return (
    <View testID={testID} onLayout={onLayout}>
      {live && pulled && (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: "hidden" }]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          {forward?.drop && drop("forward", forward)}
          {back?.drop && drop("back", back)}
          {forward && !forward.drop && (
            <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: forward.color, alignItems: "flex-end", justifyContent: "center", paddingHorizontal: 14 }, fillForward]}>
              <Animated.View style={[{ alignItems: "center", gap: 4 }, forwardStyle]}>
                {forward.icon}
                <T style={{ color: "#fff", fontSize: 12, fontWeight: "700" }}>{forward.label}</T>
                {hint}
              </Animated.View>
            </Animated.View>
          )}
          {back && !back.drop && (
            <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: back.color, alignItems: "flex-start", justifyContent: "center", paddingHorizontal: 14 }, fillBack]}>
              <Animated.View style={[{ alignItems: "center", gap: 4 }, backStyle]}>
                {back.icon}
                <T style={{ color: "#fff", fontSize: 12, fontWeight: "700" }}>{back.label}</T>
                {hint}
              </Animated.View>
            </Animated.View>
          )}
        </View>
      )}
      <GestureDetector gesture={pan} touchAction="pan-y">
        <Animated.View style={card}>{children}</Animated.View>
      </GestureDetector>
    </View>
  );
}
