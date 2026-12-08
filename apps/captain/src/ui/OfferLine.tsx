// An order line's offer, under the line in the order card, the delivery sheet and the order's details:
// - a time-limited discount (offers phase 2, server 20261207020000): the offer's tag by its title and the unit price with
//   the regular one struck;
// - a free-piece offer (phase 5, server 20261207050000), by the line's role: the paid pieces of a bundle «1+1 · العنوان»
//   (a normal sale at the line's price, owner 7 December 2026), the product that brings a gift «يجلب هدية · العنوان», a free piece «مجاناً» with what
//   brought it («هدية مع زيت الأرغان»).
// - the half-price piece «نصف السعر» and a bundle's line «باقة» (8 December 2026), with the unit price struck.
// Nothing for a line without an offer, or from an older read. Still: it is read with its line.
import React from "react";
import { View } from "react-native";
import { DealLineTag, FreeLineTag, OfferLineTag, OfferPrice, dealLineRegular } from "@naturecare/ui";
import { Text, useTheme } from "./primitives";
import { money } from "../domain/model";
import { freeItemNote, itemDeal, itemFree, itemOffer } from "../domain/offers";
import type { Item, Order } from "../domain/types";

export function OfferLine({ item, currency, order }: { item: Item; currency: string; order?: Pick<Order, "order_items"> }) {
  const { colors } = useTheme();
  const offer = itemOffer(item);
  const free = offer ? undefined : itemFree(item);
  // The half-price piece and a bundle's line (8 December 2026): their own tag, the unit price struck from its regular.
  const deal = offer || free ? undefined : itemDeal(item);
  if (!offer && !free && !deal) return null;
  const unit = Number(item.unit_price);
  if (free?.role === "free") {
    const note = order ? freeItemNote(order, item) : "";
    return (
      <View testID={"free-line-" + item.id} style={{ flexDirection: "row-reverse", flexWrap: "wrap", alignItems: "center", gap: 6, paddingBottom: 6 }}>
        <FreeLineTag offer={free} />
        {!!note && <Text style={{ color: colors.muted, fontSize: 12, flexShrink: 1 }}>{note}</Text>}
      </View>
    );
  }
  const base = (offer ?? free)?.regular_unit_price ?? dealLineRegular(item.offer);
  const regular = base != null && base > unit ? money(base, "") : undefined;
  return (
    <View testID={(offer ? "offer-line-" : free ? `${free.role}-line-` : "deal-line-") + item.id} style={{ flexDirection: "row-reverse", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 6, paddingBottom: 6 }}>
      {offer ? <OfferLineTag offer={offer} /> : free ? <FreeLineTag offer={free} /> : <DealLineTag offer={item.offer} />}
      {/* One piece at its regular price: the line already says the amount, so «للقطعة» would repeat it. */}
      {(Number(item.qty) !== 1 || regular) && <OfferPrice size="compact" label="للقطعة" color={colors.muted} amount={money(unit, currency)} regular={regular} />}
    </View>
  );
}
