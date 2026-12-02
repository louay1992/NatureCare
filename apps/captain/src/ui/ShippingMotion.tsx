// Motion and brand pieces for the captain's shipping UI (docs/design/captain-shipping-ui.ar.md section 3):
// ShippingGlyph (truck, parcel, check, return, fail), NatureLogoLoader (the shared emblem as save / fetch / done),
// the timing constants, useDelayedFlag (no flash for fast requests) and useShake. Built on React Native's Animated:
// transform and opacity run on the native driver, only SVG stroke offsets use JS, nothing sets state per frame.
// Directional glyphs are drawn mirrored (the app reads right to left, progress travels to the left). With reduced
// motion (app preference or system) every glyph shows its final pose at once.
import React, { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Animated, Easing, Platform, View, type ViewStyle } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import { AnimatedLogo } from "./AnimatedLogo";
import { useAnimatedValue } from "./animation";
import { useMotion, useTheme } from "./primitives";
import { ease, useReduceMotion } from "@naturecare/ui";
import { flagStep, shippingMotion } from "./shippingMotionCore";

export { shippingMotion };
export type ShippingGlyphName = "truck" | "parcel" | "check" | "return" | "fail";

const native = Platform.OS !== "web";
const STROKE = 1.9;
const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedCircle = Animated.createAnimatedComponent(Circle);

/** True when no motion should play: the app preference or the system setting (the kit follows both). */
function useStill() {
  const appMotion = useMotion();
  const kit = useReduceMotion();
  return !appMotion || kit;
}

function Layer({ size, style, children }: { size: number; style?: Animated.WithAnimatedValue<ViewStyle>; children: ReactNode }) {
  return (
    <Animated.View pointerEvents="none" style={[{ position: "absolute", top: 0, left: 0, width: size, height: size }, style]}>
      <Svg width={size} height={size} viewBox="0 0 24 24">{children}</Svg>
    </Animated.View>
  );
}
const line = (color: string) => ({ stroke: color, strokeWidth: STROKE, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, fill: "none" });

/** Run `build` once per `play` change (and loop it while `loop` is on and the glyph is visible). Returns the cleanup. */
function usePlayer(still: boolean, play: boolean, loop: boolean, reset: () => void, finish: () => void, build: () => Animated.CompositeAnimation) {
  const latest = useRef({ reset, finish, build });
  useEffect(() => { latest.current = { reset, finish, build }; });
  useEffect(() => {
    if (still || !play) { latest.current.finish(); return; }
    latest.current.reset();
    const run = latest.current.build();
    const anim = loop ? Animated.loop(run) : run;
    anim.start();
    return () => { anim.stop(); latest.current.finish(); };
  }, [still, play, loop]);
}

export function ShippingGlyph({ name, size = 24, color, play = true, loop = false, testID }: {
  name: ShippingGlyphName; size?: number; color?: string; play?: boolean; loop?: boolean; testID?: string;
}) {
  const { colors } = useTheme();
  const ink = color ?? colors.primary;
  const still = useStill();
  const t = useAnimatedValue(name === "truck" ? 0 : 1); // main progress 0 -> 1 (the truck rests at 0)
  const u = useAnimatedValue(1);       // secondary progress (wrap tape, trail, box)
  const ring = useAnimatedValue(1);    // JS-driven stroke progress
  const s = size / 24;
  const settle = () => { t.setValue(name === "truck" ? 0 : 1); u.setValue(1); ring.setValue(1); };
  const e = shippingMotion;

  usePlayer(still, play, loop && (name === "truck"), () => { t.setValue(0); u.setValue(0); ring.setValue(0); }, settle, () => {
    switch (name) {
      case "truck":
        // Slides 6dp towards the direction of travel and comes back; the speed lines fade in behind it.
        t.setValue(0);
        return Animated.sequence([
          Animated.timing(t, { toValue: 1, duration: 900, easing: ease.inOut, useNativeDriver: native }),
          Animated.timing(t, { toValue: 0, duration: 900, easing: ease.inOut, useNativeDriver: native }),
        ]);
      case "parcel":
        // Drops 10dp in 200ms and bounces once (pop); the wrapping tape draws after.
        return Animated.sequence([
          Animated.timing(t, { toValue: 1, duration: 200, easing: ease.pop, useNativeDriver: native }),
          Animated.timing(u, { toValue: 1, duration: 120, easing: ease.out, useNativeDriver: false }),
        ]);
      case "check":
        return Animated.sequence([
          Animated.timing(ring, { toValue: 1, duration: 260, easing: ease.out, useNativeDriver: false }),
          Animated.timing(u, { toValue: 1, duration: 220, easing: ease.out, useNativeDriver: false }),
        ]);
      case "return":
        // A curved arrow turns 200 degrees and settles at its start; receiving return ends it on a box.
        return Animated.parallel([
          Animated.timing(t, { toValue: 1, duration: e.success + 40, easing: ease.out, useNativeDriver: native }),
          Animated.timing(u, { toValue: 1, duration: e.success + 40, easing: ease.out, useNativeDriver: false }),
        ]);
      default:
        // fail: the alarm shakes +-4 degrees three times, 55ms per swing (330ms).
        return Animated.timing(t, { toValue: 1, duration: e.shakeStep * 6, easing: Easing.linear, useNativeDriver: native });
    }
  });

  const box: ViewStyle = { width: size, height: size };
  let body: ReactNode;
  if (name === "truck") {
    const dx = t.interpolate({ inputRange: [0, 1], outputRange: [0, -6 * s] });
    const fade = t.interpolate({ inputRange: [0, 0.2, 1], outputRange: [1, 1, 0.45] });
    body = (
      <>
        {/* mirrored: the cab is on the left, so the truck drives to the left (the direction of progress) */}
        <Layer size={size} style={{ opacity: fade }}>
          <Path d="M1.5 6.5h3M0.5 10h4M1.5 13.5h3" {...line(ink)} />
        </Layer>
        <Layer size={size} style={{ transform: [{ translateX: dx }, { scaleX: -1 }] }}>
          <Path d="M5 5h10v10H5zM15 9h3.5l2.5 3v3h-6" {...line(ink)} />
          <Circle cx={8.5} cy={17.5} r={1.8} {...line(ink)} />
          <Circle cx={17.5} cy={17.5} r={1.8} {...line(ink)} />
        </Layer>
      </>
    );
  } else if (name === "parcel") {
    const dy = t.interpolate({ inputRange: [0, 1], outputRange: [-10 * s, 0] });
    const tape = u.interpolate({ inputRange: [0, 1], outputRange: [14, 0] });
    body = (
      <Layer size={size} style={{ transform: [{ translateY: dy }] }}>
        <Path d="M3.5 8L12 4l8.5 4v8.5L12 20.5l-8.5-4zM3.5 8L12 12l8.5-4M12 12v8.5" {...line(ink)} />
        <AnimatedPath d="M7.8 6l8.4 4" {...line(ink)} strokeDasharray="14 14" strokeDashoffset={tape} />
      </Layer>
    );
  } else if (name === "check") {
    const C = 2 * Math.PI * 9;
    body = (
      <Layer size={size}>
        <AnimatedCircle cx={12} cy={12} r={9} {...line(ink)} strokeDasharray={`${C} ${C}`} transform="rotate(-90 12 12)"
          strokeDashoffset={ring.interpolate({ inputRange: [0, 1], outputRange: [C, 0] })} />
        <AnimatedPath d="M7.5 12.4L10.6 15.4L16.6 9" {...line(ink)} strokeDasharray="14 14"
          strokeDashoffset={u.interpolate({ inputRange: [0, 1], outputRange: [14, 0] })} />
      </Layer>
    );
  } else if (name === "return") {
    const rot = t.interpolate({ inputRange: [0, 0.5, 1], outputRange: ["200deg", "-24deg", "0deg"] });
    const boxIn = u.interpolate({ inputRange: [0, 1], outputRange: [20, 0] });
    body = (
      <>
        <Layer size={size} style={{ transform: [{ scaleX: -1 }, { rotate: rot }] }}>
          <Path d="M4.5 12a7.5 7.5 0 1 0 2.4-5.5M4 4.5v4h4" {...line(ink)} />
        </Layer>
        <Layer size={size}>
          <AnimatedPath d="M9.5 10.5h5v5h-5z" {...line(ink)} strokeDasharray="20 20" strokeDashoffset={boxIn} />
        </Layer>
      </>
    );
  } else {
    const rot = t.interpolate({ inputRange: [0, 1 / 6, 2 / 6, 3 / 6, 4 / 6, 5 / 6, 1], outputRange: ["0deg", "-4deg", "4deg", "-4deg", "4deg", "-4deg", "0deg"] });
    body = (
      <Layer size={size} style={{ transform: [{ rotate: rot }] }}>
        <Path d="M6 17.5V11a6 6 0 0 1 12 0v6.5l1.5 1.5h-15zM10.2 21a2 2 0 0 0 3.6 0M12 3.5V5" {...line(ink)} />
        <Path d="M12 9.2v3.4M12 15v.2" {...line(ink)} />
      </Layer>
    );
  }
  return <View testID={testID} accessible={false} importantForAccessibility="no-hide-descendants" style={box}>{body}</View>;
}

/**
 * The NatureCare emblem as a short state: `save` (petals pulse in turn, flower turns), `fetch` (gold ring redraws),
 * `done` (petals gather into a drawn check). A thin layer over the shared AnimatedLogo, so the emblem is never drawn twice.
 */
export function NatureLogoLoader({ variant, size = 24, active = true, label, onDone, testID }: {
  variant: "save" | "fetch" | "done"; size?: number; active?: boolean; label?: string; onDone?: () => void; testID?: string;
}) {
  const text = label ?? (variant === "save" ? "جارٍ حفظ الخطوة" : variant === "fetch" ? "جارٍ الجلب" : "تم");
  return <AnimatedLogo size={size} variant={variant} active={active} label={text} onDone={onDone} testID={testID} />;
}

/**
 * Keeps a waiting indicator from flashing: it turns on only after `delay` ms of `on`, and once shown stays at least
 * `minVisible` ms. Timers are cleared on unmount.
 */
export function useDelayedFlag(on: boolean, delay: number = shippingMotion.saveDelay, minVisible: number = shippingMotion.saveMin): boolean {
  const [shown, setShown] = useState(false);
  const since = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    const step = flagStep(on, shown, since.current, Date.now(), delay, minVisible);
    if (step.kind === "wait-show") timer.current = setTimeout(() => { since.current = Date.now(); setShown(true); }, step.ms);
    else if (step.kind === "wait-hide") timer.current = setTimeout(() => setShown(false), step.ms);
    return () => { if (timer.current) { clearTimeout(timer.current); timer.current = null; } };
  }, [on, shown, delay, minVisible]);
  return shown;
}

/** The failure shake of StateButton as a hook: translateX -6, 6, -4, 4, 0 at 55ms a step. A no-op with reduced motion. */
export function useShake(): { x: Animated.Value; run: () => void } {
  const x = useAnimatedValue(0);
  const still = useStill();
  const stillRef = useRef(still);
  useEffect(() => { stillRef.current = still; }, [still]);
  const run = useCallback(() => {
    if (stillRef.current) return;
    x.stopAnimation();
    x.setValue(0);
    Animated.sequence(shippingMotion.shakeOffsets.map(v =>
      Animated.timing(x, { toValue: v, duration: shippingMotion.shakeStep, easing: Easing.linear, useNativeDriver: native }))).start();
  }, [x]);
  return { x, run };
}
