import React, { useState } from "react";
import { View } from "react-native";
import { ChevronLeft, ChevronRight } from "lucide-react-native";
import { Txt } from "../../design/kit";
import { space } from "../../design/tokens";
import { OrderTrackingCard } from "./OrderTrackingCard";
import { IconButton, rtlRow } from "./controls";
import type { OrderTracking } from "./orderTracking";

export function HomeTrackingCard({ rows, hidden, stale, open }: {
  rows: OrderTracking[]; hidden: boolean; stale: boolean; open: (id: string) => void;
}) {
  const [selected, select] = useState<string>();
  const index = Math.max(0, rows.findIndex((row) => row.id === selected));
  const row = rows[index];
  if (!row) return null;
  return <View>
    <OrderTrackingCard order={row} hidden={hidden} stale={stale} open={() => open(row.id)} />
    {rows.length > 1 && <View style={{ ...rtlRow, justifyContent: "center", gap: space.sm }}>
      <IconButton icon={ChevronRight} label="الطلب المتتبّع السابق" dark onPress={() => select(rows[(index - 1 + rows.length) % rows.length].id)} />
      <Txt kind="caption" tone="onHero" accessibilityLiveRegion="polite">الطلب {index + 1} من {rows.length}</Txt>
      <IconButton icon={ChevronLeft} label="الطلب المتتبّع التالي" dark onPress={() => select(rows[(index + 1) % rows.length].id)} />
    </View>}
  </View>;
}
