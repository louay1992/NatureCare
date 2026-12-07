// A sachet on an order line (docs/packs.ar.md; server 20261207090000), under the line in the order card and the
// delivery sheet: «ظرف · العلبة فيها 10 ظروف», so the captain hands sachets, not boxes. An information badge with its
// word (colour is never the only signal); like the offer tags, it is read with its line and never moves on its own.
// Nothing for any other product, or from an older read.
import React from "react";
import { View } from "react-native";
import { MeaningBadge } from "@naturecare/ui";
import { sachetLine } from "../domain/packs";
import type { Item } from "../domain/types";

export function PackLine({ item }: { item: Pick<Item, "id" | "products"> }) {
  const label = sachetLine(item.products);
  if (!label) return null;
  return (
    <View style={{ flexDirection: "row-reverse", paddingBottom: 6 }}>
      <MeaningBadge meaning="info" icon label={label} testID={"sachet-line-" + item.id} />
    </View>
  );
}
