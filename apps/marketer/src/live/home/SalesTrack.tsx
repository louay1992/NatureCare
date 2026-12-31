import React, { useState, useLayoutEffect } from "react";
import { StyleSheet, View } from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import Animated, {
  cancelAnimation,
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  type SharedValue,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { LinearGradient } from "expo-linear-gradient";
import type { StageTrackProps } from "@naturecare/ui/src/HeroStage";
import { useJasmine } from "../../design/Theme";
import { stageIntent } from "./stageIntent";

// One signed displacement drives both faces on the UI thread. The card factories,
// their access rules, the timer and the voice / arrow controls remain in HeroStage.
export function SalesTrack({
  panels,
  index,
  width,
  height,
  reduced,
  transition,
  hold,
  advance,
  draw,
}: StageTrackProps) {
  const current = panels[index] ?? panels[0],
    count = panels.length,
    jasmine = useJasmine();
  const position = useSharedValue(0),
    origin = useSharedValue(0),
    speed = useSharedValue(0),
    intent = useSharedValue(0);
  const previous = React.useRef(current?.id);
  const [near, setNear] = useState(0);
  const w = jasmine ? 19.2 : 22.6;
  const direction = useSharedValue(0);
  const spring = (velocity: number) => {
    "worklet";
    return withSpring(0, {
      stiffness: w * w,
      damping: 2 * w,
      mass: 1,
      velocity,
      overshootClamping: false,
    });
  };
  // Trigger housekeeping independently from spring completion. A cancelled
  // animation can never block another swipe or hold the old panel visible.
  const [dragging, setDragging] = useState(false);
  React.useEffect(() => {
    if (!near || dragging) return;
    const timer = setTimeout(() => {
      direction.set(0);
      setNear(0);
    }, 720);
    return () => clearTimeout(timer);
  }, [current?.id, near, dragging, direction]);
  useLayoutEffect(() => {
    const old = panels.findIndex(p => p.id === previous.current);
    previous.current = current?.id;
    const amount = index - old;
    const sign = Math.sign(amount) * (count > 2 && Math.abs(amount) === count - 1 ? -1 : 1);
    if (reduced || count < 2 || old < 0) {
      cancelAnimation(position);
      position.set(0);
      intent.set(0);
      direction.set(0);
      return;
    }
    if (!sign) return;
    const dir = intent.get() || sign;
    intent.set(0);
    position.set(Math.max(-1, Math.min(1, position.get() - dir)));
    direction.set(-dir);
    const install = requestAnimationFrame(() => setNear(-dir));
    position.set(spring(speed.get()));
    speed.set(0);
    return () => cancelAnimationFrame(install);
  }, [current?.id, reduced, count]); // eslint-disable-line react-hooks/exhaustive-deps
  const gesture = usePanGesture({
    enabled: count > 1,
    activeOffsetX: [-6, 6],
    failOffsetY: [-9, 9],
    onActivate: () => {
      "worklet";
      cancelAnimation(position);
      origin.set(position.get());
      scheduleOnRN(setDragging, true);
      scheduleOnRN(hold, true);
    },
    onUpdate: (e) => {
      "worklet";
      if (reduced) return;
      const next = Math.max(
        -1,
        Math.min(1, origin.get() + e.translationX / Math.max(1, width)),
      );
      const d = Math.sign(next);
      if (d !== direction.get()) {
        direction.set(d);
        scheduleOnRN(setNear, d);
      }
      position.set(next);
    },
    onDeactivate: (e) => {
      "worklet";
      const d = e.translationX / Math.max(1, width);
      const v = Math.max(-2.2, Math.min(2.2, e.velocityX / 1000));
      const by = e.canceled
        ? 0
        : stageIntent(d, reduced ? d : position.get(), v, width);
      const carry = Math.max(-5, Math.min(5, (v * 1000) / Math.max(1, width)));
      if (by) {
        speed.set(carry);
        intent.set(by);
        scheduleOnRN(advance, by);
      } else position.set(reduced ? 0 : spring(e.canceled ? 0 : carry));
    },
    onFinalize: () => {
      "worklet";
      scheduleOnRN(setDragging, false);
      scheduleOnRN(hold, false);
    },
  });
  const light = useAnimatedStyle(() => ({
    opacity: 0.77 * Math.min(1, Math.abs(position.get()) * 6),
    transform: [{ translateX: -0.86 * width * position.get() }],
  }));
  if (!current) return null;
  const neighbour = reduced ? 0 : near;
  return (
    <GestureDetector gesture={gesture}>
      <View
        testID="stage-track"
        collapsable={false}
        style={{ height, overflow: "hidden" }}
        onTouchStart={() => hold(true)}
        onTouchEnd={() => hold(false)}
        onTouchCancel={() => hold(false)}
      >
        {(neighbour && count > 1 ? [0, neighbour] : [0]).map((place) => {
          const i = (index + place + count) % count,
            panel = panels[i];
          return (
            <Face
              key={panel.id}
              {...{ position, place, width, transition, jasmine }}
            >
              {draw(panel, -i - 1, !!place)}
            </Face>
          );
        })}
        <Animated.View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, light, { zIndex: 8 }]}
        >
          <LinearGradient
            colors={["transparent", "#fff9d52c", "transparent"]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0.21 }}
            style={StyleSheet.absoluteFill}
          />
        </Animated.View>
        <View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            {
              zIndex: 9,
              borderColor: jasmine ? "#d3ad5c88" : "#6bb29766",
              borderWidth: 1,
              borderRadius: 24,
            },
          ]}
        />
      </View>
    </GestureDetector>
  );
}
function Face({
  position,
  place,
  width,
  transition,
  jasmine,
  children,
}: {
  position: SharedValue<number>;
  place: number;
  width: number;
  transition: StageTrackProps["transition"];
  jasmine: boolean;
  children: React.ReactNode;
}) {
  const style = useAnimatedStyle(() => {
    const u = place - position.get(),
      a = Math.min(1, Math.abs(u)),
      flip = transition === "leaf",
      fade = transition === "dissolve",
      slide = transition === "slide";
    const depth = slide ? 0 : flip ? 0.048 : fade ? 0.025 : 0.03;
    return {
      opacity:
        Math.abs(u) >= 1
          ? 0
          : fade
            ? 1 - a
            : slide
              ? 1
              : 1 - a * a * (flip ? 0.51 : 0.33),
      zIndex: 5 - Math.round(4 * a),
      borderRadius: slide ? 0 : a * 16,
      transform: [
        {
          translateX: fade ? 0 : -u * width * (slide ? 1 : flip ? 0.92 : 0.96),
        },
        { translateY: slide ? 0 : (jasmine ? 6 : 4) * a },
        { perspective: 1060 },
        { rotateY: (slide || fade ? 0 : u * (flip ? 13 : 5.2)) + "deg" },
        { scale: 1 - depth * a * (slide || fade ? 1 : 1.27) },
      ],
    };
  });
  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, { overflow: "hidden" }, style]}
      pointerEvents={place ? "none" : "auto"}
      accessibilityElementsHidden={!!place}
      importantForAccessibility={place ? "no-hide-descendants" : "auto"}
    >
      {children}
    </Animated.View>
  );
}
