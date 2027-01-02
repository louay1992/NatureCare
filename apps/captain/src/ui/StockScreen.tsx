// «المخزون»: is it with me, how many may I give, what needs me. Its page is a list of products on the paper, what has none first; a product is a
// page of its own (StockItem), counting is a journey of its own (QuickCount), and what he does about his goods stands in one window behind
// «أعمال المخزون». The server pages, searches and counts (captain_stock_page); offline, or on a server without it, the same page reads the
// saved snapshot (useStock). Numbers belong to each product: totals over the whole stock would add unlike things.
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FlatList, Platform, View } from "react-native";
import { Chip, Glide, GlideList, GlideMark, GoodsDivide, GoodsRow, L, LeafButton, LeafIcon, Lit, Note, PageScroll, PageTool, PaperPage, SearchField, useLeaf } from "@naturecare/ui";
import type { Wanted } from "../domain/peers";
import { api, NetworkError } from "../services/api";
import { savedCount, useAuditEnabled } from "../services/quickCount";
import { digits } from "../domain/inventory";
import { countAr, goodsBits, goodsTone, kinds, KINDS_OF, needGroups, SACHETS_OPEN } from "../domain/goods";
import { packPairs, pairRow, type PackState } from "../domain/packs";
import { categoryKey, localStockPage, STOCK_PAGE, type StockFilter, type StockFilters, type StockPage, type StockRow } from "../domain/stock";
import type { StockOrder } from "../domain/stockTools";
import type { Snapshot } from "../domain/types";
import { alike } from "../domain/alike";
import { BarcodeScanner, type ScanOutcome } from "./BarcodeScanner";
import { askedStock, ChipLine, GoodsSkeleton, KindChip, KindTiles, KindsWindow, NO_KIND, NotMore, PageRows, StockStrip, pictureOf, rememberPictures, useDrawn, useTick, type StockTab, Part } from "./goodsParts";
import type { Refresh } from "./motion";
import { PacksPage } from "./Packs";
import { Empty, UiContext } from "./primitives";
import { countScopes, QuickCount } from "./QuickCount";
import { StockItem } from "./StockItem";
import { DisplayWindow, WorkWindow, type StockWork } from "./StockWindows";
import { keepStock, stockMemory, useStock, type StockShape } from "./useStock";

const CHIPS: { key: Exclude<StockFilter, "all">; label: string }[] = [{ key: "out", label: "نفد" }, { key: "low", label: "قارب" }, { key: "reserved", label: "محجوز" }];
const NONE_FOR = { all: "لا أصناف في هذا التصنيف", out: "كل أصنافك متوفرة", low: "لا صنف قارب على النفاد", reserved: "لا قطع محجوزة" } satisfies Record<StockFilter, string>;

type Line =
  | { key: string; kind: "row"; row: StockRow; said?: boolean; loose?: number }
  | { key: string; kind: "divide"; title: string; end?: string }
  | { key: string; kind: "group"; id: string; title: string; total: number; attention: number; open: boolean };

/** One product of the list; drawn again only when it says something else. */
const StockLine = React.memo(function StockLine({ row, said, loose, tight, noted, onLook }: { row: StockRow; said?: boolean; loose?: number; tight: boolean; noted: boolean; onLook: (row: StockRow) => void }) {
  const tone = goodsTone(row);
  return (
    <GoodsRow tight={tight} title={row.name} label={`${row.name}، متاح ${row.available}`} onPress={() => onLook(row)}
      hint={[row.on_hand !== row.available ? `من ${row.on_hand}` : "", ...goodsBits(row, { said }).map((x) => x.text)].filter(Boolean).join("، ") || undefined}
      block={{ image: pictureOf(row), figure: row.available, note: row.on_hand !== row.available ? `من ${row.on_hand}` : undefined, tone: tone === "low" ? "ok" : tone, noted }}
      bits={[...goodsBits(row, { said }), !!loose && `و${countAr(loose, SACHETS_OPEN)}`]} />
  );
}, (was, now) => alike(was, now));

export function StockScreen({ data, tab, incoming, onTab, work, refresh, readonly = false, initialFilter = "all", onRestock, onSupply, onSell, onGive, onAsk }: {
  data: Snapshot;
  tab: StockTab; incoming?: number; onTab: (tab: StockTab) => void;
  /** What he can do about his goods from «أعمال المخزون». */ work: StockWork;
  refresh?: Refresh;
  /** Offline: the saved list only, nothing asked of the server. */ readonly?: boolean;
  /** Where the page opens; the home stock alert opens it on what ran out or ran low. */ initialFilter?: StockFilter;
  /** Takes the captain to the product invoices, where he adds what he received. */ onRestock?: () => void;
  onSupply?: (product?: string) => void; onSell?: (product: string) => void; onGive?: (product: Wanted) => void; onAsk?: (product: Wanted) => void;
}) {
  const { prefs } = React.useContext(UiContext), tick = useTick(), drawn = useDrawn(refresh), owner = data.owner, memory = stockMemory(owner), c = useLeaf();
  const [asked] = useState(() => askedStock(data.owner)), [q, setQ] = useState(""), [finding, find] = useState(asked === "find"), [filter, setFilter] = useState<StockFilter>(initialFilter), [category, setCategory] = useState<string | null>(memory.category);
  const [shape, setShape] = useState<StockShape>(memory.shape), [sort, setSort] = useState<StockOrder>(memory.order), [tight, setTight] = useState(memory.tight ?? prefs.cardDensity === "dense");
  const [collapsed, setCollapsed] = useState<string[]>(memory.collapsed), [shown, setShown] = useState(STOCK_PAGE), [open, setOpen] = useState<StockRow | null>(null);
  const [window, show] = useState<"" | "work" | "display" | "kinds" | "scan" | "count" | "packs">(asked === "scan" || asked === "count" ? asked : "");
  // The pair's numbers as the server answered an action, until the list is read again.
  const [answered, setAnswered] = useState<{ stamp: number; map: Record<string, PackState> }>({ stamp: -1, map: {} });
  const list = useRef<FlatList<Line>>(null), place = useRef(0), [begun, begin] = useState(0), counts = useAuditEnabled();
  const needle = digits(q.trim()), order: StockOrder = shape === "group" ? "priority" : sort;
  // A remembered category the current list does not have is ignored by the server and by the snapshot alike.
  const filters = useMemo<StockFilters>(() => (finding
    ? { search: needle || undefined, state: "all", grouped: false }
    : { category: category || undefined, state: filter, grouped: !category && (shape === "group" || (shape === "tiles" && filter !== "all")) }), [finding, needle, category, filter, shape]);
  const stock = useStock(data, readonly, filters, shown, order), page = stock.page;
  useEffect(() => rememberPictures(stock.rows), [stock.rows]);
  const packs = useMemo(() => (answered.stamp === stock.stamp ? answered.map : {}), [answered, stock.stamp]);
  const categories = useMemo(() => {
    const all = page?.categories ?? [];
    return all.length > 1 || (all.length === 1 && all[0].name) ? all : [];
  }, [page?.categories]);
  const whole = (page?.categories ?? []).reduce((n, x) => n + x.total, 0), total = page?.total ?? 0, tally = page?.counts ?? { all: 0, low: 0, out: 0, reserved: 0 };
  // A remembered category the list no longer has (another account, another source) is ignored, not shown empty.
  const chosen = finding || (category && page && !page.categories.some((x) => categoryKey(x) === category)) ? null : category;
  const kind = chosen ? categories.find((x) => categoryKey(x) === chosen) : undefined, tiles = !finding && shape === "tiles" && !chosen && !!categories.length && whole > 4;
  const follow = useCallback((y: number) => { place.current = y; }, []);
  const top = () => list.current?.scrollToOffset({ offset: 0, animated: false });
  // From further down, another choice is another list that begins at its top: nothing he was not looking at leaves it or moves in it.
  const pick = (change: () => void) => { tick(); change(); setShown(STOCK_PAGE); if (place.current > 1) begin(begun + 1); top(); };
  const choose = (key: string | null) => pick(() => { keepStock({ category: key }); setCategory(key); });
  const clear = () => pick(() => { keepStock({ category: null }); setCategory(null); setFilter("all"); });
  const closeFind = () => { find(false); setQ(""); setShown(STOCK_PAGE); };
  const look = useCallback((row: StockRow) => {
    keepStock({ seen: [row.product_id, ...stockMemory(owner).seen.filter((id) => id !== row.product_id)].slice(0, 4) });
    setOpen(row);
  }, [owner, setOpen]);
  // A scanned or typed barcode opens the product it belongs to, or says why it is not here.
  const onCode = useCallback(async (code: string): Promise<ScanOutcome> => {
    const local = () => localStockPage(data.stock, stock.low, { barcode: code }, 0, 1);
    let found: StockPage | undefined;
    if (stock.source === "local") found = local();
    else {
      try { found = await api.stockPage({ barcode: code }, 0); }
      catch (e) { if (e instanceof NetworkError) found = local(); else throw e; }
      found ??= local();
    }
    const row = found.rows[0];
    if (row) { show(""); look(row); return { kind: "close" }; }
    if (found.match) return { kind: "missing", title: `«${found.match.name}» ليس في مستودعك`, detail: "المنتج في الكتالوج، لكن لا كمية منه عندك." };
    return { kind: "missing", title: "لا صنف بهذا الباركود", detail: "تأكد من الرقم، أو اطلب من الإدارة تسجيله على المنتج." };
  }, [data.stock, stock.low, stock.source, look, show]);

  const saved = open && data.stock.find((x) => x.product_id === open.product_id);
  const item = open && (stock.rows.find((x) => x.product_id === open.product_id) ?? (saved ? localStockPage([saved], stock.low).rows[0] : open) ?? open);
  const pairs = useMemo(() => packPairs(stock.rows).flatMap((x) => (x.kind === "pair" ? [packs[x.key] ?? x.pack] : [])), [stock.rows, packs]);
  const lines = useMemo(() => {
    const out: Line[] = [], groups = page?.groups ?? [];
    if (tiles) return out;
    // A box and the sachets it opened into are one line of the whole list; where he filters or looks for one, each stands for itself.
    const merged = !finding && filter === "all", rows: { row: StockRow; loose?: number }[] = [];
    for (const x of packPairs(stock.rows)) {
      if (x.kind === "row") { rows.push({ row: x.row }); continue; }
      const pack = packs[x.key], box = x.box && (pack ? { ...x.box, ...pairRow(pack, "box", stock.low) } : x.box), sachet = x.sachet && (pack ? { ...x.sachet, ...pairRow(pack, "sachet", stock.low) } : x.sachet);
      if (box) rows.push({ row: box, loose: merged && sachet ? sachet.on_hand : undefined });
      if (sachet && !(merged && box)) rows.push({ row: sachet });
    }
    const line = ({ row, loose }: (typeof rows)[number], known?: boolean): Line => ({ key: row.product_id, kind: "row", row, loose, said: known });
    if (filters.grouped) {
      let last = "";
      for (const x of rows) {
        const id = x.row.category_id ?? "none", shut = collapsed.includes(id);
        if (id !== last) {
          const info = groups.find((g) => categoryKey(g) === id);
          out.push({ key: "g:" + id, kind: "group", id, title: x.row.category || NO_KIND, total: info?.total ?? 0, attention: info?.attention ?? 0, open: !shut });
          last = id;
        }
        if (!shut) out.push(line(x));
      }
      return out;
    }
    if (order !== "priority" || finding || filter !== "all") return rows.map((x) => line(x, filter === "low"));
    const by = new Map(rows.map((x) => [x.row.product_id, x]));
    for (const group of needGroups(rows.map((x) => x.row))) {
      if (group.key !== "none") out.push({ key: "d:" + group.key, kind: "divide", title: group.key === "low" ? "قارب على النفاد" : "متوفر", end: stock.rows.length < total ? undefined : kinds(group.rows.length) });
      for (const row of group.rows) out.push(line(by.get(row.product_id)!, group.key === "low"));
    }
    return out;
  }, [page?.groups, tiles, finding, filter, stock.rows, stock.low, total, packs, filters.grouped, collapsed, order]);
  const noted = stock.rows.some((x) => x.on_hand !== x.available);
  const loadMore = () => { if (stock.source === "local" || order !== "priority") setShown(shown + STOCK_PAGE); else stock.loadMore(); };
  const drawRow = useCallback((row: StockRow, { said, loose }: { said?: boolean; loose?: number } = {}) => <StockLine row={row} said={said} loose={loose} tight={tight} noted={noted} onLook={look} />, [tight, look, noted]);
  const draw = useCallback(({ item: x }: { item: Line }) => {
    const line = () => {
    if (x.kind === "divide") return <GoodsDivide title={x.title} end={x.end} />;
    if (x.kind === "group") return <GroupHead line={x} onToggle={() => { const next = collapsed.includes(x.id) ? collapsed.filter((id) => id !== x.id) : [...collapsed, x.id]; keepStock({ collapsed: next }); setCollapsed(next); }} />;
    return drawRow(x.row, x);
    };
    return <Glide id={x.key}>{line()}</Glide>;
  }, [drawRow, collapsed]);

  const scopes = counts && (window === "count" || window === "work") ? countScopes(data, { source: stock.source, low: stock.low, order, categories, whole, tally: chosen || finding ? undefined : tally,
    shown: chosen || filter !== "all" ? { filters, total, title: [kind?.name, filter === "all" ? "" : CHIPS.find((x) => x.key === filter)!.label].filter(Boolean).join("، ") } : undefined }) : [];
  const nothing = !stock.loading && !stock.rows.length && !tiles;
  const before = finding && !needle ? memory.seen.map((id) => stock.rows.find((x) => x.product_id === id) ?? localStockPage(data.stock.filter((x) => x.product_id === id), stock.low).rows[0]).filter(Boolean) : [];
  const head = (
    <View>
      <GlideMark />
      {stock.source === "local" && !readonly && !!stock.fallback && <View style={{ paddingBottom: 10 }}><Note testID="stock-source-notice" tone="warn" icon="info" title="تعذّر الوصول إلى الخادم؛ تعرض آخر جرد محفوظ." action={<LeafButton size="small" kind="second" icon="refresh" label="أعد المحاولة" name="إعادة المحاولة" onPress={stock.retry} />} /></View>}
      {!!stock.error && !stock.rows.length && <Empty icon="unavailable" title="تعذّر تحميل مخزونك" detail={stock.error}><LeafButton label="أعد المحاولة" name="إعادة المحاولة" icon="refresh" size="medium" onPress={stock.retry} /></Empty>}
      {stock.loading ? <GoodsSkeleton testID="stock-loading" tight={tight} />
        : tiles ? <View testID="stock-categories" style={{ paddingTop: 4 }}>
          {(filter === "all" ? categories : page?.groups ?? []).length ? <KindTiles items={filter === "all" ? categories : page?.groups ?? []} onPick={(key) => choose(key)} /> : <NothingHere filter={filter} onClear={clear} />}
        </View>
          : nothing && !stock.error ? (finding
            ? <Empty icon="search" title="لا صنف بهذا الاسم أو الرقم" detail="جرّب كلمة واحدة من الاسم، أو امسح الباركود المطبوع على العبوة."><LeafButton kind="second" size="medium" icon="scan" label="امسح الباركود" onPress={() => show("scan")} /></Empty>
            : !whole ? <Empty icon="boxes" title="مستودعك فارغ الآن" detail="حين تستلم مناقلة أو تعتمد الإدارة فاتورة تظهر المنتجات هنا بكمياتها."><LeafButton size="medium" icon="inbound" label="الوارد إليك" onPress={() => onTab("stock-transfers")} /></Empty>
              : <NothingHere filter={filter} kind={kind?.name} onClear={clear} />)
            : finding ? <L testID="stock-count" accessibilityLiveRegion="polite" size={14} color={c.muted} style={{ paddingBottom: 2 }}>{kinds(total)}</L> : null}
    </View>
  );
  const foot = !finding && !tiles && onSupply && (filter === "out" || filter === "low") && total > 0 ? <LeafButton icon="msg" label="اطلب الناقص من الشركة" onPress={() => onSupply()} /> : undefined;
  return (
    <>
      <PaperPage title="المخزون" titleTestID="page-title" testID="stock-page" refresh={drawn} foot={foot}
        back={finding ? closeFind : null} backLabel="أغلق البحث"
        middle={finding ? <SearchField autoFocus value={q} onChange={(text) => { setQ(text); setShown(STOCK_PAGE); }} label="بحث في الجرد" placeholder="اسم المنتج أو رقم الباركود" /> : undefined}
        tools={finding ? <PageTool testID="stock-scan" icon="scan" label="مسح باركود" onPress={() => { tick(); show("scan"); }} /> : [
          <PageTool key="find" testID="stock-find" icon="search" label="ابحث في مخزونك" onPress={() => { setShown(STOCK_PAGE); find(true); }} />,
          <PageTool key="scan" testID="stock-scan" icon="scan" label="مسح باركود" onPress={() => { tick(); show("scan"); }} />,
          <PageTool key="work" testID="stock-work" icon="more" label="أعمال المخزون" onPress={() => show("work")} />,
        ]}
        beside="strip" strip={finding ? undefined : <StockStrip value={tab} incoming={incoming} onChange={onTab} />}
        fixed={finding || !page || !whole ? undefined : (
          <ChipLine label="تصفية المخزون" testID="stock-filters">
            {!!categories.length && <KindChip name={kind ? kind.name || NO_KIND : null} onPress={() => { if (stock.source !== "probe") show("kinds"); }} />}
            {CHIPS.filter((x) => tally[x.key] > 0 || filter === x.key).map((x) => <Chip key={x.key} label={x.label} name={`${x.label} ${tally[x.key]}`} count={tally[x.key]} on={filter === x.key} onPress={() => pick(() => setFilter(filter === x.key ? "all" : x.key))} />)}
          </ChipLine>
        )}>
        {finding && !needle ? (
          <PageScroll>
            <L color={c.muted} style={{ paddingTop: 6 }}>اكتب جزءاً من الاسم، أو الرقم المطبوع تحت الباركود.</L>
            {before.length > 0 && <Part title="فتحتها أخيراً">{before.map((row) => <View key={row.product_id}>{drawRow(row)}</View>)}</Part>}
          </PageScroll>
        ) : (
          <GlideList order={lines.map((x) => x.key)} scope={`${shape}|${finding}|${begun}`}><PageRows<Line> listRef={list} onPlace={follow} testID="stock-list" data={stock.loading ? [] : lines} keyExtractor={(x) => x.key} renderItem={draw} initialNumToRender={10} windowSize={7} maxToRenderPerBatch={8}
            removeClippedSubviews={Platform.OS === "android"}
            ListHeaderComponent={head ?? undefined}
            ListFooterComponent={!tiles && stock.rows.length ? (
              <View style={{ paddingTop: 6, alignItems: stock.more ? "stretch" : "center" }}>
                {stock.more ? <GoodsSkeleton count={2} tight={tight} label="جارٍ تحميل المزيد" /> : stock.error ? <NotMore why={stock.error} onRetry={stock.again} />
                  : stock.hasMore ? <LeafButton kind="text" label={`اعرض ${countAr(Math.min(STOCK_PAGE, total - stock.rows.length), KINDS_OF)} أخرى`} name={`عرض المزيد (${total - stock.rows.length})`} onPress={loadMore} /> : null}
              </View>
            ) : undefined} /></GlideList>
        )}
      </PaperPage>
      {window === "work" && <WorkWindow work={work} counting={counts ? { saved: scopes.map((x) => savedCount(x.scope)).find(Boolean) } : undefined} packs={pairs.length > 0}
        onCount={() => show("count")} onPacks={() => show("packs")} onDisplay={() => show("display")} onRefresh={refresh ? () => { show(""); refresh.onRefresh(); } : undefined} onClose={() => show("")} />}
      {window === "display" && <DisplayWindow shape={shape} order={order} tight={tight} low={stock.low} onClose={() => show("")}
        onShape={(next) => pick(() => { keepStock({ shape: next }); setShape(next); if (next === "group") { keepStock({ order: "priority" }); setSort("priority"); } })}
        onOrder={(next) => pick(() => { keepStock({ order: next }); setSort(next); if (shape === "group" && next !== "priority") { keepStock({ shape: "list" }); setShape("list"); } })}
        onTight={(next) => { keepStock({ tight: next }); setTight(next); }} />}
      {window === "kinds" && <KindsWindow items={categories} value={chosen} onClose={() => show("")} onPick={(key) => { show(""); choose(key); }} />}
      {window === "scan" && <BarcodeScanner title="امسح لتفتح الصنف" onCode={onCode} onClose={() => show("")} />}
      {window === "count" && <QuickCount scopes={scopes} ready={!stock.refreshing} onClose={() => show("")} />}
      {window === "packs" && <PacksPage pairs={pairs} readonly={readonly || stock.source !== "server"} onClose={() => show("")}
        onDone={(after) => { setAnswered((all) => ({ stamp: stock.stamp, map: { ...(all.stamp === stock.stamp ? all.map : {}), [after.sachet.id]: after } })); stock.reload(); }} />}
      {item && <StockItem key={item.product_id} item={item} low={stock.low} levels={stock.levels} live={stock.source === "server"} readonly={readonly} owner={data.owner} onClose={() => setOpen(null)}
        pack={pairs.find((x) => x.box.id === item.product_id || x.sachet.id === item.product_id)} onPacks={() => { setOpen(null); show("packs"); }}
        onOther={(which, pack) => { const id = pack[which].id; look(stock.rows.find((x) => x.product_id === id) ?? pairRow(pack, which, stock.low)); }}
        onRestock={onRestock} onSupply={readonly ? undefined : onSupply} onSell={readonly ? undefined : onSell} onGive={readonly ? undefined : onGive} onAsk={readonly ? undefined : onAsk} />}
    </>
  );
}

function NothingHere({ filter, kind, onClear }: { filter: StockFilter; kind?: string | null; onClear: () => void }) {
  return <Empty icon="checkc" title={NONE_FOR[filter]} detail={kind ? `ضمن «${kind}».` : undefined}><LeafButton kind="second" size="medium" label="اعرض كل مخزونك" name="مسح الفلاتر" onPress={onClear} /></Empty>;
}

/** The name of a kind over its products; a press folds them away. */
function GroupHead({ line, onToggle }: { line: Extract<Line, { kind: "group" }>; onToggle: () => void }) {
  const c = useLeaf();
  return (
    <Lit accessibilityRole="button" accessibilityLabel={`${line.title}، ${kinds(line.total)}${line.attention ? `، ${needs(line.attention)}` : ""}`} accessibilityState={{ expanded: line.open }} aria-expanded={line.open} onPress={onToggle} past={10}
      style={{ flexDirection: "row-reverse", alignItems: "center", gap: 10, minHeight: 48, marginTop: 14 }}>
      <L size={17} weight={700} style={{ flex: 1 }}>{line.title}</L>
      <L size={14} color={c.muted}>{kinds(line.total)}{line.attention ? <L size={14} weight={700} color={c.warn}>{`، ${needs(line.attention)}`}</L> : null}</L>
      <View style={{ transform: [{ rotate: line.open ? "180deg" : "0deg" }] }}><LeafIcon name="chev" size={18} color={c.field} /></View>
    </Lit>
  );
}
const needs = (n: number) => (n === 1 ? "واحد يحتاجك" : `${n} تحتاجك`);
