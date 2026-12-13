import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { BackHandler, Image, Keyboard, Pressable, ScrollView, Share, TextInput, View } from "react-native";
import { randomUUID } from "expo-crypto";
import { CountBadge, FilterChips } from "@naturecare/ui";
import { api, client, NetworkError } from "../services/api";
import { vault } from "../services/vault";
import { digits } from "../domain/inventory";
import { money } from "../domain/model";
import { damascusDay } from "../domain/operations34";
import { activePeerFilters, clearPeerFilter, filtersButtonLabel, peerPeriodOf, type PeerFilterKey, type PeerPeriodChoice } from "../domain/filter-chips";
import {
  peerActionLabel, peerActualAmount, peerDraftKey, peerMoneyPreview, peerPayload, peerPeriod, peerRepeatDraft, peerStatus, peerUnits, restorePeerDraft,
  type PeerAction, type PeerCaptain, type PeerContext, type PeerDetails, type PeerDirection, type PeerDraft, type PeerFilters, type PeerKind,
  type PeerPage, type PeerProduct, type PeerStatus, type PeerSubmission, type PeerTransfer, type SavedPeerDraft,
  disputeSummary,
} from "../domain/peer-transfers";
import { BackBar, Button, Card, Empty, Icon, RtlStrip, SegmentTabs, Sheet, StatusBadge, Text, UiContext, useTheme } from "./primitives";
import { StateButton } from "./StateButton";
import { HoldToConfirm } from "./DeliveryConfirm";
import { Pull } from "./motion";
import { PeerAmount, PeerFailure, PeerQuantityPulse, PeerReceiptReveal, PeerRecipientMark, PeerStage, PeerTransferMark, PeerWaiting } from "./PeerMotion";
import { PeerProof } from "./PeerProof";
import { PeerStockRequests } from "./PeerStockRequests";
import { PeerCaptainOption } from "./PeerCaptainOption";
import { ListLoading } from "./Loading";

// A server without the peer migrations answers PostgREST's English "Could not find the function"; never show that.
const message = (e: unknown) => {
  const text = e instanceof Error ? e.message : "";
  if (/could not find the function|PGRST202|schema cache/i.test(text)) return "العمليات بين الكباتن غير متاحة بعد على الخادم.";
  return text || "تعذّر إكمال العملية. حاول مجدداً.";
};
const when = (date: string) => new Date(date).toLocaleString("ar-SY-u-nu-latn", { timeZone: "Asia/Damascus", dateStyle: "short", timeStyle: "short" });
const label = (kind: PeerKind) => kind === "cash" ? "تحويل مالي" : "مناقلة منتجات";
const newDraft = (kind: PeerKind): PeerDraft => ({ id: randomUUID(), request: randomUUID(), kind, receiverId: "", amount: "", quantities: {}, note: "" });
const cashNumber = (value: number) => Number(value).toLocaleString("en-US", { maximumFractionDigits: 2 });
const isUncertain = (error: unknown) => error instanceof NetworkError || /network|timeout|fetch|تعذّر الاتصال|انقطع/i.test(message(error));

function SearchField({ value, set, placeholder, disabled = false }: { value: string; set: (value: string) => void; placeholder: string; disabled?: boolean }) {
  const { colors, s } = useTheme();
  return <View style={[s.input, s.row, { paddingVertical: 0, backgroundColor: colors.card }]}>
    <Icon name="search" color={colors.muted} size={20} />
    <TextInput value={value} onChangeText={set} editable={!disabled} placeholder={placeholder} accessibilityLabel={placeholder}
      placeholderTextColor={colors.muted} style={{ minHeight: 48, flex: 1, color: colors.text, textAlign: "right", fontSize: 16 }} />
    {!!value && <Pressable accessibilityRole="button" accessibilityLabel="مسح البحث" onPress={() => set("")} style={s.iconButton}><Icon name="x" size={18} /></Pressable>}
  </View>;
}

function Chip({ text, selected, press }: { text: string; selected: boolean; press: () => void }) {
  const { colors } = useTheme();
  return <Pressable accessibilityRole="radio" accessibilityLabel={text} accessibilityState={{ checked: selected }} onPress={press}
    style={({ pressed }) => ({ minHeight: 48, paddingHorizontal: 16, justifyContent: "center", borderRadius: 18,
      backgroundColor: selected ? colors.navy : colors.card, borderWidth: 1, borderColor: selected ? colors.navy : colors.border, opacity: pressed ? 0.78 : 1 })}>
    <Text style={{ color: selected ? "#fff" : colors.text, fontSize: 14, fontWeight: selected ? "700" : "400" }}>{text}</Text>
  </Pressable>;
}

function Amount({ value, hidden, large = false }: { value: number; hidden: boolean; large?: boolean }) {
  return hidden ? <Text style={{ fontSize: large ? 34 : 24, fontWeight: "700" }}>••••</Text> :
    <PeerAmount value={value} format={cashNumber} style={{ fontSize: large ? 34 : 24, fontWeight: "700", fontVariant: ["tabular-nums"] }} />;
}

function Fact({ name, value, strong = false }: { name: string; value: string; strong?: boolean }) {
  const { s } = useTheme();
  return <View style={[s.row, { alignItems: "flex-start" }]}>
    <Text style={[s.muted, { flex: 1, fontSize: 14 }]}>{name}</Text>
    <Text style={{ flexShrink: 1, maxWidth: "66%", fontWeight: strong ? "700" : "400", fontVariant: ["tabular-nums"] }}>{value}</Text>
  </View>;
}

function ProductImage({ product, size = 56 }: { product: { name: string; image?: string | null }; size?: number }) {
  const { colors } = useTheme();
  const [failed, setFailed] = useState(false);
  return <View style={{ width: size, height: size, flexShrink: 0, borderRadius: 16, backgroundColor: colors.soft, alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
    {product.image && !failed ? <Image accessibilityLabel={product.name} source={{ uri: product.image }} onError={() => setFailed(true)}
      style={{ width: size, height: size }} resizeMode="cover" /> : <Icon name="box" size={28} />}
  </View>;
}

/** Peer operations share the actual custody and warehouse records. Creation only reserves; the receiver posts. */
export function PeerTransfers({ captainId, ownerId, readonly, hidden, initialKind, initialId, initialRequestId, onBack, onChanged }: {
  captainId: string; ownerId: string; readonly: boolean; hidden: boolean; initialKind?: PeerKind; initialId?: string; initialRequestId?: string; onBack: () => void; onChanged: () => void;
}) {
  const { colors, s } = useTheme();
  const { prefs } = useContext(UiContext);
  const [kind, setKind] = useState<PeerKind>(initialKind || "cash");
  const [direction, setDirection] = useState<PeerDirection>("incoming");
  const [filters, setFilters] = useState<PeerFilters>({ kind: initialKind || "all", status: "all" });
  const [search, setSearch] = useState("");
  const [context, setContext] = useState<PeerContext>();
  const [page, setPage] = useState<PeerPage>();
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(true), [opening, setOpening] = useState(false), [error, setError] = useState("");
  const [detail, setDetail] = useState<PeerDetails>();
  const [filtering, setFiltering] = useState(false);
  const [saved, setSaved] = useState<SavedPeerDraft | null>(null);
  const [draftReady, setDraftReady] = useState(false);
  const [creating, setCreating] = useState(false);
  const [requestsOpen, setRequestsOpen] = useState(false);
  const [requestTarget, setRequestTarget] = useState<string>();
  const [correction, setCorrection] = useState<PeerDetails>();
  const [result, setResult] = useState<PeerDetails>();
  const [busy, setBusy] = useState(false);
  const read = useRef(0), active = useRef(true), openingFlight = useRef(false);
  const [query, setQuery] = useState("");
  useEffect(() => { const t = setTimeout(() => { setQuery(search); setOffset(0); }, 260); return () => clearTimeout(t); }, [search]);
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  useEffect(() => {
    let mounted = true;
    if (!ownerId) { queueMicrotask(() => { if (mounted) { setSaved(null); setDraftReady(true); } }); return () => { mounted = false; }; }
    void vault.get<SavedPeerDraft>(peerDraftKey(ownerId)).then(value => { if (mounted) setSaved(restorePeerDraft(value ? JSON.stringify(value) : null, ownerId)); }).catch(() => {}).finally(() => { if (mounted) setDraftReady(true); });
    return () => { mounted = false; };
  }, [ownerId]);
  const pendingContext = useRef<{ key: string; value: ReturnType<typeof api.peerContext> } | null>(null);
  const load = useCallback(async (share = false) => {
    const attempt = ++read.current;
    if (readonly) { pendingContext.current = null; setLoading(false); return; }
    setLoading(true); setError("");
    try {
      const key = [ownerId, captainId, kind].join("/");
      const flight = share && pendingContext.current?.key === key ? pendingContext.current : { key, value: api.peerContext(kind) };
      pendingContext.current = flight;
      const contextRead = flight.value.finally(() => {
        if (pendingContext.current === flight) pendingContext.current = null;
      });
      const [nextPage, nextContext] = await Promise.all([api.peerPage({ ...filters, direction, search: query }, offset), contextRead]);
      if (active.current && attempt === read.current) { setPage(nextPage); setContext(nextContext); }
    } catch (e) { if (active.current && attempt === read.current) setError(message(e)); }
    finally { if (active.current && attempt === read.current) setLoading(false); }
  }, [readonly, filters, direction, query, offset, kind, ownerId, captainId]);
  useEffect(() => { let mounted = true; queueMicrotask(() => { if (mounted) void load(true); }); return () => { mounted = false; }; }, [load]);
  useEffect(() => {
    const handler = BackHandler.addEventListener("hardwareBackPress", () => {
      if (busy || opening) return true;
      if (creating) { setCreating(false); setCorrection(undefined); return true; }
      if (filtering) { setFiltering(false); return true; }
      if (requestsOpen) { setRequestsOpen(false); return true; }
      if (detail || result) { setDetail(undefined); setResult(undefined); return true; }
      return false;
    });
    return () => handler.remove();
  }, [creating, filtering, requestsOpen, detail, result, busy, opening]);
  const open = useCallback(async (id: string) => {
    if (openingFlight.current || readonly) return;
    openingFlight.current = true;
    setOpening(true); setError("");
    try { const next = await api.peerDetails(id); if (active.current) setDetail(next); }
    catch (e) { if (active.current) setError(message(e)); }
    finally { openingFlight.current = false; if (active.current) setOpening(false); }
  }, [readonly]);
  useEffect(() => { let mounted = true; queueMicrotask(() => { if (mounted && initialId) void open(initialId); }); return () => { mounted = false; }; }, [initialId, open]);
  useEffect(() => { let mounted = true; queueMicrotask(() => { if (mounted && initialRequestId) { setRequestTarget(initialRequestId); setRequestsOpen(true); } }); return () => { mounted = false; }; }, [initialRequestId]);
  const writes = useRef(Promise.resolve());
  const persist = useCallback(async (value: SavedPeerDraft | null) => {
    if (!ownerId) throw Error("تعذّر التحقق من الحساب لحفظ المسودة.");
    setSaved(value);
    const next = writes.current.catch(() => {}).then(async () => {
      const current = (await client.auth.getSession()).data.session?.user.id;
      if (current !== ownerId || await vault.get("logged-out")) throw Error("تغيّر حساب الدخول. افتح العملية من الحساب الحالي.");
      if (value) await vault.set(peerDraftKey(ownerId), value); else await vault.remove(peerDraftKey(ownerId));
      // A logout during encryption must not resurrect an account's private cache after clearAccount().
      const after = (await client.auth.getSession()).data.session?.user.id;
      if (after !== ownerId || await vault.get("logged-out")) await vault.remove(peerDraftKey(ownerId));
    });
    writes.current = next;
    await next;
  }, [ownerId]);
  function start(nextKind: PeerKind) {
    if (!draftReady) return;
    if (!ownerId) { setError("تعذّر التحقق من الحساب. أعد فتح التطبيق."); return; }
    if (saved && saved.draft.kind !== nextKind) { setError("لديك مسودة محفوظة. أكملها أو احذفها قبل إنشاء عملية من نوع آخر."); return; }
    setKind(nextKind); setCorrection(undefined); setDetail(undefined); setResult(undefined); setCreating(true);
  }
  const m = (value: number) => hidden ? "••••" : money(value, context?.currency || "ل.س");
  // The sheet's filters (status, period, captain) as chips under the kind rail, and their count on the filters button.
  const chips = activePeerFilters(filters, context?.captains || [], damascusDay());
  const refilter = (key: PeerFilterKey | "all") => { setFilters(old => clearPeerFilter(old, key)); setOffset(0); };
  return <View style={{ flex: 1 }} testID="peer-transfers-screen">
    <Pull refresh={readonly ? undefined : { refreshing: loading && !!page, onRefresh: () => void load() }}>
      <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
        <BackBar label="رجوع" title="عمليات بين الكباتن" onPress={onBack} />
        <View style={[s.row, { alignItems: "stretch", gap: 10 }]}>
          {(["cash", "stock"] as const).map(k => <Pressable key={k} testID={`peer-new-${k}`} accessibilityRole="button" disabled={readonly || !draftReady}
            accessibilityLabel={label(k)} onPress={() => start(k)} style={({ pressed }) => [s.card, { flex: 1, gap: 8, padding: 14,
              borderColor: kind === k ? colors.primary : colors.border, backgroundColor: kind === k ? colors.soft : colors.card,
              opacity: readonly || !draftReady ? 0.45 : pressed ? 0.8 : 1 }]}>
            <View style={s.row}><Icon name={k === "cash" ? "wallet" : "box"} size={25} /><Icon name="plus" size={18} /></View>
            <Text style={{ fontWeight: "700", fontSize: 16 }}>{label(k)}</Text>
            <Text style={[s.muted, { fontSize: 13 }]}>{k === "cash" ? "نقل عهدة، دون أجرة" : "من المتاح في مستودعك"}</Text>
          </Pressable>)}
        </View>
        <Pressable testID="peer-stock-requests" accessibilityRole="button" onPress={() => { setRequestTarget(undefined); setRequestsOpen(true); }}
          style={({ pressed }) => [s.card, s.row, { padding: 12, opacity: pressed ? 0.8 : 1 }]}>
          <Icon name="inbox" /><View style={{ flex: 1 }}><Text style={{ fontWeight: "700" }}>طلبات البضاعة بين الكباتن</Text><Text style={[s.muted, { fontSize: 13 }]}>اطلب منتجات من زميل، وراجع طلبات التزويد الواردة</Text></View><Icon name="chev" size={16} />
        </Pressable>
        {saved && !creating && <Pressable accessibilityRole="button" testID="peer-resume-draft" onPress={() => { setKind(saved.draft.kind); setCreating(true); }}
          style={({ pressed }) => [s.card, s.row, { padding: 12, backgroundColor: colors.warningFill, opacity: pressed ? 0.8 : 1 }]}>
          <Icon name="note" color={colors.warning} />
          <View style={{ flex: 1 }}><Text style={{ fontWeight: "700" }}>{saved.pending ? "إرسال يحتاج التحقق" : "مسودة محفوظة"}</Text>
            <Text style={[s.muted, { fontSize: 13 }]}>{saved.pending ? "راجع العملية نفسها قبل أي إرسال جديد" : "أكمل من حيث توقفت"}</Text></View><Icon name="chev" size={16} />
        </Pressable>}
        {saved && !saved.pending && !creating && <Button label="حذف المسودة المحفوظة" outline onPress={() => void persist(null).catch(e => setError(message(e)))} />}
        {context && kind === "cash" && <Card style={{ gap: 8, padding: prefs.cardDensity === "dense" ? 12 : 16 }}>
          <View style={s.row}><Icon name="lock" size={18} /><Text style={[s.muted, { flex: 1, fontSize: 14 }]}>المتاح لتحويل العهدة</Text><StatusBadge label="من دفتر حسابك" tone="neutral" /></View>
          <View style={[s.row, { alignItems: "baseline", gap: 6 }]}><Amount value={Number(context.cash.available)} hidden={hidden} large /><Text style={s.muted}>{context.currency}</Text></View>
          <Fact name="المستحق للشركة" value={m(Number(context.cash.balance))} />
          <Fact name="محجوز لعمليات معلقة" value={m(Number(context.cash.held))} />
          {!!context.warning && <Text style={{ color: colors.warning, fontSize: 14 }}>{context.warning}</Text>}
        </Card>}
        <SegmentTabs value={direction} onChange={next => { setDirection(next); setOffset(0); }} items={[
          { key: "incoming", label: "الواردة", badge: page?.incoming_count }, { key: "outgoing", label: "الصادرة" }, { key: "history", label: "السجل" },
        ]} />
        <View style={s.row}><View style={{ flex: 1 }}><SearchField value={search} set={setSearch} placeholder="رقم العملية أو اسم الكابتن" /></View>
          <View>
            <Pressable accessibilityRole="button" accessibilityLabel={filtersButtonLabel(chips.length, "فلاتر العمليات")} testID="peer-open-filters" onPress={() => setFiltering(true)}
              style={[s.iconButton, { borderWidth: 1, borderColor: chips.length ? colors.primary : colors.border, backgroundColor: chips.length ? colors.soft : colors.card }]}><Icon name="sliders" /></Pressable>
            {/* The count sits on the button's upper left corner (RTL: away from the field). */}
            <CountBadge count={chips.length} testID="peer-filter-count" style={{ top: -4, left: -4 }} />
          </View></View>
        <RtlStrip fade={colors.bg} contentContainerStyle={{ flexDirection: "row-reverse", gap: 8 }}>
          {(["all", "cash", "stock"] as const).map(k => <Chip key={k} text={k === "all" ? "الكل" : k === "cash" ? "عهدة نقدية" : "بضاعة"}
            selected={filters.kind === k} press={() => { setFilters(old => ({ ...old, kind: k })); setOffset(0); }} />)}
        </RtlStrip>
        <FilterChips items={chips} onRemove={key => refilter(key as PeerFilterKey)} onClearAll={() => refilter("all")} testID="peer-active-filters" />
        {readonly ? <Empty title="العمليات تحتاج اتصالاً" detail="تُحفظ مسودتك. اتصل بالإنترنت لعرض أحدث البيانات وتأكيد الاستلام." /> : null}
        {!readonly && !!error && <PeerFailure message={error} onRetry={() => void load()} busy={loading} />}
        {!readonly && loading && !page && <ListLoading label="نحضّر عملياتك" testID="peer-waiting" />}
        {!readonly && !loading && !error && !page?.rows.length && <Empty title={direction === "incoming" ? "لا عمليات تنتظر استلامك" : "لا عمليات مطابقة"}
          detail={direction === "incoming" ? "ستجد هنا النقد والبضاعة المرسلة إليك، لمراجعتها قبل التأكيد." : "غيّر الفلاتر أو أنشئ أول عملية."} />}
        {!readonly && page?.rows.map(row => <PeerRow key={row.id} row={row} hidden={hidden} busy={opening} open={() => void open(row.id)} />)}
        {page && page.total > 50 && <View style={s.row}>
          <Button label="السابق" outline disabled={loading || offset === 0} onPress={() => setOffset(Math.max(0, offset - 50))} />
          <Text style={[s.muted, { flex: 1, textAlign: "center" }]}>{Math.min(offset + 50, page.total)} / {page.total}</Text>
          <Button label="التالي" outline disabled={loading || offset + 50 >= page.total} onPress={() => setOffset(offset + 50)} />
        </View>}
      </ScrollView>
    </Pull>
    {filtering && <FilterSheet filters={filters} captains={context?.captains || []} close={() => setFiltering(false)} apply={next => { setFilters(next); setOffset(0); setFiltering(false); }} />}
    {requestsOpen && <PeerStockRequests ownerId={ownerId} readonly={readonly} initialId={requestTarget} busyChanged={setBusy} close={() => { setRequestsOpen(false); setRequestTarget(undefined); }}
      changed={onChanged} openTransfer={id => { setRequestsOpen(false); void open(id); }} />}
    {creating && <PeerComposer key={correction ? `${correction.id}:${correction.revision}` : `${captainId}:${kind}`} owner={ownerId} kind={kind}
      initial={saved} correction={correction} hidden={hidden} readonly={readonly} persist={persist} setBusy={setBusy}
      close={() => { setCreating(false); setCorrection(undefined); }} completed={next => {
        setCreating(false); setCorrection(undefined); setSaved(null); setResult(next); setDetail(undefined); void load(); onChanged();
      }} reviewCurrent={next => { setCreating(false); setCorrection(undefined); setSaved(null); setResult(undefined); setDetail(next); void load(); }} />}
    {!creating && detail && <PeerDetail key={detail.id} detail={detail} hidden={hidden} readonly={readonly} close={() => setDetail(undefined)} setBusy={setBusy}
      changed={next => { setDetail(next); void load(); onChanged(); }} accepted={next => { setDetail(undefined); setResult(next); void load(); onChanged(); }}
      // A correction is stored under the single draft key until it is sent; never let it overwrite an unsent draft.
      correct={() => {
        if (saved) throw Error("لديك مسودة محفوظة. أكملها أو احذفها أولاً من مركز العمليات، ثم صحّح العملية.");
        setCorrection(detail); setKind(detail.kind); setCreating(true);
      }} repeat={async () => {
        if (readonly) throw Error("اتصل بالإنترنت لمراجعة المتاح وإعادة المناقلة.");
        if (saved) throw Error("لديك مسودة محفوظة. أكملها أو احذفها أولاً من مركز العمليات.");
        const draft = peerRepeatDraft(detail, randomUUID(), randomUUID());
        await persist({ schema: 1, owner: ownerId, draft, repeat_source: detail.id });
        setKind("stock"); setCorrection(undefined); setDetail(undefined); setCreating(true);
      }} />}
    {!creating && result && <PeerReceipt detail={result} hidden={hidden} close={() => setResult(undefined)} />}
  </View>;
}

function PeerRow({ row, hidden, busy, open }: { row: PeerTransfer; hidden: boolean; busy: boolean; open: () => void }) {
  const { colors, s } = useTheme();
  const { prefs } = useContext(UiContext);
  const st = peerStatus[row.status];
  return <Pressable accessibilityRole="button" accessibilityLabel={`${label(row.kind)} ${row.reference}، ${st.label}، ${row.is_sender ? row.receiver_name : row.sender_name}`}
    disabled={busy} onPress={open} testID={`peer-row-${row.id}`} style={({ pressed }) => [s.card, {
      padding: prefs.cardDensity === "dense" ? 12 : 16, gap: prefs.cardDensity === "comfortable" ? 10 : 6, opacity: pressed ? 0.8 : 1,
    }]}>
    <View style={[s.row, { alignItems: "flex-start" }]}>
      <PeerRecipientMark name={row.is_sender ? row.receiver_name : row.sender_name} size={42} />
      <View style={{ flex: 1 }}><Text style={{ fontWeight: "700", fontSize: 18 }}>{row.is_sender ? "إلى " + row.receiver_name : "من " + row.sender_name}</Text>
        <Text style={[s.muted, { fontSize: 13 }]}>{row.reference} · {when(row.created_at)}</Text></View>
      <Icon name={row.kind === "cash" ? "wallet" : "box"} size={20} color={colors.muted} />
    </View>
    <View style={[s.row, { flexWrap: "wrap", alignItems: "center" }]}>
      {row.kind === "cash" ? <View style={{ flex: 1 }}><Text style={{ fontSize: 24, fontWeight: "700", fontVariant: ["tabular-nums"] }}>{hidden ? "••••" : money(row.amount, row.currency)}</Text></View> :
        <Text style={{ fontSize: 20, fontWeight: "700", flex: 1 }}>{row.units} قطعة <Text style={[s.muted, { fontSize: 14 }]}>· {row.item_count} منتجات</Text></Text>}
      <StatusBadge label={st.label} icon={st.icon} tone={st.tone} />
    </View>
    {(row.status === "disputed" || row.status === "pending" && (row.actions.includes("accept") || row.handed_over)) && <View style={s.row}>
      <Icon name={row.status === "disputed" ? "note" : "inbox"} color={row.status === "disputed" ? colors.warning : colors.primary} size={16} />
      <Text style={[s.muted, { fontSize: 13, flex: 1 }]}>{row.status === "disputed" ? "الحجز قائم حتى المطابقة" : row.actions.includes("accept") ? "راجع الاستلام الفعلي ثم أكّد" : "تم التسليم الفعلي · بانتظار تأكيد المستلم"}</Text><Icon name="chev" size={14} />
    </View>}
  </Pressable>;
}

function FilterSheet({ filters, captains, close, apply }: { filters: PeerFilters; captains: PeerContext["captains"]; close: () => void; apply: (filters: PeerFilters) => void }) {
  const { s } = useTheme();
  // The sheet opens on what is applied, the period included; dates applied on another day stay as they are until changed.
  const [today] = useState(() => damascusDay());
  const [next, setNext] = useState(filters), [period, setPeriod] = useState<PeerPeriodChoice | "custom">(() => peerPeriodOf(filters, today));
  const custom = activePeerFilters({ from: filters.from, to: filters.to }, [], today)[0];
  return <Sheet title="تصفية العمليات" onClose={close} footer={<Button label="عرض النتائج" onPress={() => {
    if (period === "custom") { apply({ ...next, from: filters.from, to: filters.to }); return; }
    const rest = { ...next }; delete rest.from; delete rest.to;
    apply({ ...rest, ...peerPeriod(period, today) });
  }} />}>
    <Text style={s.heading}>الحالة</Text>
    <View style={[s.row, { flexWrap: "wrap" }]}>{[["all", "كل الحالات"], ...Object.entries(peerStatus).map(([key, value]) => [key, value.label])].map(([key, value]) =>
      <Chip key={key} text={value} selected={(next.status || "all") === key} press={() => setNext(old => ({ ...old, status: key as PeerStatus | "all" }))} />)}</View>
    <Text style={s.heading}>الفترة بتوقيت دمشق</Text>
    <View style={[s.row, { flexWrap: "wrap" }]}>{([['all', 'كل الفترات'], ['today', 'اليوم'], ['week', 'آخر 7 أيام'], ['month', 'هذا الشهر']] as const).map(([key, value]) =>
      <Chip key={key} text={value} selected={period === key} press={() => setPeriod(key)} />)}
      {custom && peerPeriodOf(filters, today) === "custom" && <Chip text={custom.label} selected={period === "custom"} press={() => setPeriod("custom")} />}</View>
    <Text style={s.heading}>الكابتن</Text>
    <Chip text="كل الكباتن" selected={!next.captain_id} press={() => setNext(old => ({ ...old, captain_id: undefined }))} />
    {captains.map(c => <Chip key={c.id} text={c.name} selected={next.captain_id === c.id} press={() => setNext(old => ({ ...old, captain_id: c.id }))} />)}
    <Button label="إعادة ضبط الفلاتر" outline onPress={() => { setNext({ kind: filters.kind || "all", status: "all" }); setPeriod("all"); }} />
  </Sheet>;
}

type ComposerProps = { owner: string; kind: PeerKind; initial: SavedPeerDraft | null; correction?: PeerDetails; hidden: boolean; readonly: boolean;
  persist: (value: SavedPeerDraft | null) => Promise<void>; setBusy: (value: boolean) => void; close: () => void; completed: (details: PeerDetails) => void; reviewCurrent: (details: PeerDetails) => void };
function PeerComposer({ owner, kind, initial, correction, hidden, readonly, persist, setBusy, close, completed, reviewCurrent }: ComposerProps) {
  const { colors, s } = useTheme();
  const initialDraft = useMemo(() => correction ? { ...newDraft(kind), id: correction.id, receiverId: correction.receiver_id,
    amount: correction.amount == null ? "" : String(correction.amount), quantities: Object.fromEntries(correction.items.map(i => [i.product_id, i.qty])), note: "" } :
    initial?.draft.kind === kind ? initial.draft : newDraft(kind), [correction, kind, initial]);
  const [draft, setDraft] = useState<PeerDraft>(initialDraft);
  const [stage, setStage] = useState<0 | 1 | 2>(correction ? 1 : 0);
  const [stageDirection, setStageDirection] = useState<"forward" | "back">("forward");
  const [pending, setPending] = useState<PeerSubmission | undefined>(!correction ? initial?.pending : undefined);
  const [context, setContext] = useState<PeerContext>(), [error, setError] = useState("");
  const [loading, setLoading] = useState(true), [busy, setLocalBusy] = useState(false), [uncertain, setUncertain] = useState(!!pending);
  const [recovery, setRecovery] = useState<PeerDetails>();
  const [search, setSearch] = useState("");
  const [basket, setBasket] = useState(false);
  const [searchResults, setSearchResults] = useState<PeerContext>();
  const [favoriteBusy, setFavoriteBusy] = useState<string>();
  const repeatSource = initial?.repeat_source;
  const [productCache, setProductCache] = useState<PeerProduct[]>([]), [captainCache, setCaptainCache] = useState<PeerCaptain[]>([]);
  const inflight = useRef(false), alive = useRef(true), settled = useRef(false), contextRead = useRef(0);
  const stablePersist = useRef(persist);
  useEffect(() => { stablePersist.current = persist; }, [persist]);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const load = useCallback(async (searchValue = "") => {
    const read = ++contextRead.current;
    setLoading(true);
    try {
      const next = repeatSource && !searchValue ? await api.peerRepeatContext(repeatSource) : await api.peerContext(kind, searchValue);
      if (!alive.current || read !== contextRead.current) return;
      setProductCache(old => {
        const merged = new Map(old.map(product => [product.id, product]));
        next.products.forEach(product => merged.set(product.id, product));
        if (correction) correction.items.forEach(item => {
          if (!merged.has(item.product_id)) merged.set(item.product_id, { id: item.product_id, name: item.name, image: item.image, on_hand: item.qty, reserved: item.qty, available: 0 });
        });
        return Array.from(merged.values());
      });
      setCaptainCache(old => {
        const merged = new Map(old.map(captain => [captain.id, captain])); next.captains.forEach(captain => merged.set(captain.id, captain)); return Array.from(merged.values());
      });
      setSearchResults(next); setContext(next);
    } catch (e) { if (alive.current && read === contextRead.current) setError(message(e)); }
    finally { if (alive.current && read === contextRead.current) setLoading(false); }
  }, [kind, correction, repeatSource]);
  useEffect(() => { const timer = setTimeout(() => void load(search), search ? 240 : 0); return () => clearTimeout(timer); }, [load, search]);
  useEffect(() => {
    // Submitted requests are persisted synchronously before the RPC; a delayed draft write must not revive them.
    if (correction || pending) return;
    const untouched = !draft.receiverId && !draft.amount.trim() && !Object.keys(draft.quantities).length && !draft.note.trim();
    if (untouched && !initial) return;
    const timer = setTimeout(() => {
      if (settled.current) return;
      void stablePersist.current({ schema: 1, owner, draft, ...(initial?.repeat_source ? { repeat_source: initial.repeat_source } : {}) }).catch(() => {
      if (alive.current) setError("تعذّر حفظ المسودة على الجهاز. أبقِ النافذة مفتوحة حتى اكتمال العملية.");
      });
    }, 160);
    return () => clearTimeout(timer);
  }, [draft, owner, pending, correction, initial]);
  const change = (next: Partial<PeerDraft>) => { if (busy || uncertain) return; setError(""); setDraft(old => ({ ...old, ...next })); };
  async function favorite(captain: PeerCaptain) {
    if (readonly || busy || favoriteBusy) return;
    setFavoriteBusy(captain.id);
    try {
      const next = await api.peerPreferences(captain.id, !captain.favorite);
      if (!alive.current) return;
      const update = (c: PeerCaptain) => ({ ...c, favorite: next.favorites.includes(c.id) });
      setCaptainCache(old => old.map(update));
      setSearchResults(old => old && { ...old, captains: old.captains.map(update) });
    } catch (e) { if (alive.current) setError(message(e)); }
    finally { if (alive.current) setFavoriteBusy(undefined); }
  }
  const mergedContext = context && { ...context, products: productCache, captains: correction && !captainCache.some(c => c.id === correction.receiver_id) ?
    [...captainCache, { id: correction.receiver_id, name: correction.receiver_name, warehouse_name: correction.destination_name }] : captainCache };
  const receiver = mergedContext?.captains.find(c => c.id === draft.receiverId);
  const units = peerUnits(draft), amount = peerMoneyPreview(draft.amount);
  const m = (value: number) => hidden ? "••••" : money(value, context?.currency || "ل.س");
  const selected = productCache.filter(product => (draft.quantities[product.id] || 0) > 0);
  const advance = () => {
    setError(""); Keyboard.dismiss(); setStageDirection("forward");
    if (!mergedContext) return;
    try {
      if (stage === 0) {
        if (!receiver) throw Error("اختر الكابتن المستلم للمتابعة.");
        setStage(1); setSearch("");
      } else { peerPayload(draft, mergedContext, { correcting: !!correction }); if (correction && !draft.note.trim()) throw Error("أدخل سبب التصحيح قبل المراجعة."); setStage(2); setBasket(false); setSearch(""); }
    } catch (e) { setError(message(e)); }
  };
  async function finish(next: PeerDetails) {
    settled.current = true;
    await stablePersist.current(null).catch(() => {});
    if (alive.current) completed(next);
  }
  async function verify() {
    if (!pending || inflight.current || readonly) return;
    inflight.current = true; setLocalBusy(true); setBusy(true); setError("");
    try {
      // Replaying the same key proves this exact action committed; another event raising revision cannot do that.
      await api.peerAction(pending.id, pending.request, pending.revision, pending.action, pending.payload);
      const next = await api.peerDetails(pending.id);
      await finish(next);
    }
    catch (e) {
      if (alive.current) setError(isUncertain(e) ? "لم يُحسم الإرسال بعد. أعد المحاولة بالمرجع نفسه؛ لن تُنشأ عملية ثانية." : message(e));
      if (!isUncertain(e)) {
        try { const next = await api.peerDetails(pending.id); if (alive.current) setRecovery(next); } catch { /* The request still uses its original identity. */ }
      }
    }
    finally { inflight.current = false; setBusy(false); if (alive.current) setLocalBusy(false); }
  }
  async function submit() {
    if (inflight.current || readonly || !mergedContext) return;
    let submission = pending;
    try {
      if (!submission) submission = { id: draft.id, request: draft.request, revision: correction?.revision || 0,
        action: correction ? "correct" : "send", payload: { ...peerPayload(draft, mergedContext, { correcting: !!correction }) } };
    } catch (e) { setError(message(e)); return; }
    inflight.current = true; setLocalBusy(true); setBusy(true); setError("");
    let committed = false;
    try {
      // Freeze the exact request before sending it; network failure never creates a second identity.
      setPending(submission);
      await stablePersist.current({ schema: 1, owner, draft, pending: submission, ...(initial?.repeat_source ? { repeat_source: initial.repeat_source } : {}) });
      if (!alive.current || (await client.auth.getSession()).data.session?.user.id !== owner) throw Error("تغيّر حساب الدخول قبل الإرسال.");
      await api.peerAction(submission.id, submission.request, submission.revision, submission.action, submission.payload);
      committed = true;
      const next = await api.peerDetails(submission.id);
      await finish(next);
    } catch (e) {
      if (!alive.current) return;
      if (committed || isUncertain(e)) {
        setUncertain(true);
        try {
          await api.peerAction(submission.id, submission.request, submission.revision, submission.action, submission.payload);
          const next = await api.peerDetails(submission.id);
          await finish(next);
        }
        catch { if (alive.current) setError("انقطع الاتصال قبل استلام النتيجة. حفظنا مرجع الإرسال للتحقق أو إعادة المحاولة بأمان."); }
      } else {
        setPending(undefined); setUncertain(false); setError(message(e));
        await stablePersist.current(correction || submission.action === "correct" ? null : { schema: 1, owner, draft, ...(initial?.repeat_source ? { repeat_source: initial.repeat_source } : {}) }).catch(() => {});
      }
    } finally { inflight.current = false; setBusy(false); if (alive.current) setLocalBusy(false); }
  }
  const title = correction ? "تصحيح وإعادة المراجعة" : label(kind);
  return <Sheet title={title} onClose={close} closeDisabled={busy} footer={
    <View style={{ gap: 8 }}>
      {busy ? <PeerWaiting label={pending?.action === "correct" ? "نحفظ التصحيح" : "نسجّل العملية ونحجزها"} detail="ستظهر النتيجة بعد رد الخادم" /> : uncertain ?
        <><Button label="التحقق واستئناف الإرسال نفسه" onPress={() => void verify()} disabled={readonly} />
          {recovery ? <Button label="فتح السجل الحالي لإعادة المراجعة" outline disabled={readonly} onPress={() => { settled.current = true; void stablePersist.current(null).then(() => reviewCurrent(recovery)).catch(e => { settled.current = false; if (alive.current) setError(message(e)); }); }} /> :
            <Button label="إعادة الإرسال بالمرجع نفسه" outline onPress={() => void submit()} disabled={readonly} />}</> : stage < 2 ?
          <Button testID="peer-review" label={stage === 0 ? "متابعة إلى التفاصيل" : `مراجعة ${kind === "cash" ? "التحويل" : `السلة · ${units} قطعة`}`} icon="chev" disabled={readonly || loading || (!context?.enabled && !correction)} onPress={advance} /> :
          <Button testID="peer-send" label={correction ? "حفظ التصحيح وإعادة المراجعة" : "إرسال وحجز حتى تأكيد المستلم"} icon={kind === "cash" ? "wallet" : "box"} onPress={() => void submit()} disabled={readonly} />}
      {!busy && !uncertain && stage > 0 && <Button label={correction && stage === 1 ? "رجوع لتفاصيل العملية" : "رجوع للتعديل"} outline onPress={() => {
        if (correction && stage === 1) { close(); return; }
        setStageDirection("back"); setStage(stage === 2 ? 1 : 0); setBasket(false); setSearch(""); setError("");
      }} />}
    </View>
  }>
    <View style={[s.row, { gap: 6 }]}>{["المستلم", kind === "cash" ? "المبلغ" : "المنتجات", "المراجعة"].map((text, index) =>
      <View key={text} style={{ flex: 1, borderBottomWidth: 3, borderColor: index <= stage ? colors.primary : colors.border, paddingBottom: 8 }}>
        <Text style={{ fontSize: 13, color: index === stage ? colors.primary : colors.muted, fontWeight: index === stage ? "700" : "400" }}>{index + 1}. {text}</Text>
      </View>)}</View>
    {loading && !context && <PeerWaiting label="نحمّل المتاح والكباتن" />}
    {!context && !loading && <Button label="إعادة تحميل البيانات" outline onPress={() => void load()} />}
    {context && !context.enabled && !correction && <Card style={{ backgroundColor: colors.warningFill, gap: 6 }}>
      <Text style={{ fontWeight: "700" }}>الخدمة غير مفعلة حالياً</Text><Text style={s.muted}>يمكنك مراجعة السجل والعمليات السابقة. تفعيل إنشاء عمليات جديدة من الإدارة.</Text></Card>}
    {!!context?.warning && <Text style={{ color: colors.warning, fontSize: 14 }}>{context.warning}</Text>}
    {readonly && <Text accessibilityRole="alert" style={{ color: colors.warning }}>اتصل بالإنترنت قبل إرسال أو تأكيد أي عملية.</Text>}
    {!!initial?.repeat_source && <Text style={[s.muted, { fontSize: 14 }]}>هذه مسودة جديدة من مناقلة سابقة. راجع المستلم والكميات والمتاح الحالي قبل الإرسال؛ لم يُحجز شيء بعد.</Text>}
    {!!error && <PeerFailure message={error} />}
    {uncertain ? <Card style={{ gap: 8 }}><Text style={s.heading}>نحافظ على العملية نفسها</Text><Text style={s.muted}>لن يتغير المبلغ أو المستلم حتى نحسم نتيجة الإرسال. يمكنك إغلاق النافذة والعودة من المسودة المحفوظة.</Text>
      <Text style={{ fontSize: 13, fontVariant: ["tabular-nums"] }}>المرجع المحلي {pending?.id.slice(0, 8).toUpperCase()}</Text></Card> :
      <PeerStage stageKey={stage} direction={stageDirection} style={{ gap: 12 }}>
        {stage === 0 && <>
          <Text style={s.heading}>إلى من تريد {kind === "cash" ? "نقل العهدة؟" : "إرسال المنتجات؟"}</Text>
          <Text style={[s.muted, { fontSize: 14 }]}>الكباتن المتاحون في محافظتك فقط.</Text>
          <SearchField value={search} set={setSearch} placeholder="ابحث عن اسم كابتن" disabled={busy} />
          {searchResults?.captains.map(c => <PeerCaptainOption key={c.id} captain={c} selected={draft.receiverId === c.id} disabled={busy || readonly || !!correction}
            saving={favoriteBusy === c.id} onSelect={() => change({ receiverId: c.id })} onFavorite={() => void favorite(c)} />)}
          {!loading && !searchResults?.captains.length && <Empty title="لا يوجد كابتن متاح" detail="راجع الربط بالمحافظة والمستودع مع الإدارة أو غيّر البحث." />}
        </>}
        {stage === 1 && <>
          <RecipientSummary name={receiver?.name || correction?.receiver_name || "الكابتن المحدد"} warehouse={receiver?.warehouse_name || correction?.destination_name || ""} />
          {!!correction && <Text style={[s.muted, { fontSize: 14 }]}>المستلم ثابت في هذه العملية. لتغيير المستلم أنشئ عملية جديدة بعد حسم القديمة.</Text>}
          {kind === "cash" ? <>
            <Card style={{ gap: 8, backgroundColor: colors.soft }}>
              <Text style={s.muted}>المبلغ المراد نقله</Text><View style={[s.row, { alignItems: "baseline" }]}><Amount value={amount} hidden={false} large /><Text style={s.muted}>{context?.currency}</Text></View>
              <TextInput accessibilityLabel="مبلغ التحويل" testID="peer-amount" value={draft.amount} onChangeText={value => change({ amount: value })}
                keyboardType="decimal-pad" maxLength={13} editable={!busy} placeholder="0.00" placeholderTextColor={colors.muted}
                style={[s.input, { textAlign: "left", writingDirection: "ltr", backgroundColor: colors.card, fontSize: 24, minHeight: 56 }]} />
              <Text style={[s.muted, { fontSize: 13 }]}>أرقام عربية أو لاتينية · حتى منزلتين عشريتين</Text>
            </Card>
            {context && <Card style={{ gap: 8 }}>
              <Fact name="المستحق المسجل" value={m(Number(context.cash.balance))} /><Fact name="محجوز سابقاً" value={m(Number(context.cash.held))} />
              <Fact name="المتاح للتحويل" value={m(Number(context.cash.available))} strong />
              {!correction && <Fact name="المتاح بعد الحجز" value={m(Number(context.cash.available) - amount)} />}
              {context.max_amount != null && <Fact name="الحد الأعلى للعملية" value={m(Number(context.max_amount))} />}
              {context.daily_remaining != null && <Fact name="المتبقي من حدك اليومي" value={m(Number(context.daily_remaining))} />}
              {!!correction && context.daily_limit != null && <Text style={[s.muted, { fontSize: 13 }]}>يُعاد التحقق من حد اليوم عند حفظ التصحيح.</Text>}
            </Card>}
          </> : <>
            <View style={s.row}><Text style={[s.heading, { flex: 1 }]}>اختر المنتجات</Text><Button testID="peer-cart" label={`السلة (${units})`} outline onPress={() => setBasket(!basket)} /></View>
            <SearchField value={search} set={setSearch} placeholder="ابحث عن منتج من مستودعك" disabled={busy} />
            {!basket && Number(searchResults?.products_total || 0) > (searchResults?.products.length || 0) && <Text style={[s.muted, { fontSize: 13 }]}>تظهر أول 50 نتيجة من {searchResults?.products_total} منتجاً. ابحث بالاسم للوصول إلى المنتج المطلوب.</Text>}
            {basket && !selected.length && <Empty title="السلة فارغة" detail="أضف منتجات من المتاح في مستودعك." />}
            {(basket ? selected : searchResults?.products || []).map(product => <ProductSelector key={product.id} product={product} value={draft.quantities[product.id] || 0}
              max={correction ? Number(product.available) + (correction.items.find(i => i.product_id === product.id)?.qty || 0) : Number(product.available)}
              disabled={busy} onChange={qty => change({ quantities: { ...draft.quantities, [product.id]: qty } })} />)}
            {!loading && !basket && !searchResults?.products.length && <Empty title="لا منتجات مطابقة" detail="جرّب اسماً آخر. المنتجات المحجوزة لا تُتاح للمناقلة." />}
            <Card style={{ backgroundColor: colors.soft }}><Fact name="سلة المناقلة" value={`${selected.length} منتجات · ${units} قطعة`} strong /></Card>
          </>}
          <Text style={{ fontWeight: "700" }}>{correction ? "سبب التصحيح" : "ملاحظة اختيارية"}</Text>
          <TextInput accessibilityLabel={correction ? "سبب التصحيح" : "ملاحظة العملية"} value={draft.note} onChangeText={value => change({ note: value })} multiline maxLength={500}
            editable={!busy} style={[s.input, { minHeight: 88, textAlignVertical: "top" }]} placeholder="تفاصيل تساعد الكابتن المستلم" placeholderTextColor={colors.muted} />
        </>}
        {stage === 2 && <>
          <View style={{ alignItems: "center", paddingVertical: 4 }}><PeerTransferMark kind={kind} phase="idle" size={72} /></View>
          <RecipientSummary name={receiver?.name || correction?.receiver_name || "الكابتن المحدد"} warehouse={receiver?.warehouse_name || correction?.destination_name || ""} />
          {kind === "cash" ? <Card style={{ gap: 8 }}><Text style={s.muted}>إجمالي العهدة المنقولة</Text><Amount value={amount} hidden={hidden} large /><Text style={s.muted}>{context?.currency}</Text>
            <Fact name="الرسوم" value="دون رسوم أو تحويل عملة" />{context && <><Fact name="رصيدك بعد الاعتماد" value={m(Number(context.cash.balance) - amount)} />
              {!correction && <Fact name="المتاح بعد الحجز" value={m(Number(context.cash.available) - amount)} />}</>}</Card> :
            <Card style={{ gap: 12 }}>{selected.map(product => <View style={s.row} key={product.id}><ProductImage product={product} size={48} />
              <View style={{ flex: 1 }}><Text style={{ fontWeight: "700" }}>{product.name}</Text><Text style={[s.muted, { fontSize: 13 }]}>المتاح بعد الحجز {Math.max(0, Number(product.available) - draft.quantities[product.id])}</Text></View>
              <Text style={{ fontWeight: "700", fontSize: 20 }}>{draft.quantities[product.id]}</Text></View>)}<Fact name="المجموع" value={`${units} قطعة`} strong /></Card>}
          {!!draft.note && <Card><Text style={s.muted}>الملاحظة</Text><Text>{draft.note}</Text></Card>}
          <Card style={{ gap: 8, backgroundColor: colors.warningFill }}><Text style={{ fontWeight: "700", color: colors.warning }}>الإرسال يحجز فقط</Text>
            <Text style={{ fontSize: 14 }}>لن {kind === "cash" ? "يُخصم المبلغ من عهدتك ولن يُضاف للمستلم" : "تنتقل المنتجات إلى مخزون المستلم"} حتى يؤكد الاستلام الفعلي. إذا اختلفت الكمية أو المبلغ تُحال العملية للمطابقة.</Text></Card>
        </>}
      </PeerStage>}
  </Sheet>;
}

function RecipientSummary({ name, warehouse }: { name: string; warehouse: string }) {
  const { s, colors } = useTheme();
  return <View style={[s.row, { padding: 12, borderRadius: 18, backgroundColor: colors.soft }]}><PeerRecipientMark name={name} selected size={48} />
    <View style={{ flex: 1 }}><Text style={{ fontSize: 18, fontWeight: "700" }}>{name}</Text><Text style={[s.muted, { fontSize: 14 }]}>{warehouse}</Text></View><Icon name="lock" size={18} /></View>;
}

function ProductSelector({ product, value, max, disabled, onChange }: { product: PeerProduct; value: number; max: number; disabled: boolean; onChange: (qty: number) => void }) {
  const { colors, s } = useTheme();
  const adjust = (next: number) => onChange(Math.max(0, Math.min(max, next)));
  return <Card style={{ gap: 8, padding: 12 }}>
    <View style={[s.row, { alignItems: "flex-start" }]}><ProductImage product={product} /><View style={{ flex: 1 }}>
      <Text style={{ fontSize: 16, fontWeight: "700" }}>{product.name}</Text>
      <Text style={[s.muted, { fontSize: 13 }]}>متاح {max} · محجوز {product.reserved}</Text>
    </View></View>
    <View style={[s.row, { justifyContent: "flex-start" }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={`زيادة كمية ${product.name}`} disabled={disabled || value >= max}
        testID={`peer-plus-${product.id}`} onPress={() => adjust(value + 1)} style={({ pressed }) => [s.iconButton, { minWidth: 48, minHeight: 48, backgroundColor: colors.soft, opacity: disabled || value >= max ? 0.4 : pressed ? 0.7 : 1 }]}><Icon name="plus" /></Pressable>
      <PeerQuantityPulse value={value}><TextInput value={String(value)} accessibilityLabel={`كمية ${product.name}`} keyboardType="number-pad"
        editable={!disabled} onChangeText={text => { const raw = digits(text); if (/^\d{0,10}$/.test(raw)) adjust(Number(raw || 0)); }}
        style={[s.input, { width: 80, minHeight: 48, paddingVertical: 2, textAlign: "center", color: colors.text, fontSize: 20 }]} /></PeerQuantityPulse>
      <Pressable accessibilityRole="button" accessibilityLabel={`تقليل كمية ${product.name}`} disabled={disabled || value === 0}
        testID={`peer-minus-${product.id}`}
        onPress={() => adjust(value - 1)} style={({ pressed }) => [s.iconButton, { minWidth: 48, minHeight: 48, backgroundColor: colors.soft, opacity: disabled || !value ? 0.4 : pressed ? 0.7 : 1 }]}><Icon name="minus" /></Pressable>
      <Text style={[s.muted, { flex: 1, fontSize: 13 }]}>{value ? `يبقى ${Math.max(0, max - value)}` : "قطعة"}</Text>
    </View>
  </Card>;
}

function PeerDetail({ detail: initial, hidden, readonly, close, setBusy, changed, accepted, correct, repeat }: {
  detail: PeerDetails; hidden: boolean; readonly: boolean; close: () => void; setBusy: (busy: boolean) => void;
  changed: (next: PeerDetails) => void; accepted: (next: PeerDetails) => void; correct: () => void; repeat: () => Promise<void>;
}) {
  const { colors, s } = useTheme(), { prefs } = useContext(UiContext);
  const [detail, setDetail] = useState(initial), [mode, setMode] = useState<PeerAction | null>(null), [note, setNote] = useState("");
  const [actual, setActual] = useState("");
  const [counts, setCounts] = useState<Record<string, string>>({});
  const [events, setEvents] = useState(false), [busy, setLocalBusy] = useState(false), [error, setError] = useState("");
  const [acceptContext, setAcceptContext] = useState<PeerContext>();
  const previewRead = useRef(0);
  const attempt = useRef<PeerSubmission | undefined>(undefined), flight = useRef(false);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const st = peerStatus[detail.status];
  const actions = detail.actions.filter(action => ["accept", "handover", "dispute", "reject", "cancel", "correct"].includes(action)) as PeerAction[];
  const m = (value: number | null) => hidden ? "••••" : money(value, detail.currency);
  function choose(action: PeerAction) {
    if (busy || readonly) return;
    if (action === "correct") { try { correct(); } catch (e) { setError(message(e)); } return; }
    setMode(action); setError(""); setNote(""); setActual(""); setCounts({}); attempt.current = undefined;
    if (action === "accept" && detail.kind === "cash") {
      setAcceptContext(undefined);
      const read = ++previewRead.current;
      void api.peerContext("cash").then(next => { if (alive.current && read === previewRead.current) setAcceptContext(next); })
        .catch(e => { if (alive.current && read === previewRead.current) setError(message(e)); });
    }
  }
  async function run() {
    if (flight.current || !mode || readonly) return;
    if (mode === "accept" && detail.kind === "cash" && (!acceptContext || acceptContext.currency_mismatch || acceptContext.currency !== detail.currency)) {
      setError("تحتاج معاينة عهدتك وعملة العملية إلى مطابقة قبل التأكيد."); return;
    }
    let payload: Record<string, unknown> = {};
    if (["dispute", "reject", "cancel"].includes(mode)) {
      if (!note.trim()) { setError("اختر سبباً أو اكتب توضيحاً قبل التأكيد."); return; }
      payload = { note: note.trim(), ...(mode === "reject" ? { not_received: true } : {}) };
      if (mode === "dispute") {
        if (detail.kind === "cash" && actual.trim()) {
          try { payload.actual_amount = peerActualAmount(actual); } catch (e) { setError(message(e)); return; }
        } else if (detail.kind === "stock") {
          const raw = detail.items.map(item => ({ product_id: item.product_id, qty: digits(counts[item.product_id] ?? String(item.qty)).trim() }));
          if (raw.some(item => !/^\d+$/.test(item.qty))) { setError("أدخل العدد الفعلي لكل منتج، أو صفراً عند عدم استلامه."); return; }
          const items = raw.map(item => ({ product_id: item.product_id, qty: Number(item.qty) }));
          if (items.some(item => !Number.isSafeInteger(item.qty) || item.qty < 0 || item.qty > 2147483647)) { setError("أدخل كميات فعلية صحيحة."); return; }
          payload.items = items;
        }
      }
    }
    const json = JSON.stringify(payload);
    if (!attempt.current || attempt.current.action !== mode || JSON.stringify(attempt.current.payload) !== json)
      attempt.current = { id: detail.id, request: randomUUID(), revision: detail.revision, action: mode, payload };
    const submission = attempt.current;
    flight.current = true; setLocalBusy(true); setBusy(true); setError("");
    try {
      await api.peerAction(submission.id, submission.request, submission.revision, submission.action, submission.payload);
      const next = await api.peerDetails(detail.id);
      if (!alive.current) return;
      setDetail(next); setMode(null); attempt.current = undefined;
      if (next.status === "accepted") accepted(next); else changed(next);
    } catch (e) {
      if (alive.current) {
        setError(message(e));
        if (isUncertain(e)) {
          try {
            const next = await api.peerDetails(detail.id);
            if (next.revision > detail.revision) { setDetail(next); setMode(null); if (next.status === "accepted") accepted(next); else changed(next); }
          } catch { /* The same request remains available for a retry. */ }
        } else {
          // A definite refusal (for example, the other party changed the operation) shows the current record, so
          // the next attempt uses its revision instead of failing the same way again.
          try {
            const next = await api.peerDetails(detail.id);
            if (alive.current && next.revision !== detail.revision) { setDetail(next); setMode(null); attempt.current = undefined; changed(next); }
          } catch { /* Keep the refusal message; the captain can refresh. */ }
        }
      }
    } finally { flight.current = false; if (alive.current) { setLocalBusy(false); setBusy(false); } }
  }
  const deliberate = mode === "accept";
  const previewReady = detail.kind !== "cash" || !!acceptContext && !acceptContext.currency_mismatch && acceptContext.currency === detail.currency;
  return <Sheet title={mode ? peerActionLabel[mode] : detail.reference} onClose={close} closeDisabled={busy} footer={mode ? <View style={{ gap: 8 }}>
    {busy ? <PeerWaiting label="نراجع العملية ونحدّث السجل" /> : deliberate ? <>
      <HoldToConfirm prefs={{ ...prefs, deliveryHold: "3" }} pending={busy} disabled={readonly || !previewReady} action="تأكيد الاستلام الفعلي" pendingLabel="جارٍ الاعتماد…"
        testID="peer-accept-hold" onConfirm={() => void run()} />
      <Button testID="peer-accept-tap" label="تأكيد بالنقر بدلاً من الضغط المطوّل" outline disabled={readonly || !previewReady} onPress={() => void run()} />
    </> : <Button label={mode === "reject" ? "لم أستلم · رفض الطلب" : peerActionLabel[mode]} onPress={() => void run()} disabled={readonly} />}
    {!busy && <Button label="رجوع للتفاصيل" outline onPress={() => { setMode(null); setError(""); }} />}
  </View> : actions.length ? <View style={{ gap: 8 }}>
    {actions.includes("accept") && <Button testID="peer-review-accept" label="مراجعة وتأكيد الاستلام" icon="checkc" onPress={() => choose("accept")} disabled={readonly} />}
    {actions.includes("handover") && <Button label="سجّل التسليم الفعلي للكابتن" icon="truck" onPress={() => choose("handover")} disabled={readonly} />}
    <View style={[s.row, { flexWrap: "wrap", justifyContent: "space-between" }]}>{actions.filter(action => !["accept", "handover"].includes(action)).map(action =>
      <Pressable key={action} accessibilityRole="button" disabled={readonly} onPress={() => choose(action)} style={({ pressed }) => ({ minHeight: 48, paddingHorizontal: 8, justifyContent: "center", opacity: pressed ? 0.65 : readonly ? 0.45 : 1 })}>
        <Text style={{ fontSize: 14, color: action === "dispute" ? colors.warning : colors.primary, fontWeight: "700" }}>{peerActionLabel[action]}</Text></Pressable>)}</View>
  </View> : undefined}>
    <PeerStage stageKey={mode || "details"} direction={mode ? "forward" : "back"} style={{ gap: 12 }}>
      <View style={s.row}><PeerTransferMark kind={detail.kind} phase={detail.status === "accepted" ? "accepted" : "idle"} size={50} />
        <View style={{ flex: 1 }}><Text style={s.heading}>{label(detail.kind)}</Text><Text style={[s.muted, { fontSize: 13 }]}>{detail.reference}</Text></View>
        <StatusBadge label={st.label} icon={st.icon} tone={st.tone} /></View>
      <RecipientSummary name={detail.is_sender ? detail.receiver_name : detail.sender_name} warehouse={detail.is_sender ? detail.destination_name : detail.source_name} />
      {detail.kind === "cash" ? <Card style={{ gap: 8 }}><Text style={s.muted}>{mode === "accept" ? "المبلغ الذي استلمته فعلياً" : "المبلغ المنقول"}</Text><Amount value={Number(detail.amount)} hidden={hidden} large /><Text style={s.muted}>{detail.currency}</Text>
        {detail.own_balance_before != null && <Fact name="عهدتك قبل الاعتماد" value={m(detail.own_balance_before)} />}
        {detail.own_balance_after != null && <Fact name="عهدتك بعد الاعتماد" value={m(detail.own_balance_after)} strong />}</Card> :
        <Card style={{ gap: 12 }}>{detail.items.map(item => <View key={item.product_id} style={s.row}><ProductImage product={item} size={48} /><Text style={{ flex: 1, fontWeight: "700" }}>{item.name}</Text><Text style={{ fontWeight: "700", fontSize: 22 }}>{item.qty}</Text></View>)}
          <Fact name="الإجمالي" value={`${detail.units} قطعة · ${detail.item_count} منتجات`} strong /></Card>}
      {!!error && <PeerFailure message={error} />}
      {mode === "accept" && detail.kind === "cash" && (acceptContext ? <Card style={{ gap: 8 }}>
        <Fact name="عهدتك الحالية قبل الاستلام" value={m(Number(acceptContext.cash.balance))} />
        <Fact name="عهدتك المتوقعة بعد الاعتماد" value={m(Number(acceptContext.cash.balance) + Number(detail.amount))} strong />
        <Text style={[s.muted, { fontSize: 13 }]}>معاينة لحسابك فقط. يثبت الإيصال القيم الفعلية عند اعتماد الخادم.</Text>
        {!!acceptContext.warning && <Text style={{ color: colors.warning }}>{acceptContext.warning}</Text>}
      </Card> : <><PeerWaiting label="نحمّل معاينة عهدتك" />{!!error && <Button label="إعادة تحميل المعاينة" outline onPress={() => choose("accept")} />}</>)}
      {mode === "accept" && <Card style={{ backgroundColor: colors.warningFill, gap: 6 }}><Text style={{ color: colors.warning, fontWeight: "700" }}>أكّد بعد العدّ والاستلام الفعلي</Text>
        <Text style={{ fontSize: 14 }}>هذا التأكيد {detail.kind === "cash" ? "ينقل العهدة من حساب المرسل إلى حسابك" : "ينقل الكميات من مستودع المرسل إلى مستودعك"}. عند وجود فرق، ارجع واختر «إبلاغ عن اختلاف».</Text></Card>}
      {mode === "handover" && <Card style={{ backgroundColor: colors.warningFill, gap: 8 }}><Text style={{ fontWeight: "700" }}>هل سلّمت {detail.kind === "cash" ? "النقد" : "البضاعة"} للكابتن فعلياً؟</Text>
        <Text>سيبقى الحجز حتى يؤكد المستلم. بعد تسجيل التسليم لا يمكن فكّه بإلغاء أحادي؛ يعالج أي اختلاف أو إرجاع بالمطابقة.</Text></Card>}
      {mode && ["cancel", "reject", "dispute"].includes(mode) && <>
        <Text style={s.heading}>سبب العملية</Text>
        <View style={[s.row, { flexWrap: "wrap" }]}>{(mode === "dispute" ? ["المبلغ أو العدد مختلف", "نقص في الاستلام", "تلف بالمنتجات", "أحتاج مطابقة مع المرسل"] : ["لم يحدث التسليم", "العملية أُرسلت بالخطأ", "تعذّر تنسيق الاستلام"]).map(reason =>
          <Chip key={reason} text={reason} selected={note === reason} press={() => setNote(reason)} />)}</View>
        <TextInput accessibilityLabel="توضيح السبب" value={note} onChangeText={setNote} multiline maxLength={500} editable={!busy} style={[s.input, { minHeight: 88, textAlignVertical: "top" }]} />
        {mode === "dispute" && (detail.kind === "cash" ? <><Text>المبلغ الفعلي المستلم (اختياري)</Text><TextInput accessibilityLabel="المبلغ الفعلي المستلم" value={actual} onChangeText={setActual} keyboardType="decimal-pad" editable={!busy} style={s.input} /></> :
          detail.items.map(item => <View key={item.product_id} style={s.row}><Text style={{ flex: 1 }}>{item.name} · المتوقع {item.qty}</Text><TextInput accessibilityLabel={`الفعلي ${item.name}`} value={counts[item.product_id] ?? String(item.qty)}
            onChangeText={value => setCounts(old => ({ ...old, [item.product_id]: value }))} keyboardType="number-pad" maxLength={10} editable={!busy} style={[s.input, { width: 88, textAlign: "center" }]} /></View>))}
        <Text style={[s.muted, { fontSize: 14 }]}>{mode === "dispute" ? "يسجّل البلاغ الفرق ويحافظ على الحجز؛ لا يغيّر المخزون أو العهدة من طرف واحد." : "يؤكد هذا الإجراء عدم حدوث تسليم فعلي. يبقى أي تسليم مسجّل في مسار المطابقة."}</Text>
      </>}
      {!mode && <>
        <Fact name="من" value={detail.sender_name} /><Fact name="إلى" value={detail.receiver_name} /><Fact name="وقت الإرسال" value={when(detail.created_at)} />
        <Fact name="التسليم الفعلي" value={detail.handed_over ? "سجّله المرسل" : "لم يُسجل بعد"} />
        {!!detail.note && <Text style={s.muted}>{detail.note}</Text>}
        {detail.status === "disputed" && <Text style={{ color: colors.warning }}>{detail.handed_over
          ? "الحجز قائم بعد التسليم الفعلي. تحتاج العملية مطابقة الإدارة أو إثبات الإرجاع قبل فك الحجز."
          : "الحجز قائم. يُصحّح المرسل البيانات لإعادة مراجعتها أو تعالج الإدارة الإرجاع المثبت."}</Text>}
        {detail.status === "accepted" && <Button label="عرض إيصال العملية" outline icon="receipt" onPress={() => accepted(detail)} />}
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: events }} onPress={() => setEvents(!events)} style={[s.row, { minHeight: 48 }]}><Icon name="receipt" size={20} /><Text style={{ flex: 1, fontWeight: "700" }}>سجل الإجراءات ({detail.events.length})</Text><Icon name="chev" size={16} /></Pressable>
        {events && detail.events.map(event => <View key={event.revision} style={{ padding: 12, borderRightWidth: 2, borderColor: colors.border, gap: 3 }}>
          <Text style={{ fontWeight: "700", fontSize: 14 }}>{peerActionLabel[event.action] || event.action} · {event.actor}</Text><Text style={[s.muted, { fontSize: 13 }]}>{when(event.date)}</Text>{!!disputeSummary(event, detail.items, m) && <Text style={{ fontSize: 14, color: colors.warning }}>{disputeSummary(event, detail.items, m)}</Text>}{!!event.note && <Text style={{ fontSize: 14 }}>{event.note}</Text>}
        </View>)}
        <PeerProof transferId={detail.id} readonly={readonly} />
        {detail.kind === "stock" && detail.is_sender && !["pending", "disputed"].includes(detail.status) && <StateButton label="إعادة المناقلة بمسودة جديدة" outline icon="refresh" disabled={readonly}
          onPress={async () => { try { await repeat(); } catch (e) { setError(message(e)); throw e; } }} />}
      </>}
    </PeerStage>
  </Sheet>;
}

function PeerReceipt({ detail, hidden, close }: { detail: PeerDetails; hidden: boolean; close: () => void }) {
  const { colors, s } = useTheme();
  const accepted = detail.status === "accepted";
  const held = detail.status === "pending" || detail.status === "disputed";
  const m = (value: number | null) => hidden ? "••••" : money(value, detail.currency);
  return <Sheet title={accepted ? "إيصال استلام معتمد" : held ? "إشعار إرسال وحجز" : "سجل العملية"} onClose={close} footer={<Button label="العودة للعمليات" onPress={close} />}>
    <PeerReceiptReveal kind={detail.kind} accepted={accepted}>
      <Card style={{ gap: 12, borderStyle: "dashed", padding: 20 }} testID="peer-receipt">
        <View style={{ alignItems: "center", gap: 6 }}>
          <Text accessibilityRole="header" style={{ fontSize: 22, fontWeight: "700", textAlign: "center" }}>{accepted ? "اكتمل الاستلام" : detail.status === "pending" ? "أُرسلت وبانتظار الاستلام" : peerStatus[detail.status].label}</Text>
          <Text style={[s.muted, { fontSize: 14 }]}>{detail.reference}</Text>
          {detail.kind === "cash" ? <><Amount value={Number(detail.amount)} hidden={hidden} large /><Text style={s.muted}>{detail.currency}</Text></> :
            <Text style={{ fontSize: 28, fontWeight: "700" }}>{detail.units} قطعة</Text>}
        </View>
        <View style={s.hr} /><Fact name="المرسل" value={detail.sender_name} /><Fact name="المستلم" value={detail.receiver_name} />
        <Fact name="الحالة" value={peerStatus[detail.status].label} /><Fact name="وقت التحديث" value={when(detail.updated_at)} />
        {detail.own_balance_before != null && <Fact name="عهدتك قبل الاعتماد" value={m(detail.own_balance_before)} />}
        {detail.own_balance_after != null && <Fact name="عهدتك بعد الاعتماد" value={m(detail.own_balance_after)} strong />}
        {detail.kind === "stock" && detail.items.map(item => <View key={item.product_id} style={s.row}><Text style={{ flex: 1 }}>{item.name}</Text><Text style={{ fontWeight: "700" }}>{item.qty} قطعة</Text></View>)}
        {held && <Text style={{ color: colors.warning, fontSize: 14 }}>حُجزت {detail.kind === "cash" ? "العهدة" : "الكميات"} فقط. الإضافة والخصم النهائيان بعد تأكيد المستلم، ولا تُعد هذه البطاقة إيصال استلام.</Text>}
        {accepted && <Text style={[s.muted, { fontSize: 14 }]}>نقل داخلي مسجل مرة واحدة؛ لا يمثل بيعاً أو تسديداً للشركة.</Text>}
      </Card>
    </PeerReceiptReveal>
    <StateButton label="مشاركة ملخص الإيصال" outline icon="receipt" onPress={async () => {
      const summary = ["NatureCare · " + (accepted ? "إيصال استلام" : "إشعار إرسال وحجز"), detail.reference,
        `من ${detail.sender_name} إلى ${detail.receiver_name}`, detail.kind === "cash" ? m(detail.amount) : `${detail.units} قطعة`,
        peerStatus[detail.status].label, when(detail.updated_at)].join("\n");
      await Share.share({ message: summary });
    }} />
  </Sheet>;
}
