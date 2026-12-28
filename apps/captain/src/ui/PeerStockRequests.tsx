import React, { useCallback, useEffect, useRef, useState } from "react";
import { Image, Pressable, TextInput, View } from "react-native";
import { randomUUID } from "expo-crypto";
import { api, client, NetworkError } from "../services/api";
import { vault } from "../services/vault";
import { digits } from "../domain/inventory";
import {
  peerStockRequestPayload, peerUnits, restorePeerDraft, stockRequestDraftKey, stockRequestStatus,
  type PeerCaptain, type PeerDraft, type StockRequestContext, type StockRequestDetails, type StockRequestPage, type StockRequestProduct,
} from "../domain/peer-transfers";
import { Button, Card, Empty, Icon, SegmentTabs, Sheet, StatusBadge, Text, useTheme } from "./primitives";
import { PeerFailure, PeerQuantityPulse, PeerStage, PeerTransferMark, PeerWaiting } from "./PeerMotion";
import { PeerCaptainOption } from "./PeerCaptainOption";
import { ListLoading } from "./Loading";

const msg = (e: unknown) => e instanceof Error ? e.message : "تعذّر إكمال العملية. حاول مجدداً.";
const uncertainError = (e: unknown) => e instanceof NetworkError || /network|fetch|timeout|تعذّر الاتصال/i.test(msg(e));
const time = (date: string) => new Date(date).toLocaleString("ar-SY-u-nu-latn", { timeZone: "Asia/Damascus", dateStyle: "short", timeStyle: "short" });
type PendingRequest = { id: string; request: string; payload: Record<string, unknown> };
type SavedRequest = { schema: 1; owner: string; draft: PeerDraft; selected: StockRequestProduct[]; pending?: PendingRequest };

function Search({ value, set, label }: { value: string; set: (value: string) => void; label: string }) {
  const { s, colors } = useTheme();
  return <View style={[s.row, s.input, { paddingVertical: 0 }]}><Icon name="search" color={colors.muted} size={20} /><TextInput accessibilityLabel={label}
    value={value} onChangeText={set} placeholder={label} placeholderTextColor={colors.muted} style={{ flex: 1, minHeight: 48, textAlign: "right", color: colors.text, fontSize: 16 }} /></View>;
}

/** A request holds no inventory. Only its provider may turn it into a reserved outgoing peer transfer. */
export function PeerStockRequests({ ownerId, readonly, initialId, close, changed, openTransfer, busyChanged }: {
  ownerId: string; readonly: boolean; initialId?: string; close: () => void; changed: () => void; openTransfer: (id: string) => void; busyChanged: (busy: boolean) => void;
}) {
  const { s, colors } = useTheme();
  const [direction, setDirection] = useState<"incoming" | "outgoing" | "history">("incoming");
  const [page, setPage] = useState<StockRequestPage>(), [detail, setDetail] = useState<StockRequestDetails>();
  const [creating, setCreating] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [loading, setLoading] = useState(true), [offset, setOffset] = useState(0);
  const read = useRef(0), active = useRef(true);
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  const load = useCallback(async () => {
    if (readonly) { setLoading(false); return; }
    const attempt = ++read.current;
    setLoading(true); setError("");
    try { const next = await api.peerStockRequestPage({ direction }, offset); if (active.current && attempt === read.current) setPage(next); }
    catch (e) { if (active.current && attempt === read.current) setError(msg(e)); }
    finally { if (active.current && attempt === read.current) setLoading(false); }
  }, [direction, offset, readonly]);
  useEffect(() => { let mounted = true; queueMicrotask(() => { if (mounted) void load(); }); return () => { mounted = false; }; }, [load]);
  const open = useCallback(async (id: string) => {
    if (readonly) return;
    setError(""); setLoading(true);
    try { const next = await api.peerStockRequestDetails(id); if (active.current) setDetail(next); }
    catch (e) { if (active.current) setError(msg(e)); }
    finally { if (active.current) setLoading(false); }
  }, [readonly]);
  useEffect(() => { let mounted = true; queueMicrotask(() => { if (mounted && initialId) void open(initialId); }); return () => { mounted = false; }; }, [initialId, open]);
  const changeBusy = (value: boolean) => { setBusy(value); busyChanged(value); };
  if (creating) return <StockRequestComposer ownerId={ownerId} readonly={readonly} busyChanged={changeBusy} close={() => setCreating(false)} saved={next => {
    setCreating(false); setDetail(next); void load(); changed();
  }} />;
  if (detail) return <StockRequestDetail key={detail.id} detail={detail} readonly={readonly} close={() => setDetail(undefined)} setBusy={changeBusy} changed={next => {
    setDetail(next); void load(); changed();
  }} openTransfer={openTransfer} />;
  return <Sheet title="طلبات البضاعة" onClose={close} closeDisabled={busy} footer={<Button label="طلب بضاعة من كابتن" icon="inbox" disabled={readonly} testID="peer-stock-request-new" onPress={() => setCreating(true)} />}>
    <Text style={s.muted}>اطلب منتجات من زميل في محافظتك. يراجعها ويجهز مناقلة من مستودعه، ثم تؤكد استلامها.</Text>
    <SegmentTabs value={direction} onChange={next => { setDirection(next); setOffset(0); }} items={[
      { key: "incoming", label: "واردة للتزويد", badge: page?.incoming_count }, { key: "outgoing", label: "طلباتي" }, { key: "history", label: "السجل" },
    ]} />
    {readonly && <Empty title="اتصل بالإنترنت" detail="تحتاج الطلبات إلى أحدث بيانات الخادم. المسودات محفوظة لحسابك." />}
    {!!error && <PeerFailure message={error} onRetry={() => void load()} busy={loading} />}
    {loading && !page && !readonly && <ListLoading label="نحمّل طلبات البضاعة" testID="peer-waiting" />}
    {!loading && !error && !readonly && !page?.rows.length && <Empty title="لا توجد طلبات مطابقة" detail="يمكنك إنشاء طلب جديد أو مراجعة تبويب آخر." />}
    {!readonly && page?.rows.map(row => <Pressable key={row.id} accessibilityRole="button" accessibilityLabel={`${row.reference}، ${stockRequestStatus[row.status]}`} disabled={loading}
      testID={`peer-stock-request-row-${row.id}`} onPress={() => void open(row.id)} style={({ pressed }) => [s.card, { gap: 6, padding: 12, opacity: pressed ? 0.75 : 1 }]}>
      <View style={s.row}><Icon name="inbox" /><Text style={{ flex: 1, fontWeight: "700", fontSize: 18 }}>{row.me_role === "provider" ? "من " + row.requester_name : "من المزوّد " + row.provider_name}</Text></View>
      <Text style={[s.muted, { fontSize: 13 }]}>{row.reference} · {time(row.created_at)}</Text>
      <View style={[s.row, { flexWrap: "wrap" }]}><Text style={{ flex: 1 }}>{row.units} قطعة · {row.item_count} منتجات</Text><StatusBadge label={stockRequestStatus[row.status]} tone={row.status === "requested" ? "warning" : row.status === "fulfilled" ? "info" : "neutral"} /></View>
      {row.status === "fulfilled" && <Text style={[s.muted, { fontSize: 13 }]}>مناقلة مستقلة بانتظار تأكيد الاستلام؛ الطلب وحده لا يضيف مخزوناً.</Text>}
    </Pressable>)}
    {page && page.total > 50 && <View style={s.row}><Button label="السابق" outline disabled={!offset || loading} onPress={() => setOffset(Math.max(0, offset - 50))} />
      <Text style={{ flex: 1, textAlign: "center", color: colors.muted }}>{Math.min(offset + 50, page.total)} / {page.total}</Text><Button label="التالي" outline disabled={offset + 50 >= page.total || loading} onPress={() => setOffset(offset + 50)} /></View>}
  </Sheet>;
}

function RequestProduct({ product, qty, disabled, change }: { product: StockRequestProduct; qty: number; disabled: boolean; change: (qty: number) => void }) {
  const { s, colors } = useTheme();
  const [failed, setFailed] = useState(false);
  const update = (n: number) => change(Math.max(0, Math.min(2147483647, n)));
  return <Card style={{ padding: 12, gap: 8 }}><View style={s.row}>
    <View style={{ width: 52, height: 52, borderRadius: 14, backgroundColor: colors.soft, alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
      {product.image && !failed ? <Image source={{ uri: product.image }} onError={() => setFailed(true)} accessibilityLabel={product.name} style={{ width: 52, height: 52 }} /> : <Icon name="box" />}
    </View><Text style={{ flex: 1, fontWeight: "700" }}>{product.name}</Text></View>
    <View style={s.row}><Pressable accessibilityRole="button" accessibilityLabel={`زيادة طلب ${product.name}`} disabled={disabled || qty >= 2147483647}
      onPress={() => update(qty + 1)} style={({ pressed }) => [s.iconButton, { backgroundColor: colors.soft, opacity: disabled || qty >= 2147483647 ? 0.4 : pressed ? 0.7 : 1 }]}><Icon name="plus" /></Pressable>
      <PeerQuantityPulse value={qty}><TextInput accessibilityLabel={`كمية طلب ${product.name}`} keyboardType="number-pad" editable={!disabled} value={String(qty)} maxLength={10}
        onChangeText={value => { const raw = digits(value); if (/^\d{0,10}$/.test(raw)) update(Number(raw || 0)); }} style={[s.input, { width: 84, textAlign: "center", minHeight: 48, fontSize: 20, paddingVertical: 2 }]} /></PeerQuantityPulse>
      <Pressable accessibilityRole="button" accessibilityLabel={`تقليل طلب ${product.name}`} disabled={disabled || qty === 0} onPress={() => update(qty - 1)}
        style={({ pressed }) => [s.iconButton, { backgroundColor: colors.soft, opacity: disabled || !qty ? 0.4 : pressed ? 0.7 : 1 }]}><Icon name="minus" /></Pressable>
      <Text style={[s.muted, { flex: 1, fontSize: 13 }]}>الكمية المطلوبة</Text></View>
  </Card>;
}

function StockRequestComposer({ ownerId, readonly, close, saved, busyChanged }: { ownerId: string; readonly: boolean; close: () => void; saved: (next: StockRequestDetails) => void; busyChanged: (busy: boolean) => void }) {
  const { s, colors } = useTheme();
  const [draft, setDraft] = useState<PeerDraft>(() => ({ id: randomUUID(), request: randomUUID(), kind: "stock", receiverId: "", amount: "", quantities: {}, note: "" }));
  const [stage, setStage] = useState<0 | 1 | 2>(0), [direction, setDirection] = useState<"forward" | "back">("forward");
  const [context, setContext] = useState<StockRequestContext>(), [search, setSearch] = useState("");
  const [products, setProducts] = useState<StockRequestProduct[]>([]), [providers, setProviders] = useState<PeerCaptain[]>([]);
  const [pending, setPending] = useState<PendingRequest>(), [ready, setReady] = useState(false), [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [favoriteBusy, setFavoriteBusy] = useState<string>();
  const alive = useRef(true), flight = useRef(false), settled = useRef(false), read = useRef(0), writes = useRef(Promise.resolve());
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const persist = useCallback(async (value: SavedRequest | null) => {
    const next = writes.current.catch(() => {}).then(async () => {
      if ((await client.auth.getSession()).data.session?.user.id !== ownerId || await vault.get("logged-out")) throw Error("تغيّر حساب الدخول. افتح الطلب من الحساب الحالي.");
      if (value) await vault.set(stockRequestDraftKey(ownerId), value); else await vault.remove(stockRequestDraftKey(ownerId));
      if ((await client.auth.getSession()).data.session?.user.id !== ownerId || await vault.get("logged-out")) await vault.remove(stockRequestDraftKey(ownerId));
    });
    writes.current = next; await next;
  }, [ownerId]);
  useEffect(() => {
    let mounted = true;
    void vault.get<SavedRequest>(stockRequestDraftKey(ownerId)).then(value => {
      if (!mounted || !value) return;
      const restore = restorePeerDraft(JSON.stringify({ schema: value.schema, owner: value.owner, draft: value.draft }), ownerId);
      if (!restore || restore.draft.kind !== "stock") return;
      setDraft(restore.draft);
      if (Array.isArray(value.selected)) setProducts(value.selected.filter(p => p && typeof p.id === "string" && typeof p.name === "string"));
      if (value.pending && value.pending.id === restore.draft.id && value.pending.request === restore.draft.request && value.pending.payload && typeof value.pending.payload === "object") setPending(value.pending);
    }).catch(() => {}).finally(() => { if (mounted) setReady(true); });
    return () => { mounted = false; };
  }, [ownerId]);
  useEffect(() => {
    // The review shows what was chosen and asks for nothing: another reading would close «إرسال» for a moment and lose a press.
    if (!ready || readonly || stage === 2) return;
    const attempt = ++read.current;
    const timer = setTimeout(() => {
      setLoading(true);
      void api.peerStockRequestContext(stage > 0 ? draft.receiverId : undefined, search).then(next => {
        if (!alive.current || attempt !== read.current) return;
        setContext(next);
        setProducts(old => Array.from(new Map([...old, ...next.products].map(p => [p.id, p])).values()));
        setProviders(old => Array.from(new Map([...old, ...next.providers].map(p => [p.id, p])).values()));
      }).catch(e => { if (alive.current && attempt === read.current) setError(msg(e)); }).finally(() => { if (alive.current && attempt === read.current) setLoading(false); });
    }, search ? 240 : 0);
    return () => clearTimeout(timer);
  }, [ready, readonly, stage, draft.receiverId, search]);
  const selected = products.filter(p => (draft.quantities[p.id] || 0) > 0), provider = providers.find(p => p.id === draft.receiverId);
  useEffect(() => {
    if (!ready || pending) return;
    const timer = setTimeout(() => {
      if (settled.current) return;
      void persist({ schema: 1, owner: ownerId, draft, selected: products.filter(p => (draft.quantities[p.id] || 0) > 0) }).catch(() => { if (alive.current) setError("تعذّر حفظ المسودة على الجهاز."); });
    }, 180);
    return () => clearTimeout(timer);
  }, [draft, products, ready, pending, ownerId, persist]);
  const change = (part: Partial<PeerDraft>) => { if (!busy && !pending) { setDraft(old => ({ ...old, ...part })); setError(""); } };
  function next() {
    if (!context) return;
    setError("");
    try {
      if (stage === 0 && !provider) throw Error("اختر الكابتن الذي تطلب منه البضاعة.");
      if (stage === 1) peerStockRequestPayload(draft, { ...context, providers, products });
      setDirection("forward"); setStage(stage === 0 ? 1 : 2); setSearch("");
    } catch (e) { setError(msg(e)); }
  }
  async function send() {
    if (flight.current || readonly || !context) return;
    let request = pending;
    try { if (!request) request = { id: draft.id, request: draft.request, payload: peerStockRequestPayload(draft, { ...context, providers, products }) }; }
    catch (e) { setError(msg(e)); return; }
    flight.current = true; setBusy(true); busyChanged(true); setError("");
    let committed = false;
    try {
      setPending(request);
      await persist({ schema: 1, owner: ownerId, draft, selected, pending: request });
      if (!alive.current || (await client.auth.getSession()).data.session?.user.id !== ownerId) throw Error("تغيّر حساب الدخول قبل إرسال الطلب.");
      await api.peerStockRequestAction(request.id, request.request, 0, "request", request.payload); committed = true;
      const detail = await api.peerStockRequestDetails(request.id);
      settled.current = true; await persist(null).catch(() => {}); if (alive.current) saved(detail);
    } catch (e) {
      if (!alive.current) return;
      if (committed || uncertainError(e)) setError("لم نحسم نتيجة الإرسال. استأنف بالمرجع نفسه للتحقق دون طلب جديد.");
      else { setPending(undefined); setError(msg(e)); await persist({ schema: 1, owner: ownerId, draft, selected }).catch(() => {}); }
    } finally { flight.current = false; busyChanged(false); if (alive.current) setBusy(false); }
  }
  const preferencePending = useRef(false);
  async function favorite(c: PeerCaptain) {
    if (readonly || busy || preferencePending.current) return;
    preferencePending.current = true;
    const show = (favorite: boolean) => {
      const update = (p: PeerCaptain) => p.id === c.id ? { ...p, favorite } : p;
      setProviders(old => old.map(update));
      setContext(old => old && { ...old, providers: old.providers.map(update) });
    };
    setFavoriteBusy(c.id);
    show(!c.favorite);
    try { const next = await api.peerPreferences(c.id, !c.favorite); if (!alive.current) return;
      const update = (p: PeerCaptain) => ({ ...p, favorite: next.favorites.includes(p.id) }); setProviders(old => old.map(update)); setContext(old => old && { ...old, providers: old.providers.map(update) });
    } catch (e) {
      if (alive.current) { show(!!c.favorite); setError(msg(e)); }
    } finally { preferencePending.current = false; if (alive.current) setFavoriteBusy(undefined); }
  }
  return <Sheet title="طلب بضاعة من كابتن" onClose={close} closeDisabled={busy} footer={<View style={{ gap: 8 }}>
    {busy ? <PeerWaiting label="نسجّل طلب البضاعة" /> : pending ? <Button label="استئناف الطلب بالمرجع نفسه" testID="peer-stock-request-retry" onPress={() => void send()} disabled={readonly || !ready} /> :
      <Button label={stage === 0 ? "اختيار المنتجات" : stage === 1 ? `مراجعة الطلب · ${peerUnits(draft)} قطعة` : "إرسال الطلب للكابتن المزوّد"}
        testID="peer-stock-request-next" onPress={stage === 2 ? () => void send() : next} disabled={readonly || !ready || loading || !context?.enabled} />}
    {!busy && !pending && stage > 0 && <Button label="رجوع للتعديل" outline onPress={() => { setDirection("back"); setStage(stage === 2 ? 1 : 0); setSearch(""); }} />}
  </View>}>
    <View style={s.row}>{["الكابتن المزوّد", "المنتجات", "المراجعة"].map((text, index) => <View key={text} style={{ flex: 1, paddingBottom: 8, borderBottomWidth: 3, borderColor: index <= stage ? colors.primary : colors.border }}>
      <Text style={{ fontSize: 13, color: index === stage ? colors.primary : colors.muted }}>{index + 1}. {text}</Text></View>)}</View>
    {!!error && <PeerFailure message={error} />}
    {readonly && <Text style={{ color: colors.warning }}>اتصل بالإنترنت لإرسال طلب البضاعة.</Text>}
    {readonly ? <Empty title="المسودة محفوظة لحسابك" detail="اتصل بالإنترنت لمراجعة الكتالوج وإرسال الطلب أو التحقق من إرساله." /> : !ready || loading && !context ? <PeerWaiting label="نحضر المسودة والكتالوج" /> : pending ? <Card style={{ gap: 8 }}><Text style={s.heading}>طلب محفوظ للتحقق</Text>
      <Text style={s.muted}>نحافظ على الكابتن والمنتجات والمرجع نفسه حتى تصل النتيجة. يمكنك إغلاق النافذة والعودة لاحقاً.</Text></Card> : <PeerStage stageKey={stage} direction={direction} style={{ gap: 12 }}>
      {stage === 0 && <><Search value={search} set={setSearch} label="ابحث عن الكابتن المزوّد" />
        {context?.providers.map(c => <PeerCaptainOption key={c.id} captain={c} selected={draft.receiverId === c.id} disabled={busy || readonly} saving={favoriteBusy === c.id}
          onSelect={() => change({ receiverId: c.id })} onFavorite={() => void favorite(c)} />)}
        {!loading && !context?.providers.length && <Empty title="لا يوجد كابتن مطابق" detail="راجع الربط بالمحافظة أو غيّر البحث." />}</>}
      {stage === 1 && <><Text style={s.heading}>تطلب من {provider?.name}</Text><Search value={search} set={setSearch} label="ابحث في كتالوج المنتجات" />
        {context && context.products_total > context.products.length && <Text style={[s.muted, { fontSize: 13 }]}>أول 50 من {context.products_total} منتجاً. ابحث بالاسم للوصول إلى البقية.</Text>}
        {context?.products.map(product => <RequestProduct key={product.id} product={product} qty={draft.quantities[product.id] || 0} disabled={busy || readonly}
          change={qty => change({ quantities: { ...draft.quantities, [product.id]: qty } })} />)}
        <Card style={{ backgroundColor: colors.soft }}><Text style={{ fontWeight: "700" }}>سلة الطلب · {selected.length} منتجات · {peerUnits(draft)} قطعة</Text></Card>
        <Text>ملاحظة اختيارية</Text><TextInput accessibilityLabel="ملاحظة طلب البضاعة" value={draft.note} onChangeText={note => change({ note })} multiline maxLength={500}
          editable={!busy && !readonly} style={[s.input, { minHeight: 80, textAlignVertical: "top" }]} /></>}
      {stage === 2 && <><View style={{ alignItems: "center" }}><PeerTransferMark kind="stock" phase="idle" size={72} /></View>
        <Card style={{ gap: 10 }}><Text style={s.heading}>من المزوّد {provider?.name}</Text>{selected.map(product => <View style={s.row} key={product.id}><Text style={{ flex: 1 }}>{product.name}</Text><Text style={{ fontSize: 20, fontWeight: "700" }}>{draft.quantities[product.id]}</Text></View>)}
          <Text style={{ fontWeight: "700" }}>المجموع {peerUnits(draft)} قطعة</Text>{!!draft.note && <Text style={s.muted}>{draft.note}</Text>}</Card>
        <Card style={{ backgroundColor: colors.warningFill, gap: 6 }}><Text style={{ color: colors.warning, fontWeight: "700" }}>طلب تزويد، دون حجز مخزون</Text>
          <Text style={{ fontSize: 14 }}>يراجع الكابتن المزوّد التوفر، ثم يحوّل الطلب إلى مناقلة. تؤكد أنت الاستلام الفعلي لتدخل البضاعة مستودعك.</Text></Card></>}
      {context && !context.enabled && <Text style={{ color: colors.warning }}>إنشاء طلبات بضاعة جديدة غير مفعّل حالياً.</Text>}
    </PeerStage>}
  </Sheet>;
}

function StockRequestDetail({ detail: initial, readonly, close, setBusy, changed, openTransfer }: {
  detail: StockRequestDetails; readonly: boolean; close: () => void; setBusy: (busy: boolean) => void; changed: (next: StockRequestDetails) => void; openTransfer: (id: string) => void;
}) {
  const { s, colors } = useTheme();
  const [detail, setDetail] = useState(initial), [mode, setMode] = useState<"fulfill" | "reject" | "cancel" | null>(null);
  const [note, setNote] = useState(""), [error, setError] = useState(""), [busy, setLocalBusy] = useState(false);
  const flight = useRef(false), attempt = useRef<{ request: string; action: string; payload: Record<string, unknown> } | undefined>(undefined);
  const active = useRef(true);
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  const shortage = detail.items.some(item => item.available != null && Number(item.available) < item.qty);
  async function run() {
    if (flight.current || readonly || !mode) return;
    if (mode !== "fulfill" && !note.trim()) { setError("اكتب سبب الرفض أو الإلغاء."); return; }
    const payload = { note: note.trim() };
    if (!attempt.current || attempt.current.action !== mode || JSON.stringify(attempt.current.payload) !== JSON.stringify(payload)) attempt.current = { request: randomUUID(), action: mode, payload };
    const write = attempt.current;
    flight.current = true; setLocalBusy(true); setBusy(true); setError("");
    try {
      await api.peerStockRequestAction(detail.id, write.request, detail.revision, write.action, write.payload);
      const next = await api.peerStockRequestDetails(detail.id);
      if (active.current) { setDetail(next); setMode(null); changed(next); }
    } catch (e) { if (active.current) setError(msg(e)); }
    finally { flight.current = false; setBusy(false); if (active.current) setLocalBusy(false); }
  }
  const choose = (action: "fulfill" | "reject" | "cancel") => { setMode(action); setNote(""); setError(""); attempt.current = undefined; };
  return <Sheet title={detail.reference} onClose={close} closeDisabled={busy} footer={<View style={{ gap: 8 }}>
    {mode ? <>{busy ? <PeerWaiting label={mode === "fulfill" ? "نجهّز المناقلة ونحجز الكميات" : "نسجل القرار"} /> :
      <Button testID="peer-stock-request-confirm" label={mode === "fulfill" ? "إنشاء مناقلة وحجز المنتجات" : mode === "reject" ? "رفض الطلب مع السبب" : "إلغاء الطلب"}
        onPress={() => void run()} disabled={readonly || mode === "fulfill" && shortage} />}
      {!busy && <Button label="رجوع للتفاصيل" outline onPress={() => setMode(null)} />}</> : <>
      {detail.transfer_id && <Button testID="peer-stock-request-transfer" label="فتح المناقلة المرتبطة" icon="box" onPress={() => openTransfer(detail.transfer_id!)} disabled={readonly} />}
      {detail.actions.includes("fulfill") && <Button label="مراجعة وتجهيز المناقلة" onPress={() => choose("fulfill")} disabled={readonly} testID="peer-stock-request-fulfill" />}
      <View style={s.row}>{detail.actions.filter(action => ["reject", "cancel"].includes(action)).map(action => <Button key={action} label={action === "reject" ? "رفض بسبب" : "إلغاء طلبي"} outline disabled={readonly}
        onPress={() => choose(action as "reject" | "cancel")} style={{ flex: 1 }} />)}</View>
    </>}
  </View>}>
    <PeerStage stageKey={mode || "detail"} direction={mode ? "forward" : "back"} style={{ gap: 12 }}>
      <StatusBadge label={stockRequestStatus[detail.status]} tone={detail.status === "requested" ? "warning" : detail.status === "fulfilled" ? "info" : "neutral"} />
      <Text style={s.heading}>طالب البضاعة: {detail.requester_name}</Text><Text>الكابتن المزوّد: {detail.provider_name}</Text>
      <Card style={{ gap: 12 }}>{detail.items.map(item => <View style={s.row} key={item.product_id}><View style={{ flex: 1 }}><Text style={{ fontWeight: "700" }}>{item.name}</Text>
        {item.available != null && <Text style={[s.muted, { fontSize: 13 }]}>المتاح لديك {item.available}{detail.status === "requested" ? ` · بعد الحجز ${Number(item.available) - item.qty}` : ""}</Text>}</View><Text style={{ fontSize: 22, fontWeight: "700" }}>{item.qty}</Text></View>)}
        <Text style={{ fontWeight: "700" }}>المجموع {detail.units} قطعة</Text></Card>
      {!!detail.note && <Text style={s.muted}>{detail.note}</Text>}
      {!!error && <PeerFailure message={error} />}
      {mode === "fulfill" && <Card style={{ backgroundColor: colors.warningFill, gap: 6 }}><Text style={{ color: colors.warning, fontWeight: "700" }}>{shortage ? "المتاح لا يغطي كامل الطلب" : "المناقلة تبقى بانتظار الاستلام"}</Text>
        <Text style={{ fontSize: 14 }}>{shortage ? "راجع مخزونك أو ارفض الطلب بسبب واضح. لا يُحجز مخزون غير متاح." : "سيُحجز المطلوب من مستودعك وتُنشأ مناقلة إلى طالب البضاعة. لن تُخصم الكميات نهائياً حتى يؤكد الاستلام الفعلي."}</Text></Card>}
      {mode && mode !== "fulfill" && <><Text>السبب</Text><TextInput accessibilityLabel="سبب قرار طلب البضاعة" value={note} onChangeText={setNote} multiline maxLength={500} editable={!busy && !readonly} style={[s.input, { minHeight: 80, textAlignVertical: "top" }]} /></>}
      {!mode && <><Text style={[s.muted, { fontSize: 13 }]}>{time(detail.created_at)}</Text>
        {detail.status === "requested" && <Text style={[s.muted, { fontSize: 14 }]}>طلب البضاعة وحده لا يحجز أو يضيف مخزوناً.</Text>}
        {detail.status === "fulfilled" && <Text style={[s.muted, { fontSize: 14 }]}>أُنشئت المناقلة المرتبطة. تابع تسليمها واستلامها من سجل المناقلة نفسه.</Text>}</>}
    </PeerStage>
  </Sheet>;
}
