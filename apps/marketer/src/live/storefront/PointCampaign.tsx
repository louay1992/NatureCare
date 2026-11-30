import React, { useEffect, useState } from "react";
import { View } from "react-native";
import { Sparkles } from "lucide-react-native";
import { Txt } from "../../design/kit";
import { usePalette } from "../../design/Theme";
import type { Product } from "../model";
export function PointCampaign({
  product,
  qty = 1,
  compact = false,
}: {
  product: Product;
  qty?: number;
  compact?: boolean;
}) {
  const c = usePalette(),
    [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(t);
  }, []);
  const campaigns =
      product.point_campaigns?.filter((x) => Date.parse(x.ends_at) > now) ?? [],
    bonus = campaigns.reduce((sum, x) => sum + x.extra_points, 0);
  if (!bonus) return null;
  return (
    <View
      style={{
        padding: 12,
        borderRadius: 14,
        backgroundColor: c.brandSoft,
        gap: 4,
      }}
    >
      <View
        style={{ flexDirection: "row-reverse", gap: 8, alignItems: "center" }}
      >
        <Sparkles color={c.brand} size={18} aria-hidden />
        <Txt kind="small" tone="brand">
          {(product.marketer_points ?? 0) * qty} أساسية + {bonus * qty} نقطة
          إضافية
        </Txt>
      </View>
      {!compact && (
        <Txt kind="caption" tone="soft">
          {campaigns.map((x) => x.title).join(" · ")} · تثبت النقاط عند إنشاء
          الطلب وتستحق عند التسليم.
        </Txt>
      )}
    </View>
  );
}
