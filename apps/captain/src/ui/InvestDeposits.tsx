// «إيداعات المحفظة»: cash he takes from a marketer for her own wallet. The opposite of «طلبات القبض»: there cash leaves his custody and he earns
// a fee; here it enters his custody in full and he earns nothing, so the two never look alike: «استلم» and the wallet with an arrow going in,
// «ادفع» and the note that goes out, and the light side of the head is always where the cash is.
//
// One journey: the list, one deposit on a page of its own (what he counted, why it is less, what it does to his custody), the confirmation
// that he holds, and its receipt; or «لماذا لم تستلم؟», which moves nothing. Nothing looks received before the server answered with its receipt.
// An answer that never arrived is read again from the server's own lists: a receipt that is there is shown, otherwise the same call is sent again
// (the server keeps one receipt for a request). A request that was changed meanwhile (NC409) says what changed before he decides again.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Platform, View } from "react-native";
import * as Haptics from "expo-haptics";
import { Hands, L, LeafButton, Note, PageScroll, PageTool, PaperPage, Rows, Strip, useLeaf } from "@naturecare/ui";
import { api, AccessError, NetworkError, RefusalError } from "../services/api";
import { money } from "../domain/model";
import {
  confirmOutcome, declineOutcome, depositChanges, depositRefusal, depositWaiting, locateDeposit, openTotal, receiptOf,
  type DepositRefusal, type InvestDepositPage, type InvestDepositReceipt, type InvestDepositRow, type InvestDepositState,
} from "../domain/invest-deposits";
import type { Preferences } from "../domain/preferences";
import { DeclineWindow, DeclinedPage, DepositDone, DepositPage, DepositReceiptPage, DepositTask } from "./DepositPages";
import { InnerPages } from "./InnerPages";
import { Failure, LinesLoading, moment, useBackOnline, useSay } from "./MoneyKit";
import { Empty } from "./primitives";

const native = Platform.OS !== "web";
const still = () => {};
type Pages = { open?: InvestDepositPage | null; done?: InvestDepositPage | null };
type Meta = { custody: number; counts: { open: number; done: number } };
type Draft =
  | { action: "confirm"; task: InvestDepositRow; received: number; reason: string | null }
  | { action: "decline"; task: InvestDepositRow; reason: string };

export function InvestDepositsScreen({ book, currency, prefs, readonly, hideBalance, onLedger, onChanged, onBusy, onNotice }: {
  /** The waiting requests from the app's last snapshot: shown at once while the screen reads the list itself. */
  book?: InvestDepositPage; currency: string; prefs: Preferences; readonly: boolean; hideBalance: boolean;
  /** What the deposits did to his custody. */ onLedger?: () => void;
  /** The server's counts or custody changed (a receipt, a decline, a request cancelled or moved): the rest of the app
   *  (home card, badges, account) reads again. */
  onChanged?: () => void;
  /** True while a confirmation or a decline waits for the server: the app keeps him on this screen until it answers. */
  onBusy?: (busy: boolean) => void;
  /** The server answered after this screen was left (it should not happen; the app holds him here): the outcome is
   *  still told, in the app's general notice. */
  onNotice?: (text: string, error?: boolean) => void;
}) {
  const c = useLeaf(), say = useSay(currency, hideBalance), { m } = say;
  const [tab, setTab] = useState<InvestDepositState>("open"),
    [pages, setPages] = useState<Pages>(() => (book ? { open: book } : {})),
    [meta, setMeta] = useState<Meta | null>(() => (book ? { custody: book.custody, counts: book.counts } : null)),
    [loadError, setLoadError] = useState<{ message: string; network: boolean } | null>(null),
    [loadedAt, setLoadedAt] = useState(""), [pulling, setPulling] = useState(false), [more, setMore] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null), [snapshot, setSnapshot] = useState<InvestDepositRow | null>(null), [step, setStep] = useState<"review" | "decline">("review"),
    [amount, setAmount] = useState<string | null>(null), [reason, setReason] = useState(""), [why, setWhy] = useState(""), [busy, setBusy] = useState(false),
    [refusal, setRefusal] = useState<DepositRefusal | null>(null), [refusals, setRefusals] = useState(0), [changed, setChanged] = useState<string[]>([]),
    [receipt, setReceipt] = useState<InvestDepositReceipt | null>(null), [entered, setEntered] = useState<number | null>(null), [sent, setSent] = useState<number | null>(null), [declined, setDeclined] = useState<InvestDepositRow | null>(null);
  const late = useRef({ onChanged, onNotice, onBusy });
  useEffect(() => { late.current = { onChanged, onNotice, onBusy }; });
  useEffect(() => { late.current.onBusy?.(busy); }, [busy]);
  useEffect(() => () => { late.current.onBusy?.(false); }, []);
  const mounted = useRef(true), running = useRef(false), reads = useRef({ open: 0, done: 0 }), draft = useRef<Draft | null>(null);

  const load = useCallback(async (state: InvestDepositState, offset = 0): Promise<InvestDepositPage | null | undefined> => {
    const n = ++reads.current[state];
    try {
      const next = await api.investDeposits(state, offset);
      if (!mounted.current || n !== reads.current[state]) return next;
      setPages((old) => {
        const before = old[state];
        if (next && offset > 0 && before)
          return { ...old, [state]: { ...next, offset: 0, rows: [...before.rows, ...next.rows.filter((r) => !before.rows.some((b) => b.id === r.id))] } };
        return { ...old, [state]: next };
      });
      if (next) setMeta({ custody: next.custody, counts: next.counts });
      setLoadError(null);
      setLoadedAt(new Date().toISOString());
      return next;
    } catch (e) {
      if (mounted.current && n === reads.current[state]) setLoadError({ message: (e as Error).message, network: e instanceof NetworkError });
      return undefined;
    }
  }, []);
  useEffect(() => {
    mounted.current = true;
    void Promise.resolve().then(() => load("open"));
    return () => { mounted.current = false; };
  }, [load]);
  // Whatever this screen learns from the server (a receipt, a decline, a request cancelled or moved meanwhile) is told
  // to the rest of the app once, so the «اليوم» card, the badges and «حسابي» follow.
  const told = useRef(book ? `${book.counts.open}/${book.counts.done}/${book.custody}` : "");
  useEffect(() => {
    if (!meta) return;
    const key = `${meta.counts.open}/${meta.counts.done}/${meta.custody}`;
    if (key === told.current) return;
    told.current = key;
    onChanged?.();
  }, [meta, onChanged]);
  const changeTab = (next: InvestDepositState) => { if (next === tab) return; setTab(next); void load(next); };

  const unavailable = pages.open === null || pages.done === null, page = pages[tab], rows = page?.rows ?? [], first = page === undefined;
  // The page shows the request as it was read when he opened it; a change on the server meanwhile is told to him
  // (NC409) with what changed, never slipped under his finger.
  const current = openId && snapshot?.id === openId ? snapshot : undefined;
  useBackOnline(readonly, !!loadError && !openId, () => void load(tab));

  const signal = (kind: "success" | "error" | "note", words: string) => {
    if (prefs.haptics && native)
      void (kind === "note" ? Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
        : Haptics.notificationAsync(kind === "success" ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error)).catch(() => {});
    AccessibilityInfo.announceForAccessibility?.(words);
  };
  const refuse = (next: DepositRefusal, fields: string[] = []) => {
    setRefusal(next); setRefusals((n) => n + 1); setChanged(fields); signal("error", next.title);
    // A request that changed or is gone is looked at again on its own page, never in the window it was asked from.
    if (next.kind !== "network" && next.kind !== "other") setStep("review");
  };
  // A refusal he can answer by correcting what he wrote leaves once he writes.
  const edited = () => { if (refusal?.kind === "other") setRefusal(null); };
  const open = (task: InvestDepositRow) => {
    setSnapshot(task); setOpenId(task.id); setStep("review"); setAmount(null); setReason(""); setWhy(""); setRefusal(null); setChanged([]); setDeclined(null); setEntered(null);
    setReceipt(depositWaiting(task) ? null : receiptOf(task));
  };

  /** The server's outcome, put in the lists at once (its own figures), so nothing looks as if it did not happen even if
   *  the re-read that follows fails. The re-read replaces it. */
  const settle = (row: InvestDepositRow, custody?: number) => {
    setPages((old) => {
      const was = old.open?.rows.some((r) => r.id === row.id);
      const openPage = old.open && was ? { ...old.open, rows: old.open.rows.filter((r) => r.id !== row.id), total: Math.max(0, old.open.total - 1) } : old.open;
      const donePage = old.done && !old.done.rows.some((r) => r.id === row.id) ? { ...old.done, rows: [row, ...old.done.rows], total: old.done.total + 1 } : old.done;
      return { open: openPage, done: donePage };
    });
    setMeta((old) => old && { custody: custody ?? old.custody, counts: { open: Math.max(0, old.counts.open - 1), done: old.counts.done + 1 } });
  };
  const received = (r: InvestDepositReceipt, task: InvestDepositRow, reread: boolean, asked: number) => {
    setRefusal(null); setChanged([]); setReceipt(r); setEntered(Math.abs(r.received - asked) > 0.004 ? asked : null);
    settle({ ...task, status: "confirmed", status_label: "تم الاستلام", reversed: false, received: r.received, difference_reason: r.difference_reason,
      custody_before: r.custody_before, custody_after: r.custody_after, confirmed_at: r.confirmed_at }, r.custody_after);
    signal("success", `سُجّل الاستلام من ${r.name}. زادت عهدتك ${money(r.received, currency)}`);
    if (reread) { void load("open"); void load("done"); }
  };
  const notReceived = (row: InvestDepositRow, reread: boolean) => {
    setRefusal(null); setChanged([]); setDeclined(row); setStep("review");
    settle(row);
    signal("note", `سُجّل تعذّر استلام الإيداع ${row.reference}`);
    if (reread) { void load("open"); void load("done"); }
  };

  /** Sends a confirmation or a decline. A failure of any kind re-reads both lists first: the server's record decides
   *  what is shown (a receipt that was recorded although its reply was lost is a receipt). */
  const unsure = (task: InvestDepositRow) => `لم يتأكد تسجيل الإيداع ${task.reference}. افتح «إيداعات المحفظة» وتحقق منه قبل أي شيء آخر.`;
  /** The answer came after the screen was left: the rest of the app reads again and says what the server recorded. */
  const tellLate = (text: string, error = false) => { late.current.onChanged?.(); late.current.onNotice?.(text, error); };
  async function send(job: Draft) {
    if (running.current || readonly) return;
    running.current = true;
    draft.current = job;
    setSent(job.action === "confirm" ? job.received : null);
    setBusy(true);
    const task = job.task;
    try {
      let unreadable = false;
      try {
        if (job.action === "confirm") {
          const r = confirmOutcome(await api.confirmInvestDeposit(task.id, task.revision, job.received, job.reason));
          if (!mounted.current) { if (r) tellLate(`تم استلام الإيداع ${r.reference}: ${money(r.received, currency)}. زادت عهدتك بالمبلغ نفسه.`); else tellLate(unsure(task), true); return; }
          if (r) { received(r, task, true, job.received); return; }
        } else {
          const row = declineOutcome(await api.declineInvestDeposit(task.id, task.revision, job.reason));
          if (!mounted.current) { if (row) tellLate(`سُجّل تعذّر استلام الإيداع ${row.reference}. لم تتغيّر عهدتك.`); else tellLate(unsure(task), true); return; }
          if (row) { notReceived(row, true); return; }
        }
        // An answer that is not the contract's: nothing is assumed; the server's record is read instead.
        unreadable = true;
        throw new NetworkError("تعذّر الاتصال بالخادم");
      } catch (e) {
        const failure = { code: e instanceof RefusalError ? e.code : undefined, message: (e as Error).message, network: unreadable || e instanceof NetworkError, access: e instanceof AccessError };
        const [openNow, doneNow] = await Promise.all([load("open"), load("done")]);
        const now = locateDeposit(task.id, openNow, doneNow);
        const kept = job.action === "confirm" && now?.status === "confirmed" ? receiptOf(now) : null;
        if (!mounted.current) {
          if (kept) tellLate(`تم استلام الإيداع ${kept.reference}: ${money(kept.received, currency)}. زادت عهدتك بالمبلغ نفسه.`);
          else if (job.action === "decline" && now?.status === "declined") tellLate(`سُجّل تعذّر استلام الإيداع ${now.reference}. لم تتغيّر عهدتك.`);
          else tellLate(failure.network ? unsure(task) : `لم يُسجَّل الإيداع ${task.reference}: ${depositRefusal(failure, now, job.action).title}. افتح «إيداعات المحفظة».`, true);
          return;
        }
        if (kept) { received(kept, task, false, job.action === "confirm" ? job.received : kept.received); return; }
        if (job.action === "decline" && now?.status === "declined") { notReceived(now, false); return; }
        const next = depositRefusal(failure, now, job.action);
        let fields: string[] = [];
        if (next.kind === "stale" && now) {
          fields = depositChanges(task, now);
          setSnapshot(now);
          if (fields.includes("amount")) { setAmount(null); setReason(""); }
        }
        // Cancelled or already recorded: the page shows the request as the server has it now, not the form he filled.
        if (next.kind === "gone" && now) setSnapshot(now);
        refuse(next, fields);
      }
    } finally {
      running.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  /** «حدّث الطلب»: the request changed but could not be re-read then; read it now and say what it is. */
  async function recheck(task: InvestDepositRow) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    try {
      const [openNow, doneNow] = await Promise.all([load("open"), load("done")]);
      if (!mounted.current) return;
      const now = locateDeposit(task.id, openNow, doneNow);
      if (now === undefined) {
        // Still not readable: say so, in the same notice, instead of leaving the button looking as if it did nothing.
        if (refusal) refuse({ ...refusal, detail: openNow === undefined || doneNow === undefined
          ? "تعذّر تحديث الطلب الآن. تحقق من الاتصال ثم اضغط «حدّث الطلب» مرة أخرى؛ لا تستلم المبلغ قبل أن تراه محدَّثاً."
          : "لم نجد الطلب في أول صفحة من قوائمك. ارجع وابحث عنه في «المنتهية»؛ لا تستلم المبلغ قبل أن تراه." }, changed);
        return;
      }
      const fields = now && depositWaiting(now) ? depositChanges(task, now) : [];
      if (now && depositWaiting(now)) {
        setSnapshot(now);
        if (fields.includes("amount")) { setAmount(null); setReason(""); }
      } else if (now) setSnapshot(now);
      refuse(depositRefusal({ code: "NC409" }, now, draft.current?.action ?? "confirm"), fields);
    } finally {
      running.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  const close = () => {
    // Left without knowing whether the server recorded it: the lists are read again so the truth shows.
    if (refusal?.kind === "network") { void load("open"); void load("done"); }
    setOpenId(null); setSnapshot(null); setStep("review"); setRefusal(null); setChanged([]); setReceipt(null); setDeclined(null); setEntered(null);
    draft.current = null;
  };

  const refresh = { refreshing: pulling, onRefresh: () => { setPulling(true); void load(tab).finally(() => { if (mounted.current) setPulling(false); }); } };
  const tools = onLedger && !unavailable ? <PageTool testID="invest-ledger" icon="receipt" label="حركاتها في العهدة" onPress={onLedger} /> : undefined;
  const counts = meta?.counts, custody = meta?.custody ?? 0, total = openTotal(pages.open), next = pages.open?.rows.find((r) => r.id !== openId && depositWaiting(r));
  return (
    <View style={{ flex: 1 }} testID="invest-deposits-screen">
      <InnerPages id={receipt ? "receipt:" + receipt.id : declined ? "declined:" + declined.id : current ? "one:" + current.id : "list"} depth={current ? 1 : 0} back={busy ? still : close} backLabel="رجوع إلى إيداعات المحفظة">
        {current && receipt ? <DepositReceiptPage r={receipt} entered={entered} hidden={hideBalance} currency={currency} next={next} onNext={open} onBack={close} />
          : current && declined ? <DeclinedPage row={declined} onBack={close} />
          : current ? (
            <DepositPage key={current.id + ":" + current.revision + ":" + current.amount} task={current} custody={custody} hidden={hideBalance} currency={currency} prefs={prefs} readonly={readonly} busy={busy && step === "review"} amount={amount} reason={reason}
              refusal={step === "decline" ? null : refusal} refusalKey={refusals} changed={changed} sent={sent}
              onAmount={(text) => { setAmount(text); edited(); }} onReason={(text) => { setReason(text); edited(); }} onConfirm={(value, note) => void send({ action: "confirm", task: current, received: value, reason: note })}
              onDecline={() => { setRefusal(null); setStep("decline"); }} onResend={() => { if (draft.current) void send(draft.current); }} onReviewed={() => setRefusal(null)} onRecheck={() => void recheck(current)} onBack={close} />
          ) : (
            <PaperPage title="إيداعات المحفظة" titleTestID="page-title" sub="تستلم أنت، وتزيد عهدتك" tools={tools} refresh={refresh}
              strip={unavailable ? undefined : <Strip testID="invest-parts" label="إيداعات المحفظة" value={tab} onChange={changeTab} items={[{ key: "open", label: "بانتظارك", count: counts?.open || undefined, testID: "invest-tab-open" }, { key: "done", label: "المنتهية", testID: "invest-tab-done" }]} />}>
              <PageScroll gap={0}>
                {readonly && !unavailable && !first && <View style={{ marginBottom: 12 }}><Note testID="invest-readonly" icon="unavailable" tone="warn" title="أنت دون اتصال">تبقى آخر الإيداعات المحمّلة ظاهرة، ويحتاج تأكيد الاستلام إلى اتصال.</Note></View>}
                {!!loadError && !(readonly && loadError.network) && !first && !unavailable && <View style={{ marginBottom: 12 }}><Failure testID="invest-refresh-error" title={loadError.network ? "لا اتصال، لم تُحدَّث" : "تعذّر التحديث"} onRetry={() => load(tab)}>{loadedAt ? `آخر تحديث ${moment(loadedAt)}` : loadError.message}</Failure></View>}
                {unavailable ? <Empty testID="invest-unavailable" icon="walletin" title="إيداعات المحفظة غير متاحة بعد" detail="يظهر هذا القسم عندما تفعّل الإدارة استلام الإيداعات عبر الكابتن." />
                  : first && loadError ? <Failure testID="invest-load-error" title={loadError.network ? "أنت غير متصل بالإنترنت" : "تعذّر تحميل إيداعات المحفظة"} onRetry={() => load(tab)}>{loadError.network ? "تظهر الإيداعات المسندة إليك بعد عودة الاتصال. لم يتغيّر شيء." : loadError.message || "حاول مرة أخرى بعد قليل."}</Failure>
                  : first ? <LinesLoading testID="invest-loading" label="جارٍ تحميل إيداعات المحفظة" count={3} />
                  : !rows.length ? (tab === "open"
                    ? <Empty testID="invest-empty" icon="walletin" title="لا إيداعات بانتظارك الآن" detail="عندما تطلب مسوّقة من منطقتك إيداع مبلغ في محفظتها يصلك هنا مع إشعار." />
                    : <Empty testID="invest-empty" icon="receipt" title="لا إيداعات منتهية بعد" detail="يبقى هنا كل إيداع استلمته مع إيصاله وأثره في عهدتك." />)
                  : tab === "open" ? <><Hands way="in" who="المسوّقة" style={{ marginBottom: 12 }} />{rows.map((row) => <DepositTask key={row.id} row={row} say={say} contacts={prefs.cardContacts} onPress={() => open(row)} />)}</>
                  : <Rows>{rows.map((row) => <DepositDone key={row.id} row={row} say={say} onPress={() => open(row)} />)}</Rows>}
                {!!page && page.rows.length < page.total && <LeafButton testID="invest-more" kind="text" label="اعرض المزيد" busy={more} disabled={readonly} onPress={() => { setMore(true); void load(tab, page.rows.length).finally(() => { if (mounted.current) setMore(false); }); }} />}
                {tab === "open" && !!rows.length && <L testID="invest-status" size={13} color={c.muted} style={{ marginTop: 12 }}>{`${total != null && rows.length > 1 ? `مجموع ما تستلمه ${m(total)}. ` : ""}تستلم المبلغ نقداً لمحفظتها. لا أجرة لك من الإيداع، ولا خصم منها.`}</L>}
              </PageScroll>
            </PaperPage>
          )}
      </InnerPages>
      {step === "decline" && !!current && !receipt && !declined && (
        <DeclineWindow task={current} readonly={readonly} busy={busy} why={why} onWhy={(text) => { setWhy(text); edited(); }} refusal={refusal} onDecline={(note) => void send({ action: "decline", task: current, reason: note })}
          onResend={() => { if (draft.current) void send(draft.current); }} onClose={() => { setStep("review"); if (refusal?.kind === "other") setRefusal(null); }} />
      )}
    </View>
  );
}
