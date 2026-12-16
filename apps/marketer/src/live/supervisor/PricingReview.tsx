import React, { useEffect, useMemo, useState } from "react";
import { FlatList, View } from "react-native";
import { ChevronDown, ChevronUp, ArrowLeft, ArrowDownLeft, ArrowUpLeft, LockKeyhole, Minus, Store } from "lucide-react-native";
import { ScreenTransition } from "@naturecare/ui";
import { formatAmount, formatMoney } from "../../design/format";
import { Banner, Button, Card, Skeleton, Txt } from "../../design/kit";
import { useCorners, usePalette } from "../../design/Theme";
import { font, space } from "../../design/tokens";
import { rtlRow } from "../storefront/controls";
import { ActionPressable } from "../../design/ActionPressable";
import { StateReveal } from "../../design/StateReveal";
import { maskAmounts } from "../storefront/noticePresentation";
import { priceDirection as direction, reviewedPrices } from "./pricingReviewModel";
import { PricingEquation } from "./PricingEquation";
import { FilterRail } from "./parts";
import type { PriceImpact, PricingBook, PricingChange, PricingPlan, PricingPreview, PricingRow } from "./pricing";
import { impactView } from "./priceImpact";
import { categoryName, ruleText } from "./pricingWorkspace";

type Props = {
  book: PricingBook; preview: PricingPreview; plan: PricingPlan; hidden: boolean; busy: boolean;
  onConfirm: () => void; onBack: () => void;
  /** «كما يراه زبون الفريق»: the same plan against her members' saved profits, read when the review opens. */
  impact?: (book: PricingBook, plan: PricingPlan) => Promise<PriceImpact>;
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

/** What her members' customers will pay on their published showcases: the headline, the rise above the
 *  administration's limit, what leaves the showcases, the products themselves (three, then all on request), and the
 *  saved profits that wait for a member's next publish. It informs; the confirmation stays hers. */
function CustomerImpact({ book, plan, hidden, load }: {
  book: PricingBook; plan: PricingPlan; hidden: boolean; load: (book: PricingBook, plan: PricingPlan) => Promise<PriceImpact>;
}) {
  const c = usePalette();
  const corners = useCorners();
  const [turn, setTurn] = useState(0);
  // One read per plan and retry: an answer counts only for the read that asked for it, so a new plan (or «إعادة
  // المحاولة») shows the waiting state again without clearing anything from inside the effect.
  const key = `${book.revision}|${JSON.stringify(plan)}|${turn}`;
  const [state, setState] = useState<{ key: string; impact?: PriceImpact; error?: boolean }>({ key: "" });
  const [all, setAll] = useState(false);
  useEffect(() => {
    let live = true;
    load(book, plan).then((impact) => { if (live) setState({ key, impact }); }, () => { if (live) setState({ key, error: true }); });
    return () => { live = false; };
  }, [load, book, plan, key]);
  const current = state.key === key ? state : { key };
  const view = current.impact && impactView(current.impact, book, hidden);
  const lines = view ? (all ? view.lines : view.lines.slice(0, 3)) : [];
  return (
    <Card style={{ gap: space.sm, marginBottom: space.sm }}>
      <View style={[rtlRow, { alignItems: "center", gap: space.sm }]}>
        <Store size={18} color={c.brand} aria-hidden />
        <Txt kind="small" accessibilityRole="header" style={{ fontFamily: font.bold, flexShrink: 1 }}>كما يراه زبون الفريق</Txt>
      </View>
      {current.error ? <Banner tone="neutral" message="تعذّرت قراءة أثر الخطة على أسعار الزبائن. يمكنكِ التأكيد أو إعادة المحاولة."
          action={{ title: "إعادة المحاولة", onPress: () => setTurn((n) => n + 1) }} />
        : !view ? <View accessibilityLabel="يُقرأ أثر الخطة على أسعار الزبائن" style={{ gap: space.xs }}><Skeleton height={16} /><Skeleton height={16} width="70%" /></View>
        : <StateReveal style={{ gap: space.sm }}>
          <Txt kind="small" tone={view.quiet ? "soft" : "ink"} testID="prices-impact-headline">{view.headline}</Txt>
          {!!view.rising && <Banner tone="warning" message={view.rising} />}
          {!!view.withdrawn && <Banner tone="danger" message={view.withdrawn} announce={false} />}
          {lines.map((line) => (
            <View key={line.id} accessible testID={"prices-impact-" + line.id}
              accessibilityLabel={`${maskAmounts(line.name, hidden)}، للزبون من ${line.from} إلى ${line.to}، ${line.note}`}
              style={{ gap: 2, padding: space.sm, borderRadius: corners.md,
                backgroundColor: line.tone === "danger" ? c.dangerSoft : line.tone === "warning" ? c.goldSoft : c.surfaceAlt }}>
              <Txt kind="small" style={{ fontFamily: font.bold }} numberOfLines={1}>{maskAmounts(line.name, hidden)}</Txt>
              <View style={[rtlRow, { alignItems: "center", flexWrap: "wrap", gap: space.xs }]}>
                <Txt kind="small" tone="soft" numeric>{line.from}</Txt>
                <ArrowLeft size={14} aria-hidden color={c.inkSoft} />
                <Txt kind="small" numeric style={{ fontFamily: font.bold, color: line.tone === "danger" ? c.danger : c.brand }}>{line.to}</Txt>
              </View>
              <Txt kind="caption" tone={line.tone === "danger" ? "danger" : line.tone === "warning" ? "gold" : "soft"}>{line.note}</Txt>
            </View>
          ))}
          {view.lines.length > 3 && <Button small variant="ghost" title={all ? "عرض أقل" : `كل المنتجات · ${view.lines.length}`}
            onPress={() => setAll((v) => !v)} testID="prices-impact-all" />}
          {!!view.pending && <Txt kind="caption" tone="soft" testID="prices-impact-pending">{view.pending}</Txt>}
          {!view.quiet && <Txt kind="caption" tone="soft">سعر الزبون = سعر المسوّقة الجديد مع الربح المنشور في معرضها. تبقى الطلبات السابقة كما هي.</Txt>}
        </StateReveal>}
    </Card>
  );
}

export function PricingReview({ book, plan, preview, hidden, busy, onConfirm, onBack, impact }: Props) {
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
          ListHeaderComponent={valid ? <>
            {impact && changes > 0 && <CustomerImpact book={book} plan={plan} hidden={hidden} load={impact} />}
            {counts.custom > 0 && <Txt kind="small" tone="gold" testID="prices-override-warning">
            {allPercent || plan.kind === "inherit" ? `هوامش خاصة ستُلغى ويحلّ محلّها هامش الفريق · ${counts.custom}`
              : `هوامش خاصة غير مثبّتة ستُطبّق عليها الخطة · ${counts.custom}`}
          </Txt>}</> : undefined}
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
