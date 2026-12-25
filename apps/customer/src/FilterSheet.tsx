// The filters and the order of a list. Each choice acts at once behind the sheet and the button counts what is left, so
// she never applies a filter to find nothing: a brand or a kind that would leave nothing is not offered. Everything here
// comes from the catalogue's own fields (find.ts).
import React, { useMemo, useState } from "react";
import { View } from "react-native";
import { useUITheme } from "@naturecare/ui/src/theme";
import type { Catalog, Entry } from "./catalog";
import { filterEntries, filterCount, priceSteps, type Filters } from "./find";
import { arDigits, money, productsText } from "./format";
import { SORT_LABELS, type OpenStore } from "./model";
import { SORT_KEYS, type StoreView } from "./route";
import { Sheet } from "./Sheet";
import { Chip, Press, PrimaryButton, T, rtlRow } from "./ui";

export const filtersOf = (v: StoreView): Filters => ({ cat: v.cat, brand: v.brand, type: v.type, min: v.min, max: v.max, avail: v.avail, near: v.near });
export const noFilters: Partial<StoreView> = { brand: undefined, type: undefined, min: undefined, max: undefined, avail: undefined, near: undefined };

/** A filter's words, for its chip above the list. */
export function filterWords(v: StoreView, catalog: Catalog, area?: string | null): { key: string; label: string; off: Partial<StoreView> }[] {
  const out: { key: string; label: string; off: Partial<StoreView> }[] = [];
  if (v.brand) out.push({ key: "brand", label: catalog.brands.find((b) => b.key === v.brand)?.name ?? v.brand, off: { brand: undefined } });
  if (v.type) out.push({ key: "type", label: v.type, off: { type: undefined } });
  if (v.min != null || v.max != null) out.push({ key: "price", off: { min: undefined, max: undefined },
    label: v.min != null && v.max != null ? `${money(v.min)} – ${money(v.max)}` : v.max != null ? `حتى ${money(v.max)}` : `من ${money(v.min!)}` });
  if (v.avail) out.push({ key: "avail", label: "المتوفر الآن", off: { avail: undefined } });
  if (v.near) out.push({ key: "near", label: area ? `يصل إلى ${area}` : "يصل إلى منطقتي", off: { near: undefined } });
  return out;
}

export function FilterSheet({ open, close, store, catalog, found, view, setView, province, chooseArea }: {
  open: boolean; close: () => void; store: OpenStore; catalog: Catalog;
  /** What the search and the section leave, before any filter. */
  found: Entry[]; view: StoreView; setView: (view: StoreView) => void;
  province?: string | null; chooseArea?: () => void;
}) {
  const theme = useUITheme();
  const [more, setMore] = useState(false);
  const f = filtersOf(view);
  const count = filterEntries(store, found, f, province).length;
  // Each group counts with every other choice kept.
  const { brands, types, steps } = useMemo(() => {
    const without = (off: Partial<Filters>) => filterEntries(store, found, { ...f, ...off }, province);
    const tally = <K extends string>(list: Entry[], of: (e: Entry) => K | null) => {
      const n = new Map<K, number>();
      for (const e of list) { const k = of(e); if (k) n.set(k, (n.get(k) ?? 0) + 1); }
      return n;
    };
    const byBrand = tally(without({ brand: undefined }), (e) => e.brandKey), byType = tally(without({ type: undefined }), (e) => e.type);
    return {
      brands: catalog.brands.map((b) => ({ ...b, count: byBrand.get(b.key) ?? 0 })).filter((b) => b.count || b.key === f.brand),
      types: catalog.types.map((t) => ({ ...t, count: byType.get(t.name) ?? 0 })).filter((t) => t.count || t.name === f.type),
      steps: priceSteps(store, without({ min: undefined, max: undefined })),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store, found, catalog, province, view.cat, view.brand, view.type, view.min, view.max, view.avail, view.near]);
  const set = (part: Partial<StoreView>) => setView({ ...view, ...part });
  const group = (title: string, children: React.ReactNode, testID?: string) => (
    <View style={{ gap: 10 }} testID={testID}><T size={15} bold accessibilityRole="header">{title}</T><View style={[rtlRow, { flexWrap: "wrap", gap: 8 }]}>{children}</View></View>
  );
  const shown = more ? brands : brands.slice(0, 10);
  const price = (min?: number, max?: number) => ({ min, max, on: view.min === min && view.max === max });
  const bands = steps.length ? [price(undefined, steps[0]), ...steps.slice(1).map((s, i) => price(steps[i], s)), price(steps[steps.length - 1], undefined)] : [];
  return (
    <Sheet open={open} close={close} title="تصفية وترتيب" testID="filter-sheet" footer={
      <View style={[rtlRow, { gap: 10 }]}>
        <View style={{ flex: 1 }}><PrimaryButton label={count ? `اعرض ${productsText(count)}` : "لا منتج بهذه الشروط"} onPress={close} disabled={!count} testID="filter-show" /></View>
        {filterCount(f) > 0 && <Press onPress={() => set(noFilters)} label="امسح كل الشروط" testID="filter-clear" style={{ minHeight: 52, paddingHorizontal: 12 }}><T size={15} bold color={theme.brand}>امسح</T></Press>}
      </View>}>
      {group("الترتيب", SORT_KEYS.map((key) => <Chip key={key} label={SORT_LABELS[key]} selected={(view.sort ?? "featured") === key} testID={`sort-${key}`} onPress={() => set({ sort: key === "featured" ? undefined : key })} />), "sort-options")}
      {group("التوفر", <>
        <Chip label="المتوفر الآن" selected={!!view.avail} onPress={() => set({ avail: view.avail ? undefined : true })} testID="filter-avail" />
        {province ? <Chip label={`يصل إلى ${province}`} selected={!!view.near} onPress={() => set({ near: view.near ? undefined : true })} testID="filter-near" />
          : chooseArea && <Chip label="حدّد منطقتك" onPress={chooseArea} testID="filter-area" />}
      </>)}
      {!!province && <T size={13} color={theme.inkSoft} style={{ marginTop: -8 }}>«يصل إلى {province}» يستبعد فقط ما كُتب في اسمه أنه يوزَّع في مناطق أخرى. التوفر النهائي يظهر عند تأكيد الطلب.</T>}
      {bands.length > 0 && group("السعر", bands.map((b) => <Chip key={`${b.min}-${b.max}`} selected={b.on} testID={`price-${b.min ?? 0}-${b.max ?? "up"}`}
        label={b.min == null ? `حتى ${money(b.max!)}` : b.max == null ? `فوق ${money(b.min)}` : `${money(b.min)} – ${money(b.max)}`} onPress={() => set(b.on ? { min: undefined, max: undefined } : { min: b.min, max: b.max })} />))}
      {brands.length > 1 && group("العلامة", <>
        {shown.map((b) => <Chip key={b.key} label={`${b.name} (${arDigits(String(b.count))})`} selected={view.brand === b.key} testID={`brand-${b.key}`} onPress={() => set({ brand: view.brand === b.key ? undefined : b.key })} />)}
        {brands.length > 10 && <Chip label={more ? "أقل" : `كل العلامات (${arDigits(String(brands.length))})`} onPress={() => setMore((m) => !m)} testID="brands-more" />}
      </>)}
      {types.length > 1 && group("النوع", types.slice(0, 24).map((t) => <Chip key={t.name} label={`${t.name} (${arDigits(String(t.count))})`} selected={view.type === t.name} onPress={() => set({ type: view.type === t.name ? undefined : t.name })} />))}
    </Sheet>
  );
}
