// «حوافز التوصيل»: the captain's monthly tier as a medal (bronze, silver, gold, platinum), and the four-step ladder that
// shows where the month stands. The colour is never the only sign: every medal carries its tier's letter and name, and
// the ladder writes each threshold.
//
// Motion (development plan §8; the celebration is rare, once per tier per month):
//  - `play`: the medal drops in on its ribbon (translateY -18 → 0 and scale 0.86 → 1 on a gentle spring), its rays turn a
//    quarter turn once while fading in (900ms ease-out), then one light sweep crosses the disc (700ms) and stops. Nothing loops.
//  - without `play` (the screen's header) the medal is drawn at rest; a tier change crossfades in 180ms.
//  - reduced motion (app or system): drawn at rest, no rays turning, no sweep.
// The ladder fills its bar from the right (RTL) towards the next threshold in 360ms ease-out from where it stood.
import React, { useEffect, useRef } from "react";
import { Animated, View, type StyleProp, type ViewStyle } from "react-native";
import Svg, { Circle, Defs, G, LinearGradient, Path, Stop, Text as SvgText } from "react-native-svg";
import { ease, native } from "./motion";
import { T, rtlRow } from "./internal";
import { useReduceMotion, useUITheme } from "./theme";

export type MedalTier = "bronze" | "silver" | "gold" | "platinum";
export const medalColors: Record<MedalTier, { face: string; deep: string; light: string; letter: string; name: string }> = {
  bronze: { face: "#B87333", deep: "#7A4A1F", light: "#E2A877", letter: "ب", name: "البرونزية" },
  silver: { face: "#A3ADB7", deep: "#5E6872", light: "#E4E9EE", letter: "ف", name: "الفضية" },
  gold: { face: "#D4A72C", deep: "#8C6A12", light: "#F4DC8A", letter: "ذ", name: "الذهبية" },
  platinum: { face: "#7FB3C2", deep: "#2F6675", light: "#D3EBF1", letter: "ل", name: "البلاتينية" },
};
export const medalTiming = { drop: { stiffness: 160, damping: 18, mass: 1 }, rays: 900, sweep: 700, sweepAfter: 360, swap: 180 } as const;

const rays = Array.from({ length: 12 }, (_, i) => {
  const a = (i * Math.PI) / 6, r1 = 34, r2 = 47;
  return `M${50 + r1 * Math.cos(a)} ${54 + r1 * Math.sin(a)}L${50 + r2 * Math.cos(a - 0.08)} ${54 + r2 * Math.sin(a - 0.08)}L${50 + r2 * Math.cos(a + 0.08)} ${54 + r2 * Math.sin(a + 0.08)}Z`;
}).join("");

export function IncentiveMedal({ tier, size = 96, play = false, muted = false, label, style, testID }: {
  /** null draws an empty outline: no tier yet this month. */
  tier: MedalTier | null;
  size?: number;
  /** Runs the arrival once when it turns true (the celebration window passes `entered`). */
  play?: boolean;
  /** A tier not reached yet on the ladder: drawn faded. */
  muted?: boolean;
  label?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const drop = useRef(new Animated.Value(play && !reduced ? 0 : 1)).current;
  const glow = useRef(new Animated.Value(play && !reduced ? 0 : 1)).current;
  const sweep = useRef(new Animated.Value(0)).current;
  const swap = useRef(new Animated.Value(1)).current;
  const shown = useRef(tier);

  useEffect(() => {
    if (!play || reduced) { drop.setValue(1); glow.setValue(1); return; }
    drop.setValue(0); glow.setValue(0); sweep.setValue(0);
    const run = Animated.parallel([
      Animated.spring(drop, { toValue: 1, ...medalTiming.drop, useNativeDriver: native }),
      Animated.timing(glow, { toValue: 1, duration: medalTiming.rays, easing: ease.out, useNativeDriver: native }),
      Animated.sequence([Animated.delay(medalTiming.sweepAfter), Animated.timing(sweep, { toValue: 1, duration: medalTiming.sweep, easing: ease.inOut, useNativeDriver: native })]),
    ]);
    run.start();
    return () => run.stop();
  }, [play, reduced, drop, glow, sweep]);

  useEffect(() => {
    if (shown.current === tier) return;
    shown.current = tier;
    if (reduced) return;
    swap.setValue(0.4);
    Animated.timing(swap, { toValue: 1, duration: medalTiming.swap, easing: ease.out, useNativeDriver: native }).start();
  }, [tier, reduced, swap]);

  const c = tier ? medalColors[tier] : null;
  const id = `m${tier ?? "none"}`;
  const translateY = drop.interpolate({ inputRange: [0, 1], outputRange: [-18, 0] });
  const scale = drop.interpolate({ inputRange: [0, 1], outputRange: [0.86, 1] });
  const rotate = glow.interpolate({ inputRange: [0, 1], outputRange: ["-90deg", "0deg"] });
  const sweepX = sweep.interpolate({ inputRange: [0, 1], outputRange: [-size * 0.7, size * 0.7] });
  const sweepOpacity = sweep.interpolate({ inputRange: [0, 0.2, 0.8, 1], outputRange: [0, 0.55, 0.55, 0] });

  return (
    <View testID={testID} accessible={!!label} accessibilityRole={label ? "image" : undefined} accessibilityLabel={label}
      importantForAccessibility={label ? "yes" : "no-hide-descendants"} style={[{ width: size, height: size * 1.12, alignItems: "center" }, style]}>
      {c && !muted && (
        <Animated.View pointerEvents="none" style={{ position: "absolute", top: size * 0.12, width: size, height: size, opacity: glow, transform: [{ rotate }] }}>
          <Svg width={size} height={size} viewBox="0 8 100 92"><Path d={rays} fill={c.light} opacity={0.75} /></Svg>
        </Animated.View>
      )}
      <Animated.View style={{ width: size, height: size * 1.12, opacity: muted ? 0.38 : swap, transform: [{ translateY }, { scale }] }}>
        <Svg width={size} height={size * 1.12} viewBox="0 0 100 112">
          <Defs>
            <LinearGradient id={id} x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor={c?.light ?? theme.surfaceAlt} />
              <Stop offset="0.55" stopColor={c?.face ?? theme.surfaceAlt} />
              <Stop offset="1" stopColor={c?.deep ?? theme.line} />
            </LinearGradient>
          </Defs>
          {/* the ribbon: two tails in the brand colour, the identity stays NatureCare's */}
          <Path d="M36 4 L50 30 L42 36 L28 10 Z" fill={c ? theme.brand : theme.line} />
          <Path d="M64 4 L50 30 L58 36 L72 10 Z" fill={c ? theme.brandFill ?? theme.brand : theme.line} opacity={0.85} />
          <G>
            <Circle cx={50} cy={66} r={32} fill={c ? `url(#${id})` : "none"} stroke={c?.deep ?? theme.line} strokeWidth={c ? 2.5 : 2} strokeDasharray={c ? undefined : "5 4"} />
            <Circle cx={50} cy={66} r={24} fill="none" stroke={c?.light ?? theme.line} strokeWidth={1.5} opacity={c ? 0.9 : 0.6} />
            <SvgText x={50} y={76} fontSize={28} fontWeight="bold" fill={c?.deep ?? theme.inkSoft} textAnchor="middle" fontFamily={theme.font.bold}>
              {c ? c.letter : "؟"}
            </SvgText>
          </G>
        </Svg>
        {c && play && !reduced && (
          <Animated.View pointerEvents="none" style={{ position: "absolute", left: size * 0.18, top: size * 0.3, width: size * 0.64, height: size * 0.64,
            borderRadius: size, overflow: "hidden" }}>
            <Animated.View style={{ position: "absolute", top: -size * 0.2, width: size * 0.18, height: size, backgroundColor: "#FFFFFF",
              opacity: sweepOpacity, transform: [{ translateX: sweepX }, { rotate: "20deg" }] }} />
          </Animated.View>
        )}
      </Animated.View>
    </View>
  );
}

/** A threshold as written by the administration: «80%», «87.5%». */
const pct = (min: number) => { const v = Math.round(min * 1000) / 10; return (Number.isInteger(v) ? String(v) : v.toFixed(1)) + "%"; };

/** The four tiers on one track: each with its medal, name, threshold, value per order and one-time bonus; the reached
 *  ones lit. The track starts at or below 75%, ten points under the first tier when the administration sets it lower. */
export function TierLadder({ tiers, current, ratio, values, bonuses, hidden, style, testID }: {
  tiers: { key: MedalTier; name: string; min: number }[];
  current: MedalTier | null;
  /** The cycle's ratio (0…1, before rounding) to place the marker; null with no counted orders. */
  ratio: number | null;
  /** What each tier pays per order, already written by the app (or masked). */
  values?: Partial<Record<MedalTier, string>>;
  /** Each tier's one-time bonus on reaching it, already written by the app; a tier without one is left out. */
  bonuses?: Partial<Record<MedalTier, string>>;
  hidden?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const reachedRank = current ? tiers.findIndex((t) => t.key === current) : -1;
  const first = tiers.length ? Math.min(...tiers.map((t) => t.min)) : 0.8;
  const lo = Math.max(0, Math.min(0.75, Math.floor((first - 0.1) * 10 + 1e-9) / 10)), span = 1 - lo;
  const target = ratio === null ? 0 : Math.max(0, Math.min(1, (ratio - lo) / span));
  const fill = useRef(new Animated.Value(target)).current;
  useEffect(() => {
    if (reduced) { fill.setValue(target); return; }
    Animated.timing(fill, { toValue: target, duration: 360, easing: ease.out, useNativeDriver: false }).start();
  }, [target, reduced, fill]);
  const width = fill.interpolate({ inputRange: [0, 1], outputRange: ["0%", "100%"] });
  return (
    <View testID={testID} style={[{ gap: 10 }, style]}>
      <View style={{ height: 8, borderRadius: 8, backgroundColor: theme.surfaceAlt, overflow: "hidden", borderWidth: 1, borderColor: theme.frame ?? theme.line }}
        accessibilityRole="progressbar" accessibilityValue={ratio === null ? undefined : { min: 0, max: 100, now: Math.floor(ratio * 1000) / 10 }}
        accessibilityLabel="نسبة التسليم على سلّم الباقات">
        <Animated.View style={{ position: "absolute", right: 0, top: 0, bottom: 0, width, backgroundColor: theme.brandFill ?? theme.brand, borderRadius: 8 }} />
        {tiers.map((t) => (
          <View key={t.key} style={{ position: "absolute", top: 0, bottom: 0, width: 2, backgroundColor: theme.surface, right: `${((t.min - lo) / span) * 100}%` }} />
        ))}
      </View>
      <View style={[rtlRow, { gap: 6, alignItems: "stretch" }]}>
        {tiers.map((t, i) => {
          const reached = i <= reachedRank;
          return (
            <View key={t.key} style={{ flex: 1, alignItems: "center", gap: 2, paddingVertical: 6, borderRadius: theme.radius.md,
              backgroundColor: t.key === current ? theme.goldSoft : "transparent", borderWidth: t.key === current ? 1 : 0, borderColor: theme.gold }}
              accessible accessibilityLabel={`الباقة ${t.name} من ${pct(t.min)}${values?.[t.key] && !hidden ? "، " + values[t.key] + " للطلب" : ""}${bonuses?.[t.key] && !hidden ? " و" + bonuses[t.key] + " مرة واحدة" : ""}${t.key === current ? "، باقتك الحالية" : reached ? "، تجاوزتها" : ""}`}>
              <IncentiveMedal tier={t.key} size={34} muted={!reached} />
              <T size={12} bold color={reached ? theme.ink : theme.inkSoft} center numberOfLines={1}>{t.name.replace(/^ال/, "")}</T>
              <T size={11} color={theme.inkSoft} center>{pct(t.min)}</T>
              {values?.[t.key] ? <T size={11} bold color={reached ? theme.ink : theme.inkSoft} center numberOfLines={1}>{hidden ? "••••" : values[t.key]}</T> : null}
              {bonuses?.[t.key] ? <T size={10} color={reached ? theme.ink : theme.inkSoft} center numberOfLines={1}>+{hidden ? "••••" : bonuses[t.key]}</T> : null}
            </View>
          );
        })}
      </View>
    </View>
  );
}
