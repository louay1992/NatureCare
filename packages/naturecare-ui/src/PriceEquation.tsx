// The price equation (owner's brief, 7 December 2026): «سعر المنتج + ربحك = سعر الزبون» in one row read right to left.
// The product's price on the right with «قبل ربحك» under it, her profit in the middle (the app draws its own input
// there), the customer's price on the left with «للقطعة»: the heaviest figure and the accent's colour, rolling like a
// fuel pump's counter (PumpCounter, brisk pace) when the profit changes. `+` and `=` sit between the columns.
//
// Narrow screens and long figures: the figures shrink to fit their column before anything wraps; the currency is drawn
// once (on the customer's price) when the columns are tight; with very large text the row breaks into two lines, the
// customer's price on the second, still read right to left. A screen reader hears the whole row as one sentence with
// every amount named (`accessibilityLabel`), never the bare digits.
import React, { useState, type ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { PumpCounter } from "./PumpCounter";
import { pumpFigure } from "./drum";
import { useUITheme } from "./theme";
import { rtlRow, T, useType } from "./internal";

export type PriceEquationProps = {
  /** The product's price for her, before her profit. */
  base: number;
  /** The customer's price for one piece; null shows «—» (the profit is empty, unreadable or above the cap). */
  customer: number | null;
  /** Her profit's input, drawn by the app in the middle column. */
  profit: ReactNode;
  /** Under the product's price: «قبل ربحك», or the offer's struck regular price. */
  baseNote?: ReactNode;
  labels?: { base: string; profit: string; customer: string; customerNote: string };
  currency?: string;
  /** The whole row for a screen reader. */
  accessibilityLabel: string;
  /** No rolling (an amount that must not move, or reduced motion handled by the app). */
  still?: boolean;
  testID?: string;
};

const DEFAULT_LABELS = { base: "سعر المنتج", profit: "ربحك", customer: "سعر الزبون", customerNote: "للقطعة" };

export function PriceEquation({ base, customer, profit, baseNote, labels = DEFAULT_LABELS, currency = "ل.س", accessibilityLabel, still, testID }: PriceEquationProps) {
  const theme = useUITheme();
  const { px } = useType();
  const [width, setWidth] = useState(0);
  const scale = theme.textScale ?? 1;
  // Two lines only when the text is very large on a narrow card: the columns would squeeze the input below a thumb.
  const stacked = width > 0 && width / scale < 300;
  const figures = Math.max(pumpFigure(base).length, pumpFigure(customer ?? 0).length);
  // The customer's column takes about 40% of the row (all of it when stacked); its figure shrinks to fit.
  const room = stacked ? width - 24 : width * 0.4 - 12;
  const fit = (share: number, chars: number, max: number, min: number) =>
    Math.max(min, Math.min(max, Math.floor(share / (chars * 0.62 + 1.6) / Math.min(scale, 1.3))));
  const customerSize = width ? fit(room, figures, 30, 17) : 26;
  // The currency is drawn once for the row when the columns are tight.
  const tight = !stacked && (width / scale < 360 || figures > 7);
  const baseSize = width ? fit(stacked ? width / 2 - 24 : width * 0.3 - 8, pumpFigure(base).length + (tight ? 0 : 2), 19, 14) : 18;
  const sign = (char: string) => (
    <Text allowFontScaling={false} accessible={false} style={[styles.sign, { color: theme.inkSoft, fontSize: px(18), fontFamily: theme.font.bold }]}>{char}</Text>
  );
  const baseColumn = (
    <View style={[styles.column, stacked && styles.half]} accessible={false} importantForAccessibility="no-hide-descendants">
      <T size={12} color={theme.inkSoft} numberOfLines={1}>{labels.base}</T>
      <Text allowFontScaling={false} numberOfLines={1} style={[styles.figure, { color: theme.ink, fontSize: baseSize, fontFamily: theme.font.bold, fontWeight: theme.font.bold ? undefined : "700" }]}>
        {tight ? "" : <Text style={[styles.unit, { fontSize: Math.round(baseSize * 0.55), color: theme.inkSoft }]}>{currency} </Text>}{pumpFigure(base)}
      </Text>
      {typeof baseNote === "string" ? <T size={11} color={theme.inkSoft} numberOfLines={1}>{baseNote}</T> : baseNote}
    </View>
  );
  const profitColumn = (
    <View style={[styles.column, styles.profit, stacked && styles.half]}>
      <T size={12} color={theme.success} bold numberOfLines={1} accessible={false} importantForAccessibility="no">{labels.profit}</T>
      {profit}
    </View>
  );
  const customerColumn = (
    <View style={[styles.column, styles.customer, stacked && styles.wide, { backgroundColor: theme.brandSoft, borderRadius: theme.radius.md }]}
      accessible={false} importantForAccessibility="no-hide-descendants">
      <T size={12} color={theme.brand} bold numberOfLines={1}>{labels.customer}</T>
      {customer == null
        ? <Text allowFontScaling={false} style={[styles.figure, { color: theme.brand, fontSize: customerSize, lineHeight: Math.round(customerSize * 1.25), fontFamily: theme.font.bold }]}>—</Text>
        : <PumpCounter value={customer} color={theme.brand} size={customerSize} currency={currency} pace="brisk" still={still} accessible={false} testID={testID ? `${testID}-customer` : undefined} />}
      <T size={11} color={theme.brand} numberOfLines={1}>{labels.customerNote}</T>
    </View>
  );
  return (
    <View testID={testID} onLayout={(e) => setWidth(e.nativeEvent.layout.width)} accessible={false}>
      {/* The sentence a screen reader hears for the row; the input stays its own stop. */}
      <View accessible accessibilityLabel={accessibilityLabel} style={StyleSheet.absoluteFill} pointerEvents="none" />
      {stacked ? (
        <View style={styles.stack}>
          <View style={styles.row}>{baseColumn}{sign("+")}{profitColumn}</View>
          <View style={styles.row}>{sign("=")}{customerColumn}</View>
        </View>
      ) : (
        <View style={styles.row}>{baseColumn}{sign("+")}{profitColumn}{sign("=")}{customerColumn}</View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 8 },
  row: { ...rtlRow, alignItems: "stretch", gap: 4 },
  column: { flex: 1, minWidth: 0, alignItems: "center", justifyContent: "center", gap: 2, paddingVertical: 6 },
  half: { flex: 1 },
  wide: { flex: 1 },
  profit: { flex: 1.05 },
  customer: { flex: 1.35, paddingHorizontal: 6 },
  figure: { textAlign: "center", fontVariant: ["tabular-nums"], writingDirection: "ltr" },
  unit: { fontVariant: ["tabular-nums"] },
  sign: { alignSelf: "center", width: 14, textAlign: "center" },
});
