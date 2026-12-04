// «إيداعات المحفظة»: cash the captain collects for a requester's wallet (server contract, section 4). The opposite of a
// pickup request («طلب قبض»): there cash leaves his custody to a marketer and he earns a fee; here cash ENTERS his
// custody, in full, with no fee. So the two never look alike: the mark is a wallet with an arrow going in (never the
// banknote), the meaning is «received» in the info and success colours (never the gold cash chip or the red «−»), the
// action says «استلام» (never «تسليم»), and the custody counter goes up with a green «+».
//
// One journey: the list (waiting / finished, with the server's counts), a card per request (number, who, where, how
// much, call and WhatsApp), its details in a sheet, the amount he actually received (the requested amount by default; a
// difference must be explained and is shown in words), and the receipt confirmed with his own confirm gesture (hold 2/3/5
// seconds, swipe, or a tap; the accessibility action with TalkBack). Nothing looks received before the server answered
// with its receipt: then the sheet becomes the receipt ticket, and when he closes it the card leaves the list, its
// amount flies to the custody counter, and the counter rolls up to the server's `custody_after` under a green «+amount».
// He can also record «تعذّر الاستلام» with a reason; that changes no money. A reply that never arrived is re-read from
// the server: if the receipt is there it is shown, otherwise the same call is sent again (the server keeps one receipt
// per request). A request the console changed meanwhile (NC409) is reloaded and shows what changed before he decides again.
//
// Motion (docs/investment/logs/captain-motion.ar.md): timings from the kit's tokens; everything but the list's
// exit/reflow is core Animated on transform and opacity, and all of it lands at once with reduced motion.
import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { AccessibilityInfo, Animated, AppState, BackHandler, Easing, Linking, Platform, Pressable, ScrollView, Share, TextInput, View, useWindowDimensions } from "react-native";
import Reanimated, { FadeOut, LinearTransition, ReduceMotion } from "react-native-reanimated";
import * as Haptics from "expo-haptics";
import { duration, ease } from "@naturecare/ui";
import { Button, Empty, Icon, RollingNumber, SegmentTabs, Sheet, StatusBadge, Text, toneColors, UiContext, useMotion, useTheme, type Tone } from "./primitives";
import { HoldToConfirm } from "./DeliveryConfirm";
import { PullRefresh, Stagger } from "./motion";
import { ListLoading } from "./Loading";
import { CustodyFab } from "./Odometer";
import { useAnimatedValue } from "./animation";
import { EASE_IN_OUT, EASE_OUT } from "./easing";
import { api, AccessError, NetworkError, RefusalError } from "../services/api";
import { date, money, phone } from "../domain/model";
import {
  amountText, confirmOutcome, custodyChange, declineCheck, declineOutcome, declineReasons, depositChanges, depositFieldNames, depositLook, depositRefusal,
  depositReversed, depositTabs, depositWaiting, differenceWords, locateDeposit, openTotal, parseAmount, receiptOf, receiptShareText, receivedCheck,
  type DepositRefusal, type InvestDepositPage, type InvestDepositReceipt, type InvestDepositRow, type InvestDepositState,
} from "../domain/invest-deposits";
import type { Preferences } from "../domain/preferences";

const native = Platform.OS !== "web";
const NBSP = "\u00A0";
// References and signed amounts keep their own direction inside an Arabic line («NC-DEP-31», «+200,000 ل.س»).
const iso = (text: string) => "\u2068" + text + "\u2069";
const plus = (text: string) => "\u200e+" + text;
const grouped = (n: number) => Number(n).toLocaleString("en-US", { maximumFractionDigits: 2 });
const clock = (at: string) => {
  const d = new Date(at);
  return Number.isFinite(d.getTime()) ? d.toLocaleTimeString("ar-SY-u-nu-latn", { hour: "numeric", minute: "2-digit" }) : "";
};
// A finished card leaves the list: it fades over the kit's exit beat while the cards under it close the gap together.
const leave = FadeOut.duration(duration.exit).easing(EASE_OUT).reduceMotion(ReduceMotion.Never);
const glide = LinearTransition.duration(duration.exit).easing(EASE_IN_OUT).reduceMotion(ReduceMotion.Never);
/** The amount's flight from its card to the custody counter: an arrival (280) plus a screen beat (320). */
const FLIGHT = duration.enter + duration.screen;

type Pages = { open?: InvestDepositPage | null; done?: InvestDepositPage | null };
type Meta = { custody: number; counts: { open: number; done: number } };
type Draft =
  | { action: "confirm"; task: InvestDepositRow; received: number; reason: string | null }
  | { action: "decline"; task: InvestDepositRow; reason: string };
type Measurable = { measureInWindow: (done: (x: number, y: number, width: number, height: number) => void) => void };

/** Content that appears inside a steady frame: opacity only, the kit's exit beat (200 ms), ease-out. Remount (key) to
 *  replay. With `rise` it also settles 8 points up into place (an empty or failed list arriving). */
function FadeIn({ children, testID, rise = false }: { children: React.ReactNode; testID?: string; rise?: boolean }) {
  const motion = useMotion();
  const v = useAnimatedValue(motion ? 0 : 1);
  useEffect(() => {
    if (!motion) return;
    const a = Animated.timing(v, { toValue: 1, duration: rise ? duration.enter : duration.exit, easing: ease.out, useNativeDriver: native });
    a.start();
    return () => a.stop();
  }, [motion, v, rise]);
  return (
    <Animated.View testID={testID} style={{ opacity: v, transform: rise ? [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }] : [] }}>
      {children}
    </Animated.View>
  );
}

/** A filter change swaps the whole list: it fades in over 160 ms so it does not jump. Nothing moves. */
function SwapFade({ play, children }: { play: boolean; children: React.ReactNode }) {
  const v = useAnimatedValue(play ? 0 : 1);
  useEffect(() => {
    if (!play) return;
    const a = Animated.timing(v, { toValue: 1, duration: 160, easing: ease.out, useNativeDriver: native });
    a.start();
    return () => a.stop();
  }, [play, v]);
  return <Animated.View style={{ opacity: v, gap: 12 }}>{children}</Animated.View>;
}

/** A card dips to 98% under the finger (the kit's press beat) and comes back on release. */
function usePress() {
  const motion = useMotion();
  const scale = useAnimatedValue(1);
  const to = (value: number, ms: number) => Animated.timing(scale, { toValue: value, duration: ms, easing: ease.out, useNativeDriver: native }).start();
  // With reduced motion nothing scales: the pressed card dims instead, so a touch is still answered.
  return { scale, dim: (pressed: boolean) => (!motion && pressed ? 0.7 : 1), onPressIn: () => { if (motion) to(0.98, duration.press); }, onPressOut: () => to(1, duration.feedback) };
}

/** True while the app is in front: a waiting loop never runs behind a locked screen or another app. */
function useAppActive() {
  const [active, setActive] = useState(AppState.currentState !== "background" && AppState.currentState !== "inactive");
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => setActive(state === "active"));
    return () => sub.remove();
  }, []);
  return active;
}

/** A committing button that waits in place (no spinner): while the server is asked its label says what is being
 *  recorded and a soft band crosses it from right to left, the reading direction, once per 1400 ms. The band stops the
 *  moment the answer arrives, when the app leaves the front, and never runs with reduced motion (the label alone waits). */
function WaitButton({ label, waitLabel, icon, busy, disabled = false, color, testID, onPress }: {
  label: string; waitLabel: string; icon: string; busy: boolean; disabled?: boolean; color?: string; testID?: string; onPress: () => void;
}) {
  const { colors, s } = useTheme();
  const motion = useMotion();
  const active = useAppActive();
  const sweep = useAnimatedValue(0);
  const [width, setWidth] = useState(0);
  const run = busy && motion && active && width > 0;
  useEffect(() => {
    if (!run) { sweep.setValue(0); return; }
    const loop = Animated.loop(Animated.timing(sweep, { toValue: 1, duration: duration.brand, easing: Easing.linear, useNativeDriver: native }));
    loop.start();
    return () => { loop.stop(); sweep.setValue(0); };
  }, [run, sweep]);
  const off = disabled || busy;
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={busy ? waitLabel : label} accessibilityState={{ disabled: off, busy }} disabled={off}
      onPress={onPress} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={({ pressed }) => [s.button, { backgroundColor: color ?? colors.action, overflow: "hidden", opacity: disabled && !busy ? 0.45 : pressed ? 0.85 : 1 }]}>
      {run && (
        <Animated.View testID="invest-wait-band" pointerEvents="none" style={{ position: "absolute", top: 0, bottom: 0, left: 0, width: width * 0.35, backgroundColor: "rgba(255,255,255,.22)",
          transform: [{ translateX: sweep.interpolate({ inputRange: [0, 1], outputRange: [width, -width * 0.35] }) }] }} />
      )}
      <View style={{ flexShrink: 0 }}><Icon name={busy ? "hourglass" : icon} size={20} color="#fff" /></View>
      <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} style={[s.buttonText, { color: "#fff" }]}>{busy ? waitLabel : label}</Text>
    </Pressable>
  );
}

/** The section's mark: a wallet with an arrow going in (cash received), on the tint of the request's state. */
function DepositMark({ size, tone = "info", icon = "walletin" }: { size: number; tone?: Tone; icon?: string }) {
  const { colors } = useTheme();
  const t = toneColors(colors, tone);
  return (
    <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden
      style={{ width: size, height: size, borderRadius: Math.round(size * 0.3), backgroundColor: t.fill, alignItems: "center", justifyContent: "center" }}>
      <Icon name={icon} size={Math.round(size * 0.5)} color={t.ink} />
    </View>
  );
}

export function InvestDepositsScreen({ book, currency, prefs, readonly, hideBalance, backLabel = "رجوع إلى حسابي", onBack, onOpenAccount, onChanged, onBusy, onNotice }: {
  /** The waiting requests from the app's last snapshot: shown at once while the screen reads the list itself. */
  book?: InvestDepositPage;
  currency: string;
  prefs: Preferences;
  readonly: boolean;
  hideBalance: boolean;
  backLabel?: string;
  onBack?: () => void;
  onOpenAccount?: () => void;
  /** The server's counts or custody changed (a receipt, a decline, a request cancelled or moved): the rest of the app
   *  (home card, badges, account) reads again. */
  onChanged?: () => void;
  /** True while a confirmation or a decline waits for the server: the app keeps him on this screen until it answers. */
  onBusy?: (busy: boolean) => void;
  /** The server answered after this screen was left (it should not happen; the app holds him here): the outcome is
   *  still told, in the app's general notice. */
  onNotice?: (text: string, error?: boolean) => void;
}) {
  const { colors, s } = useTheme();
  const motion = useMotion();
  const [tab, setTab] = useState<InvestDepositState>("open"),
    [pages, setPages] = useState<Pages>(() => (book ? { open: book } : {})),
    [meta, setMeta] = useState<Meta | null>(() => (book ? { custody: book.custody, counts: book.counts } : null)),
    [loadError, setLoadError] = useState<{ message: string; network: boolean } | null>(null),
    [loadedAt, setLoadedAt] = useState(""),
    [refreshing, setRefreshing] = useState(false),
    [pulling, setPulling] = useState(false),
    [more, setMore] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null),
    [snapshot, setSnapshot] = useState<InvestDepositRow | null>(null),
    // The card stays in its place behind the sheet, whatever a re-read says, until the sheet closes: then it leaves.
    [held, setHeld] = useState<{ row: InvestDepositRow; index: number } | null>(null),
    [step, setStep] = useState<"review" | "decline">("review"),
    [amount, setAmount] = useState(""),
    [reason, setReason] = useState(""),
    [why, setWhy] = useState(""),
    [busy, setBusy] = useState(false),
    [refusal, setRefusal] = useState<DepositRefusal | null>(null),
    [refusals, setRefusals] = useState(0),
    [changed, setChanged] = useState<string[]>([]),
    [receipt, setReceipt] = useState<InvestDepositReceipt | null>(null),
    [fresh, setFresh] = useState(false),
    // What he had just entered, when the server answered with a receipt it already kept for another amount.
    [entered, setEntered] = useState<number | null>(null),
    // The amount of the confirmation in flight (what a resend sends again).
    [sent, setSent] = useState<number | null>(null),
    [declined, setDeclined] = useState<InvestDepositRow | null>(null);
  // The custody counter: frozen on the receipt's «before» until the amount lands on it, then the server's figure.
  const [shown, setShown] = useState<number | null>(null),
    [gain, setGain] = useState<{ id: number; amount: number; landed?: boolean } | null>(null),
    [flyer, setFlyer] = useState<{ amount: number; from: { x: number; y: number }; to: { x: number; y: number } } | null>(null),
    // The last card left the list while its amount flies: its room is kept until the flight ends, then closes.
    [spacer, setSpacer] = useState<number | null>(null);
  const fly = useAnimatedValue(0), room = useAnimatedValue(1);
  const fabNode = useRef<Measurable | null>(null);
  const [heights] = useState(() => new Map<string, number>());
  const late = useRef({ onChanged, onNotice, onBusy });
  useEffect(() => { late.current = { onChanged, onNotice, onBusy }; });
  useEffect(() => { late.current.onBusy?.(busy); }, [busy]);
  useEffect(() => () => { late.current.onBusy?.(false); }, []);
  const mounted = useRef(true), running = useRef(false), reads = useRef({ open: 0, done: 0 });
  const draft = useRef<Draft | null>(null);
  const closeSheet = useRef<(() => void) | null>(null);
  const root = useRef<React.ElementRef<typeof View>>(null);
  // Where each waiting card draws its amount (the start of the flight): one stable registry, filled by the cards.
  const [amounts] = useState(() => new Map<string, Measurable>());
  const m = useCallback((n: number) => (hideBalance ? "••••" : money(n, currency)), [hideBalance, currency]);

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
  const refresh = useCallback(async () => {
    setRefreshing(true);
    try { await load(tab); } finally { if (mounted.current) setRefreshing(false); }
  }, [load, tab]);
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
  const changeTab = (next: InvestDepositState) => {
    if (next === tab) return;
    setTab(next);
    void load(next);
  };

  const unavailable = pages.open === null || pages.done === null;
  const page = pages[tab];
  const rows = useMemo(() => {
    const list = [...(page?.rows ?? [])];
    if (tab === "open" && held && !list.some((r) => r.id === held.row.id)) list.splice(Math.min(held.index, list.length), 0, held.row);
    return list;
  }, [page, tab, held]);
  // The sheet shows the request as it was read when he opened it; a change on the server meanwhile is told to him
  // (NC409) with what changed, never slipped under his finger.
  const current = openId && snapshot?.id === openId ? snapshot : undefined;
  const total = openTotal(pages.open);

  const signal = (kind: "success" | "error" | "note", words: string) => {
    if (prefs.haptics && native)
      void (kind === "note" ? Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
        : Haptics.notificationAsync(kind === "success" ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error)).catch(() => {});
    AccessibilityInfo.announceForAccessibility?.(words);
  };
  const refuse = (next: DepositRefusal, fields: string[] = []) => {
    setRefusal(next); setRefusals((n) => n + 1); setChanged(fields); signal("error", next.title);
    // A request that changed or is gone is looked at again from its details, never from the decline step.
    if (next.kind !== "network" && next.kind !== "other") setStep("review");
  };
  // A refusal he can answer by correcting what he typed leaves once he types: the hint under it speaks again.
  const edited = () => { if (refusal?.kind === "other") setRefusal(null); };
  const open = (task: InvestDepositRow, index: number) => {
    setSnapshot(task); setOpenId(task.id); setHeld(depositWaiting(task) ? { row: task, index } : null);
    setStep("review"); setAmount(grouped(Number(amountText(task.amount)))); setReason(""); setWhy("");
    setRefusal(null); setChanged([]); setDeclined(null);
    const done = depositWaiting(task) ? null : receiptOf(task);
    setReceipt(done); setFresh(false); setEntered(null);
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
  const received = (r: InvestDepositReceipt, task: InvestDepositRow, reread: boolean, sent: number) => {
    setRefusal(null); setChanged([]); setReceipt(r); setFresh(true); setShown(r.custody_before);
    setEntered(Math.abs(r.received - sent) > 0.004 ? sent : null);
    settle({ ...task, status: "confirmed", status_label: "تم الاستلام", reversed: false, received: r.received, difference_reason: r.difference_reason,
      custody_before: r.custody_before, custody_after: r.custody_after, confirmed_at: r.confirmed_at }, r.custody_after);
    signal("success", `تم استلام الإيداع ${r.reference}، ${money(r.received, currency)}`);
    if (reread) { void load("open"); void load("done"); }
  };
  const notReceived = (row: InvestDepositRow, reread: boolean) => {
    setRefusal(null); setChanged([]); setDeclined(row);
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
          if (fields.includes("amount")) { setAmount(grouped(Number(amountText(now.amount)))); setReason(""); }
        }
        // Cancelled or already recorded: the sheet shows the request as the server has it now, not the form he filled.
        if (next.kind === "gone" && now) setSnapshot(now);
        refuse(next, fields);
      }
    } finally {
      running.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  /** «تحديث الطلب»: the request changed but could not be re-read then; read it now and say what it is. */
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
          ? "تعذّر تحديث الطلب الآن. تحقق من الاتصال ثم اضغط «تحديث الطلب» مرة أخرى؛ لا تستلم المبلغ قبل أن تراه محدَّثاً."
          : "لم نجد الطلب في أول صفحة من قوائمك. أغلق هذه النافذة وابحث عنه في «المنتهية»؛ لا تستلم المبلغ قبل أن تراه." }, changed);
        return;
      }
      const fields = now && depositWaiting(now) ? depositChanges(task, now) : [];
      if (now && depositWaiting(now)) {
        setSnapshot(now);
        if (fields.includes("amount")) { setAmount(grouped(Number(amountText(now.amount)))); setReason(""); }
      } else if (now) setSnapshot(now);
      refuse(depositRefusal({ code: "NC409" }, now, draft.current?.action ?? "confirm"), fields);
    } finally {
      running.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  /** The sheet has closed. A receipt recorded in this visit is then played out on the list: the card leaves, its amount
   *  flies to the custody counter, and the counter rolls up to the server's figure under «+amount». */
  const closed = () => {
    const done = fresh ? receipt : null, id = openId, unknown = refusal?.kind === "network";
    setOpenId(null); setSnapshot(null); setStep("review"); setRefusal(null); setChanged([]);
    setReceipt(null); setFresh(false); setDeclined(null);
    draft.current = null;
    // Closed without knowing whether the server recorded it: the lists are read again so the truth shows.
    if (unknown) { void load("open"); void load("done"); }
    if (!done || !id) { setHeld(null); return; }
    const delta = custodyChange(done).delta;
    const land = (landed: boolean) => {
      if (!mounted.current) return;
      setFlyer(null); setShown(null);
      if (delta > 0) setGain({ id: Date.now(), amount: delta, landed });
      // The room the last card left closes only now, so the list never jumps under the flying amount.
      if (!motion) { setSpacer(null); return; }
      Animated.timing(room, { toValue: 0, duration: duration.exit, easing: ease.inOut, useNativeDriver: false }).start(() => { if (mounted.current) setSpacer(null); });
    };
    const from = amounts.get(id), frame = root.current as unknown as Measurable | null, counter = fabNode.current;
    if (!motion || !from || !frame || !counter || delta <= 0) { setHeld(null); land(false); return; }
    // Everything is measured now, at the moment of the flight (the counter's place read during the screen's entrance
    // would be off by that entrance's travel).
    frame.measureInWindow((rx, ry, _rw, rh) => {
      counter.measureInWindow((fx, fy) => {
        from.measureInWindow((x, y, width, height) => {
          if (!mounted.current) return;
          const last = rows.length > 0 && rows[rows.length - 1].id === id;
          if (last && heights.has(id)) { room.setValue(1); setSpacer(heights.get(id) ?? 0); }
          setHeld(null);
          if (!width) { land(false); return; }
          // From the card's amount to where «+amount» rests above the counter: both are placed by their bottom edge
          // (the counter draws its chip 8 points above itself, 6 in from its left), whatever the text size.
          setFlyer({ amount: delta, from: { x: x - rx, y: y + height - ry - rh }, to: { x: fx - rx + 6, y: fy - 8 - ry - rh } });
          fly.setValue(0);
          Animated.timing(fly, { toValue: 1, duration: FLIGHT, easing: ease.inOut, useNativeDriver: native }).start(({ finished }) => land(finished));
        });
      });
    });
  };

  const first = page === undefined;
  const counts = meta?.counts ?? null;
  const custody = shown ?? meta?.custody ?? 0;
  const status = counts
    // One fact per line: the finished count lives on its tab, so nothing here is cut on a narrow phone.
    ? (total != null && counts.open > 0 ? `المطلوب استلامه\n${money(total, currency)}` : counts.open > 0 ? "اسحب للأسفل أو اضغط «تحديث»" : "لا نقد بانتظار استلامك")
    : "جارٍ جلب الإيداعات…";
  return (
    <View ref={root} collapsable={false} style={{ flex: 1 }} testID="invest-deposits-screen">
      {/* Only a pull holds the list down under the refresh indicator; the band's button turns its own arrows instead. */}
      <View style={{ flex: 1 }} importantForAccessibility={openId ? "no-hide-descendants" : "auto"} accessibilityElementsHidden={!!openId}>
      <PullRefresh refreshing={pulling} onRefresh={() => { setPulling(true); void refresh().finally(() => { if (mounted.current) setPulling(false); }); }}>
        <ScrollView contentContainerStyle={[s.content, { gap: 14, paddingBottom: 104 }]} keyboardShouldPersistTaps="handled">
          <View style={[s.row, { gap: 10, alignItems: "flex-start" }]}>
            {!!onBack && (
              <Pressable testID="invest-back" accessibilityRole="button" accessibilityLabel={backLabel} onPress={onBack} style={s.iconButton} hitSlop={4}>
                <Icon name="back" size={20} color={colors.text} />
              </Pressable>
            )}
            <View style={{ flex: 1, minWidth: 0, paddingTop: 4 }}>
              <Text accessibilityRole="header" numberOfLines={2} style={{ fontSize: 22, lineHeight: 34, fontWeight: "700" }}>إيداعات المحفظة</Text>
            </View>
          </View>
          <Text style={[s.muted, { marginTop: -8 }]}>نقد تستلمه من صاحبة الطلب ليُضاف إلى محفظتها، فتزيد عهدتك للشركة بالمبلغ نفسه.</Text>

          {!unavailable && !(first && loadError && !meta) && (
            <Summary counts={counts} status={status} refreshing={refreshing} disabled={busy}
              failure={loadError && meta && !first ? { network: loadError.network, at: loadedAt } : null} onRefresh={() => void refresh()} />
          )}

          {readonly && !unavailable && (
            <View testID="invest-readonly" style={[s.notice, { flexDirection: "row-reverse", alignItems: "flex-start", gap: 8 }]}>
              <Icon name="info" size={18} color={colors.warning} />
              <Text style={{ flex: 1, fontSize: 14, lineHeight: 23 }}>أنت دون اتصال: تبقى آخر الإيداعات المحمّلة ظاهرة، ويحتاج تأكيد الاستلام إلى اتصال.</Text>
            </View>
          )}

          {unavailable ? (
            <FadeIn rise>
              <Empty testID="invest-unavailable" icon="walletin" title="إيداعات المحفظة غير متاحة بعد" detail="يظهر هذا القسم عندما تفعّل الإدارة استلام الإيداعات عبر الكابتن على الخادم." />
            </FadeIn>
          ) : (
            <>
              <SegmentTabs
                items={depositTabs.map((t) => ({
                  key: t.key,
                  label: t.key === "done" && counts ? `${t.label}${NBSP}·${NBSP}${counts.done}` : t.label,
                  badge: t.key === "open" ? counts?.open || 0 : 0,
                }))}
                value={tab}
                onChange={changeTab}
              />
              {first && loadError ? (
                <LoadFailure network={loadError.network} message={loadError.message} busy={refreshing} onRetry={() => void refresh()} />
              ) : first ? (
                <ListLoading testID="invest-loading" label="جارٍ تحميل إيداعات المحفظة" count={2} lines={3} />
              ) : (
                <SwapFade key={tab} play={motion}>
                  {rows.length ? (
                    rows.map((row, i) => (
                      <Reanimated.View key={row.id} exiting={motion ? leave : undefined} layout={motion ? glide : undefined}
                        onLayout={(e) => { heights.set(row.id, e.nativeEvent.layout.height); }}>
                        <Stagger index={i} group={"invest-deposits-" + tab}>
                          {tab === "open" ? (
                            <TaskCard task={row} currency={currency} density={prefs.cardDensity} contacts={prefs.cardContacts} onOpen={() => open(row, i)}
                              amountRef={(node) => { if (node) amounts.set(row.id, node); else amounts.delete(row.id); }} />
                          ) : (
                            <DoneRow row={row} currency={currency} m={m} onOpen={() => open(row, i)} />
                          )}
                        </Stagger>
                      </Reanimated.View>
                    ))
                  ) : tab === "open" ? (
                    <FadeIn rise>
                      <Empty testID="invest-empty" icon="walletin" title="لا إيداعات بانتظارك الآن"
                        detail="عندما تطلب صاحبة محفظة من منطقتك إيداع مبلغ نقدي يصلك طلبها هنا مع إشعار.">
                        <Button label="تحديث الإيداعات" icon="refresh" outline disabled={refreshing} onPress={() => void refresh()} />
                      </Empty>
                    </FadeIn>
                  ) : (
                    <FadeIn rise>
                      <Empty testID="invest-empty" icon="checkc" title="لا إيداعات منتهية بعد" detail="بعد تأكيد الاستلام يبقى كل إيداع هنا مع وصله وأثره في عهدتك." />
                    </FadeIn>
                  )}
                  {spacer != null && tab === "open" && (
                    <Animated.View pointerEvents="none" style={{ height: room.interpolate({ inputRange: [0, 1], outputRange: [0, spacer] }), marginTop: room.interpolate({ inputRange: [0, 1], outputRange: [-12, 0] }) }} />
                  )}
                  {!!page && page.rows.length < page.total && (
                    <Button testID="invest-more" label={more ? "جارٍ التحميل…" : "عرض المزيد"} outline disabled={more}
                      onPress={() => { setMore(true); void load(tab, page.rows.length).finally(() => { if (mounted.current) setMore(false); }); }} />
                  )}
                </SwapFade>
              )}
            </>
          )}
        </ScrollView>
      </PullRefresh>
      </View>

      {!!flyer && (
        <Animated.View testID="invest-flyer" pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden
          style={{ position: "absolute", left: 0, bottom: 0, zIndex: 9, opacity: fly.interpolate({ inputRange: [0, 0.12, 1], outputRange: [0, 1, 1] }), transform: [
            { translateX: fly.interpolate({ inputRange: [0, 1], outputRange: [flyer.from.x, flyer.to.x] }) },
            { translateY: fly.interpolate({ inputRange: [0, 0.4, 1], outputRange: [flyer.from.y, flyer.from.y - 22, flyer.to.y] }) },
            { scale: fly.interpolate({ inputRange: [0, 0.4, 1], outputRange: [1, 1.06, 1] }) }] }}>
          <GainPill text={plus(money(flyer.amount, currency))} />
        </Animated.View>
      )}
      {!!meta && !unavailable && (
        <CustodyFab value={custody} currency={currency} hidden={hideBalance} drop={null} gain={gain} onPress={() => onOpenAccount?.()} nodeRef={fabNode} />
      )}

      {!!openId && !!current && (
        <DepositSheet
          task={current}
          currency={currency}
          prefs={prefs}
          readonly={readonly}
          busy={busy}
          step={step}
          amount={amount}
          reason={reason}
          why={why}
          refusal={refusal}
          refusalKey={refusals}
          changed={changed}
          receipt={receipt}
          fresh={fresh}
          entered={entered}
          sent={sent}
          declined={declined}
          m={m}
          closeRef={closeSheet}
          onClose={closed}
          onAmount={(text) => { setAmount(text); edited(); }}
          onReason={(text) => { setReason(text); edited(); }}
          onWhy={(text) => { setWhy(text); edited(); }}
          onStep={setStep}
          onConfirm={(value, note) => void send({ action: "confirm", task: current, received: value, reason: note })}
          onDecline={(note) => void send({ action: "decline", task: current, reason: note })}
          onResend={() => { if (draft.current) void send(draft.current); }}
          onReviewed={() => setRefusal(null)}
          onRecheck={() => void recheck(current)}
        />
      )}
    </View>
  );
}

/** «+200,000 ل.س» on the success tint: the chip that flies, and the same shape the counter keeps above itself. */
function GainPill({ text }: { text: string }) {
  const { colors } = useTheme();
  return (
    <View style={{ minHeight: 32, paddingHorizontal: 12, borderRadius: 16, justifyContent: "center", backgroundColor: colors.successFill, borderWidth: 1, borderColor: colors.green }}>
      <Text numberOfLines={1} style={{ color: colors.green, fontWeight: "700", fontSize: 16, lineHeight: 28, fontVariant: ["tabular-nums"] }}>{text}</Text>
    </View>
  );
}

/** The navy summary band: how many requests wait beside the section's mark, then one status line and a refresh for
 *  those who do not pull. A failed refresh is told in that same line (with the last good update), so nothing below
 *  moves. Unknown counts are never shown as zero. */
function Summary({ counts, status, refreshing, disabled, failure, onRefresh }: {
  counts: { open: number; done: number } | null; status: string; refreshing: boolean; disabled: boolean;
  failure: { network: boolean; at: string } | null; onRefresh: () => void;
}) {
  const { colors } = useTheme();
  const { prefs } = useContext(UiContext);
  const { fontScale } = useWindowDimensions();
  // The status line is two lines tall whatever it says (and at least the 48-point button), so a failure never moves the list.
  const statusHeight = Math.max(48, Math.ceil(2 * 13 * 1.7 * (prefs.font === "large" ? 1.15 : 1) * fontScale) + 2);
  return (
    <View testID="invest-summary" style={{ backgroundColor: colors.navy, borderRadius: 24, paddingHorizontal: 20, paddingVertical: 18, gap: 14,
      borderWidth: colors.dark ? 1 : 0, borderColor: colors.border }}>
      <View style={{ flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
        <View style={{ flex: 1, minWidth: 0 }} accessible accessibilityLabel={counts ? `بانتظار الاستلام: ${counts.open}` : "بانتظار الاستلام: جارٍ العدّ"}>
          <Text style={{ color: colors.headerText, fontSize: 13, lineHeight: 22 }}>بانتظار الاستلام</Text>
          {counts ? (
            <RollingNumber testID="invest-open-count" value={counts.open} format={(n) => String(n)} style={{ color: "#FFFFFF", fontSize: 31, lineHeight: 44, fontWeight: "700" }} />
          ) : (
            <View style={{ width: 44, height: 30, borderRadius: 8, marginVertical: 7, backgroundColor: "rgba(255,255,255,.16)" }} />
          )}
        </View>
        <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden
          style={{ width: 56, height: 56, borderRadius: 28, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,.10)" }}>
          <Icon name="walletin" size={28} color={colors.accent} />
        </View>
      </View>
      <View style={{ height: 1, backgroundColor: "rgba(255,255,255,.14)" }} />
      <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: 8, height: statusHeight }}>
        {failure ? (
          <View testID="invest-refresh-error" accessible accessibilityRole="alert" accessibilityLiveRegion="assertive" style={{ flex: 1, flexDirection: "row-reverse", alignItems: "flex-start", gap: 6 }}>
            <View style={{ paddingTop: 3 }}><Icon name="info" size={16} color={colors.accent} /></View>
            <Text numberOfLines={2} style={{ flex: 1, color: colors.accent, fontSize: 13, lineHeight: 22, fontWeight: "700" }}>
              {(failure.network ? "لا اتصال: لم تُحدَّث" : "تعذّر التحديث") + (failure.at ? `\nآخر تحديث ${clock(failure.at)}` : "")}
            </Text>
          </View>
        ) : (
          <Text testID="invest-status" numberOfLines={2} style={{ flex: 1, color: colors.headerText, fontSize: 13, lineHeight: 22 }}>{status}</Text>
        )}
        <RefreshButton busy={refreshing} disabled={disabled} retry={!!failure} onPress={onRefresh} />
      </View>
    </View>
  );
}

/** «تحديث» on the navy band: a 48-point pill whose arrows turn only while the list is read. */
function RefreshButton({ busy, disabled, retry, onPress }: { busy: boolean; disabled?: boolean; retry: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  const motion = useMotion();
  const active = useAppActive();
  const spin = useAnimatedValue(0);
  const run = busy && motion && active;
  useEffect(() => {
    if (!run) { spin.setValue(0); return; }
    const loop = Animated.loop(Animated.timing(spin, { toValue: 1, duration: 800, easing: Easing.linear, useNativeDriver: native }));
    loop.start();
    return () => { loop.stop(); spin.setValue(0); };
  }, [run, spin]);
  const words = busy ? "جارٍ التحديث" : retry ? "إعادة المحاولة" : "تحديث";
  return (
    <Pressable testID="invest-refresh" accessibilityRole="button" accessibilityLabel={busy ? "جارٍ تحديث الإيداعات" : retry ? "إعادة محاولة التحديث" : "تحديث الإيداعات"}
      accessibilityState={{ busy, disabled: !!disabled }} disabled={disabled || busy} onPress={onPress}
      style={{ flexDirection: "row-reverse", alignItems: "center", gap: 6, minHeight: 48, paddingHorizontal: 14, borderRadius: 24,
        backgroundColor: "rgba(255,255,255,.10)", opacity: disabled ? 0.5 : 1 }}>
      <Animated.View style={{ transform: [{ rotate: spin.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] }) }] }}>
        <Icon name="refresh" size={16} color={colors.headerText} />
      </Animated.View>
      <Text numberOfLines={1} style={{ color: colors.headerText, fontSize: 13, lineHeight: 22, fontWeight: "700" }}>{words}</Text>
    </Pressable>
  );
}

const dial = (number: string) => void Linking.openURL("tel:" + number).catch(() => {});
const chat = (number: string) => void Linking.openURL("https://wa.me/" + phone(number)).catch(() => {});

/** One waiting request, as the app's order cards are built: who and how much (the whole upper part opens the details),
 *  then one main action and the contacts. Densities follow the captain's card density preference. */
function TaskCard({ task, currency, density, contacts, onOpen, amountRef }: {
  task: InvestDepositRow; currency: string; density: Preferences["cardDensity"]; contacts: boolean; onOpen: () => void;
  amountRef: (node: Measurable | null) => void;
}) {
  const { colors, s } = useTheme();
  const press = usePress();
  const look = depositLook(task);
  const waiting = depositWaiting(task);
  const dense = density === "dense", roomy = density === "comfortable";
  const btn = roomy ? 48 : 44;
  return (
    <Animated.View style={{ transform: [{ scale: press.scale }] }}>
      <View testID={"invest-task-" + task.deposit_no} style={[s.card, { gap: dense ? 8 : roomy ? 12 : 10, padding: dense ? 12 : 16 }]}>
        <Pressable
          testID={"invest-open-" + task.deposit_no}
          accessibilityRole="button"
          accessibilityLabel={`طلب إيداع ${task.reference}، ${task.name}${task.area ? "، " + task.area : ""}، ${money(task.amount, currency)}، ${look.label}`}
          accessibilityHint={waiting ? "يفتح التفاصيل وتأكيد الاستلام" : "يفتح تفاصيل الطلب"}
          onPressIn={press.onPressIn}
          onPressOut={press.onPressOut}
          onPress={onOpen}
          style={({ pressed }) => ({ gap: dense ? 8 : roomy ? 12 : 10, opacity: press.dim(pressed) })}
        >
          <View style={[s.row, { alignItems: "flex-start", gap: 12 }]}>
            <DepositMark size={dense ? 40 : roomy ? 56 : 48} tone={look.tone} />
            {/* The state first (what to scan for), then who, then the number and the area: each on its own line, so
                nothing is cut beside a badge on a 360-point phone. */}
            <View style={{ flex: 1, minWidth: 0, gap: 2, alignItems: "flex-end" }}>
              <StatusBadge label={look.label} tone={look.tone} icon={look.icon} />
              <Text numberOfLines={2} style={{ alignSelf: "stretch", fontWeight: "700", fontSize: dense ? 16 : roomy ? 19 : 17, lineHeight: dense ? 27 : roomy ? 32 : 29 }}>{task.name}</Text>
              <Text numberOfLines={1} style={[s.muted, { alignSelf: "stretch", fontSize: 12, lineHeight: 20 }]}>{iso(task.reference)}{task.area ? " · " + task.area : ""}</Text>
            </View>
          </View>
          {!dense && <View style={{ height: 1, backgroundColor: colors.border }} />}
          <View style={[s.row, { gap: 8 }]}>
            <Text numberOfLines={1} style={[s.muted, { flex: 1 }]}>المطلوب استلامه</Text>
            <View ref={amountRef as React.ComponentProps<typeof View>["ref"]} collapsable={false}>
              <Text style={{ fontWeight: "700", fontSize: dense ? 17 : 20, lineHeight: dense ? 29 : 34, fontVariant: ["tabular-nums"] }}>{money(task.amount, currency)}</Text>
            </View>
          </View>
          {roomy && !!task.note && (
            <View style={[s.row, { gap: 6, alignItems: "flex-start" }]}>
              <View style={{ paddingTop: 3 }}><Icon name="note" size={16} color={colors.muted} /></View>
              <Text numberOfLines={2} style={[s.muted, { flex: 1, fontSize: 14, lineHeight: 23 }]}>{task.note}</Text>
            </View>
          )}
        </Pressable>
        <View style={[s.row, { gap: 6 }]}>
          <Pressable
            testID={"invest-collect-" + task.deposit_no}
            accessibilityRole="button"
            accessibilityLabel={(waiting ? "استلام الإيداع " : "تفاصيل الإيداع ") + task.reference}
            onPress={onOpen}
            style={({ pressed }) => [s.row, { flex: 1, minWidth: 0, minHeight: btn, justifyContent: "center", gap: 6, paddingHorizontal: 10, borderRadius: 14,
              backgroundColor: waiting ? colors.action : colors.card, borderWidth: waiting ? 0 : 1, borderColor: colors.border, opacity: pressed ? 0.65 : 1 }]}
          >
            <Icon name={waiting ? "walletin" : "eye"} size={18} color={waiting ? "#fff" : colors.primary} />
            <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} style={{ fontSize: 15, lineHeight: 26, fontWeight: "700", color: waiting ? "#fff" : colors.primary, flexShrink: 1 }}>
              {waiting ? "استلام الإيداع" : "تفاصيل الطلب"}
            </Text>
          </Pressable>
          {contacts && !!task.phone && (
            <>
              <Pressable accessibilityRole="button" accessibilityLabel={`اتصال بـ${task.name}`} hitSlop={(48 - btn) / 2} onPress={() => dial(String(task.phone))}
                style={({ pressed }) => ({ width: btn, height: btn, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: colors.soft, opacity: pressed ? 0.65 : 1 })}>
                <Icon name="phone" size={20} color={colors.primary} />
              </Pressable>
              {!dense && (
                <Pressable accessibilityRole="button" accessibilityLabel={`واتساب ${task.name}`} hitSlop={(48 - btn) / 2} onPress={() => chat(String(task.phone))}
                  style={({ pressed }) => ({ width: btn, height: btn, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: colors.soft, opacity: pressed ? 0.65 : 1 })}>
                  <Icon name="wa" size={20} color={colors.primary} />
                </Pressable>
              )}
            </>
          )}
        </View>
      </View>
    </Animated.View>
  );
}

/** A finished request: what was received and how it moved his custody (before ← after), or why nothing was taken.
 *  It opens its receipt again. */
function DoneRow({ row, currency, m, onOpen }: { row: InvestDepositRow; currency: string; m: (n: number) => string; onOpen: () => void }) {
  const { colors, s } = useTheme();
  const press = usePress();
  const look = depositLook(row);
  const r = receiptOf(row);
  const confirmed = row.status === "confirmed";
  const reversed = depositReversed(row);
  const idle = row.status === "declined" || row.status === "cancelled";
  const label = `${look.label}، ${row.reference}، ${row.name}، ` + (r
    ? `استلمت ${money(r.received, currency)}، العهدة قبل ${m(r.custody_before)} وبعد ${m(r.custody_after)}` + (reversed ? "، ثم خرج المبلغ من عهدتك بقيد تصحيح" : "")
    : `${money(row.amount, currency)}` + (idle ? "، لم يُستلم مبلغ" : ""));
  return (
    <Animated.View style={{ transform: [{ scale: press.scale }] }}>
      <Pressable testID={"invest-done-" + row.deposit_no} accessibilityRole="button" accessibilityLabel={label} accessibilityHint={r ? "يفتح وصل الاستلام" : "يفتح تفاصيل الطلب"}
        onPressIn={press.onPressIn} onPressOut={press.onPressOut} onPress={onOpen} style={({ pressed }) => [s.card, { padding: 14, opacity: press.dim(pressed) }]}>
        <View style={[s.row, { gap: 12, alignItems: "flex-start" }]}>
          <DepositMark size={40} tone={look.tone} icon={confirmed && !reversed ? "walletin" : look.icon} />
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <View style={[s.row, { gap: 8 }]}>
              <Text numberOfLines={1} style={{ flex: 1, fontWeight: "700" }}>{row.name}</Text>
              {/* A corrected deposit no longer counts: its amount is struck, never a green «+». */}
              <Text style={{ fontWeight: "700", fontVariant: ["tabular-nums"], color: confirmed && !reversed ? colors.green : colors.muted, textDecorationLine: reversed ? "line-through" : "none" }}>
                {confirmed && row.received != null ? (reversed ? money(row.received, currency) : plus(money(row.received, currency))) : money(row.amount, currency)}
              </Text>
            </View>
            <Text numberOfLines={2} style={[s.muted, { fontSize: 12, lineHeight: 20 }]}>
              {iso(row.reference)} · {look.label}{confirmed && row.confirmed_at ? " · " + date(row.confirmed_at) : ""}
            </Text>
            {r && (
              <Text testID={"invest-done-custody-" + row.deposit_no} style={{ fontSize: 13, lineHeight: 22, fontVariant: ["tabular-nums"] }}>
                {reversed ? "عند الاستلام: " : ""}العهدة {m(r.custody_before)} ← <Text style={{ fontSize: 13, lineHeight: 22, fontWeight: "700", fontVariant: ["tabular-nums"] }}>{m(r.custody_after)}</Text>
              </Text>
            )}
            {r && r.difference !== 0 && (
              <Text style={{ fontSize: 13, lineHeight: 22, color: colors.warning, fontWeight: "700" }}>
                {differenceWords(r.difference, currency)}{r.difference_reason ? <Text style={{ fontSize: 13, lineHeight: 22, color: colors.text }}> · «{r.difference_reason}»</Text> : null}
              </Text>
            )}
            {reversed && (
              <Text testID={"invest-done-reversed-" + row.deposit_no} style={{ fontSize: 13, lineHeight: 22, color: colors.warning, fontWeight: "700" }}>
                صحّحته الإدارة بعد التسجيل: خرج المبلغ من عهدتك بقيد «تصحيح إيداع محفظة».
              </Text>
            )}
            {row.status === "declined" && !!row.decline_reason && <Text style={{ fontSize: 13, lineHeight: 22 }}>السبب: «{row.decline_reason}»</Text>}
            {idle && <Text style={[s.muted, { fontSize: 12, lineHeight: 20 }]}>لم يُستلم مبلغ ولم تتغيّر عهدتك.</Text>}
          </View>
        </View>
      </Pressable>
    </Animated.View>
  );
}

// The app has no offline glyph of its own (its icon set has none), so the offline first load keeps the info mark.
function LoadFailure({ network, message, busy, onRetry }: { network: boolean; message: string; busy: boolean; onRetry: () => void }) {
  return (
    <FadeIn rise>
      <Empty testID="invest-load-error" icon="info"
        title={network ? "أنت غير متصل بالإنترنت" : "تعذّر تحميل إيداعات المحفظة"}
        detail={network ? "تظهر الإيداعات المسندة إليك بعد عودة الاتصال. لم يتغيّر شيء." : message || "حاول مرة أخرى بعد قليل."}>
        <Button testID="invest-load-retry" label={busy ? "جارٍ المحاولة…" : "إعادة المحاولة"} icon="refresh" disabled={busy} onPress={onRetry} />
      </Empty>
    </FadeIn>
  );
}

/** A refused or unanswered confirmation: what happened and what it means (its one action sits in the footer's action
 *  slot below it). The icon pulses once; names and words never move. */
function RefusalNote({ refusal, changed, focusRef }: { refusal: DepositRefusal; changed: string[]; focusRef?: React.Ref<any> }) {
  const { colors } = useTheme();
  const motion = useMotion();
  const pulse = useAnimatedValue(1);
  useEffect(() => {
    if (!motion) { pulse.setValue(1); return; }
    const a = Animated.sequence([
      Animated.timing(pulse, { toValue: 1.12, duration: 100, easing: ease.out, useNativeDriver: native }),
      Animated.timing(pulse, { toValue: 1, duration: 160, easing: ease.out, useNativeDriver: native }),
    ]);
    a.start();
    return () => a.stop();
  }, [refusal, motion, pulse]);
  const warn = refusal.kind === "stale" || refusal.kind === "network";
  const t = toneColors(colors, warn ? "warning" : "danger");
  const fields = changed.map((k) => depositFieldNames[k]).filter(Boolean);
  return (
    <View testID="invest-refusal" style={{ backgroundColor: t.fill, borderRadius: 18, padding: 14 }}>
      <View style={{ flexDirection: "row-reverse", alignItems: "flex-start", gap: 10 }}>
        <Animated.View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={{ paddingTop: 4, transform: [{ scale: pulse }] }}>
          <Icon name={warn ? "info" : "xc"} size={20} color={t.ink} />
        </Animated.View>
        <View ref={focusRef} accessible accessibilityRole="alert" accessibilityLiveRegion="assertive" style={{ flex: 1, gap: 2 }}>
          <Text style={{ fontWeight: "700", color: t.ink }}>{refusal.title}</Text>
          {refusal.kind === "stale" && refusal.retry === "review" && (
            <Text testID="invest-changed-fields" style={{ fontWeight: "700", color: colors.text, fontSize: 14, lineHeight: 23 }}>
              {fields.length ? "تغيّر: " + fields.join("، ") : "تغيّرت تفاصيله لدى الإدارة"}
            </Text>
          )}
          <Text style={{ color: colors.text, fontSize: 14, lineHeight: 23 }}>{refusal.detail}</Text>
        </View>
      </View>
    </View>
  );
}

function Section({ title, flag, onY, children }: { title: string; flag?: boolean; onY?: (y: number) => void; children: React.ReactNode }) {
  const { colors, s } = useTheme();
  return (
    <View style={{ gap: 6 }} onLayout={onY ? (e) => onY(e.nativeEvent.layout.y) : undefined}>
      <View style={[s.row, { gap: 8 }]}>
        <Text style={{ fontSize: 13, lineHeight: 21, fontWeight: "700", color: colors.muted }}>{title}</Text>
        {flag && <StatusBadge label="عُدّل" tone="warning" />}
      </View>
      {children}
    </View>
  );
}

/** Which section shows each watched field, in reading order (the stale refusal scrolls to the first changed one). */
const fieldSection: Record<string, "who" | "amount"> = { name: "who", phone: "who", area: "who", note: "who", amount: "amount" };

function DepositSheet({
  task, currency, prefs, readonly, busy, step, amount, reason, why, refusal, refusalKey, changed, receipt, fresh, entered, sent, declined, m, closeRef,
  onClose, onAmount, onReason, onWhy, onStep, onConfirm, onDecline, onResend, onReviewed, onRecheck,
}: {
  task: InvestDepositRow; currency: string; prefs: Preferences; readonly: boolean; busy: boolean; step: "review" | "decline";
  amount: string; reason: string; why: string; refusal: DepositRefusal | null; refusalKey: number; changed: string[];
  receipt: InvestDepositReceipt | null; fresh: boolean; declined: InvestDepositRow | null; m: (n: number) => string;
  /** What he typed, when the receipt the server kept carries another amount. */
  entered: number | null;
  /** The amount of the confirmation whose answer was lost (what «إعادة الإرسال» sends again). */
  sent: number | null;
  closeRef: React.MutableRefObject<(() => void) | null>; onClose: () => void; onAmount: (text: string) => void; onReason: (text: string) => void;
  onWhy: (text: string) => void; onStep: (step: "review" | "decline") => void; onConfirm: (received: number, reason: string | null) => void;
  onDecline: (reason: string) => void; onResend: () => void; onReviewed: () => void; onRecheck: () => void;
}) {
  const { colors, s } = useTheme();
  const motion = useMotion();
  const { fontScale } = useWindowDimensions();
  const [focused, setFocused] = useState(false);
  const scroll = useRef<any>(null);
  const ys = useRef<Record<string, number>>({ who: 0 });
  const close = () => closeRef.current?.();
  const look = depositLook(task);
  const waiting = depositWaiting(task);
  const check = receivedCheck(task, amount, reason);
  const declineReady = declineCheck(why);
  // Less than requested is a difference to explain; more than requested cannot be recorded on this request at all.
  const differs = check.direction === "less";
  const amountBad = check.error === "empty" || check.error === "invalid" || check.error === "zero" || check.error === "more";
  // The outcome is not known (no reply): the same call is repeated, so what he entered stays as it was sent.
  const locked = refusal?.retry === "resend";
  // Nothing more can be done with this request here (no longer his, the section is off, no access): the form is kept
  // as he left it, read-only, under the notice.
  const closedOut = !!refusal && (refusal.kind === "gone" || refusal.retry === null);
  const frozen = locked || closedOut;
  // Large text on a small phone: the footer keeps only what acts (the header's «إغلاق» goes back).
  const largeText = fontScale * (prefs.font === "large" ? 1.15 : 1) >= 1.15;
  // The hint keeps two lines whatever it says, so the confirm under it never moves while he types.
  const hintHeight = Math.ceil(2 * 13 * 1.7 * (prefs.font === "large" ? 1.15 : 1) * fontScale) + 2;
  // Android Back goes one step back: from the decline step to the request, otherwise it closes the sheet (the way it
  // opened), never the screen behind it; it waits while an answer is on its way.
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (busy) return true;
      if (step === "decline" && !declined) onStep("review"); else closeRef.current?.();
      return true;
    });
    return () => sub.remove();
  }, [busy, step, declined, onStep, closeRef]);
  // «تغيّر طلب الإيداع»: bring the first changed section into view.
  useEffect(() => {
    if (refusal?.kind !== "stale" || !changed.length) return;
    const first = (["who", "amount"] as const).find((k) => changed.some((f) => fieldSection[f] === k));
    if (first) scroll.current?.scrollTo?.({ y: Math.max(0, (ys.current[first] ?? 0) - 8), animated: motion });
  }, [refusal, refusalKey, changed, motion]);
  // What the console changed stays marked after he has read the notice, until the sheet closes or he confirms.
  const flag = (k: string) => changed.includes(k);
  // The sheet stays and its content changes (the request, the decline step, the receipt): each starts from its top.
  const view = receipt ? "receipt" : declined ? "declined" : step;
  useEffect(() => { scroll.current?.scrollTo?.({ y: 0, animated: false }); }, [view]);
  // …and the screen reader is taken to its first words (the receipt's title, the notice of a refusal), so a blind
  // captain is not left on a button that is no longer there.
  const lead = useRef<any>(null);
  const shownOnce = useRef(false);
  useEffect(() => {
    if (!shownOnce.current) { shownOnce.current = true; return; }
    const node = lead.current;
    if (node && native) { try { AccessibilityInfo.sendAccessibilityEvent(node, "focus"); } catch { /* not attached yet */ } }
  }, [view, refusalKey]);
  const back = (testID?: string) => <Button testID={testID} label="رجوع إلى الإيداعات" outline disabled={busy} onPress={close} />;

  // ───── The receipt: recorded just now (fresh) or opened again from «المنتهية» ─────
  if (receipt)
    return (
      <Sheet testID="invest-sheet" title="وصل استلام إيداع" onClose={onClose} closeRef={closeRef} holdHeight steady scrollRef={scroll}
        footer={
          <FadeIn key="receipt">
            <View style={{ flexDirection: largeText ? "column" : "row-reverse", gap: 10 }}>
              <View style={largeText ? undefined : { flex: 1 }}><Button testID="invest-done" label={fresh ? "تم" : "رجوع"} outline={!fresh} onPress={close} /></View>
              <View style={largeText ? undefined : { flex: 1 }}>
                <Button testID="invest-share" outline label="مشاركة" icon="share" onPress={() => void Share.share({ message: receiptShareText(receipt) }).catch(() => {})} />
              </View>
            </View>
          </FadeIn>
        }>
        <FadeIn key="receipt" testID="invest-received" rise>
          <ReceiptTicket r={receipt} currency={currency} m={m} stamp={fresh} entered={entered} headRef={lead} />
        </FadeIn>
      </Sheet>
    );

  // ───── «تعذّر الاستلام» was recorded ─────
  if (declined)
    return (
      <Sheet testID="invest-sheet" title={`إيداع ${iso(declined.reference)}`} onClose={onClose} closeRef={closeRef} holdHeight steady scrollRef={scroll}
        footer={<FadeIn key="declined"><Button testID="invest-done" label="تم" onPress={close} /></FadeIn>}>
        <FadeIn key="declined" testID="invest-declined" rise>
          <View style={{ alignItems: "center", gap: 10, paddingVertical: 12 }}>
            <DepositMark size={64} tone="warning" icon="xc" />
            <View ref={lead} collapsable={false} accessible accessibilityRole="header"><Text style={{ fontWeight: "700", fontSize: 20, lineHeight: 32, textAlign: "center" }}>سُجّل تعذّر الاستلام</Text></View>
            <Text style={{ textAlign: "center", fontWeight: "700" }}>{declined.name} · {money(declined.amount, currency)}</Text>
            {!!declined.decline_reason && <Text style={{ textAlign: "center" }}>السبب: «{declined.decline_reason}»</Text>}
            <Text style={[s.muted, { textAlign: "center" }]}>لم يُستلم أي مبلغ: لم تتغيّر عهدتك ولا محفظتها. يظهر السبب لصاحبة الطلب وللإدارة.</Text>
          </View>
        </FadeIn>
      </Sheet>
    );

  // ───── The decline step ─────
  if (step === "decline" && waiting)
    return (
      <Sheet testID="invest-sheet" title="تعذّر الاستلام" onClose={onClose} closeRef={closeRef} closeDisabled={busy} holdHeight steady scrollRef={scroll}
        footer={
          <View style={{ gap: 10 }}>
            {!!refusal && <FadeIn key={refusalKey}><RefusalNote refusal={refusal} changed={changed} focusRef={lead} /></FadeIn>}
            {!refusal && (
              <View style={{ minHeight: hintHeight / 2, justifyContent: "center" }}>
                <Text testID="invest-decline-hint" numberOfLines={1} style={[s.muted, { textAlign: "center" }]}>
                  {readonly ? "التسجيل يحتاج اتصالاً بالإنترنت." : declineReady.ok ? "لن يتغيّر أي رصيد." : declineReady.message}
                </Text>
              </View>
            )}
            {locked ? (
              <WaitButton testID="invest-retry" label="إعادة المحاولة" waitLabel="جارٍ إعادة الإرسال…" icon="refresh" busy={busy} disabled={readonly} onPress={onResend} />
            ) : (
              <WaitButton testID="invest-decline-confirm" label="تأكيد تعذّر الاستلام" waitLabel="جارٍ التسجيل…" icon="xc" color={colors.dangerAction} busy={busy}
                disabled={readonly || !declineReady.ok} onPress={() => { if (declineReady.reason) onDecline(declineReady.reason); }} />
            )}
            <Button testID="invest-decline-back" label="رجوع إلى الطلب" outline disabled={busy} onPress={() => onStep("review")} />
          </View>
        }>
        <FadeIn key="decline" testID="invest-decline-step">
          <View style={{ gap: 12 }}>
            <View style={[s.row, { alignItems: "flex-start", gap: 12 }]}>
              <DepositMark size={48} tone="warning" icon="xc" />
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <View ref={refusal ? undefined : lead} collapsable={false} accessible><Text style={{ fontWeight: "700", fontSize: 17, lineHeight: 29 }}>{task.name}</Text></View>
                <Text style={[s.muted, { fontSize: 12, lineHeight: 20 }]}>{iso(task.reference)} · {money(task.amount, currency)}</Text>
              </View>
            </View>
            <Text style={{ fontSize: 14, lineHeight: 23 }}>اختر هذا إن لم تستلم المبلغ. لا يتغيّر شيء في عهدتك ولا في محفظتها، ويظهر السبب لصاحبة الطلب وللإدارة.</Text>
            <Section title="سبب تعذّر الاستلام">
              <View accessibilityRole="radiogroup" style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: 8 }}>
                {declineReasons.map((text) => {
                  const on = why.trim() === text;
                  return (
                    <Pressable key={text} accessibilityRole="radio" accessibilityLabel={text} aria-checked={on} accessibilityState={{ checked: on, disabled: busy || locked }}
                      disabled={busy || locked} onPress={() => onWhy(text)}
                      style={({ pressed }) => [s.chip, { minHeight: 48, flexDirection: "row-reverse", alignItems: "center", gap: 6, borderWidth: on ? 2 : 1,
                        backgroundColor: on ? colors.soft : colors.card, borderColor: on ? colors.primary : colors.border, opacity: pressed ? 0.75 : 1 }]}>
                      {on && <Icon name="check" size={16} color={colors.primary} />}
                      <Text style={{ fontSize: 14, lineHeight: 24, fontWeight: "700", color: on ? colors.primary : colors.text }}>{text}</Text>
                    </Pressable>
                  );
                })}
              </View>
              <TextInput testID="invest-decline-reason" accessibilityLabel="سبب تعذّر الاستلام" value={why} onChangeText={onWhy} editable={!busy && !locked} maxLength={300} multiline
                placeholder="أو اكتب السبب بكلماتك" placeholderTextColor={colors.muted} style={[s.input, { minHeight: 72, textAlignVertical: "top" }]} />
            </Section>
          </View>
        </FadeIn>
      </Sheet>
    );

  // ───── The request: who, how much, what he received, and the confirmation ─────
  // Cash entering his custody is never confirmed by a plain tap, whatever his delivery preference says.
  const holdPrefs = prefs.deliveryHold === "tap" ? { ...prefs, deliveryHold: "3" as const } : prefs;
  let slot: React.ReactNode = null;
  if (locked)
    slot = <WaitButton testID="invest-retry" label={sent != null ? `إعادة إرسال ${money(sent, currency)}` : "إعادة المحاولة"} waitLabel="جارٍ إعادة الإرسال…" icon="refresh" busy={busy} disabled={readonly} onPress={onResend} />;
  else if (closedOut) slot = back("invest-refusal-back");
  else if (refusal?.kind === "stale" && refusal.retry === "refresh")
    slot = <Button testID="invest-recheck" label={busy ? "جارٍ التحديث…" : "تحديث الطلب"} icon="refresh" outline disabled={busy} onPress={onRecheck} />;
  // He confirms again only after reading what changed: «راجعت التعديل» puts the notice away and brings the confirm back.
  else if (refusal?.kind === "stale") slot = <Button testID="invest-reviewed" label="راجعت التعديل" icon="check" outline onPress={onReviewed} />;
  else if (waiting)
    slot = <HoldToConfirm testID="invest-confirm" prefs={holdPrefs} pending={busy} disabled={readonly || !check.ok} icon="walletin" action="تأكيد استلام الإيداع" label="اضغط مطوّلًا لاستلام الإيداع"
      pendingLabel="جارٍ تسجيل الاستلام…" onConfirm={() => { if (check.ok && check.received != null) onConfirm(check.received, check.reason); }} />;
  const acting = waiting && !!slot && !closedOut;
  const hint = readonly ? "التأكيد يحتاج اتصالاً بالإنترنت."
    : amountBad ? "صحّح المبلغ المستلم ليُفعَّل التأكيد."
    : !check.ok ? check.message
    : differs ? `يُسجَّل ما استلمته بعد العدّ: ${money(check.received ?? 0, currency)} (أقل من المطلوب).`
    : `يُسجَّل استلام ${money(check.received ?? 0, currency)} بعد أن تعدّها بيدك.`;
  const footer = (
    <View style={{ gap: 10 }}>
      {!!refusal && <FadeIn key={refusalKey}><RefusalNote refusal={refusal} changed={changed} focusRef={lead} /></FadeIn>}
      {waiting && !refusal && (
        <View style={{ minHeight: hintHeight, justifyContent: "center" }}>
          <Text testID="invest-hint" numberOfLines={2} accessibilityLiveRegion="polite"
            style={[s.muted, { textAlign: "center" }]}>{hint}</Text>
        </View>
      )}
      {!!slot && (refusal ? <FadeIn key={"slot" + refusalKey}>{slot}</FadeIn> : slot)}
      {acting && !locked && (
        <Pressable testID="invest-decline" accessibilityRole="button" accessibilityLabel="تعذّر الاستلام" accessibilityHint="يسجّل أنك لم تستلم المبلغ مع السبب"
          accessibilityState={{ disabled: busy || readonly }} disabled={busy || readonly} onPress={() => onStep("decline")}
          style={({ pressed }) => ({ minHeight: 48, flexDirection: "row-reverse", alignItems: "center", justifyContent: "center", gap: 6, opacity: busy || readonly ? 0.45 : pressed ? 0.65 : 1 })}>
          <Icon name="xc" size={18} color={colors.dangerAction} />
          <Text style={{ fontWeight: "700", color: colors.dangerAction }}>تعذّر الاستلام</Text>
        </Pressable>
      )}
      {!acting && !slot && back("invest-sheet-back")}
    </View>
  );
  return (
    <Sheet testID="invest-sheet" title={`إيداع ${iso(task.reference)}`} onClose={onClose} closeRef={closeRef} closeDisabled={busy} holdHeight steady scrollRef={scroll} footer={footer}>
      <View style={[s.row, { alignItems: "flex-start", gap: 14 }]} onLayout={(e) => { ys.current.who = e.nativeEvent.layout.y; }}>
        {/* Large text: the head gives its room to the amounts under it (no mark; the contacts become two icon buttons). */}
        {!largeText && <DepositMark size={56} tone={look.tone} icon={task.status === "declined" ? look.icon : "walletin"} />}
        <View style={{ flex: 1, minWidth: 0, gap: largeText ? 0 : 4, alignItems: "flex-end" }}>
          <StatusBadge label={look.label} tone={look.tone} icon={look.icon} />
          <View ref={refusal ? undefined : lead} collapsable={false} accessible style={{ alignSelf: "stretch" }}><Text style={[s.heading, { fontSize: 19, lineHeight: 31 }]}>{task.name}</Text></View>
          <Text style={[s.muted, { alignSelf: "stretch", fontSize: 12, lineHeight: 20 }]}>
            {task.area ? task.area + " · " : ""}طُلب {date(task.created_at)}
          </Text>
          {(flag("name") || flag("phone") || flag("area") || flag("note")) && <StatusBadge label="عُدّل" tone="warning" />}
        </View>
        {largeText && !!task.phone && waiting && (
          <View style={[s.row, { gap: 8 }]}>
            <Pressable accessibilityRole="button" accessibilityLabel={`اتصال بـ${task.name}`} onPress={() => dial(String(task.phone))}
              style={({ pressed }) => ({ width: 48, height: 48, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: colors.soft, opacity: pressed ? 0.65 : 1 })}>
              <Icon name="phone" size={20} color={colors.primary} />
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={`واتساب ${task.name}`} onPress={() => chat(String(task.phone))}
              style={({ pressed }) => ({ width: 48, height: 48, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: colors.soft, opacity: pressed ? 0.65 : 1 })}>
              <Icon name="wa" size={20} color={colors.primary} />
            </Pressable>
          </View>
        )}
      </View>
      {!largeText && !!task.phone && (
        <View style={s.row}>
          <Button style={{ flex: 1 }} label="اتصال" icon="phone" outline disabled={!waiting} onPress={() => dial(String(task.phone))} />
          <Button style={{ flex: 1 }} label="واتساب" icon="wa" outline disabled={!waiting} onPress={() => chat(String(task.phone))} />
        </View>
      )}
      {!!task.note && (
        <Section title="ملاحظة الطلب">
          <Text style={{ fontSize: 15, lineHeight: 26 }}>«{task.note}»</Text>
        </Section>
      )}
      <Section title="المبلغ المطلوب إيداعه" flag={flag("amount")} onY={(y) => { ys.current.amount = y; }}>
        <Text testID="invest-requested" style={{ fontWeight: "700", fontSize: 25, lineHeight: 40, fontVariant: ["tabular-nums"] }}>{money(task.amount, currency)}</Text>
      </Section>
      {waiting ? (
        <>
          <Section title="المبلغ المستلم نقداً">
            <View style={[s.row, { gap: 10 }]}>
              <TextInput testID="invest-received-input" accessibilityLabel="المبلغ المستلم نقداً" accessibilityHint={check.ok ? undefined : check.message}
                value={amount} editable={!busy && !frozen} keyboardType="decimal-pad" inputMode="decimal" returnKeyType="done" maxLength={15} selectTextOnFocus
                onFocus={() => setFocused(true)}
                onBlur={() => {
                  setFocused(false);
                  const n = parseAmount(amount);
                  if (n != null) onAmount(grouped(n));
                  // The difference is said once, when he leaves the field, not on every digit.
                  if (differs) AccessibilityInfo.announceForAccessibility?.(differenceWords(check.difference, currency));
                }}
                onChangeText={onAmount}
                style={[s.input, { flex: 1, minWidth: 0, fontSize: 20, fontWeight: "700", fontVariant: ["tabular-nums"], outlineStyle: "none", opacity: frozen ? 0.6 : 1 } as object,
                  { borderWidth: focused || differs || amountBad ? 2 : 1, borderColor: amountBad ? colors.red : differs ? colors.warning : focused ? colors.primary : colors.field }]} />
              <Text style={[s.muted, { fontSize: 15 }]}>{currency}</Text>
            </View>
            {amountBad ? (
              <View testID="invest-amount-error" accessible accessibilityRole="alert" accessibilityLiveRegion="assertive" style={[s.row, { gap: 6, alignItems: "flex-start" }]}>
                <View style={{ paddingTop: 3 }}><Icon name="info" size={16} color={colors.red} /></View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={{ fontSize: 14, lineHeight: 23, color: colors.red }}>{check.message}</Text>
                  {check.error === "more" && !frozen && (
                    <Pressable testID="invest-reset-more" accessibilityRole="button" accessibilityLabel="إرجاع المبلغ المطلوب" disabled={busy}
                      onPress={() => { onAmount(grouped(Number(amountText(task.amount)))); onReason(""); }}
                      style={{ minHeight: 48, alignSelf: "flex-end", flexDirection: "row-reverse", alignItems: "center", gap: 6, paddingHorizontal: 4 }}>
                      <Icon name="undo" size={16} color={colors.primary} />
                      <Text style={{ fontWeight: "700", color: colors.primary, fontSize: 14, lineHeight: 24 }}>إرجاع المبلغ المطلوب</Text>
                    </Pressable>
                  )}
                </View>
              </View>
            ) : !differs && check.received != null ? (
              <View testID="invest-match" style={[s.row, { gap: 6 }]}>
                <Icon name="checkc" size={16} color={colors.green} />
                <Text style={{ flex: 1, fontSize: 14, lineHeight: 23, color: colors.green, fontWeight: "700" }}>مطابق للمبلغ المطلوب</Text>
              </View>
            ) : differs ? (
              <FadeIn key="differs" testID="invest-difference">
                <View style={{ backgroundColor: colors.warningFill, borderRadius: 16, padding: 12, gap: 8 }}>
                  <View style={[s.row, { gap: 8, alignItems: "flex-start" }]}>
                    <View style={{ paddingTop: 3 }}><Icon name="info" size={18} color={colors.warning} /></View>
                    <View style={{ flex: 1, gap: 2 }} accessible>
                      <Text testID="invest-difference-words" style={{ fontWeight: "700", color: colors.warning }}>{differenceWords(check.difference, currency)}</Text>
                      <Text style={{ fontSize: 14, lineHeight: 23 }}>يُضاف إلى محفظتها ما استلمته فعلاً: {money(check.received ?? 0, currency)}.</Text>
                    </View>
                  </View>
                  <TextInput testID="invest-difference-reason" accessibilityLabel="سبب الفرق بين المطلوب والمستلم" value={reason} onChangeText={onReason} editable={!busy && !frozen}
                    maxLength={300} multiline placeholder="سبب الفرق (مطلوب)" placeholderTextColor={colors.muted}
                    style={[s.input, { minHeight: 64, textAlignVertical: "top", borderColor: check.error === "reason" || check.error === "reason_long" ? colors.warning : colors.field, opacity: frozen ? 0.6 : 1 }]} />
                  {!frozen && (
                    <Pressable testID="invest-reset-amount" accessibilityRole="button" accessibilityLabel="إرجاع المبلغ المطلوب" disabled={busy}
                      onPress={() => { onAmount(grouped(Number(amountText(task.amount)))); onReason(""); }}
                      style={{ minHeight: 48, alignSelf: "flex-end", flexDirection: "row-reverse", alignItems: "center", gap: 6, paddingHorizontal: 4 }}>
                      <Icon name="undo" size={16} color={colors.primary} />
                      <Text style={{ fontWeight: "700", color: colors.primary, fontSize: 14, lineHeight: 24 }}>إرجاع المبلغ المطلوب</Text>
                    </Pressable>
                  )}
                </View>
              </FadeIn>
            ) : null}
          </Section>
          {!closedOut && (
          <View testID="invest-effect-note" style={[s.row, { alignItems: "flex-start", backgroundColor: colors.infoFill, borderRadius: 14, padding: 12, gap: 8 }]}>
            <View style={{ paddingTop: 3 }}><Icon name="walletin" size={18} color={colors.info} /></View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ color: colors.info, fontSize: 14, lineHeight: 23, fontWeight: "700" }}>
                {check.received != null && check.received > 0
                  ? `عند التأكيد يُضاف ${money(check.received, currency)} إلى محفظتها، وتزيد عهدتك للشركة بالمبلغ نفسه.`
                  : "عند التأكيد يُضاف ما استلمته إلى محفظتها، وتزيد عهدتك للشركة بالمبلغ نفسه."}
              </Text>
              <Text style={{ color: colors.info, fontSize: 14, lineHeight: 23 }}>يُسجَّل المبلغ كاملاً: لا أجرة لك ولا خصم منها.</Text>
            </View>
          </View>
          )}
        </>
      ) : task.status === "declined" ? (
        <View testID="invest-declined-note" style={[s.row, { alignItems: "flex-start", backgroundColor: colors.warningFill, borderRadius: 14, padding: 12, gap: 8 }]}>
          <View style={{ paddingTop: 3 }}><Icon name="xc" size={18} color={colors.warning} /></View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ color: colors.warning, fontWeight: "700", fontSize: 14, lineHeight: 23 }}>سجّلتَ تعذّر الاستلام: لم يُستلم مبلغ ولم تتغيّر عهدتك.</Text>
            {!!task.decline_reason && <Text style={{ fontSize: 14, lineHeight: 23 }}>السبب: «{task.decline_reason}»</Text>}
          </View>
        </View>
      ) : task.status === "confirmed" ? (
        <View style={[s.row, { alignItems: "flex-start", backgroundColor: colors.successFill, borderRadius: 14, padding: 12, gap: 8 }]}>
          <View style={{ paddingTop: 3 }}><Icon name="checkc" size={18} color={colors.green} /></View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ color: colors.green, fontWeight: "700", fontSize: 14, lineHeight: 23 }}>
              سُجّل استلام {task.received != null ? money(task.received, currency) : "المبلغ"}{task.confirmed_at ? " " + date(task.confirmed_at) : ""}.
            </Text>
            {depositReversed(task) && <Text style={{ fontSize: 14, lineHeight: 23 }}>ثم صحّحته الإدارة: خرج المبلغ من عهدتك بقيد «تصحيح إيداع محفظة».</Text>}
          </View>
        </View>
      ) : (
        <View testID="invest-cancelled-note" style={[s.row, { alignItems: "flex-start", backgroundColor: colors.soft, borderRadius: 14, padding: 12, gap: 8 }]}>
          <View style={{ paddingTop: 3 }}><Icon name="info" size={18} color={colors.muted} /></View>
          <Text style={{ flex: 1, fontSize: 14, lineHeight: 23 }}>{task.status === "cancelled" ? "أُلغي هذا الطلب قبل الاستلام: لا تستلم المبلغ، ولم تتغيّر عهدتك." : look.label}</Text>
        </View>
      )}
    </Sheet>
  );
}

/** «وصل استلام إيداع»: a ticket in the app's receipt language (head, tear line, body). Requested, received, the
 *  difference in words with its reason, custody before and after exactly as the server sent them, the date and the
 *  reference. A receipt recorded just now gets its «تم الاستلام» stamp landing once. */
function ReceiptTicket({ r, currency, m, stamp, entered = null, headRef }: {
  r: InvestDepositReceipt; currency: string; m: (n: number) => string; stamp: boolean; entered?: number | null; headRef?: React.Ref<any>;
}) {
  const { colors, s } = useTheme();
  const motion = useMotion();
  const play = stamp && motion;
  const land = useAnimatedValue(play ? 0 : 1);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!play) return;
    const a = Animated.timing(land, { toValue: 1, duration: duration.enter, delay: duration.feedback, easing: ease.out, useNativeDriver: native });
    a.start();
    return () => a.stop();
  }, [play, land]);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 1600);
    return () => clearTimeout(t);
  }, [copied]);
  const change = custodyChange(r);
  const reversed = !!r.reversed;
  const ink = reversed ? colors.warning : colors.green;
  const row = (label: string, value: string, strong = false, ink?: string, testID?: string) => (
    <View style={[s.row, { alignItems: "flex-start", gap: 12 }]}>
      <Text style={[s.muted, { flexShrink: 0 }]}>{label}</Text>
      <Text testID={testID} style={{ flex: 1, textAlign: "left", fontWeight: strong ? "700" : "400", fontVariant: ["tabular-nums"], color: ink ?? colors.text }}>{value}</Text>
    </View>
  );
  return (
    <View testID="invest-receipt" style={{ gap: 0 }}>
      <View style={[s.card, { alignItems: "center", gap: 6, borderBottomLeftRadius: 0, borderBottomRightRadius: 0, paddingVertical: 18 }]}>
        <DepositMark size={48} tone={reversed ? "warning" : "success"} icon={reversed ? "undo" : "walletin"} />
        <View ref={headRef} collapsable={false} accessible accessibilityRole="header"><Text style={{ fontWeight: "700", textAlign: "center" }}>{reversed ? "استُلم ثم صحّحته الإدارة" : "تم استلام الإيداع"}</Text></View>
        <Text testID="invest-receipt-received" style={{ fontWeight: "700", fontSize: 30, lineHeight: 46, fontVariant: ["tabular-nums"], textAlign: "center",
          color: reversed ? colors.muted : colors.text, textDecorationLine: reversed ? "line-through" : "none" }}>{reversed ? money(r.received, currency) : plus(money(r.received, currency))}</Text>
        <Text style={[s.muted, { fontSize: 13, textAlign: "center" }]}>{r.name} · {date(r.confirmed_at)}</Text>
        {/* The stamp lands once, from a little larger, 180 ms after the ticket: the one accent of the receipt. */}
        <Animated.View testID="invest-stamp" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden
          style={{ position: "absolute", top: 14, left: 14, opacity: land, transform: [{ rotate: "-8deg" }, { scale: land.interpolate({ inputRange: [0, 1], outputRange: [1.35, 1] }) }] }}>
          <View style={{ borderWidth: 2, borderColor: ink, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 1 }}>
            <Text style={{ color: ink, fontWeight: "700", fontSize: 12, lineHeight: 21 }}>{reversed ? "مُصحَّح" : "تم الاستلام"}</Text>
          </View>
        </Animated.View>
      </View>
      {/* The tear line: two notches the colour of the sheet, outlined like the ticket, and a dashed rule. */}
      <View style={{ height: 18, justifyContent: "center", backgroundColor: colors.card, borderLeftWidth: 1, borderRightWidth: 1, borderColor: colors.border }}>
        <View style={{ position: "absolute", right: -11, width: 22, height: 22, borderRadius: 11, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border }} />
        <View style={{ position: "absolute", left: -11, width: 22, height: 22, borderRadius: 11, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border }} />
        <View style={{ marginHorizontal: 16, borderTopWidth: 1, borderStyle: "dashed", borderColor: colors.border }} />
      </View>
      <View style={[s.card, { gap: 8, borderTopLeftRadius: 0, borderTopRightRadius: 0, borderTopWidth: 0 }]}>
        {reversed && (
          <View testID="invest-receipt-reversed" accessible accessibilityRole="alert" accessibilityLiveRegion="assertive" style={[s.row, { alignItems: "flex-start", gap: 8, backgroundColor: colors.warningFill, borderRadius: 12, padding: 10 }]}>
            <View style={{ paddingTop: 3 }}><Icon name="undo" size={18} color={colors.warning} /></View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ fontSize: 14, lineHeight: 24, fontWeight: "700", color: colors.warning }}>صحّحت الإدارة هذا الإيداع بعد تسجيله</Text>
              <Text style={{ fontSize: 14, lineHeight: 24 }}>خرج مبلغه من عهدتك ومن محفظتها بقيد تصحيح. تجد «تصحيح إيداع محفظة» في سجل حركاتك.</Text>
            </View>
          </View>
        )}
        {entered != null && (
          <View testID="invest-receipt-kept" accessible accessibilityRole="alert" accessibilityLiveRegion="assertive" style={[s.row, { alignItems: "flex-start", gap: 8, backgroundColor: colors.warningFill, borderRadius: 12, padding: 10 }]}>
            <View style={{ paddingTop: 3 }}><Icon name="info" size={18} color={colors.warning} /></View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ fontSize: 14, lineHeight: 24, fontWeight: "700", color: colors.warning }}>هذا الإيداع مسجَّل من قبل بمبلغ آخر</Text>
              <Text style={{ fontSize: 14, lineHeight: 24 }}>المسجَّل لدى الخادم {money(r.received, currency)}، لا ما أدخلته الآن ({money(entered, currency)}). لم يُسجَّل شيء جديد؛ راجع الإدارة إن كان المبلغ في يدك مختلفاً.</Text>
            </View>
          </View>
        )}
        {row("المبلغ المطلوب", money(r.requested, currency), false, undefined, "invest-receipt-requested")}
        {row("المبلغ المستلم", money(r.received, currency), true)}
        {row("الفرق", differenceWords(r.difference, currency), r.difference !== 0, r.difference !== 0 ? colors.warning : colors.green, "invest-receipt-difference")}
        {!!r.difference_reason && (
          <View style={{ backgroundColor: colors.warningFill, borderRadius: 12, padding: 10, gap: 2 }}>
            <Text style={{ fontSize: 12, lineHeight: 20, fontWeight: "700", color: colors.warning }}>سبب الفرق</Text>
            <Text testID="invest-receipt-reason" style={{ fontSize: 14, lineHeight: 24 }}>«{r.difference_reason}»</Text>
          </View>
        )}
        <View style={s.hr} />
        {row(reversed ? "عهدتك قبل الاستلام" : "عهدتك قبل", m(r.custody_before), false, undefined, "invest-receipt-before")}
        {row(reversed ? "عهدتك بعد الاستلام" : "عهدتك بعد", m(r.custody_after), !reversed, undefined, "invest-receipt-after")}
        {change.direction === "up" && !reversed && (
          <View style={[s.row, { gap: 6, alignSelf: "flex-start", backgroundColor: colors.successFill, borderRadius: 12, paddingHorizontal: 10, minHeight: 28 }]}>
            <Text style={{ fontSize: 13, lineHeight: 22, fontWeight: "700", color: colors.green }}>زادت عهدتك {money(change.delta, currency)}</Text>
          </View>
        )}
        <View style={s.hr} />
        <View style={[s.row, { gap: 12 }]}>
          <Text style={[s.muted, { flex: 1 }]}>المرجع</Text>
          <Pressable testID="invest-receipt-copy" accessibilityRole="button" accessibilityLabel={copied ? "نُسخ المرجع" : "نسخ المرجع " + r.reference}
            onPress={() => { void import("expo-clipboard").then((c) => c.setStringAsync(r.reference)).then(() => setCopied(true)).catch(() => {}); }}
            style={[s.row, { gap: 6, minHeight: 48, paddingHorizontal: 10, borderRadius: 12, backgroundColor: copied ? colors.successFill : colors.soft }]}>
            <Icon name={copied ? "check" : "copy"} size={14} color={copied ? colors.green : colors.primary} />
            <Text style={{ fontVariant: ["tabular-nums"], fontWeight: "700", color: copied ? colors.green : colors.text }}>{copied ? "تم النسخ" : r.reference}</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}
