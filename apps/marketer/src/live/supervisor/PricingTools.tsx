import React, { useState } from "react";
import { ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { ArrowRight, BookMarked, Check, Percent, Pin, PinOff, Sparkles, type LucideIcon } from "lucide-react-native";
import { ScreenTransition, Segmented } from "@naturecare/ui";
import { ActionPressable } from "../../design/ActionPressable";
import { Banner, Button, Card, Txt } from "../../design/kit";
import { useCorners, usePalette, useTextScale } from "../../design/Theme";
import { font, radius, space, touch } from "../../design/tokens";
import { rtlRow } from "../storefront/controls";
import { maskAmounts } from "../storefront/noticePresentation";
import { Line } from "./parts";
import { shownMoney } from "./overview";
import { PricingBandRates } from "./PricingBandRates";
import type { PinMode, PricingBook, PricingPlan, PricingPreview } from "./pricing";
import { categoryName, pinDetails, pinExample, pinLabels, priceScope, ruleText, savedEffects, type PinChange } from "./pricingWorkspace";

type ToolProps = {
  testID: string; icon: LucideIcon; title?: string; label: string; onPress: () => void;
  tone?: "solid" | "gold"; disabled?: boolean;
};

function Tool({ testID, icon: Icon, title, label, onPress, tone, disabled }: ToolProps) {
  const c = usePalette();
  const ink = tone === "solid" ? c.onBrand : tone === "gold" ? c.goldInk : c.brand;
  const surface = tone === "solid" ? c.brand : tone === "gold" ? c.goldSoft : c.brandSoft;
  return (
    <ActionPressable testID={testID} accessibilityLabel={label} accessibilityRole="button"
      disabled={disabled} accessibilityState={{ disabled: !!disabled }} onPress={onPress}
      style={({ pressed }) => [styles.tool, title ? styles.grow : styles.square,
        { backgroundColor: surface, opacity: disabled ? 0.56 : pressed ? 0.76 : 1 }]}>
      <Icon color={ink} size={18} aria-hidden />
      {title && <Txt kind="small" style={{ color: ink, fontFamily: font.bold, flexShrink: 1 }}>{title}</Txt>}
    </ActionPressable>
  );
}

/** Pinned to the gallery's current category, never to a text search or a visible subset of products. */
export function PricingTools({ book, category, onStart, onPin, onTemplates, busy }: {
  book: PricingBook; category: string; onStart: (mode: "quick" | "help") => void;
  onPin: (change: PinChange) => void; onTemplates: () => void; busy: boolean;
}) {
  const c = usePalette();
  const { width, fontScale } = useWindowDimensions();
  const scale = useTextScale() * fontScale;
  const scope = priceScope(book, category);
  const expanded = (width - space.lg * 2) / scale >= (category ? 365 : 300);
  const pin = scope.pinned ? "فكّ تثبيت التصنيف" : "تثبيت التصنيف";
  return (
    <View testID="prices-tools" style={{ gap: space.xs }}>
      <View style={[rtlRow, { columnGap: space.sm, flexWrap: "wrap" }]}>
        <Txt kind="small" tone="brand" numberOfLines={1} style={{ flexGrow: 1, flexShrink: 1, flexBasis: 105, fontFamily: font.bold }}
          testID="prices-scope">{scope.name}</Txt>
        {!!scope.protectedCount && <Txt kind="small" tone="gold" numeric>المثبّتة {scope.protectedCount}</Txt>}
        <Txt kind="small" tone="soft" numeric>هامش الفريق {book.margin}%</Txt>
      </View>
      <View style={[rtlRow, { flexWrap: "wrap", gap: space.xs }]}>
        <Tool testID="prices-quick" title="نسبة سريعة" icon={Percent} tone="solid" label={`تسعير ${scope.name} بنسبة موحّدة`}
          disabled={busy || scope.pinned} onPress={() => onStart("quick")} />
        <Tool testID="prices-help" title="ساعدني" icon={Sparkles} tone="gold" label={`ساعدني بتسعير ${scope.name}`}
          disabled={busy || scope.pinned} onPress={() => onStart("help")} />
        <Tool testID="prices-templates" title={expanded ? "قوالبي" : undefined} icon={BookMarked} label="قوالب التسعير"
          disabled={busy} onPress={onTemplates} />
        {!!category && <Tool testID="prices-pin-category" icon={scope.pinned ? PinOff : Pin} tone={scope.pinned ? "gold" : undefined}
          label={pin + "، " + scope.name} disabled={busy} onPress={() => onPin({ kind: "category", id: category, locked: !scope.pinned })} />}
      </View>
      {scope.pinned && <Txt kind="caption" style={{ color: c.goldInk }}>التصنيف مثبّت · {pinLabels[book.category_modes?.[category] ?? "rate"]}. فكّي التثبيت لتعديل الربح.</Txt>}
    </View>
  );
}

const pinOptions = [
  { key: "rate" as const, label: pinLabels.rate, testID: "prices-pin-mode-rate" },
  { key: "amount" as const, label: pinLabels.amount, testID: "prices-pin-mode-amount" },
];

export function PricingPin({ book, change, hidden, busy, onConfirm, onBack }: {
  book: PricingBook; change: PinChange; hidden: boolean; busy: boolean; onConfirm: (pin: PinChange) => void; onBack: () => void;
}) {
  const c = usePalette();
  const corners = useCorners();
  const { width, fontScale } = useWindowDimensions();
  const scale = useTextScale() * fontScale;
  const [picked, setPicked] = useState<PinMode>(change.mode ?? "rate");
  const pin = change.locked ? { ...change, mode: picked } : change;
  const { action, note, title, product, scope, invalid, mode, amount, blocked, categoryMode, warning } = pinDetails(book, pin);
  const Icon = change.locked ? Pin : PinOff;
  const problem = !invalid ? "" : scope?.count === 0 ? "لا توجد منتجات في التصنيف لتثبيتها."
    : blocked ? "صحّحي الأرباح الخارجة عن حدود الإدارة قبل التثبيت."
      : "يتطلّب تثبيت المبلغ ربحاً ضمن حدود الإدارة وسعراً بالليرة الكاملة. اختاري نسبة ثابتة أو عدّلي الربح أولاً.";
  const rate = product && Number(product.margin.toFixed(4));
  const example = product && change.locked && !hidden && !invalid ? pinExample(book, product, mode) : null;
  return (
    <ScrollView contentContainerStyle={styles.centered} testID="prices-pin">
      <Card style={{ gap: space.md }}>
        <View style={[styles.badge, { borderRadius: corners.lg, backgroundColor: c.goldSoft }]}>
          <Icon size={28} color={c.goldInk} aria-hidden />
        </View>
        <Txt kind="heading" accessibilityRole="header">{maskAmounts(title, hidden)}</Txt>
        {scope && <Line label="منتجات التصنيف" value={String(scope.count)} />}
        {product && <Line label="سعر المسوّقة الحالي" value={product.before == null ? "غير متاح" : shownMoney(product.before, hidden)} />}
        {product?.family && <Txt kind="small" tone="soft">يشمل التغيير جميع خيارات هذا المنتج.</Txt>}
        {product && categoryMode && <Line label="تثبيت التصنيف" value={pinLabels[categoryMode]} />}
        {change.locked
          ? <Segmented label="طريقة تثبيت الربح" testID="prices-pin-mode" options={pinOptions} maxInTrack={(width - 72) / scale >= 210 ? 2 : 1}
              value={picked} disabled={busy} onChange={setPicked} />
          : <Line label="التثبيت الحالي" value={pinLabels[mode]} strong />}
        <ScreenTransition kind="rise" fill={false} transitionKey={mode} duration={170}>
          <View style={{ gap: space.sm }} accessibilityLiveRegion="polite">
            {product && mode === "amount" && amount != null &&
              <Line label={change.locked ? "ربح القطعة" : "المبلغ المثبّت للقطعة"} value={shownMoney(amount, hidden)} strong />}
            {product && mode === "rate" && rate != null &&
              <Line label="نسبة الربح" value={(rate === product.margin ? "" : "≈ ") + rate + "%"} strong />}
            {change.locked && <Txt kind="small" tone="brand">{mode === "amount"
              ? "يبقى ربح كل قطعة بالليرة كما هو إذا تغيّر سعر الإدارة، وتتغيّر نسبته."
              : "تبقى نسبة الربح كما هي إذا تغيّر سعر الإدارة، ويتغيّر ربح القطعة بالليرة."}</Txt>}
            {example && product && <Txt kind="small" tone="soft" testID="prices-pin-example">مثلاً، إذا ارتفع سعر الإدارة من {shownMoney(product.base, hidden)} إلى {shownMoney(example.base, hidden)}،
              {example.available ? example.profit === example.current ? ` يبقى ربحكِ ${shownMoney(example.current, hidden)}.`
                : ` يتغيّر ربحكِ من ${shownMoney(example.current, hidden)} إلى ${shownMoney(example.profit, hidden)}.`
                : example.whole ? " يتوقف البيع لأن الربح يخرج عن الحدود المسموحة."
                  : " يتوقف البيع لأن المبلغ المثبّت لن يعطي سعراً بالليرة الكاملة."}</Txt>}
            {!!problem && <Banner tone="warning" message={problem} announce />}
          </View>
        </ScreenTransition>
        <Txt>{note}</Txt>
        {!!warning && <Banner tone="warning" message={warning} />}
        {change.locked && <Txt kind="small" tone="soft">يلزم فكّ التثبيت لتعديل الربح. {mode === "amount"
          ? "يتوقف البيع إذا تجاوز الربح الحدود أو أصبح السعر كسراً من الليرة."
          : "يُقرّب سعر المسوّقة لأقرب ليرة، والنصف للأعلى. يتوقف البيع إذا خرجت النسبة عن حدود الإدارة."}</Txt>}
        <Button title={action} icon={Icon} testID="prices-pin-confirm" disabled={invalid} loading={busy} onPress={() => onConfirm(pin)} />
        <Button title="إلغاء" variant="ghost" disabled={busy} onPress={onBack} />
      </Card>
    </ScrollView>
  );
}

export function PricingSaved({ book, plan, preview, hidden, onDone }: {
  book: PricingBook; plan: PricingPlan; preview: PricingPreview; hidden: boolean; onDone: () => void;
}) {
  const c = usePalette();
  const scope = "product" in plan ? book.products.find(row => row.id === plan.product)?.name
    : categoryName(book, plan.category ?? "");
  const { changed, protectedCount } = savedEffects(preview);
  return (
    <ScrollView contentContainerStyle={styles.centered} testID="prices-saved">
      <View style={[styles.badge, { borderRadius: radius.pill, backgroundColor: c.successSoft }]}>
        <Check size={30} color={c.success} aria-hidden />
      </View>
      <Txt kind="title" accessibilityRole="header" accessibilityLiveRegion="polite" style={styles.center}>حُفظ التسعير</Txt>
      <Txt tone="soft" style={styles.center}>{maskAmounts([book.team, scope].filter(Boolean).join(" · "), hidden)}</Txt>
      <Card>
        {plan.kind === "percent" && !plan.category && <Line label="هامش الفريق الجديد" value={book.margin + "%"} strong tone="success" />}
        {(plan.kind === "bands" || plan.kind === "strategy" || (plan.kind === "percent" && plan.category)) &&
          <Txt tone="brand" style={{ fontFamily: font.bold }} testID="prices-saved-rule">{ruleText(plan, hidden)}</Txt>}
        <Line label="الأسعار التي تغيّرت" value={String(changed)} strong />
        {!!protectedCount && <Line label="المثبّتة التي بقيت كما هي" value={String(protectedCount)} />}
        {plan.kind === "bands" && <PricingBandRates rule={plan} hidden={hidden} />}
        <Txt kind="small" tone="soft">ينطبق التسعير على طلبات الفريق الجديدة فقط. تبقى طلباتكِ السابقة وأسعار بيعكِ الشخصي كما هي.</Txt>
      </Card>
      <Button title="العودة إلى المنتجات" icon={ArrowRight} onPress={onDone} testID="prices-done" />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  tool: { ...rtlRow, minHeight: touch, justifyContent: "center", gap: space.xs, paddingHorizontal: space.xs, paddingVertical: space.xs, borderRadius: radius.pill },
  grow: { flexGrow: 1, flexShrink: 1, flexBasis: 86 },
  square: { width: touch },
  centered: { flexGrow: 1, padding: space.lg, gap: space.md, justifyContent: "center" },
  center: { textAlign: "center" },
  badge: { width: 64, height: 64, alignSelf: "center", alignItems: "center", justifyContent: "center" },
});
