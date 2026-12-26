// The filters and the order of a list. Her choices gather in the «N تغييرات» bar (owner, 25 December 2026): it counts them,
// opens on what each one was and is, and its button names what they leave, so she never applies a filter to find nothing: a brand or a kind that would leave nothing is not offered. Everything here
// comes from the catalogue's own fields (find.ts).
import React, { useCallback, useMemo, useState } from "react";
import { View } from "react-native";
import { ChangesBar } from "@naturecare/ui/src/ChangesBar";
import { changesCount, draftChanges, undoChange, type DraftField } from "@naturecare/ui/src/draft";
import { useUITheme } from "@naturecare/ui/src/theme";
import { useToast } from "@naturecare/ui/src/Toast";
import { fold, type Catalog, type Entry } from "./catalog";
import { filterEntries, filterCount, priceSteps, type Filters } from "./find";
import { arDigits, money, productsTaken } from "./format";
import { SORT_LABELS, type OpenStore } from "./model";
import { SORT_KEYS, type StoreView } from "./route";
import { Sheet } from "./Sheet";
import { Press, T, rtlRow } from "./ui";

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
    // The catalog's shortcuts omit singletons. The filter must still reach a brand or type sold just once.
    const allBrands = new Map(catalog.entries.flatMap((e) => e.brandKey && e.brand ? [[e.brandKey, e.brand] as const] : []));
    const allTypes = new Set(catalog.entries.flatMap((e) => e.type ? [e.type] : []));
    const byCount = (a: { count: number }, b: { count: number }) => b.count - a.count;
    return {
      brands: [...allBrands].map(([key, name]) => ({ key, name, count: byBrand.get(key) ?? 0 })).filter((b) => b.count || b.key === f.brand).sort(byCount),
      types: [...allTypes].map((name) => ({ name, count: byType.get(name) ?? 0 })).filter((t) => t.count || t.name === f.type).sort(byCount),
      steps: priceSteps(store, without({ min: undefined, max: undefined })),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store, found, catalog, province, view.cat, view.brand, view.type, view.min, view.max, view.avail, view.near]);
  const set = (part: Partial<StoreView>) => setDraft({ ...view, ...part });
  const price = (min?: number, max?: number) => ({ min, max, on: view.min === min && view.max === max });
  const bands = steps.length ? [price(undefined, steps[0]), ...steps.slice(1).map((s, i) => price(steps[i] + 1, s)), price(steps[steps.length - 1] + 1, undefined)] : [];
  return (
    <Sheet open={open} close={leave} title="تصفية وترتيب" testID="filter-sheet" footer={
      <ChangesBar count={changes.length} changes={changes} onUndo={(key) => setDraft(undoChange(view, applied, fields, key))} onDiscard={() => setDraft(null)} numerals="arabic"
        action={{ label: count ? `اعرض ${productsTaken(count)}` : "لا منتج بهذه الشروط", onPress: show, disabled: !count, testID: "filter-show" }}
        idle={<View style={[rtlRow, { justifyContent: "space-between", gap: 10 }]}>
          <T size={14} color={theme.inkSoft} style={{ flex: 1 }}>{filterCount(f) > 0 ? `تعرض الآن ${productsTaken(count)}` : "اختر ما يناسبك، ثم اعرض النتيجة."}</T>
          {(filterCount(f) > 0 || !!view.sort) && <Press onPress={() => set({ ...noFilters, sort: undefined })} label="امسح كل الشروط" testID="filter-clear" style={{ paddingHorizontal: 12 }}><T size={15} bold color={theme.brand}>امسح الشروط</T></Press>}
        </View>} />}>
      <div className="v3" dir="rtl"><div className="stack filterBody">
        <h3>الترتيب</h3>
        <div className="pills" data-testid="sort-options">{SORT_KEYS.map((key) => <Choice key={key} name={"sort-" + key} label={SORT_LABELS[key]}
          on={(view.sort ?? "featured") === key} select={() => set({ sort: key === "featured" ? undefined : key })} />)}</div>
        {!!bands.length && <><h3>السعر بالليرة السورية</h3><div className="pills">{bands.map((b) =>
          <Choice key={String(b.min)} name={"price-" + (b.min ?? 0) + "-" + (b.max ?? "up")} on={b.on} label={priceWords(b)}
            select={() => set(b.on ? { min: undefined, max: undefined } : { min: b.min, max: b.max })} />)}</div></>}
        <h3>التوفّر</h3>
        <div className="pills">
          <Choice name="filter-avail" label="المتوفر الآن" on={!!view.avail} select={() => set({ avail: view.avail ? undefined : true })} />
          {province ? <Choice name="filter-near" label={"يصل إلى " + province} on={!!view.near} select={() => set({ near: view.near ? undefined : true })} />
            : chooseArea && <Choice name="filter-area" label="حدّد منطقتك" on={false} select={() => { leave(); chooseArea(); }} />}
        </div>
        {province && <small>نستبعد المنتجات التي يستثني توزيعها محافظتك. يتأكد التوفر عند الطلب.</small>}
        <Choices kind="brand" title="العلامة" list={brands} selected={view.brand} select={(brand) => set({ brand })} />
        <Choices kind="type" title="النوع" list={types.map((t) => ({ ...t, key: t.name }))} selected={view.type} select={(type) => set({ type })} />
      </div></div>
    </Sheet>
  );
}

function Choice({ name, label, on, select }: { name: string; label: string; on: boolean; select: () => void }) {
  return <button aria-pressed={on} aria-selected={on} className={"chip" + (on ? " selected" : "")} data-testid={name} onClick={select}>{label}</button>;
}
function Choices({ kind, title, list, selected, select }: {
  kind: "brand" | "type"; title: string; list: { key: string; name: string; count: number }[]; selected?: string; select: (key?: string) => void;
}) {
  const [q, setQ] = useState("");
  const [more, setMore] = useState(false);
  if (!list.length) return null;
  const long = list.length > 6, word = long && fold(q.trim());
  const shown = word ? list.filter((item) => fold(item.name).includes(word)) : list.filter((item, index) => more || index < 6 || item.key === selected);
  return <><h3>{title}</h3>
    {long && <input className="field" placeholder={"بحث في " + (kind === "brand" ? "العلامات" : "الأنواع")} type="search" aria-label={"بحث عن " + title}
      data-testid={kind + "-search"} value={q} onChange={(e) => setQ(e.target.value)} />}
    <div className="pills">
      {!shown.length && <small role="status">لا نتائج لهذا البحث</small>}
      {shown.map((item) => <Choice key={item.key} name={kind + "-" + item.key} on={selected === item.key}
        label={item.name + " (" + arDigits(String(item.count)) + ")"} select={() => select(selected === item.key ? undefined : item.key)} />)}
      {long && !word && <button className="textlink" data-testid={kind + "s-more"} onClick={() => setMore(!more)}>{more ? "أقل" : "عرض الكل"}</button>}
    </div></>;
}
