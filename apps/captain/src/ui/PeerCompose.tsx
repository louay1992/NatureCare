// A new operation with another captain, and the correction of one he sent: whom, what, and a page that says what will happen. Sending reserves
// only; the receiver's own count posts it. The draft stays on this phone, and a request whose answer was lost keeps its own identity.
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Keyboard, View } from "react-native";
import { randomUUID } from "expo-crypto";
import { Bill, Field, LeafButton, LeafPage, LeafSay, Note, PageScroll, PaperPage, Road, useToast } from "@naturecare/ui";
import { api, client } from "../services/api";
import { money } from "../domain/model";
import { kinds, pieces, piecesOf } from "../domain/goods";
import { peerMoneyPreview, peerPayload, peerUnits, type PeerCaptain, type PeerContext, type PeerDetails, type PeerDraft, type PeerKind, type PeerProduct, type PeerSubmission, type SavedPeerDraft } from "../domain/peer-transfers";
import { cashWrong, firstName, toName, type Wanted } from "../domain/peers";
import type { ScanOutcome } from "./BarcodeScanner";
import { DealGoods, EyeTool, Unanswered, dealSaid, noAnswer, together, WordTool } from "./dealParts";
import { GoodsSkeleton, NotLoaded, pictured, useTick } from "./goodsParts";
import { useInner } from "./InnerPage";
import { CaptainPage } from "./PeerCaptainOption";
import { PeerStage } from "./PeerMotion";
import { GoodsPicker, type PickItem } from "./Picker";

export const newDraft = (kind: PeerKind): PeerDraft => ({ id: randomUUID(), request: randomUUID(), kind, receiverId: "", amount: "", quantities: {}, note: "" });
const untouched = (d: PeerDraft) => !d.receiverId && !d.amount.trim() && !Object.keys(d.quantities).length && !d.note.trim();
type Pick = PickItem & { product: PeerProduct };

export function PeerComposer({ owner, kind, initial: saved, product, correction, hidden, readonly, persist, setBusy, completed, reviewCurrent }: {
  owner: string; kind: PeerKind; initial: SavedPeerDraft | null; /** Chosen before he came: from the product's own page. */ product?: Wanted; correction?: PeerDetails; hidden: boolean; readonly: boolean;
  persist: (value: SavedPeerDraft | null) => Promise<void>; setBusy: (value: boolean) => void; completed: (details: PeerDetails) => void; reviewCurrent: (details: PeerDetails) => void;
}) {
  // What was saved when he came. Every write of the draft changes the saved one, and reading that here again would write it for ever.
  const [initial] = useState(saved), toast = useToast(), tick = useTick(), cash = kind === "cash";
  const initialDraft = useMemo(() => correction ? { ...newDraft(kind), id: correction.id, receiverId: correction.receiver_id,
    amount: correction.amount == null ? "" : String(correction.amount), quantities: Object.fromEntries(correction.items.map((i) => [i.product_id, i.qty])), note: "" } :
    initial?.draft.kind === kind ? initial.draft : newDraft(kind), [correction, kind, initial]);
  const [draft, setDraft] = useState<PeerDraft>(initialDraft), [step, setStep] = useState<{ at: 0 | 1 | 2; from: "forward" | "back" }>({ at: correction || (initial?.draft.kind === kind && initial.draft.receiverId) ? 1 : 0, from: "forward" });
  const [pending, setPending] = useState<PeerSubmission | undefined>(!correction ? initial?.pending : undefined);
  const [context, setContext] = useState<PeerContext>(), [error, setError] = useState(""), [reading, setReading] = useState(true), [busy, setLocalBusy] = useState(false), [uncertain, setUncertain] = useState(!!pending), [missing, miss] = useState(false);
  const [recovery, setRecovery] = useState<PeerDetails>(), [search, setSearch] = useState(""), [found, setFound] = useState<PeerContext>(), [starring, setStarring] = useState<string>(), [seen, show] = useState(false);
  const repeatSource = initial?.repeat_source;
  const [products, setProducts] = useState<PeerProduct[]>([]), [captains, setCaptains] = useState<PeerCaptain[]>([]);
  const inflight = useRef(false), alive = useRef(true), settled = useRef(false), reads = useRef(0), wanted = useRef(product), stablePersist = useRef(persist);
  useEffect(() => { stablePersist.current = persist; }, [persist]);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const take = useCallback((next: PeerContext) => {
    setProducts((old) => {
      const merged = new Map(old.map((x) => [x.id, x]));
      next.products.forEach((x) => merged.set(x.id, x));
      correction?.items.forEach((item) => { if (!merged.has(item.product_id)) merged.set(item.product_id, { id: item.product_id, name: item.name, image: item.image, on_hand: item.qty, reserved: item.qty, available: 0 }); });
      return Array.from(merged.values());
    });
    setCaptains((old) => { const merged = new Map(old.map((x) => [x.id, x])); next.captains.forEach((x) => merged.set(x.id, x)); return Array.from(merged.values()); });
  }, [correction]);
  const load = useCallback(async (query = "") => {
    const read = ++reads.current;
    setReading(true);
    try {
      const next = repeatSource && !query ? await api.peerRepeatContext(repeatSource) : await api.peerContext(kind, query);
      if (!alive.current || read !== reads.current) return;
      take(next); setFound(next); setContext(next); setError("");
      // A repeated hand-over is answered with its own products; the rest of his stock is read beside it, so that he can add to it.
      if (repeatSource && !query) { const all = await api.peerContext("stock", "").catch(() => null); if (all && alive.current && read === reads.current) { take(all); setFound(all); } }
      // The product he came with may stand after the first fifty.
      const came = wanted.current;
      if (came && kind === "stock" && !query && !next.products.some((x) => x.id === came.id)) { const more = await api.peerContext("stock", came.name); if (alive.current) take(more); }
    } catch (e) { if (alive.current && read === reads.current) setError(dealSaid(e)); }
    finally { if (alive.current && read === reads.current) setReading(false); }
  }, [kind, repeatSource, take]);
  useEffect(() => { const timer = setTimeout(() => void load(search), search ? 240 : 0); return () => clearTimeout(timer); }, [load, search]);
  useEffect(() => {
    // What was sent is kept before the request leaves; a late write of the draft must not bring it back.
    if (correction || pending || (untouched(draft) && !initial)) return;
    const timer = setTimeout(() => {
      if (settled.current) return;
      void stablePersist.current({ schema: 1, owner, draft, ...(initial?.repeat_source ? { repeat_source: initial.repeat_source } : {}) }).catch(() => {
        if (alive.current) setError("تعذّر حفظ المسودة على الجهاز. أبقِ الصفحة مفتوحة حتى تُرسلها.");
      });
    }, 160);
    return () => clearTimeout(timer);
  }, [draft, owner, pending, correction, initial]);
  const change = (next: Partial<PeerDraft>) => { if (busy || uncertain) return; setError(""); miss(false); setDraft((old) => ({ ...old, ...next })); };
  async function favorite(captain: PeerCaptain) {
    if (readonly || busy || starring) return;
    setStarring(captain.id); tick();
    try {
      const next = await api.peerPreferences(captain.id, !captain.favorite);
      if (!alive.current) return;
      const update = (x: PeerCaptain) => ({ ...x, favorite: next.favorites.includes(x.id) });
      setCaptains((old) => old.map(update));
      setFound((old) => old && { ...old, captains: old.captains.map(update) });
    } catch (e) { if (alive.current) setError(dealSaid(e)); }
    finally { if (alive.current) setStarring(undefined); }
  }
  const merged = context && { ...context, products, captains: correction && !captains.some((x) => x.id === correction.receiver_id) ? [...captains, { id: correction.receiver_id, name: correction.receiver_name, warehouse_name: correction.destination_name }] : captains };
  const receiver = merged?.captains.find((x) => x.id === draft.receiverId), name = receiver?.name || correction?.receiver_name || "", units = peerUnits(draft), amount = peerMoneyPreview(draft.amount), shown = !hidden || seen;
  const plain = (n: number) => money(n, context?.currency || "ل.س"), m = (n: number) => (shown ? plain(n) : "••••");
  const mine = correction ? new Map(correction.items.map((i) => [i.product_id, i.qty])) : undefined, most = (x: PeerProduct) => Number(x.available) + (mine?.get(x.id) ?? 0);
  const go = (at: 0 | 1 | 2) => { setError(""); miss(false); setSearch(""); Keyboard.dismiss(); setStep((was) => ({ at, from: at > was.at ? "forward" : "back" })); };
  // Chosen on the product's own page: one of it is in the operation as soon as his stock is read.
  useEffect(() => {
    const id = wanted.current?.id;
    if (!id || cash || !context) return;
    const there = products.find((x) => x.id === id);
    if (there) { wanted.current = undefined; if (there.available > 0) queueMicrotask(() => { if (alive.current) setDraft((old) => (old.quantities[id] ? old : { ...old, quantities: { ...old.quantities, [id]: 1 } })); }); }
  }, [products, context, cash]);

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
      await finish(await api.peerDetails(pending.id));
    } catch (e) {
      if (alive.current) setError(noAnswer(e) ? "لم يصل جواب بعد. حاول حين يستقر الاتصال؛ لن تُنشأ عملية ثانية." : dealSaid(e));
      if (!noAnswer(e)) {
        try { const next = await api.peerDetails(pending.id); if (alive.current) setRecovery(next); } catch { /* The request still uses its original identity. */ }
      }
    } finally { inflight.current = false; setBusy(false); if (alive.current) setLocalBusy(false); }
  }
  async function submit() {
    if (inflight.current || readonly || !merged) return;
    let submission: PeerSubmission;
    try {
      submission = { id: draft.id, request: draft.request, revision: correction?.revision || 0, action: correction ? "correct" : "send", payload: { ...peerPayload(draft, merged, { correcting: !!correction }) } };
    } catch (e) { setError(dealSaid(e)); return; }
    inflight.current = true; setLocalBusy(true); setBusy(true); setError("");
    let committed = false;
    const source = initial?.repeat_source ? { repeat_source: initial.repeat_source } : {};
    try {
      // Freeze the exact request before sending it; network failure never creates a second identity.
      setPending(submission);
      await stablePersist.current({ schema: 1, owner, draft, pending: submission, ...source });
      if (!alive.current || (await client.auth.getSession()).data.session?.user.id !== owner) throw Error("تغيّر حساب الدخول قبل الإرسال.");
      await api.peerAction(submission.id, submission.request, submission.revision, submission.action, submission.payload);
      committed = true;
      await finish(await api.peerDetails(submission.id));
    } catch (e) {
      if (!alive.current) return;
      if (committed || noAnswer(e)) {
        try {
          await api.peerAction(submission.id, submission.request, submission.revision, submission.action, submission.payload);
          await finish(await api.peerDetails(submission.id));
        } catch { if (alive.current) setUncertain(true); }
      } else {
        setPending(undefined); setUncertain(false); setError(dealSaid(e));
        await stablePersist.current(correction ? null : { schema: 1, owner, draft, ...source }).catch(() => {});
      }
    } finally { inflight.current = false; setBusy(false); if (alive.current) setLocalBusy(false); }
  }

  // The captain he had chosen may no longer be one he can give: he chooses another.
  const { from } = step, at = step.at === 1 && !correction && !!context && !receiver ? 0 : step.at;
  const back = () => {
    if (inflight.current || busy) return true;
    if (uncertain) return;
    if (at > (correction ? 1 : 0)) { go(at === 2 ? 1 : 0); return true; }
    if (!correction && !untouched(draft)) toast.show({ title: "حُفظت المسودة", message: "تجدها أول «المناقلات».", meaning: "done" });
  };
  const onLeaf = uncertain || (at === 2 && !!merged) || (at === 1 && cash && !!context);
  useInner({ light: onLeaf, onBack: back });

  const title = correction ? `تصحيح ${cash ? "التحويل" : "المناقلة"} ${correction.transfer_no}` : cash ? "أعطِ كابتناً من عهدتك" : "أعطِ كابتناً منتجات", to = name ? `إلى ${name}` : undefined;
  const road = <Road icon={cash ? "cash" : "boxes"} from={{ name: "أنت", does: "تعطي" }} to={{ name: firstName(name || "الكابتن"), does: cash ? "يعدّه" : "يعدّها" }} />;
  const another = !correction && !busy ? (onLeaf ? <WordTool key="who" label="غيّر الكابتن" onPress={() => go(0)} /> : <LeafButton key="who" kind="text" size="small" label="غيّر الكابتن" onPress={() => go(0)} />) : undefined;
  const off = !!context && !context.enabled && !correction;
  const notes = (
    <>
      {readonly && <Note icon="info">أعد الاتصال لترسلها. مسودتك محفوظة على هذا الجهاز.</Note>}
      {off && <Note icon="lock" tone="warn" title="أوقفت الإدارة العمليات الجديدة">تستطيع متابعة عملياتك السابقة فقط.</Note>}
      {!!repeatSource && at < 2 && <Note icon="refresh" title="مسودة جديدة من مناقلة سابقة">راجع الكابتن والكميات والمتاح عندك اليوم. لم يُحجز شيء بعد.</Note>}
      {!!context?.warning && cash && <Note icon="unavailable" tone="warn">{context.warning}</Note>}
      {!!error && !!context && <Note testID="peer-error" alert icon="unavailable" tone="bad">{error}</Note>}
    </>
  );
  const page = () => {
    if (uncertain) return (
      <Unanswered title={title} sub={to} sentence={pending?.action === "correct" ? "انقطع الاتصال قبل أن يصل الجواب. التصحيح نفسه محفوظ، ولن يُسجَّل مرتين." : "انقطع الاتصال قبل أن يصل الجواب. العملية نفسها محفوظة، ولن تُنشأ ثانية."} number={pending?.id.slice(0, 8).toUpperCase()} error={error} busy={busy} readonly={readonly} onCheck={() => void verify()}
        recover={recovery ? { label: "افتح العملية كما هي عند الخادم", go: () => { settled.current = true; void stablePersist.current(null).then(() => reviewCurrent(recovery)).catch((e) => { settled.current = false; if (alive.current) setError(dealSaid(e)); }); } } : undefined}>
        {cash ? <Bill facts={[{ label: `تعطي ${name || "الكابتن"}`, value: m(amount), total: true }]} /> : <DealGoods items={Object.entries(draft.quantities).filter(([, n]) => n > 0).map(([id, n]) => ({ product_id: id, name: products.find((x) => x.id === id)?.name ?? "منتج", n }))} block={(x) => ({ figure: x.n, times: true })} />}
      </Unanswered>
    );
    if (at === 0) return (
      <CaptainPage testID="peer-composer" title={title} sub={cash ? "إلى من تعطي المبلغ؟" : "إلى من تعطيها؟"} label="ابحث عن اسم كابتن" next={cash ? "اكتب المبلغ" : "اختر المنتجات"} query={search} onQuery={setSearch}
        captains={found?.captains} chosen={draft.receiverId} readonly={readonly || off} saving={starring} error={context ? "" : error} onRetry={() => void load(search)} onChoose={(x) => { tick(); change({ receiverId: x.id }); }} onFavorite={(x) => void favorite(x)} onNext={() => { if (receiver) go(1); }}>{notes}</CaptainPage>
    );
    if (!context || !merged) return <PaperPage title={title} sub={to} testID="peer-composer"><PageScroll>{error && !reading ? <NotLoaded testID="peer-error" what={cash ? "عهدتك" : "المتاح عندك"} why={error} onRetry={() => void load()} /> : <GoodsSkeleton testID="peer-waiting" label="نحمّل المتاح عندك" />}</PageScroll></PaperPage>;
    if (at === 1 && cash) {
      const wrong = cashWrong(draft.amount, context, plain, !!correction), held = Number(context.cash.held), needsWhy = !!correction && !draft.note.trim(), ready = amount > 0 && !wrong && !needsWhy;
      return (
        <LeafPage ground testID="peer-composer" title={title} sub={to} tools={[another, hidden && <EyeTool key="eye" shown={shown} onPress={() => show(!shown)} />].filter(Boolean)}
          lead={<LeafSay top={road} label="المتاح للتحويل من عهدتك" figure={shown ? Number(context.cash.available).toLocaleString("en-US", { maximumFractionDigits: 2 }) : "••••"} unit={shown ? context.currency : undefined} sentence={held > 0 ? `من عهدتك ${m(Number(context.cash.balance))}، ومنها ${m(held)} محجوز لعمليات لم تنتهِ.` : "كل ما على عهدتك متاح."} />}
          foot={<LeafButton testID="peer-review" soft={!ready} disabled={readonly || off} label={wrong || !amount ? "اكتب المبلغ أولاً" : needsWhy ? "اكتب سبب التصحيح" : shown ? `راجع تحويل ${plain(amount)}` : "راجع التحويل"} onPress={() => { if (ready) go(2); else miss(true); }} />}>
          <View style={{ gap: 14 }}>
            {notes}
            <Field testID="peer-amount" name="مبلغ التحويل" label="كم تعطيه؟" figures unit={context.currency} value={draft.amount} onChangeText={(value) => change({ amount: value })} keyboardType="decimal-pad" maxLength={13} editable={!busy} placeholder="0"
              error={wrong || (missing && !amount ? "اكتب المبلغ الذي تعطيه" : undefined)} help={[context.max_amount != null && `الحد في المرة الواحدة ${plain(Number(context.max_amount))}`, context.daily_remaining != null && !correction && `بقي لك اليوم ${plain(Number(context.daily_remaining))}`].filter(Boolean).join("، و") || (correction && context.daily_limit != null ? "يُراجَع حد اليوم عند حفظ التصحيح" : undefined)} />
            <Field name={correction ? "سبب التصحيح" : "ملاحظة العملية"} label={correction ? "ما سبب التصحيح؟" : "ملاحظة له"} optional={!correction} multiline maxLength={500} editable={!busy} value={draft.note} onChangeText={(note) => change({ note })} error={missing && needsWhy ? "اكتب السبب ليعرف زميلك ما تغيّر" : undefined} />
          </View>
        </LeafPage>
      );
    }
    const chosen = products.filter((x) => (draft.quantities[x.id] || 0) > 0);
    if (at === 1) {
      const total = Number(found?.products_total || 0), items = products.map((x): Pick => ({ ...pictured(x.id), id: x.id, name: x.name, image: x.image ?? pictured(x.id)?.image, product: x })), locked = readonly || busy || off;
      const put = (id: string, n: number) => { const quantities = { ...draft.quantities }; if (n > 0) quantities[id] = n; else delete quantities[id]; change({ quantities }); };
      const onCode = async (code: string): Promise<ScanOutcome> => {
        const page = await api.stockPage({ barcode: code }, 0), id = page?.rows[0]?.product_id ?? page?.match?.id, called = page?.rows[0]?.name ?? page?.match?.name;
        let item = products.find((x) => x.id === id);
        if (id && called && !item) { const more = await api.peerContext("stock", called); if (alive.current) take(more); item = more.products.find((x) => x.id === id); }
        if (!item) return called ? { kind: "missing", title: "ليس في مستودعك", detail: `${called}. تعطي ما هو معك فقط.` } : { kind: "missing", title: "لا صنف بهذا الباركود", detail: "تأكد من الرقم، أو ابحث عن الصنف باسمه." };
        const n = draft.quantities[item.id] || 0;
        if (n >= most(item)) return { kind: "missing", title: most(item) ? `المتاح منه ${most(item)} فقط` : "لا متاح منه", detail: item.name };
        put(item.id, n + 1);
        return { kind: "added", title: "أُضيف " + item.name, detail: `صارت ${pieces(n + 1)}. امسح التالي` };
      };
      return (
        <GoodsPicker<Pick> testID="peer-composer" mine={!!repeatSource} title={title} sub={to} tools={another} searchLabel="ابحث عن منتج من مستودعك" noMatch="تعطي ما هو معك فقط. جرّب كلمة واحدة من الاسم." items={items} count={(id) => draft.quantities[id] ?? 0} onCount={(x, n) => put(x.id, Math.min(n, most(x.product)))} chosen={items.filter((x) => draft.quantities[x.id])}
          max={(x) => most(x.product)} onFull={(x, max) => (max ? `المتاح منه ${max} فقط` : "لا متاح منه الآن")} locked={locked} keyIDs={(id) => ({ more: `peer-plus-${id}`, fewer: `peer-minus-${id}` })} onSearch={setSearch} looking={reading}
          more={!search.trim() && total > products.length ? `هذه أول ${kinds(products.length)} من ${total}. ابحث بالاسم عن غيرها.` : undefined}
          bits={(x) => [most(x.product) > 0 ? `متاح ${most(x.product)}` : { text: "لا متاح", tone: "bad" }, Number(x.product.reserved) > 0 && `محجوز ${x.product.reserved}`]} scan={locked ? undefined : { title: "أضف إلى ما تعطيه", onCode }}
          before={<View style={{ gap: 10 }}>{notes}</View>}
          foot={<LeafButton testID="peer-review" soft={!units} disabled={readonly || off} label={units ? `راجع: ${kinds(chosen.length)}، ${pieces(units)}` : "اختر منتجاً واحداً على الأقل"} onPress={() => { if (!units) return; try { peerPayload(draft, merged, { correcting: !!correction }); go(2); } catch (e) { setError(dealSaid(e)); } }} />} />
      );
    }
    const needsWhy = !cash && !!correction && !draft.note.trim(), left = Number(context.cash.balance) - amount;
    return (
      <LeafPage ground testID="peer-composer" title={title} sub={to} tools={[another, cash && hidden && <EyeTool key="eye" shown={shown} onPress={() => show(!shown)} />].filter(Boolean)}
        lead={cash ? <LeafSay top={road} label={`تعطي ${name}`} figure={shown ? amount.toLocaleString("en-US", { maximumFractionDigits: 2 }) : "••••"} unit={shown ? context.currency : undefined} sentence="دون أجرة." /> : <LeafSay top={road} word={together(`تعطي ${name} ${piecesOf(units)}`, name)} />}
        foot={<LeafButton testID="peer-send" icon="msg" busy={busy} soft={needsWhy} disabled={readonly} label={busy ? "تُسجَّل العملية" : correction ? "احفظ التصحيح وأعد إرسالها" : `أرسل واحجز ${toName(name)}`} onPress={() => { if (needsWhy) miss(true); else void submit(); }} />}>
        <View style={{ gap: 14 }}>
          {!!error && <Note testID="peer-error" alert icon="unavailable" tone="bad" title="لم تُرسل العملية">{error}</Note>}
          {readonly && <Note icon="info">أعد الاتصال لترسلها. مسودتك محفوظة على هذا الجهاز.</Note>}
          {cash ? <Bill facts={[{ label: "عهدتك الآن", value: m(Number(context.cash.balance)) }, { label: "بعد أن يؤكد استلامه", value: m(left), total: true }]} />
            : <DealGoods items={chosen.map((x) => ({ ...x, product_id: x.id }))} block={(x) => ({ figure: draft.quantities[x.id], times: true })} bits={(x) => [`يبقى متاحاً لك ${Math.max(0, most(x) - draft.quantities[x.id])}`]} />}
          {cash ? !!draft.note.trim() && <Note icon="note" title={correction ? "سبب التصحيح" : "ملاحظتك له"}>{draft.note.trim()}</Note>
            : <Field name={correction ? "سبب التصحيح" : "ملاحظة العملية"} label={correction ? "ما سبب التصحيح؟" : "ملاحظة له"} optional={!correction} multiline maxLength={500} editable={!busy} value={draft.note} onChangeText={(note) => change({ note })} error={missing && needsWhy ? "اكتب السبب ليعرف زميلك ما تغيّر" : undefined} />}
          <Note icon="info" title="الإرسال يحجز فقط.">{cash ? `لا ينقص المبلغ من عهدتك حتى يعدّه ${name} ويؤكد.` : `لا تخرج القطع من مخزونك حتى يعدّها ${name} ويؤكد.`}</Note>
        </View>
      </LeafPage>
    );
  };
  return <PeerStage stageKey={uncertain ? "unknown" : at} direction={from} style={{ flex: 1 }}>{page()}</PeerStage>;
}
