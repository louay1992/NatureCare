// Basket-value gifts drawn the same way in both apps (phase 6, server 20261207060000):
// - BasketBar: the bar toward the next gift tier, from the server's `basket` («بقي 150,000 ل.س لتحصلي على هدية: زيت
//   الأرغان»), the counted value at the console prices under it, and the rule that offer products are not counted. When
//   a tier is reached it says so and celebrates once; the gift itself is the quote's own free line (FreeLine, with its
//   picture), drawn by the app with the other lines.
// - BasketBlocked: instead of the bar and the gift, on an order with other offers (owner, 8 December 2026): the gift is
//   for orders without offers, and the card names the offers in the order. Quiet: no bar, no gold, no celebration.
// - BasketTiers: before any quote (the cart), the live tiers from the catalogue: each gift with its picture and the
//   threshold, and where the progress will show. Amounts are never worked out here: the app passes the server's values.
//
// Motion map (values from ./motion and GoalBar; opacity and transform on the native driver, the bar's width on JS):
//   - The bar arriving with a quote (`arriveOnMount`): the fill grows from empty to the counted share (GoalBar's glide,
//     360ms ease-out, right to left); a later quote glides it from where it stands.
//   - A tier reached (on arrival, or on a later quote with a different tier): the fill runs to the end first and its
//     gold end ring fills (360ms); as it lands (200ms in) the gift disc swells 1 → 1.16 → 1 (140ms + 220ms), a gold ring
//     breathes out from it once (1 → 1.9, fading, 560ms), six sparks fly 16px out of it and fade (520ms, ease.out, 40ms
//     apart), and a soft gold wash lights the card (180ms in, 600ms out: washTiming). With a higher tier ahead, the fill then sets
//     out toward it from its new share (after 680ms), so reaching a gift never reads as going backwards. While the fill
//     holds at the end, the card names the gift reached («بلغتِ هدية السلة: …») with its picture in the disc; then the
//     words toward the next gift fade in (220ms, ease.out) as the fill sets out. The app plays a «success» haptic through
//     onHaptic as the fill lands; the final words are announced (polite).
//   - Getting further from a tier (a line removed) changes the words and glides the bar back, no celebration.
//   - BasketBlocked arriving with a quote: a short rise and fade (8px, 200ms, ease-out), the words announced (polite);
//     a later quote naming other offers changes the words only.
//   - BasketTiers never moves on its own.
// Reduced motion: the bar is drawn at its value, no ring, sparks or wash; the haptic and the announced words remain.
import { ViewportImage as Image } from "./ImageWindow";
import React, { useEffect, useRef, useState, type ReactNode } from "react";
import { Animated, View, type StyleProp, type ViewStyle } from "react-native";
import { landRun } from "./readableFade";
import { GoalBar, goalBarTiming } from "./GoalBar";
import { ease, native, washTiming } from "./motion";
import { useReduceMotion, useUITheme } from "./theme";
import { T, rtlRow } from "./internal";
import { withAlpha } from "./color";
import type { HapticHandler } from "./haptics";
import {
  basketBlockedText, basketBlockedTitle, basketCountedText, basketGiftsText, basketHeadline, basketNote, basketReachedText, basketShare, basketSpoken, basketTierText, basketPriceWord, type BasketBasis, type BasketProgress, type BasketTier, type BasketVoice,
} from "./basket";
import { GiftStack } from "./BasketGift";

export const basketTiming = { land: 200, hold: goalBarTiming.bar + 320, swell: 140, settle: 220, ring: 560, spark: 520, sparkGap: 40, washIn: washTiming.in, washOut: washTiming.out, words: 220 } as const;
const SPARKS = 6;

function GiftDisc({ size, image, icon, color, background }: { size: number; image?: string | null; icon?: (color: string) => ReactNode; color: string; background: string }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: background, alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
      {image ? <Image source={{ uri: image }} accessible={false} resizeMode="cover" style={{ width: size - 4, height: size - 4, borderRadius: (size - 4) / 2 }} /> : icon?.(color)}
    </View>
  );
}

export function BasketBar({ progress, money, voice = "her", basis = "board", image, reachedImage, icon, arriveOnMount = false, onHaptic, note = basketNote, testID, style }: {
  /** The server's `basket` (readBasket), or the captain's prediction before his sale (basketProgressFor). */
  progress: BasketProgress;
  /** The app's money format, applied to the server's console-price amounts. */
  money: (n: number) => string;
  voice?: BasketVoice;
  /** The prices the threshold counts: the board's, or the buyer's own in the balance purchase. */
  basis?: BasketBasis;
  /** The gift's picture (the next tier's, or the reached one's at the highest), from the catalogue's tiers. */
  image?: string | null;
  /** The reached tier's gift picture, shown in the disc while the moment of reaching it plays. */
  reachedImage?: string | null;
  icon?: (color: string) => ReactNode;
  /** The bar came with what she just did (a new quote): it grows from empty, and a tier reached celebrates. */
  arriveOnMount?: boolean;
  onHaptic?: HapticHandler;
  /** The line under the count; the app may say more (where the gift shows). */
  note?: string;
  testID?: string; style?: StyleProp<ViewStyle>;
}) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const k = theme.textScale ?? 1;
  const share = basketShare(progress);
  const reachedId = progress.reached?.id ?? null;
  const top = !progress.next && !!progress.reached;
  // The fill starts empty on arrival and grows to its share on the next frame (GoalBar glides between values). A tier
  // newly reached with a higher one ahead runs the fill to the end first, then sets out from the new share.
  const [shown, setShown] = useState(arriveOnMount && !reduced ? 0 : share);
  // While the fill holds at the end, the card names the gift just reached; the words ahead fade in after it.
  const [holding, setHolding] = useState(false);
  const words = useRef(new Animated.Value(1)).current;
  const filled = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    const first = filled.current === undefined;
    const newly = !!reachedId && (first ? arriveOnMount : reachedId !== filled.current);
    filled.current = reachedId;
    if (newly && !reduced && progress.next) {
      const frame = requestAnimationFrame(() => { setShown(1); setHolding(true); });
      const later = setTimeout(() => {
        words.setValue(0);
        setHolding(false);
        setShown(share);
        landRun(Animated.timing(words, { toValue: 1, duration: basketTiming.words, easing: ease.out, useNativeDriver: native }), () => words.setValue(1), basketTiming.words);
      }, basketTiming.hold);
      return () => { cancelAnimationFrame(frame); clearTimeout(later); words.setValue(1); setHolding(false); };
    }
    const frame = requestAnimationFrame(() => setShown(share));
    return () => cancelAnimationFrame(frame);
    // The next tier is read with the share it brings.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [share, reachedId, reduced]);
  const pop = useRef(new Animated.Value(1)).current;
  const ring = useRef(new Animated.Value(0)).current;
  const wash = useRef(new Animated.Value(0)).current;
  const sparks = useRef(Array.from({ length: SPARKS }, () => new Animated.Value(0))).current;
  const seen = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    const first = seen.current === undefined;
    const before = seen.current;
    seen.current = reachedId;
    const celebrate = !!reachedId && (first ? arriveOnMount : reachedId !== before);
    if (!celebrate) return;
    if (reduced) { onHaptic?.("success"); return; }
    pop.setValue(1); ring.setValue(0); wash.setValue(0); sparks.forEach((s) => s.setValue(0));
    // The moment lands with the fill reaching the end of the bar.
    const landed = setTimeout(() => onHaptic?.("success"), basketTiming.land);
    const run = Animated.sequence([Animated.delay(basketTiming.land), Animated.parallel([
      Animated.sequence([
        Animated.timing(pop, { toValue: 1.16, duration: basketTiming.swell, easing: ease.out, useNativeDriver: native }),
        Animated.timing(pop, { toValue: 1, duration: basketTiming.settle, easing: ease.out, useNativeDriver: native }),
      ]),
      Animated.timing(ring, { toValue: 1, duration: basketTiming.ring, easing: ease.out, useNativeDriver: native }),
      Animated.sequence([
        Animated.timing(wash, { toValue: 1, duration: basketTiming.washIn, easing: ease.out, useNativeDriver: native }),
        Animated.timing(wash, { toValue: 0, duration: basketTiming.washOut, easing: ease.out, useNativeDriver: native }),
      ]),
      Animated.stagger(basketTiming.sparkGap, sparks.map((s) => Animated.timing(s, { toValue: 1, duration: basketTiming.spark, easing: ease.out, useNativeDriver: native }))),
    ])]);
    run.start();
    // Interrupted (a new quote, or the bar leaves): land on the final frame.
    return () => { clearTimeout(landed); run.stop(); pop.setValue(1); ring.setValue(0); wash.setValue(0); sparks.forEach((s) => s.setValue(0)); };
    // Only a different tier replays it; the handler and the flags are read when it plays.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reachedId]);
  const disc = Math.round(40 * k);
  const pad = theme.density === "compact" ? 10 : 12;
  const landing = holding && progress.reached ? progress.reached : null;
  const headline = landing ? basketReachedText(landing, voice) : basketHeadline(progress, money, voice);
  const counted = landing ? `${money(progress.counted_total)} ${basketPriceWord(basis)}` : basketCountedText(progress, money, basis);
  const final = basketHeadline(progress, money, voice);
  return (
    <View testID={testID ?? "basket-bar"} style={[{ borderRadius: theme.radius.md, borderWidth: 1, borderColor: withAlpha(theme.gold, 0.55),
      backgroundColor: withAlpha(theme.gold, 0.08), padding: pad, gap: 8 }, style]}>
      {/* Not clipped by the card: the ring and the sparks may reach past its edge; the wash keeps to its corners. */}
      <Animated.View pointerEvents="none" accessible={false} style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0,
        borderRadius: Math.max(0, theme.radius.md - 1), backgroundColor: theme.goldSoft, opacity: wash.interpolate({ inputRange: [0, 1], outputRange: [0, 0.7] }) }} />
      <View style={{ ...rtlRow, gap: 10 }}>
        <View aria-hidden accessible={false} importantForAccessibility="no-hide-descendants" style={{ width: disc, height: disc, alignItems: "center", justifyContent: "center" }}>
          <Animated.View pointerEvents="none" style={{ position: "absolute", width: disc, height: disc, borderRadius: disc / 2, borderWidth: 2, borderColor: theme.gold,
            opacity: ring.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 0.9, 0] }),
            transform: [{ scale: ring.interpolate({ inputRange: [0, 1], outputRange: [1, 1.9] }) }] }} />
          {sparks.map((spark, i) => {
            const angle = (i / SPARKS) * Math.PI * 2 - Math.PI / 2;
            const reach = disc / 2 + 16;
            return <Animated.View key={i} pointerEvents="none" style={{ position: "absolute", width: 6, height: 6, borderRadius: 3, backgroundColor: i % 2 ? theme.gold : theme.brand,
              opacity: spark.interpolate({ inputRange: [0, 0.2, 1], outputRange: [0, 1, 0] }),
              transform: [{ translateX: spark.interpolate({ inputRange: [0, 1], outputRange: [0, Math.cos(angle) * reach] }) },
                { translateY: spark.interpolate({ inputRange: [0, 1], outputRange: [0, Math.sin(angle) * reach] }) }] }} />;
          })}
          <Animated.View style={{ transform: [{ scale: pop }] }}>
            <GiftDisc size={disc} image={landing ? reachedImage ?? image : image} icon={icon} color={theme.goldInk} background={theme.goldSoft} />
          </Animated.View>
        </View>
        <Animated.View style={{ flex: 1, minWidth: 0, gap: 2, opacity: words }} accessible accessibilityRole="text" accessibilityLiveRegion="polite"
          accessibilityLabel={basketSpoken(progress, money, voice, basis)}>
          <T size={14.5} bold color={top || progress.reached ? theme.goldInk : theme.ink} testID={(testID ?? "basket-bar") + "-headline"}>{headline}</T>
          {!!counted && <T size={12} color={theme.inkSoft} testID={(testID ?? "basket-bar") + "-counted"}>{counted}</T>}
        </Animated.View>
      </View>
      <GoalBar confirmed={shown} marks={[1]} height={8} label={final} percent={Math.floor(share * 100)} testID={(testID ?? "basket-bar") + "-track"} />
      {!!note && <T size={12} color={theme.inkSoft} testID={(testID ?? "basket-bar") + "-note"}>{note}</T>}
    </View>
  );
}

/** On an order with other offers: no gift, and why («هدية السلة لا تُجمع مع أي عرض آخر، وفي هذا الطلب عرض «خصم الزيت».»).
 *  Draws nothing when the basket names no offer. */
export function BasketBlocked({ progress, icon, arriveOnMount = false, testID = "basket-blocked", style }: {
  /** The server's `basket` (readBasket), or the captain's prediction before his sale (basketProgressFor). */
  progress: Pick<BasketProgress, "blocked"> | null | undefined;
  icon?: (color: string) => ReactNode;
  arriveOnMount?: boolean;
  testID?: string; style?: StyleProp<ViewStyle>;
}) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const rise = useRef(new Animated.Value(arriveOnMount && !reduced ? 0 : 1)).current;
  const shown = !!progress?.blocked.length;
  useEffect(() => {
    if (!shown || !arriveOnMount || reduced) { rise.setValue(1); return; }
    const run = Animated.timing(rise, { toValue: 1, duration: 200, easing: ease.out, useNativeDriver: native });
    const land = () => rise.setValue(1), stop = landRun(run, land, 200);
    return () => { stop(); land(); };
    // Plays when the card appears.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown]);
  if (!shown) return null;
  const line = basketBlockedText(progress!.blocked);
  return (
    <Animated.View testID={testID} accessible accessibilityRole="text" accessibilityLiveRegion="polite" accessibilityLabel={`${basketBlockedTitle}، ${line}`}
      style={[{ ...rtlRow, gap: 10, alignItems: "flex-start", borderRadius: theme.radius.md, borderWidth: 1, borderStyle: "dashed", borderColor: theme.line,
        backgroundColor: theme.surfaceAlt, padding: theme.density === "compact" ? 10 : 12,
        opacity: rise, transform: [{ translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }] }, style]}>
      {!!icon && <View aria-hidden style={{ paddingTop: 2 }}>{icon(theme.inkSoft)}</View>}
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <T size={13.5} bold color={theme.ink} testID={`${testID}-title`}>{basketBlockedTitle}</T>
        <T size={12.5} color={theme.inkSoft} testID={`${testID}-line`}>{line}</T>
      </View>
    </Animated.View>
  );
}

/** Before any quote: the live tiers, lowest first, each gift with its picture and threshold. Still. */
export function BasketTiers({ tiers, money, basis = "board", title = "هدية السلة", note, icon, testID, style }: {
  tiers: readonly BasketTier[]; money: (n: number) => string; title?: string;
  /** The prices the thresholds count: the board's, or the buyer's own in the balance purchase. */
  basis?: BasketBasis;
  /** Where the progress will show, in the app's words («يظهر تقدّمك نحو الهدية في مراجعة الطلب»). */
  note?: string;
  icon?: (color: string) => ReactNode;
  testID?: string; style?: StyleProp<ViewStyle>;
}) {
  const theme = useUITheme();
  const k = theme.textScale ?? 1;
  if (!tiers.length) return null;
  const disc = Math.round(34 * k);
  return (
    <View testID={testID ?? "basket-tiers"} style={[{ borderRadius: theme.radius.md, borderWidth: 1, borderStyle: "dashed", borderColor: withAlpha(theme.gold, 0.8),
      backgroundColor: withAlpha(theme.gold, 0.06), padding: theme.density === "compact" ? 10 : 12, gap: 8 }, style]}>
      <View style={{ ...rtlRow, gap: 6 }}>
        {icon?.(theme.goldInk)}
        <T size={14} bold color={theme.goldInk} style={{ flex: 1 }} accessibilityRole="header">{title}</T>
      </View>
      {tiers.slice(0, 3).map((tier) => (
        <View key={tier.id} style={{ ...rtlRow, gap: 10 }} accessible accessibilityRole="text" accessibilityLabel={basketTierText(tier, money, basis)} testID={`basket-tier-${tier.id}`}>
          <GiftStack images={tier.gifts.length ? tier.gifts.map((g) => g.image) : [tier.gift_image]} size={disc} icon={icon} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <T size={13.5} bold numberOfLines={2}>{basketGiftsText(tier)}</T>
            <T size={12} color={theme.inkSoft}>{`عند بلوغ المنتجات ${money(tier.min_total)} ${basketPriceWord(basis)}`}</T>
          </View>
        </View>
      ))}
      <T size={12} color={theme.inkSoft}>{[basketNote, note].filter(Boolean).join(" ")}</T>
    </View>
  );
}
