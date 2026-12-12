import React, { useEffect, useId } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withTiming } from "react-native-reanimated";
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, RadialGradient, Stop } from "react-native-svg";
import { LockKeyhole } from "lucide-react-native";
import { formatQty } from "../../design/format";
import { EASE_OUT, ReduceMotion, useReducedMotionSetting } from "../../design/motion";
import { font } from "../../design/tokens";
import { useAppActive } from "../../design/icons/runtime";
import type { Winner } from "./wheelLeaders";

const gold = { shade: "#945015", middle: "#F6B63A", bright: "#FFF2AD", ink: "#4B2804", height: 78 };
const silver = { shade: "#486C83", middle: "#ACC9E1", bright: "#EBF9FF", ink: "#142F42", height: 59 };
const bronze = { shade: "#8F4133", middle: "#E69060", bright: "#FFCFAB", ink: "#411F13", height: 47 };
const shine = "#FFFFF6";
const star = "M50 24 54 32 63 33 56 40 58 49 50 45 42 49 44 40 37 33 46 32Z";

function PrizeCup({ rank, medal }: { rank: number; medal: typeof gold }) {
  const id = "prizeCup" + useId().replace(/[^a-z0-9]/gi, "");
  const coat = `url(#${id}coat)`;
  return <Svg width="100%" height={rank === 1 ? 92 : 70} viewBox="0 0 100 96">
    <Defs>
      <LinearGradient id={id + "coat"} x1="0%" x2="100%" y1="0%" y2="16%">
        <Stop offset="0" stopColor={medal.shade} /><Stop offset=".24" stopColor={medal.middle} />
        <Stop offset=".38" stopColor={medal.bright} /><Stop offset=".48" stopColor={shine} />
        <Stop offset=".61" stopColor={medal.bright} /><Stop offset=".8" stopColor={medal.middle} />
        <Stop offset="1" stopColor={medal.shade} />
      </LinearGradient>
      <RadialGradient id={id + "halo"} cx="50%" cy="50%" rx="50%" ry="50%">
        <Stop offset="0" stopColor={medal.middle} stopOpacity={.51} />
        <Stop offset="1" stopColor={medal.middle} stopOpacity={0} />
      </RadialGradient>
    </Defs>
    <Circle cx={50} cy={48} r={48} fill={`url(#${id}halo)`} />
    {rank === 1 ? <>
      {[false, true].map(mirror => <G key={String(mirror)} transform={mirror ? "translate(100 0) scale(-1 1)" : undefined}>
        <Path d="M28 24H12C12 45 24 52 39 51" stroke={medal.shade} strokeWidth={8} strokeLinejoin="round" fill="none" />
        <Path d="M28 23H12C12 44 24 51 39 50" stroke={coat} strokeWidth={5} strokeLinejoin="round" fill="none" />
        <Path d="M17 7L23 13M6 48L12 46M22 66L28 60" stroke={medal.middle} strokeWidth={2} strokeLinecap="round" />
      </G>)}
      <Path d="M45 55H55Q52 69 65 73H35Q48 69 45 55Z" fill={coat} stroke={medal.shade} />
      <Path d="M24 17H76Q75 60 50 60Q25 60 24 17Z" fill={coat} stroke={medal.middle} strokeWidth={2} />
      <Path d="M30 25Q32 41 39 47" stroke={shine} strokeWidth={2.4} strokeLinecap="round" fill="none" />
      <Path d="M23 14H77Q82 17 77 21H23Q18 17 23 14Z" fill={coat} stroke={medal.shade} />
      <Path d={star} transform="translate(5 5) scale(.9)" fill={medal.shade} stroke={medal.middle} strokeWidth={2} />
      <Path d="M35 73H65L69 83H31Z" fill="#093630" stroke={medal.bright} />
      <Path d="M31 82H69V86H31Z" fill={coat} />
    </> : <>
      <Path d="M32 47 18 87 31 81 39 93 52 54 61 93 70 81 83 87 68 47Z" fill={medal.shade} stroke={medal.middle} strokeWidth={2} />
      <Path d="M28 77 36 55M72 77 64 55" stroke={medal.bright} strokeWidth={3} />
      <Circle cx={50} cy={38} r={31} fill={coat} stroke={medal.bright} strokeWidth={2} />
      <Circle cx={50} cy={38} r={24} fill={medal.shade} stroke={medal.ink} />
      <Circle cx={50} cy={38} r={21} stroke={medal.bright} strokeDasharray="1.5 4" fill="none" />
      <Path d={star} fill={coat} stroke={medal.bright} strokeWidth={2} strokeLinejoin="round" />
    </>}
    {[[82, 10, 1], [15, 62, .7], [84, 55, .55], [33, 18, .68]].map(([x,y,z]) =>
      <Path key={x} d="M0-9Q1-1 7 0Q1 1 0 9Q-1 1-7 0Q-1-1 0-9Z" fill={shine} transform={`translate(${x} ${y}) scale(${z})`} />)}
  </Svg>;
}

function Step({ row }: { row: Winner }) {
  const medal = row.rank === 1 ? gold : row.rank === 2 ? silver : bronze;
  const name = row.name?.trim().split(/\s+/)[0];
  const grade = formatQty(row.grade);
  const reduced = useReducedMotionSetting();
  const active = useAppActive();
  const progress = useSharedValue(reduced || !active ? 1 : 0);
  useEffect(() => {
    if (!active || reduced) { progress.set(1); return; }
    if (progress.get() === 1) return;
    progress.set(withDelay(Math.max(0, 3 - row.rank) * 85,
      withTiming(1, { duration: 530, easing: EASE_OUT, reduceMotion: ReduceMotion.System })));
    return () => cancelAnimation(progress);
  }, [active, progress, reduced, row.rank]);
  const rise = useAnimatedStyle(() => ({
    opacity: 0.25 + .75 * progress.get(), transform: [{ translateY: 19 * (1 - progress.get()) }],
  }));
  const id = "tier" + useId().replace(/[^a-z0-9]/gi, "");
  return <Animated.View style={[styles.column, rise]} accessible accessibilityRole="text"
    accessibilityLabel={`المركز ${row.rank}، ${name || "مخفية"}، ${grade} درجة`}>
    <View style={styles.inner} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <PrizeCup rank={row.rank} medal={medal} />
      <View style={styles.nameLine}>
        {!name && <LockKeyhole size={13} color={medal.bright} />}
        <Text style={styles.name} maxFontSizeMultiplier={1.25} numberOfLines={1}>{name || "مخفية"}</Text>
      </View>
      <Text adjustsFontSizeToFit numberOfLines={1} maxFontSizeMultiplier={1.2}
        style={[styles.grade, {color:medal.bright}]}>{grade} درجة</Text>
      <View style={[styles.step, { height: medal.height }]}>
        <Svg width="100%" height="100%" viewBox="0 0 100 80" preserveAspectRatio="none" style={StyleSheet.absoluteFill}>
          <Defs>
            <LinearGradient id={id} x1="0%" y1="20%" x2="100%" y2="20%">
              <Stop offset="0" stopColor={medal.shade} /><Stop offset=".1" stopColor={medal.middle}/>
              <Stop offset=".42" stopColor={medal.bright} /><Stop offset=".75" stopColor={medal.middle} />
              <Stop offset="1" stopColor={medal.shade} />
            </LinearGradient>
          </Defs>
          <Path d="M1 8H99V74Q50 85 1 74Z" fill={`url(#${id})`} />
          <Ellipse cx={50} cy={8} rx={49} ry={7} fill={medal.bright} stroke={shine} />
          <Path d="M2 69Q50 79 98 69" fill="none" stroke={medal.bright} strokeWidth={2} opacity={.7} />
          {[false,true].map(flip => <G key={String(flip)} transform={flip ? "translate(100 0) scale(-1 1)" : undefined} fill={medal.ink} opacity={.56}>
            <Path d="M35 61Q18 49 25 30" fill="none" stroke={medal.ink} strokeWidth={1.5} />
            <Path d="M25 37Q19 29 28 24Q30 31 25 37M24 46Q15 42 16 35Q24 37 24 46M29 55Q20 55 18 48Q25 47 29 55M25 45Q25 36 32 35Q32 42 25 45M29 54Q26 45 33 43Q35 49 29 54" />
          </G>)}
        </Svg>
        <Text allowFontScaling={false} style={[styles.rank, {color:medal.ink, fontSize:row.rank === 1 ? 33 : 24}]}>{row.rank}</Text>
      </View>
    </View>
  </Animated.View>;
}

export function WheelPodium({ rows }: { rows: Winner[] }) {
  if (!rows.length) return null;
  // Order controls position alone. A tie gets identical material, height and arrival.
  const podium = rows.length === 3 ? [rows[1], rows[0], rows[2]] : rows.slice(0, 3);
  return <View testID="wheel-podium" style={styles.podium}>
    {podium.map((row, i) => <Step key={i} row={row} />)}
  </View>;
}

const styles = StyleSheet.create({
  podium: { flexDirection: "row", justifyContent: "center", alignItems: "flex-end", width: "100%", maxWidth: 440, alignSelf: "center", paddingTop: 6, paddingBottom: 5 },
  column: { flex: 1, minWidth: 0, maxWidth: 145 },
  inner: { width: "100%", alignItems: "center" },
  nameLine: { flexDirection: "row-reverse", alignItems: "center", gap: 4, paddingHorizontal: 3 },
  name: { flexShrink: 1, fontFamily: font.bold, color: shine, textAlign: "center", writingDirection: "rtl", fontSize: 15, lineHeight: 24 },
  grade: { maxWidth: "100%", textAlign: "center", writingDirection: "rtl", fontFamily: font.bold, fontSize: 13, lineHeight: 22, marginBottom: 6 },
  step: { alignItems: "center", justifyContent: "center", width: "100%", paddingTop: 5 },
  rank: { fontFamily: font.bold, textAlign: "center", includeFontPadding: false },
});
