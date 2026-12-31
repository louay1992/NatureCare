// One product: the whole amount with him first, as one strip cut into what he may give and what is promised, then what he can do about it, its
// last movements, and the rest. «السجل كله» is a page of its own with filters in words, a window for the finer ones, and a calendar for days.
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { View } from "react-native";
import { Chip, Facts, Field, GoodsBlock, GoodsLegend, GoodsMove, GoodsStrip, Ground, Keys, L, LeafButton, Note, PageScroll, PageTool, PaperPage, Row, Rows, Strip, useGutter, useLeaf, useToast, unbroken, useRoom, Picture } from "@naturecare/ui";
import type { Wanted } from "../domain/peers";
import { api } from "../services/api";
import { useLiveRevision } from "../services/liveBus";
import { useAuditEnabled } from "../services/quickCount";
import { countAr, BOXES, dayWord, goodsLead, goodsTone, inAndOut, kindsOf, moveSays, pieces, SACHETS, SACHETS_OPEN } from "../domain/goods";
import { digits, type StockInvoiceDetails } from "../domain/inventory";
import { damascusDay, shiftDay, when } from "../domain/operations34";
import type { PackState } from "../domain/packs";
import { movementNote, signedQty, type HistoryFilter, type MovementPage, type ProductInvoice, type StockMovement, type StockRow } from "../domain/stock";
import { collectPages, finerHistory, localHistory, type ExtraFilters } from "../domain/stockTools";
import { ChipLine, LinesSkeleton, NotLoaded, NotMore, pictureOf, said, useTick, Part } from "./goodsParts";
import { InnerPage, Win } from "./InnerPage";
import { invoiceWord } from "./invoiceWords";
import { Empty } from "./primitives";
import { QuickCount } from "./QuickCount";
import { RangeCalendar } from "./RangeCalendar";

type Query = HistoryFilter & ExtraFilters;
const LATEST: Query = { mode: "moves", aspect: "all", status: "all", reference: "", from: "", to: "" };

export function StockItem({ item, low, levels, live, readonly, owner, pack, onPacks, onOther, onClose, onRestock, onSupply, onSell, onGive, onAsk }: {
  item: StockRow; low: number; levels: boolean; live: boolean; readonly: boolean; owner: string;
  pack?: PackState; /** Opens «علب وظروف» in the place of this page, or over it. */ onPacks: () => void; /** Opens the other one of a box and its sachets. */ onOther: (which: "box" | "sachet", pack: PackState) => void;
  onClose: () => void; onRestock?: () => void; onSupply?: (product: string) => void; onSell?: (product: string) => void; onGive?: (product: Wanted) => void; onAsk?: (product: Wanted) => void;
}) {
  const c = useLeaf(), toast = useToast(), { width } = useRoom(), counts = useAuditEnabled(), revision = useLiveRevision("stock", live), away = useRef<(() => void) | null>(null);
  const [view, show] = useState<"" | "moves" | "invoices" | "photo" | "count">("");
  const { product_id: id, on_hand: hand, available: free } = item, held = levels ? Math.max(0, hand - free) : 0, tone = goodsTone(item), lead = goodsLead(item, low);
  // What he asks for leaves this page: it goes to the page where that is done.
  const leave = (then: () => void) => () => { onClose(); then(); };
  const other = pack && (pack.box.id === id ? "sachet" : "box"), side = pack && other ? pack[other] : undefined;
  const copy = () => { void import("expo-clipboard").then((clip) => clip.setStringAsync(item.barcode!)).then(() => toast.show({ title: "نُسخ رقم الباركود", meaning: "done" })).catch(() => {}); };
  const foot = free > 0 ? onSell && <LeafButton testID="stock-item-sell" icon="cart" label="أضفه إلى بيع خاص" onPress={leave(() => onSell(id))} />
    : onSupply && <LeafButton testID="stock-item-supply" icon="msg" label="اطلبه من الشركة" onPress={leave(() => onSupply(id))} />;
  return (
    <InnerPage onClose={onClose} closeRef={away}>
      <PaperPage title={unbroken(item.name)} sub={item.category || undefined} foot={foot || undefined} tools={<PageTool icon="eye" label="كبّر الصورة" onPress={() => show("photo")} />}>
        <PageScroll>
          <View style={{ flexDirection: "row-reverse", alignItems: "center", flexWrap: "wrap", gap: width <= 369 ? 12 : 16, paddingTop: 4, paddingBottom: 16 }}>
            <GoodsBlock size="large" image={pictureOf(item)} figure={free} note={hand !== free ? `من ${hand}` : hand ? "متاح" : undefined} tone={tone} />
            <View accessible style={{ flex: 1, minWidth: 116 }}>
              <L size={17} weight={700} color={lead.bad ? c.red : undefined}>{lead.word}</L>
              <L color={c.muted}>{lead.note}</L>
            </View>
          </View>
          <GoodsStrip label={`المتاح ${free}، المحجوز ${held}`} parts={[{ key: "free", value: free, tone: "free" }, { key: "held", value: held, tone: "held" }]} />
          <Ground style={{ marginTop: hand ? 12 : 0, paddingVertical: 5 }}>
            <GoodsLegend tone="free" title="تستطيع بيعه أو إعطاءه" value={free} />
            {held > 0 && <GoodsLegend tone="held" title="محجوز" note="لطلبات أو كباتن، ولا يُباع مرة ثانية" value={held} />}
          </Ground>
          <Keys label="أفعال على الصنف" style={{ marginTop: 12 }} items={[
            free > 0 && onGive && { icon: "swap", label: "أعطه لكابتن", onPress: leave(() => onGive({ id, name: item.name, image: item.image })) },
            onAsk && { icon: "inbound", label: "اطلبه من كابتن", onPress: leave(() => onAsk({ id, name: item.name, image: item.image })) },
            onSupply && tone !== "ok" && { icon: "msg", label: "اطلبه من الشركة", onPress: leave(() => onSupply(id)) },
          ]} />
          {!!pack && !!side && !!other && (
            <Part title="علب وظروف">
              <Rows>
                <Row icon="unpack" title={`${countAr(pack.box.on_hand, BOXES)} و${countAr(pack.sachet.on_hand, SACHETS_OPEN)}`} note={`في العلبة ${countAr(pack.size, SACHETS)}`} onPress={onPacks} />
                <Row icon={other === "box" ? "box" : "pack"} title={side.name} note={other === "box" ? "العلبة المغلقة نفسها" : "الظرف الذي يخرج من العلبة"} onPress={() => onOther(other, pack)} />
              </Rows>
            </Part>
          )}
          <Part title="آخر الحركات" end={live ? <LeafButton kind="text" size="small" label="السجل كله" name="السجل كله، حركات الصنف" onPress={() => show("moves")} /> : undefined}>
            <LastMoves key={revision} product={id} live={live} readonly={readonly} />
          </Part>
          <Part title="تفاصيل أخرى">
            <Rows>
              {counts && <Row icon="calc" title="عدّ هذا الصنف" label="عدّ هذا الصنف" note="مقارنة فقط، ولا يتغيّر الرصيد" onPress={() => show("count")} />}
              {live && <Row icon="receipt" title="فواتيره" onPress={() => show("invoices")} />}
              {!!onRestock && tone !== "ok" && <Row icon="plus" title="أدخل فاتورة وصلتك" note="تدخل مخزونك بعد اعتماد الإدارة" onPress={leave(onRestock)} />}
              {!!item.barcode && <Row icon="scan" title={item.barcode} label={`رقم الباركود ${item.barcode}`} hint="ينسخ الرقم" note="رقم الباركود، المسه لنسخه" chevron={false} onPress={copy} />}
            </Rows>
          </Part>
        </PageScroll>
      </PaperPage>
      {view === "photo" && (
        <Win title={unbroken(item.name)} onClose={() => show("")} footer={<LeafButton kind="second" label="إغلاق" name="أغلق الصورة" onPress={() => show("")} />}>
          <Picture source={pictureOf(item)} accessibilityLabel={`صورة ${item.name}`} resizeMode={item.image ? "contain" : "cover"} style={{ width: "100%", height: Math.min(340, width - 36), borderRadius: 32, borderBottomLeftRadius: 11, backgroundColor: c.tint }} />
          {!!item.category && <Facts items={[{ label: "التصنيف", value: item.category, words: true }]} />}
        </Win>
      )}
      {view === "count" && counts && <QuickCount single={item} onClose={() => show("")} />}
      {(view === "moves" || view === "invoices") && <InnerPage testID="product-record" onClose={() => show("")} label="رجوع إلى الصنف"><ItemRecord owner={owner} item={item} start={view} /></InnerPage>}
    </InnerPage>
  );
}

const Move = ({ row }: { row: StockMovement }) => {
  const title = moveSays(row), note = movementNote(row);
  return <GoodsMove quantity={signedQty(row.qty)} incoming={row.qty > 0} title={title} note={[when(row.created_at), note].filter(Boolean).join("، ")} after={row.qty_after}
    label={`${title}، ${signedQty(row.qty)}، ${when(row.created_at)}${row.qty_before != null && row.qty_after != null ? `، من ${row.qty_before} إلى ${row.qty_after}` : ""}`} />;
};

/** One list of the record: read page by page, or gathered whole where the finer filters are used. */
function useRecord<T extends { id: string; qty: number }>(product: string, query: Query, live = true) {
  const [state, set] = useState<{ rows: T[]; total: number; ready: boolean; more: boolean; error: string; missing: boolean }>({ rows: [], total: 0, ready: false, more: false, error: "", missing: false });
  const version = useRef(0);
  const load = useCallback(async (offset: number) => {
    const at = ++version.current, current = () => at === version.current;
    set((was) => ({ ...was, ready: offset > 0, more: offset > 0, error: "" }));
    try {
      const plain = query.mode === "moves" && !finerHistory(query) && query.aspect === "all" && !query.reference && !query.from;
      const page = plain ? (await api.stockMovements(product, offset)) as MovementPage | undefined as unknown as { rows: T[]; total: number } | undefined : await historyPage<T>(product, query, offset, current);
      if (!current()) return;
      set((was) => (page ? { rows: offset ? [...was.rows, ...page.rows] : page.rows, total: page.total, ready: true, more: false, error: "", missing: false } : { ...was, ready: true, more: false, missing: true }));
    } catch (e) { if (current()) set((was) => ({ ...was, ready: true, more: false, error: said(e) })); }
  }, [product, query]);
  useEffect(() => {
    if (!live) return;
    const sequence = version, timer = setTimeout(() => void load(0), query.reference || finerHistory(query) ? 300 : 0);
    return () => { clearTimeout(timer); sequence.current++; };
  }, [live, load, query]);
  return { ...state, load };
}
async function historyPage<T extends { id: string; qty: number }>(product: string, query: Query, offset: number, current: () => boolean) {
  const read = (n: number) => api.productHistory<never>(product, query, n) as unknown as Promise<{ rows: T[]; total: number }>;
  const page = await read(offset);
  if (!finerHistory(query)) return page;
  if (page.total > 600) throw Error("اختر فترة أقصر لتصفية 600 حركة أو فاتورة كحد أقصى.");
  const rows = localHistory(await collectPages(page, (row) => row.id, read, current), query);
  return { rows, total: rows.length };
}

function LastMoves({ product, live, readonly }: { product: string; live: boolean; readonly: boolean }) {
  const c = useLeaf(), { rows, ready, error, missing, load } = useRecord<StockMovement>(product, LATEST, live);
  if (!live || missing) return <L testID="stock-movements" color={c.muted}>{!missing && readonly ? "اتصل بالإنترنت لعرض حركة هذا المنتج." : "سجل الحركة غير متاح بعد على الخادم."}</L>;
  if (!ready) return <LinesSkeleton testID="movements-loading" count={3} label="جارٍ تحميل حركة المنتج" />;
  if (error) return <NotMore why={error} onRetry={() => void load(0)} />;
  return rows.length ? <View testID="stock-movements">{rows.slice(0, 3).map((row) => <Move key={row.id} row={row} />)}</View> : <L testID="stock-movements" color={c.muted}>لم يدخل مستودعك من قبل.</L>;
}

type Settings = { min: string; max: string; side: string; oldest: boolean; aspect: string; status: string; ref: string; period: string; from: string; to: string };
const CLEAR: Settings = { min: "", max: "", side: "all", oldest: false, aspect: "all", status: "all", ref: "", period: "all", from: "", to: "" };
// How he filtered one product's record stays as long as he stays on this account.
const kept: { owner: string; of: Map<string, Settings> } = { owner: "", of: new Map() };
const recall = (owner: string, key: string) => (kept.owner === owner ? kept.of.get(key) : undefined) ?? CLEAR;
const retain = (owner: string, key: string, settings: Settings) => { if (kept.owner !== owner) { kept.owner = owner; kept.of.clear(); } kept.of.set(key, settings); };

const WAYS: [string, string][] = [["all", "الكل"], ["in", "دخل"], ["out", "خرج"], ["transfer", "مناقلات"]];
const KINDS: [string, string][] = [["sale", "تسليم"], ["return", "مرتجع"], ["invoice", "فاتورة"], ["unpack", "فتح علب"], ["pack", "تجميع علب"], ["adjust", "جرد"]];
const PERIODS: [string, string][] = [["all", "كل الوقت"], ["1", "اليوم"], ["7", "7 أيام"], ["30", "30 يوماً"], ["custom", "أيام أختارها"]];

/** «سجل الصنف»: over the page of the product, and beside the stock on an open phone. */
export function ItemRecord({ owner, item, start }: { owner: string; item: StockRow; start: "moves" | "invoices" }) {
  const tick = useTick(), side = useGutter(), today = damascusDay(), [mode, setMode] = useState(start), [finer, setFiner] = useState(false);
  const [f, set] = useState<Settings>(() => recall(owner, `${item.product_id}:${start}`));
  const change = (next: Partial<Settings>) => { const all = { ...f, ...next }; set(all); retain(owner, `${item.product_id}:${mode}`, all); };
  const turn = (to: "moves" | "invoices") => { setMode(to); set(recall(owner, `${item.product_id}:${to}`)); };
  const custom = f.period === "custom", from = custom ? f.from : f.period === "all" ? "" : shiftDay(today, 1 - Number(f.period)), to = custom ? f.to || f.from : f.period === "all" ? "" : today;
  const badRange = !!f.min && !!f.max && Number(f.min) > Number(f.max), min = badRange ? "" : f.min, max = badRange ? "" : f.max;
  const query = useMemo<Query>(() => ({ mode, aspect: f.aspect, status: f.status, min, max, oldest: f.oldest, side: f.side, reference: digits(f.ref).trim().replace(/^#/, ""), from, to }),
    [mode, f.aspect, f.status, f.side, f.oldest, f.ref, min, max, from, to]);
  const special = KINDS.some(([key]) => key === f.aspect), count = [f.min || f.max, f.oldest, f.side !== "all", f.ref.trim(), f.period !== "all" && from, special].filter(Boolean).length, filtered = count > 0 || f.aspect !== "all" || f.status !== "all";
  const revision = useLiveRevision(mode === "invoices" ? "invoices" : "stock", true);
  const toggle = (next: Partial<Settings>) => { tick(); change(next); };
  const clear = () => { set(CLEAR); retain(owner, `${item.product_id}:${mode}`, CLEAR); };
  return (
    <>
      <PaperPage title={mode === "moves" ? "سجل الصنف" : "فواتير الصنف"} sub={item.name} tools={<PageTool icon="sliders" label="تصفية أدق" count={count || undefined} onPress={() => setFiner(true)} />}
        strip={<Strip inset={side} label="سجل الصنف" value={mode} onChange={turn} items={[{ key: "moves", label: "الحركات" }, { key: "invoices", label: "الفواتير" }]} />}
        fixed={mode === "moves" ? (
          <ChipLine key="moves" radios label="اتجاه الحركة">{WAYS.map(([key, label]) => <Chip key={key} role="radio" label={label} on={f.aspect === key} onPress={() => toggle({ aspect: key, ...(key === "in" || key === "out" ? { side: "all" } : null) })} />)}</ChipLine>
        ) : (
          <ChipLine key="invoices" label="الفواتير">
            <Chip label="الكل" on={f.aspect === "all" && f.status === "all"} onPress={() => toggle({ aspect: "all", status: "all" })} />
            {([["self", "أرسلتها أنا"], ["admin", "من الإدارة"]] as const).map(([key, label]) => <Chip key={key} label={label} on={f.aspect === key} onPress={() => toggle({ aspect: f.aspect === key ? "all" : key })} />)}
            {([["approved", "معتمدة"], ["pending", "بانتظار الاعتماد"], ["rejected", "مرفوضة"]] as const).map(([key, label]) => <Chip key={key} label={label} on={f.status === key} onPress={() => toggle({ status: f.status === key ? "all" : key })} />)}
          </ChipLine>
        )}>
        <PageScroll>
          {mode === "moves" ? <Moves key={JSON.stringify(query) + revision} product={item.product_id} query={query} filtered={filtered} period={!!from} onClear={clear} />
            : <Invoices key={JSON.stringify(query) + revision} product={item.product_id} query={query} filtered={filtered} onClear={clear} />}
        </PageScroll>
      </PaperPage>
      {finer && (
        <Win title="تصفية أدق" onClose={() => setFiner(false)} footer={<><LeafButton label="اعرض النتائج" onPress={() => setFiner(false)} />{count > 0 && <LeafButton kind="text" label="أزل كل التصفية" onPress={clear} />}</>}>
          <View>
            <Part first title="المدة"><Choices label="المدة" items={PERIODS} value={f.period} onChange={(period) => toggle({ period })} />
              {custom && <View style={{ marginTop: 14 }}><RangeCalendar from={f.from} to={f.to} last={today} onChange={(days) => toggle(days)} /></View>}</Part>
            {mode === "moves" && <>
              <Part title="نوع الحركة"><Choices label="نوع الحركة" items={KINDS} value={f.aspect} onChange={(key) => toggle({ aspect: f.aspect === key ? "all" : key })} role="checkbox" /></Part>
              {f.aspect !== "in" && f.aspect !== "out" && <Part title="الاتجاه"><Choices label="الاتجاه" items={[["all", "الاتجاهان"], ["up", "زيادة"], ["down", "نقص"]]} value={f.side} onChange={(key) => toggle({ side: key })} /></Part>}
            </>}
            <Part title={mode === "moves" ? "عدد القطع في الحركة" : "كمية الصنف في الفاتورة"}>
              <View style={{ flexDirection: "row-reverse", alignItems: "flex-start", gap: 12 }}>
                <View style={{ flex: 1 }}><Field figures label="من" name="أقل كمية" value={f.min} onChangeText={(text) => change({ min: whole(text) })} /></View>
                <View style={{ flex: 1 }}><Field figures label="إلى" name="أقصى كمية" value={f.max} error={badRange ? "أصغر من البداية" : undefined} onChangeText={(text) => change({ max: whole(text) })} /></View>
              </View>
              <View style={{ marginTop: 12 }}><Field label="رقم الطلب أو المناقلة أو الاسم" name="البحث في سجل المنتج" value={f.ref} maxLength={60} onChangeText={(ref) => change({ ref })} /></View>
            </Part>
            <View style={{ marginTop: 8 }}><Row mark="switch" on={f.oldest} title="الأقدم أولاً" onPress={() => toggle({ oldest: !f.oldest })} /></View>
          </View>
        </Win>
      )}
    </>
  );
}
const whole = (text: string) => digits(text).replace(/\D/g, "").slice(0, 8);
export function Choices({ items, value, onChange, label, role = "radio" }: { items: readonly (readonly [string, string])[]; value: string; onChange: (key: string) => void; label: string; role?: "radio" | "checkbox" }) {
  return <View accessibilityRole={role === "radio" ? "radiogroup" : undefined} accessibilityLabel={label} style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: 8 }}>{items.map(([key, name]) => <Chip key={key} role={role} label={name} on={value === key} onPress={() => onChange(key)} />)}</View>;
}

function Moves({ product, query, filtered, period, onClear }: { product: string; query: Query; filtered: boolean; period: boolean; onClear: () => void }) {
  const c = useLeaf(), { rows, total, ready, more, error, missing, load } = useRecord<StockMovement>(product, query), [limit, extend] = useState(30), { came, went } = inAndOut(rows), whole = rows.length >= total;
  if (!ready) return <LinesSkeleton testID="movements-loading" count={7} label="جارٍ تحميل حركة المنتج" />;
  if (missing) return <Empty icon="replyHistory" title="سجل الحركة غير متاح بعد" detail="يظهر هنا بعد تحديث الخادم." />;
  if (error && !rows.length) return <NotLoaded what="السجل" why={error} onRetry={() => void load(0)} />;
  if (!rows.length) return filtered ? <Empty icon="replyHistory" title="لا حركات بهذه الشروط" detail="أزل التصفية لترى كل السجل."><LeafButton kind="second" size="medium" label="أزل التصفية" onPress={onClear} /></Empty>
    : <Empty icon="replyHistory" title="لا حركة لهذا الصنف بعد" detail="تظهر هنا أول مناقلة أو فاتورة أو تسليم." />;
  return (
    <View testID="stock-movements">
      <L color={c.muted} style={{ paddingTop: 6, paddingBottom: 10 }}>{`دخل ${came}، وخرج ${went}${whole ? (period ? "، في المدة المختارة" : "") : `، في آخر ${rows.length} حركة`}`}</L>
      {rows.slice(0, limit).map((row) => <Move key={row.id} row={row} />)}
      {more ? <LinesSkeleton count={2} label="جارٍ تحميل حركات أقدم" /> : error ? <NotMore why={error} onRetry={() => void load(rows.length)} />
        : limit < rows.length || rows.length < total ? <LeafButton kind="text" label={`حركات أقدم، ${total - Math.min(limit, rows.length)}`} onPress={() => { extend(limit + 30); if (limit + 30 > rows.length && rows.length < total) void load(rows.length); }} /> : null}
    </View>
  );
}

function Invoices({ product, query, filtered, onClear }: { product: string; query: Query; filtered: boolean; onClear: () => void }) {
  const c = useLeaf(), { rows, total, ready, more, error, load } = useRecord<ProductInvoice>(product, query), [limit, extend] = useState(30), [open, setOpen] = useState<ProductInvoice>();
  if (!ready) return <LinesSkeleton count={6} label="جارٍ تحميل فواتير الصنف" />;
  if (error && !rows.length) return <NotLoaded what="فواتير الصنف" why={error} onRetry={() => void load(0)} />;
  if (!rows.length) return <View testID="product-invoices"><Empty icon="receipt" title={filtered ? "لا فواتير مطابقة" : "لا فواتير لهذا الصنف بعد"} detail={filtered ? "جرّب مدة أطول أو أزل التصفية." : "تظهر هنا كل فاتورة أدخلته إلى مخزونك."}>{filtered && <LeafButton kind="second" size="medium" label="أزل التصفية" onPress={onClear} />}</Empty></View>;
  const entered = rows.reduce((n, row) => n + (row.status === "approved" ? row.qty : 0), 0);
  return (
    <View testID="product-invoices">
      <L color={c.muted} style={{ paddingTop: 6, paddingBottom: 10 }}>{entered ? `دخل مخزونك منها ${pieces(entered)}` : "لم يدخل منها شيء بعد"}</L>
      <Rows>{rows.slice(0, limit).map((row) => { const word = invoiceWord(row); return <Row key={row.id} icon={word.icon} tone={word.tone} title={`الفاتورة ${row.invoice_no}`} note={`${word.short}، ${row.submitted_by_admin ? "من الإدارة" : "أرسلتها أنت"} ${dayWord(row.received_on)}`} end={`×${row.qty}`} onPress={() => setOpen(row)} />; })}</Rows>
      {more ? <LinesSkeleton count={2} label="جارٍ تحميل فواتير أقدم" /> : error ? <NotMore why={error} onRetry={() => void load(rows.length)} />
        : limit < rows.length || rows.length < total ? <LeafButton kind="text" label={`فواتير أقدم، ${total - Math.min(limit, rows.length)}`} onPress={() => { extend(limit + 30); if (limit + 30 > rows.length && rows.length < total) void load(rows.length); }} /> : null}
      {open && <InvoiceGlance row={open} product={product} onClose={() => setOpen(undefined)} />}
    </View>
  );
}
/** What else was in the invoice, without leaving the record. */
function InvoiceGlance({ row, product, onClose }: { row: ProductInvoice; product: string; onClose: () => void }) {
  const [invoice, set] = useState<StockInvoiceDetails>(), [error, fail] = useState(""), [turn, again] = useState(0), word = invoiceWord(row);
  useEffect(() => {
    let live = true;
    api.stockInvoice(row.id).then((x) => { if (live) set(x); }).catch((e) => { if (live) fail(said(e)); });
    return () => { live = false; };
  }, [row.id, turn]);
  return (
    <Win title={`الفاتورة ${row.invoice_no}`} detail={word.title} onClose={onClose}>
      {error ? <NotMore why={error} onRetry={() => { fail(""); again(turn + 1); }} /> : !invoice ? <LinesSkeleton count={3} label="جارٍ تحميل الفاتورة" /> : <>
        <Facts items={[{ label: "أُدخلت في", value: dayWord(row.received_on) }, !!row.source && { label: "المصدر", value: row.source, words: true }, !!row.reference && { label: "رقمها عند المورد", value: row.reference, words: true }]} />
        {!!(invoice.decision_note || invoice.note) && <Note icon="note" tone={row.status === "rejected" ? "bad" : undefined} title={invoice.decision_note ? "ملاحظة الإدارة" : "ملاحظة"}>{invoice.decision_note || invoice.note}</Note>}
        <Part title="ما فيها" end={kindsOf(invoice.items.length)}>
          <Rows>{[...invoice.items].sort((a, b) => Number(b.product_id === product) - Number(a.product_id === product)).map((x) => <Row key={x.product_id} title={x.name} end={`×${x.qty}`} />)}</Rows>
        </Part>
      </>}
    </Win>
  );
}
