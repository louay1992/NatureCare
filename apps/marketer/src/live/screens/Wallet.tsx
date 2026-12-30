import { damascusDay, recentDays } from "../storefront/calendar";
import { fold } from "../storefront/catalogue";
import { RtlRail } from "../storefront/RtlRail";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState, Platform, Pressable, StyleSheet, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, { ReduceMotion, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from "react-native-reanimated";
import { EASE_OUT } from "../../design/motion";
import { restingOffset } from "../storefront/viewMemory";
import { forgetWallet, readWallet, walletReturn, writeWallet } from "./wallet/memory";
import { shareText, textShareNotice } from "../share/shareText";
import { BalanceCard, BalanceFace, CardPin, WEIGHT_BELOW_CARD } from "./wallet/BalanceCard";
import { RefreshControl, toastTop, useToast } from "@naturecare/ui";
import type { Rect } from "./wallet/ComposerFrame";
import { randomUUID } from "expo-crypto";
import { CourierDeposit } from "./wallet/CourierDeposit";
import { financialCourier } from "../invest/api";
import { DepositForm } from "./wallet/DepositForm";
import { payments, type DepositList } from "../shamCash";
import { paymentTitle, type TsaIntent } from "@naturecare/ui/src/shamCash";
import { FlashList, type FlashListRef } from "@shopify/flash-list";
import { listCell } from "../web/ListCell";
import { ChevronLeft } from "lucide-react-native";
import { Banner, Button, Card, Chip, Empty, Field, Row, Skeleton, Txt } from "../../design/kit";
import { StateBadge } from "../parts";
import { pickupMeaning } from "../storefront/meaning";
import { Receipt } from "../../design/Receipt";
import { cancelPickup } from "../pickupApi";
import { confirmOnDevice } from "../authProtection";
import { useFeedback } from "../../design/Feedback";
import { MoneyFlowIcon } from "../storefront/MoneyFlowIcon";
import { walletFlow } from "../storefront/walletFlow";
import { useIconStyle } from "../../design/icons";
import { PickupStateMark } from "../../design/icons/ReceiptIcon";
import { pickupStage } from "../../design/icons/account-states";
import { formatDate, formatMoney, formatDay } from "../../design/format";
import { continuous, font, radius, space, touch } from "../../design/tokens";
import { usePalette, themedStyles } from "../../design/Theme";
import { loadWallet } from "../account";
import { rpc } from "../api";
import type { Catalog } from "../model";
import type { PickupPreference } from "../storefront/fulfilment";
import { WithdrawalForm, type PendingPickup, type PickupOutcome } from "./WithdrawalForm";
import { vault } from "../vault";
import { rtlRow, Sheet } from "../storefront/controls";
import { WebRefreshButton } from "../storefront/WebRefresh";
import { walletHintBelow } from "../../design/webLayout";
import { pickupRecords, walletFilterKeys, walletFilters, walletRecords, type WalletFilter, type WalletRecord, type WalletStatement, type Withdrawal } from "../storefront/walletRecords";

const pickupEventLabels: Record<string, string> = {
  created: "إرسال طلب القبض", edited: "تعديل طلب القبض", assigned: "تغيير الإسناد", waiting: "العودة للانتظار",
  in_progress: "بدء التنفيذ", no_answer: "لم يتم الرد", closed: "تعذّر الوصول", other: "ملاحظة الكابتن",
  cancelled: "إلغاء طلب القبض", rejected: "رفض طلب القبض", paid: "صرف طلب القبض",
};
const pickupFilters = { all: "الكل", pending: "قيد المتابعة", paid: "المصروفة", rejected: "المرفوضة", cancelled: "الملغاة" } as const;
type PickupFilter = keyof typeof pickupFilters;
const pickupFilterKeys = Object.keys(pickupFilters) as PickupFilter[];
// How many times the «اسحبي لطلب قبض جديد» hint has appeared since the app started.
const pullHints = { shown: 0 };
function retirePullHints() { pullHints.shown = 3; }

export function WalletScreen({ owner, hidden, catalog, preference, onChange, receiptId, requirePayout, pickups, openPickups, openStatement, composing, registerBack, openInvestReceipt }: {
  composing?: (open: boolean) => void; registerBack?: (close: (() => void) | null) => void; pickups: boolean; openPickups: () => void; openStatement: () => void;
  /** Opens the receipt of an internal transfer with the investment wallet (rows of kinds invest_transfer_out / _in). */
  openInvestReceipt?: (transfer: string) => void;
  owner: string; hidden: boolean; catalog: Catalog; preference: PickupPreference; onChange: () => void; receiptId?: string; requirePayout: boolean;
}) {
  const color = usePalette();
  const styles = useStyles();
  // «متحرّك وتفاعلي»: the request's stage drawn by the family's receipt (paid only when the server says it is paid).
  const animatedIcons = useIconStyle() === "animated";
  const [editing, setEditing] = useState<Withdrawal>();
  const [cancelConfirm, setCancelConfirm] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [actionError, setActionError] = useState("");
  const cancelOperation = useRef<string | undefined>(undefined);
  const cancelRunning = useRef(false);
  // Back from a linked receipt (a transfer with the investment wallet) remounts this screen: it comes back where she left
  // it (the search, the period, the filters, the record she had open, the list's position and the statement as it was,
  // quietly read again), never on a skeleton. Read once, then forgotten.
  const [back] = useState(() => walletReturn(readWallet(owner), Date.now()));
  useEffect(() => { forgetWallet(owner); }, [owner]);
  const [statement, setStatement] = useState<WalletStatement | null>(back?.statement ?? null);
  const paging = useRef(false);
  const [olderState, setOlderState] = useState<"idle" | "loading" | "failed">("idle");
  const olderTelecom = async () => {
    if (!statement?.telecom_cursor || paging.current) return;
    paging.current = true;
    setOlderState("loading");
    try {
      const { at, id } = statement.telecom_cursor;
      const page = await rpc<Pick<WalletStatement, "entries" | "telecom_cursor">>("earnings_my_telecom_page",
        { p_before_at: at, p_before_id: id });
      if (!Array.isArray(page.entries)) throw Error();
      // A newer snapshot, including a refresh or pickup action, owns its own cursor.
      setStatement(current => current === statement
        ? { ...current, telecom_cursor: page.telecom_cursor, entries: [...current.entries, ...page.entries] } : current);
      setOlderState("idle");
    } catch { setOlderState("failed"); }
    finally { paging.current = false; }
  };
  const [query, setQuery] = useState(back?.query ?? "");
  const [period, setPeriod] = useState<"all" | "week" | "month">(back?.period ?? "all");
  const [filter, setFilter] = useState<WalletFilter>(back?.filter ?? "all");
  const [pickupFilter, setPickupFilter] = useState<PickupFilter>(() =>
    pickupFilterKeys.find((status) => status === back?.pickupFilter) ?? "all");
  const [selected, setSelected] = useState<WalletRecord | null>(() => back?.statement && back.reopen
    ? walletRecords(back.statement, "all").find((row) => row.family + ":" + row.id === back.reopen) ?? null : null);
  const [submittedId, setSubmittedId] = useState<string>();
  const [legacyReview, setLegacyReview] = useState<"details" | "history">();
  const [loading, setLoading] = useState(!back?.statement);
  // Each list's resting offset as she scrolls (a ref: no render per scroll event), and the offset to return to once.
  const offsets = useRef({ statement: back?.offset.statement ?? 0, pickups: back?.offset.pickups ?? 0 });
  const restore = useRef({ statement: back?.offset.statement ?? 0, pickups: back?.offset.pickups ?? 0 });
  const lists = useRef<{ statement: FlashListRef<WalletRecord> | null; pickups: FlashListRef<WalletRecord> | null }>({ statement: null, pickups: null });
  const keepOffset = useCallback((view: "statement" | "pickups", y: number) => { offsets.current[view] = restingOffset(y); }, []);
  // Back from a linked receipt: once the list is tall enough, it returns to where she was, without animating.
  const restoreOffset = useCallback((view: "statement" | "pickups", height: number) => {
    const target = restore.current[view];
    if (target <= 0 || height <= target) return;
    restore.current[view] = 0;
    lists.current[view]?.scrollToOffset({ offset: target, animated: false });
  }, []);
  const [failed, setFailed] = useState(false);
  const [withdraw, setWithdraw] = useState(false);
  const [deposit, setDeposit] = useState<{ existing?: TsaIntent; courier?: boolean }>();
  const [deposits, setDeposits] = useState<DepositList>();
  const [unavailable, setUnavailable] = useState(false);
  const openDeposits = deposits?.items.filter(item => item.status === "pending" || item.status === "review") ?? [];
  const lastResult = deposits?.items.find(i => i.status === "paid" || i.rejected || (i.status === "expired" && (i.reported_at || i.forgot)));
  const inForm = withdraw || !!deposit;
  const [pending, setPending] = useState<PendingPickup | null>(null);
  const [notice, setNotice] = useState("");
  const [retries, setRetries] = useState(0);
  const key = "withdrawal." + owner;
  useEffect(() => {
    let active = true;
    void payments.deposits().then(next => {
      if (!active) return;
      setDeposits(next);
      setUnavailable(false);
    }).catch(problem => {
      // A server without the feature keeps its original wallet.
      if (active && problem?.status !== 404 && problem?.code !== "PGRST202") setUnavailable(true);
    });
    return () => { active = false; };
  }, [owner, retries]);
  useEffect(() => {
    let active = true;
    void Promise.all([loadWallet(), vault.get<PendingPickup>(key)]).then(([wallet, draft]) => {
      if (!active) return;
      setStatement(wallet);
      if (receiptId && wallet) setSelected(pickupRecords(wallet.withdrawals).find((row) => row.id === receiptId) ?? null);
      else if (wallet) setSelected((record) => record?.withdrawal
        ? pickupRecords(wallet.withdrawals).find((row) => row.id === record.id) ?? null
        : record?.telecom ? walletRecords(wallet, "telecom").find((row) => row.id === record.id) ?? null : record);
      setPending(draft ?? null);
      setFailed(false);
    }).catch(() => { if (active) setFailed(true); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [key, retries, receiptId]);
  const inRange = useMemo(() => {
    const from = period === "all" ? "" : recentDays(period === "week" ? 7 : 30).from;
    return (row: WalletRecord) => (!query || fold([row.reference, row.label, row.state, row.telecom?.movement, hidden ? null : row.telecom?.phone].filter(Boolean).join(" ")).includes(fold(query))) &&
      (!from || (Number.isFinite(Date.parse(row.at)) && damascusDay(new Date(row.at)) >= from));
  }, [query, period, hidden]);
  const statementRows = useMemo(() => statement ? walletRecords(statement, filter).filter(inRange) : [], [statement, filter, inRange]);
  const pickupRows = useMemo(() => statement ? pickupRecords(statement.withdrawals).filter((row) => pickupFilter === "all" ||
    (pickupFilter === "cancelled" ? row.withdrawal?.cancelled_by_owner : row.status === pickupFilter && !row.withdrawal?.cancelled_by_owner)).filter(inRange) : [], [statement, pickupFilter, inRange]);
  // A search or a period can empty a list that has history: its empty state says so and clears every narrowing at once.
  const narrowed = !!query.trim() || period !== "all";
  const showEverything = () => { setQuery(""); setPeriod("all"); setFilter("all"); setPickupFilter("all"); };
  // Both views stay mounted once visited, so switching never reloads or loses scroll; they cross-fade on one progress.
  const [mounted, setMounted] = useState({ statement: !pickups, pickups });
  const progress = useSharedValue(pickups ? 1 : 0);
  if (!mounted[pickups ? "pickups" : "statement"]) setMounted({ ...mounted, [pickups ? "pickups" : "statement"]: true });
  useEffect(() => {
    progress.set(withTiming(pickups ? 1 : 0, { duration: 200, easing: EASE_OUT, reduceMotion: ReduceMotion.System }));
  }, [pickups, progress]);
  const statementFade = useAnimatedStyle(() => ({ opacity: 1 - progress.get(), transform: [{ scale: 1 - progress.get() * 0.015 }] }));
  const pickupsFade = useAnimatedStyle(() => ({ opacity: progress.get(), transform: [{ scale: 0.985 + progress.get() * 0.015 }] }));
  const rootRef = useRef<React.ComponentRef<typeof View>>(null);
  const statementCard = useRef<React.ComponentRef<typeof View>>(null);
  const pickupCard = useRef<React.ComponentRef<typeof View>>(null);
  const [origin, setOrigin] = useState<Rect | null>(null);
  useEffect(() => { composing?.(inForm); return () => composing?.(false); }, [inForm, composing]);
  const disabledReason = !statement || !statement.settings?.enabled ? "إنشاء طلبات القبض غير مفعّل من الإدارة حالياً."
    : statement.balance <= 0 ? "تحتاجين إلى رصيد متاح لإنشاء طلب قبض."
    : statement.balance < statement.settings.min || statement.balance <= (statement.settings.fee ?? 0)
      ? "الرصيد المتاح لا يكفي لتغطية الأجرة والحد الأدنى لطلب القبض." : "";
  // When the cord comes to rest on «طلبات القبض» (with its tug), a toast says what the gold weight does; grabbing it
  // dismisses the toast. The app's shared toast, so this hint looks and moves like every other notice in NatureCare.
  const toasts = useToast();
  // Shown at most three times per session, and never again once she has opened a pickup: by then the weight explains
  // itself. Never over a receipt or the composer.
  const hintToast = useRef(0);
  const canPull = pickups && !!statement && !inForm && (!!pending || !disabledReason);
  const dismissHint = useCallback(() => { if (hintToast.current) toasts.dismiss(hintToast.current); hintToast.current = 0; }, [toasts]);
  const { top: safeTop } = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const hint = useCallback(() => {
    if (!canPull || selected || pullHints.shown >= 3) return;
    pullHints.shown += 1;
    const title = pending ? "اسحبي الزر الذهبي للتحقق من طلبك" : "اسحبي لطلب قبض جديد";
    const show = (below: number | undefined) => { hintToast.current = toasts.show({ title, meaning: "info", durationMs: 3800, below }); };
    // The web: measured, under the gold weight it describes (or under the header's real bottom edge when there is no
    // room), so the balance, the title and Back stay clear while it shows (webLayout.ts). The phones keep it at the top.
    const root = rootRef.current, card = pickupCard.current;
    if (Platform.OS !== "web" || !root || !card) { show(walletHintBelow(Platform.OS)); return; }
    root.measureInWindow((_, headerBottom) => card.measureInWindow((__, y, ___, h) => {
      show(h > 0 ? walletHintBelow(Platform.OS, { stackTop: toastTop(safeTop), headerBottom, weightBottom: y + h + WEIGHT_BELOW_CARD,
        windowHeight, toastHeight: 72, bottomRoom: 88 }) : walletHintBelow(Platform.OS));
    }));
  }, [canPull, selected, pending, toasts, safeTop, windowHeight]);
  useEffect(() => { if (!canPull || selected) dismissHint(); }, [canPull, selected, dismissHint]);
  useEffect(() => dismissHint, [dismissHint]);
  const money = (amount: number) => hidden ? "••••" : formatMoney(amount);
  const reload = () => { setLoading(true); setRetries((value) => value + 1); };
  // The web app returning to the screen after a while (another tab, the home screen): the statement is read again, so a
  // pickup a captain paid meanwhile is not shown in its old state. The phones keep their pull and their reopen.
  useEffect(() => {
    if (Platform.OS !== "web") return;
    let away = 0;
    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active") { away = away || Date.now(); return; }
      if (away && Date.now() - away > 20_000) { setLoading(true); setRetries((value) => value + 1); }
      away = 0;
    });
    return () => subscription.remove();
  }, []);

  async function cancelSelected() {
    if (!selected?.withdrawal || cancelRunning.current) return;
    cancelRunning.current = true;
    setCancelling(true);
    setActionError("");
    try {
      if (requirePayout && !await confirmOnDevice("تأكيد إلغاء طلب القبض")) return;
      cancelOperation.current ??= randomUUID();
      const next = await cancelPickup(selected.id, cancelOperation.current, selected.withdrawal.revision ?? 0);
      setStatement(next);
      setSelected(pickupRecords(next.withdrawals).find((row) => row.id === selected.id) ?? null);
      setCancelConfirm(false);
      cancelOperation.current = undefined;
      setLegacyReview(undefined);
      setNotice("ألغي طلب القبض وأُعيد كامل المبلغ إلى رصيدك المتاح.");
      onChange();
    } catch (problem) {
      setActionError((problem as Error).message || "تعذّر إلغاء الطلب. أعيدي المحاولة.");
    } finally {
      cancelRunning.current = false;
      setCancelling(false);
    }
  }
  // Leaving for a linked receipt: what Back should bring her back to (this record open, over the same list).
  const rememberPlace = (record: WalletRecord) => writeWallet(owner, { query, period, filter, pickupFilter,
    reopen: record.family + ":" + record.id, offset: { statement: offsets.current.statement, pickups: offsets.current.pickups }, statement });
  const closeDetails = () => { setSelected(null); setSubmittedId(undefined); setLegacyReview(undefined); setCancelConfirm(false); setActionError(""); cancelOperation.current = undefined; };
  const submitted = !!selected && selected.id === submittedId;
  const area = catalog.areas.find((place) => place.id === selected?.withdrawal?.area_id);
  const province = catalog.provinces.find((place) => place.id === area?.province_id);
  const destination = [province?.name, selected?.withdrawal?.area ?? area?.name].filter(Boolean).join(" · ");
  const receiptRows = selected ? [
    { label: "المبلغ الكامل", value: money(selected.amount) },
    { label: "أجرة التوصيل", value: money(selected.withdrawal?.fee ?? 0) },
    { label: "صافي الاستلام", value: money(selected.withdrawal?.net ?? selected.amount), strong: true },
    { label: "الحالة", value: selected.state ?? "تم الصرف" },
    { label: "التاريخ", value: formatDate(selected.at) },
    ...(selected.withdrawal?.recipient_name ? [{ label: "المستلم", value: selected.withdrawal.recipient_name }] : []),
    ...(selected.withdrawal?.area ? [{ label: "المنطقة", value: selected.withdrawal.area }] : []),
    ...(selected.withdrawal?.captain ? [{ label: "الكابتن", value: selected.withdrawal.captain }] : []),
  ] : [];

  const openComposer = (turned = false, channel?: { existing?: TsaIntent; courier?: boolean }) => {
    const open = () => channel ? setDeposit(channel) : setWithdraw(true);
    if (!channel) retirePullHints();
    setLegacyReview(undefined);
    setEditing(undefined);
    const card = (pickups ? pickupCard : statementCard).current;
    const root = rootRef.current;
    if (!card || !root) { setOrigin(null); open(); return; }
    root.measureInWindow((rx, ry, rw, rh) => card.measureInWindow((x, y, w, h) => {
      setOrigin(w > 0 ? { x: x - rx, y: y - ry, w, h, root: { w: rw, h: rh }, turned } : null);
      open();
    }));
  };
  function finishPickup(next: WalletStatement, request: Withdrawal | undefined, outcome: PickupOutcome) {
    setStatement(next);
    if (outcome === "legacy-review") {
      setNotice("");
      setSubmittedId(undefined);
      setLegacyReview(request ? "details" : "history");
      showEverything();
      if (!pickups) openPickups();
      if (request) setSelected(pickupRecords([request])[0]);
      else {
        restore.current.pickups = 0;
        lists.current.pickups?.scrollToOffset({ offset: 0, animated: false });
      }
    } else {
      setPickupFilter("all");
      if (outcome === "edited") setNotice("حُفظ تعديل طلب القبض وسُوّي الحجز.");
      else if (request?.request_no) {
        setNotice("");
        setSubmittedId(request.id);
        setSelected(pickupRecords([request])[0]);
      } else setNotice("استُلم طلب القبض وحُجز المبلغ.");
    }
    setWithdraw(false);
    setEditing(undefined);
    onChange();
  }
  const header = (view: "statement" | "pickups") => {
    const forPickups = view === "pickups";
    return (
      <View style={styles.header}>
        <BalanceCard ref={forPickups ? pickupCard : statementCard} statement={statement} loading={loading} hidden={hidden} pickups={forPickups} active={forPickups && pickups} away={inForm}
          courier={forPickups === pickups && deposits ? () => openComposer(false, { courier: true }) : undefined}
          deposit={forPickups === pickups && (deposits?.enabled || openDeposits.length) && !unavailable ? () => openComposer(false, { existing: openDeposits[0] }) : undefined}
          pending={!!pending} disabledReason={disabledReason} open={openComposer} grab={dismissHint} settled={hint} />
        {unavailable && forPickups === pickups && <Banner tone="warning" message="تعذّر تحديث طلبات الإيداع." action={{ title: "إعادة المحاولة", onPress: reload }} />}
        {!forPickups && !!statement && deposits?.courier_open && <Banner tone="info" animate={false} message="إيداع نقدي · بانتظار المندوب"
          action={{ title: "متابعة الطلب", onPress: () => openComposer(false, { courier: true }) }} />}
        {!forPickups && !!statement && openDeposits.map(item => <Banner key={item.id} tone="info" animate={false}
          message={`إيداع شام كاش · ${money(item.amount)} · ${paymentTitle(item)}`}
          action={{ title: "متابعة الطلب", onPress: () => openComposer(false, { existing: item }) }} />)}
        {!forPickups && !!statement && !openDeposits.length && lastResult && <Button variant="ghost" small
          title={lastResult.status === "paid" ? "إيصال آخر إيداع بشام كاش" : "نتيجة آخر طلب إيداع بشام كاش"}
          onPress={() => openComposer(false, { existing: lastResult })} />}
        {failed && forPickups === pickups && <Banner tone="warning" message="تعذّر تحميل آخر حركات الرصيد." action={{ title: "إعادة المحاولة", onPress: reload }} animate={false} />}
        {!statement && !loading && !failed && <Banner tone="info" message="يظهر كشف الرصيد بعد تفعيل السجل المالي." animate={false} />}
        {!!notice && forPickups === pickups && <Banner tone="success" message={notice} animate={false} />}
        {forPickups && legacyReview === "history" && <Banner tone="warning" animate={false}
          message="طلبك القديم خارج السجل المعروض. تعذّرت مطابقة تفاصيل المحاولة ولم نُعد إرسالها. راجعي فريق الدعم للتحقق من حالته." />}
        <WalletTabs progress={progress} pickups={pickups} openStatement={openStatement} openPickups={openPickups} />
        {/* Under the tabs, so the card (loaded height while it waits) and the tabs stay where they land. */}
        {!statement && loading && <View accessibilityLabel="جارٍ تحميل كشف الحركات" accessibilityState={{ busy: true }} style={styles.header}>
          <Skeleton height={48} /><Skeleton height={76} /><Skeleton height={76} />
        </View>}
        {forPickups && statement && !pending && !!disabledReason && <Txt kind="small" tone="soft">{disabledReason}</Txt>}
        {!forPickups && !!statement?.telecom_held && <Banner tone="info" animate={false}
          message={`محجوز للاتصالات · ${money(statement.telecom_held)}. الرصيد المتاح يأخذ هذا الحجز بالحسبان.`} />}
        {statement && <>
          <Field label="بحث في السجل" value={query} onChangeText={setQuery} placeholder="رقم العملية أو نوع الحركة" />
          <View style={styles.titleRow}>
            {([['all', 'كل الفترات'], ['week', '7 أيام'], ['month', '30 يوماً']] as const).map(([key, title]) => <Chip key={key} title={title} active={period === key} onPress={() => setPeriod(key)} />)}
          </View>
        </>}
        {forPickups && statement && <>
          <View style={styles.sectionHead}>
            <Txt kind="title" accessibilityRole="header" style={styles.sectionTitle}>سجل طلبات القبض</Txt>
            <WebRefreshButton refreshing={loading && !!statement} onRefresh={reload} />
          </View>
          {statement.withdrawals.length >= 50 && <Txt kind="caption" tone="soft">يعرض السجل أحدث 50 طلب قبض.</Txt>}
          <RtlRail contentContainerStyle={styles.filters} testID="pickup-filter-strip">
            {pickupFilterKeys.map((status) => <Chip key={status} title={pickupFilters[status]} active={pickupFilter === status} onPress={() => setPickupFilter(status)} />)}
          </RtlRail>
        </>}
        {!forPickups && statement && <>
          <View style={styles.sectionHead}>
            <Txt kind="title" accessibilityRole="header" style={styles.sectionTitle}>كشف الحركات</Txt>
            <WebRefreshButton refreshing={loading && !!statement} onRefresh={reload} />
          </View>
          <RtlRail contentContainerStyle={styles.filters}>
            {walletFilterKeys(statement).map((category) => (
              <Pressable key={category} accessibilityRole="button" accessibilityLabel={walletFilters[category]}
                accessibilityState={{ selected: category === filter }} onPress={() => setFilter(category)}
                style={({ pressed }) => [styles.filter, filter === category && styles.filterSelected, pressed && styles.pressed]}>
                <Txt kind="small" tone={filter === category ? "onBrand" : "brand"}>{walletFilters[category]}</Txt>
              </Pressable>
            ))}
          </RtlRail>
        </>}
      </View>
    );
  };
  const list = (view: "statement" | "pickups") => {
    const forPickups = view === "pickups";
    const rows = forPickups ? pickupRows : statementRows;
    return <FlashList data={rows} CellRendererComponent={listCell} keyExtractor={(row) => row.family + ":" + row.id}
      ref={(node) => { lists.current[view] = node; }}
      // The first tap on a record found by the search opens it (the keyboard stays until a drag puts it away). Never
      // on-drag on the web: react-native-web closes the keyboard on any scroll, even the one that keeps a field in view.
      keyboardShouldPersistTaps="handled" keyboardDismissMode={Platform.OS === "web" ? undefined : "on-drag"}
      onScroll={(event) => keepOffset(view, event.nativeEvent.contentOffset.y)} scrollEventThrottle={100}
      onContentSizeChange={(_, height) => restoreOffset(view, height)}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={reload} tintColor={color.brand} />}
      contentContainerStyle={styles.page} ListHeaderComponent={header(view)}
      ListFooterComponent={!forPickups && filter === "telecom" && statement?.telecom_cursor ?
        <Button title={olderState === "failed" ? "تعذّر التحميل، أعيدي المحاولة" : "عرض حركات اتصالات أقدم"}
          variant="secondary" loading={olderState === "loading"} disabled={loading} onPress={olderTelecom} /> : null}
      ListEmptyComponent={statement && !loading && !failed && !(filter === "telecom" && !forPickups && statement.telecom_cursor) ? narrowed ? <Empty title="لا توجد نتائج"
        body={query.trim() ? `لا شيء يطابق «${query.trim()}»${period !== "all" ? " في هذه الفترة" : ""}.` : "لا شيء مسجّل في هذه الفترة."}
        action={{ title: "عرض الكل", onPress: showEverything }} /> : <Empty title={forPickups ? "لا توجد طلبات قبض" : "لا توجد حركات"} body={forPickups ? (pickupFilter === "all" ? "اسحبي الزر الذهبي للأسفل، أو اضغطي الزر، لإنشاء أول طلب قبض." : "لا توجد طلبات بهذه الحالة.") : "ستظهر الحركات المسجّلة في هذه الفئة هنا."}
        action={forPickups && pickupFilter === "all" && !disabledReason ? { title: "إنشاء طلب قبض", onPress: () => openComposer(false) } : undefined} /> : undefined}
      renderItem={({ item }) => (
        <Pressable accessibilityRole="button" accessibilityLabel={item.reference ? `${item.label}، ${item.reference}` : item.label} onPress={() => { setSelected(item); setCancelConfirm(false); setActionError(""); }}
          style={({ pressed }) => [styles.record, pressed && styles.pressed]}>
          {({ pressed }) => <>
            <MoneyFlowIcon row={item} pressed={pressed} />
            <View style={styles.recordText}>
              <Txt kind="small" style={styles.bold} numberOfLines={1}>{forPickups ? item.reference ?? item.label : item.label}</Txt>
              <Txt kind="caption" tone="soft" numberOfLines={1}>{forPickups ? [item.state, formatDay(item.at)].join(" · ") : [item.reference, item.state ?? (item.reference ? formatDay(item.at) : formatDate(item.at))].filter(Boolean).join(" · ")}</Txt>
              {forPickups && item.withdrawal?.net != null && <Txt kind="caption" tone="soft">الصافي {money(item.withdrawal.net)}</Txt>}
            </View>
            <View style={styles.amountColumn}>
              <Txt kind="small" tone={walletFlow(item).tone} style={[styles.bold, styles.amount]}>{hidden ? "••••" : walletFlow(item).prefix + formatMoney(Math.abs(item.amount))}</Txt>
              <Txt kind="caption" tone={walletFlow(item).tone} style={styles.amount}>{walletFlow(item).label}</Txt>
            </View>
            <ChevronLeft size={17} color={color.inkSoft} />
          </>}
        </Pressable>
      )}
    />;
  };

  return (
    <View testID="wallet-screen" style={styles.screen} ref={rootRef} collapsable={false}>
      <View style={styles.screen} pointerEvents={inForm ? "none" : "auto"} accessibilityElementsHidden={inForm}
        aria-hidden={inForm} importantForAccessibility={inForm ? "no-hide-descendants" : "auto"}>
        {mounted.statement && <Animated.View pointerEvents={pickups ? "none" : "auto"} accessibilityElementsHidden={pickups} aria-hidden={pickups}
          importantForAccessibility={pickups ? "no-hide-descendants" : "auto"} style={[StyleSheet.absoluteFill, statementFade]}>{list("statement")}</Animated.View>}
        {mounted.pickups && <Animated.View pointerEvents={pickups ? "auto" : "none"} accessibilityElementsHidden={!pickups} aria-hidden={!pickups}
          importantForAccessibility={pickups ? "auto" : "no-hide-descendants"} style={[StyleSheet.absoluteFill, pickupsFade]}>{list("pickups")}</Animated.View>}
      </View>
      {selected && <Sheet title={selected.withdrawal ? "تفاصيل طلب القبض" : selected.label} onClose={closeDetails} busy={cancelling}>
        {legacyReview === "details" && <Banner tone="warning" animate={false}
          message="راجعي حالة طلبك القديم وبياناته الحالية. تعذّرت مطابقة تفاصيل المحاولة ولم نُعد إرسالها." />}
        {submitted && <Banner tone="success" message="تم إرسال طلب القبض" animate={false} />}
        {selected.status === "paid" ? <>
          <Receipt title={selected.withdrawal?.request_no ? `إيصال طلب القبض رقم ${selected.withdrawal.request_no}` : "إيصال صرف طلب القبض"}
            number={selected.withdrawal?.request_no ?? "—"} rows={receiptRows}
            mark={animatedIcons && selected.withdrawal ? <PickupStateMark stage={pickupStage(selected.withdrawal)} size={34} color={color.brand} on="receipt" /> : undefined} />
          <Button title="مشاركة الإيصال" variant="secondary" disabled={hidden} onPress={() => void shareText(
            [`إيصال NatureCare · طلب القبض ${selected.withdrawal?.request_no ?? ""}`,
              ...receiptRows.map((row) => `${row.label} — ${row.value}`)].join("\n"),
          ).then((result) => {
            // A dismissed share sheet is not a failure; a browser without one copies the receipt instead.
            const notice = textShareNotice(result);
            if (result === "copied") toasts.show({ title: notice ?? "", meaning: "done" });
            else if (notice) setActionError(result === "failed" ? "تعذّرت مشاركة الإيصال. حاولي مجدداً." : notice);
          })} />
        </> : selected.withdrawal ? <Card>
          {selected.withdrawal.request_no != null && <Row selectable label="رقم الطلب" value={String(selected.withdrawal.request_no)} />}
          {!!selected.state && <View style={styles.statusRow}>
            <Txt>الحالة</Txt>{animatedIcons ? <View style={styles.stageMark}>
              <PickupStateMark stage={pickupStage(selected.withdrawal)} size={28} color={color.brand} />
              <StateBadge label={selected.state} meaning={pickupMeaning(selected.status, selected.withdrawal?.cancelled_by_owner)} align="auto" />
            </View> : <StateBadge label={selected.state} meaning={pickupMeaning(selected.status, selected.withdrawal?.cancelled_by_owner)} align="auto" />}
          </View>}
          {!!selected.requested && <Row label="تاريخ طلب القبض" value={formatDate(selected.requested)} />}
          {!!destination && <Row selectable label="منطقة التسليم" value={destination} />}
          {!submitted && <>
          {!!selected.withdrawal?.recipient_name && <Row selectable label="المستلم" value={selected.withdrawal.recipient_name} />}
          {!!selected.withdrawal?.recipient_phone && <Row selectable label="رقم التواصل" value={selected.withdrawal.recipient_phone} ltr />}
          {!!selected.withdrawal?.recipient_note && <Row selectable label="ملاحظة التسليم" value={selected.withdrawal.recipient_note} />}
          {selected.withdrawal?.captain && <Row selectable label="الكابتن" value={selected.withdrawal.captain} />}
          </>}
          <Row selectable label={selected.status === "pending" ? "المبلغ المحجوز" : "المبلغ المطلوب"} value={money(selected.amount)} />
          {selected.withdrawal.fee != null && <Row selectable label="أجرة توصيل القبض" value={money(selected.withdrawal.fee)} />}
          {selected.withdrawal.net != null && <View style={styles.net}>
            <Row selectable label="صافي القبض" value={money(selected.withdrawal.net)} strong tone="brand" />
          </View>}
        </Card> : selected.telecom ? <Card>
          <View style={styles.statusRow}>
            <Txt>{selected.telecom.movement}</Txt>
            <StateBadge label={selected.telecom.state} meaning={selected.status === "accept" ? "done"
              : selected.status === "wait" ? "attention" : selected.status === "reject" ? "problem" : "info"} align="auto" />
          </View>
          <Row label="رقم العملية" value={selected.telecom.ref} ltr selectable />
          <Row label="توقيت دمشق" value={formatDate(selected.at)} />
          <Row label="رقم المستفيد" value={hidden ? "••••" : selected.telecom.phone} ltr />
          <Row label="قيمة الباقة" value={money(selected.telecom.face)} />
          <Row label="المتاح قبل الحركة" value={selected.before == null ? "—" : money(selected.before)} />
          <Row label={walletFlow(selected).label} value={money(Math.abs(selected.amount))} strong tone="brand" />
          <Row label="المتاح بعد الحركة" value={selected.after == null ? "—" : money(selected.after)} strong />
          {selected.status === "wait" && <>
            <Txt kind="small" tone="soft">بانتظار تأكيد التحويل. لا تعيدي إرسال الطلب.</Txt>
            <Button title="تحديث الحالة" variant="secondary" loading={loading} onPress={reload} />
            {failed && <Banner tone="danger" message="تعذّر تحديث الحالة. يظهر آخر كشف متاح." />}
          </>}
          {selected.status === "reject" && <Txt kind="small" tone="soft">فُكّ الحجز بالكامل دون خصم نهائي.</Txt>}
        </Card> : <>
          <Row selectable label="المبلغ" value={money(selected.amount)} strong />
          {!!selected.reference && <Row selectable label="الطلب" value={selected.reference} />}
        </>}
        {submitted ? <>
          {selected.status === "pending" && <Txt kind="small" tone="soft">حُجز مبلغ الطلب من رصيدك حتى التسليم أو الإلغاء.</Txt>}
          <Button title="عرض طلبات القبض" onPress={() => { closeDetails(); if (!pickups) openPickups(); }} />
          <Button title="عرض كشف الحركات" variant="ghost" onPress={() => { closeDetails(); if (pickups) openStatement(); }} />
        </> : <>
        {!!selected.detail && <Row selectable label="السبب أو الملاحظة" value={selected.detail} />}
        {!!selected.investTransfer && !!openInvestReceipt && (
          <Button title="عرض إيصال التحويل" variant="secondary" onPress={() => {
            const transfer = selected.investTransfer!;
            // Back from the receipt returns here: this record open, over the same list, filters and position.
            rememberPlace(selected);
            closeDetails();
            openInvestReceipt(transfer);
          }} />
        )}
        {!!selected.withdrawal?.stage_note && <Row selectable label="ملاحظة الكابتن" value={selected.withdrawal.stage_note} />}
        {!!selected.withdrawal?.stage_at && <Row label="وقت المتابعة" value={formatDate(selected.withdrawal.stage_at)} />}
        {!!selected.withdrawal?.events?.length && <View style={{ gap: space.sm }}>
          <Txt kind="heading">متابعة الطلب</Txt>
          {selected.withdrawal.events.map((event, index) => <View key={event.at + index}>
            <Txt kind="small">{pickupEventLabels[event.kind] ?? "تحديث الطلب"}</Txt>
            <Txt kind="caption" tone="soft">{formatDate(event.at)}</Txt>
            {!!event.note && <Txt kind="small" tone="soft">{event.note}</Txt>}
          </View>)}
        </View>}
        {selected.status === "pending" && !selected.withdrawal?.stage && (statement?.settings.pickup_version ?? 0) >= 2 && <>
          {!selected.withdrawal?.stage && <Button title="تعديل طلب القبض" variant="secondary" disabled={!!pending || cancelling}
            onPress={() => { setEditing(selected.withdrawal); closeDetails(); setOrigin(null); setWithdraw(true); }} />}
          {cancelConfirm ? <>
            <Txt tone="soft">سيُعاد كامل المبلغ المحجوز إلى رصيدك إذا كان الطلب لم يُصرف بعد.</Txt>
            <Button title="تأكيد إلغاء طلب القبض" variant="danger" loading={cancelling} onPress={() => void cancelSelected()} />
            <Button title="الاحتفاظ بالطلب" variant="ghost" disabled={cancelling} onPress={() => setCancelConfirm(false)} />
          </> : <Button title="إلغاء طلب القبض" variant="ghost" disabled={!!pending || cancelling} onPress={() => setCancelConfirm(true)} />}
        </>}
        {!!actionError && <Banner tone="warning" message={actionError} animate={false} />}
        <Button title="تم" variant="ghost" disabled={cancelling} onPress={closeDetails} />
        </>}
      </Sheet>}
      {deposit?.courier && statement && <CourierDeposit service={financialCourier} registerClose={registerBack} owner={owner}
        hidden={hidden} close={() => { setDeposit(undefined); reload(); }}
        changed={() => { reload(); onChange(); }} />}
      {deposit && !deposit.courier && statement && <DepositForm payments={payments} registerClose={registerBack} owner={owner} existing={deposit.existing}
        balance={statement.balance} hidden={hidden} origin={origin} close={() => { setDeposit(undefined); reload(); }}
        front={<BalanceFace statement={statement} loading={false} hidden={hidden} ready={!disabledReason} pending={!!pending} withCord />}
        onChange={next => {
          setDeposits(current => current && ({ ...current, items: [next, ...current.items.filter(i => i.id !== next.id)] }));
          if (next.status === "paid") { reload(); onChange(); }
        }} />}
      {withdraw && statement && <WithdrawalForm registerClose={registerBack} front={<View><BalanceFace statement={statement} loading={false} hidden={hidden} ready={!disabledReason} pending={!!pending} withCord />{pickups && <CardPin />}</View>} origin={editing || pending ? null : origin} editing={editing} statement={statement} existing={pending} hidden={hidden} storageKey={key}
        catalog={catalog} preference={preference} requirePayout={requirePayout} onReview={setStatement}
        close={() => setWithdraw(false)} onPending={setPending} done={finishPickup} />}
    </View>
  );
}

// Statement and pickups share one control. Both mounted views drive the same pill from one progress value, so during
// the cross-fade the pill reads as a single object sliding between the two halves.
function WalletTabs({ progress, pickups, openStatement, openPickups }: { progress: SharedValue<number>; pickups: boolean; openStatement: () => void; openPickups: () => void }) {
  const styles = useStyles();
  const tick = useFeedback();
  const [width, setWidth] = useState(0);
  const half = Math.max(0, (width - 8) / 2);
  const pill = useAnimatedStyle(() => ({ transform: [{ translateX: -progress.get() * half }] }));
  return (
    <View style={styles.tabs} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
      {width > 0 && <Animated.View pointerEvents="none" style={[styles.tabPill, { width: half }, pill]} />}
      <Pressable accessibilityRole="button" accessibilityLabel="كشف الحركات" accessibilityState={{ selected: !pickups }} onPress={() => { if (pickups) { tick(); openStatement(); } }}
        style={({ pressed }) => [styles.tab, pressed && styles.pressed]}>
        <Txt kind="small" tone={!pickups ? "onBrand" : "brand"} style={styles.tabLabel}>كشف الحركات</Txt>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="سجل طلبات القبض" accessibilityState={{ selected: pickups }} onPress={() => { if (!pickups) { tick(); openPickups(); } }}
        style={({ pressed }) => [styles.tab, pressed && styles.pressed]}>
        <Txt kind="small" tone={pickups ? "onBrand" : "brand"} style={styles.tabLabel}>طلبات القبض</Txt>
      </Pressable>
    </View>
  );
}

const useStyles = themedStyles((color) => StyleSheet.create({
  screen: { flex: 1, minHeight: 0 },
  page: { paddingHorizontal: space.lg, paddingBottom: space.xl },
  header: { gap: space.md, paddingBottom: space.md },
  tabs: { ...rtlRow, padding: 4, borderRadius: radius.pill, backgroundColor: color.brandSoft },
  tab: { flex: 1, minHeight: touch, paddingHorizontal: space.sm, paddingVertical: space.xs, justifyContent: "center", alignItems: "center", borderRadius: radius.pill },
  tabPill: { position: "absolute", top: 4, bottom: 4, right: 4, borderRadius: radius.pill, backgroundColor: color.brand },
  tabLabel: { fontFamily: font.bold, zIndex: 1 },
  titleRow: { ...rtlRow, gap: space.sm },
  sectionHead: { ...rtlRow, gap: space.sm },
  sectionTitle: { flex: 1, minWidth: 0 },
  filters: { gap: space.sm, alignItems: "center" },
  rtlScroll: { direction: "rtl" },
  filter: { minHeight: touch, justifyContent: "center", paddingHorizontal: space.md, borderRadius: radius.pill, backgroundColor: color.brandSoft },
  filterSelected: { backgroundColor: color.brand },
  record: { ...rtlRow, borderRadius: radius.lg, ...continuous, padding: space.md, gap: space.sm, marginBottom: space.sm, minHeight: 68,
    borderWidth: 1, borderColor: color.line, backgroundColor: color.surface },
  pressed: { opacity: 0.74 },
  amountColumn: { alignItems: "flex-start", gap: 2, maxWidth: "43%" }, amount: { writingDirection: "ltr", textAlign: "left" },
  recordText: { flex: 1, minWidth: 0 },
  bold: { fontFamily: font.bold },
  statusRow: { ...rtlRow, justifyContent: "space-between", gap: space.sm },
  stageMark: { ...rtlRow, gap: space.sm },
  net: { backgroundColor: color.brandSoft, padding: space.sm, borderRadius: radius.sm, ...continuous },
}));
