import React from "react";
import { Animated, Pressable, ScrollView, View } from "react-native";
import { ArrowLeft, BadgePercent, CircleCheck, Package } from "lucide-react-native";
import { useOfferNudge, withAlpha } from "@naturecare/ui";
import { Card, Empty, Txt } from "../../design/kit";
import { radius, space, touch } from "../../design/tokens";
import { usePalette } from "../../design/Theme";
import { useKitHaptics } from "../../design/Feedback";
import { formatMoney } from "../../design/format";
import { isProductOffer, nextOffer, offerBenefit, offerCondition, sameTier, type AppliedOffer, type Offer } from "../balance";

// «عروض التسوق من الرصيد»: management's offers for paying from the balance, shown to every account that can buy from it.
// Each offer is stated plainly: what the purchase must reach and what it earns. Amounts follow the hide-amounts preference.

/** Inside the checkout: every tier, the ones the basket already reaches, and how much more reaches the next order tier.
 *  `items` is the amount that counts toward the order tiers: the lines without another offer (the engine's stacking rule). */
export function OffersCard({ offers, items, applied, hidden = false }: { offers?: Offer[]; items: number; applied?: AppliedOffer[]; hidden?: boolean }) {
  const color = usePalette();
  const haptic = useKitHaptics();
  const reached = applied ?? [];
  const got = reached.length > 0;
  // How far the basket has come: each order tier it passes (by its minimum) and each product offer it takes. A higher
  // level while an offer is already reached is a new reach (a higher tier) and lights the line again; a lower one (the
  // engine trading the order tier for a product offer, or a removed piece) swaps the words in place.
  const level = (offers ?? []).filter((offer) => !isProductOffer(offer) && Number(offer.min) <= items).length
    + reached.filter((a) => isProductOffer(a.offer)).length;
  const { reduced, enter, wash, check } = useOfferNudge(got, { level, onHaptic: haptic });
  if (!offers?.length) return null;
  const next = nextOffer(offers, items);
  const saving = reached.reduce((n, a) => n + a.discount + a.deliveryDiscount, 0);
  return (
    <Card tone="gold" style={{ gap: space.sm }}>
      <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: space.sm }}>
        <BadgePercent size={20} color={color.gold} />
        <Txt style={{ fontFamily: "ArabicBold" }} accessibilityRole="header">عروض التسوق من الرصيد</Txt>
      </View>
      {/* The card is the offers' gold already, so when the basket reaches a tier the light is behind this sentence, not a
          second gold strip (the kit's offer nudge, useOfferNudge); the negative margin keeps the words in line. */}
      <View style={{ borderRadius: radius.sm, overflow: "hidden", marginVertical: -4, marginHorizontal: -6 }}>
        <Animated.View aria-hidden pointerEvents="none" style={{ position: "absolute", top: 0, bottom: 0, left: 0, right: 0,
          backgroundColor: withAlpha(color.gold, 0.35), opacity: wash }} />
        <Animated.View style={{ flexDirection: "row-reverse", alignItems: "center", gap: space.sm, paddingVertical: 4, paddingHorizontal: 6, opacity: enter,
          transform: [{ translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [reduced ? 0 : 6, 0] }) }] }}>
          {got && <Animated.View style={{ transform: [{ scale: check }] }}><CircleCheck size={16} color={color.success} aria-hidden /></Animated.View>}
          {got ? (
            <Txt tone="success" accessibilityLiveRegion="polite" style={{ flex: 1, minWidth: 0 }}>
              حصلتِ على {reached.length > 1 ? "عروض" : "عرض"}: {reached.map((a) => offerBenefit(a.offer)).join(" · ")}{saving > 0 && !hidden ? ` · توفّرين ${formatMoney(saving)}` : ""}.
            </Txt>
          ) : (
            <Txt tone="soft" style={{ flex: 1, minWidth: 0 }}>اشتري من رصيدك لتحصلي على خصم أو توصيل مجاني.</Txt>
          )}
        </Animated.View>
      </View>
      {next && (
        <Txt kind="small" tone="brand" accessibilityLiveRegion="polite">
          {hidden ? "أضيفي منتجات" : `أضيفي ${formatMoney(Number(next.min) - items)}`} لتصلي إلى {offerBenefit(next)}.
        </Txt>
      )}
      <View style={{ gap: space.xs }}>
        {offers.map((offer, index) => {
          const active = reached.some((a) => sameTier(a.offer, offer));
          return (
            <View key={index} accessible accessibilityLabel={`${offerCondition(offer, hidden)}: ${offerBenefit(offer)}${active ? "، العرض الحالي" : ""}`}
              style={{ flexDirection: "row-reverse", alignItems: "center", gap: space.sm }}>
              {active ? <CircleCheck size={16} color={color.success} /> : <View style={{ width: 16 }} />}
              <Txt kind="small" tone={active ? "success" : "soft"} style={{ flex: 1, fontFamily: active ? "ArabicBold" : undefined }}>
                {offerCondition(offer, hidden)}: {offerBenefit(offer)}{offer.label ? ` · ${offer.label}` : ""}
              </Txt>
            </View>
          );
        })}
      </View>
      {offers.some((offer) => !isProductOffer(offer)) && (
        <Txt kind="caption" tone="soft">المنتجات التي عليها عرض آخر لا تُحسب في حد الطلب.</Txt>
      )}
    </Card>
  );
}

/** A doorway to the offers section, for the home page and the product gallery. */
export function OffersEntry({ offers, onPress, compact = false }: { offers: Offer[]; onPress: () => void; compact?: boolean }) {
  const color = usePalette();
  if (!offers.length) return null;
  const sample = offers.slice(0, 2);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`اطلعي على عروض التسوق من الرصيد، ${offers.length} عروض`} onPress={onPress}
      style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}>
      <Card tone="gold" style={{ gap: space.xs, minHeight: touch }}>
        <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: space.sm }}>
          <BadgePercent size={20} color={color.gold} aria-hidden />
          <Txt kind={compact ? "body" : "heading"} style={{ flex: 1, fontFamily: "ArabicBold" }} accessibilityRole="header">عروض التسوق من الرصيد</Txt>
          <ArrowLeft size={18} color={color.brand} aria-hidden />
        </View>
        <Txt kind="small" tone="brand">اطلعي على عروض التسوق من الرصيد</Txt>
        {!compact && sample.map((offer, index) => (
          <Txt key={index} kind="small" tone="soft">{offerCondition(offer)}: {offerBenefit(offer)}</Txt>
        ))}
      </Card>
    </Pressable>
  );
}

/** The offers page: tapping an offer takes the buyer to choose the products (the product itself for a product offer). */
export function OffersScreen({ offers, hidden = false, onPick }: { offers: Offer[]; hidden?: boolean; onPick: (offer: Offer) => void }) {
  const color = usePalette();
  if (!offers.length) return <Empty title="لا توجد عروض حالياً" body="عندما تضع الإدارة عروضاً للتسوق من الرصيد تظهر هنا." />;
  return (
    <ScrollView contentContainerStyle={{ padding: space.md, gap: space.md }}>
      <Txt kind="title" accessibilityRole="header">عروض التسوق من الرصيد</Txt>
      <Txt tone="soft">اشتري من رصيدك وتمتّعي بخصم أو توصيل مجاني. تتحمل الشركة قيمة العرض، ولا يتأثر ربح أحد.</Txt>
      {offers.map((offer, index) => (
        <Pressable key={index} accessibilityRole="button" onPress={() => onPick(offer)}
          accessibilityLabel={`${offerCondition(offer, hidden)}: ${offerBenefit(offer)}. ${isProductOffer(offer) ? "عرض المنتج" : "اختيار المنتجات"}`}
          style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}>
          <Card style={{ gap: space.sm }}>
            <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: space.sm }}>
              <View style={{ width: touch, height: touch, borderRadius: radius.pill, backgroundColor: color.goldSoft, alignItems: "center", justifyContent: "center" }}>
                {isProductOffer(offer) ? <Package size={22} color={color.brand} aria-hidden /> : <BadgePercent size={22} color={color.brand} aria-hidden />}
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Txt kind="heading" tone="brand">{offerBenefit(offer)}</Txt>
                {!!offer.label && <Txt kind="small" tone="soft">{offer.label}</Txt>}
              </View>
            </View>
            <Txt>{offerCondition(offer, hidden)}</Txt>
            <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: space.xs }}>
              <Txt kind="small" tone="brand" style={{ fontFamily: "ArabicBold" }}>{isProductOffer(offer) ? "عرض المنتج" : "اختيار المنتجات"}</Txt>
              <ArrowLeft size={16} color={color.brand} aria-hidden />
            </View>
          </Card>
        </Pressable>
      ))}
    </ScrollView>
  );
}
