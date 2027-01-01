// Free-piece offers drawn the same way in both apps (phase 5, server 20261207050000), beside the discount's pieces:
// - FreeOfferTag: «1+1»، «2+1» or «هدية», the solid gold tag of an offer (OfferTag's `deal` tone), on a card and a page.
// - FreeLineTag: a line's role: the paid pieces «1+1 · العنوان»، the product that brings a gift «يجلب هدية · العنوان»
//   (gold), a free piece «هدية» (gold).
// - FreeBadge: «هدية», the tag of every free piece (a bundle's, a gift offer's or a basket's: owner, 7 December 2026),
//   beside its value 0.
// - FreeOfferPanel: the product page's block: tag, title, terms, description, how long, free pieces left, per-order
//   limit, and the app's own notes (her profit, points).
// - FreeLine: the free pieces as their own line, tagged «هدية» with their value 0, with the message that they were added.
// - FreeHint: below the condition, what is missing («أضيفي قطعة لتحصل الزبونة على قطعة مجانية بعرض 1+1»).
//
// Motion map (values from ./motion; native driver, opacity and transform only):
//   - FreeLine arriving (it appears after her own change, or a quote brings it): the line rises 8px and fades in over
//     duration.enter (280ms, ease.out); 80ms later the gift disc pops from 0.4 to 1 with ease.pop (320ms, the one
//     overshoot; the disc also fades in over the pop's first ~30ms, so it never waits on screen as a small dot); the
//     message slides 10px in from the start edge (the right) with the line; a soft gold wash lights the
//     line once (180ms in, 600ms out: washTiming, the offer nudge's light). The app plays a «success» haptic through onHaptic.
//   - More free pieces while it is on screen: the disc pops again from 0.76 and the wash lights once; the message's new
//     words are announced (polite live region). Fewer pieces change nothing but the words.
//   - Leaving (below the condition, offer removed): the app's own list exit (a short fade) takes the line away.
//   - Tags, badges, the panel and the hint never move on their own: they are read with what carries them.
// Reduced motion: everything is in place at once; the haptic and the announced words remain.
import { ViewportImage as Image } from "./ImageWindow";
import React, { useEffect, useRef, type ReactNode } from "react";
import { Animated, View, type StyleProp, type ViewStyle } from "react-native";
import { landRun } from "./readableFade";
import { OfferTag, type OfferTagSize } from "./OfferTag";
import { OfferCountdown } from "./Offer";
import { duration, ease, native, washTiming } from "./motion";
import { useReduceMotion, useUITheme } from "./theme";
import { T, rtlRow } from "./internal";
import { withAlpha } from "./color";
import type { HapticHandler } from "./haptics";
import {
  freeOfferLabel, freeOfferSpoken, freePerOrderLabel, freeRemainingHint, freeRoleTag, freeTerms, type FreeLineOffer, type FreeOffer,
} from "./freeOffer";

export const freeLineTiming = { rise: duration.enter, popDelay: duration.popAfter, pop: duration.pop, washIn: washTiming.in, washOut: washTiming.out, remove: 200 } as const;

export function FreeOfferTag({ offer, size = "regular", icon, testID, style }: {
  offer: Pick<FreeOffer, "kind" | "buy_qty" | "get_qty" | "gift_name">; size?: OfferTagSize; icon?: ReactNode; testID?: string; style?: StyleProp<ViewStyle>;
}) {
  return <OfferTag label={freeOfferLabel(offer)} accessibilityLabel={freeOfferSpoken(offer)} tone="deal" size={size} icon={icon}
    testID={testID ?? "free-offer-tag"} style={style} />;
}

export function FreeLineTag({ offer, icon, testID, style }: { offer: FreeLineOffer; icon?: ReactNode; testID?: string; style?: StyleProp<ViewStyle> }) {
  const tag = freeRoleTag(offer);
  return <OfferTag size="small" tone={tag.tone} icon={icon} label={tag.label} accessibilityLabel={tag.spoken} testID={testID ?? `free-line-tag-${offer.role}`} style={style} />;
}

export function FreeBadge({ size = "small", icon, testID, style }: { size?: OfferTagSize; icon?: ReactNode; testID?: string; style?: StyleProp<ViewStyle> }) {
  return <OfferTag size={size} tone="gold" icon={icon} label="هدية" accessibilityLabel="هدية مجانية" testID={testID ?? "free-badge"} style={style} />;
}

/** The product page's block for a free offer. `notes`: the app's own lines under the terms (her profit, the points). */
export function FreeOfferPanel({ offer, notes = [], icons, onEnd, testID, style }: {
  offer: FreeOffer; notes?: string[];
  icons?: { tag?: ReactNode; clock?: (color: string) => ReactNode; stock?: (color: string) => ReactNode; limit?: (color: string) => ReactNode };
  onEnd?: () => void; testID?: string; style?: StyleProp<ViewStyle>;
}) {
  const theme = useUITheme();
  const k = theme.textScale ?? 1;
  const pad = theme.density === "compact" ? 10 : 14;
  const left = freeRemainingHint(offer.remaining);
  return (
    <View testID={testID ?? "free-offer-panel"} style={[{ borderRadius: theme.radius.md, borderWidth: 1, borderColor: withAlpha(theme.gold, 0.55),
      backgroundColor: withAlpha(theme.gold, 0.1), padding: pad, gap: 8 }, style]}>
      <View style={{ ...rtlRow, gap: 8, alignItems: "flex-start" }}>
        <FreeOfferTag offer={offer} icon={icons?.tag} />
        <T size={15} bold style={{ flex: 1, minWidth: 0 }} accessibilityRole="header">{offer.title}</T>
      </View>
      <T size={14} bold color={theme.goldInk}>{freeTerms(offer)}</T>
      {!!offer.description && <T size={13} color={theme.inkSoft}>{offer.description}</T>}
      <View style={{ gap: 4 * k }}>
        <OfferCountdown endsAt={offer.ends_at} size={13} icon={icons?.clock} onEnd={onEnd} color={theme.ink} />
        {!offer.ends_at && <View accessible accessibilityRole="text" style={{ ...rtlRow, gap: 4 }}>{icons?.clock?.(theme.inkSoft)}<T size={13} color={theme.inkSoft}>عرض مستمر، بلا موعد انتهاء</T></View>}
        {!!left && <View accessible accessibilityRole="text" style={{ ...rtlRow, gap: 4 }} testID="free-offer-left">
          {icons?.stock?.(theme.warning)}<T size={13} bold color={theme.warning} style={{ flexShrink: 1 }}>{left}</T>
        </View>}
        {offer.max_per_order != null && <View accessible accessibilityRole="text" style={{ ...rtlRow, gap: 4 }}>
          {icons?.limit?.(theme.inkSoft)}<T size={13} color={theme.inkSoft} style={{ flexShrink: 1 }}>{freePerOrderLabel(offer.max_per_order)}</T>
        </View>}
      </View>
      {notes.filter(Boolean).map((note) => (
        <View key={note} style={{ ...rtlRow, gap: 6, alignItems: "flex-start" }} accessible accessibilityRole="text">
          <View aria-hidden style={{ width: 5, height: 5, borderRadius: 3, marginTop: 9 * k, backgroundColor: theme.goldInk }} />
          <T size={13} color={theme.ink} style={{ flex: 1, minWidth: 0 }}>{note}</T>
        </View>
      ))}
    </View>
  );
}

/** The free pieces as their own line. `arriveOnMount`: the line appeared because of what she just did (or a new quote),
 *  so it plays its arrival; a line already there when the screen opened does not. */
export function FreeLine({ name, qty, note, message, zero = "0\u00A0ل.س", arriveOnMount = false, removed = false, icon, image, onHaptic, testID, style }: {
  name: string; qty: number;
  /** The line's value, 0 in the app's money format: it stands under the «هدية» tag. */
  zero?: string;
  /** Marked for removal (the captain's «إزالة الهدية», saved with the edit): the line dims, its name is struck and its
   *  badge says «تُزال». Taking it back restores it. */
  removed?: boolean;
  /** Which offer brought it (freeLineNote): «بعرض «1+1 ماء الورد»» or «هدية مع زيت الأرغان». */
  note?: string;
  /** «أُضيفت قطعة مجانية بعرض 1+1»: announced when it changes. */
  message?: string;
  arriveOnMount?: boolean;
  /** The app's gift icon, drawn in the line's disc in the given colour. */
  icon?: (color: string) => ReactNode;
  /** The gift's picture (a basket gift, from the catalogue's tier): it fills the disc instead of the icon. */
  image?: string | null;
  onHaptic?: HapticHandler;
  testID?: string; style?: StyleProp<ViewStyle>;
}) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const k = theme.textScale ?? 1;
  const still = reduced || !arriveOnMount;
  const rise = useRef(new Animated.Value(still ? 1 : 0)).current;
  const pop = useRef(new Animated.Value(still ? 1 : 0)).current;
  const wash = useRef(new Animated.Value(0)).current;
  const gone = useRef(new Animated.Value(removed ? 1 : 0)).current;
  const shown = useRef<number | null>(null);
  useEffect(() => {
    const to = removed ? 1 : 0;
    if (reduced) { gone.setValue(to); return; }
    const run = Animated.timing(gone, { toValue: to, duration: freeLineTiming.remove, easing: ease.out, useNativeDriver: native });
    run.start();
    return () => run.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [removed]);
  const dim = gone.interpolate({ inputRange: [0, 1], outputRange: [1, 0.5] });
  // The disc fades in with the first part of its own pop, so on the line's arrival it is never seen sitting at 0.4
  // through the 80ms before its pop. A later pop starts at 0.6 (scale 0.76) and a still line is at 1: both opaque.
  const discOpacity = Animated.multiply(dim, pop.interpolate({ inputRange: [0, 0.35], outputRange: [0, 1], extrapolate: "clamp" }));
  useEffect(() => {
    const first = shown.current == null;
    const grew = !first && qty > (shown.current ?? 0);
    shown.current = qty;
    if (!(first ? arriveOnMount : grew)) return;
    onHaptic?.("success");
    if (reduced) { rise.setValue(1); pop.setValue(1); wash.setValue(0); return; }
    if (first) { rise.setValue(0); pop.setValue(0); } else pop.setValue(0.6);
    const run = Animated.parallel([
      Animated.timing(rise, { toValue: 1, duration: freeLineTiming.rise, easing: ease.out, useNativeDriver: native }),
      Animated.sequence([
        Animated.delay(first ? freeLineTiming.popDelay : 0),
        Animated.timing(pop, { toValue: 1, duration: freeLineTiming.pop, easing: ease.pop, useNativeDriver: native }),
      ]),
      Animated.sequence([
        Animated.timing(wash, { toValue: 1, duration: freeLineTiming.washIn, easing: ease.out, useNativeDriver: native }),
        Animated.timing(wash, { toValue: 0, duration: freeLineTiming.washOut, easing: ease.out, useNativeDriver: native }),
      ]),
    ]);
    // Interrupted (a new count, or the line leaves) or never reported: land on the final frame instead of freezing half way.
    const land = () => { rise.setValue(1); pop.setValue(1); wash.setValue(0); };
    const stop = landRun(run, land, freeLineTiming.washIn + freeLineTiming.washOut);
    return () => { stop(); land(); };
    // Only a new count replays it; the handler and the flags are read when it plays.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qty]);
  const disc = Math.round((image ? 40 : 30) * k);
  const pad = theme.density === "compact" ? 8 : 10;
  return (
    <Animated.View testID={testID ?? "free-line"} style={[{
      borderRadius: theme.radius.md, borderWidth: 1, borderStyle: "dashed", borderColor: withAlpha(theme.brand, 0.45),
      backgroundColor: withAlpha(theme.brand, 0.05), padding: pad, gap: 6, overflow: "hidden",
      opacity: rise, transform: [{ translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }],
    }, style]}>
      <Animated.View pointerEvents="none" accessible={false} style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0,
        backgroundColor: theme.goldSoft, opacity: wash.interpolate({ inputRange: [0, 1], outputRange: [0, 0.6] }) }} />
      <View style={{ ...rtlRow, gap: 10 }} accessible accessibilityRole="text"
        accessibilityLabel={[`${name}، ${qty} ${qty === 1 ? "قطعة" : "قطع"}`, `هدية مجانية، ${zero}`, note, removed ? "تُزال عند حفظ التعديل" : ""].filter(Boolean).join("، ")}>
        <Animated.View aria-hidden style={{ width: disc, height: disc, borderRadius: disc / 2, backgroundColor: theme.brandSoft, opacity: discOpacity,
          alignItems: "center", justifyContent: "center", transform: [{ scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }) }] }}>
          {image ? <Image source={{ uri: image }} accessible={false} resizeMode="cover"
            style={{ width: disc - 4, height: disc - 4, borderRadius: (disc - 4) / 2, backgroundColor: theme.surface }} /> : icon?.(theme.brand)}
        </Animated.View>
        {/* Only the picture dims: the struck name and its note keep a readable contrast (4.5:1). */}
        <View style={{ flex: 1, minWidth: 0 }}>
          <T size={14} bold numberOfLines={2} color={removed ? theme.inkSoft : undefined}
            style={removed ? { textDecorationLine: "line-through" } : undefined}>{`${name} × ${qty}`}</T>
          {!!note && <T size={12} color={theme.inkSoft} numberOfLines={2}>{note}</T>}
        </View>
        {removed ? <OfferTag size="regular" tone="attention" label="تُزال" testID={(testID ?? "free-line") + "-removed"} /> : (
          <View style={{ alignItems: "center", gap: 3 }}>
            <FreeBadge size="regular" />
            <T size={12.5} bold color={theme.inkSoft} numberOfLines={1} style={{ fontVariant: ["tabular-nums"] }} testID={(testID ?? "free-line") + "-zero"}>{zero}</T>
          </View>
        )}
      </View>
      {!!message && (
        <Animated.View accessibilityLiveRegion="polite" testID={(testID ?? "free-line") + "-message"}
          style={{ ...rtlRow, alignSelf: "flex-end", maxWidth: "100%", gap: 6, paddingVertical: 4, paddingHorizontal: 10, borderRadius: 999,
            backgroundColor: theme.goldSoft, transform: [{ translateX: rise.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }] }}>
          <View aria-hidden style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: theme.goldInk }} />
          <T size={12.5} bold color={theme.goldInk} style={{ flexShrink: 1 }}>{message}</T>
        </Animated.View>
      )}
    </Animated.View>
  );
}

/** Below the condition: what is missing for the free pieces. Still; the app's list brings it in and takes it away. */
export function FreeHint({ text, icon, testID, style }: { text: string; icon?: (color: string) => ReactNode; testID?: string; style?: StyleProp<ViewStyle> }) {
  const theme = useUITheme();
  return (
    <View testID={testID ?? "free-hint"} accessible accessibilityRole="text" style={[{ ...rtlRow, gap: 8, paddingVertical: 6, paddingHorizontal: 10,
      borderRadius: theme.radius.sm, borderWidth: 1, borderStyle: "dashed", borderColor: withAlpha(theme.gold, 0.8), backgroundColor: withAlpha(theme.gold, 0.08) }, style]}>
      {icon?.(theme.goldInk)}
      <T size={12.5} bold color={theme.goldInk} style={{ flex: 1, minWidth: 0 }}>{text}</T>
    </View>
  );
}
