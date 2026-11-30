import React, { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Rect } from "react-native-svg";
import Animated, { ReduceMotion, useAnimatedProps, useSharedValue, withRepeat, withTiming, Easing } from "react-native-reanimated";
import { LiveBrandMark } from "../live/BrandLogo";
import { themedStyles, usePalette } from "./Theme";
import { Txt } from "./kit";
import { space } from "./tokens";

const Outline = Animated.createAnimatedComponent(Rect);
export function BrandLoading({ label = "جارٍ فتح NatureCare…" }: { label?: string }) {
  const color = usePalette();
  const styles = useStyles();
  const progress = useSharedValue(0);
  useEffect(() => {
    progress.set(withRepeat(withTiming(280, { duration: 1600, easing: Easing.linear,
      reduceMotion: ReduceMotion.System }), -1, false, undefined, ReduceMotion.System));
  }, [progress]);
  const traced = useAnimatedProps(() => ({ strokeDashoffset: -progress.get() }));
  return <View style={styles.scene} accessibilityRole="progressbar" accessibilityLabel={label}>
    <View style={styles.mark}>
      <LiveBrandMark size={58} />
      <Svg width={80} height={80} style={StyleSheet.absoluteFill} aria-hidden>
        <Outline x={4} y={4} width={72} height={72} rx={22} fill="none" stroke={color.brand}
          strokeWidth={2} strokeDasharray="46 234" animatedProps={traced} />
      </Svg>
    </View>
    <Txt tone="soft">{label}</Txt>
  </View>;
}
const useStyles = themedStyles((color) => StyleSheet.create({
  scene: { flex: 1, alignItems: "center", justifyContent: "center", gap: space.lg, padding: space.xl, backgroundColor: color.ivory },
  mark: { width: 80, height: 80, alignItems: "center", justifyContent: "center" },
}));
