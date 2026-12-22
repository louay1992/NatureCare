// «عدّاد الكازية»: a pump display on the hero band that keeps what stays available in view while an amount is typed. A
// drum counter rolls with every change, and a slim gauge (filled from the right, the start in Arabic) drains as the
// request grows, with labelled ticks where the quick picks land. Asking for more than is available empties it, turns
// the panel to the attention meaning (a fade-through, so the text never sits on a half-changed ground), shakes once and
// plays one warning haptic, only at the moment it crosses; the words of the problem belong to the amount field. Hidden
// balances show •••• in the one-row form and a gauge that reveals no proportion. Reduced motion: values and colours
// change at once, no rise, no shake (the haptic follows the app's own setting). The rules live in meter.ts.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Animated, StyleSheet, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { pumpFigure } from "./drum";
import type { HapticHandler } from "./haptics";
import { rtlRow, T } from "./internal";
import { meterCrossing, pumpMeterModel, type MeterMark } from "./meter";
import { duration, ease, native } from "./motion";
import { landRun } from "./readableFade";
import { PumpCounter } from "./PumpCounter";
import { meaningColors, useReduceMotion, useUITheme } from "./theme";

export type PumpMeterProps = {
  /** Everything she can take (an edited request counts its own amount back in). */
  available: number;
  /** The amount as typed; null or 0 when empty or unreadable. */
  requested?: number | null;
  /** Quick-pick amounts: a tick on the gauge where each would leave it, labelled when the mark has a label. */
  marks?: MeterMark[];
  hidden?: boolean;
  /** A locked amount (a request being verified), or a counter out of sight: shown without motion. */
  still?: boolean;
  /** The one-row form (also used whenever the balance is hidden). */
  compact?: boolean;
  /** The caption, and what a screen reader hears before the figure. */
  label?: string;
  currency?: string;
  spokenCurrency?: string;
  onHaptic?: HapticHandler;
  /** Rise in when it first appears (default). */
  enter?: boolean;
  /** How long the rise waits, e.g. for the hero to finish folding away (a sequential hand-off). */
  enterDelay?: number;
  testID?: string;
  /** Outer style (the app's shadow token). */
  style?: StyleProp<ViewStyle>;
};

const NBSP = " ";

export function PumpMeter({ available, requested, marks, hidden = false, still = false, compact: oneRow = false, label = "المتاح للقبض",
  currency = "ل.س", spokenCurrency = "ليرة سورية", onHaptic, enter = true, enterDelay = 60, testID, style }: PumpMeterProps) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const calm = reduced || still;
  const compact = oneRow || hidden;
  const model = useMemo(() => pumpMeterModel({ available, requested, marks }), [available, requested, marks]);
  const over = model.isOver && !hidden;
  const attention = meaningColors(theme, "attention");

  // ---- Over the available amount: one fade-through, one shake, one haptic, at the crossing only. ----
  const [tone, setTone] = useState(over);
  // While the content dips, Android composites it offscreen so the overlapping text and tiles fade as one layer.
  const [dipping, setDipping] = useState(false);
  const toneLayer = useRef(new Animated.Value(over ? 1 : 0)).current;
  const content = useRef(new Animated.Value(1)).current;
  const shake = useRef(new Animated.Value(0)).current;
  /** Stops the crossing still playing, where it stands. */
  const crossing = useRef<(() => void) | null>(null);
  const wasOver = useRef(over);
  useEffect(() => {
    const change = meterCrossing(wasOver.current, over);
    wasOver.current = over;
    if (!change) return;
    if (change === "over") onHaptic?.("warning");
    // A new crossing takes over from one still playing.
    crossing.current?.();
    crossing.current = null;
    const land = () => { crossing.current = null; toneLayer.setValue(over ? 1 : 0); content.setValue(1); shake.setValue(0); setDipping(false); };
    if (calm) { land(); setTone(over); return; }
    setDipping(true);
    // The ink changes while the content is faded down, so it never sits on a half-changed ground.
    const dip = Animated.timing(content, { toValue: 0.2, duration: 100, easing: ease.inOut, useNativeDriver: native });
    const rise = Animated.timing(content, { toValue: 1, duration: duration.feedback, easing: ease.out, useNativeDriver: native });
    const shift = Animated.timing(toneLayer, { toValue: over ? 1 : 0, duration: duration.enter, easing: ease.inOut, useNativeDriver: native });
    const parts: Animated.CompositeAnimation[] = [shift, Animated.sequence([dip, Animated.delay(0), rise])];
    if (change === "over") {
      shake.setValue(0);
      parts.push(Animated.sequence([-6, 5, -3, 0].map((x) => Animated.timing(shake, { toValue: x, duration: 60, easing: ease.inOut, useNativeDriver: native }))));
    }
    // The ink swaps at the bottom of the dip.
    const swap = setTimeout(() => setTone(over), 100);
    // Lands readable even if the phone never reports the end: a figure left half dipped, or red over a good amount.
    crossing.current = landRun(Animated.parallel(parts), land, duration.enter);
    return () => clearTimeout(swap);
    // Only a crossing plays; the handler and the motion setting are read as they are at that moment.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [over]);
  useEffect(() => { if (hidden) { toneLayer.setValue(0); setTone(false); } }, [hidden, toneLayer]);
  useEffect(() => () => crossing.current?.(), []);

  // ---- Arrival: the meter rises in once the step has arrived (and the hero has folded away). ----
  const rise = useRef(new Animated.Value(enter && !calm ? 0 : 1)).current;
  useEffect(() => {
    if (!enter || calm) { rise.setValue(1); return; }
    const run = Animated.timing(rise, { toValue: 1, duration: duration.enter, delay: enterDelay, easing: ease.out, useNativeDriver: native });
    return landRun(run, () => rise.setValue(1), enterDelay + duration.enter);
    // Plays once, on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Switching between the full and the one-row form: the new form fades up instead of popping.
  const form = useRef(new Animated.Value(1)).current;
  const lastCompact = useRef(compact);
  useEffect(() => {
    if (lastCompact.current === compact) return;
    lastCompact.current = compact;
    if (calm) return;
    form.setValue(0.35);
    const run = Animated.timing(form, { toValue: 1, duration: duration.feedback, easing: ease.out, useNativeDriver: native });
    const land = () => form.setValue(1), stop = landRun(run, land, duration.feedback);
    return () => { stop(); land(); };
  }, [compact, calm, form]);

  const ink = tone ? attention.ink : theme.onHero;
  const ground = tone ? attention.fill : theme.heroFrom;
  const figure = (n: number) => `${pumpFigure(n)}${NBSP}${currency}`;
  const spoken = hidden ? `${label} مخفي`
    : over ? `المبلغ المطلوب أكثر من المتاح بـ ${pumpFigure(model.over)} ${spokenCurrency}`
      : `${label} ${pumpFigure(model.remaining)} ${spokenCurrency}`;
  const note = hidden ? null : `من أصل ${figure(Math.max(0, available))}`;
  const counter = <PumpCounter value={model.remaining} hidden={hidden} color={ink} size={compact ? 22 : 26} drum shade={ground}
    currency={currency} accessible={false} still={calm} />;
  const opacity = useMemo(() => Animated.multiply(Animated.multiply(content, form), rise), [content, form, rise]);
  const lift = useMemo(() => rise.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }), [rise]);
  const edge = theme.heroEdge ? { borderWidth: 1, borderColor: theme.heroEdge } : null;
  return (
    <Animated.View testID={testID} accessible accessibilityLabel={spoken}
      style={[styles.shell, { borderRadius: theme.radius.md, backgroundColor: theme.heroTo }, edge, style, { transform: [{ translateX: shake }, { translateY: lift }] }]}>
      <View style={[styles.clip, { borderRadius: theme.radius.md }]}>
        <LinearGradient colors={[theme.heroFrom, theme.heroTo]} start={{ x: 1, y: 0 }} end={{ x: 0, y: 1 }} style={StyleSheet.absoluteFill} />
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: attention.fill, opacity: toneLayer }]} />
        {/* The display's glass: a hairline of light along its top edge. */}
        <View pointerEvents="none" style={[styles.glass, { backgroundColor: theme.onHero }]} />
        <Animated.View needsOffscreenAlphaCompositing={dipping} renderToHardwareTextureAndroid={dipping}
          style={[compact ? styles.compactBody : styles.body, { opacity }]}>
          {compact ? (
            <View style={[rtlRow, styles.compactRow]}>
              <T size={13} bold color={ink} numberOfLines={1} style={styles.flexText}>{label}</T>
              {counter}
            </View>
          ) : <>
            <View style={[rtlRow, styles.head]}>
              <T size={13} bold color={ink} numberOfLines={1} style={styles.caption}>{label}</T>
              {!!note && <T size={12} color={ink} numberOfLines={1} style={[styles.flexText, styles.note, styles.soft]}>{note}</T>}
            </View>
            <View style={styles.counter}>{counter}</View>
          </>}
          <Gauge ratio={over ? 0 : model.ratio} ticks={hidden || over ? [] : model.tickMarks} hidden={hidden} ink={ink} fill={theme.gold}
            calm={calm} compact={compact} />
        </Animated.View>
      </View>
    </Animated.View>
  );
}

/** The slim gauge: the fill is anchored on the right and drains to the right as the request grows. */
function Gauge({ ratio, ticks, hidden, ink, fill, calm, compact }: {
  ratio: number; ticks: { at: number; label?: string }[]; hidden: boolean; ink: string; fill: string; calm: boolean; compact: boolean;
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
  const labelled = !compact && ticks.some(({ label }) => !!label);
  return (
    <View onLayout={measure} style={compact ? styles.gaugeFoot : labelled ? styles.gaugeLabelled : styles.gauge}>
      <View style={{ height, borderRadius: compact ? 0 : height / 2, overflow: "hidden" }}>
        <View style={[StyleSheet.absoluteFill, { backgroundColor: ink, opacity: hidden ? 0.12 : 0.2 }]} />
        {!hidden && width > 0 && <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: fill, borderRadius: compact ? 0 : height / 2, transform: [{ translateX: shift }] }]} />}
      </View>
      {width > 0 && ticks.map(({ at, label }) => (
        <React.Fragment key={at}>
          <View pointerEvents="none" style={[compact ? styles.tickFoot : styles.tick, { right: Math.round(at * width) - 1, backgroundColor: ink }]} />
          {/* The pick's share, small, under its tick («¼», «½»). */}
          {labelled && !!label && <T size={10} color={ink} style={[styles.tickLabel, { right: Math.round(at * width) - 8 }]}>{label}</T>}
        </React.Fragment>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  shell: { alignSelf: "stretch" },
  clip: { overflow: "hidden" },
  glass: { position: "absolute", top: 0, left: 12, right: 12, height: StyleSheet.hairlineWidth, opacity: 0.22 },
  body: { paddingHorizontal: 14, paddingTop: 8, paddingBottom: 12 },
  // The one-row form: the gauge runs along the foot, inside the bottom padding, so the bar stays 36dp tall.
  compactBody: { paddingVertical: 4 },
  compactRow: { paddingHorizontal: 12, gap: 8, justifyContent: "space-between" },
  head: { justifyContent: "space-between", gap: 8 },
  caption: { flexShrink: 0 },
  flexText: { flexShrink: 1, minWidth: 0 },
  note: { textAlign: "left" },
  soft: { opacity: 0.78 },
  counter: { alignItems: "center", marginTop: 2, marginBottom: 8 },
  gauge: { justifyContent: "center" },
  // Room under the bar for the ticks' labels.
  gaugeLabelled: { justifyContent: "flex-start", paddingBottom: 12, marginBottom: -6 },
  gaugeFoot: { position: "absolute", left: 0, right: 0, bottom: 0 },
  tick: { position: "absolute", top: -2, width: 2, height: 10, borderRadius: 1, opacity: 0.55 },
  tickFoot: { position: "absolute", top: 0, width: 2, height: 4, opacity: 0.7 },
  tickLabel: { position: "absolute", top: 7, width: 16, textAlign: "center", opacity: 0.7, lineHeight: 12 },
});
