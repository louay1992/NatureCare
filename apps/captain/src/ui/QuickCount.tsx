// «عدّ سريع»: he counts what he has in his hands and compares it with the record. It is a journey of its own (what to count → one product after
// another → what differs), it can be left and taken up again within this session, and it never sends or changes an amount (services/quickCount).
import React, { useEffect, useRef, useState } from "react";
import { Image, TextInput, View, useWindowDimensions, type ScrollView } from "react-native";
import { GoodsRow, L, LeafButton, LeafIcon, LeafPage, LeafSay, Note, PageScroll, PageTool, PaperPage, Progress, Row, Rows, Segments, SearchField, Squeeze, useLeaf, useUITheme, unbroken } from "@naturecare/ui";
import { api } from "../services/api";
import { countScope, mayCount, rememberCount, savedCount, useAuditEnabled, verifyCount } from "../services/quickCount";
import { countHeadline, countSplit, foundIn, gapWord, kinds, kindsOf } from "../domain/goods";
import { digits } from "../domain/inventory";
import { normalizeBarcode } from "../domain/stock";
import { categoryKey, localStockPage, type StockCategory, type StockFilters, type StockPage, type StockRow } from "../domain/stock";
import { collectPages, sortStock, type StockOrder } from "../domain/stockTools";
import type { Snapshot } from "../domain/types";
import { BarcodeScanner, type ScanOutcome } from "./BarcodeScanner";
import { GoodsSkeleton, NO_KIND, Swap, pictureOf, said, useTick } from "./goodsParts";
import { InnerPage } from "./InnerPage";
import { Empty } from "./primitives";

export type CountScope = { key: string; title: string; total: number; scope: string; load: (active: () => boolean) => Promise<StockRow[]> };
type From = {
  source: "probe" | "server" | "local"; low: number; order: StockOrder; categories: StockCategory[]; whole: number; tally?: StockPage["counts"];
  /** What his list is narrowed to now. */ shown?: { filters: StockFilters; total: number; title: string };
};
/** What he may count: what the list shows now, all of it, what needs him, or one kind. Each keeps a count of its own. */
export function countScopes(data: Snapshot, from: From): CountScope[] {
  const read = async (filters: StockFilters, total: number, active: () => boolean) => {
    if (from.source === "local") return localStockPage(data.stock, from.low, filters, 0, data.stock.length).rows;
    const first = await api.stockPage(filters, 0);
    if (!first || first.total !== total) throw Error("تغيّر الجرد. حدّث النتائج قبل العدّ.");
    return collectPages(first, (row) => row.product_id, (offset) => api.stockPage(filters, offset), active);
  };
  const one = (key: string, title: string, total: number, selection: string, parts: [StockFilters, number][]): CountScope => ({
    key, title, total, scope: countScope(data, selection),
    load: async (active) => { const rows: StockRow[] = []; for (const [filters, n] of parts) rows.push(...(n ? await read(filters, n, active) : [])); return sortStock(rows, from.order); },
  });
  const { shown, tally, whole } = from;
  return [
    shown && one("shown", `المعروض الآن: ${shown.title}`, shown.total, JSON.stringify(shown.filters), [[shown.filters, shown.total]]),
    one("all", "كل ما عندك", whole, "full", [[{ state: "all" }, whole]]),
    tally && one("need", "النافد وما قارب على النفاد", tally.out + tally.low, "need", [[{ state: "out" }, tally.out], [{ state: "low" }, tally.low]]),
    ...from.categories.map((x) => { const key = categoryKey(x); return one("c:" + key, x.name || NO_KIND, x.total, "category:" + key, [[{ category: key, state: "all" }, x.total]]); }),
  ].filter((x): x is CountScope => !!x && x.total > 0);
}

const MOST = 99999999;
export function QuickCount({ scopes, single, ready = true, onClose }: {
  scopes?: CountScope[]; /** One product, from its own page. */ single?: StockRow; /** The numbers of the scopes are read. */ ready?: boolean; onClose: () => void;
}) {
  const c = useLeaf(), theme = useUITheme(), tick = useTick(), { width } = useWindowDimensions(), allowed = useAuditEnabled();
  const [scopeKey, setScope] = useState(() => (scopes?.find((x) => savedCount(x.scope)) ?? scopes?.[0])?.key ?? "");
  const scope = scopes?.find((x) => x.key === scopeKey) ?? scopes?.[0];
  const [list, setList] = useState<StockRow[]>(single ? [single] : []), [index, focus] = useState(0), [entry, setEntry] = useState(""), [values, setValues] = useState<Record<number, number>>({});
  const [busy, wait] = useState(false), [error, fail] = useState(""), [tab, setTab] = useState<"gap" | "same" | "left" | null>(null), [query, search] = useState(""), [limit, extend] = useState(30), [scanning, scan] = useState(false);
  const version = useRef(0), flight = useRef(false), scroll = useRef<React.ElementRef<typeof ScrollView>>(null), input = useRef<React.ElementRef<typeof TextInput>>(null), away = useRef<(() => void) | null>(null);
  const [kept, keep] = useState(single ? "" : scope?.scope ?? ""), saved = scope && savedCount(scope.scope);
  useEffect(() => { const seq = version; return () => { seq.current++; }; }, []);
  useEffect(() => {
    if (!allowed || !mayCount() || single || !list.length || !kept) return;
    rememberCount(kept, { rows: list, counts: values, at: index, entry });
  }, [allowed, list, single, kept, values, index, entry]);
  const checked = async (work: (active: () => boolean) => void | Promise<void>) => {
    if (flight.current || !mayCount()) return;
    const seq = ++version.current, active = () => version.current === seq && mayCount();
    flight.current = true; wait(true); fail("");
    try { if (await verifyCount() && active()) await work(active); }
    catch (e) { if (active()) fail(said(e)); }
    finally { flight.current = false; if (active()) wait(false); }
  };
  const top = () => requestAnimationFrame(() => scroll.current?.scrollTo({ y: 0, animated: false }));
  const start = () => checked(async (active) => {
    if (!scope) return;
    const rows = await scope.load(active);
    if (!active()) return;
    if (!rows.length) { fail("لا أصناف متاحة للعدّ. حدّث نتائج الجرد."); return; }
    keep(scope.scope); setList(rows); focus(0); setValues({}); setEntry(""); setTab(null); top();
  });
  const resume = () => checked(() => { if (!scope || !saved) return; keep(scope.scope); setList(saved.rows); setValues(saved.counts); focus(saved.at); setEntry(saved.entry); top(); });
  const move = (next: number) => { tick(); focus(next); setEntry(values[next] == null ? "" : String(values[next])); fail(""); search(""); setTab(null); extend(30); top(); };
  const item = list[index], split = countSplit(list, values), left = split.left.length;
  const save = (text: string) => {
    if (!mayCount() || !allowed || busy || !item) return;
    if (!/^\d{1,8}$/.test(text)) { fail("اكتب العدد الذي في يدك، أو تخطَّ الصنف."); input.current?.focus(); return; }
    void checked(() => {
      const again = values[index] !== undefined;
      setValues((all) => ({ ...all, [index]: Number(text) }));
      const next = list.findIndex((_, i) => i > index && values[i] == null);
      move(again || next < 0 ? list.length : next);
    });
  };
  const change = (value: string) => {
    const text = digits(value).trim();
    if (!/^\d{0,8}$/.test(text)) { fail("أدخل عدداً صحيحاً من ثمانية أرقام أو أقل."); setEntry(""); return; }
    setEntry(text); fail("");
  };
  const onCode = async (code: string): Promise<ScanOutcome> => {
    const at = list.findIndex((row) => row.barcode && normalizeBarcode(row.barcode) === normalizeBarcode(code));
    if (at < 0) return { kind: "missing", title: "ليس ضمن هذا العدّ", detail: "امسح صنفاً آخر، أو ابدأ عدّاً يشمله." };
    scan(false); move(at);
    return { kind: "close" };
  };
  const result = !!list.length && !item, title = "عدّ سريع";
  const alert = !!error && <L accessibilityRole="alert" size={14} weight={600} color={c.red} center>{error}</L>;

  let page: React.ReactNode;
  if (!allowed) page = (
    <PaperPage title={title}><PageScroll><Empty icon="lock" title="أوقفت الإدارة العدّ السريع" detail={`${split.counted || saved ? "ما عددته محفوظ في هذه الجلسة، وتكمله حين تفعّله الإدارة. " : ""}تستطيع معرفة رصيد أي صنف من «معي».`}><LeafButton size="medium" label="عد إلى المخزون" onPress={() => away.current?.()} /></Empty></PageScroll></PaperPage>
  );
  else if (!list.length) page = (
    <PaperPage title={title} sub="مقارنة فقط، ولا يتغيّر رصيدك" foot={(
      <>
        {alert}
        {!!saved && <LeafButton testID="audit-resume" busy={busy} label={saved.at >= saved.rows.length ? "عد إلى نتيجة العدّ" : "أكمل عدّي السابق"} onPress={() => void resume()} />}
        <LeafButton testID="audit-start" kind={saved ? "second" : "main"} busy={busy && !saved} disabled={busy || !ready || !scope} label={scope ? `ابدأ عدّ ${kindsOf(scope.total)}` : "ابدأ العدّ"} onPress={() => void start()} />
      </>
    )}>
      <PageScroll>
        {!!saved && <Note icon="info" tone="warn" style={{ marginBottom: 12 }}>{`بدء عدّ جديد يمسح عدّك السابق: ${Object.keys(saved.counts).length} من ${saved.rows.length}.`}</Note>}
        <L color={c.muted} style={{ paddingBottom: 10 }}>عدّ ما تراه بيدك، ومعه ما وُضع في الأكياس. لا تعدّ ما هو في الطريق.</L>
        {busy ? <GoodsSkeleton count={4} label="جارٍ تجهيز الأصناف للعدّ" /> : (
          <Rows ground role="radiogroup" label="ماذا تعدّ؟">
            {(scopes ?? []).map((x) => { const was = savedCount(x.scope); return <Row key={x.key} mark="radio" on={x.key === scope?.key} title={x.title} note={kinds(x.total) + (was ? `، عددت منها ${Object.keys(was.counts).length}` : "")} onPress={() => { tick(); setScope(x.key); fail(""); }} />; })}
          </Rows>
        )}
      </PageScroll>
    </PaperPage>
  );
  else if (result) {
    const shown = tab ?? (split.gap.length ? "gap" : left ? "left" : "same"), indexes = { gap: split.gap, same: split.same, left: split.left }[shown];
    const matches = indexes.filter((i) => foundIn(list[i].name, list[i].barcode, query));
    page = (
      <LeafPage ground tone={split.gap.length ? "wait" : "done"} title={title} sub={`عددت ${split.counted} من ${list.length}`} scrollRef={scroll}
        lead={<LeafSay word={countHeadline(split.gap.length)} sentence="للمقارنة بسجلّك وحدك. لا يُرسل ولا يغيّر رصيداً." />}
        foot={left ? <LeafButton testID="audit-pending" label={`أكمل ${left === 1 ? "الصنف الباقي" : kindsOf(left)}`} onPress={() => move(split.left[0])} />
          : <><LeafButton testID="audit-finish" icon="check" label="انتهيت من المراجعة" onPress={() => away.current?.()} />{!single && <LeafButton kind="text" label="ابدأ عدّاً جديداً" onPress={() => { setList([]); setValues({}); focus(0); setEntry(""); setTab(null); }} />}</>}>
        <View style={{ gap: 12 }}>
          {list.length > 1 && <Segments label="نتيجة العدّ" value={shown} onChange={(key) => { setTab(key); extend(30); }} items={[{ key: "gap", label: "مختلف", count: split.gap.length, testID: "audit-filter-gap" }, { key: "same", label: "مطابق", count: split.same.length, testID: "audit-filter-same" }, { key: "left", label: "لم تعدّه", count: left, testID: "audit-filter-pending" }]} />}
          {indexes.length > 12 && <SearchField value={query} onChange={search} label="بحث للعدّ" placeholder="الصنف أو الباركود" />}
          {!matches.length && <L color={c.muted} center style={{ paddingVertical: 18 }}>{query.trim() ? "لا صنف مطابق" : shown === "gap" ? "لا فرق فيما عددته" : shown === "same" ? "لا صنف مطابق بعد" : "عددت كل الأصناف"}</L>}
          <View>
            {matches.slice(0, limit).map((i) => {
              const row = list[i], n = values[i], gap = n == null ? 0 : n - row.on_hand;
              return <GoodsRow key={row.product_id} testID={"audit-edit-" + i} title={row.name} onPress={() => move(i)} hint="عدّل العدد"
                block={{ image: pictureOf(row), figure: n == null ? "؟" : n, note: `سجلّك ${row.on_hand}`, noted: true, tone: gap ? "low" : "ok" }}
                bits={[n == null ? "لم تعدّه بعد" : { text: gapWord(gap), tone: gap ? "warn" : "good", strong: true }]} />;
            })}
          </View>
          {matches.length > limit && <LeafButton kind="text" label={`اعرض ${kindsOf(Math.min(30, matches.length - limit))} أخرى`} onPress={() => extend(limit + 30)} />}
        </View>
      </LeafPage>
    );
  } else {
    const picture = Math.min(200, width * 0.5), key = (icon: string, label: string, testID: string, off: boolean, press: () => void) => (
      <Squeeze testID={testID} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: off }} disabled={off} onPress={press} style={{ opacity: off ? 0.4 : 1 }} face={[{ width: 66, height: 64, alignItems: "center", justifyContent: "center", backgroundColor: c.tint, borderRadius: 24, borderBottomLeftRadius: 9 }]}><LeafIcon name={icon} size={24} /></Squeeze>
    );
    page = (
      <PaperPage title={single ? "عدّ هذا الصنف" : title} sub={single ? "مقارنة فقط، ولا يتغيّر رصيدك" : `عددت ${split.counted} من ${list.length}`}
        tools={single ? undefined : [<PageTool key="scan" icon="scan" label="امسح صنفاً لتعدّه" disabled={busy} onPress={() => scan(true)} />, <LeafButton key="end" testID="audit-results" kind="text" size="small" label="النتيجة" name="مراجعة ما عددته" disabled={busy} onPress={() => move(list.length)} />]}
        foot={(
          <>
            {alert}
            <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: 10 }}>
              {key("minus", "إنقاص العدد", "audit-minus", busy || !Number(entry), () => { fail(""); setEntry(String(Math.max(0, Number(entry) - 1))); })}
              <TextInput ref={input} testID="audit-qty" editable={!busy} value={entry} onChangeText={change} onSubmitEditing={() => save(entry)} returnKeyType="next" submitBehavior="submit" accessibilityLabel="عدد القطع الفعلي" placeholder="كم تعدّ؟" placeholderTextColor={c.muted} selectionColor={c.action} keyboardType="number-pad" maxLength={12} maxFontSizeMultiplier={1.2}
                style={{ flex: 1, minWidth: 0, height: 64, borderRadius: 22, borderWidth: 1.5, borderColor: error ? c.redAction : c.field, backgroundColor: c.bg, color: c.text, textAlign: "center", fontFamily: entry ? theme.font.heavy ?? theme.font.bold : theme.font.regular, fontWeight: "normal", fontSize: (entry ? (entry.length > 5 ? 22 : 30) : 17) * Math.min(theme.textScale ?? 1, 1.15), ...({ outlineStyle: "none" } as object) }} />
              {key("plus", "زيادة العدد", "audit-plus", busy || Number(entry) >= MOST, () => { fail(""); setEntry(String(Math.min(MOST, Number(entry) + 1))); })}
            </View>
            {entry ? <LeafButton testID="audit-next" icon="check" busy={busy} label={values[index] != null ? `عدّله إلى ${entry}` : split.left.some((i) => i > index) ? `سجّل ${entry} وانتقل للتالي` : `سجّل ${entry} واعرض النتيجة`} onPress={() => save(entry)} />
              : <LeafButton testID="audit-zero" kind="second" busy={busy} label="لا أجد منه شيئاً، سجّل 0" onPress={() => { setEntry("0"); save("0"); }} />}
            {list.length > 1 && (
              <View style={{ flexDirection: "row-reverse", justifyContent: "space-between" }}>
                <LeafButton kind="text" size="small" label="السابق" name="الصنف السابق" disabled={busy || !index} onPress={() => move(index - 1)} />
                <LeafButton kind="text" size="small" label="تخطَّه" name="تخطّي" disabled={busy} onPress={() => move(index + 1)} />
              </View>
            )}
          </>
        )}>
        <PageScroll ref={scroll}>
          {!single && <Progress value={split.counted / list.length} label={`عددت ${split.counted} من ${list.length}`} />}
          <Swap identity={item.product_id} style={{ alignItems: "center", paddingTop: 22 }}>
            <Image source={pictureOf(item)} accessible={false} resizeMode="cover" style={{ width: picture, height: picture, borderRadius: 56, borderBottomLeftRadius: 19, backgroundColor: c.tint }} />
            <L center size={24} weight={700} style={{ marginTop: 18, lineHeight: undefined }}>{unbroken(item.name)}</L>
            {!single && <L center color={c.muted} accessibilityLiveRegion="polite" style={{ marginTop: 4 }}>{`الصنف ${index + 1} من ${list.length}`}</L>}
            <L center size={14} color={c.muted} style={{ marginTop: single ? 6 : 0, maxWidth: 330 }}>لا نعرض العدد المسجّل حتى لا يؤثر في عدّك.</L>
          </Swap>
        </PageScroll>
      </PaperPage>
    );
  }
  return (
    <InnerPage onClose={onClose} closeRef={away} light={result} label="إغلاق">
      {page}
      {scanning && <BarcodeScanner title="امسح لتعدّ" onCode={onCode} onClose={() => scan(false)} />}
    </InnerPage>
  );
}
