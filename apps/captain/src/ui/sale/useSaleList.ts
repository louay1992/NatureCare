// The products of one part of the sale (a category, his favourites, what he sold lately, a search), read page by page with today's prices.
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { api } from "../../services/api";
import type { CatalogProduct } from "../../domain/types";

type Page = { key: string; source: CatalogProduct[] | null; rows: CatalogProduct[]; boxes: CatalogProduct[]; total: number };
export type Criteria = { available: boolean; ids?: string[]; search?: string; category?: string };
const moved = "تغيّر ترتيب الأصناف. أعد المحاولة.";

/** `criteria` null: nothing is asked for (the categories). `products` is the read the prices belong to: a new one asks for every line again. */
export function useSaleList({ criteria, products, offline, error, typed }: { criteria: Criteria | null; products: CatalogProduct[] | null; offline: boolean; error: string; /** He is writing it: wait for his finger. */ typed: boolean }) {
  const none = !criteria, key = JSON.stringify(criteria);
  const [results, setResults] = useState<Page | null>(null), [problem, setProblem] = useState(""), [retry, again] = useState(0), [more, setMore] = useState(false);
  const generation = useRef(0), scanned = useRef<Page | null>(null), alive = useRef(true);
  // The measured list stays mounted while the stock is read again. Only the lines of the current read show a price or take a touch.
  const same = !offline && !error && !none && results?.key === key ? results : null;
  const current = products && same?.source === products ? same : null;
  const retained = current ?? (!problem ? same : null);
  const refreshing = !!retained && !current;
  const loadedCount = useEffectEvent(() => (results?.key === key ? results.rows.length : 0));
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => {
    const seq = ++generation.current;
    let active = true;
    const wanted = loadedCount(), fresh = scanned.current;
    scanned.current = null;
    const reuse = products && !offline && !none && fresh?.source === products && fresh.key === key;
    queueMicrotask(() => {
      if (!active) return;
      setProblem(""); setMore(false);
      setResults((old) => (reuse ? fresh : !none && old?.key === key ? { ...old, source: null } : null));
    });
    if (!products || offline || none || reuse) return () => { active = false; };
    const read = async () => {
      const filter = JSON.parse(key) as Criteria, rows: CatalogProduct[] = [], boxes: CatalogProduct[] = [];
      let total: number | undefined;
      // Exactly the pages that were open for this part, published together: half an answer never cuts the list to one page.
      do {
        const page = await api.saleSelection(filter, rows.length);
        if (!active || seq !== generation.current) return;
        if (total !== undefined && total !== page.total) throw Error(moved);
        total = page.total;
        rows.push(...page.products);
        boxes.push(...page.boxes);
        if (!page.products.length) break;
      } while (rows.length < Math.min(wanted, total));
      if (new Set(rows.map((p) => p.id)).size !== rows.length) throw Error(moved);
      setResults({ key, source: products, rows, total, boxes });
    };
    const clock = setTimeout(() => {
      void read().catch((e: Error) => { if (active && seq === generation.current) setProblem(e.message); });
    }, typed && !wanted ? 230 : 0);
    return () => { active = false; clearTimeout(clock); };
  }, [key, products, offline, none, retry, typed]);
  const loadMore = async () => {
    if (!current || more || !products || offline || !criteria || current.rows.length >= current.total) return;
    const seq = generation.current;
    setMore(true); setProblem("");
    try {
      const page = await api.saleSelection(criteria, current.rows.length);
      if (!alive.current || seq !== generation.current) return;
      // The stock may change the order of the next page before its own news arrives: where the pages overlap this part is read again, and no
      // product stands in it twice.
      const prior = new Set(current.rows.map((p) => p.id));
      if (current.total !== page.total || page.products.some((p) => prior.has(p.id))) { again((n) => n + 1); return; }
      setResults({ key, source: products, rows: [...current.rows, ...page.products], total: page.total, boxes: [...current.boxes, ...page.boxes] });
    } catch (e) { if (alive.current && seq === generation.current) setProblem((e as Error).message); }
    finally { if (alive.current && seq === generation.current) setMore(false); }
  };
  /** What the camera read is the answer already: it is not asked for a second time. */
  const keep = (next: Criteria, page: { products: CatalogProduct[]; boxes: CatalogProduct[] }, source: CatalogProduct[]) => {
    const row: Page = { key: JSON.stringify(next), source, rows: page.products.slice(0, 1), total: 1, boxes: page.boxes };
    scanned.current = row.key === key ? null : row;
    setResults(row);
  };
  return { current, retained, refreshing, problem, more, loadMore, keep, retry: () => { if (current) void loadMore(); else again((n) => n + 1); } };
}
