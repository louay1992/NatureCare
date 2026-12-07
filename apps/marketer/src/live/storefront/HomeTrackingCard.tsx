import React, { useState } from "react";
import { Pressable, View } from "react-native";
import { Check, ChevronDown } from "lucide-react-native";
import { Txt } from "../../design/kit";
import { space, touch } from "../../design/tokens";
import { usePalette } from "../../design/Theme";
import { OrderTrackingCard } from "./OrderTrackingCard";
import { rtlRow, Sheet } from "./controls";
import { trackingPresentation, type OrderTracking } from "./orderTracking";

export function HomeTrackingCard({ rows, hidden, stale, open, navigation }: {
  navigation?: React.ReactNode;
  rows: OrderTracking[]; hidden: boolean; stale: boolean; open: (id: string) => void;
}) {
  const [selected, select] = useState<string>();
  const [choosing, choose] = useState(false);
  const color = usePalette();
  const index = Math.max(0, rows.findIndex((row) => row.id === selected));
  const row = rows[index];
  if (!row) return null;
  return <View>
    <OrderTrackingCard navigation={navigation} order={row} hidden={hidden} stale={stale} open={() => open(row.id)} selector={rows.length > 1 &&
      <Pressable accessibilityRole="button" accessibilityLabel="اختيار طلب للمتابعة" accessibilityState={{ expanded: choosing }} onPress={() => choose(true)}
        // On the dark hero the white veil thickens under the finger, as the occasion line in PlusHeader does.
        style={({ pressed }) => ({ ...rtlRow, minHeight: touch, paddingHorizontal: space.sm, borderRadius: 16, gap: 4, backgroundColor: pressed ? "rgba(255,255,255,0.20)" : "rgba(255,255,255,0.12)" })}>
        <Txt kind="caption" tone="onHero">الطلب {index + 1} من {rows.length}</Txt><ChevronDown size={16} color={color.onHero} />
      </Pressable>} />
    {choosing && <Sheet title="اختاري طلباً للمتابعة" onClose={() => choose(false)}>
      {rows.map((item) => <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={`متابعة الطلب ${item.order_no}`}
        accessibilityState={{ selected: item.id === row.id }} onPress={() => { select(item.id); choose(false); }}
        style={({ pressed }) => ({ ...rtlRow, gap: space.sm, minHeight: 64, borderRadius: 18, padding: space.md,
          backgroundColor: item.id === row.id ? color.brandSoft : pressed ? color.surfaceAlt : color.surface })}>
        <View style={{ flex: 1 }}><Txt>طلب رقم {item.order_no}</Txt><Txt kind="caption" tone="soft">{trackingPresentation(item).title}</Txt></View>
        {item.id === row.id && <Check size={20} color={color.brand} />}
      </Pressable>)}
    </Sheet>}
  </View>;
}
