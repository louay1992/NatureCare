import React, { useState } from "react";
import { View, Pressable, StyleSheet } from "react-native";
import { Calculator, ChevronDown, ChevronUp } from "lucide-react-native";
import { Landing } from "@naturecare/ui";
import { Txt } from "../../design/kit";
import { useCollectionPalette as usePalette } from "../collection/collectionPalette";
import { formatAmount, formatMoney } from "../../design/format";
import { font } from "../../design/tokens";
import { coverOf } from "../parts";
import type { Product } from "../model";
import { CatalogueImage } from "../imageCache/CatalogueImage";
import { equivalentPieces } from "./priceEquation";
import { rtlRow } from "./controls";

export function ProfitComparison({
  product,
  profit,
  qty,
  balanced,
}: {
  product: Product;
  profit: number | null;
  qty: number;
  balanced: { name: string; amount: number };
}) {
  const c = usePalette();
  const [open, toggle] = useState(false);
  const numbers = profit == null ? null : equivalentPieces(profit, qty, balanced.amount);
  const uri = product.media.find((m) => m.kind === "image")?.thumb || coverOf(product);
  const Arrow = open ? ChevronUp : ChevronDown;
  function row(title: string, count: number, gain: number, total: number) {
    return (
      <View style={[styles.row, { borderColor: c.line }]}>
        <View style={styles.between}>
          <Txt kind="small" style={styles.bold}>
            {title}
          </Txt>
          <Txt tone="brand" style={styles.bold}>
            {formatMoney(total)}
          </Txt>
        </View>
        <View style={styles.between}>
          <View style={[rtlRow, { flexWrap: "wrap", flexShrink: 1, gap: 2 }]}>
            {!!uri &&
              Array.from({ length: Math.min(count, 6) }, (_, j) => (
                <Landing key={j} ms={220} delay={j * 22} from="below">
                  <CatalogueImage source={uri} style={styles.preview} contentFit="contain" cachePolicy="memory-disk" />
                </Landing>
              ))}
            {!!uri && count > 6 && (
              <Txt kind="caption" tone="soft">
                +{formatAmount(count - 6)}
              </Txt>
            )}
          </View>
          <Txt kind="caption" tone="soft">
            {formatAmount(count)} × {formatMoney(gain)}
          </Txt>
        </View>
      </View>
    );
  }
  return (
    <View style={{ borderTopWidth: 1, borderColor: c.line }}>
      <Pressable
        testID="profit-comparison"
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        aria-expanded={open}
        style={({ pressed }) => [rtlRow, { minHeight: 45, gap: 7, opacity: pressed ? 0.65 : 1 }]}
        onPress={() => toggle(!open)}
      >
        <Calculator size={17} color={c.brand} />
        <Txt kind="small" tone="brand" style={[styles.bold, { flex: 1 }]}>
          كم قطعة تعوّض فرق الربح؟
        </Txt>
        <Arrow size={16} color={c.brand} />
      </Pressable>
      {open &&
        (numbers && profit != null ? (
          <>
            {row("اختياركِ", qty, profit, numbers.target)}
            {row(balanced.name, numbers.count, balanced.amount, numbers.total)}
            <View style={{ backgroundColor: c.brandSoft, borderRadius: 14, padding: 12, gap: 4 }}>
              <Txt kind="small">
                {profit === balanced.amount
                  ? "اختياركِ يساوي ربح «" + balanced.name + "»."
                  : "أقل عدد على «" +
                    balanced.name +
                    "» يعطيكِ ربحاً مساوياً أو أكبر هو " +
                    formatAmount(numbers.count) +
                    (numbers.extra ? "، بزيادة " + formatMoney(numbers.extra) : "") +
                    "."}
              </Txt>
              <Txt kind="caption" tone="soft">
                مقارنة حسابية للقطع المدفوعة فقط.
              </Txt>
            </View>
          </>
        ) : (
          <Txt kind="small" tone="soft">
            {profit === 0
              ? "ربحكِ صفر مهما كان عدد القطع المباعة."
              : balanced.amount === 0
                ? "لا يمكن حساب المقارنة مع ربح صفري."
                : "أدخلي سعراً ضمن المجال أولاً."}
          </Txt>
        ))}
    </View>
  );
}
const styles = StyleSheet.create({
  row: { borderTopWidth: 1, paddingVertical: 10, gap: 8 },
  between: { ...rtlRow, justifyContent: "space-between", gap: 6, flexWrap: "wrap" },
  bold: { fontFamily: font.bold },
  preview: { width: 25, height: 33 },
});
