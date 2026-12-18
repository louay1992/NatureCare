// The icons and the card shape of an offer in the customer app (src/model.ts productOffers; the kit's OfferPitch): one
// mark per kind, in the tag's own ink, so a glance tells a gift from a free piece, a discount or free delivery.
import React from "react";
import { BadgePercent, CircleCheck, CirclePlus, Gift, PackagePlus, Tags, Truck } from "lucide-react-native";
import { offerInk } from "@naturecare/ui/src/OfferPitch";
import type { TileOffer } from "@naturecare/ui/src/Showcase";
import type { OfferPitchIcon } from "@naturecare/ui/src/offerPitch";
import { useUITheme } from "@naturecare/ui/src/theme";
import type { ProductOffer } from "./model";

const MARKS = { percent: BadgePercent, free: PackagePlus, gift: Gift, half: Tags, truck: Truck } as const;

export function OfferMark({ icon, size = 12, color }: { icon: OfferPitchIcon; size?: number; color: string }) {
  const Mark = MARKS[icon];
  return <Mark size={size} color={color} strokeWidth={2.2} aria-hidden />;
}

/** The nudge's marks: a plus while a piece is still missing (what she does next), a check once the offer is reached. */
export function NudgeMarks({ color, done }: { color: string; done: string }) {
  return { icon: <CirclePlus size={16} color={color} strokeWidth={2.2} aria-hidden />, doneIcon: <CircleCheck size={18} color={done} strokeWidth={2.4} aria-hidden /> };
}

/** The card's offer: the first one on the product, with its mark on the tag and beside the terms. */
export function useTileOffer() {
  const theme = useUITheme();
  return (offer: ProductOffer | undefined): TileOffer | undefined => offer && {
    label: offer.label, spoken: offer.spoken, terms: offer.terms, saving: offer.saving, tone: offer.tone,
    icon: <OfferMark icon={offer.icon} size={11} color={offerInk(theme, offer.tone)} />,
    termsIcon: <OfferMark icon={offer.icon} size={13} color={offer.tone === "brand" ? theme.brand : theme.goldInk} />,
  };
}
