import React, { useId, useState, type ReactNode } from "react";
import { Pressable, StyleSheet, View, useWindowDimensions } from "react-native";
import Animated from "react-native-reanimated";
import { LinearGradient } from "expo-linear-gradient";
import Svg, { Defs, Image, Mask, Path, RadialGradient, Rect, Stop } from "react-native-svg";
import { PumpCounter } from "@naturecare/ui";
import { useFeedback } from "../../design/Feedback";
import { formatAmount } from "../../design/format";
import { Txt } from "../../design/kit";
import { useReducedMotionSetting } from "../../design/motion";
import { usePalette, useTextScale, useThemeName } from "../../design/Theme";
import { font, shadow, touch } from "../../design/tokens";
import type { TabItem } from "../plus/PlusTabs";

// The original unified artwork is a square 2×2 sheet. Render one quadrant at device resolution,
// never a stretched crop. Keep the illustration intact and let the surrounding ink follow the app.
const atlas = require("../../../assets/plus/unified.webp");
const quadrants = { goals: [-100, 0], ads: [-100, -100], invest: [0, -100] } as const;
type Scene = keyof typeof quadrants;
const naturalInk = { start: "#001b12", middle: "#003427", end: "#075441", edge: "#184731", line: "#efcb7d66", gold: "#ffdc93", glint: "#fff1b7" };
function useSceneInk() {
  const c = usePalette();
  return useThemeName() === "nature" ? naturalInk : {
    start: c.heroFrom, middle: c.heroFrom, end: c.heroTo, edge: c.heroFrom,
    line: c.heroAccent + "66", gold: c.heroAccent, glint: c.onHero,
  };
}
const twinkle = {
  animationName: {
    from: { transform: [{ scale: 0.1 }], opacity: 0.1 },
    "50%": { transform: [{ scale: 1.3 }], opacity: 1 },
    to: { transform: [{ scale: 0.1 }], opacity: 0.1 },
  },
  animationDuration: 3000, animationTimingFunction: "ease-in-out", animationIterationCount: "infinite",
} as const;
const spark = {
  animationName: {
    from: { transform: [{ translateY: 3 }, { scale: 0.8 }] },
    "60%": { transform: [{ translateY: -2 }, { scale: 1.12 }] },
    to: { transform: [{ translateY: 0 }, { scale: 1 }] },
  }, animationDuration: 500, animationTimingFunction: "ease-out",
} as const;
const glints = Array.from({ length: 8 }, (_, i) => ({
  left: (5 + i * 29 % 40) + "%" as `${number}%`, top: (6 + i * 33 % 86) + "%" as `${number}%`, animationDelay: -460 * i,
}));

const Illustration = React.memo(function Illustration({ scene, active }: { scene: Scene; active: boolean }) {
  const ink = useSceneInk();
  const id = "unified" + useId().replace(/\W/g, "");
  const reduced = useReducedMotionSetting();
  const [x, y] = quadrants[scene];
  return <View style={StyleSheet.absoluteFill} pointerEvents="none" aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    <View style={s.art}>
      <Svg width="100%" height="100%" viewBox="0 0 100 100" accessible={false}>
        <Defs>
          <RadialGradient id={id} gradientUnits="userSpaceOnUse" cx={42} cy={50} r={58} fx={42} fy={50}>
            <Stop offset={0.59} stopColor="white" />
            <Stop offset={0.84} stopColor="white" stopOpacity={0.72} />
            <Stop offset={1} stopColor="white" stopOpacity={0} />
          </RadialGradient>
          <Mask id={id+"mask"} x={0} y={0} width={100} height={100} maskUnits="userSpaceOnUse" maskContentUnits="userSpaceOnUse">
            <Rect width={100} height={100} fill={`url(#${id})`} />
          </Mask>
        </Defs>
        <Image href={atlas} x={x} y={y} width={200} height={200} mask={`url(#${id}mask)`} />
      </Svg>
    </View>
    {active && !reduced && glints.map((dot, i) => <Animated.View key={i} style={[s.spark, dot, twinkle]}>
      <Svg width={9} height={9} viewBox="0 0 100 100" accessible={false}>
        <Path fill={ink.glint} d="M50 0 62 38 100 50 62 62 50 100 38 62 0 50 38 38Z" />
      </Svg>
    </Animated.View>)}
  </View>;
});

export function PlusScene({ scene, title, children, extra, overlay, active = true, testID }: {
  scene: Scene; title: string; children: ReactNode; extra?: ReactNode; overlay?: ReactNode; active?: boolean; testID?: string;
}) {
  const { width, fontScale } = useWindowDimensions();
  const ink = useSceneInk();
  const narrow = width < 370;
  const goal = scene === "goals";
  const large = fontScale * useTextScale() > 1.2;
  const radius = goal ? 17 : 24;
  return <LinearGradient testID={testID} colors={[ink.start, ink.middle, ink.end]} locations={[0.16, 0.52, 1]}
    start={{ x: 0, y: 0.27 }} end={{ x: 1, y: 0.73 }}
    style={[s.scene, { borderColor: ink.edge, backgroundColor: ink.middle, borderRadius: radius, padding: goal || narrow ? 15 : 19 }, !goal && s.raised]}>
    <Illustration scene={scene} active={active} />
    <View style={[s.copy, { width: large ? "71%" : narrow ? "64%" : "61%", minHeight: goal ? 108 : 118 }]}>
      <Txt kind="caption" accessibilityRole={goal ? undefined : "header"} style={[s.kicker, { color: ink.gold }]}>{title}</Txt>
      {children}
    </View>
    {extra && <View style={s.extra}>{extra}</View>}
    <View pointerEvents="none" style={[s.edge, { borderColor: ink.line, borderRadius: radius - 1 }]} />
    {overlay}
  </LinearGradient>;
}

// PumpCounter's slots do not wrap. Scale down for real long balances, and allow the largest
// figures to wrap as text rather than clipping a significant digit on narrow phones.
export function SceneAmount({ value, currency, hidden, testID, label, size }: {
  value: number; currency: string; hidden: boolean; testID: string; label: string; size: number;
}) {
  const [available, setAvailable] = useState(0);
  const c = usePalette();
  const textScale = useTextScale();
  const { width } = useWindowDimensions();
  const readable = hidden ? "••••" : formatAmount(value);
  const measured = available || Math.max(130, Math.min(280, (width - 72) * 0.61));
  const cap = Math.floor(measured / ((readable.length * 0.66 + currency.length * 0.33 + 0.6) * Math.min(textScale, 1.3)));
  return <View onLayout={(e) => setAvailable(e.nativeEvent.layout.width)} style={s.amount}>
    {cap < 14 || !Number.isFinite(value)
      ? <Txt numeric tone="onHero" style={s.long} accessibilityLabel={label} testID={testID}>{readable} {currency}</Txt>
      : <PumpCounter testID={testID} value={value} color={c.onHero} size={Math.min(cap, size)} currency={currency} hidden={hidden} accessibilityLabel={label} />}
  </View>;
}

/** The two three-way switches in Plus. No nested tab scroll or truncated titles at large text sizes. */
export function SceneTabs<K extends string>({ items, value, onChange, label, disabled, icons }: {
  items: TabItem<K>[]; value: K; onChange: (key: K) => void; label: string; disabled?: boolean; icons?: boolean;
}) {
  const c = usePalette();
  const tick = useFeedback();
  const reduced = useReducedMotionSetting();
  const size = Math.round(12 * useTextScale());
  return <View accessibilityRole="tablist" accessibilityLabel={label}
    style={[s.track, { backgroundColor: c.surfaceAlt, borderRadius: icons ? 20 : 16, opacity: disabled ? 0.6 : 1 }]}>
    {items.map(({ key, icon: Icon, label: name, testID, hint }) => {
      const current = value === key;
      return <Pressable key={key} testID={testID} accessibilityRole="tab" accessibilityLabel={name} accessibilityHint={hint}
        accessibilityState={{ selected: current, disabled }} disabled={disabled} aria-selected={current}
        onPress={() => { if (!current) { tick(); onChange(key); } }}
        style={({ pressed }) => [s.tab, { borderRadius: icons ? 16 : 12, paddingVertical: icons ? 9 : 5, opacity: pressed ? 0.75 : 1 },
          current && { backgroundColor: c.surface, ...shadow.card }]}>
        {icons && Icon && <Animated.View key={String(current)} style={current && !reduced ? spark : undefined}>
          <Icon color={current ? c.goldInk : c.inkSoft} size={19} strokeWidth={1.8} aria-hidden />
        </Animated.View>}
        <Txt tone={current ? "brand" : "soft"} style={[s.label, { fontSize: size, lineHeight: Math.round(size * 1.55) }]}>
          {icons ? name.replace(/ (\S+)$/, "\n$1") : name}
        </Txt>
      </Pressable>;
    })}
  </View>;
}

const s = StyleSheet.create({
  scene: { borderWidth: 1, overflow: "hidden", borderCurve: "continuous" },
  raised: { boxShadow: "0 6px 15px rgba(21,63,52,0.13)" },
  edge: { ...StyleSheet.absoluteFill, borderWidth: 1, borderCurve: "continuous" },
  copy: { gap: 6, alignSelf: "flex-end", justifyContent: "center" },
  amount: { alignItems: "flex-end" },
  long: { fontFamily: font.bold, fontSize: 16 },
  kicker: { fontSize: 12, lineHeight: 20, fontFamily: font.bold },
  extra: { marginTop: 5 },
  art: { position: "absolute", width: "44%", left: "-1%", top: "50%", aspectRatio: 1, transform: [{ translateY: "-50%" }] },
  spark: { position: "absolute", width: 9, height: 9 },
  track: { flexDirection: "row-reverse", gap: 4, padding: 4 },
  tab: { flex: 1, minWidth: 0, minHeight: touch - 4, justifyContent: "center", alignItems: "center", gap: 4, paddingHorizontal: 2 },
  label: { fontFamily: font.bold, textAlign: "center", maxWidth: "100%" },
});
