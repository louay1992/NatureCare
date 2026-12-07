import { damascusDay, recentDays } from "../storefront/calendar";
import { fold } from "../storefront/catalogue";
import { RtlRail } from "../storefront/RtlRail";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState, Platform, Pressable, StyleSheet, View } from "react-native";
import Animated, { Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from "react-native-reanimated";
import { shareText, textShareNotice } from "../share/shareText";
import { BalanceCard, BalanceFace, CardPin } from "./wallet/BalanceCard";
import { RefreshControl, useToast } from "@naturecare/ui";
import type { Rect } from "./wallet/ComposerFrame";
import { randomUUID } from "expo-crypto";
import { FlashList } from "@shopify/flash-list";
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
import { font, radius, space, touch } from "../../design/tokens";
import { usePalette, themedStyles } from "../../design/Theme";
import { loadWallet } from "../account";
import type { Catalog } from "../model";
import type { PickupPreference } from "../storefront/fulfilment";
import { WithdrawalForm, type PendingPickup } from "./WithdrawalForm";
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
  const [statement, setStatement] = useState<WalletStatement | null>(null);
  const [query, setQuery] = useState("");
  const [period, setPeriod] = useState<"all" | "week" | "month">("all");
  const [filter, setFilter] = useState<WalletFilter>("all");
  const [pickupFilter, setPickupFilter] = useState<PickupFilter>("all");
  const [selected, setSelected] = useState<WalletRecord | null>(null);
  const [submittedId, setSubmittedId] = useState<string>();
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [withdraw, setWithdraw] = useState(false);
  const [pending, setPending] = useState<PendingPickup | null>(null);
  const [notice, setNotice] = useState("");
  const [retries, setRetries] = useState(0);
  const key = "withdrawal." + owner;
  useEffect(() => {
    let active = true;
    void Promise.all([loadWallet(), vault.get<PendingPickup>(key)]).then(([wallet, draft]) => {
      if (!active) return;
      setStatement(wallet);
      if (receiptId && wallet) setSelected(pickupRecords(wallet.withdrawals).find((row) => row.id === receiptId) ?? null);
      else if (wallet) setSelected((record) => record?.withdrawal
        ? pickupRecords(wallet.withdrawals).find((row) => row.id === record.id) ?? null : record);
      setPending(draft ?? null);
      setFailed(false);
    }).catch(() => { if (active) setFailed(true); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [key, retries, receiptId]);
  const inRange = useMemo(() => {
    const from = period === "all" ? "" : recentDays(period === "week" ? 7 : 30).from;
    return (row: WalletRecord) => (!query || fold([row.reference, row.label, row.state].filter(Boolean).join(" ")).includes(fold(query))) &&
      (!from || (Number.isFinite(Date.parse(row.at)) && damascusDay(new Date(row.at)) >= from));
  }, [query, period]);
  const statementRows = useMemo(() => statement ? walletRecords(statement, filter).filter(inRange) : [], [statement, filter, inRange]);
  const pickupRows = useMemo(() => statement ? pickupRecords(statement.withdrawals).filter((row) => pickupFilter === "all" ||
    (pickupFilter === "cancelled" ? row.withdrawal?.cancelled_by_owner : row.status === pickupFilter && !row.withdrawal?.cancelled_by_owner)).filter(inRange) : [], [statement, pickupFilter, inRange]);
  // Both views stay mounted once visited, so switching never reloads or loses scroll; they cross-fade on one progress.
  const [mounted, setMounted] = useState({ statement: !pickups, pickups });
  const progress = useSharedValue(pickups ? 1 : 0);
  if (!mounted[pickups ? "pickups" : "statement"]) setMounted({ ...mounted, [pickups ? "pickups" : "statement"]: true });
  useEffect(() => {
    progress.set(withTiming(pickups ? 1 : 0, { duration: 200, easing: Easing.bezier(0.23, 1, 0.32, 1), reduceMotion: ReduceMotion.System }));
  }, [pickups, progress]);
  const statementFade = useAnimatedStyle(() => ({ opacity: 1 - progress.get(), transform: [{ scale: 1 - progress.get() * 0.015 }] }));
  const pickupsFade = useAnimatedStyle(() => ({ opacity: progress.get(), transform: [{ scale: 0.985 + progress.get() * 0.015 }] }));
  const rootRef = useRef<React.ComponentRef<typeof View>>(null);
  const statementCard = useRef<React.ComponentRef<typeof View>>(null);
  const pickupCard = useRef<React.ComponentRef<typeof View>>(null);
  const [origin, setOrigin] = useState<Rect | null>(null);
  useEffect(() => { composing?.(withdraw); return () => composing?.(false); }, [withdraw, composing]);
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
  const canPull = pickups && !!statement && !withdraw && (!!pending || !disabledReason);
  const dismissHint = useCallback(() => { if (hintToast.current) toasts.dismiss(hintToast.current); hintToast.current = 0; }, [toasts]);
  const hint = useCallback(() => {
    if (!canPull || selected || pullHints.shown >= 3) return;
    pullHints.shown += 1;
    // The web: under the screen's header (64 px), so Back and «طلبات القبض» stay in reach while it shows.
    hintToast.current = toasts.show({ title: pending ? "اسحبي الزر الذهبي للتحقق من طلبك" : "اسحبي لطلب قبض جديد", meaning: "info", durationMs: 3800, below: walletHintBelow(Platform.OS) });
  }, [canPull, selected, pending, toasts]);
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
      setNotice("ألغي طلب القبض وأُعيد كامل المبلغ إلى رصيدك المتاح.");
      onChange();
    } catch (problem) {
      setActionError((problem as Error).message || "تعذّر إلغاء الطلب. أعيدي المحاولة.");
    } finally {
      cancelRunning.current = false;
      setCancelling(false);
    }
  }
  const closeDetails = () => { setSelected(null); setSubmittedId(undefined); setCancelConfirm(false); setActionError(""); cancelOperation.current = undefined; };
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

  const openComposer = useCallback((turned = false) => {
    pullHints.shown = 3;
    setEditing(undefined);
    const card = (pickups ? pickupCard : statementCard).current;
    const root = rootRef.current;
    if (!card || !root) { setOrigin(null); setWithdraw(true); return; }
    root.measureInWindow((rx, ry, rw, rh) => card.measureInWindow((x, y, w, h) => {
      setOrigin(w > 0 ? { x: x - rx, y: y - ry, w, h, root: { w: rw, h: rh }, turned } : null);
      setWithdraw(true);
    }));
  }, [pickups]);
  const header = (view: "statement" | "pickups") => {
    const forPickups = view === "pickups";
    return (
      <View style={styles.header}>
        <BalanceCard ref={forPickups ? pickupCard : statementCard} statement={statement} loading={loading} hidden={hidden} pickups={forPickups} active={forPickups && pickups} away={withdraw}
          pending={!!pending} disabledReason={disabledReason} open={openComposer} grab={dismissHint} settled={hint} />
        {failed && forPickups === pickups && <Banner tone="warning" message="تعذّر تحميل آخر حركات الرصيد." action={{ title: "إعادة المحاولة", onPress: reload }} animate={false} />}
        {!statement && loading && <View accessibilityLabel="جارٍ تحميل كشف الحركات" accessibilityState={{ busy: true }} style={styles.header}>
          <Skeleton height={48} /><Skeleton height={76} /><Skeleton height={76} />
        </View>}
        {!statement && !loading && !failed && <Banner tone="info" message="يظهر كشف الرصيد بعد تفعيل السجل المالي." animate={false} />}
        {!!notice && forPickups === pickups && <Banner tone="success" message={notice} animate={false} />}
        <WalletTabs progress={progress} pickups={pickups} openStatement={openStatement} openPickups={openPickups} />
        {forPickups && statement && !pending && !!disabledReason && <Txt kind="small" tone="soft">{disabledReason}</Txt>}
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
    return <FlashList data={rows} keyExtractor={(row) => row.family + ":" + row.id}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={reload} tintColor={color.brand} />}
      contentContainerStyle={styles.page} ListHeaderComponent={header(view)}
      ListEmptyComponent={statement && !loading && !failed ? <Empty title={forPickups ? "لا توجد طلبات قبض" : "لا توجد حركات"} body={forPickups ? (pickupFilter === "all" ? "اسحبي الزر الذهبي للأسفل، أو اضغطي الزر، لإنشاء أول طلب قبض." : "لا توجد طلبات بهذه الحالة.") : "ستظهر الحركات المسجّلة في هذه الفئة هنا."}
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
      <View style={styles.screen}>
        {mounted.statement && <Animated.View pointerEvents={pickups ? "none" : "auto"} accessibilityElementsHidden={pickups} aria-hidden={pickups}
          importantForAccessibility={pickups ? "no-hide-descendants" : "auto"} style={[StyleSheet.absoluteFill, statementFade]}>{list("statement")}</Animated.View>}
        {mounted.pickups && <Animated.View pointerEvents={pickups ? "auto" : "none"} accessibilityElementsHidden={!pickups} aria-hidden={!pickups}
          importantForAccessibility={pickups ? "auto" : "no-hide-descendants"} style={[StyleSheet.absoluteFill, pickupsFade]}>{list("pickups")}</Animated.View>}
      </View>
      {selected && <Sheet title={selected.withdrawal ? "تفاصيل طلب القبض" : selected.label} onClose={closeDetails} busy={cancelling}>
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
          {selected.withdrawal.request_no != null && <Row label="رقم الطلب" value={String(selected.withdrawal.request_no)} />}
          {!!selected.state && <View style={styles.statusRow}>
            <Txt>الحالة</Txt>{animatedIcons ? <View style={styles.stageMark}>
              <PickupStateMark stage={pickupStage(selected.withdrawal)} size={28} color={color.brand} />
              <StateBadge label={selected.state} meaning={pickupMeaning(selected.status, selected.withdrawal?.cancelled_by_owner)} align="auto" />
            </View> : <StateBadge label={selected.state} meaning={pickupMeaning(selected.status, selected.withdrawal?.cancelled_by_owner)} align="auto" />}
          </View>}
          {!!selected.requested && <Row label="تاريخ طلب القبض" value={formatDate(selected.requested)} />}
          {!!destination && <Row label="منطقة التسليم" value={destination} />}
          {!submitted && <>
          {!!selected.withdrawal?.recipient_name && <Row label="المستلم" value={selected.withdrawal.recipient_name} />}
          {!!selected.withdrawal?.recipient_phone && <Row label="رقم التواصل" value={selected.withdrawal.recipient_phone} ltr />}
          {!!selected.withdrawal?.recipient_note && <Row label="ملاحظة التسليم" value={selected.withdrawal.recipient_note} />}
          {selected.withdrawal?.captain && <Row label="الكابتن" value={selected.withdrawal.captain} />}
          </>}
          <Row label={selected.status === "pending" ? "المبلغ المحجوز" : "المبلغ المطلوب"} value={money(selected.amount)} />
          {selected.withdrawal.fee != null && <Row label="أجرة توصيل القبض" value={money(selected.withdrawal.fee)} />}
          {selected.withdrawal.net != null && <View style={styles.net}>
            <Row label="صافي القبض" value={money(selected.withdrawal.net)} strong tone="brand" />
          </View>}
        </Card> : <>
          <Row label="المبلغ" value={money(selected.amount)} strong />
          {!!selected.reference && <Row label="الطلب" value={selected.reference} />}
        </>}
        {submitted ? <>
          {selected.status === "pending" && <Txt kind="small" tone="soft">حُجز مبلغ الطلب من رصيدك حتى التسليم أو الإلغاء.</Txt>}
          <Button title="عرض طلبات القبض" onPress={() => { closeDetails(); if (!pickups) openPickups(); }} />
          <Button title="عرض كشف الحركات" variant="ghost" onPress={() => { closeDetails(); if (pickups) openStatement(); }} />
        </> : <>
        {!!selected.detail && <Row label="السبب أو الملاحظة" value={selected.detail} />}
        {!!selected.investTransfer && !!openInvestReceipt && (
          <Button title="عرض إيصال التحويل" variant="secondary" onPress={() => { const transfer = selected.investTransfer!; closeDetails(); openInvestReceipt(transfer); }} />
        )}
        {!!selected.withdrawal?.stage_note && <Row label="ملاحظة الكابتن" value={selected.withdrawal.stage_note} />}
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
      {withdraw && statement && <WithdrawalForm registerClose={registerBack} front={<View><BalanceFace statement={statement} loading={false} hidden={hidden} ready={!disabledReason} pending={!!pending} withCord />{pickups && <CardPin />}</View>} origin={editing || pending ? null : origin} editing={editing} statement={statement} existing={pending} hidden={hidden} storageKey={key}
        catalog={catalog} preference={preference} requirePayout={requirePayout} onReview={setStatement}
        close={() => setWithdraw(false)} onPending={setPending}
        done={(next, request) => {
          setStatement(next);
          setPickupFilter("all");
          if (editing || pending?.edit) setNotice("حُفظ تعديل طلب القبض وسُوّي الحجز.");
          else if (request?.request_no) {
            setNotice("");
            setSubmittedId(request.id);
            setSelected(pickupRecords([request])[0]);
          } else setNotice("استُلم طلب القبض وحُجز المبلغ.");
          setWithdraw(false);
          setEditing(undefined);
          onChange();
        }} />}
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
  record: { ...rtlRow, borderRadius: radius.lg, padding: space.md, gap: space.sm, marginBottom: space.sm, minHeight: 68,
    borderWidth: 1, borderColor: color.line, backgroundColor: color.surface },
  pressed: { opacity: 0.74 },
  amountColumn: { alignItems: "flex-start", gap: 2, maxWidth: "43%" }, amount: { writingDirection: "ltr", textAlign: "left" },
  recordText: { flex: 1, minWidth: 0 },
  bold: { fontFamily: font.bold },
  statusRow: { ...rtlRow, justifyContent: "space-between", gap: space.sm },
  stageMark: { ...rtlRow, gap: space.sm },
  net: { backgroundColor: color.brandSoft, padding: space.sm, borderRadius: radius.sm },
}));
