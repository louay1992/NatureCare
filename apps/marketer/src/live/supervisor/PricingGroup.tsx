import React, { useMemo, useState } from "react";
import { FlatList, ScrollView, StyleSheet, View } from "react-native";
import { CheckCircle2, Circle, Search } from "lucide-react-native";
import { Segmented, StatePanel } from "@naturecare/ui";
import { ActionPressable } from "../../design/ActionPressable";
import { Button, Card, Field, Txt } from "../../design/kit";
import { useCorners, usePalette } from "../../design/Theme";
import { font, space } from "../../design/tokens";
import { fold } from "../storefront/catalogue";
import { rtlRow } from "../storefront/controls";
import { maskAmounts } from "../storefront/noticePresentation";
import { MarginField } from "./MarginField";
import { shownMoney } from "./overview";
import { FilterRail, Line } from "./parts";
import type { PricingBook, PricingRow } from "./pricing";
import { categoryName, groupChoice, groupRows, priceScope, toggleResults, type GroupChoice, type GroupScope } from "./pricingWorkspace";
import { parseMargin, type PricingReview as GroupReview } from "./teamSettings";

const options = [
  { key: "selected" as const, label: "تخصيص الربح", testID: "prices-selected" },
  { key: "inherit" as const, label: "استعادة هامش الفريق", testID: "prices-inherit" },
];

function PickRow({ row, selected, hidden, disabled, toggle }: {
  row: PricingRow; selected: boolean; hidden: boolean; disabled: boolean; toggle: () => void;
}) {
  const c = usePalette();
  const corners = useCorners();
  const Mark = selected ? CheckCircle2 : Circle;
  const title = maskAmounts(row.name + (row.family ? " · كل الخيارات" : ""), hidden);
  const category = maskAmounts(row.category, hidden);
  const price = row.before == null ? "خارج الحدود" : shownMoney(row.before, hidden);
  return (
    <ActionPressable testID={"prices-product-" + row.id} accessibilityRole="checkbox" aria-checked={selected}
      accessibilityState={{ checked: selected, disabled }} disabled={disabled}
      accessibilityLabel={[title, category, hidden ? "" : "سعر المسوّقة " + price].filter(Boolean).join("، ")}
      onPress={toggle} style={({ pressed }) => [styles.row, { borderRadius: corners.md,
        borderColor: selected ? c.brand : c.line, backgroundColor: selected || pressed ? c.brandSoft : c.surface }]}>
      <Mark size={22} color={selected ? c.brand : c.fieldLine} aria-hidden />
      <View style={styles.flex}>
        <Txt style={styles.bold}>{title}</Txt>
        <Txt kind="small" tone="soft">{category}</Txt>
        {!hidden && <Line label="سعر المسوّقة" value={price} tone={row.before == null ? "danger" : undefined} />}
      </View>
    </ActionPressable>
  );
}

export function PricingGroup({ book, gallery, hidden, busy, onNext }: {
  book: PricingBook; gallery: string; hidden: boolean; busy: boolean; onNext: (choice: GroupChoice) => void;
}) {
  const c = usePalette();
  const [scope, setScope] = useState<GroupScope>("selected");
  const [category, setCategory] = useState(gallery);
  const [query, setQuery] = useState("");
  const [ids, setIds] = useState<string[]>([]);
  const [rate, setRate] = useState("");
  const custom = scope === "selected";
  const single = custom && ids.length === 1;
  const categories = useMemo(() => [{ key: "", label: "الكل" }, ...book.catalog.categories.map(item =>
    ({ key: item.id, label: maskAmounts(item.name, hidden) }))], [book, hidden]);
  const rows = useMemo(() => {
    const terms = fold(query).split(/\s+/).filter(Boolean);
    return groupRows(book, scope, category).filter(row => {
      const title = fold(maskAmounts(row.name, hidden));
      return terms.every(term => title.includes(term));
    });
  }, [book, scope, category, query, hidden]);
  const pinned = priceScope(book, category).protectedCount;
  const checked = new Set(ids);
  const all = !!rows.length && rows.every(row => checked.has(row.id));
  const choice = groupChoice(book, gallery, category, scope, ids, rate);
  const invalidDefault = !custom && (book.margin < book.min || book.margin > book.max);
  const same = custom && ids.length > 1 && parseMargin(rate, book) != null && !choice && ids.length <= 1000;
  return (
    <View style={styles.flex} testID="prices-group">
      <FlatList data={rows} keyExtractor={row => row.id} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
        contentContainerStyle={styles.list}
        ListHeaderComponent={<View style={{ gap: space.sm }}>
          <Segmented label="نوع التغيير" value={scope} options={options} disabled={busy}
            onChange={next => { setScope(next); setIds([]); setRate(""); setQuery(""); }} />
          <Txt kind="small" tone="soft">{custom
            ? "اختاري منتجاً لتعديل ربحه بالليرة، أو عدّة منتجات لتحديد نسبة لها."
            : "تعود المنتجات المختارة إلى هامش الفريق الحالي وتتبعه عند تغييره."}</Txt>
          {!!gallery && <Txt tone="brand" style={styles.bold}>{maskAmounts(categoryName(book, gallery), hidden)}</Txt>}
          {!!pinned && <Txt kind="small" tone="gold">استُبعدت المنتجات المثبّتة · {pinned}</Txt>}
          <Field hideLabel label="البحث عن منتج" placeholder="ابحثي باسم المنتج" value={query} onChangeText={setQuery}
            icon={Search} editable={!busy} testID="prices-search" />
          {!gallery && categories.length > 2 && <FilterRail prefix="prices-category" value={category}
            options={categories} onChange={next => { if (!busy && next !== category) { setIds([]); setCategory(next); } }} />}
          {!!rows.length && <View style={styles.actions}>
            <Button small title={(all ? "إلغاء تحديد النتائج" : "تحديد النتائج") + " (" + rows.length + ")"}
              variant="secondary" disabled={busy} onPress={() => setIds(toggleResults(ids, rows))} testID="prices-pick-all" />
            {!!ids.length && <Button small title="مسح التحديد" variant="ghost" disabled={busy}
              onPress={() => setIds([])} testID="prices-clear" />}
          </View>}
        </View>}
        ListEmptyComponent={<StatePanel title={query ? "لا نتائج" : custom ? "لا منتجات متاحة" : "لا هوامش خاصة"}
          body={query ? "جرّبي اسماً آخر." : "المنتجات المثبّتة لا تدخل في التعديل الجماعي."} />}
        renderItem={({ item }) => <PickRow row={item} hidden={hidden} selected={checked.has(item.id)} disabled={busy}
          toggle={() => setIds(toggleResults(ids, [item]))} />} />
      <View style={[styles.footer, { borderColor: c.line }]}>
        {custom && ids.length > 1 && <MarginField label="نسبة ربح المجموعة" limits={book} value={rate}
          onChange={setRate} disabled={busy} testID="prices-rate" />}
        {!custom && (invalidDefault ? <Txt kind="small" tone="warning">عدّلي هامش الفريق ضمن حدود الإدارة أولاً.</Txt>
          : <Line label="هامش الفريق" value={book.margin + "%"} />)}
        {ids.length > 1000 && <Txt kind="small" tone="danger">اختاري 1000 منتج على الأكثر.</Txt>}
        {same && <Txt kind="small" tone="soft">النسبة الخاصة مطبّقة على المجموعة كلها.</Txt>}
        <Button testID="prices-group-next" title={single ? "تعديل ربح المنتج" : ids.length ? "معاينة الأسعار · " + ids.length : "اختاري المنتجات"}
          loading={busy} disabled={!choice || busy} onPress={() => choice && onNext(choice)} />
      </View>
    </View>
  );
}

export function PricingGroupResult({ review, hidden, busy, saved, onConfirm, onBack }: {
  review: GroupReview; hidden: boolean; busy: boolean; saved: boolean; onConfirm: () => void; onBack: () => void;
}) {
  const c = usePalette();
  const doc = review.document;
  const inherited = review.selection.scope === "inherit";
  const changed = doc.products.filter(row => row.before !== row.after).length;
  const summary = <>
    <Line label={inherited ? "هامش الفريق" : "نسبة ربح المجموعة"} value={doc.proposed + "%"} strong />
    <Line label="المنتجات المختارة" value={String(doc.products.length)} />
    <Line label={saved ? "الأسعار التي تغيّرت" : "الأسعار التي ستتغيّر"} value={String(changed)} />
    <Txt kind="small" tone="soft">{inherited ? "تتبع هذه المنتجات هامش الفريق." : "تسري النسبة على المنتجات المختارة فقط."} تبقى الطلبات السابقة كما هي.</Txt>
  </>;
  if (saved) return (
    <ScrollView contentContainerStyle={styles.list} testID="prices-group-saved">
      <StatePanel title="حُفظ التسعير" tone="gold" icon={<CheckCircle2 size={28} color={c.goldInk} aria-hidden />}
        body={maskAmounts(doc.team, hidden)} />
      <Card>{summary}</Card>
      <Button title="العودة إلى المنتجات" testID="prices-done" onPress={onBack} />
    </ScrollView>
  );
  return (
    <View style={styles.flex} testID="prices-group-review">
      <FlatList data={doc.products} keyExtractor={row => row.id} contentContainerStyle={styles.list}
        ListHeaderComponent={<Card><Txt kind="heading">مراجعة أسعار المجموعة</Txt>{summary}</Card>}
        renderItem={({ item }) => <Card style={{ gap: space.xs }}>
          <Txt style={styles.bold}>{maskAmounts(item.name, hidden)}{item.family ? " · كل الخيارات" : ""}</Txt>
          <Txt kind="small" tone="soft">{maskAmounts(item.category, hidden)}</Txt>
          <Line label="سعر المسوّقة الحالي" value={item.before == null ? "خارج الحدود" : shownMoney(item.before, hidden)} />
          <Line label="السعر الجديد" value={shownMoney(item.after!, hidden)} strong tone="success" />
        </Card>} />
      <View style={[styles.footer, { borderColor: c.line }]}>
        <View style={styles.actions}>
          <Button title="تأكيد التسعير" testID="prices-apply" send style={{ flexGrow: 1 }} loading={busy} onPress={onConfirm} />
          <Button title="تعديل" variant="ghost" disabled={busy} testID="prices-edit" onPress={onBack} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bold: { fontFamily: font.bold },
  row: { ...rtlRow, gap: space.md, borderWidth: 1, padding: space.md },
  actions: { ...rtlRow, flexWrap: "wrap", gap: space.sm },
  list: { padding: space.lg, paddingBottom: space.xxl, gap: space.sm },
  footer: { padding: space.md, gap: space.sm, borderTopWidth: 1 },
});
