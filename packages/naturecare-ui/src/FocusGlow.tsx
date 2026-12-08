// The focus glow of the sign-in and sign-up fields (owner's auth brief, 7 December 2026). Wraps a field's box: while
// `active` (the field really holds the focus), an ivory-gold frame lights the box's edge within ~150 ms and a shine
// laps the rounded outline every 1.65 s, joining up where the lap ends (glow.ts). It keeps running while she pauses
// typing, while the keyboard opens and when she shows the password, because nothing here remounts: only `active`
// changes it. Losing the focus stops the shine at once and fades the frame in ~140 ms; leaving the app pauses it and
// coming back resumes from where it was. Reduced motion draws the same frame, still, with no shine.
//
// Drawn in a layer that takes no touch, a few dp outside the box (GLOW_REACH): the field's text, cursor and size never
// move. The `error` look is the field's own inner border; the frame stays outside it while she is still in the field.
// Needs react-native-reanimated and react-native-svg (both apps have them).
import React, { useEffect, useRef, useState, type ReactNode } from "react";
import { AppState, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import Animated, { cancelAnimation, Easing, ReduceMotion, useAnimatedProps, useAnimatedStyle, useSharedValue, withRepeat, withTiming,
  type SharedValue } from "react-native-reanimated";
import { GLOW_REACH, glowInk, glowOffset, glowStrokes, glowTiming, roundedPerimeter, type GlowStroke } from "./glow.ts";
import { useReduceMotion } from "./theme";

const Stroke = Animated.createAnimatedComponent(Rect);

export type FocusGlowProps = {
  /** The field holds the focus (its TextInput's onFocus/onBlur, or an open picker). */
  active: boolean;
  /** The corner radius of the box it wraps. */
  radius: number;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

export function FocusGlow({ active, radius, children, style, testID }: FocusGlowProps) {
  const reduced = useReduceMotion();
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const [foreground, setForeground] = useState(AppState.currentState !== "background");
  const shown = useSharedValue(0);
  const lap = useSharedValue(0);
  const running = useRef(false);
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => setForeground(state === "active"));
    return () => sub.remove();
  }, []);
  // The frame: in quickly when the focus arrives, out a little faster when it goes.
  useEffect(() => {
    shown.set(withTiming(active ? 1 : 0, { duration: active ? glowTiming.appear : glowTiming.fade, easing: Easing.out(Easing.cubic),
      reduceMotion: ReduceMotion.System }));
  }, [active, shown]);
  // The shine: only while focused, in the foreground, with motion allowed. A resume continues from the lap it was in,
  // so a short trip to another app or a re-render does not snap it back to the start.
  const spin = active && foreground && !reduced && !!size;
  useEffect(() => {
    if (!spin) {
      if (running.current) cancelAnimation(lap);
      running.current = false;
      return;
    }
    running.current = true;
    const from = lap.get();
    lap.set(withRepeat(withTiming(from + 1, { duration: glowTiming.lap, easing: Easing.linear, reduceMotion: ReduceMotion.Never }), -1, false));
    return () => { cancelAnimation(lap); running.current = false; };
  }, [spin, lap]);
  const frame = useAnimatedStyle(() => ({ opacity: shown.get() }));
  const measure = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setSize((old) => (old && Math.abs(old.width - width) < 0.5 && Math.abs(old.height - height) < 0.5 ? old : { width, height }));
  };
  // Inset by half the frame's width, so the stroke sits just outside the box's own border.
  const w = (size?.width ?? 0) + 3, h = (size?.height ?? 0) + 3, r = radius + 1.5;
  const perimeter = roundedPerimeter(w, h, r);
  const strokes = glowStrokes(perimeter);
  const id = useRef("glow" + Math.random().toString(36).slice(2, 9)).current;
  return (
    <View style={style} testID={testID} onLayout={measure}>
      {children}
      {size && (
        <Animated.View pointerEvents="none" aria-hidden importantForAccessibility="no-hide-descendants" accessibilityElementsHidden
          style={[{ position: "absolute", top: -GLOW_REACH, left: -GLOW_REACH, width: size.width + GLOW_REACH * 2, height: size.height + GLOW_REACH * 2 }, frame]}>
          <Svg width={size.width + GLOW_REACH * 2} height={size.height + GLOW_REACH * 2}>
            <Defs>
              <LinearGradient id={id} x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0" stopColor={glowInk.light} />
                <Stop offset="0.55" stopColor={glowInk.gold} />
                <Stop offset="1" stopColor={glowInk.light} />
              </LinearGradient>
            </Defs>
            {/* The frame: a deeper gold line that keeps the edge readable, under a thin ivory-to-gold band, both quieter than
                the shine so the moving light is what the eye follows. */}
            <Rect x={GLOW_REACH - 1.5} y={GLOW_REACH - 1.5} width={w} height={h} rx={r} fill="none" stroke={glowInk.line} strokeWidth={2.6} strokeOpacity={0.5} />
            <Rect x={GLOW_REACH - 1.5} y={GLOW_REACH - 1.5} width={w} height={h} rx={r} fill="none" stroke={`url(#${id})`} strokeWidth={1.6} strokeOpacity={0.8} />
            {!reduced && strokes.map((stroke, i) => <Shine key={i} stroke={stroke} lap={lap} perimeter={perimeter} w={w} h={h} r={r} />)}
          </Svg>
        </Animated.View>
      )}
    </View>
  );
}

function Shine({ stroke, lap, perimeter, w, h, r }: { stroke: GlowStroke; lap: SharedValue<number>; perimeter: number; w: number; h: number; r: number }) {
  const props = useAnimatedProps(() => ({ strokeDashoffset: glowOffset(lap.get(), perimeter, stroke.lead) }));
  return <Stroke x={GLOW_REACH - 1.5} y={GLOW_REACH - 1.5} width={w} height={h} rx={r} fill="none" strokeLinecap="round"
    stroke={stroke.tone === "light" ? glowInk.light : glowInk.gold} strokeOpacity={stroke.opacity} strokeWidth={stroke.width}
    strokeDasharray={`${stroke.dash[0]} ${stroke.dash[1]}`} animatedProps={props} />;
}
