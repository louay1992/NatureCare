// Where the rows of the captain's stock come from: the server when it can answer, the saved snapshot otherwise. The page draws what it says.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, NetworkError } from "../services/api";
import { collectPages, sortStock, type StockOrder } from "../domain/stockTools";
import { expectedPage, localStockPage, STOCK_PAGE, type StockFilters, type StockPage, type StockRow } from "../domain/stock";
import type { Snapshot } from "../domain/types";

const message = (e: unknown) => (e instanceof Error && e.message ? e.message : "تعذّر الاتصال بالخادم");

/** One list, by kind under their names, or the kinds first. */
export type StockShape = "list" | "group" | "tiles";
// What the captain last chose survives a trip to another tab (design reference §6: filters are kept). The server
// check is remembered too, so an older server is asked once per account and app run.
const memory: { owner: string; category: string | null; shape: StockShape; order: StockOrder; tight: boolean | null; collapsed: string[]; seen: string[]; server: boolean | null; /** What the server told last, for the page that opens again. */ loaded?: Loaded; known: ReadonlyMap<string, StockRow> } =
  { owner: "", category: null, shape: "list", order: "priority", tight: null, collapsed: [], seen: [], server: null, known: new Map() };
/** What is remembered of this account; another one starts anew. */
export function stockMemory(owner: string) {
  if (memory.owner !== owner) Object.assign(memory, { owner, category: null, shape: "list", order: "priority", tight: null, collapsed: [], seen: [], server: null, loaded: undefined, known: new Map() });
  return memory;
}

export const keepStock = (part: Partial<typeof memory>) => { Object.assign(memory, part); };

type Source = "probe" | "server" | "local";
/** `key`: the filters the rows were read for; until a new filter's page arrives the phone answers for it (expectedPage). */
type Loaded = { page: StockPage; rows: StockRow[]; key: string };

/**
 * The server when it can answer, the saved snapshot otherwise. Filters reload page one (the search waits for a pause
 * in typing); "more" appends the next page; the header's refresh reloads from page one.
 */
export function useStock(data: Snapshot, readonly: boolean, filters: StockFilters, shown: number, sort:StockOrder) {
  const low = Number(data.settings.low_stock || 3);
  const [source, setSource] = useState<Source>(readonly || memory.server === false ? "local" : "probe");
  const [loaded, keepLoaded] = useState<Loaded | undefined>(() => stockMemory(data.owner).loaded), [known, setKnown] = useState(() => stockMemory(data.owner).known);
  const setLoaded = useCallback((next: Loaded | undefined) => {
    keepLoaded(next);
    const rows = new Map(next ? [...memory.known, ...next.rows.map((row) => [row.product_id, row] as const)] : []);
    setKnown(rows);
    keepStock({ loaded: next, known: rows });
  }, []);
  const [busy, setBusy] = useState<"" | "first" | "more">("");
  // Counts the pages read from the server: what an action answered holds until the next one arrives.
  const [pages, setPages] = useState(0);
  const [error, setError] = useState("");
  const [fallback, setFallback] = useState("");
  const version = useRef(0);
  const key = JSON.stringify(filters)+":"+sort;
  const depth = useRef({ key, through: 0 });
  const fetchPage = useCallback(async (offset: number) => {
    const v = ++version.current;
    if (depth.current.key !== key) depth.current = {key, through:0};
    // A snapshot can arrive before "more" resolves. Its replacement must include
    // the requested page too, and swap the visible rows only once.
    if (offset) depth.current.through = offset + 1;
    const through = depth.current.through;
    setBusy(offset ? "more" : "first");
    setError("");
    try {
      const page = await api.stockPage(filters, offset);
      if (v !== version.current) return;
      if (!page) {
        memory.server = false;
        setSource("local");
        setLoaded(undefined);
      } else {
        if(sort!=="priority"){
          if(page.total>1200)throw Error("حدّد تصنيفاً لترتيب هذه النتائج");
          const rows=await collectPages(page,r=>r.product_id,n=>api.stockPage(filters,n),()=>v===version.current);
          if(v!==version.current)return;
          setLoaded({page,rows:sortStock(rows,sort),key});
        } else if (!offset && through > page.rows.length) {
          const rows = await collectPages(page, r=>r.product_id, n=>api.stockPage(filters,n), ()=>v===version.current, through);
          if (v !== version.current) return;
          depth.current.through = rows.length;
          setLoaded({page, rows, key});
        } else {
          depth.current.through = offset + page.rows.length;
          const old = memory.loaded; setLoaded({ page, rows: offset && old?.key === key ? [...old.rows, ...page.rows] : page.rows, key });
        }
        memory.server = true;
        setSource("server");
        setFallback("");
        setPages((n) => n + 1);
      }
    } catch (e) {
      if (v !== version.current) return;
      // Without the server the captain keeps his saved stock to read; on a later page, the rows already shown stay.
      if (offset) setError(message(e));
      else if (e instanceof NetworkError || !loaded) {
        setSource("local");
        setLoaded(undefined);
        setFallback(message(e));
      } else setError(message(e));
    } finally {
      if (v === version.current) setBusy("");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  // Going offline switches to the saved list at once; coming back asks the server again.
  useEffect(() => {
    if (readonly) {
      version.current++;
      return;
    }
    if (memory.server === false) return;
    const t = setTimeout(() => void fetchPage(0), filters.search ? 320 : 0);
    const seq=version;return () => {clearTimeout(t);seq.current++};
  }, [readonly, fetchPage, filters.search]);
  // The header's refresh (a new snapshot) reloads the first page too.
  const stamp = useRef(data.stock);
  useEffect(() => {
    if (stamp.current === data.stock) return;
    stamp.current = data.stock;
    // A new snapshot is the newer word on every product until the server tells of it again.
    setKnown(new Map());
    keepStock({ known: new Map() });
    if (!readonly && memory.server !== false) queueMicrotask(() => void fetchPage(0));
  }, [data.stock, readonly, fetchPage]);
  // Offline is the saved list whatever the server said before.
  const effective: Source = readonly ? "local" : source;
  const local = useMemo(() => (effective === "local" ? localStockPage(data.stock, low, filters, 0, sort==="priority"?shown:data.stock.length) : undefined),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [effective, data.stock, low, key, shown]);
  // A filter that the server has not answered yet is answered by the phone, and so is the first look at the page.
  const waits = effective !== "local" && loaded?.key !== key, expected = useMemo(() => (waits ? expectedPage(data.stock, known, loaded?.page.categories ?? [], low, filters, sort === "priority" ? STOCK_PAGE : data.stock.length) : undefined),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [waits, data.stock, known, low, key]);
  const retry = () => { memory.server = null; setFallback(""); setSource("probe"); void fetchPage(0); };
  // After opening or assembling boxes: page one again, so every row shows the server's numbers.
  const reload = () => { if (effective === "server") void fetchPage(0); };
  if (local) {
    return {
      source: effective, page: local, rows: sortStock(local.rows,sort).slice(0,shown), low, levels: data.stock.some((i) => i.reserved !== undefined),
      matching:true,loading: false, refreshing: false, more: false, error: "", fallback, readonly,
      loadMore: () => {}, retry, reload, stamp: pages, hasMore: local.total > shown,
    };
  }
  const empty = !loaded && !data.stock.length;
  return {
    source: effective, page: expected ? (empty ? undefined : expected) : loaded?.page, rows: expected ? sortStock(expected.rows, sort).slice(0, STOCK_PAGE) : !loaded ? [] : sort==="priority"?loaded.rows:loaded.rows.slice(0,shown),
    low: loaded?.page.low ?? low, levels: true,
    matching: loaded?.key===key,loading: empty, refreshing: !empty && (busy === "first" || loaded?.key !== key), more: busy === "more", error, fallback, readonly,
    loadMore: () => { if (!busy && loaded) void fetchPage(loaded.rows.length); },
    retry, reload, stamp: pages, hasMore: !!loaded && loaded.page.total > (sort==="priority"?loaded.rows.length:shown),
  };
}
