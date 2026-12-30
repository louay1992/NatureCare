// An order line's offer, in words under the line: in the order's card, the delivery and the order's details.
// - a time-limited discount (server 20261207020000): its title and discount, and the unit price beside the regular one struck;
// - a free-piece offer (server 20261207050000) by the line's role: the paid pieces of a bundle (a normal sale at the line's price), the product
//   that brings a gift, and a free piece with what brought it;
// - the half-price piece and a bundle's line, with the unit price struck.
// Nothing for a line without an offer, or from an older read.
import React from "react";
import { View } from "react-native";
import { L, LeafIcon, dealLineRegular, dealLineTag, discountLabel, discountSpoken, freeRoleTag, useLeaf } from "@naturecare/ui";
import { money } from "../domain/model";
import { freeItemNote, itemDeal, itemFree, itemOffer } from "../domain/offers";
import type { Item, Order } from "../domain/types";

export function OfferLine({ item, currency, order }: { item: Item; currency: string; order?: Pick<Order, "order_items"> }) {
  const c = useLeaf(), offer = itemOffer(item), free = offer ? undefined : itemFree(item), deal = offer || free ? undefined : itemDeal(item);
  if (!offer && !free && !deal) return null;
  const unit = Number(item.unit_price), gift = free?.role === "free", note = gift && order ? freeItemNote(order, item) : "";
  const tag = offer ? { label: `${offer.title}، ${discountLabel(offer)}`, spoken: `عرض «${offer.title}»، ${discountSpoken(offer)}` } : free ? freeRoleTag(free) : dealLineTag(item.offer);
  const base = gift ? null : (offer ?? free)?.regular_unit_price ?? dealLineRegular(item.offer), regular = base != null && base > unit ? money(base, "").trim() : "";
  // One piece at its regular price: the line already says the amount, so «للقطعة» would repeat it.
  const price = !gift && (Number(item.qty) !== 1 || !!regular), warn = free?.gift_removed && !gift, ink = warn ? c.warn : c.green;
  return (
    <View testID={(offer ? "offer-line-" : free ? `${free.role}-line-` : "deal-line-") + item.id} style={{ flexDirection: "row-reverse", flexWrap: "wrap", alignItems: "center", columnGap: 6, paddingBottom: 6 }}>
      {!!tag && <LeafIcon name={gift || free ? "gift" : "tag"} size={16} color={ink} />}
      {!!tag && <L size={13} weight={700} color={ink} accessibilityLabel={tag.spoken}>{tag.label}</L>}
      {!!note && <L size={13} color={c.muted} style={{ flexShrink: 1 }}>{note}</L>}
      {price && (
        <L size={13} color={c.muted} accessibilityLabel={`${money(unit, currency)} للقطعة${regular ? `، بدل ${regular}` : ""}`}>
          {`${money(unit, currency)} للقطعة`}{!!regular && <>{" بدل "}<L size={13} color={c.muted} style={{ textDecorationLine: "line-through" }}>{regular}</L></>}
        </L>
      )}
    </View>
  );
}
