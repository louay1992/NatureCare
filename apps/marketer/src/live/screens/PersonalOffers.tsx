import React from "react";
import { View } from "react-native";
import { BadgePercent, CircleCheck } from "lucide-react-native";
import { Card, Txt } from "../../design/kit";
import { space } from "../../design/tokens";
import { usePalette } from "../../design/Theme";
import { formatMoney } from "../../design/format";
import { nextOffer, offerBenefit, type AppliedOffer, type Offer } from "../balance";

// Management's offers for paying from the balance, stated plainly: every tier, the one the basket already reaches,
// and how much more reaches the next. Amounts follow the owner's hide-amounts preference.
export function OffersCard({ offers, items, applied, hidden = false }: { offers?: Offer[]; items: number; applied?: AppliedOffer; hidden?: boolean }) {
  const color = usePalette();
  if (!offers?.length) return null;
  const money = (n: number) => (hidden ? "••••" : formatMoney(n));
  const next = nextOffer(offers, items);
  const reached = applied?.offer;
  return (
    <Card tone="gold" style={{ gap: space.sm }}>
      <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: space.sm }}>
        <BadgePercent size={20} color={color.gold} />
        <Txt style={{ fontFamily: "ArabicBold" }} accessibilityRole="header">عروض الدفع من الرصيد</Txt>
      </View>
      {reached ? (
        <Txt tone="success" accessibilityLiveRegion="polite">
          حصلتِ على عرض: {offerBenefit(reached)}{applied && applied.discount + applied.deliveryDiscount > 0 && !hidden ? ` · توفّرين ${formatMoney(applied.discount + applied.deliveryDiscount)}` : ""}.
        </Txt>
      ) : (
        <Txt tone="soft">اشتري من رصيدك بقيمة أعلى لتحصلي على خصم أو توصيل مجاني.</Txt>
      )}
      {next && (
        <Txt kind="small" tone="brand" accessibilityLiveRegion="polite">
          {hidden ? "أضيفي منتجات" : `أضيفي ${formatMoney(Number(next.min) - items)}`} لتصلي إلى {offerBenefit(next)}.
        </Txt>
      )}
      <View style={{ gap: space.xs }}>
        {offers.map((offer) => {
          const active = reached != null && Number(reached.min) === Number(offer.min);
          return (
            <View key={String(offer.min)} accessible accessibilityLabel={`عند شراء ${money(offer.min)} فأكثر: ${offerBenefit(offer)}${active ? "، العرض الحالي" : ""}`}
              style={{ flexDirection: "row-reverse", alignItems: "center", gap: space.sm }}>
              {active ? <CircleCheck size={16} color={color.success} /> : <View style={{ width: 16 }} />}
              <Txt kind="small" tone={active ? "success" : "soft"} style={{ flex: 1, fontFamily: active ? "ArabicBold" : undefined }}>
                عند شراء {money(offer.min)} فأكثر: {offerBenefit(offer)}{offer.label ? ` · ${offer.label}` : ""}
              </Txt>
            </View>
          );
        })}
      </View>
    </Card>
  );
}
