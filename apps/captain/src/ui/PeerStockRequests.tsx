// Asking a colleague for goods, and answering him. A request reserves nothing and adds nothing: whoever is asked turns it into a reserved
// transfer of his own, whole or not at all, and the one who asked counts what comes.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Keyboard, View } from "react-native";
import { randomUUID } from "expo-crypto";
import { Field, Happenings, LeafButton, LeafPage, LeafSay, Note, PageScroll, PaperPage, Road, Row, Rows, unbroken, useToast } from "@naturecare/ui";
import { api, client } from "../services/api";
import { kinds, pieces, piecesOf } from "../domain/goods";
import { when } from "../domain/operations34";
import { peerStockRequestPayload, peerUnits, type PeerCaptain, type PeerDraft, type StockRequestContext, type StockRequestDetails, type StockRequestProduct } from "../domain/peer-transfers";
import { dealEvent, dealOfRequest, dealTitle, didIt, firstName, requestStanding, toName, type Wanted } from "../domain/peers";
import type { ScanOutcome } from "./BarcodeScanner";
import { DealGoods, Unanswered, dealSaid, noAnswer, together } from "./dealParts";
import { GoodsSkeleton, NotLoaded, Part, pictured, useTick } from "./goodsParts";
import { useInner } from "./InnerPage";
import { CaptainPage } from "./PeerCaptainOption";
import { NoWindow, Reading } from "./PeerDetail";
import { PeerStage } from "./PeerMotion";
import { GoodsPicker, type PickItem } from "./Picker";
import type { PendingRequest, SavedRequest } from "./usePeerDrafts";

const blank = (): PeerDraft => ({ id: randomUUID(), request: randomUUID(), kind: "stock", receiverId: "", amount: "", quantities: {}, note: "" });
const untouched = (d: PeerDraft) => !d.receiverId && !Object.keys(d.quantities).length && !d.note.trim();
const MOST = 2147483647, TITLE = "اطلب من كابتن";

export function RequestComposer({ owner, initial: saved, product, onHand, readonly, persist, setBusy, completed }: {
  owner: string; initial: SavedRequest | null; product?: Wanted; /** What stands with him of each product, to see what he lacks. */ onHand?: Record<string, number>; readonly: boolean; persist: (value: SavedRequest | null) => Promise<void>; setBusy: (busy: boolean) => void; completed: (next: StockRequestDetails) => void;
}) {
  // What was saved when he came. Every write of the draft changes the saved one, and reading that here again would write it for ever.
  const [initial] = useState(saved), toast = useToast(), tick = useTick();
  const [draft, setDraft] = useState<PeerDraft>(() => { const from = initial?.draft ?? blank(); return product && !initial?.pending && !from.quantities[product.id] ? { ...from, quantities: { ...from.quantities, [product.id]: 1 } } : from; });
  const [step, setStep] = useState<{ at: 0 | 1 | 2; from: "forward" | "back" }>({ at: initial?.draft.receiverId ? 1 : 0, from: "forward" }), [pending, setPending] = useState<PendingRequest | undefined>(initial?.pending), [uncertain, setUncertain] = useState(!!initial?.pending);
  const [context, setContext] = useState<StockRequestContext>(), [search, setSearch] = useState(""), [found, setFound] = useState<PeerCaptain[]>(), [providers, setProviders] = useState<PeerCaptain[]>([]), [starring, setStarring] = useState<string>();
  const [products, setProducts] = useState<StockRequestProduct[]>(() => [...(initial?.selected ?? []), ...(product && !initial?.selected.some((x) => x.id === product.id) ? [product] : [])]);
  const [reading, setReading] = useState(true), [busy, setLocalBusy] = useState(false), [error, setError] = useState("");
  const alive = useRef(true), flight = useRef(false), settled = useRef(false), reads = useRef(0), stablePersist = useRef(persist);
  useEffect(() => { stablePersist.current = persist; }, [persist]);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  // The captain he had chosen may no longer be one he can ask: he chooses another.
  const { from } = step, at = step.at === 1 && !!context && !providers.some((x) => x.id === draft.receiverId) ? 0 : step.at;
  const asked = at > 0 ? draft.receiverId : undefined;
  const take = useCallback((next: StockRequestContext) => {
    setProducts((old) => Array.from(new Map([...old, ...next.products].map((x) => [x.id, x])).values()));
    setProviders((old) => Array.from(new Map([...old, ...next.providers].map((x) => [x.id, x])).values()));
  }, []);
  const load = useCallback(async () => {
    const read = ++reads.current;
    setReading(true);
    try {
      const next = await api.peerStockRequestContext(asked, search);
      if (!alive.current || read !== reads.current) return;
      take(next); setContext(next); setError("");
      if (!asked) setFound(next.providers);
    } catch (e) { if (alive.current && read === reads.current) setError(dealSaid(e)); }
    finally { if (alive.current && read === reads.current) setReading(false); }
  }, [asked, search, take]);
  useEffect(() => {
    // The review shows what he chose and asks for nothing: another reading would close «أرسل» for a moment and lose a press.
    if (readonly || at === 2) return;
    const timer = setTimeout(() => void load(), search ? 240 : 0);
    return () => clearTimeout(timer);
  }, [readonly, at, load, search]);
  const chosen = products.filter((x) => (draft.quantities[x.id] || 0) > 0), units = peerUnits(draft), provider = providers.find((x) => x.id === draft.receiverId), name = provider?.name || initial?.provider || "";
  const stored = useCallback((sent?: PendingRequest): SavedRequest => ({ schema: 1, owner, draft, selected: products.filter((x) => (draft.quantities[x.id] || 0) > 0), ...(name ? { provider: name } : {}), ...(sent ? { pending: sent } : {}) }), [owner, draft, products, name]);
  useEffect(() => {
    if (pending || (untouched(draft) && !initial)) return;
    const timer = setTimeout(() => {
      if (settled.current) return;
      void stablePersist.current(stored()).catch(() => { if (alive.current) setError("تعذّر حفظ المسودة على الجهاز. أبقِ الصفحة مفتوحة حتى تُرسلها."); });
    }, 180);
    return () => clearTimeout(timer);
  }, [draft, pending, initial, stored]);
  const change = (part: Partial<PeerDraft>) => { if (busy || pending) return; setDraft((old) => ({ ...old, ...part })); setError(""); };
  const go = (to: 0 | 1 | 2) => { setError(""); setSearch(""); Keyboard.dismiss(); setStep((was) => ({ at: to, from: to > was.at ? "forward" : "back" })); };
  const starred = useRef(false);
  async function favorite(captain: PeerCaptain) {
    if (readonly || busy || starred.current) return;
    starred.current = true; tick();
    const put = (update: (x: PeerCaptain) => PeerCaptain) => { setProviders((old) => old.map(update)); setFound((old) => old?.map(update)); }, show = (favorite: boolean) => put((x) => (x.id === captain.id ? { ...x, favorite } : x));
    setStarring(captain.id); show(!captain.favorite);
    try { const next = await api.peerPreferences(captain.id, !captain.favorite); if (alive.current) put((x) => ({ ...x, favorite: next.favorites.includes(x.id) })); }
    catch (e) { if (alive.current) { show(!!captain.favorite); setError(dealSaid(e)); } }
    finally { starred.current = false; if (alive.current) setStarring(undefined); }
  }
  async function send() {
    if (flight.current || readonly || (!pending && !context)) return;
    let sent = pending;
    try { if (!sent) sent = { id: draft.id, request: draft.request, payload: peerStockRequestPayload(draft, { ...context!, providers, products }) }; }
    catch (e) { setError(dealSaid(e)); return; }
    flight.current = true; setLocalBusy(true); setBusy(true); setError("");
    let committed = false;
    try {
      // The exact request is kept before it leaves; asking again after a lost answer repeats it, never a second one.
      setPending(sent);
      await stablePersist.current(stored(sent));
      if (!alive.current || (await client.auth.getSession()).data.session?.user.id !== owner) throw Error("تغيّر حساب الدخول قبل إرسال الطلب.");
      await api.peerStockRequestAction(sent.id, sent.request, 0, "request", sent.payload); committed = true;
      const detail = await api.peerStockRequestDetails(sent.id);
      settled.current = true;
      await stablePersist.current(null).catch(() => {});
      if (alive.current) completed(detail);
    } catch (e) {
      if (!alive.current) return;
      if (committed || noAnswer(e)) { setError(uncertain ? "لم يصل جواب بعد. حاول حين يستقر الاتصال؛ لن يُنشأ طلب ثانٍ." : ""); setUncertain(true); }
      else { setPending(undefined); setUncertain(false); setError(dealSaid(e)); await stablePersist.current(stored()).catch(() => {}); }
    } finally { flight.current = false; setBusy(false); if (alive.current) setLocalBusy(false); }
  }
  const back = () => {
    if (flight.current || busy) return true;
    if (uncertain) return;
    if (at > 0) { go(at === 2 ? 1 : 0); return true; }
    if (!untouched(draft)) toast.show({ title: "حُفظ طلبك مسودة", message: "تجده أول «المناقلات».", meaning: "done" });
  };
  useInner({ light: uncertain || at === 2, onBack: back });

  const to = name ? `من ${name}` : undefined, off = !!context && !context.enabled;
  const notes = <>
    {readonly && <Note icon="info">أعد الاتصال لترسل الطلب. مسودتك محفوظة على هذا الجهاز.</Note>}
    {off && <Note icon="lock" tone="warn" title="أوقفت الإدارة الطلبات الجديدة">تستطيع متابعة طلباتك السابقة فقط.</Note>}
    {!!error && !!context && <Note testID="peer-error" alert icon="unavailable" tone="bad">{error}</Note>}
  </>;
  const lines = () => <DealGoods items={chosen.map((x) => ({ ...x, product_id: x.id }))} block={(x) => ({ figure: draft.quantities[x.id], times: true })} />;
  const page = () => {
    if (uncertain) return <Unanswered title={TITLE} sub={to} sentence="انقطع الاتصال قبل أن يصل الجواب. طلبك نفسه محفوظ، ولن يُنشأ ثانٍ." number={pending?.id.slice(0, 8).toUpperCase()} error={error} busy={busy} readonly={readonly} onCheck={() => void send()}>{lines()}</Unanswered>;
    if (at === 0) return (
      <CaptainPage testID="peer-request-composer" title={TITLE} sub="ممن تطلب؟" label="ابحث عن اسم كابتن" next="اختر المنتجات" query={search} onQuery={setSearch} captains={found} chosen={draft.receiverId} readonly={readonly || off} saving={starring}
        error={context ? "" : error} onRetry={() => void load()} onChoose={(x) => { tick(); change({ receiverId: x.id }); }} onFavorite={(x) => void favorite(x)} onNext={() => { if (provider) go(1); }}>{notes}</CaptainPage>
    );
    if (!context) return <PaperPage title={TITLE} sub={to}><PageScroll>{error && !reading ? <NotLoaded testID="peer-error" what="المنتجات" why={error} onRetry={() => void load()} /> : <GoodsSkeleton testID="peer-waiting" label="نحمّل المنتجات" />}</PageScroll></PaperPage>;
    if (at === 1) {
      const items = products.map((x): PickItem => ({ ...pictured(x.id), id: x.id, name: x.name, image: x.image ?? pictured(x.id)?.image })), locked = readonly || busy || off, total = Number(context.products_total || 0);
      const put = (id: string, n: number) => { const quantities = { ...draft.quantities }; if (n > 0) quantities[id] = n; else delete quantities[id]; change({ quantities }); };
      const onCode = async (code: string): Promise<ScanOutcome> => {
        const page = await api.stockPage({ barcode: code }, 0), id = page?.rows[0]?.product_id ?? page?.match?.id, called = page?.rows[0]?.name ?? page?.match?.name;
        if (!id || !called) return { kind: "missing", title: "لا صنف بهذا الباركود", detail: "تأكد من الرقم، أو ابحث عن الصنف باسمه." };
        if (!products.some((x) => x.id === id)) {
          const more = await api.peerStockRequestContext(draft.receiverId, called);
          if (alive.current) take(more);
          if (!more.products.some((x) => x.id === id)) return { kind: "missing", title: "لا يُطلب من الكباتن", detail: called };
        }
        const n = (draft.quantities[id] || 0) + 1;
        put(id, n);
        return { kind: "added", title: "أُضيف " + called, detail: `صارت ${pieces(n)}. امسح التالي` };
      };
      return (
        <GoodsPicker testID="peer-request-composer" title={TITLE} sub={to} tools={busy ? undefined : <LeafButton kind="text" size="small" label="غيّر الكابتن" onPress={() => go(0)} />} searchLabel="ابحث عن منتج تحتاجه" noMatch="جرّب كلمة واحدة من الاسم." items={items} count={(id) => draft.quantities[id] ?? 0} onCount={(x, n) => put(x.id, Math.min(n, MOST))} chosen={items.filter((x) => draft.quantities[x.id])}
          bits={onHand && ((x) => [onHand[x.id] > 0 ? `عندك ${onHand[x.id]}` : "ليس عندك منه"])} locked={locked} keyIDs={(id) => ({ more: `peer-plus-${id}`, fewer: `peer-minus-${id}` })} onSearch={setSearch} looking={reading} more={!search.trim() && total > products.length ? `هذه أول ${kinds(products.length)} من ${total}. ابحث بالاسم عن غيرها.` : undefined}
          scan={locked ? undefined : { title: "أضف إلى طلبك", onCode }} before={<View style={{ gap: 10 }}>{notes}</View>}
          foot={<LeafButton testID="peer-stock-request-next" soft={!units} disabled={readonly || off} label={units ? `راجع: ${kinds(chosen.length)}، ${pieces(units)}` : "اختر منتجاً واحداً على الأقل"} onPress={() => { if (!units) return; try { peerStockRequestPayload(draft, { ...context, providers, products }); go(2); } catch (e) { setError(dealSaid(e)); } }} />} />
      );
    }
    return (
      <LeafPage ground testID="peer-request-composer" title={TITLE} sub={to} lead={<LeafSay top={<Road from={{ name: "أنت", does: "تطلب" }} to={{ name: firstName(name || "الكابتن"), does: "يجهّز" }} />} word={together(`تطلب من ${name} ${piecesOf(units)}`, name)} />}
        foot={<LeafButton testID="peer-stock-request-send" icon="msg" busy={busy} disabled={readonly} label={busy ? "يُسجَّل الطلب" : `أرسل الطلب إلى ${name}`} onPress={() => void send()} />}>
        <View style={{ gap: 14 }}>
          {!!error && <Note testID="peer-error" alert icon="unavailable" tone="bad" title="لم يُرسل الطلب">{error}</Note>}
          {readonly && <Note icon="info">أعد الاتصال لترسل الطلب. مسودتك محفوظة على هذا الجهاز.</Note>}
          {lines()}
          <Field name="ملاحظة طلب البضاعة" label="ملاحظة له" optional multiline maxLength={500} editable={!busy} value={draft.note} onChangeText={(note) => change({ note })} />
          <Note icon="info" title="طلب فقط.">لا يُحجز شيء ولا يدخل مخزونك حتى يرسلها وتعدّها بنفسك.</Note>
        </View>
      </LeafPage>
    );
  };
  return <PeerStage stageKey={uncertain ? "unknown" : at} direction={from} style={{ flex: 1 }}>{page()}</PeerStage>;
}

const REFUSE = ["أحتاجها لطلباتي", "غير متوفرة عندي"], WITHDRAW = ["لم أعد أحتاجها", "وجدتها عند غيره"];
type Op = { is: "idle" } | { is: "saving"; action: string } | { is: "refused" | "unknown"; why: string };

export function RequestPage({ id, given, readonly, setBusy, onChanged, onTransfer }: { id: string; given?: StockRequestDetails; readonly: boolean; setBusy: (busy: boolean) => void; onChanged: () => void; onTransfer: (id: string) => void }) {
  const [detail, set] = useState<StockRequestDetails | undefined>(given), [error, fail] = useState(""), [turn, again] = useState(0), known = useRef(!!given);
  useEffect(() => {
    if (known.current) { known.current = false; return; }
    let live = true;
    api.peerStockRequestDetails(id).then((x) => { if (live) set(x); }).catch((e) => { if (live) fail(dealSaid(e)); });
    return () => { live = false; };
  }, [id, turn]);
  if (!detail) return <Reading title="طلب بضاعة" what="الطلب" error={error} onRetry={() => { fail(""); again(turn + 1); }} />;
  return <Request detail={detail} readonly={readonly} setBusy={setBusy} onTransfer={onTransfer} onDetail={(next) => { set(next); onChanged(); }} />;
}

function Request({ detail, readonly, setBusy, onDetail, onTransfer }: { detail: StockRequestDetails; readonly: boolean; setBusy: (busy: boolean) => void; onDetail: (next: StockRequestDetails) => void; onTransfer: (id: string) => void }) {
  const toast = useToast(), d = dealOfRequest(detail), other = firstName(d.who), has = requestStanding(detail.items), can = (action: string) => detail.actions.includes(action);
  const [op, setOp] = useState<Op>({ is: "idle" }), [no, askNo] = useState<"reject" | "cancel" | "">(""), attempt = useRef<{ request: string; action: string; payload: Record<string, unknown> } | undefined>(undefined), flight = useRef(false), alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useInner({ light: true, onBack: () => flight.current || undefined });
  const busy = op.is === "saving", answers = d.in && d.state === "wait";
  async function run(action: "fulfill" | "reject" | "cancel", note = "") {
    if (flight.current || readonly) return;
    const payload = { note };
    if (!attempt.current || attempt.current.action !== action || JSON.stringify(attempt.current.payload) !== JSON.stringify(payload)) attempt.current = { request: randomUUID(), action, payload };
    const x = attempt.current;
    flight.current = true; setOp({ is: "saving", action }); setBusy(true);
    const done = (next: StockRequestDetails) => {
      attempt.current = undefined; setOp({ is: "idle" }); askNo(""); onDetail(next);
      if (next.status !== "requested") toast.show(next.status === "fulfilled" ? { title: `حُجزت ${toName(other)}`, message: "سجّل التسليم حين تعطيه بيدك", meaning: "done" } : { title: next.status === "rejected" ? "وصله اعتذارك" : "أُلغي طلبك", meaning: "done" });
    };
    try {
      await api.peerStockRequestAction(detail.id, x.request, detail.revision, x.action, x.payload);
      const next = await api.peerStockRequestDetails(detail.id);
      if (alive.current) done(next);
    } catch (e) {
      if (!alive.current) return;
      let now: StockRequestDetails | undefined;
      try { now = await api.peerStockRequestDetails(detail.id); } catch { /* The same request remains available for a retry. */ }
      if (!alive.current) return;
      if (noAnswer(e)) { if (now && now.revision > detail.revision) done(now); else setOp({ is: "unknown", why: now ? "لم يصل قرارك إلى الخادم، ولم يتغيّر شيء. أعده." : "لا نعرف بعد هل سُجّل. أعده كما هو، ولن يُسجَّل مرتين." }); }
      else { setOp({ is: "refused", why: dealSaid(e) }); if (now && now.revision !== detail.revision) { attempt.current = undefined; askNo(""); onDetail(now); } }
    } finally { flight.current = false; setBusy(false); }
  }
  const told = op.is === "refused" || op.is === "unknown" ? <Note testID="peer-error" alert icon={op.is === "unknown" ? "hourglass" : "unavailable"} tone={op.is === "unknown" ? "warn" : "bad"} title={op.is === "unknown" ? "لم يصل جواب الخادم" : "لم يُسجَّل"}>{op.why}</Note> : null;
  const reason = d.state === "off" ? detail.events.find((x) => x.action === "reject" || x.action === "cancel")?.note : undefined;
  const says = answers ? { word: has.word, sentence: has.whole ? "تُحجز القطع له حين تجهّزها، ولا تخرج من مخزونك قبل أن يعدّها." : "يُجهَّز الطلب كاملاً أو يُعتذر عنه. إن وصلك الباقي فجهّزه من هنا." }
    : d.state === "wait" ? { word: `بانتظار رد ${d.who}`, sentence: "الطلب وحده لا يحجز ولا يضيف قطعاً." }
      : d.state === "done" ? { word: d.in ? `جهّزت طلب ${d.who}` : "صار طلبك مناقلة", sentence: d.in ? "حُجزت القطع له. سجّل التسليم من صفحة المناقلة." : "تعدّ القطع وتؤكدها من صفحة المناقلة." }
        : { word: d.status === "rejected" ? (d.in ? "اعتذرت عن الطلب" : `اعتذر ${d.who}`) : d.in ? `ألغى ${d.who} طلبه` : "ألغيت طلبك", sentence: "لم يتغيّر مخزون أي منكما." };
  return (
    <>
      <LeafPage ground testID="peer-request-page" tone={d.state === "wait" ? (d.in ? "" : "wait") : d.state === "done" ? "done" : "off"} title="طلب بضاعة" sub={unbroken(`${d.who}، رقم ${d.no}، ${when(detail.created_at).replace("، ", " ")}`)}
        lead={<LeafSay top={d.state !== "wait" ? undefined : d.in ? <Road from={{ name: "أنت", does: "تجهّزها" }} to={{ name: other, does: "يطلب" }} /> : <Road from={{ name: "أنت", does: "تطلب" }} to={{ name: other, does: "يجهّز" }} />} {...says} word={together(says.word, d.who)} />}
        foot={answers && can("fulfill") ? <>
          <LeafButton testID="peer-stock-request-fulfill" icon="check" soft={!has.whole} busy={busy && op.action === "fulfill"} disabled={readonly || busy} label={busy && op.action === "fulfill" ? "تُحجز القطع" : `جهّز ${piecesOf(detail.units)} واحجزها له`} onPress={() => { if (has.whole) void run("fulfill"); else toast.show({ title: `ينقصك ${piecesOf(has.of - has.has)}`, message: "يُجهَّز الطلب كاملاً، أو تعتذر عنه.", meaning: "attention" }); }} />
          {can("reject") && !busy && <LeafButton testID="peer-stock-request-reject" kind="text" disabled={readonly} label="اعتذر عن الطلب" onPress={() => { setOp({ is: "idle" }); askNo("reject"); }} />}
        </> : detail.transfer_id ? <LeafButton testID="peer-stock-request-transfer" icon="swap" disabled={readonly} label="افتح المناقلة" onPress={() => onTransfer(detail.transfer_id!)} /> : undefined}>
        <View style={{ gap: 14 }}>
          {readonly && <Note icon="info">أعد الاتصال لترد على الطلب.</Note>}
          {!no && told}
          <DealGoods items={detail.items} block={(x) => { const free = Number(x.available); return !answers || x.available == null ? { figure: x.qty, times: true } : { figure: Math.max(0, Math.min(x.qty, free)), note: `من ${x.qty}`, tone: free <= 0 ? "gone" : free < x.qty ? "low" : "ok" }; }}
            bits={(x) => (x.available == null || !answers ? [] : [`طلب ${x.qty}`, Number(x.available) > 0 ? `المتاح عندك ${x.available}` : { text: "ليس عندك منه", tone: "bad" as const }, Number(x.available) >= x.qty && `يبقى لك ${Number(x.available) - x.qty}`])} />
          {!!reason && <Note icon="msg" title="السبب">{reason}</Note>}
          {!!detail.note && <Note icon="note" title={d.in ? `من ${d.who}` : "ملاحظتك له"}>{detail.note}</Note>}
          {can("cancel") && <Rows><Row testID="peer-stock-request-cancel" icon="xc" tone="bad" title="ألغِ طلبي" note={`يعرف ${other} أنك لم تعد تحتاجها`} disabled={readonly || busy} onPress={() => { setOp({ is: "idle" }); askNo("cancel"); }} /></Rows>}
          <Part title="ما حدث"><Happenings testID="peer-events" items={detail.events.map((x) => ({ key: String(x.revision), title: dealEvent(d, x.action), note: `${when(x.date)}، ${didIt(d, x.action) ? "أنت" : x.actor}`, more: x.note || undefined }))} /></Part>
        </View>
      </LeafPage>
      {!!no && <NoWindow name="سبب قرار طلب البضاعة" testID="peer-stock-request-no" title={no === "reject" ? "الاعتذار عن الطلب" : "إلغاء طلبك"} detail={dealTitle(d, piecesOf(detail.units))} says="الطلب لم يحجز شيئاً، فلا يتغيّر مخزون أي منكما." reasons={no === "reject" ? REFUSE : WITHDRAW} yes={no === "reject" ? "أرسل الاعتذار" : "ألغِ الطلب"} keep="أبقِ الطلب" busy={busy} readonly={readonly} told={told} onClose={() => askNo("")} onYes={(note) => void run(no, note)} />}
    </>
  );
}
