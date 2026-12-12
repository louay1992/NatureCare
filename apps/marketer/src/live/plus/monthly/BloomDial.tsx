import React, { useEffect, useId, useMemo } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Check, MapPin, Package, ReceiptText, ShoppingBag, Ticket } from "lucide-react-native";
import { FLOWER_PIECES, FLOWER_PIECE_CENTRES, FLOWER_RELIEF } from "@naturecare/ui";
import { LinearGradient as Foil } from "expo-linear-gradient";
import { GestureDetector, useExclusiveGestures, usePanGesture, useTapGesture } from "react-native-gesture-handler";
import Animated, { interpolateColor, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import Svg, { Circle, Defs, G, LinearGradient, Path, RadialGradient, Stop } from "react-native-svg";
import { Txt } from "../../../design/kit";
import { EASE_OUT, ReduceMotion } from "../../../design/motion";
import { usePalette } from "../../../design/Theme";
import { color, font, radius, shadow } from "../../../design/tokens";
import type { MonthlyActivity, MonthlyTask } from "./api";

// The logo has three interleaved sets of eight leaves. Sort by bearing, putting
// leaves on a seam with the preceding sector, then divide as evenly as possible.
const clockwise = FLOWER_PIECE_CENTRES.map(([x, y], i) => ({
  i, angle: (Math.atan2(x - 500, 500 - y) * 180 / Math.PI + 356) % 360,
})).sort((a, b) => a.angle - b.angle);
const petalRank = FLOWER_PIECES.map((_, i) => clockwise.findIndex(petal => petal.i === i));

/** Zero-based station, starting on the right and travelling counter-clockwise. */
export function petalStation(pieceIndex: number, stepCount: number) {
  const sector = Math.floor((petalRank[pieceIndex] + 0.5) * stepCount / petalRank.length);
  return stepCount > 0 ? (stepCount - sector) % stepCount : 0;
}

const point = (angle: number, r: number) => {
  const a = angle * Math.PI / 180;
  return [160 + Math.sin(a) * r, 160 - Math.cos(a) * r];
};
function arc(angle: number, span: number) {
  const edge = span / 2 - 4;
  return "M" + point(angle - edge, 119) + "A119 119 0 " + Number(edge > 90) + " 1 " + point(angle + edge, 119);
}
const marks = Array.from({ length: 88 }, (_, i) => {
  const a = i * 360 / 88;
  return "M" + point(a, i % 11 ? 128 : 123) + "L" + point(a, 133);
});
const major = marks.filter((_, i) => i % 11 === 0).join("");
const minor = marks.filter((_, i) => i % 11 !== 0).join("");
const box = "-8 -8 336 336";
const icons = { orders: ShoppingBag, offers: Ticket, product: Package, product_province: Package, value: ReceiptText, province: MapPin };
const mix = (a: string, b: string, amount: number) => interpolateColor(amount, [0, 1], [a, b], "RGB", { gamma: 1 });

export function useBloomTones() {
  const c = usePalette();
  return useMemo(() => ({
    deep: mix(c.heroFrom, c.info, 0.15),
    base: mix(c.heroTo, c.info, 0.2),
    glow: mix(color.success, c.heroTo, 0.25),
    metal: mix(color.gold, color.goldSoft, 0.2),
    light: color.warningSoft,
    jade: mix(FLOWER_RELIEF.crest, c.onHero, 0.17),
  }), [c]);
}

type DialProps = {
  activity: MonthlyActivity;
  label: string;
  size: number;
  reduced: boolean;
  onDetails: () => void;
  disclosure: string;
  choice?: 0 | 1;
  onChoice?: (choice: 0 | 1) => void;
  onNotch?: () => void;
};

// The drag only previews a route. The separate confirmation button is always
// required to open it. Vertical movement belongs to the surrounding ScrollView.
function useRouteDial(choice: 0 | 1 | undefined, reduced: boolean, onChoice: DialProps["onChoice"], onNotch: DialProps["onNotch"]) {
  const enabled = choice != null && !!onChoice;
  const target = choice === 1 ? -1 : 1;
  const turn = useSharedValue(target);
  const notch = useSharedValue(0);
  useEffect(() => {
    turn.set(reduced ? target : withTiming(target, { duration: 230, easing: EASE_OUT, reduceMotion: ReduceMotion.System }));
  }, [target, reduced, turn]);
  const pan = usePanGesture({
    enabled, activeOffsetX: [-10, 10], failOffsetY: [-10, 10], maxPointers: 1,
    onActivate: () => { "worklet"; notch.set(0); },
    onUpdate: event => {
      "worklet";
      const dx = event.translationX;
      const slot = Math.max(-6, Math.min(6, Math.trunc(dx / 16)));
      if (slot !== notch.get()) {
        notch.set(slot);
        if (onNotch) scheduleOnRN(onNotch);
      }
      if (!reduced) turn.set(Math.max(-1.32, Math.min(1.32, target + dx / 44)));
    },
    onDeactivate: event => {
      "worklet";
      const select = !event.canceled && Math.abs(event.translationX) >= 20 && Math.abs(event.translationX) > Math.abs(event.translationY);
      const result = select ? (event.translationX > 0 ? 1 : -1) : target;
      turn.set(reduced ? result : withTiming(result, { duration: 200, easing: EASE_OUT, reduceMotion: ReduceMotion.System }));
      if (result !== target && onChoice) scheduleOnRN(onChoice, result === 1 ? 0 : 1);
    },
  });
  const tap = useTapGesture({
    enabled, maxDistance: 10,
    onActivate: () => {
      "worklet";
      if (onChoice) scheduleOnRN(onChoice, choice === 0 ? 1 : 0);
    },
  });
  const gesture = useExclusiveGestures(pan, tap);
  return { gesture, turn };
}

function Rotor({ choice, size, dense, metric, turn }: {
  choice?: 0 | 1; size: number; dense: boolean; metric?: MonthlyTask["metric"]; turn: ReturnType<typeof useRouteDial>["turn"];
}) {
  const t = useBloomTones();
  const Icon = icons[metric ?? "orders"];
  const scale = size / 336;
  const dialStyle = useAnimatedStyle(() => ({ transform: [{ rotate: (choice == null ? 0 : turn.get() * 36) + "deg" }] }));
  const pointer = useAnimatedStyle(() => ({ transform: [{ rotate: turn.get() * (dense ? 10 : 25) + "deg" }] }));
  return <>
    <Animated.View style={[StyleSheet.absoluteFill, dialStyle]}>
      <Svg width={size} height={size} viewBox={box}>
        <Path d={minor} stroke={t.light} strokeWidth={0.9} opacity={0.58} />
        <Path d={major} stroke={t.light} strokeWidth={2.5} />
        {choice != null && <Path d="M160 26l5 5-5 5-5-5z M160 284l5 5-5 5-5-5z M36 160l-5 5-5-5 5-5z M294 160l-5 5-5-5 5-5z" fill={t.light} />}
      </Svg>
    </Animated.View>
    {choice != null && <>
      <Animated.View style={[StyleSheet.absoluteFill, pointer]}>
        <Svg width={size} height={size} viewBox={box}>
          <Path d="M146 5Q160 0 174 5L160 32Z" fill={t.metal} stroke={t.light} strokeWidth={1.3} />
          <Circle cx="160" cy="10" r="3" fill={t.deep} />
        </Svg>
      </Animated.View>
      <View style={[StyleSheet.absoluteFill, s.center]}>
        <View style={[s.center, shadow.knob, { width: 68 * scale, height: 68 * scale, borderColor: t.metal, borderWidth: 5 * scale, backgroundColor: t.deep }]}>
          <Icon color={t.light} size={34 * scale} strokeWidth={2.1} />
        </View>
      </View>
    </>}
  </>;
}

export const BloomDial = React.memo(function BloomDial({
  activity, label, size, reduced, onDetails, disclosure, choice, onChoice, onNotch,
}: DialProps) {
  const c = usePalette();
  const t = useBloomTones();
  const id = "bloom" + useId().replace(/\W/g, "");
  const url = (suffix: string) => "url(#" + id + suffix + ")";
  const { steps, status, next } = activity;
  const n = Math.max(steps.length, 1);
  const stations = steps.map((step, index) => {
    const angle = n === 1 ? 0 : (0.5 - index) * 360 / n;
    const [x, y] = point(angle, 141);
    const done = step.state === "done";
    const active = !done && (status === "scratch" ? next?.position === step.position :
      status === "ready" ? step.position === 1 : step.state === "current");
    return { position: step.position, angle, x, y, done, active };
  });
  const { gesture, turn } = useRouteDial(choice, reduced, onChoice, onNotch);
  const unit = size / 336;
  const dial = <View style={{ width: size, height: size }} pointerEvents="none" aria-hidden>
    <Svg viewBox={box} width={size} height={size}>
      <Defs>
        <LinearGradient id={id + "foil"} x1="0%" y1="0%" x2="95%" y2="100%">
          <Stop offset="0" stopColor={t.metal} /><Stop offset="0.24" stopColor={c.onHero} />
          <Stop offset="0.5" stopColor={color.gold} /><Stop offset="0.75" stopColor={t.light} />
          <Stop offset="1" stopColor={t.metal} />
        </LinearGradient>
        <LinearGradient id={id + "jade"} x1="0%" y1="0%" x2="80%" y2="100%">
          <Stop offset="0" stopColor={t.jade} /><Stop offset="0.48" stopColor={FLOWER_RELIEF.crest} />
          <Stop offset="1" stopColor={FLOWER_RELIEF.edge} />
        </LinearGradient>
        <LinearGradient id={id + "bud"} x1="0%" y1="0%" x2="80%" y2="100%">
          <Stop offset="0" stopColor={c.heroMuted} stopOpacity={0.29} />
          <Stop offset="0.63" stopColor={c.heroMuted} stopOpacity={0.1} />
          <Stop offset="1" stopColor={t.deep} stopOpacity={0.64} />
        </LinearGradient>
        <RadialGradient id={id + "pool"} cx="35%" cy="20%" r="80%">
          <Stop offset="0" stopColor={t.glow} /><Stop offset="0.86" stopColor={t.base} />
          <Stop offset="1" stopColor={t.deep} />
        </RadialGradient>
      </Defs>
      <Circle cx="160" cy="164" r="144" fill={c.heroFrom} opacity={0.6} />
      <Circle cx="160" cy="160" r="143" fill={t.deep} stroke={url("foil")} strokeWidth={1.6} />
      <Circle cx="160" cy="160" r="137" fill="none" stroke={t.metal} opacity={0.65} />
      <Circle cx="160" cy="160" r="112" fill={url("pool")} stroke={url("foil")} strokeWidth={2.4} />
      <Circle cx="160" cy="160" r="106" fill="none" stroke={t.jade} opacity={0.28} />
      {stations.map(({ position, angle, done, active }) => <Path key={position} d={arc(angle, 360 / n)}
        stroke={done ? t.jade : active ? url("foil") : c.heroMuted} opacity={done || active ? 1 : 0.27}
        strokeWidth={6} strokeLinecap="round" fill="none" />)}
      <G transform="translate(67 67) scale(0.186)">
        {FLOWER_PIECES.map((path, i) => {
          const station = stations[petalStation(i, n)];
          return <Path key={i} d={path} fill={url(station?.done ? "jade" : station?.active ? "foil" : "bud")}
            stroke={station?.done ? t.jade : t.light} strokeWidth={3.5} strokeLinejoin="round"
            strokeOpacity={station?.done || station?.active ? 0.92 : 0.23} />;
        })}
      </G>
    </Svg>
    <Rotor choice={choice} dense={n >= 5} size={size} turn={turn}
      metric={choice === 1 ? next?.alternative?.metric : next?.metric} />
    {stations.map(({ x, y, position, active, done }) => {
      const diameter = 48 * unit;
      return <Foil key={position} colors={active ? [c.onHero, t.metal, t.light] : done ? [t.jade, FLOWER_RELIEF.crest] : [t.base, t.deep]}
        start={{ x: 0, y: 0 }} end={{ x: 1, y: 0.85 }}
        style={[s.badge, { borderColor: t.deep, width: diameter, height: diameter,
          top: (y - 16) * unit, left: (x - 16) * unit, borderWidth: 3 * unit }]}>
        <View style={[s.center, { width: 39 * unit, height: 39 * unit, borderColor: done || active ? t.deep : t.metal, borderWidth: unit }]}>
          {done ? <Check size={26 * unit} color={t.deep} strokeWidth={3.4} /> :
            <Txt kind="caption" allowFontScaling={false} style={[s.digit, { color: active ? t.deep : c.onHero,
              fontSize: Math.max(12, Math.round(23 * unit)), lineHeight: Math.max(16, Math.round(34 * unit)) }]}>{position}</Txt>}
        </View>
      </Foil>;
    })}
  </View>;
  if (choice != null) return <GestureDetector gesture={gesture} touchAction="pan-y" userSelect="none">
    <View collapsable={false} testID="monthly-journey" style={s.dial} accessible accessibilityRole="image"
      accessibilityLabel={label}>{dial}</View>
  </GestureDetector>;
  return <Pressable testID="monthly-journey" accessibilityRole="button" accessibilityLabel={label}
    accessibilityHint={disclosure} onPress={onDetails}
    style={({ pressed }) => [s.dial, pressed && s.pressed]}>{dial}</Pressable>;
});

const s = StyleSheet.create({
  dial: { alignSelf: "center", borderRadius: radius.pill },
  pressed: { opacity: 0.82 },
  center: { alignItems: "center", justifyContent: "center", borderRadius: radius.pill },
  badge: { position: "absolute", alignItems: "center", justifyContent: "center", borderRadius: radius.pill, ...shadow.knob },
  digit: { writingDirection: "ltr", textAlign: "center", fontFamily: font.bold, includeFontPadding: false },
});
