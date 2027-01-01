// «طلبات القبض»: the marketers' cash that he pays from his custody. The list says whom, how much and where; each request is a page of its own,
// paid by holding the button, and leaves its receipt. A payment whose answer never came is kept on the phone, encrypted, and only asked about
// again: nothing here ever sends a payment by itself.
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AccessibilityInfo, View } from "react-native";
import { Hands, L, LeafButton, Note, PageScroll, PageTool, PaperPage, Row, Rows, Section, Strip, useLeaf } from "@naturecare/ui";
import type { Refresh } from "./motion";
import { outstandingPickups, rememberPickup } from "../services/pickupAttempts";
import { pickupAttempt, sameAttempt, type PickupAttempt } from "../domain/pickupReceipt";
import { api } from "../services/api";
import { type PickupPage, type PickupRow, type PickupState } from "../domain/operations34";
import { money } from "../domain/model";
import { toWhom } from "../domain/money-view";
import { withdrawalCheck } from "../domain/operations";
import type { Preferences } from "../domain/preferences";
import type { Withdrawal, WithdrawalBook, WithdrawalReceipt } from "../domain/types";
import { InnerPages } from "./InnerPages";
import { EyeTool, Failure, LinesLoading, RunButton, moment, useSay } from "./MoneyKit";
import { Empty } from "./primitives";
import { WithdrawalOffPage, WithdrawalPage, WithdrawalReceiptPage, WithdrawalTask, type Peer, type Stage } from "./WithdrawalPages";

const over = (w: { state: PickupState }) => w.state === "delivered" || w.state === "cancelled";
const still = () => {};
type Open = { id: string; no: number } | null;

export function WithdrawalsScreen({ scope, book, currency, prefs, readonly, busy, refresh, onStage, onCancel, onAssign, onDeliver, hideBalance, onToggleHidden, onLedger }: {
  scope: string; book: WithdrawalBook | undefined; currency: string; prefs: Preferences; readonly: boolean; busy: boolean; refresh?: Refresh;
  onStage: (w: Withdrawal, stage: Stage, note: string) => Promise<void>; onCancel: (w: Withdrawal, reason: string) => Promise<void>; onAssign: (w: Withdrawal, peer: Peer, note: string) => Promise<void>;
  onDeliver: (w: Withdrawal) => Promise<WithdrawalReceipt | void>; hideBalance: boolean; onToggleHidden?: () => void; /** What the payments did to his custody. */ onLedger?: () => void;
}) {
  const c = useLeaf(), say = useSay(currency, hideBalance), { m } = say;
  const [part, setPart] = useState<"waiting" | "done">("waiting"), [page, setPage] = useState<PickupPage | null | undefined>(undefined), [loading, setLoading] = useState(false), [error, setError] = useState(""), [open, setOpen] = useState<Open>(null);
  const [receipt, setReceipt] = useState<{ posted: WithdrawalReceipt; attempt: PickupAttempt } | null>(null), [attempts, setAttempts] = useState<PickupAttempt[] | null>(null), [recoveryError, setRecoveryError] = useState("");
  const [paying, setPaying] = useState(false), [refusal, setRefusal] = useState(""), [turn, setTurn] = useState(0);
  const read = useRef(0), flight = useRef(false);
  // Every request in one answer: the open ones first, then the ended, fifty at a time; an older server falls back to the book.
  const load = useCallback(async (from = 0) => {
    const n = ++read.current;
    setLoading(true); setError("");
    try {
      const p = await api.pickups("all", from);
      if (n !== read.current) return;
      setPage((was) => (from && was && p ? { ...p, rows: [...was.rows, ...p.rows.filter((x) => !was.rows.some((y) => y.id === x.id))] } : p ?? null));
    } catch (e) {
      if (n === read.current) setError((e as Error).message);
    } finally {
      if (n === read.current) setLoading(false);
    }
  }, []);
  useEffect(() => { if (!readonly) queueMicrotask(() => void load()); }, [load, readonly, book]);
  // Looked at again whenever a refresh or a reconnect brings a new book. A killed process leaves only an encrypted look-up of the receipt.
  // No effect ever submits a payment.
  const recover = useCallback(async (live: () => boolean) => {
    const pending = await outstandingPickups(scope);
    if (!live()) return;
    setAttempts(pending); setRecoveryError("");
    if (readonly) return;
    for (const attempt of pending) {
      const posted = await api.pickupReceipt(attempt).catch(() => null);
      if (!live()) return;
      if (posted) { setReceipt({ posted, attempt }); setRefusal(""); AccessibilityInfo.announceForAccessibility?.("الدفع مسجّل. لا تدفع مجدداً."); return; }
    }
  }, [scope, readonly]);
  const unread = useCallback(() => { setAttempts(null); setRecoveryError("تعذّرت قراءة المحاولات السابقة. لا تدفع مجدداً وراجع الإدارة."); }, []);
  useEffect(() => {
    if (busy || paying || receipt) return;
    let active = true;
    void Promise.resolve().then(() => recover(() => active)).catch(() => { if (active) unread(); });
    return () => { active = false; };
  }, [recover, unread, book, busy, paying, receipt, turn]);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const check = () => recover(() => alive.current).catch(() => { if (alive.current) unread(); });

  const dismiss = async (to?: Withdrawal) => {
    const shown = receipt;
    setOpen(to ? { id: to.id, no: to.request_no } : null); setReceipt(null); setRefusal("");
    if (!shown) return;
    try {
      await rememberPickup(scope, shown.attempt, true);
      setAttempts((old) => old?.filter((w) => w.id !== shown.attempt.id) ?? null);
    } catch {
      setRecoveryError("تعذّر حفظ إغلاق الإيصال. المبلغ مسجّل، لا تدفع مجدداً.");
    }
  };
  const fallback = useMemo<PickupPage | null>(() => {
    if (!book) return null;
    const rows = [...book.open.map((w) => ({ ...w, state: (w.stage || "new") as PickupState })),
      ...book.done.map((d) => ({ ...d, state: "delivered" as PickupState, requested_at: d.delivered_at, decided_at: d.delivered_at, stage: null }))] as PickupRow[];
    return { custody: book.custody, currency, counts: {}, total: rows.length, rows };
  }, [book, currency]);
  const view = page || fallback, custody = Number(view?.custody ?? book?.custody ?? 0), rows = view?.rows ?? [];
  const waiting = rows.filter((w) => !over(w)) as unknown as Withdrawal[], done = rows.filter(over);
  const lost = paying ? [] : attempts ?? [], unsure = (w: Withdrawal) => lost.some((a) => a.id === w.id), covered = (w: Withdrawal) => withdrawalCheck(w, custody).allowed || unsure(w);
  const ready = waiting.filter(covered), short = waiting.filter((w) => !covered(w));

  const deliver = async (w: Withdrawal) => {
    const attempt = pickupAttempt(w), previous = attempts?.find((a) => a.id === w.id);
    if (flight.current || !attempts || (previous && !sameAttempt(previous, attempt))) return;
    flight.current = true; setPaying(true); setRefusal("");
    if (!previous) setAttempts([...attempts, attempt]);
    try {
      const posted = await onDeliver(w);
      if (posted) { setReceipt({ posted, attempt }); AccessibilityInfo.announceForAccessibility?.(`سُجّل الدفع ${toWhom(w.name)}. نقصت عهدتك ${money(w.amount, currency)}`); void load(); }
    } catch (e) {
      setRefusal((e as Error).message);
    } finally {
      flight.current = false; setPaying(false);
    }
  };
  // What was written on a request is read again; a request that left him leaves its page.
  const wrote = async (work: Promise<void>, leaves: boolean) => { await work; if (leaves) setOpen(null); void load(); };

  const tools = <>{onToggleHidden && <EyeTool hidden={hideBalance} onPress={onToggleHidden} />}{onLedger && <PageTool testID="pickups-ledger" icon="receipt" label="حركاتها في العهدة" onPress={onLedger} />}</>;
  if (!book && page === null) return <PaperPage title="طلبات القبض" titleTestID="page-title"><PageScroll><Empty icon="payoutleft" title="طلبات القبض غير متاحة بعد" detail="تظهر هنا عندما تفعّلها الإدارة على الخادم." /></PageScroll></PaperPage>;

  const show = (w: { id: string; request_no: number }) => { setRefusal(""); setOpen({ id: w.id, no: w.request_no }); };
  const one = open && waiting.find((w) => w.id === open.id), ended = open && done.find((w) => w.id === open.id);
  const task = (w: Withdrawal) => <WithdrawalTask key={w.id} w={w} say={say} custody={custody} unsure={unsure(w)} onPress={() => show(w)} />;
  const next = (id?: string) => waiting.find((w) => w.id !== id && withdrawalCheck(w, custody).allowed && !unsure(w));
  const more = page && page.total > rows.length ? <LeafButton testID="pickup-more" kind="text" label="اعرض الأقدم" busy={loading} disabled={readonly} onPress={() => void load(rows.length)} /> : null;
  const leave = () => { if (receipt) void dismiss(); else { setRefusal(""); setOpen(null); } };
  return (
    <InnerPages id={receipt ? "receipt:" + receipt.attempt.id : open ? "one:" + open.id : "list"} depth={receipt || open ? 1 : 0} back={paying ? still : leave} backLabel="رجوع إلى طلبات القبض">
      {receipt ? (
        <WithdrawalReceiptPage r={receipt.posted} hidden={hideBalance} currency={currency} custody={custody} next={next(receipt.attempt.id)} onNext={(w) => void dismiss(w)} onBack={leave} />
      ) : one ? (
        <WithdrawalPage key={one.id + ":" + one.revision} w={one} custody={custody} attempt={attempts?.find((a) => a.id === one.id)} known={!!attempts} hidden={hideBalance} currency={currency} prefs={prefs} readonly={readonly} busy={busy && !paying} paying={paying} refusal={refusal || recoveryError}
          onDeliver={(w) => void deliver(w)} onCheck={async () => { await check(); setTurn((n) => n + 1); }}
          onStage={(w, stage, note) => wrote(onStage(w, stage, note), false)} onCancel={(w, reason) => wrote(onCancel(w, reason), true)} onAssign={(w, peer, note) => wrote(onAssign(w, peer, note), true)} />
      ) : ended && ended.state === "delivered" ? (
        <WithdrawalReceiptPage r={{ request_no: ended.request_no, name: ended.name, amount: ended.amount, fee: ended.fee, net: ended.net, custody_before: ended.custody_before, custody_after: ended.custody_after, delivered_at: ended.decided_at || ended.requested_at }}
          hidden={hideBalance} currency={currency} custody={custody} onNext={show} onBack={leave} />
      ) : open ? (
        <WithdrawalOffPage no={open.no} row={ended || undefined} onBack={leave} />
      ) : (
        <PaperPage testID="pickups-screen" title="طلبات القبض" titleTestID="page-title" sub="تدفع أنت، وتنقص عهدتك" tools={tools} refresh={refresh ? { ...refresh, onRefresh: () => { refresh.onRefresh(); void load(); } } : undefined}
          strip={<Strip testID="pickup-parts" label="طلبات القبض" value={part} onChange={setPart} items={[{ key: "waiting", label: "بانتظارك", count: waiting.length || undefined, testID: "pickup-filter-waiting" }, { key: "done", label: "المنتهية", testID: "pickup-filter-done" }]} />}>
          <PageScroll gap={0}>
            {!!recoveryError && <View style={{ marginBottom: 12 }}><Note icon="unavailable" tone="bad" alert testID="pickup-recovery">{recoveryError}</Note></View>}
            {!!error && <View style={{ marginBottom: 12 }}><Failure title="تعذّر تحديث الطلبات" onRetry={() => load()}>{error}</Failure></View>}
            {part === "waiting" && !!lost.length && !busy && (
              <View style={{ marginBottom: 12 }}><Note testID="pickup-review" icon="replyWait" tone="warn" alert title={`لا تدفع الطلب ${lost.map((w) => w.request_no).join("، ")} مرة ثانية`} action={<RunButton label="تحقّق من النتيجة" icon="refresh" kind="second" size="small" disabled={readonly} onPress={check} />}>لم تتأكد نتيجة الدفع. إن لم يظهر الإيصال بعد التحقق فراجع الإدارة.</Note></View>
            )}
            {!view ? (error ? null : <LinesLoading label="جارٍ تحميل طلبات القبض" count={3} />)
              : part === "done" ? (
                !done.length ? (loading ? <LinesLoading label="جارٍ تحميل الطلبات المنتهية" count={3} /> : <Empty icon="receipt" title="لم تدفع طلب قبض بعد" detail="يبقى هنا كل طلب دفعته أو أُلغي." />)
                  : <><Rows>{done.map((w) => {
                    const paid = w.state === "delivered", at = moment(w.decided_at || w.requested_at);
                    return <Row key={w.id} testID={"pickup-done-" + w.request_no} icon={paid ? "payoutleft" : "xc"} tone={paid ? "info" : "bad"} title={paid ? `دفعت ${toWhom(w.name)}` : w.name} numberOfLines={2} end={paid ? say.bare(w.net) : undefined} chevron={false} onPress={() => show(w)}
                      note={paid ? `${at}، نقصت عهدتك ${m(w.amount)}` : `ملغى${w.stage_note ? "، " + w.stage_note : ""}. لم تتغيّر عهدتك`} label={paid ? `طلب القبض ${w.request_no}، دفعت ${toWhom(w.name)} ${m(w.net)}، ${at}` : `طلب القبض ${w.request_no}، ${w.name}، ملغى${w.stage_note ? "، " + w.stage_note : ""}`} />;
                  })}</Rows>{more}</>
              ) : !waiting.length ? <Empty icon="payoutleft" title="لا طلبات قبض معك الآن" detail="يصلك هنا كل طلب تسنده الإدارة إليك، ومعه المبلغ والمنطقة." />
              : (
                <>
                  <Hands way="out" who="المسوّقة" style={{ marginBottom: 12 }} />
                  {ready.map(task)}
                  {!!short.length && <><Section title="عهدتك لا تكفيها بعد" tight={!ready.length} />{short.map(task)}</>}
                  {!done.length && more}
                  <L size={13} color={c.muted} style={{ marginTop: 12 }}>المبلغ الظاهر هو ما تدفعه بيدك. أجرتك مخصومة منه.</L>
                </>
              )}
          </PageScroll>
        </PaperPage>
      )}
    </InnerPages>
  );
}
