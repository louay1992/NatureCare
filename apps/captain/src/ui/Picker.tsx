// Choosing products, one page for an invoice, a request to the company and a hand-over to a captain: a field that finds by name or number, the
// scanner beside it, the kinds, what he has chosen so far, and a line for each product with its count.
import React, { useMemo, useState } from "react";
import { Platform, View, type FlatList } from "react-native";
import { Chip, GoodsCount, GoodsRow, L, LeafButton, PaperPage, RoundButton, SearchField, Section, useLeaf, useToast, type GoodsBit } from "@naturecare/ui";
import { foundIn } from "../domain/goods";
import type { StockCategory } from "../domain/stock";
import { BarcodeScanner, type ScanOutcome } from "./BarcodeScanner";
import { ChipLine, GoodsSkeleton, KindChip, KindsWindow, NO_KIND, NotLoaded, PageRows, pictureOf, useTick } from "./goodsParts";
import { Empty } from "./primitives";

export type PickItem = { id: string; name: string; image?: string | null; category?: string | null; code?: string | null; barcode?: string | null };
export type PickGroup<T extends PickItem> = { key: string; title?: string; end?: React.ReactNode; items: T[]; /** Under its lines. */ after?: React.ReactNode };
type Line<T extends PickItem> = { key: string; item?: T; head?: PickGroup<T>; after?: React.ReactNode; first?: boolean };

export function GoodsPicker<T extends PickItem>({ title, sub, tools, items, groups, loading = "جارٍ تحميل المنتجات", error, onRetry, count, onCount, chosen, max, onFull, bits, locked, searchLabel = "بحث عن منتج", noMatch = "جرّب كلمة واحدة من الاسم.", scan, foot, before, testID, listID, rowID, keyIDs, search, mine: opensOnMine = false, chips, onOpen, onSearch, more, looking }: {
  title: string; sub?: string; tools?: React.ReactNode; /** Nothing until they are read. */ items: readonly T[] | null; /** The parts of the whole list, where it has parts. */ groups?: PickGroup<T>[];
  loading?: string; error?: string; onRetry?: () => void;
  /** The server holds more than it sent: what he writes is asked of it too, `more` says so under the lines, and `looking` that an answer is on its way. */ onSearch?: (query: string) => void; more?: string; looking?: boolean;
  count: (id: string) => number; onCount: (item: T, n: number) => void; chosen: readonly T[]; /** The most of one product. */ max?: (item: T) => number; onFull?: (item: T, max: number) => string;
  bits?: (item: T) => (GoodsBit | false | undefined)[]; locked?: boolean; searchLabel?: string; noMatch?: string;
  scan?: { title: string; onCode: (code: string) => Promise<ScanOutcome>; testID?: string };
  foot?: React.ReactNode; /** Over the lines of the whole list. */ before?: React.ReactNode; testID?: string; listID?: string; rowID?: (id: string) => string; keyIDs?: (id: string) => { more: string; fewer: string }; /** What he is looking for when the page opens. */ search?: string; /** Opens on what he has chosen. */ mine?: boolean;
  /** Parts he can narrow the list to, beside the kinds. */ chips?: { key: string; label: string; has: (item: T) => boolean }[]; /** Where a press on a product leads, for the ones that lead somewhere. */ onOpen?: (item: T) => { label: string; go: () => void } | undefined;
}) {
  const c = useLeaf(), tick = useTick(), toast = useToast(), [q, setQ] = useState(search ?? ""), [kind, setKind] = useState<string | null>(null), [mine, setMine] = useState(opensOnMine), [part, setPart] = useState(""), [open, show] = useState<"" | "kinds" | "scan">("");
  const list = React.useRef<FlatList<Line<T>>>(null);
  const kinds = useMemo<StockCategory[]>(() => {
    const all = new Map<string, number>();
    for (const x of items ?? []) all.set(x.category || "", (all.get(x.category || "") ?? 0) + 1);
    return all.size > 1 ? [...all].map(([name, total]) => ({ id: name || NO_KIND, name: name || null, total })) : [];
  }, [items]);
  const own = mine && chosen.length > 0, narrowed = !!q.trim() || !!kind || !!part || own;
  const lines = useMemo<Line<T>[]>(() => {
    const line = (item: T): Line<T> => ({ key: item.id, item });
    if (narrowed || !groups) return (own ? chosen : items ?? []).filter((x) => (!part || own || !!chips?.find((chip) => chip.key === part)?.has(x)) && (!kind || (x.category || NO_KIND) === kind) && (!q.trim() || foundIn(x.name, x.barcode, q) || foundIn(x.name, x.code, q))).map(line);
    return groups.filter((group) => group.items.length).flatMap((group, i) => [...(group.title ? [{ key: "h:" + group.key, head: group, first: i === 0 }] : []), ...group.items.map((x) => ({ ...line(x), key: group.key + x.id })), ...(group.after ? [{ key: "a:" + group.key, after: group.after }] : [])]);
  }, [narrowed, own, items, groups, chosen, kind, q, part, chips]);
  const change = (then: () => void) => { tick(); then(); list.current?.scrollToOffset({ offset: 0, animated: false }); };
  const row = ({ item: x }: { item: Line<T> }) => {
    if (x.head) return <Section first={x.first} title={x.head.title!} end={x.head.end} />;
    if (!x.item) return <View style={{ paddingVertical: 8 }}>{x.after}</View>;
    const item = x.item, n = count(item.id), most = max?.(item), to = onOpen?.(item);
    return <GoodsRow low title={item.name} onPress={to?.go} label={to?.label} image={pictureOf(item)} bits={bits?.(item)} end={<GoodsCount testID={rowID?.(item.id)} ids={keyIDs?.(item.id)} name={item.name} value={n} max={most} disabled={locked} onChange={(next) => { tick(); onCount(item, next); }} onFull={most === undefined ? undefined : () => toast.show({ title: onFull?.(item, most) ?? `المتاح منه ${most} فقط`, meaning: "attention" })} />} />;
  };
  const none = narrowed && !lines.length;
  return (
    <>
      <PaperPage title={title} sub={sub} tools={tools} testID={testID} foot={foot} fixed={items ? (
        <View style={{ gap: 10 }}>
          <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: 10 }}>
            <View style={{ flex: 1, minWidth: 0 }}><SearchField value={q} onChange={(text) => { setQ(text); onSearch?.(text); if (text.trim()) setMine(false); }} label={searchLabel} placeholder="اسم المنتج أو رقمه" /></View>
            {!!scan && <RoundButton testID={scan.testID} icon="scan" label="أضف بالباركود" disabled={locked} onPress={() => { tick(); show("scan"); }} />}
          </View>
          <ChipLine label="تصفية المنتجات">
            {kinds.length > 0 && <KindChip name={kind} onPress={() => show("kinds")} />}
            <Chip label="ما اخترته" count={chosen.length} name={`ما اخترته ${chosen.length}`} on={own} disabled={!chosen.length} onPress={() => change(() => { setMine(!own); if (!own) { setQ(""); onSearch?.(""); } })} />
            {!!items && chips?.map((x) => { const n = items.filter(x.has).length; return n || part === x.key ? <Chip key={x.key} label={x.label} count={n} name={`${x.label} ${n}`} on={part === x.key && !own} onPress={() => change(() => { setMine(false); setPart(part === x.key && !own ? "" : x.key); })} /> : null; })}
          </ChipLine>
        </View>
      ) : undefined}>
        <PageRows<Line<T>> listRef={list} testID={listID} data={lines} keyExtractor={(x) => x.key} renderItem={row} extraData={count} initialNumToRender={10} windowSize={9} removeClippedSubviews={Platform.OS === "android"}
          ListHeaderComponent={(
            <View>
              {!items && !error && <GoodsSkeleton count={7} label={loading} />}
              {!items && !!error && <NotLoaded what="المنتجات" why={error} onRetry={onRetry} />}
              {!!items && (!narrowed || own) && before}
              {!!items && none && looking && <GoodsSkeleton count={2} label={loading} />}
              {!!items && none && !looking && <Empty icon="search" title="لا منتج مطابق" detail={noMatch}><LeafButton kind="second" size="medium" label={q.trim() ? "امسح البحث" : "كل المنتجات"} name="اعرض كل المنتجات" onPress={() => change(() => { setQ(""); onSearch?.(""); setKind(null); setPart(""); setMine(false); })} /></Empty>}
              {!!items && !items.length && !groups && <Empty icon="box" title="لا منتجات تختار منها" detail={noMatch} />}
            </View>
          )} ListFooterComponent={more && lines.length && !own ? <L size={14} color={c.muted} style={{ paddingVertical: 14 }}>{more}</L> : undefined} />
      </PaperPage>
      {open === "kinds" && <KindsWindow items={kinds} value={kind} onClose={() => show("")} onPick={(key) => { show(""); change(() => setKind(key)); }} />}
      {open === "scan" && scan && <BarcodeScanner title={scan.title} onCode={scan.onCode} onClose={() => show("")} />}
    </>
  );
}
