import React, { useState } from "react";
import { Keyboard, Platform, ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";
import { CheckCircle2, Circle, LockKeyhole, LockKeyholeOpen, RotateCcw } from "lucide-react-native";
import { OptionPicker, useReduceMotion } from "@naturecare/ui";
import Animated, { Easing, FadeIn } from "react-native-reanimated";
import { ActionPressable } from "../../design/ActionPressable";
import { KeyboardFocus } from "../../design/KeyboardFocus";
import { StateReveal } from "../../design/StateReveal";
import { themedStyles, useCorners, usePalette, useTextScale } from "../../design/Theme";
import { formatMoney, keepUnit, signedMoney } from "../../design/format";
import { Banner, Button, Txt } from "../../design/kit";
import { font, space, touch } from "../../design/tokens";
import { productStackedAction } from "../../design/webLayout";
import { Gallery } from "../storefront/Gallery";
import { PriceCardEditor } from "../storefront/PriceCard";
import { RankingTags } from "../storefront/cards";
import { rankingTags } from "../storefront/catalogue";
import { rtlRow } from "../storefront/controls";
import { maskAmounts } from "../storefront/noticePresentation";
import { familyOptions, initialOption, optionDoc, optionSwatch } from "../storefront/options";
import { productDeckHeight, stackedProductAction } from "../storefront/productLayout";
import { nameKind } from "../storefront/productName";
import { pieces } from "../storefront/stockWords";
import { useKeyboardReveal } from "../storefront/useKeyboardReveal";
import { Line } from "./parts";
import { pricingId } from "./pricingGalleryModel";
import type { PricingBook, PricingPlan, PricingPreference, PricingRow, Strategy } from "./pricing";
import { productPricing } from "./pricingProductModel";

type Props = {
  book: PricingBook; row: PricingRow; hidden: boolean; busy: boolean;
  onReview: (plan: PricingPlan) => void; onPin: (change: PricingPreference) => void;
};

// Separate price and label runs allow long figures and the largest text size to wrap without
// truncating a single amount. Suggestions become ordinary SYP drafts, never percentage plans.
function ProfitPresets({ choices, busy, selected, pick }: {
  choices: ReturnType<typeof productPricing>["choices"]; busy: boolean; selected?: Strategy; pick: (key: Strategy, value: string) => void;
}) {
  const c = usePalette();
  const corners = useCorners();
  const styles = useStyles();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel="اقتراحات ربح القطعة" style={{ gap: space.sm }}>
      {choices.map(({ key, title, value }) => {
        const active = selected === key;
        const Mark = active ? CheckCircle2 : Circle;
        return (
          <ActionPressable key={key} accessibilityRole="radio" accessibilityState={{ checked: active, disabled: busy }}
            accessibilityLabel={`${title}، ربح القطعة ${formatMoney(value)}`} aria-checked={active} testID={`prices-product-help-${key}`}
            disabled={busy} onPress={() => pick(key, String(value))}
            style={({ pressed }) => [styles.preset, { backgroundColor: pressed || active ? c.brandSoft : c.surface,
              borderColor: active ? c.brand : c.lineStrong, borderRadius: corners.md }]}>
            <View style={styles.presetTitle}>
              <Mark color={active ? c.brand : c.inkSoft} size={18} aria-hidden />
              <Txt kind="small" style={[styles.bold, { flexShrink: 1 }]}>{title}</Txt>
            </View>
            <Txt kind="small" numeric tone="brand" style={styles.bold}>{keepUnit(formatMoney(value))}</Txt>
          </ActionPressable>
        );
      })}
    </View>
  );
}

// A family has one price under its root id. The gallery card can have a different id when only some
// options are published. Options change the photo, never the draft amount or the target of an edit.
export function PricingProduct({ book, row, hidden, busy, onReview, onPin }: Props) {
  const styles = useStyles();
  const reduced = useReduceMotion();
  const { scroll, onScroll, reveal, settle } = useKeyboardReveal(reduced);
  const { width, height, fontScale } = useWindowDimensions();
  const scale = useTextScale();
  const stacked = stackedProductAction(width, fontScale * scale) || productStackedAction(width, fontScale, Platform.OS);
  const card = book.catalog.products.find(p => pricingId(p) === row.id);
  const options = card ? familyOptions(card) : [];
  const [picked, setPicked] = useState<string>();
  const chosen = options.find(o => o.id === picked) ?? (card && initialOption(card));
  const selected = card && chosen ? optionDoc(card, chosen) : card;
  const product = selected && hidden ? {
    ...selected, name: maskAmounts(selected.name, true),
    media: selected.media.map(m => m.alt ? { ...m, alt: maskAmounts(m.alt, true) } : m),
  } : selected;
  const name = maskAmounts(card?.name || row.name, hidden);
  const [draft, setDraft] = useState<string>();
  const [preset, setPreset] = useState<Strategy>();
  const { locked, categoryLocked, lockNote, pinned, enabled, whole, hint, problem, raw, amount, unit, changed, difference, needed, choices, plan,
    mayReset, inherited, reset } = productPricing(book, row, { draft, hidden, busy });
  const priceLabel = `سعر الإدارة ${formatMoney(row.base)}، ` + (unit == null || amount == null
    ? "سعر المسوّقة غير متاح" : `زائد ربحكِ ${formatMoney(amount)}، يساوي سعر المسوّقة ${formatMoney(unit)} للقطعة`);
  function pin(change: PricingPreference) { Keyboard.dismiss(); onPin(change); }
  function review(change: PricingPlan | null) { if (change) { Keyboard.dismiss(); onReview(change); } }

  return (
    <View style={styles.page} testID="prices-product-detail">
      <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}
        onLayout={e => settle(e.nativeEvent.layout.height)} scrollEventThrottle={100} onScroll={onScroll} onScrollEndDrag={onScroll} onMomentumScrollEnd={onScroll}>
        {product && <Animated.View key={product.id} entering={picked && !reduced ? FadeIn.duration(220).easing(Easing.bezier(0.23, 1, 0.32, 1)) : undefined}>
          <Gallery product={product} height={productDeckHeight(width, height, stacked)} />
        </Animated.View>}
        <View style={styles.title}>
          <View style={styles.categoryRow}>
            <Txt kind="small" tone="brand" style={{ flex: 1 }}>{maskAmounts(row.category, hidden)}</Txt>
            <Button small variant="ghost" title={row.locked ? "فكّ التثبيت" : "تثبيت السعر"} icon={row.locked ? LockKeyholeOpen : LockKeyhole}
              disabled={busy || changed || (!row.locked && row.before == null)} testID="prices-product-lock"
              hint={row.locked ? categoryLocked ? "سيعود إلى تثبيت التصنيف" : "السماح بتعديل ربح هذا المنتج"
                : "حماية الربح من التغييرات الجماعية بمبلغ ثابت أو نسبة ثابتة"}
              onPress={() => pin({ kind: "product", id: row.id, locked: !row.locked })} />
          </View>
          {product && <RankingTags tags={rankingTags(product)} size="regular" style={styles.tags} />}
          <Txt kind={nameKind(name)} accessibilityRole="header" testID="product-name" selectable>{name}</Txt>
          {!hidden && !!product?.summary && <Txt kind="small" tone="soft">{product.summary}</Txt>}
        </View>
        {card?.family && options.length > 1 && <OptionPicker testID="product-options" name={maskAmounts(card.family.option_name, hidden)}
          value={chosen?.id} onChange={setPicked} note="السعر نفسه لكل الخيارات."
          options={options.map(o => ({ id: o.id, label: maskAmounts(o.option_value, hidden), swatch: optionSwatch(o) }))} />}
        {row.family && options.length < 2 && <Txt kind="small" tone="soft">يسري السعر على كل خيارات المنتج.</Txt>}
        {locked && <Banner tone={row.before == null ? "warning" : "info"}
          message={hidden && row.before == null ? `${problem} ${lockNote}` : lockNote} />}
        {categoryLocked && <Button variant="secondary" title="فكّ تثبيت التصنيف" icon={LockKeyholeOpen} testID="prices-product-unlock-category"
          disabled={busy} onPress={() => pin({ kind: "category", id: row.category_id, locked: false })} />}
        {hidden ? <Banner tone="info" message="المبالغ مخفيّة. أظهريها من حسابكِ لمراجعة السعر وتعديل الربح." /> :
          <KeyboardFocus.Provider value={reveal}>
            <PriceCardEditor value={raw} onChange={text => { setPreset(undefined); setDraft(text); }}
              equation={{ base: row.base, profit: amount, unit }} disabled={!enabled} focusEquation
              labels={{ base: "سعر الإدارة", profit: "ربحك", customer: "سعر المسوّقة", customerNote: "للقطعة" }}
              baseNote="قبل ربحك" accessibilityLabel={priceLabel} fieldLabel="ربحك من الإشراف لكل قطعة (ل.س)"
              fieldHint={hint} wholeAmount={whole} problem={problem} note={choices.find(choice => choice.key === preset)?.note}
              choices={!choices.length ? undefined : change =>
                <ProfitPresets choices={choices} busy={busy} selected={preset}
                  pick={(key, text) => { Keyboard.dismiss(); change(text); setPreset(key); }} />}
              cap={hint && <Txt kind="caption" tone="success" style={styles.bold}>{keepUnit(hint)}</Txt>}>
              <View style={styles.comparison} testID="prices-product-effect">
                {row.before == null && pinned != null && <View testID="prices-product-pinned-amount">
                  <Line label="ربح مثبّت" value={formatMoney(pinned)} strong />
                </View>}
                <Line label="سعر المسوّقة الحالي" value={row.before == null ? "السعر موقوف" : formatMoney(row.before)} />
                {difference != null && changed && <StateReveal>
                  <Line label="فرق السعر للقطعة" value={signedMoney(difference)} strong />
                  {needed != null && <Line label="لمعادلة ربح 10 قطع بالسعر السابق" value={pieces(needed)} />}
                </StateReveal>}
              </View>
            </PriceCardEditor>
          </KeyboardFocus.Provider>}
        {!hidden && <Txt kind="small" tone="soft">ربح الإشراف قبل حصة النائبة. هذا سعر المسوّقة قبل العروض وربحها والتوصيل.</Txt>}
        {!hidden && changed && <Button title="تجاهل التعديل" variant="ghost" small disabled={busy} onPress={() => { setPreset(undefined); setDraft(undefined); }} testID="prices-product-discard" />}
        {mayReset && <View style={styles.reset}>
          {inherited != null ? <Line label="السعر بهامش الفريق" value={formatMoney(inherited)} />
            : <Txt kind="small" tone="warning">هامش الفريق لا يعطي سعراً صالحاً لهذا المنتج. راجعي الهامش وسعر الإدارة.</Txt>}
          <Button title="استعادة هامش الفريق" variant="secondary" icon={RotateCcw} testID="prices-product-inherit"
            disabled={!reset} onPress={() => review(reset)} />
        </View>}
      </ScrollView>
      {!hidden && !locked && <View style={styles.action}>
        <Button title="مراجعة السعر" disabled={!plan} testID="prices-product-review" onPress={() => review(plan)} />
      </View>}
    </View>
  );
}

const useStyles = themedStyles(color => StyleSheet.create({
  page: { flex: 1, width: "100%", maxWidth: 760, alignSelf: "center" },
  content: { paddingHorizontal: space.lg, paddingVertical: space.md, gap: space.md },
  title: { gap: 2 },
  categoryRow: { ...rtlRow, alignItems: "center", gap: space.sm, flexWrap: "wrap" },
  tags: { ...rtlRow, flexWrap: "wrap", gap: 6, marginVertical: 2 },
  bold: { fontFamily: font.bold },
  preset: { ...rtlRow, minHeight: touch, alignItems: "center", flexWrap: "wrap", justifyContent: "space-between", gap: space.sm,
    paddingHorizontal: space.md, paddingVertical: space.sm, borderWidth: 1 },
  presetTitle: { ...rtlRow, gap: space.sm, flexShrink: 1, alignItems: "center" },
  comparison: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.line, paddingTop: space.sm, gap: space.xs },
  reset: { gap: space.sm },
  action: { paddingTop: space.md, paddingBottom: space.sm, paddingHorizontal: space.lg, borderTopWidth: 1, borderColor: color.line, backgroundColor: color.surface },
}));
