// An offer that speaks to the customer (the owner, 17 December 2026: clear, eye-catching, understood at first glance, and
// speaking to the customer smartly, with motion). The same pieces in the customer app and in a seller's «كما يراه الزبون»:
// - OfferBadge: the offer's one-line tag over the product's picture, in the deal's gold (OfferTag), with its icon.
// - OfferTerms: under the price, the one memorable element of the card: a gold strip saying what she gets, in words
//   («مع كل قطعة، «منتج 2» هدية مجانية»), with what it saves when it is known.
// - OfferNudgeLine: under the quantity, what is missing for the offer, then what comes with the order once it is reached.
// - OfferSavingsMeter: «توفيرك في هذا الطلب» with the amount rolling up or down as she changes the quantity (PumpCounter).
//
// Motion map (values from ./motion; native driver, transform and opacity only):
//   - OfferBadge arriving with its card: after `delay`, it pops from 0.92 and fades in over 200ms (ease.out); 260ms later a
//     light band sweeps across it once, start to end (the reading direction, right to left), over 650ms (ease.inOut). It
//     never repeats: a grid of shining tags would be noise, and the card is read once as it arrives. A card already seen
//     this session (`still`, the customer store on Back, a filter or a search) shows its tag in place, with no pop. With
//     `shineKey` (the product page, opened again and again) the light sweeps once per session for that key; seen again,
//     the tag only pops.
//   - OfferNudgeLine: a new sentence on its own (each +/- tap) swaps its words in place, with no rise and no fade: the
//     stepper's tick and the savings meter already answer the tap. When the offer is reached, the sentence rises 6pt and
//     fades in over duration.feedback (180ms), the strip's gold lights once (180ms in, 600ms out) and the check pops from
//     0.6 with ease.pop (320ms, the one overshoot). Falling back below the offer swaps in place too.
//     useOfferNudge carries the same motion for a line that already sits on the offer's gold (the seller app's
//     DealPanel and balance offers card): the light is behind the sentence there, never a second gold strip. A
//     caller's onHaptic plays «success» on each reach.
//   - OfferSavingsMeter: the figure rolls (PumpCounter, brisk); the line fades in when there is first something saved.
// Reduced motion: everything is in place at once; a reached offer keeps its words and its check, without the light.
import React, { useEffect, useRef, useState, type ReactNode } from "react";
import { Animated, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from "react-native";
import { landRun } from "./readableFade";
import { OfferTag, offerTagColors, type OfferTagSize } from "./OfferTag";
import { PumpCounter, pumpSpoken } from "./PumpCounter";
import { duration, ease, native, washTiming } from "./motion";
import { useReduceMotion, useUITheme } from "./theme";
import { T, rtlRow } from "./internal";
import { withAlpha } from "./color";
import type { HapticHandler } from "./haptics";

// Durations follow the motion-design tables (LottieFiles' motion-design skill, 18 December 2026): a badge is a light element
// (80–200ms), a sentence swap an icon-sized state change (150–250ms), the reached check a success pop (300–400ms).
export const offerMotion = { pop: 200, shineDelay: 260, shine: 650, nudge: duration.feedback, washIn: washTiming.in, washOut: washTiming.out, check: duration.pop } as const;

// The tags that have already shone this session, by `shineKey`: a page opened again shows its tag without the light, as
// OfferPrice keeps a strike it has drawn (`drawn` in ./OfferPrice).
const shone = new Set<string>();

/** The offer's tag over a product's picture: it pops in with its card, then (`shine`) a light sweeps across it once.
 *  A grid passes `shine` to its first cards only: no more than a third of what is on screen moves at once (the 1/3 rule).
 *  `still`: a card already seen this session (./Showcase `arrivalKey`): the tag is in place at once, no pop, no shine.
 *  With `shineKey` (a page opened often, e.g. product and offer) the light sweeps only the first time that key is seen in
 *  the session; seen again, the tag only pops in. */
export function OfferBadge({ label, spoken, icon, tone = "deal", size = "small", delay = 0, shine = true, shineKey, still = false, testID, style }: {
  label: string; spoken?: string; icon?: ReactNode; tone?: "deal" | "brand"; size?: OfferTagSize; delay?: number; shine?: boolean;
  /** Sweep the light once per session for this key. */
  shineKey?: string;
  still?: boolean; testID?: string; style?: StyleProp<ViewStyle>;
}) {
  const reduced = useReduceMotion();
  const pop = useRef(new Animated.Value(reduced || still ? 1 : 0)).current;
  const sweep = useRef(new Animated.Value(0)).current;
  const [width, setWidth] = useState(0);
  // The arrival plays once per mount: a re-render with a new index or delay (a filter, a sort) never replays or cuts it.
  // A key that has already shone this session keeps its pop and drops the light.
  // The key is spent only when the light really sweeps: a tag held still or under reduced motion keeps it for later.
  const first = useRef({ delay, shine: shine && !(shineKey && shone.has(shineKey)), still, shineKey });
  useEffect(() => {
    if (reduced || first.current.still) { pop.setValue(1); return; }
    const { delay: wait, shine: sweeps, shineKey: key } = first.current;
    if (sweeps && key) shone.add(key);
    const run = Animated.sequence([
      Animated.delay(wait),
      Animated.timing(pop, { toValue: 1, duration: offerMotion.pop, easing: ease.out, useNativeDriver: native }),
      ...(sweeps ? [Animated.delay(offerMotion.shineDelay),
        Animated.timing(sweep, { toValue: 1, duration: offerMotion.shine, easing: ease.inOut, useNativeDriver: native })] : []),
    ]);
    return landRun(run, () => pop.setValue(1), wait + offerMotion.pop + (sweeps ? offerMotion.shineDelay + offerMotion.shine : 0));
  }, [pop, sweep, reduced]);
  const band = Math.max(18, Math.round(width * 0.35));
  return (
    <Animated.View testID={testID ?? "offer-badge"} pointerEvents="none" onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
      style={[{ alignSelf: "flex-start", overflow: "hidden", borderRadius: 999, opacity: pop,
        transform: [{ scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1] }) }] }, style]}>
      <OfferTag label={label} accessibilityLabel={spoken ?? label} tone={tone} size={size} icon={icon} />
      {!reduced && !first.current.still && first.current.shine && width > 0 && <Animated.View aria-hidden pointerEvents="none" style={{
        position: "absolute", top: -4, bottom: -4, width: band, backgroundColor: "rgba(255,255,255,0.55)",
        // From the start edge (the right, in Arabic) to the end, slanted like light on a label.
        transform: [{ translateX: sweep.interpolate({ inputRange: [0, 1], outputRange: [width + band, -band * 2] }) }, { skewX: "-20deg" }],
        opacity: sweep.interpolate({ inputRange: [0, 0.1, 0.9, 1], outputRange: [0, 1, 1, 0] }),
      }} />}
    </Animated.View>
  );
}

/** Under the price: what the offer gives, in words, and what it saves. Two lines on a card; `lines={0}` shows it whole
 *  (the product page, where the terms are the offer's whole meaning). */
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
        // The kit lays Arabic out by hand (rtlRow), so the reading start is the right edge, as on the Toast.
        backgroundColor: withAlpha(edge, 0.12), borderRightWidth: 3, borderRightColor: edge }, style]}>
      {!!icon && <View style={{ paddingTop: 2 }}>{icon}</View>}
      <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
        <T size={12} bold color={ink} numberOfLines={lines > 0 ? lines : undefined}>{text}</T>
        {/* A figure is never cut: on a narrow card «بدلاً من 48,000 ل.س» takes a second line rather than lose its amount. */}
        {!!saving && <T size={11} bold color={theme.success} numberOfLines={2}>{saving}</T>}
      </View>
    </View>
  );
}

/** The offer nudge's motion, shared by OfferNudgeLine and by a line that already sits on the offer's gold (the seller
 *  app's DealPanel and balance offers card), where a second gold strip would be gold inside gold. Only reaching the offer
 *  moves: the sentence rises 6pt and fades in over offerMotion.nudge (180ms), the gold behind it lights once (washIn 180ms,
 *  washOut 600ms, ease.out) and the check pops from 0.6 over offerMotion.check (320ms, ease.pop). A new sentence on its own
 *  swaps in place, falling back below the offer lands everything at rest, and nothing plays on mount. `level` (default 1
 *  when reached, else 0): while reached, a higher level is a new reach (a higher balance tier) and plays again; a lower one
 *  swaps in place. `onHaptic` plays «success» on each reach, under reduced motion too (as FreeLine does). */
export function useOfferNudge(reached: boolean, { level = reached ? 1 : 0, onHaptic }: { level?: number; onHaptic?: HapticHandler } = {}) {
  const reduced = useReduceMotion();
  const enter = useRef(new Animated.Value(1)).current;
  const wash = useRef(new Animated.Value(0)).current;
  const check = useRef(new Animated.Value(reached ? 1 : 0)).current;
  // Only reaching the offer moves the line. A new sentence on its own (each +/- turns «أضف قطعتين…» into «أضف قطعة واحدة…»)
  // swaps its words in place: the stepper's tick and the savings meter's roll already answer that tap, and a line that
  // blinked from nothing on every tap was a third motion that rapid taps restarted from zero (motion review, 18 December
  // 2026). The live region still reads each new sentence.
  const was = useRef({ reached, level });
  useEffect(() => {
    const before = was.current;
    was.current = { reached, level };
    const reach = reached && (!before.reached || level > before.level);
    if (!reach && before.reached === reached) return;
    if (reach) onHaptic?.("success");
    if (reduced) { check.setValue(reached ? 1 : 0); return; }
    if (reach) {
      enter.setValue(0);
      landRun(Animated.timing(enter, { toValue: 1, duration: offerMotion.nudge, easing: ease.out, useNativeDriver: native }), () => enter.setValue(1), offerMotion.nudge);
      check.setValue(0.6);
      Animated.timing(check, { toValue: 1, duration: offerMotion.check, easing: ease.pop, useNativeDriver: native }).start();
      Animated.sequence([
        Animated.timing(wash, { toValue: 1, duration: offerMotion.washIn, easing: ease.out, useNativeDriver: native }),
        Animated.timing(wash, { toValue: 0, duration: offerMotion.washOut, easing: ease.out, useNativeDriver: native }),
      ]).start();
    } else {
      // Falling back below the offer is a plain swap: whatever was still moving from the reached moment lands at rest.
      // setValue stops a running animation on the value, the wash's sequence included.
      enter.setValue(1);
      wash.setValue(0);
      check.setValue(0);
    }
  }, [reached, level, reduced, onHaptic, enter, wash, check]);
  return { reduced, enter, wash, check };
}

/** Under the quantity: what is missing for the offer, then, once reached, what comes with the order. */
export function OfferNudgeLine({ text, reached, icon, doneIcon, onHaptic, testID, style }: {
  text: string; reached: boolean; icon?: ReactNode; doneIcon?: ReactNode; onHaptic?: HapticHandler; testID?: string; style?: StyleProp<ViewStyle>;
}) {
  const theme = useUITheme();
  const { reduced, enter, wash, check } = useOfferNudge(reached, { onHaptic });
  const ink = reached ? theme.success : theme.goldInk;
  const edge = reached ? theme.success : theme.gold;
  return (
    <View testID={testID ?? "offer-nudge"} accessible accessibilityRole="text" accessibilityLiveRegion="polite" accessibilityLabel={text}
      style={[{ borderRadius: theme.radius.sm, overflow: "hidden", backgroundColor: withAlpha(edge, 0.1), borderRightWidth: 3, borderRightColor: edge }, style]}>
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

/** «توفيرك في هذا الطلب»: the amount rolls as she changes the quantity. Nothing is drawn before something is saved, unless
 *  `reserve` keeps its room (where an offer is in play, so the page under it does not jump when the first saving comes).
 *  It arrives with a 4pt rise as well as the fade: a saving is a state worth more than an opacity change. A screen reader
 *  reads the row once, as one sentence with the figure in the digits and currency shown. */
export function OfferSavingsMeter({ amount, label = "توفيرك مع العرض", numerals = "latin", currency = "ل.س", reserve = false, testID, style }: {
  amount: number; label?: string; numerals?: "latin" | "arabic"; currency?: string; reserve?: boolean; testID?: string; style?: StyleProp<ViewStyle>;
}) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const fade = useRef(new Animated.Value(amount > 0 ? 1 : 0)).current;
  const shown = amount > 0;
  useEffect(() => {
    return landRun(Animated.timing(fade, { toValue: shown ? 1 : 0, duration: reduced ? 0 : duration.feedback, easing: ease.out, useNativeDriver: native }), () => fade.setValue(shown ? 1 : 0), duration.feedback);
  }, [fade, shown, reduced]);
  if (!shown && !reserve) return null;
  const spoken = pumpSpoken(amount, numerals, currency);
  // Native: one node read as one sentence («توفيرك مع العرض، ١٠٤ ل.س»). The browser ignores a label on a role-less box,
  // so there the words are read as text and the figure as the counter's own image with its label; its wheels (each a
  // 0-9 strip in the page) stay hidden from assistive tech (PumpCounter's web branch).
  const web = !native;
  return (
    <Animated.View testID={testID ?? "offer-savings"} accessible={shown && !web} accessibilityRole={web ? undefined : "text"}
      accessibilityLabel={shown && !web ? `${label}، ${spoken}` : undefined}
      accessibilityElementsHidden={!shown} importantForAccessibility={shown ? (web ? "auto" : "yes") : "no-hide-descendants"}
      aria-hidden={!shown || undefined}
      style={[{ ...rtlRow, gap: 8, alignItems: "center", flexWrap: "wrap", opacity: fade,
        transform: [{ translateY: fade.interpolate({ inputRange: [0, 1], outputRange: [reduced ? 0 : 4, 0] }) }] }, style]}>
      <T size={13} bold color={theme.success} style={{ flexShrink: 1, minWidth: 0 }} aria-hidden={!web || undefined}>{label}</T>
      <View style={{ ...rtlRow, gap: 4, alignItems: "center" }}>
        <PumpCounter value={amount} color={theme.success} size={18} currency={false} pace="brisk" numerals={numerals}
          accessible={web && shown} accessibilityLabel={spoken} />
        {/* The unit as the label's own text, on its line: the counter's small raised unit suits a big balance, but beside an
            18pt figure in Arabic digits it floated above them. The counter's label already says it, so it is hidden here. */}
        {!!currency && <T size={13} bold color={theme.success} aria-hidden accessibilityElementsHidden importantForAccessibility="no">{currency}</T>}
      </View>
    </Animated.View>
  );
}

/** The deal ink for an icon drawn beside a tag or the terms. */
export const offerInk = (theme: ReturnType<typeof useUITheme>, tone: "deal" | "brand" = "deal") =>
  tone === "brand" ? offerTagColors(theme, "brand").ink : offerTagColors(theme, "deal").ink;
