// The price equation (owner's briefs, 7 December 2026): «سعر المنتج + ربحك = سعر الزبون» in one row read right to left,
// inside the app's card. Three columns share one grid: the labels on one line, the three figures on one baseline, the
// notes («قبل ربحك», «للقطعة») on one line. The customer's price is the largest figure, in the brand colour on a calm
// green tint that runs the column's height; it rolls like a fuel pump's counter (PumpCounter, brisk pace) when the
// profit changes. Her profit is a field the app draws in the middle column, sized and lowered by the metrics given here.
//
// One baseline for figures of different sizes: each figure is centred in the same band, and a glyph run centred in its
// box sits its baseline (ascent − descent) / 2 of its size below the box's centre (BASELINE_SINK; Noto Sans Arabic:
// (1.374 − 0.738) / 2). A smaller figure is lowered by that share of the difference in size, so every baseline meets
// the customer's. Holds for any line height, since the glyphs are centred in it on Android, iOS and the web alike.
//
// Narrow screens and long figures: the figures shrink to fit their column before anything wraps; the currency is drawn
// once, on the customer's price. With very large text on a narrow card the row breaks into two lines, the customer's
// price on the second, still read right to left. A screen reader hears the whole row as one sentence with every amount
// named (`accessibilityLabel`), never the bare digits; the field stays its own stop.
import React, { useState, type ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { PumpCounter } from "./PumpCounter";
import { pumpFigure } from "./drum";
import { useUITheme } from "./theme";
import { rtlRow, T, touch } from "./internal";

/** (ascent − descent) / 2 of the figures' font, in ems: how far below its box's centre a centred run's baseline sits. */
export const BASELINE_SINK = 0.318;

/** What the app's profit field needs to sit on the row's baseline. */
export type ProfitMetrics = {
  /** The field's glyph size (the product's price uses the same). */
  size: number;
  /** The field's height, inside the figures' band. */
  height: number;
  /** How far (dp) to lower the field's text from its centre so its baseline meets the customer's price. */
  sink: number;
};

export type PriceEquationProps = {
  /** The product's price for her, before her profit. */
  base: number;
  /** The customer's price for one piece; null shows «—» (the profit is empty, unreadable or above the cap). */
  customer: number | null;
  /** Her profit's field, drawn by the app in the middle column with the metrics given. */
  profit: (metrics: ProfitMetrics) => ReactNode;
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
  const [width, setWidth] = useState(0);
  const textScale = theme.textScale ?? 1;
  const scale = Math.min(textScale, 1.3);
  // Two lines only when the text is very large on a narrow card: the columns would squeeze the field below a thumb.
  const stacked = width > 0 && width / textScale < 300;
  const baseDigits = pumpFigure(base).length;
  const customerDigits = Math.max(baseDigits, pumpFigure(customer ?? 0).length);
  // A figure's size: as large as its share of the row allows (about 0.6 em a digit), between its floor and ceiling.
  const fit = (room: number, chars: number, max: number, min: number) =>
    Math.max(min, Math.min(max, Math.floor(room / (chars * 0.6 + 1.2) / scale))) * scale;
  // The customer's column takes about 40% of the row (all of it when stacked), its currency included.
  const customerSize = Math.round(width ? fit(stacked ? width - 32 : width * 0.4 - 16, customerDigits + 2, 30, 18) : 28 * scale);
  // The product's price and her profit are peers: one size, smaller than the customer's.
  const figureSize = Math.round(width ? fit(stacked ? width / 2 - 40 : width * 0.28 - 20, baseDigits, 20, 14) : 19 * scale);
  const signSize = Math.round(18 * scale);
  const band = Math.max(Math.round(customerSize * 1.25), Math.round(touch * Math.min(scale, 1.15)) + 4);
  const sink = (size: number) => Math.round(BASELINE_SINK * (customerSize - size));
  const bold = { fontFamily: theme.font.bold, fontWeight: theme.font.bold ? undefined : ("700" as const) };

  const slot = (child: ReactNode) => <View style={[styles.slot, { height: band }]}>{child}</View>;
  // An empty line the height of a label or a note, so every column's band starts and ends at the same height.
  const blank = (size: number) => <T size={size} center accessible={false} importantForAccessibility="no">{" "}</T>;
  const sign = (char: string, edge: boolean) => (
    <View style={styles.signColumn} accessible={false} importantForAccessibility="no-hide-descendants">
      {blank(12)}
      {slot(<Text allowFontScaling={false} style={[styles.sign, bold, { color: edge ? theme.brand : theme.inkSoft, fontSize: signSize,
        lineHeight: Math.round(signSize * 1.25), transform: [{ translateY: sink(signSize) }] }]}>{char}</Text>)}
      {blank(11)}
    </View>
  );
  const baseColumn = (
    <View style={[styles.column, stacked && styles.half]} accessible={false} importantForAccessibility="no-hide-descendants">
      <T size={12} color={theme.inkSoft} center numberOfLines={1}>{labels.base}</T>
      {slot(<Text allowFontScaling={false} numberOfLines={1} style={[styles.figure, bold, { color: theme.ink, fontSize: figureSize,
        lineHeight: Math.round(figureSize * 1.25), transform: [{ translateY: sink(figureSize) }] }]}>{pumpFigure(base)}</Text>)}
      {baseNote == null ? blank(11) : typeof baseNote === "string" ? <T size={11} color={theme.inkSoft} center numberOfLines={1}>{baseNote}</T> : baseNote}
    </View>
  );
  const profitColumn = (
    <View style={[styles.column, styles.profit, stacked && styles.half]}>
      <T size={12} color={theme.success} bold center numberOfLines={1} accessible={false} importantForAccessibility="no">{labels.profit}</T>
      {slot(profit({ size: figureSize, height: band - 4, sink: sink(figureSize) }))}
      {blank(11)}
    </View>
  );
  const customerColumn = (
    <View style={[styles.column, styles.customer, stacked && styles.wide, { backgroundColor: theme.brandSoft, borderRadius: theme.radius.md }]}
      accessible={false} importantForAccessibility="no-hide-descendants">
      <T size={12} color={theme.brand} bold center numberOfLines={1}>{labels.customer}</T>
      {slot(customer == null
        ? <Text allowFontScaling={false} style={[styles.figure, bold, { color: theme.brand, fontSize: customerSize, lineHeight: Math.round(customerSize * 1.25) }]}>—</Text>
        : <PumpCounter value={customer} color={theme.brand} size={customerSize / scale} currency={currency} pace="brisk" still={still} accessible={false}
            testID={testID ? `${testID}-customer` : undefined} />)}
      <T size={11} color={theme.brand} center numberOfLines={1}>{labels.customerNote}</T>
    </View>
  );
  return (
    <View testID={testID} onLayout={(e) => setWidth(e.nativeEvent.layout.width)} accessible={false}>
      {/* The sentence a screen reader hears for the row; the field stays its own stop. */}
      <View accessible accessibilityLabel={accessibilityLabel} style={StyleSheet.absoluteFill} pointerEvents="none" />
      {stacked ? (
        <View style={styles.stack}>
          <View style={styles.row}>{baseColumn}{sign("+", false)}{profitColumn}</View>
          <View style={styles.row}>{sign("=", true)}{customerColumn}</View>
        </View>
      ) : (
        <View style={styles.row}>{baseColumn}{sign("+", false)}{profitColumn}{sign("=", true)}{customerColumn}</View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 8 },
  row: { ...rtlRow, alignItems: "stretch", gap: 2 },
  // Every column (the signs' too) has the same padding, label line and note line, so the bands share one height.
  column: { flex: 1, minWidth: 0, alignItems: "stretch", gap: 2, paddingVertical: 8 },
  slot: { alignItems: "center", justifyContent: "center" },
  half: { flex: 1 },
  wide: { flex: 1 },
  profit: { flex: 1.1, paddingHorizontal: 2 },
  customer: { flex: 1.45, paddingHorizontal: 6 },
  figure: { textAlign: "center", fontVariant: ["tabular-nums"], writingDirection: "ltr" },
  signColumn: { width: 16, gap: 2, paddingVertical: 8 },
  sign: { textAlign: "center" },
});
