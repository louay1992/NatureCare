import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { useToast } from "@naturecare/ui/src/Toast";
import { catalogOf, fold, type Entry } from "../catalog";
import { useCategories } from "../CategoryRail";
import { FilterSheet, filterWords, filtersOf, noFilters } from "../FilterSheet";
import { changeSection, filterCount, filterEntries, otherSizes, search, sortEntries, suggest } from "../find";
import { productsText } from "../format";
import { sectionEntries } from "../home";
import { pictureOf, SORT_LABELS, type OpenStore } from "../model";
import type { StoreView } from "../route";
import { Grid, n, Picture, type Shop } from "./Catalog";
import { I } from "./I";

const labels = ["الأسنان","الشمس","التنظيف","السيرومات","الكريمات","المجموعات","الشعر","المكياج","الجسم","المكمّلات","الوزن","عناية خاصّة","الصحة","العروض","الكل"];
const order = [3,4,6,1,7,2,8,5,0,9,10,11,12];
const categoryWords = ["أسنان","الشمس","تنظيف","سيرومات","كريمات","مجموعات","الشعر","مكياج","الجسم","مكملات","الوزن","الخاصة","الصحة"].map(fold);
export type Category = { id: string; name: string; short: string; count: number; pos: number; image?: string; target: StoreView };
export function useTiles(store: OpenStore) {
  const catalog = catalogOf(store.products);
  const items = useCategories(store, catalog);
  return useMemo(() => {
    const categories: Category[] = items.map((item) => {
      const pos = categoryWords.findIndex((w) => fold(item.name).includes(w));
      return { ...item, short: labels[pos] ?? item.name, pos, target: { cat: item.id } };
    });
    if (!store.category_order.length) categories.sort((a, b) => (a.pos < 0 ? 99 : order.indexOf(a.pos)) - (b.pos < 0 ? 99 : order.indexOf(b.pos)));
    const featured: Category[] = [{ id: "all", name: "كل المنتجات", short: labels[14], count: catalog.entries.length, pos: 14, target: { sec: "all" } }];
    const count = sectionEntries(store, catalog, "offers")?.entries.length;
    if (count) featured.push({ id: "offers", name: "العروض", short: labels[13], count, pos: 13, target: { sec: "offers" } });
    return { full: [...featured, ...categories], rail: [...categories, ...featured.slice().reverse()] };
  }, [store, items, catalog]);
}
export function Art({ tile }: { tile: Category }) {
  const i = tile.pos;
  return i < 0 ? <i className="art" style={{ backgroundImage: "none" }}><Picture uri={tile.image} /></i>
    : <i className="art" aria-hidden="true" style={{ "--pos": ((i % 4) * 100 / 3) + "% " + (Math.floor(i / 4) * 100 / 3) + "%" } as React.CSSProperties} />;
}
export function Title({ title, open, label = "عرض الكل" }: { title: string; open?: () => void; label?: string }) {
  return <div className="title"><h2>{title}</h2>{open && <button className="textlink" data-testid={"all-" + title} onClick={open}>{label}<I name="left" size={16} /></button>}</div>;
}
export function Header({ title, back, children, product }: { title: string; back?: () => void; children?: React.ReactNode; product?: boolean }) {
  return <div className="bar">{back && <button aria-label="رجوع" className="ico" data-testid={product ? "product-back" : "list-back"} onClick={back}><I name="right" /></button>}
    <h1 data-testid="list-title">{title}</h1>{children}</div>;
}

export function SearchRow({ query, change, count, filter, area, openArea, take }: {
  query: string; change: (q: string) => void; count?: number; filter?: () => void; area?: string; openArea?: () => void; take?: boolean;
}) {
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => { if (take) field.current?.focus(); }, [take]);
  return <div className="searchrow">
    <div className="searchbox" onClick={() => field.current?.focus()}>
      <I name="search" size={21} />
      <input ref={field} autoComplete="off" type="search" enterKeyHint="search" value={query} data-testid="store-search" style={{ minWidth: 0 }}
        id="query" aria-label="بحث في المنتجات" placeholder="ابحث عن منتج أو علامة" onChange={(e) => change(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} />
      {!!query && <button className="ico" aria-label="مسح البحث" onClick={() => change("")}><I name="x" size={17} /></button>}
    </div>
    {filter ? <button className="ico filters" data-testid="open-filters" aria-label="تصفية وترتيب" onClick={filter}><I name="filter" size={21} />{!!count && <i className="badge">{n(count)}</i>}</button>
      : openArea && <button className="place" data-testid="open-area" onClick={openArea} aria-label="تحديد عنوان التوصيل"><I name="pin" size={18} /><span>{area || "عنوانك"}</span><I name="down" size={14} /></button>}
  </div>;
}

export function EmptyCollection({ saved, shop, go }: { saved?: boolean; shop: Shop; go: () => void }) {
  const catalog = catalogOf(shop.store.products);
  const entries = useMemo(() => {
    const featured = ["امبول السانتيلا الشاي", "امبول السانتيلا الهيمالايا", "ستيك السنتيلا", "باقة الكولاجين Medicube"].flatMap((q) => search(catalog, q).slice(0, 1));
    return [...new Set([...featured, ...catalog.entries])].filter((e) => e.product.available && e.product.price != null && pictureOf(e.product)).slice(0, 4);
  }, [catalog]);
  return <>
    <section className="nc-collection" data-testid={saved ? "saved-empty" : "recent-empty"}>
      <div className={"nc-collection-art" + (saved ? " nc-empty-favs" : "")} aria-hidden="true">
        {[0, 1].map((i) => <div key={i} className="nc-preview-card"><Picture uri={entries[i] && pictureOf(entries[i].product)} /></div>)}
        <div className="nc-token"><I name={saved ? "heart" : "clock"} size={35} /></div><span className="nc-petal p1"><i /></span><span className="nc-petal p2"><i /></span>
      </div>
      <h2>{saved ? "ما حفظت منتجات بعد" : "ما شفت منتجات بعد"}</h2>
      <p>{saved ? "اضغط على القلب بجانب أي منتج لتحفظه هنا." : "المنتجات التي تفتحها ستظهر هنا لتعود إليها بسهولة."}</p>
      <button className="primary" onClick={go}>تصفّح المتجر</button>
    </section>
    {!!entries.length && <div className="nc-shelf"><Title title="قد يعجبك أيضاً" open={go} /><Grid {...shop} entries={entries} /></div>}
  </>;
}

type ListingProps = Shop & {
  view: StoreView; setView: (v: StoreView) => void; province?: string; openArea?: () => void;
  filterOpen: boolean; filter: () => void; close: () => void; savedOnly?: boolean; categories?: Category[]; restore: boolean;
};
export function filterTotal(view: StoreView) {
  return filterCount(filtersOf(view)) + (view.sort ? 1 : 0);
}
// Remember expanded result pages during in-app Back without rendering the entire catalog for a new query.
const expanded = new Map<string, number>();
function Results({ shop, shown, place, restore }: { shop: Shop; shown: Entry[]; place: string; restore: boolean }) {
  const [limit, setLimit] = useState(() => (restore && expanded.get(place)) || 18);
  const show = () => {
    if (expanded.size > 40) expanded.clear();
    expanded.set(place, limit + 18);
    setLimit(limit + 18);
  };
  return <><Grid entries={shown.slice(0, limit)} {...shop} test="store-results" />
    {shown.length > limit && <button className="subtle wide space" onClick={show}>عرض المزيد</button>}</>;
}
export function Listing(props: ListingProps) {
  const { store, view, setView, marks, province, filterOpen, filter, close, openArea, savedOnly, categories, restore } = props;
  const catalog = catalogOf(store.products);
  const words = useDeferredValue(view.q ?? "");
  const found = useMemo(() => {
    const section = savedOnly ? marks.saved.flatMap((id) => catalog.byId.get(id) ?? [])
      : view.sec && view.sec !== "all" ? sectionEntries(store, catalog, view.sec, marks.recent)?.entries ?? [] : null;
    if (!words) return section ?? catalog.entries;
    const hits = search(catalog, words);
    if (!section) return hits;
    const inside = new Set(section);
    return hits.filter((e) => inside.has(e));
  }, [store, catalog, words, savedOnly, view.sec, marks.saved, marks.recent]);
  const shown = useMemo(() => sortEntries(store, filterEntries(store, found, filtersOf(view), province), view.sort), [store, found, view, province]);
  const alternatives = useMemo(() => {
    if (!words) return [];
    const scope = savedOnly ? new Set(marks.saved) : view.sec && view.sec !== "all"
      ? new Set(sectionEntries(store, catalog, view.sec, marks.recent)?.entries.map((e) => e.product.id)) : null;
    const sizes = otherSizes(catalog, words).filter((e) => !scope || scope.has(e.product.id));
    return sortEntries(store, filterEntries(store, sizes, filtersOf(view), province), view.sort);
  }, [store, catalog, words, savedOnly, view, marks.saved, marks.recent, province]);
  const toast = useToast();
  const switchSection = (target: StoreView) => {
    const pool = target.sec === "offers" ? sectionEntries(store, catalog, "offers")?.entries ?? [] : catalog.entries;
    const { next, dropped } = changeSection(view, target, pool);
    if (dropped) toast.show({ title: "أزلنا شرط «" + dropped + "» لعدم وجود هذا النوع في القسم الجديد.", meaning: "info" });
    setView(next);
  };
  const chips = filterWords(view, catalog, province);
  if (view.sort) chips.unshift({ key: "sort", label: SORT_LABELS[view.sort], off: { sort: undefined } });
  const other = view.q && !found.length ? suggest(catalog, view.q) : null;
  const all = { ...view, cat: undefined, sec: "all" };
  const reset = () => setView({ ...view, ...noFilters, sort: undefined });
  const place = store.store.code + (savedOnly ? "|saved" : "") + JSON.stringify({ ...view, cart: undefined });
  const selected = view.cat ?? (view.sec === "offers" ? "offers" : "all");
  const rail = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = rail.current, active = box?.querySelector(".selected");
    if (!box || !active) return;
    const a = active.getBoundingClientRect(), b = box.getBoundingClientRect();
    if (a.right > b.right || a.left < b.left) box.scrollBy({ left: a.left + a.width / 2 - b.left - b.width / 2 });
  }, [selected]);
  return <>
    {categories && (!view.sec || ["all", "offers"].includes(view.sec)) && <div ref={rail} className="horizontal chips" data-testid="category-chips" id="categoryList">
      {categories.map((c) => <button className={"chip" + (c.id === selected ? " selected" : "")} onClick={() => switchSection(c.target)}
        key={c.id} data-testid={"cat-" + c.id} aria-pressed={selected === c.id}>{c.short}</button>)}
    </div>}
    <section id="results">
      {savedOnly && <small>محفوظة على هذا الجهاز فقط.</small>}
      {chips.length > 0 && <div className="horizontal chips" data-testid="active-filters">{chips.map((c) => <button key={c.key}
        className="chip selected" data-testid={"off-" + c.key} onClick={() => setView({ ...view, ...c.off })}>{c.label}<I name="x" size={15} /></button>)}
        <button className="textlink" onClick={reset}>مسح الكل</button></div>}
      {view.was && view.q && <div className="row" data-testid="corrected"><small>هذه نتائج «{view.q}».</small>
        <button className="textlink" data-testid="as-typed" onClick={() => setView({ ...view, q: view.was, was: undefined })}>ابحث عن «{view.was}»</button></div>}
      <div className="title"><span data-testid="list-count" className="small" role="status">{productsText(shown.length)}</span>
        <button className="textlink" onClick={filter}><I name="filter" size={17} />تصفية وترتيب</button></div>
      {!!shown.length && !!alternatives.length && <Title title="الحجم المطابق" />}
      {shown.length ? <Results shop={props} key={place} shown={shown} place={place} restore={restore} /> :
        <div className="zero" role="status" data-testid="store-no-results">
          <div><I name="search" size={38} /></div><h2>{view.q ? "لا نتائج لكلمة «" + view.q + "»" : "لا منتج بهذه الشروط"}</h2>
          {other && !savedOnly ? <button className="primary" data-testid="suggestion" onClick={() => setView({ ...view, q: other.text, was: view.q })}>اعرض «{other.text}» · {productsText(other.count)}</button>
            : chips.length ? <button className="primary" data-testid="clear-filters" onClick={reset}>امسح الشروط</button>
            : view.cat && found.length ? <button className="primary" onClick={() => setView(all)} data-testid="search-everywhere">ابحث في كل الأقسام</button>
            : <><p>جرّب كلمة أقصر أو اسم العلامة وحده.</p><button className="primary" onClick={() => setView({ sec: "all" })} data-testid="browse-all">{savedOnly ? "كل المحفوظات" : "تصفّح كل المنتجات"}</button></>}
        </div>}
      {!!alternatives.length && <><Title title="أحجام أخرى" /><Grid {...props} entries={alternatives.slice(0, 6)} test="other-sizes" offset={4} /></>}
    </section>
    <FilterSheet open={filterOpen} close={close} store={store} catalog={catalog} found={found} view={view} setView={setView} province={province} chooseArea={openArea} />
  </>;
}
