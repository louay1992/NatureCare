// The basket gift as her choice (owner, 7 December 2026; server 20261207130000), drawn the same way in both apps:
// - BasketGiftOffer: in the order's review (the captain's sale) once the basket reaches a tier: «قيمة السلة مؤهلة للحصول
//   على هدية مجانية مميزة», the gifts she may pick in a small stack, and «أضيفي هدية», which opens the list (the app's own
//   sheet around BasketGiftList). Once a gift is picked the card names it, with «تغيير الهدية» (when there is another to
//   pick) and «إزالة الهدية». It stays in its place until she confirms, picked or not: the gift is only a suggestion,
//   and nothing joins the order without her pick. The gift itself is the quote's free line (FreeLine, «هدية» and 0),
//   drawn by the app with the other lines.
// - BasketGiftList: the eligible gifts, one row each (picture, name, pieces, the tier when they come from several), the
//   «هدية» tag and its value 0; one tap picks it. A radio group: the picked row is marked «مضافة».
// - GiftStack: up to three gift pictures overlapping from the reading side (the first on the right).
//
// Motion map (development plan §8; seen once or twice per order):
//   - The card arrives with the review (`arriveOnMount`): it rises 8px and fades in (280ms, ease.out), and its gift
//     pictures pop in one after another (scale 0.9 → 1, 45ms apart, 320ms, ease.pop) once it has nearly landed (80ms).
//     One entrance per container: the words and the button ride in with the card.
//   - Picking or removing a gift swaps the card's line and actions with a short fade (180ms, ease.out): the celebration
//     is the gift line's own (FreeLine's rise, pop and gold wash, with its haptic), never a second one here.
//   - Buttons and rows answer a press at once (scale 0.97/0.98 and a tint, 120ms through Pressable's state).
//   - Reduced motion (app or system): the card and its pictures are drawn in place; the swap still fades (opacity only).
import React, { useEffect, useRef, type ReactNode } from "react";
import { Animated, Image, Pressable, View, type StyleProp, type ViewStyle } from "react-native";
import { duration, ease, native } from "./motion";
import { useReduceMotion, useUITheme } from "./theme";
import { T, rtlRow, touch } from "./internal";
import { withAlpha } from "./color";
import { FreeBadge } from "./FreeOffer";
import { WaitingDots } from "./Celebration";
import { basketGift, basketOfferLine, type BasketChoice, type BasketVoice, type basketOfferCopy } from "./basket";

export type BasketOfferCopy = ReturnType<typeof basketOfferCopy>;
export const basketGiftTiming = { rise: duration.enter, popAfter: 80, pop: 320, popGap: duration.stagger, swap: duration.feedback } as const;

/** Up to three gift pictures overlapping, the first on the reading side. A gift without a picture shows the app's icon. */
export function GiftStack({ images, size, icon, arriveOnMount = false, testID }: {
  images: readonly (string | null)[]; size: number; icon?: (color: string) => ReactNode; arriveOnMount?: boolean; testID?: string;
}) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const shown = images.slice(0, 3);
  // Three values whatever the count: a new quote or a pick redraws the stack in place, without a second entrance.
  const pops = useRef([0, 1, 2].map(() => new Animated.Value(arriveOnMount && !reduced ? 0 : 1))).current;
  useEffect(() => {
    if (!arriveOnMount || reduced) { pops.forEach((p) => p.setValue(1)); return; }
    const run = Animated.sequence([Animated.delay(basketGiftTiming.popAfter), Animated.stagger(basketGiftTiming.popGap,
      pops.map((p) => Animated.timing(p, { toValue: 1, duration: basketGiftTiming.pop, easing: ease.pop, useNativeDriver: native })))]);
    run.start();
    return () => { run.stop(); pops.forEach((p) => p.setValue(1)); };
    // Plays once, on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const overlap = Math.round(size * 0.34);
  return (
    <View testID={testID} aria-hidden accessible={false} importantForAccessibility="no-hide-descendants"
      style={{ flexDirection: "row-reverse", width: size + Math.max(0, shown.length - 1) * (size - overlap), height: size }}>
      {shown.map((image, i) => (
        <Animated.View key={i} style={{ width: size, height: size, borderRadius: size / 2, marginRight: i ? -overlap : 0, zIndex: shown.length - i,
          borderWidth: 2, borderColor: theme.surface, backgroundColor: theme.goldSoft, alignItems: "center", justifyContent: "center", overflow: "hidden",
          opacity: pops[i], transform: [{ scale: pops[i].interpolate({ inputRange: [0, 1], outputRange: [0.9, 1] }) }] }}>
          {image ? <Image source={{ uri: image }} accessible={false} resizeMode="cover" style={{ width: size - 4, height: size - 4, borderRadius: (size - 4) / 2 }} />
            : icon?.(theme.goldInk)}
        </Animated.View>
      ))}
    </View>
  );
}

function Action({ label, hint, tone, busy, disabled, onPress, testID }: {
  label: string; hint?: string; tone: "gold" | "quiet"; busy?: boolean; disabled?: boolean; onPress: () => void; testID?: string;
}) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const gold = tone === "gold";
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} accessibilityHint={hint}
      accessibilityState={{ busy: !!busy, disabled: !!(busy || disabled) }} aria-busy={busy} disabled={busy || disabled} onPress={onPress}
      style={({ pressed }) => ({ flexGrow: 1, flexBasis: 0, minHeight: touch, borderRadius: theme.radius.md, paddingHorizontal: 14,
        flexDirection: "row-reverse", alignItems: "center", justifyContent: "center", gap: 8,
        borderWidth: gold ? 1 : 0, borderColor: theme.gold,
        backgroundColor: gold ? (pressed ? withAlpha(theme.gold, 0.32) : theme.goldSoft) : pressed ? theme.surfaceAlt : "transparent",
        opacity: disabled && !busy ? 0.5 : 1, transform: [{ scale: pressed ? (gold ? 0.97 : 0.98) : 1 }] })}>
      <T size={14.5} bold center color={gold ? theme.goldInk : theme.brand} numberOfLines={1}>{label}</T>
      {busy && <WaitingDots color={gold ? theme.goldInk : theme.brand} reduced={reduced} />}
    </Pressable>
  );
}

export function BasketGiftOffer({ gifts, chosen, copy, zero, voice = "her", icon, busy = false, arriveOnMount = false, cancels, onAdd, onRemove, testID = "basket-gift-offer", style }: {
  /** The gifts the basket may pick (basket.gifts, or basketChoices for the captain's sale). */
  gifts: readonly BasketChoice[];
  /** The gift picked (basketChosen), or null. */
  chosen: BasketChoice | null;
  copy: BasketOfferCopy;
  /** 0 in the app's money format. */
  zero: string;
  voice?: BasketVoice;
  icon?: (color: string) => ReactNode;
  /** A pick or a removal is being priced: the actions wait. */
  busy?: boolean;
  arriveOnMount?: boolean;
  /** The words on the offers a pick would cancel (giftCancelsText of the quote's basket.cancels); shown before a pick. */
  cancels?: string;
  /** «أضيفي هدية» and «تغيير الهدية»: the app opens its sheet with BasketGiftList. */
  onAdd: () => void;
  onRemove: () => void;
  testID?: string; style?: StyleProp<ViewStyle>;
}) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const k = theme.textScale ?? 1;
  const rise = useRef(new Animated.Value(arriveOnMount && !reduced ? 0 : 1)).current;
  const swap = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (!arriveOnMount || reduced) { rise.setValue(1); return; }
    const run = Animated.timing(rise, { toValue: 1, duration: basketGiftTiming.rise, easing: ease.out, useNativeDriver: native });
    run.start();
    return () => { run.stop(); rise.setValue(1); };
    // Plays once, on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const picked = chosen?.product_id ?? null;
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    swap.setValue(0.35);
    const run = Animated.timing(swap, { toValue: 1, duration: basketGiftTiming.swap, easing: ease.out, useNativeDriver: native });
    run.start();
    return () => { run.stop(); swap.setValue(1); };
  }, [picked, swap]);
  if (!gifts.length && !chosen) return null;
  const line = basketOfferLine(gifts, chosen, zero, voice);
  const images = chosen ? [chosen.image] : gifts.map((g) => g.image);
  const pad = theme.density === "compact" ? 10 : 12;
  return (
    <Animated.View testID={testID} style={[{ borderRadius: theme.radius.md, borderWidth: 1, borderColor: withAlpha(theme.gold, 0.7),
      backgroundColor: withAlpha(theme.gold, 0.1), padding: pad, gap: 10,
      opacity: rise, transform: [{ translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }] }, style]}>
      <View style={{ ...rtlRow, gap: 10 }}>
        <GiftStack images={images} size={Math.round(40 * k)} icon={icon} arriveOnMount={arriveOnMount} testID={`${testID}-stack`} />
        <Animated.View style={{ flex: 1, minWidth: 0, gap: 2, opacity: swap }} accessible accessibilityRole="text" accessibilityLiveRegion="polite"
          accessibilityLabel={`${copy.title}، ${line}`}>
          <T size={14.5} bold color={theme.goldInk} testID={`${testID}-title`}>{copy.title}</T>
          <T size={12.5} color={theme.inkSoft} testID={`${testID}-line`}>{line}</T>
        </Animated.View>
      </View>
      {!chosen && !!cancels && <T size={12.5} color={theme.warning} testID={`${testID}-cancels`} accessibilityLiveRegion="polite">{cancels}</T>}
      <Animated.View style={{ ...rtlRow, gap: 8, opacity: swap }}>
        {chosen ? <>
          {gifts.length > 1 && <Action tone="gold" label={copy.change} hint={copy.addHint} busy={busy} onPress={onAdd} testID={`${testID}-change`} />}
          <Action tone="quiet" label={copy.remove} hint={copy.removeHint} disabled={busy} busy={busy && gifts.length <= 1} onPress={onRemove} testID={`${testID}-remove`} />
        </> : <Action tone="gold" label={copy.add} hint={copy.addHint} busy={busy} onPress={onAdd} testID={`${testID}-add`} />}
      </Animated.View>
    </Animated.View>
  );
}

/** The gifts to pick from, inside the app's sheet. One tap picks a gift (the app closes its sheet and prices the order). */
export function BasketGiftList({ gifts, chosen, copy, zero, money, icon, onPick, testID = "basket-gift-list", style }: {
  gifts: readonly BasketChoice[];
  chosen: string | null;
  copy: BasketOfferCopy;
  zero: string;
  /** The app's money format, for the tier of each gift when they come from several tiers. */
  money: (n: number) => string;
  icon?: (color: string) => ReactNode;
  onPick: (productId: string) => void;
  testID?: string; style?: StyleProp<ViewStyle>;
}) {
  const theme = useUITheme();
  const k = theme.textScale ?? 1;
  const tiers = new Set(gifts.map((g) => g.tier_id)).size;
  const disc = Math.round(48 * k);
  return (
    <View testID={testID} accessibilityRole="radiogroup" accessibilityLabel={copy.pickerTitle} style={[{ gap: 8 }, style]}>
      <T size={12.5} color={theme.inkSoft}>{copy.pickerNote}</T>
      {gifts.map((g) => {
        const on = g.product_id === chosen;
        const what = basketGift({ get_qty: g.get_qty, gift_name: g.name });
        const from = tiers > 1 ? `من هدايا ${money(g.min_total)} بأسعار اللوحة` : "";
        return (
          <Pressable key={g.product_id} testID={`${testID}-${g.product_id}`} accessibilityRole="radio" accessibilityState={{ checked: on, selected: on }}
            aria-checked={on} accessibilityLabel={[what, `هدية مجانية، ${zero}`, from, on ? copy.picked : ""].filter(Boolean).join("، ")}
            onPress={() => onPick(g.product_id)}
            style={({ pressed }) => ({ ...rtlRow, gap: 12, minHeight: Math.max(touch + 12, disc + 16), paddingHorizontal: 12, paddingVertical: 8,
              borderRadius: theme.radius.md, borderWidth: on ? 2 : 1, borderColor: on ? theme.brand : theme.line,
              backgroundColor: pressed ? theme.surfaceAlt : on ? withAlpha(theme.brand, 0.06) : theme.surface,
              transform: [{ scale: pressed ? 0.98 : 1 }] })}>
            <View aria-hidden style={{ width: disc, height: disc, borderRadius: disc / 2, backgroundColor: theme.goldSoft, alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
              {g.image ? <Image source={{ uri: g.image }} accessible={false} resizeMode="cover" style={{ width: disc, height: disc }} /> : icon?.(theme.goldInk)}
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <T size={14.5} bold numberOfLines={2}>{what}</T>
              {!!from && <T size={12} color={theme.inkSoft} numberOfLines={1}>{from}</T>}
              {on && <T size={12} bold color={theme.brand}>{copy.picked}</T>}
            </View>
            <View style={{ alignItems: "center", gap: 3 }}>
              <FreeBadge size="regular" />
              <T size={12.5} bold color={theme.inkSoft} numberOfLines={1} style={{ fontVariant: ["tabular-nums"] }}>{zero}</T>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}
