// An order line sold on a time-limited discount (offers phase 2, server 20261207020000): the offer's tag by its title
// and the unit price with the regular one struck, under the line in the order card and the order's details. Nothing for
// a line without an offer, or from an older read.
import React from "react";
import { View } from "react-native";
import { OfferLineTag, OfferPrice } from "@naturecare/ui";
import { useTheme } from "./primitives";
import { money } from "../domain/model";
import { itemOffer } from "../domain/offers";
import type { Item } from "../domain/types";

export function OfferLine({ item, currency }: { item: Item; currency: string }) {
  const { colors } = useTheme();
  const offer = itemOffer(item);
  if (!offer) return null;
  const unit = Number(item.unit_price);
  const regular = offer.regular_unit_price != null && offer.regular_unit_price > unit ? money(offer.regular_unit_price, "") : undefined;
  return (
    <View testID={"offer-line-" + item.id} style={{ flexDirection: "row-reverse", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 6, paddingBottom: 6 }}>
      <OfferLineTag offer={offer} />
      <OfferPrice size="compact" label="للقطعة" color={colors.muted} amount={money(unit, currency)} regular={regular} />
    </View>
  );
}
