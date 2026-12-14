import React, { useMemo } from "react";
import { View } from "react-native";
import { CheckCircle2, Circle, SlidersHorizontal } from "lucide-react-native";
import { ScreenTransition } from "@naturecare/ui";
import { ActionPressable } from "../../design/ActionPressable";
import { formatMoney } from "../../design/format";
import { Banner, Card, Field, Txt } from "../../design/kit";
import { usePalette } from "../../design/Theme";
import { font, radius, space, touch } from "../../design/tokens";
import { rtlRow } from "../storefront/controls";
import { bandIndex, bandInversion, bandLabels, isProtected, presetLabels, priceAt, validBands,
  type BandRule, type Preset, type PricingBook } from "./pricing";
import { marginHint, parseMargin } from "./teamSettings";

type Draft = { preset: BandRule["preset"]; values: string[] };
type Props = {
  draft: Draft; book: PricingBook; category: string; busy: boolean; hidden: boolean;
  onChange: (draft: Draft) => void; rule: BandRule | null;
};

const suggestions: Preset[] = ["high", "balanced", "smart"];
const descriptions = {
  high: "يترك لكِ ربحاً أكبر للقطعة. راجعي سعر المسوّقة في المنتجات الحسّاسة للسعر.",
  balanced: "نقطة بداية للبيع اليومي. قارني ربحكِ وسعر المسوّقة قبل الاختيار.",
  smart: "جرّبي هامشاً أخفّ على الفئات التي تريدين تنشيطها. راقبي عدد القطع المبيعة.",
  custom: "غيّرتِ نسب الباقة. احفظيها باسم من اختياركِ لاستخدامها مجدداً.",
};

export function bandDraft(book: PricingBook, initial?: BandRule): Draft {
  const preset = initial?.preset ?? "balanced";
  const values = initial?.rates ?? book.presets?.balanced;
  return { preset, values: bandLabels.map((_, i) => values?.[i]?.toString() ?? "") };
}

export function bandRule(draft: Draft, book: PricingBook): BandRule | null {
  const rates = draft.values.map(v => parseMargin(v, book));
  return validBands(rates, book) ? { kind: "bands", preset: draft.preset, rates } : null;
}

export function BandPicker({ book, category, draft, rule, hidden, busy, onChange }: Props) {
  const c = usePalette();
  const counts = useMemo(() => {
    const result = bandLabels.map(() => 0);
    for (const row of book.products) {
      if (row.base <= 0 || (category && row.category_id !== category) || isProtected(book, row)) continue;
      if (rule?.coreOnly && (row.base < 1500 || row.base > 2000)) continue;
      const i = bandIndex(row.base);
      if (rule) {
        const unit = priceAt(row.base, rule.rates[i]);
        if (unit < row.base || unit > 9999999999 || (rule.lowerOnly && (row.before == null || row.before <= unit))) continue;
      }
      result[i]++;
    }
    return result;
  }, [book, category, rule]);
  const warning = useMemo(() => !hidden && rule ? bandInversion(book, category, rule) : null, [book, category, hidden, rule]);
  const maximum = Math.max(...counts, 1);
  return (
    <View style={{ gap: space.md }}>
      <View style={[rtlRow, { alignItems: "center", gap: space.sm }]}>
        <SlidersHorizontal size={20} color={c.goldInk} aria-hidden />
        <Txt kind="heading" style={{ flex: 1 }} accessibilityRole="header">التحكم الذكي</Txt>
        <Txt testID="prices-current-preset" tone="brand" style={{ fontFamily: font.bold }}>{presetLabels[draft.preset]}</Txt>
      </View>
      <View accessibilityRole="radiogroup" accessibilityLabel="اقتراحات الإدارة" style={[rtlRow, { gap: space.sm, flexWrap: "wrap" }]}>
        {suggestions.map(key => {
          const value = book.presets?.[key];
          const selected = key === draft.preset;
          const disabled = busy || !validBands(value, book);
          const Mark = selected ? CheckCircle2 : Circle;
          return (
            <ActionPressable key={key} accessibilityRole="radio" accessibilityLabel={presetLabels[key]}
              testID={"prices-bands-" + key} aria-checked={selected} accessibilityState={{ checked: selected, disabled }} disabled={disabled}
              onPress={() => value && onChange({ preset: key, values: value.map(String) })}
              style={({ pressed }) => ({ ...rtlRow, gap: space.xs, flex: 1, minWidth: 86, minHeight: touch,
                borderRadius: radius.md, borderWidth: 1, justifyContent: "center", alignItems: "center",
                padding: space.xs, opacity: disabled ? 0.6 : 1, backgroundColor: pressed || selected ? c.brandSoft : c.surface,
                borderColor: selected ? c.brand : c.line })}>
              <Mark size={17} color={selected ? c.brand : c.inkSoft} aria-hidden />
              <Txt kind="small" style={{ flexShrink: 1, fontFamily: font.bold }}>{presetLabels[key]}</Txt>
            </ActionPressable>
          );
        })}
      </View>
      <ScreenTransition kind="rise" fill={false} transitionKey={draft.preset} duration={170}>
        <Txt kind="small" tone="soft">{descriptions[draft.preset]}</Txt>
      </ScreenTransition>
      <Card style={{ gap: space.sm }}>
        <Txt style={{ fontFamily: font.bold }}>سعر الإدارة بالليرة ونسبة ربحكِ</Txt>
        <Txt kind="small" tone="soft">{marginHint(book)} تُقرَّب أسعار المسوّقات لأقرب ليرة.</Txt>
        {bandLabels.map((label, index) => {
          const current = draft.values[index];
          const invalid = parseMargin(current, book) == null;
          const title = hidden ? "الشريحة " + (index + 1) : label;
          return (
            <View key={index} style={{ gap: space.xs, paddingTop: space.sm, borderTopColor: c.line, borderTopWidth: 1 }}>
              <View style={[rtlRow, { gap: space.sm, alignItems: "center", flexWrap: "wrap" }]}>
                <View style={{ flex: 1, gap: space.xs, minWidth: 132 }}>
                  <Txt kind="small" style={{ fontFamily: font.bold }}>{title}</Txt>
                  <View style={[rtlRow, { gap: space.sm, alignItems: "center" }]}>
                    <Txt kind="caption" tone="soft">المنتجات · {counts[index]}</Txt>
                    <View style={[rtlRow, { flex: 1, height: 5, borderRadius: 3, backgroundColor: c.line }]}>
                      <View style={{ width: (100 * counts[index] / maximum + "%") as `${number}%`, height: 5, borderRadius: 3,
                        backgroundColor: counts[index] === maximum ? c.goldInk : c.brand }} />
                    </View>
                  </View>
                </View>
                <View style={{ width: 106 }}>
                  <Field label={"نسبة الربح لشريحة " + title} hideLabel ltr keyboardType="decimal-pad" suffix="%"
                    testID={"prices-band-" + index} value={current} editable={!busy} invalid={invalid}
                    onChangeText={value => onChange({ preset: "custom", values: draft.values.map((v, i) => i === index ? value : v) })} />
                </View>
              </View>
              {invalid && <Txt kind="small" tone="danger" accessibilityRole="alert">أدخلي نسبة بين {book.min}% و{book.max}% بمنزلتين عشريتين كحدّ أقصى.</Txt>}
            </View>
          );
        })}
      </Card>
      {warning && <Banner tone="warning" message={"راجعي الفرق بين الشريحتين. يصبح سعر «" + warning.later.row.name +
        "» " + formatMoney(warning.later.price) + "، أقل من «" + warning.earlier.row.name + "» بسعر " +
        formatMoney(warning.earlier.price) + " رغم أن سعر الإدارة للأول أعلى."} />}
    </View>
  );
}
