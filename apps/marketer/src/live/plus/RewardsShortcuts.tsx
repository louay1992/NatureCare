import React, { useEffect, useId } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, { cancelAnimation, interpolate, useAnimatedStyle, useSharedValue, withDelay, withTiming } from "react-native-reanimated";
import Svg, { Circle, Defs, Ellipse, LinearGradient, Path, RadialGradient, Stop } from "react-native-svg";
import { formatQty, pointsCount } from "../../design/format";
import { Txt } from "../../design/kit";
import { EASE_OUT, ReduceMotion, useReducedMotionSetting } from "../../design/motion";
import { themedStyles, usePalette } from "../../design/Theme";
import { font, space, touch } from "../../design/tokens";
import { rtlRow } from "../storefront/controls";

const MARK_SIZE = 54;
const WHEEL_WEDGES = [
  "M27 27 L27 11 A16 16 0 0 1 40.856 19 Z",
  "M27 27 L40.856 19 A16 16 0 0 1 40.856 35 Z",
  "M27 27 L40.856 35 A16 16 0 0 1 27 43 Z",
  "M27 27 L27 43 A16 16 0 0 1 13.144 35 Z",
  "M27 27 L13.144 35 A16 16 0 0 1 13.144 19 Z",
  "M27 27 L13.144 19 A16 16 0 0 1 27 11 Z",
] as const;

type Shortcut = "wheel" | "level" | "points";
type Props = {
  available: number;
  levelName?: string | null;
  levelSelected?: boolean;
  wheelSpins?: number;
  wheelActive?: boolean;
  onWheel: () => void;
  onLevel: () => void;
  onPoints: () => void;
};

export function RewardsShortcuts({ available, levelName, levelSelected = false, wheelSpins, wheelActive, onWheel, onLevel, onPoints }: Props) {
  const s = useStyles();
  const points = pointsCount(available);
  const wheelDetail = !wheelActive ? "عرض القرص" : !wheelSpins ? "لا دورات متاحة" : wheelSpins === 1 ? "دورة متاحة"
    : wheelSpins === 2 ? "دورتان متاحتان" : `${formatQty(wheelSpins)} دورات متاحة`;
  return (
    <View style={s.row} testID="rewards-shortcuts">
      <ShortcutButton kind="wheel" title="قرص الجوائز" detail={wheelDetail} hint="يعرض حالة قرص الجوائز" onPress={onWheel} />
      <View accessibilityRole="tablist" accessibilityLabel="المستوى" style={s.levelTab}>
        <ShortcutButton kind="level" title="مستواي" detail={levelName || "عرض المستوى"} label="مستواي" selected={levelSelected}
          hint={levelName ? `${levelName}، يفتح تفاصيل مستواكِ` : "يفتح تفاصيل مستواكِ"} onPress={onLevel} />
      </View>
      <ShortcutButton kind="points" title="رصيد النقاط" detail={points} label={`نقاطكِ المتاحة للاستبدال ${points}`}
        hint="يفتح تفاصيل نقاط الاستبدال" onPress={onPoints} />
    </View>
  );
}

function ShortcutButton({ kind, title, detail, hint, label = `${title}، ${detail}`, selected, onPress }: {
  kind: Shortcut; title: string; detail: string; hint: string; label?: string; selected?: boolean; onPress: () => void;
}) {
  const s = useStyles();
  return (
    <Pressable testID={`rewards-shortcut-${kind}`} accessibilityRole={kind === "level" ? "tab" : "button"}
      accessibilityLabel={label} accessibilityHint={hint} accessibilityState={selected === undefined ? undefined : { selected }} aria-selected={selected}
      onPress={onPress} style={({ pressed }) => [s.button, selected && s.selected, pressed && s.pressed]}>
      <ShortcutMark kind={kind} />
      <Txt kind="small" tone="brand" style={s.label}>{title}</Txt>
      <Txt kind="caption" tone="soft" numeric={kind === "points"} style={s.detail}>{detail}</Txt>
    </Pressable>
  );
}

function ShortcutMark({ kind }: { kind: Shortcut }) {
  const c = usePalette();
  const s = useStyles();
  const id = `rewards${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const reduced = useReducedMotionSetting();
  const phase = useSharedValue(0);
  useEffect(() => {
    phase.set(0);
    if (!reduced) {
      const delay = { wheel: 90, level: 175, points: 255 }[kind];
      phase.set(withDelay(delay, withTiming(1, { duration: kind === "wheel" ? 820 : 640, easing: EASE_OUT, reduceMotion: ReduceMotion.System }), ReduceMotion.System));
    }
    return () => cancelAnimation(phase);
  }, [kind, phase, reduced]);

  const motion = useAnimatedStyle(() => {
    const p = phase.get();
    const bump = Math.sin(Math.PI * p);
    return { transform: [
      { translateY: kind === "level" ? -4 * bump : 0 },
      { rotate: `${kind === "wheel" ? 360 * p : (kind === "level" ? -9 : 15) * bump}deg` },
      { scale: kind === "level" ? 1 + 0.075 * bump : 1 },
      { scaleX: kind === "points" ? 1 - 0.12 * bump : 1 },
    ] };
  }, [kind]);
  const glint = useAnimatedStyle(() => {
    const p = phase.get();
    return { opacity: interpolate(p, [0, 0.26, 0.43, 0.7, 1], [0, 0, 1, 0, 0]) };
  });
  const wheelFills = [c.gold, c.brand, c.goldSoft, c.heroTo, c.gold, c.brand];
  const spriteSize = { width: MARK_SIZE, height: MARK_SIZE, viewBox: "0 0 54 54" } as const;

  return (
    <View aria-hidden importantForAccessibility="no-hide-descendants" pointerEvents="none" style={s.mark}>
      <Svg {...spriteSize}>
        <Defs>
          <RadialGradient id={`${id}bed`} cx="34%" cy="21%" rx="80%" ry="80%">
            <Stop offset="0" stopColor={c.surface} />
            <Stop offset="1" stopColor={kind === "points" ? c.goldSoft : c.brandSoft} />
          </RadialGradient>
        </Defs>
        <Circle cx={27} cy={27} r={26} fill={`url(#${id}bed)`} stroke={c.line} />
        <Ellipse cx={27} cy={43} rx={15} ry={3.5} fill={c.ink} opacity={0.14} />
      </Svg>
      <Animated.View style={[StyleSheet.absoluteFill, motion]}>
        <Svg {...spriteSize}>
          <Defs>
            <LinearGradient id={`${id}face`} x1="5%" y1="2%" x2="88%" y2="100%">
              <Stop offset="0" stopColor={kind === "points" ? c.goldSoft : c.brand} />
              <Stop offset="0.55" stopColor={kind === "points" ? c.gold : c.heroTo} />
              <Stop offset="1" stopColor={kind === "points" ? c.goldInk : c.heroFrom} />
            </LinearGradient>
          </Defs>
          {kind === "wheel" ? <>
            {WHEEL_WEDGES.map((d, index) => <Path key={d} d={d} fill={wheelFills[index]} stroke={c.goldSoft} strokeWidth={0.75} />)}
            <Circle cx={27} cy={27} r={16.6} stroke={c.goldInk} strokeWidth={1.4} fill="none" />
            <Circle cx={27} cy={27} r={15.9} stroke={c.gold} strokeWidth={0.8} fill="none" />
            <Circle cx={27} cy={27} r={4.25} fill={c.goldSoft} stroke={c.goldInk} />
          </> : kind === "level" ? <>
            <Circle cx={27} cy={29.5} r={14.5} fill={c.heroFrom} />
            <Circle cx={27} cy={26} r={14.5} fill={`url(#${id}face)`} stroke={c.brand} />
            <Circle cx={27} cy={26} r={11.5} fill="none" stroke={c.brandSoft} strokeOpacity={0.75} />
            <Path d="M26.9 34 v-8 M26.9 30 C19.8 30 18.5 26.4 19 24.7 C22.2 24.6 25.9 26.3 26.9 29.7 M26.9 27 C26.7 22.4 30.1 19.2 34.1 18.8 C34.4 22.6 31.7 26.2 26.9 27" fill={c.heroMuted} stroke={c.heroMuted} strokeWidth={0.9} strokeLinecap="round" />
          </> : <>
            <Ellipse cx={27} cy={29} rx={13.5} ry={15} rotation={16} originX={27} originY={27} fill={c.goldInk} />
            <Ellipse cx={27} cy={26} rx={13.5} ry={15} rotation={16} originX={27} originY={27} fill={`url(#${id}face)`} stroke={c.goldInk} />
            <Ellipse cx={27} cy={26} rx={10.25} ry={11.75} rotation={16} originX={27} originY={27} stroke={c.goldSoft} fill="none" />
            <Path d="M27 19.5l2 4.5 4.7.5-3.5 3.2 1 4.8-4.2-2.4-4.2 2.4 1-4.8-3.5-3.2 4.7-.5Z" fill={c.goldSoft} stroke={c.goldInk} strokeWidth={0.85} strokeLinejoin="round" />
          </>}
        </Svg>
      </Animated.View>
      {kind === "wheel" && <View style={StyleSheet.absoluteFill}>
        <Svg {...spriteSize}><Path d="M22 8 h10 l-5 9 Z" fill={c.goldSoft} stroke={c.goldInk} strokeLinejoin="round" /></Svg>
      </View>}
      {kind === "points" && <Animated.View style={[StyleSheet.absoluteFill, glint]}>
        <Svg {...spriteSize}><Path d="M39 10q0 5 5 5-5 0-5 5 0-5-5-5 5 0 5-5Z" fill={c.surface} stroke={c.gold} strokeWidth={0.55} /></Svg>
      </Animated.View>}
    </View>
  );
}

const useStyles = themedStyles((c, corners) => StyleSheet.create({
  row: { ...rtlRow, alignItems: "stretch", gap: space.xs },
  levelTab: { flex: 1, minWidth: touch },
  button: { flex: 1, minWidth: touch, minHeight: touch, alignItems: "center", borderRadius: corners.md, gap: space.xs,
    paddingHorizontal: space.xs, paddingVertical: space.sm },
  selected: { backgroundColor: c.brandSoft },
  pressed: { backgroundColor: c.brandSoft, opacity: 0.86 },
  mark: { width: MARK_SIZE, height: MARK_SIZE },
  label: { fontFamily: font.bold, textAlign: "center" },
  detail: { textAlign: "center" },
}));
