// The owner's new offers (8 December 2026) drawn the same way in both apps (rules in ./deals):
// - DealTag: «2+1 بنصف السعر», the solid gold tag of the half-price piece on a card and a page.
// - DeliveryTag: «توصيل مجاني», on a product with free delivery (brand tone: a service, not a price).
// - DealLineTag: an order line's reduced piece («نصف السعر») or bundle line («باقة»).
// - DealPanel: the product page's block for the half-price piece: tag, title, terms, what this quantity takes.
// - ClearanceNote: «باقي 12 قطعة» with a short meter of what sold, and «متوفر في دمشق وحلب» when the administration
//   named governorates (shown only: the price applies everywhere).
// - DailyDealCard: today's 24-hour offer with its live countdown to Damascus midnight, and tomorrow's by name.
// - ComboCard: a bundle with its parts, the struck sum, the bundle price, the saving and «أضف الباقة».
//
// Motion map (values from ./motion; native driver, opacity and transform only):
//   - DailyDealCard and ComboCard arrive once: rise 8px and fade in over duration.enter (280ms, ease.out); a list of
//     bundles staggers them by duration.stagger (45ms) through `index`.
//   - The countdown's digits change every second without moving (information, not a ticker), in tabular figures so the
//     row never shifts; screen readers hear the time to the minute, never each second.
//   - «أضف الباقة» dips to 0.97 under the finger (pressTo, instant under reduced motion); once added, the count beside it
//     pops from 0.6 with ease.pop (320ms) and the app plays its «success» haptic through onHaptic.
//   - ClearanceNote's meter is drawn at its value (no fill animation: it is a count, not progress she makes).
//   - DealPanel's sentence under the terms («أضيفي قطعة واحدة لتأخذ الثالثة بنصف السعر») swaps its words in place on each
//     +/- tap. When the quantity takes its reduced piece (dealReached), it moves like the kit's offer nudge
//     (useOfferNudge in ./OfferPitch): it rises 6pt and fades in over 180ms, the gold behind it lights once (180ms in,
//     600ms out), the check pops from 0.6 (320ms, ease.pop) and the app plays «success» through onHaptic. The panel is
//     gold already, so the light is behind the sentence only, never a second gold strip.
// Reduced motion: everything is in place at once; the press state, the haptic and the words remain.
import React, { useEffect, useRef, useState, type ReactNode } from "react";
import { Animated, Image, Pressable, View, type StyleProp, type ViewStyle } from "react-native";
import { OfferTag, type OfferTagSize } from "./OfferTag";
import { DiscountTag, OfferCountdown } from "./Offer";
import { useOfferNudge } from "./OfferPitch";
import { duration, ease, native, pressTo } from "./motion";
import { useReduceMotion, useUITheme } from "./theme";
import { T, rtlRow, touch } from "./internal";
import { withAlpha } from "./color";
import type { HapticHandler } from "./haptics";
import {
  clearanceLeftText, comboPartsText, comboSavingRate, dailyClock, dailyNextText, dealHint, dealLabel, dealLineTag, dealReached, dealTerms, deliveryLabel,
  halfWords, provincesText, type Combo, type DailyDeals, type DealOffer, type Voice,
} from "./deals";

export const dealTiming = { rise: duration.enter, stagger: duration.stagger, pop: 320 } as const;

/** Arrives once: rises 8px and fades in (in place at once under reduced motion). */
function useArrival(delay = 0) {
  const reduced = useReduceMotion();
  const rise = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  useEffect(() => {
    if (reduced) { rise.setValue(1); return; }
    const run = Animated.timing(rise, { toValue: 1, duration: dealTiming.rise, delay, easing: ease.out, useNativeDriver: native });
    run.start();
    return () => { run.stop(); rise.setValue(1); };
    // Plays once, on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return { opacity: rise, transform: [{ translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }] };
}

export function DealTag({ offer, size = "regular", icon, testID, style }: { offer: DealOffer; size?: OfferTagSize; icon?: ReactNode; testID?: string; style?: StyleProp<ViewStyle> }) {
  return <OfferTag label={dealLabel(offer)} accessibilityLabel={dealTerms(offer)} tone="deal" size={size} icon={icon} testID={testID ?? "deal-tag"} style={style} />;
}

export function DeliveryTag({ size = "regular", icon, testID, style }: { size?: OfferTagSize; icon?: ReactNode; testID?: string; style?: StyleProp<ViewStyle> }) {
  return <OfferTag label={deliveryLabel} accessibilityLabel="توصيل مجاني للطلب الذي فيه هذا المنتج" tone="brand" size={size} icon={icon} testID={testID ?? "delivery-tag"} style={style} />;
}

export function DealLineTag({ offer, icon, testID, style }: { offer: unknown; icon?: ReactNode; testID?: string; style?: StyleProp<ViewStyle> }) {
  const tag = dealLineTag(offer);
  if (!tag) return null;
  return <OfferTag size="small" tone="gold" icon={icon} label={tag.label} accessibilityLabel={tag.spoken} testID={testID ?? "deal-line-tag"} style={style} />;
}

/** The product page's block for the half-price piece. `qty`: the quantity in the cart, for what it takes now.
 *  `icons.done`: the check before the sentence once this quantity takes its reduced piece. */
export function DealPanel({ offer, qty = 0, voice = "her", notes = [], icons, onEnd, onHaptic, testID = "deal-panel", style }: {
  offer: DealOffer; qty?: number; voice?: Voice; notes?: string[];
  icons?: { tag?: ReactNode; clock?: (color: string) => ReactNode; done?: ReactNode }; onEnd?: () => void; onHaptic?: HapticHandler;
  testID?: string; style?: StyleProp<ViewStyle>;
}) {
  const theme = useUITheme();
  const pad = theme.density === "compact" ? 10 : 14;
  const hint = dealHint(offer, qty, voice);
  const reached = dealReached(offer, qty);
  const { reduced, enter, wash, check } = useOfferNudge(reached, { onHaptic });
  return (
    <View testID={testID} style={[{ borderRadius: theme.radius.md, borderWidth: 1, borderColor: withAlpha(theme.gold, 0.55),
      backgroundColor: withAlpha(theme.gold, 0.1), padding: pad, gap: 8 }, style]}>
      <View style={{ ...rtlRow, gap: 8, alignItems: "flex-start" }}>
        <DealTag offer={offer} icon={icons?.tag} />
        <T size={15} bold style={{ flex: 1, minWidth: 0 }} accessibilityRole="header">{offer.title}</T>
      </View>
      <T size={14} bold color={theme.goldInk}>{dealTerms(offer)}</T>
      {!!offer.description && <T size={13} color={theme.inkSoft}>{offer.description}</T>}
      {/* The panel is the offer's gold already, so the light is behind the sentence only (no gold strip inside the gold).
          The negative margin gives the light room without moving the sentence off the panel's other lines. */}
      {!!hint && <View style={{ borderRadius: theme.radius.sm, overflow: "hidden", marginVertical: -4, marginHorizontal: -6 }}>
        <Animated.View aria-hidden pointerEvents="none" style={{ position: "absolute", top: 0, bottom: 0, left: 0, right: 0,
          backgroundColor: withAlpha(theme.gold, 0.35), opacity: wash }} />
        <Animated.View style={{ ...rtlRow, gap: 6, alignItems: "center", paddingVertical: 4, paddingHorizontal: 6, opacity: enter,
          transform: [{ translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [reduced ? 0 : 6, 0] }) }] }}>
          {reached && !!icons?.done && <Animated.View style={{ transform: [{ scale: check }] }}>{icons.done}</Animated.View>}
          <T size={13} bold color={reached ? theme.success : theme.brand} accessibilityLiveRegion="polite" testID={`${testID}-hint`}
            style={{ flex: 1, minWidth: 0 }}>{hint}</T>
        </Animated.View>
      </View>}
      <OfferCountdown endsAt={offer.ends_at} size={13} icon={icons?.clock} onEnd={onEnd} color={theme.ink} />
      {notes.map((n) => <T key={n} size={12.5} color={theme.inkSoft}>{n}</T>)}
    </View>
  );
}

/** A clearance's pieces left, with a thin meter of what sold, and the governorates where it is found. */
export function ClearanceNote({ remaining, total, provinces = [], size = 13, icon, testID = "clearance-note", style }: {
  remaining: number; total?: number | null; provinces?: readonly string[]; size?: number;
  icon?: (color: string) => ReactNode; testID?: string; style?: StyleProp<ViewStyle>;
}) {
  const theme = useUITheme();
  const left = clearanceLeftText(remaining), where = provincesText(provinces);
  const sold = total && total > 0 ? Math.min(1, Math.max(0, (total - remaining) / total)) : null;
  return (
    <View testID={testID} accessible accessibilityRole="text" accessibilityLabel={[left, total ? `من ${total}` : "", where].filter(Boolean).join("، ")} style={[{ gap: 4 }, style]}>
      <View style={{ ...rtlRow, gap: 4 }}>
        {icon?.(theme.warning)}
        <T size={size} bold color={theme.warning} numberOfLines={1} style={{ flexShrink: 1 }}>{left}</T>
      </View>
      {sold != null && <View aria-hidden style={{ height: 4, borderRadius: 2, backgroundColor: withAlpha(theme.warning, 0.16), overflow: "hidden", flexDirection: "row-reverse" }}>
        <View style={{ width: `${Math.round(sold * 100)}%`, height: 4, borderRadius: 2, backgroundColor: theme.warning }} />
      </View>}
      {!!where && <T size={size - 1} color={theme.inkSoft} testID={`${testID}-provinces`}>{where}</T>}
    </View>
  );
}

/** The phone's clock every second while today's offer runs (stops when it ends or the card leaves). */
function useSecondClock(endsAt: string | undefined, onEnd?: () => void) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!endsAt) return;
    const timer = setInterval(() => {
      const at = Date.now();
      setNow(at);
      if (dailyClock(endsAt, at).ended) { clearInterval(timer); onEnd?.(); }
    }, 1000);
    return () => clearInterval(timer);
    // onEnd is read when the day ends; a new function each render must not restart the clock.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [endsAt]);
  return dailyClock(endsAt, now);
}

/** Today's 24-hour offer: the product, its discount, the countdown to midnight in Damascus and tomorrow's offer. */
export function DailyDealCard({ deals, price, regular, icons, onOpen, onEnd, testID = "daily-deal", style }: {
  deals: DailyDeals;
  /** Today's price and the regular one for this buyer, formatted by the app (from its catalogue's product). */
  price?: string; regular?: string;
  icons?: { clock?: (color: string) => ReactNode; image?: (color: string) => ReactNode; next?: (color: string) => ReactNode };
  /** Opens today's product. */
  onOpen?: (productId: string) => void;
  /** Called once when today's offer ends on screen (the app reads its catalogue again). */
  onEnd?: () => void;
  testID?: string; style?: StyleProp<ViewStyle>;
}) {
  const theme = useUITheme();
  const k = theme.textScale ?? 1;
  const arrival = useArrival();
  const live = deals.live;
  const clock = useSecondClock(live?.ends_at, onEnd);
  if (!live || clock.ended) return null;
  const disc = Math.round(72 * k);
  const parts = clock.text.split(":");
  return (
    <Animated.View testID={testID} style={[{ borderRadius: theme.radius.lg, backgroundColor: theme.brand, padding: theme.density === "compact" ? 12 : 16, gap: 12 }, arrival, style]}>
      <Pressable testID={`${testID}-open`} accessibilityRole="button" accessibilityLabel={`عرض اليوم: ${live.name}، ${live.title}`} accessibilityHint="يفتح المنتج"
        disabled={!onOpen} onPress={() => onOpen?.(live.product_id)} style={({ pressed }) => ({ ...rtlRow, gap: 12, opacity: pressed ? 0.9 : 1, transform: [{ scale: pressed ? 0.98 : 1 }] })}>
        <View aria-hidden style={{ width: disc, height: disc, borderRadius: theme.radius.md, backgroundColor: withAlpha(theme.onBrand, 0.14), overflow: "hidden", alignItems: "center", justifyContent: "center" }}>
          {live.image ? <Image source={{ uri: live.image }} accessible={false} resizeMode="cover" style={{ width: disc, height: disc }} /> : icons?.image?.(theme.onBrand)}
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
          <View style={{ ...rtlRow, gap: 6, flexWrap: "wrap" }}>
            <T size={12} bold color={theme.gold}>عرض اليوم</T>
            <DiscountTag offer={live} size="small" />
          </View>
          <T size={16} bold color={theme.onBrand} numberOfLines={2}>{live.name}</T>
          {!!price && <View style={{ ...rtlRow, gap: 6 }}>
            <T size={15} bold color={theme.onBrand}>{price}</T>
            {!!regular && <T size={12} color={withAlpha(theme.onBrand, 0.7)} style={{ textDecorationLine: "line-through" }}>{regular}</T>}
          </View>}
        </View>
      </Pressable>
      <View accessible accessibilityRole="timer" accessibilityLabel={clock.spoken} testID={`${testID}-clock`}
        style={{ ...rtlRow, justifyContent: "space-between", gap: 8, paddingVertical: 8, paddingHorizontal: 12, borderRadius: theme.radius.md, backgroundColor: withAlpha(theme.onBrand, 0.12) }}>
        <View style={{ ...rtlRow, gap: 6 }}>
          {icons?.clock?.(theme.gold)}
          <T size={13} color={theme.onBrand}>ينتهي بعد</T>
        </View>
        {/* Hours, minutes and seconds read left to right in fixed-width figures, so the row never shifts. */}
        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          {parts.map((p, i) => (
            <React.Fragment key={i}>
              {i > 0 && <T size={16} bold color={theme.gold}>:</T>}
              <View style={{ minWidth: Math.round(30 * k), paddingVertical: 2, borderRadius: 6, backgroundColor: withAlpha(theme.onBrand, 0.14), alignItems: "center" }}>
                <T size={16} bold center color={theme.onBrand} style={{ fontVariant: ["tabular-nums"] }}>{p}</T>
              </View>
            </React.Fragment>
          ))}
        </View>
      </View>
      {live.remaining != null && live.total_limit != null && <T size={12.5} bold color={theme.gold}>{clearanceLeftText(live.remaining)}</T>}
      {deals.next && <View style={{ ...rtlRow, gap: 6 }} testID={`${testID}-next`}>
        {icons?.next?.(withAlpha(theme.onBrand, 0.75))}
        <T size={12.5} color={withAlpha(theme.onBrand, 0.8)} numberOfLines={1} style={{ flexShrink: 1 }}>{dailyNextText(deals.next)}</T>
      </View>}
    </Animated.View>
  );
}

/** A bundle on sale: its parts, the struck sum, the bundle price and the saving, and «أضف الباقة». */
export function ComboCard({ combo, money, voice = "her", inCart = 0, index = 0, icons, busy = false, onAdd, onHaptic, testID, style }: {
  combo: Combo; money: (n: number) => string; voice?: Voice;
  /** Whole bundles the cart holds now (comboSets). */
  inCart?: number; index?: number;
  icons?: { image?: (color: string) => ReactNode; add?: (color: string) => ReactNode; clock?: (color: string) => ReactNode };
  busy?: boolean; onAdd?: () => void; onHaptic?: HapticHandler; testID?: string; style?: StyleProp<ViewStyle>;
}) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const k = theme.textScale ?? 1;
  const id = testID ?? `combo-${combo.id}`;
  const arrival = useArrival(Math.min(index, 6) * dealTiming.stagger);
  const press = useRef(new Animated.Value(1)).current;
  const pop = useRef(new Animated.Value(1)).current;
  const last = useRef(inCart);
  useEffect(() => {
    if (inCart > last.current) {
      onHaptic?.("success");
      if (!reduced) { pop.setValue(0.6); Animated.timing(pop, { toValue: 1, duration: dealTiming.pop, easing: ease.pop, useNativeDriver: native }).start(); }
    }
    last.current = inCart;
  }, [inCart, onHaptic, pop, reduced]);
  const thumb = Math.round(44 * k);
  const add = voice === "her" ? "أضيفي الباقة" : "أضف الباقة";
  return (
    <Animated.View testID={id} style={[{ borderRadius: theme.radius.lg, borderWidth: 1, borderColor: withAlpha(theme.gold, 0.6), backgroundColor: theme.surface,
      padding: theme.density === "compact" ? 12 : 14, gap: 10 }, arrival, style]}>
      <View style={{ ...rtlRow, justifyContent: "space-between", gap: 8, alignItems: "flex-start" }}>
        <T size={15.5} bold style={{ flex: 1, minWidth: 0 }} accessibilityRole="header">{combo.title}</T>
        <OfferTag label={`وفّر ${comboSavingRate(combo)}%`} tone="deal" size="small" accessibilityLabel={`توفير ${comboSavingRate(combo)} بالمئة`} />
      </View>
      <View style={{ ...rtlRow, gap: 8, flexWrap: "wrap" }} accessible accessibilityRole="text" accessibilityLabel={`منتجات الباقة: ${comboPartsText(combo)}`}>
        {combo.parts.map((p) => (
          <View key={p.product_id} style={{ ...rtlRow, gap: 6 }}>
            <View aria-hidden style={{ width: thumb, height: thumb, borderRadius: theme.radius.sm, backgroundColor: theme.surfaceAlt, overflow: "hidden", alignItems: "center", justifyContent: "center" }}>
              {p.image ? <Image source={{ uri: p.image }} accessible={false} resizeMode="cover" style={{ width: thumb, height: thumb }} /> : icons?.image?.(theme.inkSoft)}
            </View>
            <T size={12.5} numberOfLines={2} style={{ maxWidth: Math.round(110 * k) }}>{p.qty > 1 ? `${p.name} ×${p.qty}` : p.name}</T>
          </View>
        ))}
      </View>
      {!!combo.description && <T size={12.5} color={theme.inkSoft}>{combo.description}</T>}
      <View style={{ ...rtlRow, justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
        <View accessible accessibilityRole="text" accessibilityLabel={`سعر الباقة ${money(combo.price)} بدل ${money(combo.regular_price)}، توفير ${money(combo.saving)}`} style={{ gap: 2 }}>
          <View style={{ ...rtlRow, gap: 6 }}>
            <T size={18} bold color={theme.brand}>{money(combo.price)}</T>
            <T size={12.5} color={theme.inkSoft} style={{ textDecorationLine: "line-through" }}>{money(combo.regular_price)}</T>
          </View>
          <T size={12.5} bold color={theme.goldInk}>{`يوفّر الزبون ${money(combo.saving)}`}</T>
        </View>
        <View style={{ ...rtlRow, gap: 8 }}>
          {inCart > 0 && <Animated.View style={{ transform: [{ scale: pop }] }} accessible accessibilityRole="text" accessibilityLiveRegion="polite" testID={`${id}-in-cart`}>
            <T size={12.5} bold color={theme.brand}>{inCart === 1 ? "في السلة" : `في السلة ×${inCart}`}</T>
          </Animated.View>}
          {onAdd && <Animated.View style={{ transform: [{ scale: press }] }}>
            <Pressable testID={`${id}-add`} accessibilityRole="button" accessibilityLabel={`${add} «${combo.title}»`} accessibilityState={{ busy, disabled: busy }} disabled={busy}
              onPressIn={() => pressTo(press, 0.97, duration.press, reduced)} onPressOut={() => pressTo(press, 1, duration.press, reduced)} onPress={onAdd}
              style={({ pressed }) => ({ ...rtlRow, gap: 6, minHeight: touch, paddingHorizontal: 16, borderRadius: theme.radius.md,
                backgroundColor: pressed ? withAlpha(theme.brand, 0.85) : theme.brand, opacity: busy ? 0.6 : 1 })}>
              {icons?.add?.(theme.onBrand)}
              <T size={14.5} bold color={theme.onBrand} numberOfLines={1}>{add}</T>
            </Pressable>
          </Animated.View>}
        </View>
      </View>
      <OfferCountdown endsAt={combo.ends_at} size={12} icon={icons?.clock} />
    </Animated.View>
  );
}

export { halfWords };
