// Choosing an amount on a track (a daily ad budget): the start of the range is on the right (RTL), the filled part
// grows to the left as the amount rises, and the thumb follows the finger 1:1. A tap on the track jumps to that point;
// a grab on the thumb itself keeps it where it is (no jump under the finger) and follows the finger from there.
// The figure itself is not typed here: the app pairs the slider with its own field and both edit the same value. The
// thumb grows a little while held (120 ms) and settles on release; reduced motion keeps its size. Screen readers get
// an adjustable control with increment and decrement steps.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Animated, PanResponder, View, type GestureResponderEvent } from "react-native";
import { dragSurface } from "./webTouch";
import type { HapticHandler } from "./haptics";
import { T, rtlRow } from "./internal";
import { kitShadow } from "./shadow";
import { rangeThumbHit } from "./trackMath";
import { duration, ease, native } from "./motion";
import { useReduceMotion, useUITheme } from "./theme";

export type RangeSliderProps = {
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  /** What is chosen, for screen readers («الميزانية اليومية»). */
  label: string;
  /** How the value reads aloud and under the ends («5 دولار»). */
  format?: (value: number) => string;
  disabled?: boolean;
  onHaptic?: HapticHandler;
  testID?: string;
};

const THUMB = 28;
const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n));

export function RangeSlider({ value, min, max, step = 1, onChange, label, format = String, disabled = false, onHaptic, testID }: RangeSliderProps) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const [width, setWidth] = useState(0);
  const span = Math.max(max - min, step);
  const snap = (raw: number) => clamp(Math.round((raw - min) / step) * step + min, min, max);
  const ratio = clamp((value - min) / span, 0, 1);
  const grow = useRef(new Animated.Value(1)).current;
  const live = useRef({ width, value, start: value, onChange, onHaptic, disabled });
  live.current = { ...live.current, width, value, onChange, onHaptic, disabled };
  useEffect(() => { if (reduced) grow.setValue(1); }, [reduced, grow]);

  const responder = useMemo(() => {
    // Right-to-left: the right edge is the minimum, so a finger moving left raises the value.
    const at = (x: number) => {
      const w = live.current.width - THUMB;
      if (w <= 0) return live.current.value;
      return snap(min + (1 - clamp((x - THUMB / 2) / w, 0, 1)) * span);
    };
    const send = (next: number) => {
      if (next === live.current.value) return;
      live.current.value = next;
      live.current.onChange(next);
      live.current.onHaptic?.("selection");
    };
    const hold = (on: boolean) => {
      if (!reduced) Animated.timing(grow, { toValue: on ? 1.18 : 1, duration: duration.press, easing: ease.out, useNativeDriver: native }).start();
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => !live.current.disabled,
      onMoveShouldSetPanResponder: (_, g) => !live.current.disabled && Math.abs(g.dx) > Math.abs(g.dy),
      onPanResponderTerminationRequest: () => false,
      // On the thumb, the grab takes it where it is; elsewhere on the track it jumps to the touch (the track's tap).
      onPanResponderGrant: (event: GestureResponderEvent) => {
        hold(true);
        const x = event.nativeEvent.locationX;
        const { width: w, value: now } = live.current;
        if (!rangeThumbHit(x, w, clamp((now - min) / span, 0, 1), THUMB)) send(at(x));
        live.current.start = live.current.value;
      },
      onPanResponderMove: (_, g) => {
        const w = live.current.width - THUMB;
        if (w <= 0) return;
        send(snap(live.current.start - (g.dx / w) * span));
      },
      onPanResponderRelease: () => hold(false),
      onPanResponderTerminate: () => hold(false),
    });
    // The responder reads live values through the ref; it only changes with the range itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [min, max, step, reduced, grow]);

  const travel = Math.max(width - THUMB, 0);
  const filled = ratio * travel + THUMB / 2;
  const adjust = (direction: 1 | -1) => { const next = snap(value + direction * step); if (next !== value) { onChange(next); onHaptic?.("selection"); } };
  return (
    <View style={{ gap: 6, opacity: disabled ? 0.55 : 1 }}>
      <View testID={testID} accessible accessibilityRole="adjustable" accessibilityLabel={label}
        accessibilityValue={{ min, max, now: value, text: format(value) }} accessibilityState={{ disabled }}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={(event) => { if (!disabled) adjust(event.nativeEvent.actionName === "increment" ? 1 : -1); }}
        onLayout={(event) => setWidth(Math.round(event.nativeEvent.layout.width))}
        style={[{ height: 44, justifyContent: "center" }, dragSurface]} {...responder.panHandlers}>
        <View pointerEvents="none" style={{ height: 6, marginHorizontal: THUMB / 2, borderRadius: 3, backgroundColor: theme.line }} />
        <View pointerEvents="none" style={{ position: "absolute", right: THUMB / 2, width: Math.max(filled - THUMB / 2, 0), height: 6, borderRadius: 3,
          backgroundColor: theme.brandFill ?? theme.brand }} />
        <Animated.View pointerEvents="none" style={{ position: "absolute", right: ratio * travel, width: THUMB, height: THUMB, borderRadius: THUMB / 2,
          backgroundColor: theme.surface, borderWidth: 3, borderColor: theme.brandFill ?? theme.brand, transform: [{ scale: grow }],
          boxShadow: kitShadow.knob }} />
      </View>
      <View style={{ ...rtlRow, justifyContent: "space-between" }}>
        <T size={12} color={theme.inkSoft}>{format(min)}</T>
        <T size={12} color={theme.inkSoft}>{format(max)}</T>
      </View>
    </View>
  );
}
