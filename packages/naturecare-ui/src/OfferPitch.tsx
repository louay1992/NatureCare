// An offer that speaks to the customer (the owner, 17 December 2026: clear, eye-catching, understood at first glance, and
// speaking to the customer smartly, with motion). The same pieces in the customer app and in a seller's «كما يراه الزبون»:
// - OfferBadge: the offer's one-line tag over the product's picture, in the deal's gold (OfferTag), with its icon.
// - OfferTerms: under the price, the one memorable element of the card: a gold strip saying what she gets, in words
//   («مع كل قطعة، «منتج 2» هدية مجانية»), with what it saves when it is known.
// - OfferNudgeLine: under the quantity, what is missing for the offer, then what comes with the order once it is reached.
// - OfferSavingsMeter: «توفيرك في هذا الطلب» with the amount rolling up or down as she changes the quantity (PumpCounter).
//
// Motion map (values from ./motion; native driver, transform and opacity only):
//   - OfferBadge arriving with its card: after `delay`, it pops from 0.92 and fades in over 220ms (ease.out); 260ms later a
//     light band sweeps across it once, start to end (the reading direction, right to left), over 650ms (ease.inOut). It
//     never repeats: a grid of shining tags would be noise, and the card is read once as it arrives.
//   - OfferNudgeLine: a new sentence rises 6pt and fades in over duration.feedback (180ms). When the offer is reached, the
//     strip's gold lights once (180ms in, 600ms out) and the check pops from 0.6 with ease.pop (320ms, the one overshoot).
//   - OfferSavingsMeter: the figure rolls (PumpCounter, brisk); the line fades in when there is first something saved.
// Reduced motion: everything is in place at once; a reached offer keeps its words and its check, without the light.
import React, { useEffect, useRef, useState, type ReactNode } from "react";
import { Animated, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from "react-native";
import { OfferTag, offerTagColors, type OfferTagSize } from "./OfferTag";
import { PumpCounter } from "./PumpCounter";
import { duration, ease, native } from "./motion";
import { useReduceMotion, useUITheme } from "./theme";
import { T, rtlRow } from "./internal";
import { withAlpha } from "./color";

export const offerMotion = { pop: 220, shineDelay: 260, shine: 650, nudge: duration.feedback, washIn: 180, washOut: 600, check: 320 } as const;

/** The offer's tag over a product's picture: it pops in with its card, then a light sweeps across it once. */
export function OfferBadge({ label, spoken, icon, tone = "deal", size = "small", delay = 0, testID, style }: {
  label: string; spoken?: string; icon?: ReactNode; tone?: "deal" | "brand"; size?: OfferTagSize; delay?: number;
  testID?: string; style?: StyleProp<ViewStyle>;
}) {
  const reduced = useReduceMotion();
  const pop = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  const sweep = useRef(new Animated.Value(0)).current;
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (reduced) { pop.setValue(1); return; }
    const run = Animated.sequence([
      Animated.delay(delay),
      Animated.timing(pop, { toValue: 1, duration: offerMotion.pop, easing: ease.out, useNativeDriver: native }),
      Animated.delay(offerMotion.shineDelay),
      Animated.timing(sweep, { toValue: 1, duration: offerMotion.shine, easing: ease.inOut, useNativeDriver: native }),
    ]);
    run.start();
    return () => run.stop();
  }, [pop, sweep, delay, reduced]);
  const band = Math.max(18, Math.round(width * 0.35));
  return (
    <Animated.View testID={testID ?? "offer-badge"} pointerEvents="none" onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
      style={[{ alignSelf: "flex-start", overflow: "hidden", borderRadius: 999, opacity: pop,
        transform: [{ scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1] }) }] }, style]}>
      <OfferTag label={label} accessibilityLabel={spoken ?? label} tone={tone} size={size} icon={icon} />
      {!reduced && width > 0 && <Animated.View aria-hidden pointerEvents="none" style={{
        position: "absolute", top: -4, bottom: -4, width: band, backgroundColor: "rgba(255,255,255,0.55)",
        // From the start edge (the right, in Arabic) to the end, slanted like light on a label.
        transform: [{ translateX: sweep.interpolate({ inputRange: [0, 1], outputRange: [width + band, -band * 2] }) }, { skewX: "-20deg" }],
        opacity: sweep.interpolate({ inputRange: [0, 0.1, 0.9, 1], outputRange: [0, 1, 1, 0] }),
      }} />}
    </Animated.View>
  );
}

/** Under the price: what the offer gives, in words, and what it saves. Two lines at most on a card. */
export function OfferTerms({ text, saving, icon, tone = "deal", lines = 2, testID, style }: {
  text: string; saving?: string; icon?: ReactNode; tone?: "deal" | "brand"; lines?: number; testID?: string; style?: StyleProp<ViewStyle>;
}) {
  const theme = useUITheme();
  const ink = tone === "brand" ? theme.brand : theme.goldInk;
  const edge = tone === "brand" ? theme.brand : theme.gold;
  const spoken = [text, saving].filter(Boolean).join("، ");
  return (
    <View testID={testID ?? "offer-terms"} accessible accessibilityRole="text" accessibilityLabel={spoken}
      style={[{ ...rtlRow, gap: 6, alignItems: "flex-start", paddingVertical: 5, paddingHorizontal: 8, borderRadius: theme.radius.sm,
        backgroundColor: withAlpha(edge, 0.12), borderStartWidth: 3, borderStartColor: edge }, style]}>
      {!!icon && <View style={{ paddingTop: 2 }}>{icon}</View>}
      <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
        <T size={12} bold color={ink} numberOfLines={lines}>{text}</T>
        {!!saving && <T size={11} bold color={theme.success} numberOfLines={1}>{saving}</T>}
      </View>
    </View>
  );
}

/** Under the quantity: what is missing for the offer, then, once reached, what comes with the order. */
export function OfferNudgeLine({ text, reached, icon, doneIcon, testID, style }: {
  text: string; reached: boolean; icon?: ReactNode; doneIcon?: ReactNode; testID?: string; style?: StyleProp<ViewStyle>;
}) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const enter = useRef(new Animated.Value(1)).current;
  const wash = useRef(new Animated.Value(0)).current;
  const check = useRef(new Animated.Value(reached ? 1 : 0)).current;
  const last = useRef({ text, reached });
  useEffect(() => {
    const was = last.current;
    last.current = { text, reached };
    if (was.text === text && was.reached === reached) return;
    if (reduced) { check.setValue(reached ? 1 : 0); return; }
    enter.setValue(0);
    Animated.timing(enter, { toValue: 1, duration: offerMotion.nudge, easing: ease.out, useNativeDriver: native }).start();
    if (reached && !was.reached) {
      check.setValue(0.6);
      Animated.timing(check, { toValue: 1, duration: offerMotion.check, easing: ease.pop, useNativeDriver: native }).start();
      Animated.sequence([
        Animated.timing(wash, { toValue: 1, duration: offerMotion.washIn, easing: ease.out, useNativeDriver: native }),
        Animated.timing(wash, { toValue: 0, duration: offerMotion.washOut, easing: ease.out, useNativeDriver: native }),
      ]).start();
    } else if (!reached) check.setValue(0);
  }, [text, reached, reduced, enter, wash, check]);
  const ink = reached ? theme.success : theme.goldInk;
  const edge = reached ? theme.success : theme.gold;
  return (
    <View testID={testID ?? "offer-nudge"} accessible accessibilityRole="text" accessibilityLiveRegion="polite" accessibilityLabel={text}
      style={[{ borderRadius: theme.radius.sm, overflow: "hidden", backgroundColor: withAlpha(edge, 0.1), borderStartWidth: 3, borderStartColor: edge }, style]}>
      <Animated.View aria-hidden pointerEvents="none" style={{ position: "absolute", top: 0, bottom: 0, left: 0, right: 0,
        backgroundColor: withAlpha(theme.gold, 0.35), opacity: wash }} />
      <Animated.View style={{ ...rtlRow, gap: 8, alignItems: "center", paddingVertical: 8, paddingHorizontal: 10, opacity: enter,
        transform: [{ translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [reduced ? 0 : 6, 0] }) }] }}>
        {reached
          ? <Animated.View style={{ transform: [{ scale: check }] }}>{doneIcon}</Animated.View>
          : icon}
        <T size={13} bold color={ink} style={{ flex: 1, minWidth: 0 }}>{text}</T>
      </Animated.View>
    </View>
  );
}

/** «توفيرك في هذا الطلب»: the amount rolls as she changes the quantity; nothing is drawn before something is saved. */
export function OfferSavingsMeter({ amount, label = "توفيرك مع العرض", numerals = "latin", currency = "ل.س", testID, style }: {
  amount: number; label?: string; numerals?: "latin" | "arabic"; currency?: string; testID?: string; style?: StyleProp<ViewStyle>;
}) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const fade = useRef(new Animated.Value(amount > 0 ? 1 : 0)).current;
  const shown = amount > 0;
  useEffect(() => {
    Animated.timing(fade, { toValue: shown ? 1 : 0, duration: reduced ? 0 : duration.feedback, easing: ease.out, useNativeDriver: native }).start();
  }, [fade, shown, reduced]);
  if (!shown) return null;
  return (
    <Animated.View testID={testID ?? "offer-savings"} style={[{ ...rtlRow, gap: 8, alignItems: "center", opacity: fade }, style]}>
      <T size={13} bold color={theme.success}>{label}</T>
      <PumpCounter value={amount} color={theme.success} size={18} currency={currency} pace="brisk" numerals={numerals}
        accessibilityLabel={`${label} ${amount}`} />
    </Animated.View>
  );
}

/** The deal ink for an icon drawn beside a tag or the terms. */
export const offerInk = (theme: ReturnType<typeof useUITheme>, tone: "deal" | "brand" = "deal") =>
  tone === "brand" ? offerTagColors(theme, "brand").ink : offerTagColors(theme, "deal").ink;
