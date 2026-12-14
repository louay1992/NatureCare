import React, { useMemo, useState } from "react";
import { FlatList, View } from "react-native";
import { ArrowLeft, ArrowDownLeft, ArrowUpLeft, LockKeyhole, Minus } from "lucide-react-native";
import { ScreenTransition } from "@naturecare/ui";
import { formatAmount, formatMoney } from "../../design/format";
import { Banner, Button, Card, Txt } from "../../design/kit";
import { usePalette } from "../../design/Theme";
import { font, radius, space } from "../../design/tokens";
import { rtlRow } from "../storefront/controls";
import { FilterRail } from "./parts";
import type { PricingBook, PricingChange, PricingPlan, PricingPreview, PricingRow } from "./pricing";
import { categoryName, ruleText } from "./pricingWorkspace";

type Props = {
  book: PricingBook; preview: PricingPreview; plan: PricingPlan; hidden: boolean; busy: boolean;
  onConfirm: () => void; onBack: () => void;
};

function direction(change: PricingChange) {
  if (change.protected) return "pinned";
  if (change.before === change.after) return "same";
  if (change.before == null || change.after == null) return "new";
  return change.after > change.before ? "up" : "down";
}

const labels = { all: "الكل", down: "انخفض", up: "ارتفع", pinned: "مثبّت", same: "دون فرق", new: "سعر جديد" };
type Filter = keyof typeof labels;

function ReviewRow({ product, change, hidden }: { product: PricingRow; change: PricingChange; hidden: boolean }) {
  const c = usePalette();
  const status = direction(change);
  const Icon = status === "up" ? ArrowUpLeft : status === "down" ? ArrowDownLeft : status === "pinned" ? LockKeyhole : Minus;
  const amount = (n: number | null) => hidden ? "مخفي" : n == null ? "خارج الحدود" : formatMoney(n);
  const from = amount(change.before), to = amount(change.after);
  const label = product.name + "، " + (change.protected ? "مثبّت، " + from : "من " + from + " إلى " + to);
  const delta = change.before == null || change.after == null ? null : Math.round((change.after - change.before) * 100) / 100;
  const profit = change.after == null ? null : Math.round((change.after - product.base) * 100) / 100;
  return (
    <View accessible accessibilityLabel={label} testID={"prices-row-" + product.id}
      style={{ gap: space.sm, padding: space.md, borderWidth: 1, borderColor: c.line, borderRadius: radius.md, backgroundColor: c.surface }}>
      <View style={[rtlRow, { alignItems: "center", gap: space.sm }]}>
        <Txt style={{ flex: 1, fontFamily: font.bold }}>{product.name}</Txt>
        <Icon size={17} aria-hidden color={change.protected ? c.goldInk : c.brand} />
        <Txt kind="caption" tone={change.protected ? "gold" : "brand"}>{labels[status]}{!!delta && !hidden ? " " + formatMoney(Math.abs(delta)) : ""}</Txt>
      </View>
      <View style={[rtlRow, { alignItems: "center", flexWrap: "wrap", gap: space.sm }]}>
        {change.protected ? <Txt kind="small" tone="soft">سعر المسوّقة {to}</Txt> : <>
          <Txt kind="small" numeric tone="soft">{from}</Txt>
          <ArrowLeft size={16} aria-hidden color={c.inkSoft} />
          <Txt tone="brand" numeric style={{ fontFamily: font.bold }}>{to}</Txt>
        </>}
      </View>
      {!hidden && profit != null && <Txt kind="caption" tone="soft">ربحكِ للقطعة {formatMoney(profit)}{product.family ? " · يشمل الخيارات" : ""}</Txt>}
    </View>
  );
}

export function PricingReview({ book, plan, preview, hidden, busy, onConfirm, onBack }: Props) {
  const c = usePalette();
  const [filter, changeFilter] = useState<Filter>("all");
  const { rows, counts, valid } = useMemo(() => {
    const index = new Map(book.products.map((p) => [p.id, p]));
    const counts: Record<Filter, number> = { all: 0, up: 0, down: 0, pinned: 0, same: 0, new: 0 };
    const rows = preview.rows.flatMap((change) => {
      const product = index.get(change.id);
      if (!product || change.before !== product.before || (change.after == null && !change.protected)) return [];
      index.delete(change.id);
      counts[direction(change)]++;
      counts.all++;
      return [{ product, change }];
    });
    return { rows, counts, valid: preview.team_id === book.team_id && preview.rows.length === rows.length && !!rows.length };
  }, [book, preview]);
  const options = (Object.keys(labels) as Filter[]).filter((k) => counts[k]).map((key) => ({ key, label: labels[key] + " " + counts[key] }));
  const description = "category" in plan ? categoryName(book, plan.category ?? "") + " · " + ruleText(plan, hidden)
    : plan.kind === "inherit" ? "العودة إلى نسبة الفريق" : hidden ? "ربح خاص بالمنتج" : "ربح القطعة " + formatMoney(plan.amount);
  const allPercent = plan.kind === "percent" && plan.category === null;
  const changes = counts.up + counts.down + counts.new;
  const visible = filter === "all" ? rows : rows.filter((r) => direction(r.change) === filter);
  const protectedOnly = counts.pinned === counts.all;
  const note = allPercent ? "تصبح نسبة الفريق " + formatAmount(plan.rate) + "% للمنتجات غير المثبّتة والمنتجات الجديدة."
    : "category" in plan ? "يُحفظ الهامش لكل منتج مشمول. تبقى المنتجات الجديدة على نسبة الفريق." :
      plan.kind === "amount" ? "يُحفظ الربح كهامش من سعر الإدارة الحالي. قد يتغيّر المبلغ إذا تغيّر سعر الإدارة." : "يتبع هذا المنتج أي تغيير لاحق لنسبة الفريق.";
  return (
    <View style={{ flex: 1 }}>
      <View style={{ padding: space.lg, paddingBottom: space.sm, gap: space.sm }}>
        <Txt kind="heading" accessibilityRole="header">مراجعة أسعار المسوّقات</Txt>
        <Txt kind="small" tone="brand" style={{ fontFamily: font.bold }}>{description}</Txt>
        {valid && options.length > 1 && <FilterRail options={options} value={filter} onChange={changeFilter} prefix="prices-filter" />}
        {!valid && <Banner tone="warning" message="تغيّرت المنتجات أثناء المراجعة. ارجعي للمعرض وحدّثي الأسعار." />}
      </View>
      <ScreenTransition kind="fade" duration={160} transitionKey={filter}>
        <FlatList data={valid ? visible : []} key={filter} keyExtractor={(item) => item.product.id}
          contentContainerStyle={{ paddingHorizontal: space.lg, gap: space.sm, paddingBottom: space.lg }}
          renderItem={({ item }) => <ReviewRow product={item.product} change={item.change} hidden={hidden} />}
          ListFooterComponent={valid ? <Card style={{ gap: space.sm }}>
            <Txt kind="small">{note}</Txt>
            <Txt kind="small" tone="soft">الأسعار قبل العروض. تبقى الطلبات السابقة وأرباح مبيعاتكِ الشخصية كما هي.</Txt>
            {!!counts.pinned && <Txt kind="small" tone="gold">تحافظ المنتجات المثبّتة على طريقة التثبيت المختارة.</Txt>}
          </Card> : undefined} />
      </ScreenTransition>
      <View style={{ gap: space.sm, borderTopWidth: 1, borderTopColor: c.line, padding: space.md }}>
        {valid && <Txt kind="small" tone="soft">أسعار ستتغيّر · {changes}     مثبّتة · {counts.pinned}</Txt>}
        <View style={[rtlRow, { gap: space.sm, alignItems: "center" }]}>
          <Button style={{ flex: 1 }} title="تأكيد التسعير" testID="prices-confirm" send disabled={!valid || protectedOnly || busy} loading={busy} onPress={onConfirm} />
          <Button title="تعديل" testID="prices-adjust" disabled={busy} variant="ghost" onPress={onBack} />
        </View>
      </View>
    </View>
  );
}
