// What the store's home shows and in which order (pure, tests/home.test.ts). Her own choices come first, then what is
// real in the catalogue (offers that run, the server's own ranking of what is ordered, what is new), then the categories.
// A product appears once: a later shelf leaves out what an earlier one showed. Each shelf is two rows and «عرض الكل».
import type { Catalog, Entry } from "./catalog.ts";
import { productOffers, storeSections, type OpenStore, type StoreRoutine } from "./model.ts";

export type Shelf =
  | { key: string; kind: "shelf"; title: string; entries: Entry[]; total: number; /** The product whose photo opens her collection. */ cover?: Entry; /** Opens whole: a section, or a category. */ all: { sec?: string; cat?: string } }
  | { key: string; kind: "pins"; title: string; pins: { entry: Entry; note: string }[] }
  | { key: string; kind: "recent"; title: string; entries: Entry[] }
  | { key: string; kind: "routine"; title: string; routine: StoreRoutine };

export const SEC_TITLES: Record<string, string> = { picks: "مختارات المعرض", offers: "عروض تعمل الآن", popular: "الأكثر طلباً", fresh: "وصل حديثاً", recent: "شاهدته مؤخراً", all: "كل المنتجات" };

/** The products of a section shown whole («عرض الكل»), and its title; null when the store has no such section. */
export function sectionEntries(store: OpenStore, catalog: Catalog, sec: string, recent: string[] = []): { title: string; entries: Entry[] } | null {
  const of = (ids: string[]) => ids.map((id) => catalog.byId.get(id)).filter((e): e is Entry => !!e);
  if(sec.startsWith("r-")){
    const r=store.routines.find(x=>x.id===sec.slice(2));
    return r?{title:r.name,entries:of(r.steps.map(s=>s.product_id))}:null;
  }
  if(sec.startsWith("b-")){
    const b=store.studio?.sections.find(x=>x.id===sec.slice(2)&&!x.hide);
    if(!b)return null;
    const entries=b.category?catalog.entries.filter(e=>e.product.category_id===b.category):b.products?of(b.products):
      b.id==="collections"?of([...new Set(store.collections.flatMap(c=>c.product_ids))]):
      b.id==="routines"?of([...new Set(store.routines.flatMap(r=>r.steps.map(s=>s.product_id)))]):
      b.id==="pins"?of(store.pins.map(p=>p.id)):b.id==="picks"?of(store.picks):
      b.id==="discovery"?catalog.entries:sectionEntries(store,catalog,b.id,recent)?.entries??[];
    return {title:b.title,entries};
  }
  switch (sec) {
    case "all": return { title: SEC_TITLES.all, entries: catalog.entries };
    case "picks": return { title: SEC_TITLES.picks, entries: of([...new Set([...store.pins.map((p) => p.id), ...store.picks])]) };
    case "offers": return { title: SEC_TITLES.offers, entries: catalog.entries.filter((e) => productOffers(store, e.product).length > 0) };
    case "popular": return { title: SEC_TITLES.popular, entries: catalog.entries.filter((e) => e.product.popular_rank != null).sort((a, b) => a.product.popular_rank! - b.product.popular_rank!) };
    case "fresh": return { title: SEC_TITLES.fresh, entries: catalog.entries.filter((e) => e.product.fresh) };
    case "recent": return { title: SEC_TITLES.recent, entries: of(recent) };
    default: {
      const c = sec.startsWith("c-") ? store.collections.find((x) => x.id === sec.slice(2)) : undefined;
      return c ? { title: c.name, entries: of(c.product_ids) } : null;
    }
  }
}

/** Whole rows only: a shelf never ends on half a row while it has more to show. */
function rows(entries: Entry[], columns: number) {
  const most = columns * 2;
  if (entries.length >= most) return entries.slice(0, most);
  return entries.length > columns ? entries.slice(0, entries.length - (entries.length % columns)) : entries;
}

export function homeShelves(store: OpenStore, catalog: Catalog, { columns, recent, returning }: { columns: number; recent: string[]; returning: boolean }): Shelf[] {
  const out: Shelf[] = [], used = new Set<string>();
  const shelf = (key: string, title: string, entries: Entry[], all: { sec?: string; cat?: string }, least = 2, cover?: Entry) => {
    if (entries.length < Math.min(least, 1)) return;
    const fresh = entries.filter((e) => !used.has(e.product.id));
    // What an earlier shelf showed is left out; a shelf with almost nothing new is not worth a second look.
    // The one she gave a cover stays: its cover opens the whole of it.
    if (fresh.length < least && !cover) return;
    const shown = rows(fresh, columns);
    shown.forEach((e) => used.add(e.product.id));
    out.push({ key, kind: "shelf", title, entries: shown, total: entries.length, ...(cover ? { cover } : {}), all });
  };
  const section = (sec: string) => sectionEntries(store, catalog, sec, recent)!;
  const seen = recent.map((id) => catalog.byId.get(id)).filter((e): e is Entry => !!e);
  // She has been here before: what she looked at last is the shortest way on.
  if (returning && seen.length >= 2) out.push({ key: "recent", kind: "recent", title: SEC_TITLES.recent, entries: seen });

  const pins = store.pins.map((p) => ({ entry: catalog.byId.get(p.id), note: p.note })).filter((p): p is { entry: Entry; note: string } => !!p.entry);
  if (pins.length) { out.push({ key: "pins", kind: "pins", title: `توصيات ${store.store.display_name}`, pins }); pins.forEach((p) => used.add(p.entry.product.id)); }
  let ranked = false;
  const ranking = () => { if (ranked) return; ranked = true; for (const sec of ["popular", "fresh"]) shelf(sec, SEC_TITLES[sec], section(sec).entries, { sec }); };
  // Categories of one product each would be a column of half-empty rows: two or more of them share one shelf at the end.
  const alone: Entry[] = [];
  const listed = (ids: string[]) => ids.flatMap((id) => catalog.byId.get(id) ?? []);
  const cats = storeSections(store).filter((s) => s.kind === "categories").map((s) => listed(s.ids));
  const lone = cats.filter((entries) => entries.length === 1).length > 1;
  // Her order of sections, with the server's two rankings before the categories.
  for (const s of storeSections(store)) {
    if (s.kind === "categories") { ranking(); const cat = s.key.slice("category:".length); if (lone && s.ids.length === 1) { alone.push(...listed(s.ids)); continue; } shelf(s.key, s.title, listed(s.ids), { cat }, 1); }
    else if (s.kind === "routines") out.push({ key: s.key, kind: "routine", title: s.title, routine: s.routine });
    else if (s.kind === "collections") shelf(s.key, s.title, listed(s.ids), { sec: "c-" + s.key.slice("collection:".length) }, 1, s.cover ? catalog.byId.get(s.cover) : undefined);
    else shelf(s.kind, SEC_TITLES[s.kind], section(s.kind).entries, { sec: s.kind }, 1);
  }
  ranking();
  shelf("alone", out.length ? "من بقية الأقسام" : SEC_TITLES.all, alone, { sec: "all" }, 1);
  return out;
}
