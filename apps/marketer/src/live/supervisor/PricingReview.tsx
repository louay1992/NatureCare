import React, { useMemo, useState } from "react";
import { FlatList, View } from "react-native";
import { ChevronDown, ChevronUp, ArrowLeft, ArrowDownLeft, ArrowUpLeft, LockKeyhole, Minus } from "lucide-react-native";
import { ScreenTransition } from "@naturecare/ui";
import { formatAmount, formatMoney } from "../../design/format";
import { Banner, Button, Card, Txt } from "../../design/kit";
import { useCorners, usePalette } from "../../design/Theme";
import { font, space } from "../../design/tokens";
import { rtlRow } from "../storefront/controls";
import { ActionPressable } from "../../design/ActionPressable";
import { StateReveal } from "../../design/StateReveal";
import { maskAmounts } from "../storefront/noticePresentation";
import { priceDirection as direction, reviewedPrices } from "./pricingReviewModel";
import { PricingEquation } from "./PricingEquation";
import { FilterRail } from "./parts";
import type { PricingBook, PricingChange, PricingPlan, PricingPreview, PricingRow } from "./pricing";
import { categoryName, ruleText } from "./pricingWorkspace";

type Props = {
  book: PricingBook; preview: PricingPreview; plan: PricingPlan; hidden: boolean; busy: boolean;
  onConfirm: () => void; onBack: () => void;
};

const labels = { all: "الكل", down: "انخفض", up: "ارتفع", pinned: "مثبّت", same: "دون فرق", new: "سعر جديد", custom: "هامش خاص" };
type Filter = keyof typeof labels;

export function ReviewRow({ product, change, hidden, category }: {
  product: Pick<PricingRow, "id" | "name" | "base" | "custom" | "family"> & { locked?: boolean };
  change: Pick<PricingChange, "before" | "after" | "protected">;
  hidden: boolean; category?: string;
}) {
  const c = usePalette();
  const corners = useCorners();
  const [expanded, setExpanded] = useState(false);
  const title = maskAmounts(product.name, hidden);
  const showEquation = !hidden && change.after != null;
  const Chevron = expanded ? ChevronUp : ChevronDown;
  const status = direction(change);
  const Icon = status === "up" ? ArrowUpLeft : status === "down" ? ArrowDownLeft : status === "pinned" ? LockKeyhole : Minus;
  const amount = (n: number | null) => hidden ? "مخفي" : n == null ? "خارج الحدود" : formatMoney(n);
  const from = amount(change.before), to = amount(change.after);
  const label = title + "، " + (hidden ? "السعر مخفي" : change.protected ? "مثبّت، " + from : "من " + from + " إلى " + to);
  const delta = change.before == null || change.after == null ? null : Math.round((change.after - change.before) * 100) / 100;
  const profit = change.after == null ? null : Math.round((change.after - product.base) * 100) / 100;
  const detail = [category && maskAmounts(category, hidden),
    change.protected ? (product.locked ? "تثبيت المنتج" : "تثبيت التصنيف") : product.custom ? "هامش خاص حالياً" : "",
    !hidden && profit != null ? "ربح الإشراف " + formatMoney(profit) : "", product.family ? "كل الخيارات" : ""].filter(Boolean).join(" · ");
  return (
    <View style={{ borderWidth: 1, borderColor: expanded ? c.brand : c.line, borderRadius: corners.md, backgroundColor: c.surface }}>
      <ActionPressable accessible accessibilityLabel={label} testID={"prices-row-" + product.id}
        accessibilityRole={showEquation ? "button" : "text"} disabled={!showEquation}
        accessibilityHint={showEquation ? "عرض حساب سعر القطعة أو طيّه" : undefined}
        accessibilityState={showEquation ? { expanded } : undefined} onPress={() => setExpanded(v => !v)}
        style={({ pressed }) => ({ gap: space.sm, padding: space.md, borderRadius: corners.md,
          backgroundColor: pressed ? c.brandSoft : c.surface })}>
        <View style={[rtlRow, { alignItems: "center", gap: space.sm, flexWrap: "wrap" }]}>
          <Txt style={{ flexGrow: 1, flexBasis: 140, flexShrink: 1, fontFamily: font.bold }}>{title}</Txt>
          <View style={[rtlRow, { alignItems: "center", gap: space.xs, flexShrink: 1 }]}>
            <Icon size={17} aria-hidden color={change.protected ? c.goldInk : c.brand} />
            <Txt style={{ flexShrink: 1 }} kind="caption" tone={change.protected ? "gold" : "brand"}>{labels[status]}{!!delta && !hidden ? " " + formatMoney(Math.abs(delta)) : ""}</Txt>
          </View>
        </View>
        <View style={[rtlRow, { alignItems: "center", flexWrap: "wrap", gap: space.sm }]}>
          {change.protected || hidden ? <Txt kind="small" tone="soft">سعر المسوّقة {to}</Txt> : <>
            <Txt kind="small" numeric tone="soft">{from}</Txt>
            <ArrowLeft size={16} aria-hidden color={c.inkSoft} />
            <Txt tone="brand" numeric style={{ fontFamily: font.bold }}>{to}</Txt>
          </>}
          {showEquation && <Chevron aria-hidden size={18} color={c.brand} />}
        </View>
        {!!detail && <Txt kind="caption" tone="soft">{detail}</Txt>}
      </ActionPressable>
      {expanded && showEquation && change.after != null && <StateReveal style={{ paddingHorizontal: space.md, paddingBottom: space.md }}>
        <PricingEquation base={product.base} unit={change.after} />
      </StateReveal>}
    </View>
  );
}

export function PricingReview({ book, plan, preview, hidden, busy, onConfirm, onBack }: Props) {
  const c = usePalette();
  const [filter, changeFilter] = useState<Filter>("all");
  const { rows, counts, valid } = useMemo(() => reviewedPrices(book, plan, preview), [book, plan, preview]);
  const options = (Object.keys(labels) as Filter[]).filter((k) => counts[k]).map((key) => ({ key, label: labels[key] + " " + counts[key] }));
  const description = "category" in plan ? categoryName(book, plan.category ?? "") + " · " + ruleText(plan, hidden)
    : plan.kind === "inherit" ? "العودة إلى نسبة الفريق" : hidden ? "ربح خاص بالمنتج" : "ربح القطعة " + formatMoney(plan.amount);
  const allPercent = plan.kind === "percent" && plan.category === null;
  const changes = counts.up + counts.down + counts.new;
  const visible = filter === "all" ? rows : rows.filter(r => filter === "custom" ? r.product.custom && !r.change.protected : direction(r.change) === filter);
  const protectedOnly = counts.pinned === counts.all;
  const note = allPercent ? "تصبح نسبة الفريق " + formatAmount(plan.rate) + "% للمنتجات غير المثبّتة والمنتجات الجديدة."
    : "category" in plan ? "يُحفظ الهامش لكل منتج مشمول. تبقى المنتجات الجديدة على نسبة الفريق." :
      plan.kind === "amount" ? "يُحفظ الربح كهامش من سعر الإدارة الحالي. قد يتغيّر المبلغ إذا تغيّر سعر الإدارة." : "يتبع هذا المنتج أي تغيير لاحق لنسبة الفريق.";
  return (
    <View style={{ flex: 1 }}>
      <View style={{ padding: space.lg, paddingBottom: space.sm, gap: space.sm }}>
        <Txt kind="heading" accessibilityRole="header">مراجعة أسعار المسوّقات</Txt>
        <Txt kind="small" tone="brand" style={{ fontFamily: font.bold }}>{maskAmounts(description, hidden)}</Txt>
        {valid && options.length > 1 && <FilterRail options={options} value={filter} onChange={changeFilter} prefix="prices-filter" />}
        {!valid && <Banner tone="warning" message="تغيّرت المنتجات أثناء المراجعة. ارجعي للمعرض وحدّثي الأسعار." />}
      </View>
      <ScreenTransition kind="fade" duration={160} transitionKey={filter}>
        <FlatList data={valid ? visible : []} key={filter} keyExtractor={(item) => item.product.id}
          contentContainerStyle={{ paddingHorizontal: space.lg, gap: space.sm, paddingBottom: space.lg }}
          ListHeaderComponent={valid && counts.custom > 0 ? <Txt kind="small" tone="gold" testID="prices-override-warning">
            {allPercent || plan.kind === "inherit" ? `هوامش خاصة ستُلغى ويحلّ محلّها هامش الفريق · ${counts.custom}`
              : `هوامش خاصة غير مثبّتة ستُطبّق عليها الخطة · ${counts.custom}`}
          </Txt> : undefined}
          renderItem={({ item }) => <ReviewRow product={item.product} change={item.change} hidden={hidden} />}
          ListFooterComponent={valid ? <Card style={{ gap: space.sm }}>
            <Txt kind="small">{note}</Txt>
            <Txt kind="small" tone="soft">ربح الإشراف قبل حصة النائبة والأسعار قبل العروض. تبقى الطلبات السابقة وأرباح مبيعاتكِ الشخصية كما هي.</Txt>
            {!!counts.pinned && <Txt kind="small" tone="gold">تحافظ المنتجات المثبّتة على طريقة التثبيت المختارة.</Txt>}
          </Card> : undefined} />
      </ScreenTransition>
      <View style={{ gap: space.sm, borderTopWidth: 1, borderTopColor: c.line, padding: space.md }}>
        {valid && <Txt kind="small" tone="soft">{protectedOnly ? "كل المنتجات مثبّتة. فكّي التثبيت أولاً."
          : !changes ? "لا فرق في سعر القطعة بعد التقريب. راجعي الهوامش قبل التأكيد." : `أسعار ستتغيّر · ${changes}    مثبّتة · ${counts.pinned}`}</Txt>}
        <View style={[rtlRow, { gap: space.sm, alignItems: "center" }]}>
          <Button style={{ flex: 1 }} title="تأكيد التسعير" testID="prices-confirm" send disabled={!valid || protectedOnly || busy} loading={busy} onPress={onConfirm} />
          <Button title="تعديل" testID="prices-adjust" disabled={busy} variant="ghost" onPress={onBack} />
        </View>
      </View>
    </View>
  );
}
