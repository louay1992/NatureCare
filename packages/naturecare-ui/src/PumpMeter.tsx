// «عدّاد الكازية»: a compact pump display on the hero band that keeps what stays available always in view while an
// amount is typed. A drum counter rolls with every change, and a slim gauge (filled from the right, the start in
// Arabic) drains as the request grows, with ticks where the quick picks land. Asking for more than is available
// empties it, turns the panel to the attention meaning (a fade-through, so the text never sits on a half-changed
// ground), shakes once and plays one warning haptic, only at the moment it crosses. Hidden balances show •••• and a
// gauge that reveals no proportion. `compact` is the one-row form used while the keyboard is open. Reduced motion:
// values change at once, no rise, no shake (the haptic follows the app's own setting). The rules live in meter.ts.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Animated, StyleSheet, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { pumpFigure } from "./drum";
import type { HapticHandler } from "./haptics";
import { rtlRow, T } from "./internal";
import { meterCrossing, pumpMeterModel } from "./meter";
import { duration, ease, native } from "./motion";
import { PumpCounter } from "./PumpCounter";
import { meaningColors, useReduceMotion, useUITheme } from "./theme";

export type PumpMeterProps = {
  /** Everything she can take (an edited request counts its own amount back in). */
  available: number;
  /** The amount as typed; null or 0 when empty or unreadable. */
  requested?: number | null;
  /** Quick-pick amounts: a tick on the gauge where each would leave it. */
  marks?: number[];
  hidden?: boolean;
  /** A locked amount (a request being verified): shown without motion. */
  still?: boolean;
  /** One row, for the keyboard: label, a smaller counter, the gauge along the foot. */
  compact?: boolean;
  label?: string;
  currency?: string;
  spokenCurrency?: string;
  onHaptic?: HapticHandler;
  /** Rise in when it first appears (default). */
  enter?: boolean;
  testID?: string;
  /** Outer style (the app's shadow token). */
  style?: StyleProp<ViewStyle>;
};

const NBSP = " ";

export function PumpMeter({ available, requested, marks, hidden = false, still = false, compact = false, label = "المتاح للقبض",
  currency = "ل.س", spokenCurrency = "ليرة سورية", onHaptic, enter = true, testID, style }: PumpMeterProps) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const calm = reduced || still;
  const model = useMemo(() => pumpMeterModel({ available, requested, marks }), [available, requested, marks]);
  const over = model.isOver && !hidden;
  const attention = meaningColors(theme, "attention");

  // ---- Over the available amount: one fade-through, one shake, one haptic, at the crossing only. ----
  const [tone, setTone] = useState(over);
  const toneLayer = useRef(new Animated.Value(over ? 1 : 0)).current;
  const content = useRef(new Animated.Value(1)).current;
  const shake = useRef(new Animated.Value(0)).current;
  const wasOver = useRef(over);
  useEffect(() => {
    const crossing = meterCrossing(wasOver.current, over);
    wasOver.current = over;
    if (!crossing) return;
    if (crossing === "over") onHaptic?.("warning");
    if (calm) { toneLayer.setValue(over ? 1 : 0); setTone(over); return; }
    Animated.timing(toneLayer, { toValue: over ? 1 : 0, duration: duration.enter, easing: ease.inOut, useNativeDriver: native }).start();
    // The ink changes while the content is faded down, so it never sits on a half-changed ground.
    Animated.timing(content, { toValue: 0.2, duration: 100, easing: ease.inOut, useNativeDriver: native }).start(() => {
      setTone(wasOver.current);
      Animated.timing(content, { toValue: 1, duration: duration.feedback, easing: ease.out, useNativeDriver: native }).start();
    });
    if (crossing === "over") {
      shake.setValue(0);
      Animated.sequence([-6, 5, -3, 0].map((x) => Animated.timing(shake, { toValue: x, duration: 60, easing: ease.inOut, useNativeDriver: native }))).start();
    }
    // Only a crossing plays; the handler and the motion setting are read as they are at that moment.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [over]);
  useEffect(() => { if (hidden) { toneLayer.setValue(0); setTone(false); } }, [hidden, toneLayer]);

  // ---- Arrival: the meter rises in a beat after the step arrives (the hero folds away meanwhile). ----
  const rise = useRef(new Animated.Value(enter && !calm ? 0 : 1)).current;
  useEffect(() => {
    if (!enter || calm) { rise.setValue(1); return; }
    const run = Animated.timing(rise, { toValue: 1, duration: duration.enter, delay: 60, easing: ease.out, useNativeDriver: native });
    run.start();
    return () => run.stop();
    // Plays once, on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Switching to and from the one-row form while the keyboard comes and goes: the new form fades up instead of popping.
  const form = useRef(new Animated.Value(1)).current;
  const lastCompact = useRef(compact);
  useEffect(() => {
    if (lastCompact.current === compact) return;
    lastCompact.current = compact;
    if (calm) return;
    form.setValue(0.35);
    Animated.timing(form, { toValue: 1, duration: duration.feedback, easing: ease.out, useNativeDriver: native }).start();
  }, [compact, calm, form]);

  const ink = tone ? attention.ink : theme.onHero;
  const ground = tone ? attention.fill : theme.heroFrom;
  const figure = (n: number) => `${pumpFigure(n)}${NBSP}${currency}`;
  const spoken = hidden ? `${label} مخفي`
    : over ? `المبلغ المطلوب أكثر من ${label} بـ ${pumpFigure(model.over)} ${spokenCurrency}`
      : `${label} بعد هذا الطلب ${pumpFigure(model.remaining)} ${spokenCurrency}`;
  const note = hidden ? null : over ? `أكثر من المتاح بـ${NBSP}${figure(model.over)}` : `من أصل ${figure(Math.max(0, available))}`;
  const counter = <PumpCounter value={model.remaining} hidden={hidden} color={ink} size={compact ? 22 : 30} drum shade={ground}
    currency={currency} accessible={false} still={calm} />;
  const opacity = useMemo(() => Animated.multiply(Animated.multiply(content, form), rise), [content, form, rise]);
  const lift = useMemo(() => rise.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }), [rise]);
  return (
    <Animated.View testID={testID} accessible accessibilityLabel={spoken}
      style={[styles.shell, { borderRadius: theme.radius.md, backgroundColor: theme.heroTo }, style, { transform: [{ translateX: shake }, { translateY: lift }] }]}>
      <View style={[styles.clip, { borderRadius: theme.radius.md }]}>
        <LinearGradient colors={[theme.heroFrom, theme.heroTo]} start={{ x: 1, y: 0 }} end={{ x: 0, y: 1 }} style={StyleSheet.absoluteFill} />
        <View pointerEvents="none" style={[styles.glow, { backgroundColor: theme.gold }]} />
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: attention.fill, opacity: toneLayer }]} />
        {/* The display's glass: a hairline of light along its top edge. */}
        <View pointerEvents="none" style={[styles.glass, { backgroundColor: theme.onHero }]} />
        <Animated.View style={[compact ? styles.compactBody : styles.body, { opacity }]}>
          {compact ? (
            <View style={[rtlRow, styles.compactRow]}>
              <T size={13} bold color={ink} numberOfLines={1} style={styles.flexText}>{over && note ? note : label}</T>
              {counter}
            </View>
          ) : <>
            <View style={[rtlRow, styles.head]}>
              <T size={13} bold color={ink} numberOfLines={1} style={styles.caption}>{label}</T>
              {!!note && <T size={12} bold={over} color={ink} numberOfLines={1} style={[styles.flexText, styles.note, !over && styles.soft]}>{note}</T>}
            </View>
            <View style={styles.counter}>{counter}</View>
          </>}
          <Gauge ratio={over ? 0 : model.ratio} ticks={hidden || over ? [] : model.ticks} hidden={hidden} ink={ink} fill={theme.gold}
            calm={calm} compact={compact} />
        </Animated.View>
      </View>
    </Animated.View>
  );
}

/** The slim gauge: the fill is anchored on the right and drains to the right as the request grows. */
function Gauge({ ratio, ticks, hidden, ink, fill, calm, compact }: {
  ratio: number; ticks: number[]; hidden: boolean; ink: string; fill: string; calm: boolean; compact: boolean;
}) {
  const [width, setWidth] = useState(0);
  const level = useRef(new Animated.Value(ratio)).current;
  useEffect(() => {
    if (calm) { level.setValue(ratio); return; }
    const run = Animated.timing(level, { toValue: ratio, duration: duration.enter, easing: ease.out, useNativeDriver: native });
    run.start();
    return () => run.stop();
  }, [ratio, calm, level]);
  const height = compact ? 4 : 6;
  // A full-width bar slid right by the share it has lost; the track clips what slides past its right end.
  const shift = useMemo(() => level.interpolate({ inputRange: [0, 1], outputRange: [width, 0], extrapolate: "clamp" }), [level, width]);
  const measure = (event: LayoutChangeEvent) => setWidth(Math.round(event.nativeEvent.layout.width));
  return (
    <View onLayout={measure} style={compact ? styles.gaugeFoot : styles.gauge}>
      <View style={{ height, borderRadius: compact ? 0 : height / 2, overflow: "hidden" }}>
        <View style={[StyleSheet.absoluteFill, { backgroundColor: ink, opacity: hidden ? 0.12 : 0.2 }]} />
        {!hidden && <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: fill, borderRadius: compact ? 0 : height / 2, transform: [{ translateX: shift }] }]} />}
      </View>
      {!!width && ticks.map((share) => (
        <View key={share} pointerEvents="none" style={[compact ? styles.tickFoot : styles.tick, { right: Math.round(share * width) - 1, backgroundColor: ink }]} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  shell: { alignSelf: "stretch" },
  clip: { overflow: "hidden" },
  glow: { position: "absolute", width: 160, height: 160, borderRadius: 80, top: -110, left: -50, opacity: 0.14 },
  glass: { position: "absolute", top: 0, left: 12, right: 12, height: StyleSheet.hairlineWidth, opacity: 0.22 },
  body: { paddingHorizontal: 14, paddingTop: 8, paddingBottom: 12 },
  // One row for the keyboard: the gauge runs along the foot, inside the bottom padding, so the bar stays 36dp tall.
  compactBody: { paddingVertical: 4 },
  compactRow: { paddingHorizontal: 12, gap: 8, justifyContent: "space-between" },
  head: { justifyContent: "space-between", gap: 8 },
  caption: { flexShrink: 0 },
  flexText: { flexShrink: 1, minWidth: 0 },
  note: { textAlign: "left" },
  soft: { opacity: 0.78 },
  counter: { alignItems: "center", marginTop: 2, marginBottom: 8 },
  gauge: { justifyContent: "center" },
  gaugeFoot: { position: "absolute", left: 0, right: 0, bottom: 0 },
  tick: { position: "absolute", top: -2, width: 2, height: 10, borderRadius: 1, opacity: 0.55 },
  tickFoot: { position: "absolute", top: 0, width: 2, height: 4, opacity: 0.7 },
});
