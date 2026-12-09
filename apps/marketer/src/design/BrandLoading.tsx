import React, { useEffect, useState } from "react";
import { AppState, StyleSheet, View } from "react-native";
import Svg, { Rect } from "react-native-svg";
import Animated, { cancelAnimation, ReduceMotion, useAnimatedProps, useSharedValue, withRepeat, withTiming, Easing } from "react-native-reanimated";
import { LiveBrandMark } from "../live/BrandLogo";
import { AnimatedLogo } from "@naturecare/ui";
import { themedStyles, usePalette } from "./Theme";
import { Txt } from "./kit";
import { space } from "./tokens";
import { motionDuration, useReducedMotionSetting } from "./motion";

const Outline = Animated.createAnimatedComponent(Rect);
export function BrandLoading({ label = "جارٍ فتح NatureCare…", compact = false, size = 58, onHero = false, quiet = false }: {
  label?: string; compact?: boolean; size?: number; onHero?: boolean;
  /** Compact only: the traced mark alone, for a crowded row; the label is still spoken. */
  quiet?: boolean;
}) {
  const color = usePalette();
  const styles = useStyles();
  const reduced = useReducedMotionSetting();
  const [active, setActive] = useState(AppState.currentState === "active");
  const progress = useSharedValue(0);
  const frame = size + 22;
  const side = frame - 8;
  const corner = frame * 0.275;
  const perimeter = 4 * (side - 2 * corner) + 2 * Math.PI * corner;
  useEffect(() => {
    const listener = AppState.addEventListener("change", (state) => setActive(state === "active"));
    return () => listener.remove();
  }, []);
  useEffect(() => {
    cancelAnimation(progress);
    progress.set(0);
    if (!active || reduced) return;
    progress.set(withRepeat(withTiming(1, { duration: motionDuration.waiting, easing: Easing.linear,
      reduceMotion: ReduceMotion.System }), -1, false, undefined, ReduceMotion.System));
    return () => cancelAnimation(progress);
  }, [active, progress, reduced]);
  const traced = useAnimatedProps(() => ({ strokeDashoffset: -progress.get() * perimeter }));
  // The full-screen opening: the NatureCare emblem assembles (ring, flower, leaf) and hands over to the bag logo,
  // then waits calmly. Compact inline loaders keep the traced frame around the live (console-set) logo.
  if (!compact) return <View style={[styles.scene, onHero && styles.onHero]} accessible accessibilityRole="progressbar" accessibilityLabel={label} accessibilityState={{ busy: true }}>
    <AnimatedLogo size={size * 2} mode="wait" active={active} image={require("../../assets/marketer-mark.png")} label="شعار NatureCare للمسوّقات" />
    <Txt kind="body" tone={onHero ? "onHero" : "soft"}>{label}</Txt>
  </View>;
  return <View style={[styles.scene, compact && styles.compact, onHero && styles.onHero]} accessible accessibilityRole="progressbar" accessibilityLabel={label} accessibilityState={{ busy: true }}>
    <View style={{ width: frame, height: frame, alignItems: "center", justifyContent: "center" }}>
      <LiveBrandMark size={size} animated />
      <Svg width={frame} height={frame} style={StyleSheet.absoluteFill} aria-hidden>
        <Rect x={4} y={4} width={side} height={side} rx={corner} fill="none" stroke={onHero ? color.heroMuted : color.brandSoft} strokeWidth={1} />
        <Outline x={4} y={4} width={side} height={side} rx={corner} fill="none" stroke={onHero ? color.goldSoft : color.brand}
          strokeWidth={2} strokeDasharray={`${perimeter * 0.17} ${perimeter * 0.83}`} animatedProps={traced} />
      </Svg>
    </View>
    {!(compact && quiet) && <Txt kind={compact ? "caption" : "body"} tone={onHero ? "onHero" : "soft"} style={compact && styles.label}>{label}</Txt>}
  </View>;
}
const useStyles = themedStyles((color) => StyleSheet.create({
  scene: { flex: 1, alignItems: "center", justifyContent: "center", gap: space.lg, padding: space.xl, backgroundColor: color.ivory },
  compact: { flex: 0, flexDirection: "row-reverse", justifyContent: "flex-start", padding: 0, gap: space.sm },
  onHero: { backgroundColor: "transparent" },
  label: { flexShrink: 1 },
}));
