// The filters and the order of a list. Her choices gather in the «N تغييرات» bar (owner, 25 December 2026): it counts them,
// opens on what each one was and is, and its button names what they leave, so she never applies a filter to find nothing: a brand or a kind that would leave nothing is not offered. Everything here
// comes from the catalogue's own fields (find.ts).
import React, { useCallback, useMemo, useState } from "react";
import { View } from "react-native";
import { ChangesBar } from "@naturecare/ui/src/ChangesBar";
import { changesCount, draftChanges, undoChange, type DraftField } from "@naturecare/ui/src/draft";
import { useUITheme } from "@naturecare/ui/src/theme";
import { useToast } from "@naturecare/ui/src/Toast";
import type { Catalog, Entry } from "./catalog";
import { filterEntries, filterCount, priceSteps, type Filters } from "./find";
import { arDigits, money, productsTaken } from "./format";
import { SORT_LABELS, type OpenStore } from "./model";
import { SORT_KEYS, type StoreView } from "./route";
import { Sheet } from "./Sheet";
import { Chip, Press, T, rtlRow } from "./ui";

export const filtersOf = (v: StoreView): Filters => ({ cat: v.cat, brand: v.brand, type: v.type, min: v.min, max: v.max, avail: v.avail, near: v.near });
export const noFilters: Partial<StoreView> = { brand: undefined, type: undefined, min: undefined, max: undefined, avail: undefined, near: undefined };

const priceWords = (v: Pick<StoreView, "min" | "max">) => (v.min != null && v.max != null ? `${money(v.min)} – ${money(v.max)}` : v.max != null ? `حتى ${money(v.max)}` : v.min != null ? `من ${money(v.min)}` : "كل الأسعار");

/** What the sheet can change, and how each reads in the bar: before ← after. */
export function filterFields(catalog: Catalog, area?: string | null): DraftField<StoreView>[] {
  return [
    { key: "sort", label: "الترتيب", get: (v) => v.sort ?? "featured", show: (v) => SORT_LABELS[v.sort ?? "featured"] },
    { key: "avail", label: "التوفر", get: (v) => !!v.avail, show: (v) => (v.avail ? "المتوفر الآن" : "كل المنتجات") },
    { key: "near", label: "التوصيل", get: (v) => !!v.near, show: (v) => (v.near ? (area ? `يصل إلى ${area}` : "يصل إلى منطقتي") : "كل المناطق") },
    { key: "price", label: "السعر", get: (v) => [v.min ?? null, v.max ?? null], show: priceWords, undo: (draft, applied) => ({ ...draft, min: applied.min, max: applied.max }) },
    { key: "brand", label: "العلامة", show: (v) => (v.brand ? catalog.brands.find((b) => b.key === v.brand)?.name ?? v.brand : "كل العلامات") },
    { key: "type", label: "النوع", show: (v) => v.type ?? "كل الأنواع" },
  ];
}

/** A filter's words, for its chip above the list. */
export function filterWords(v: StoreView, catalog: Catalog, area?: string | null): { key: string; label: string; off: Partial<StoreView> }[] {
  const out: { key: string; label: string; off: Partial<StoreView> }[] = [];
  if (v.brand) out.push({ key: "brand", label: catalog.brands.find((b) => b.key === v.brand)?.name ?? v.brand, off: { brand: undefined } });
  if (v.type) out.push({ key: "type", label: v.type, off: { type: undefined } });
  if (v.min != null || v.max != null) out.push({ key: "price", off: { min: undefined, max: undefined }, label: priceWords(v) });
  if (v.avail) out.push({ key: "avail", label: "المتوفر الآن", off: { avail: undefined } });
  if (v.near) out.push({ key: "near", label: area ? `يصل إلى ${area}` : "يصل إلى منطقتي", off: { near: undefined } });
  return out;
}

export function FilterSheet({ open, close, store, catalog, found, view: applied, setView: apply, province, chooseArea }: {
  open: boolean; close: () => void; store: OpenStore; catalog: Catalog;
  /** What the search and the section leave, before any filter. */
  found: Entry[]; view: StoreView; setView: (view: StoreView) => void;
  province?: string | null; chooseArea?: () => void;
}) {
  const theme = useUITheme();
  const toast = useToast();
  const [more, setMore] = useState(false);
  // Her choices, held here until the bar applies them; the list behind stays as it was.
  const [draft, setDraft] = useState<StoreView | null>(null);
  const view = draft ?? applied;
  const fields = useMemo(() => filterFields(catalog, province), [catalog, province]);
  const changes = useMemo(() => draftChanges(applied, view, fields), [applied, view, fields]);
  const show = () => { apply(view); setDraft(null); close(); };
  // Closed with choices not applied, the list stays as it was, and one press brings them back.
  const waiting = changes.length;
  const leave = useCallback(() => {
    if (waiting) toast.show({ key: "filters", title: `لم نطبّق ${waiting === 2 ? "تغييرين" : arDigits(changesCount(waiting))}`, action: { label: "طبّق", onPress: () => apply(view) }, durationMs: 6000 });
    setDraft(null); close();
  }, [waiting, view, apply, close, toast]);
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
  const set = (part: Partial<StoreView>) => setDraft({ ...view, ...part });
  const group = (title: string, children: React.ReactNode, testID?: string) => (
    <View style={{ gap: 10 }} testID={testID}><T size={15} bold accessibilityRole="header">{title}</T><View style={[rtlRow, { flexWrap: "wrap", gap: 8 }]}>{children}</View></View>
  );
  const shown = more ? brands : brands.slice(0, 10);
  const price = (min?: number, max?: number) => ({ min, max, on: view.min === min && view.max === max });
  const bands = steps.length ? [price(undefined, steps[0]), ...steps.slice(1).map((s, i) => price(steps[i], s)), price(steps[steps.length - 1], undefined)] : [];
  return (
    <Sheet open={open} close={leave} title="تصفية وترتيب" testID="filter-sheet" footer={
      <ChangesBar count={changes.length} changes={changes} onUndo={(key) => setDraft(undoChange(view, applied, fields, key))} onDiscard={() => setDraft(null)} numerals="arabic"
        action={{ label: count ? `اعرض ${productsTaken(count)}` : "لا منتج بهذه الشروط", onPress: show, disabled: !count, testID: "filter-show" }}
        idle={<View style={[rtlRow, { justifyContent: "space-between", gap: 10 }]}>
          <T size={14} color={theme.inkSoft} style={{ flex: 1 }}>{filterCount(f) > 0 ? `تعرض الآن ${productsTaken(count)}` : "اختر ما يناسبك، ثم اعرض النتيجة."}</T>
          {filterCount(f) > 0 && <Press onPress={() => set(noFilters)} label="امسح كل الشروط" testID="filter-clear" style={{ paddingHorizontal: 12 }}><T size={15} bold color={theme.brand}>امسح الشروط</T></Press>}
        </View>} />}>
      {group("الترتيب", SORT_KEYS.map((key) => <Chip key={key} label={SORT_LABELS[key]} selected={(view.sort ?? "featured") === key} testID={`sort-${key}`} onPress={() => set({ sort: key === "featured" ? undefined : key })} />), "sort-options")}
      {group("التوفر", <>
        <Chip label="المتوفر الآن" selected={!!view.avail} onPress={() => set({ avail: view.avail ? undefined : true })} testID="filter-avail" />
        {province ? <Chip label={`يصل إلى ${province}`} selected={!!view.near} onPress={() => set({ near: view.near ? undefined : true })} testID="filter-near" />
          : chooseArea && <Chip label="حدّد منطقتك" onPress={() => { leave(); chooseArea(); }} testID="filter-area" />}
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
