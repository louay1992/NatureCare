// The pieces of a time-limited discount that both apps draw the same way (offers phase 2), around OfferPrice:
// - DiscountTag: «−20%» or «خصم 10,000», the solid gold tag (OfferTag's `deal` tone).
// - OfferCountdown: «ينتهي خلال 5 س 20 د» under 72 hours, «حتى الخميس» within the week, a date after; nothing without an
//   end. Its words change once a minute at most (countdownTick) and are never announced as they change.
// - OfferStock: «بقي 7 قطع» when 20 pieces or fewer are left of the whole offer.
// - OfferLineTag: an order line's offer, by its title, with the discount («عرض الشتاء · −20%»).
// - OfferPanel: the product page's block: title, discount, description, how long, how many left, per-order limit.
// - OfferSavings: «وفّرت للزبونة 12,500 ل.س», counted with the kit's rolling figures.
// Motion: none of these move on their own (tags are read with the card; a countdown is information, not a ticker). The
// savings figure rolls to a new value through PumpCounter, which is still under reduced motion.
import React, { useEffect, useState, type ReactNode } from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";
import { OfferTag, type OfferTagSize } from "./OfferTag";
import { PumpCounter } from "./PumpCounter";
import { useUITheme } from "./theme";
import { T, rtlRow } from "./internal";
import { withAlpha } from "./color";
import { countdownTick, discountLabel, grouped, discountSpoken, offerCountdown, perOrderLabel, remainingHint, type OfferDiscount, type PublicOffer } from "./offer";

export function DiscountTag({ offer, size = "regular", short = false, icon, testID, style }: {
  offer: OfferDiscount; size?: OfferTagSize;
  /** A narrow place (a compact row's pill): an amount reads «−10,000» instead of «خصم 10,000». */
  short?: boolean;
  icon?: ReactNode; testID?: string; style?: StyleProp<ViewStyle>;
}) {
  return <OfferTag label={discountLabel(offer, { short })} accessibilityLabel={discountSpoken(offer)} tone="deal" size={size} icon={icon} testID={testID ?? "discount-tag"} style={style} />;
}

/** The time left on the phone's clock, looked at again only when its words can change. */
export function useOfferCountdown(endsAt: string | null | undefined, onEnd?: () => void) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    setNow(Date.now());
    let timer: ReturnType<typeof setTimeout> | undefined;
    const plan = () => {
      const wait = countdownTick(endsAt, Date.now());
      if (wait == null) return;
      timer = setTimeout(() => {
        const at = Date.now();
        setNow(at);
        if (countdownTick(endsAt, at) == null) onEnd?.();
        else plan();
      }, wait);
    };
    plan();
    return () => { if (timer) clearTimeout(timer); };
    // onEnd is read when the offer ends; a new function each render must not restart the clock.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [endsAt]);
  return offerCountdown(endsAt, now);
}

export function OfferCountdown({ endsAt, size = 12, icon, onEnd, color, short = false, testID, style }: {
  endsAt: string | null | undefined; size?: number;
  /** A narrow card: the time alone beside the icon («5 س 20 د»); the spoken words stay whole. */
  short?: boolean;
  /** Drawn before the words, in the countdown's colour (the app's clock icon). */
  icon?: (color: string) => ReactNode;
  /** Called once when the offer ends while it is on screen (the app may quote again). */
  onEnd?: () => void;
  /** The calm colour (urgent and ended use the theme's warning). */
  color?: string;
  testID?: string; style?: StyleProp<ViewStyle>;
}) {
  const theme = useUITheme();
  const countdown = useOfferCountdown(endsAt, onEnd);
  if (!countdown) return null;
  const ink = countdown.urgent ? theme.warning : color ?? theme.inkSoft;
  return (
    <View testID={testID ?? "offer-countdown"} accessible accessibilityRole="text" accessibilityLabel={countdown.spoken}
      style={[{ ...rtlRow, gap: 4, minWidth: 0 }, style]}>
      {icon?.(ink)}
      <T size={size} bold={countdown.urgent} color={ink} numberOfLines={1} style={{ flexShrink: 1 }}>{short ? countdown.short : countdown.text}</T>
    </View>
  );
}

export function OfferStock({ remaining, size = 12, icon, testID, style }: {
  remaining: number | null | undefined; size?: number; icon?: (color: string) => ReactNode; testID?: string; style?: StyleProp<ViewStyle>;
}) {
  const theme = useUITheme();
  const hint = remainingHint(remaining);
  if (!hint) return null;
  return (
    <View testID={testID ?? "offer-stock"} accessible accessibilityRole="text" accessibilityLabel={hint} style={[{ ...rtlRow, gap: 4, minWidth: 0 }, style]}>
      {icon?.(theme.warning)}
      <T size={size} bold color={theme.warning} numberOfLines={1} style={{ flexShrink: 1 }}>{hint}</T>
    </View>
  );
}

/** An order line's offer: its title and discount on one gold tag, the title giving way first. */
export function OfferLineTag({ offer, icon, testID, style }: {
  offer: OfferDiscount & { title: string }; icon?: ReactNode; testID?: string; style?: StyleProp<ViewStyle>;
}) {
  return <OfferTag size="small" tone="gold" icon={icon} label={`${offer.title} · ${discountLabel(offer)}`}
    accessibilityLabel={`عرض «${offer.title}»، ${discountSpoken(offer)}`} testID={testID ?? "offer-line-tag"} style={style} />;
}

/** The product page's offer block. `limit` says what bounds her quantity when the offer does. */
export function OfferPanel({ offer, icons, onEnd, testID, style }: {
  offer: PublicOffer;
  icons?: { tag?: ReactNode; clock?: (color: string) => ReactNode; stock?: (color: string) => ReactNode; limit?: (color: string) => ReactNode };
  onEnd?: () => void; testID?: string; style?: StyleProp<ViewStyle>;
}) {
  const theme = useUITheme();
  const k = theme.textScale ?? 1;
  const pad = theme.density === "compact" ? 10 : 14;
  return (
    <View testID={testID ?? "offer-panel"} style={[{ borderRadius: theme.radius.md, borderWidth: 1, borderColor: withAlpha(theme.gold, 0.55),
      backgroundColor: withAlpha(theme.gold, 0.1), padding: pad, gap: 8 }, style]}>
      <View style={{ ...rtlRow, gap: 8, alignItems: "flex-start" }}>
        <DiscountTag offer={offer} icon={icons?.tag} />
        <T size={15} bold style={{ flex: 1, minWidth: 0 }} accessibilityRole="header">{offer.title}</T>
      </View>
      {!!offer.description && <T size={13} color={theme.inkSoft}>{offer.description}</T>}
      <View style={{ gap: 4 * k }}>
        <OfferCountdown endsAt={offer.ends_at} size={13} icon={icons?.clock} onEnd={onEnd} color={theme.ink} />
        {!offer.ends_at && <View accessible accessibilityRole="text" style={{ ...rtlRow, gap: 4 }}>{icons?.clock?.(theme.inkSoft)}<T size={13} color={theme.inkSoft}>عرض مستمر، بلا موعد انتهاء</T></View>}
        <OfferStock remaining={offer.remaining} size={13} icon={icons?.stock} />
        {offer.max_per_order != null && <View accessible accessibilityRole="text" style={{ ...rtlRow, gap: 4 }}>
          {icons?.limit?.(theme.inkSoft)}<T size={13} color={theme.inkSoft} style={{ flexShrink: 1 }}>{perOrderLabel(offer.max_per_order)}</T>
        </View>}
      </View>
    </View>
  );
}

/** What the customer saves on a quote, or nothing when she saves nothing. */
export function OfferSavings({ amount, label = "وفّرت للزبونة", currency = "ل.س", testID, style }: {
  amount: number; label?: string; currency?: string; testID?: string; style?: StyleProp<ViewStyle>;
}) {
  const theme = useUITheme();
  if (!(amount > 0)) return null;
  const figure = Math.round(amount * 100) / 100;
  return (
    <View testID={testID ?? "offer-savings"} accessible accessibilityRole="text" accessibilityLabel={`${label} ${grouped(figure)} ${currency}`.trim()}
      style={[{ ...rtlRow, justifyContent: "space-between", gap: 8, paddingVertical: 6, paddingHorizontal: 10, borderRadius: theme.radius.sm,
        backgroundColor: withAlpha(theme.gold, 0.14) }, style]}>
      <T size={13} bold color={theme.goldInk}>{label}</T>
      <PumpCounter value={figure} size={15} color={theme.goldInk} currency={currency} accessible={false} />
    </View>
  );
}
