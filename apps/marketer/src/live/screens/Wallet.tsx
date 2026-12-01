import { damascusDay, recentDays } from "../storefront/calendar";
import { fold } from "../storefront/catalogue";
import { RtlRail } from "../storefront/RtlRail";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, RefreshControl, Share, StyleSheet, View } from "react-native";
import { randomUUID } from "expo-crypto";
import { FlashList } from "@shopify/flash-list";
import { ArrowUpRight, ChevronLeft, LockKeyhole, Wallet as WalletIcon } from "lucide-react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Banner, Button, Card, Chip, Empty, Field, Row, Skeleton, Txt } from "../../design/kit";
import { StateBadge } from "../parts";
import { pickupMeaning } from "../storefront/meaning";
import { Receipt } from "../../design/Receipt";
import { BrandLoading } from "../../design/BrandLoading";
import { ValuePulse } from "../../design/ValuePulse";
import { cancelPickup } from "../pickupApi";
import { confirmOnDevice } from "../authProtection";
import { MotionIcon } from "../../design/MotionIcon";
import { MoneyFlowIcon } from "../storefront/MoneyFlowIcon";
import { walletFlow } from "../storefront/walletFlow";
import { formatDate, formatMoney, formatDay } from "../../design/format";
import { font, radius, space, touch } from "../../design/tokens";
import { usePalette, themedStyles } from "../../design/Theme";
import { loadWallet } from "../account";
import type { Catalog } from "../model";
import type { PickupPreference } from "../storefront/fulfilment";
import { WithdrawalForm, type PendingPickup } from "./WithdrawalForm";
import { vault } from "../vault";
import { rtlRow, Sheet } from "../storefront/controls";
import { pickupRecords, walletFilters, walletRecords, type WalletFilter, type WalletRecord, type WalletStatement, type Withdrawal } from "../storefront/walletRecords";

const pickupEventLabels: Record<string, string> = {
  created: "إرسال طلب القبض", edited: "تعديل طلب القبض", assigned: "تغيير الإسناد", waiting: "العودة للانتظار",
  in_progress: "بدء التنفيذ", no_answer: "لم يتم الرد", closed: "تعذّر الوصول", other: "ملاحظة الكابتن",
  cancelled: "إلغاء طلب القبض", rejected: "رفض طلب القبض", paid: "صرف طلب القبض",
};
const pickupFilters = { all: "الكل", pending: "قيد المتابعة", paid: "المصروفة", rejected: "المرفوضة", cancelled: "الملغاة" } as const;
type PickupFilter = keyof typeof pickupFilters;
const pickupFilterKeys = Object.keys(pickupFilters) as PickupFilter[];
const filterKeys = Object.keys(walletFilters) as WalletFilter[];

export function WalletScreen({ owner, hidden, catalog, preference, onChange, receiptId, requirePayout, pickups, openPickups, openStatement }: {
  pickups: boolean; openPickups: () => void; openStatement: () => void;
  owner: string; hidden: boolean; catalog: Catalog; preference: PickupPreference; onChange: () => void; receiptId?: string; requirePayout: boolean;
}) {
  const color = usePalette();
  const styles = useStyles();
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
  const records = useMemo(() => {
    if (!statement) return [];
    const rows = !pickups ? walletRecords(statement, filter) : pickupRecords(statement.withdrawals).filter((row) => pickupFilter === "all" ||
      (pickupFilter === "cancelled" ? row.withdrawal?.cancelled_by_owner : row.status === pickupFilter && !row.withdrawal?.cancelled_by_owner));
    const from = period === "all" ? "" : recentDays(period === "week" ? 7 : 30).from;
    return rows.filter((row) => (!query || fold([row.reference, row.label, row.state].filter(Boolean).join(" ")).includes(fold(query))) &&
      (!from || (Number.isFinite(Date.parse(row.at)) && damascusDay(new Date(row.at)) >= from)));
  }, [statement, pickups, filter, pickupFilter, query, period]);
  const disabledReason = !statement || !statement.settings?.enabled ? "إنشاء طلبات القبض غير مفعّل من الإدارة حالياً."
    : statement.balance <= 0 ? "تحتاجين إلى رصيد متاح لإنشاء طلب قبض."
    : statement.balance < statement.settings.min || statement.balance <= (statement.settings.fee ?? 0)
      ? "الرصيد المتاح لا يكفي لتغطية الأجرة والحد الأدنى لطلب القبض." : "";
  const money = (amount: number) => hidden ? "••••" : formatMoney(amount);
  const reload = () => { setLoading(true); setRetries((value) => value + 1); };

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

  return (
    <View testID="wallet-screen" style={styles.screen}>
      <View style={styles.screen}>
        <FlashList data={records} keyExtractor={(row) => row.family + ":" + row.id}
          refreshControl={<RefreshControl refreshing={loading} onRefresh={reload} tintColor={color.brand} />}
          contentContainerStyle={styles.page}
          ListHeaderComponent={
            <View style={styles.header}>
              <LinearGradient colors={[color.heroFrom, color.heroTo]} style={styles.hero}>
                <View style={styles.titleRow}>
                  <MotionIcon icon={WalletIcon} size={23} color={color.goldSoft} />
                  <Txt kind="small" tone="onHero">الرصيد المتاح</Txt>
                </View>
                <ValuePulse value={hidden ? "hidden" : statement?.balance ?? "unavailable"}>
                <Txt kind="title" tone="onHero" accessibilityRole="header">
                  {statement ? money(statement.balance) : loading ? "جارٍ التحميل…" : "الرصيد غير متاح"}
                </Txt>
                </ValuePulse>
                {!statement && loading && <BrandLoading compact size={32} onHero label="نحمّل رصيدك وحركاتك…" />}
                {statement && <View style={styles.held}><LockKeyhole size={16} color={color.heroMuted} /><Txt kind="small" tone="onHero">محجوز لطلبات القبض {money(statement.held)}</Txt></View>}
                {statement && <Pressable accessibilityRole="button" accessibilityLabel={pending ? "التحقق من طلب القبض" : pickups ? "إنشاء طلب قبض" : "طلب قبض جديد"}
                  accessibilityState={{ disabled: !pending && (failed || !!disabledReason) }} disabled={!pending && (failed || !!disabledReason)}
                  onPress={() => { setEditing(undefined); setWithdraw(true); }} style={({ pressed }) => [styles.create, pressed && styles.pressed, !pending && (failed || !!disabledReason) && { opacity: 0.5 }]}>
                  <Txt kind="small" style={{ color: color.heroFrom, fontFamily: font.bold }}>{pending ? "التحقق من طلب القبض" : pickups ? "إنشاء طلب قبض" : "طلب قبض جديد"}</Txt>
                  <MotionIcon icon={ArrowUpRight} color={color.heroFrom} size={22} />
                </Pressable>}
              </LinearGradient>
              {failed && <Banner tone="warning" message="تعذّر تحميل آخر حركات الرصيد." action={{ title: "إعادة المحاولة", onPress: reload }} animate={false} />}
              {!statement && loading && <View accessibilityLabel="جارٍ تحميل كشف الحركات" accessibilityState={{ busy: true }} style={styles.header}>
                <Skeleton height={48} />
                <Skeleton height={76} />
                <Skeleton height={76} />
              </View>}
              {!statement && !loading && !failed && <Banner tone="info" message="يظهر كشف الرصيد بعد تفعيل السجل المالي." animate={false} />}
              {!!notice && <Banner tone="success" message={notice} animate={false} />}
              <View style={styles.tabs}>
                <Pressable accessibilityRole="button" accessibilityLabel="كشف الحركات" accessibilityState={{ selected: !pickups }} onPress={() => { if (pickups) openStatement(); }} style={[styles.tab, !pickups && styles.tabSelected]}>
                  <Txt kind="small" tone={!pickups ? "onBrand" : "brand"}>كشف الحركات</Txt>
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel="سجل طلبات القبض" accessibilityState={{ selected: pickups }} onPress={() => { if (!pickups) openPickups(); }} style={[styles.tab, pickups && styles.tabSelected]}>
                  <Txt kind="small" tone={pickups ? "onBrand" : "brand"}>طلبات القبض</Txt>
                </Pressable>
              </View>
              {statement && !pending && !!disabledReason && <Txt kind="small" tone="soft">{disabledReason}</Txt>}
              {statement && <>
                <Field label="بحث في السجل" value={query} onChangeText={setQuery} placeholder="رقم العملية أو نوع الحركة" />
                <View style={styles.titleRow}>
                  {([['all', 'كل الفترات'], ['week', '٧ أيام'], ['month', '٣٠ يوماً']] as const).map(([key, title]) => <Chip key={key} title={title} active={period === key} onPress={() => setPeriod(key)} />)}
                </View>
              </>}
              {pickups && statement && <>
                <Txt kind="title" accessibilityRole="header">سجل طلبات القبض</Txt>
                {statement.withdrawals.length >= 50 && <Txt kind="caption" tone="soft">يعرض السجل أحدث ٥٠ طلب قبض.</Txt>}
                <RtlRail contentContainerStyle={styles.filters} testID="pickup-filter-strip">
                  {pickupFilterKeys.map((status) => <Chip key={status} title={pickupFilters[status]}
                    active={pickupFilter === status} onPress={() => setPickupFilter(status)} />)}
                </RtlRail>
              </>}
              {!pickups && statement && <>
                <Txt kind="title" accessibilityRole="header">كشف الحركات</Txt>
                <RtlRail contentContainerStyle={styles.filters}>
                  {filterKeys.map((category) => (
                    <Pressable key={category} accessibilityRole="button" accessibilityLabel={walletFilters[category]}
                      accessibilityState={{ selected: category === filter }} onPress={() => setFilter(category)}
                      style={[styles.filter, filter === category && styles.filterSelected]}>
                      <Txt kind="small" tone={filter === category ? "onBrand" : "brand"}>{walletFilters[category]}</Txt>
                    </Pressable>
                  ))}
                </RtlRail>
              </>}
            </View>
          }
          ListEmptyComponent={statement && !loading && !failed ? <Empty title={pickups ? "لا توجد طلبات قبض" : "لا توجد حركات"} body={pickups ? (pickupFilter === "all" ? "بعد إرسال أول طلب، يمكنك متابعة حالته هنا." : "لا توجد طلبات بهذه الحالة.") : "ستظهر الحركات المسجّلة في هذه الفئة هنا."} /> : undefined}
          renderItem={({ item }) => (
            <Pressable accessibilityRole="button" accessibilityLabel={item.reference ? `${item.label}، ${item.reference}` : item.label} onPress={() => { setSelected(item); setCancelConfirm(false); setActionError(""); }}
              style={({ pressed }) => [styles.record, pressed && styles.pressed]}>
              {({ pressed }) => <>
                <MoneyFlowIcon row={item} pressed={pressed} />
                <View style={styles.recordText}>
                  <Txt kind="small" style={styles.bold} numberOfLines={1}>{pickups ? item.reference ?? item.label : item.label}</Txt>
                  <Txt kind="caption" tone="soft" numberOfLines={1}>{pickups ? [item.state, formatDay(item.at)].join(" · ") : [item.reference, item.state ?? (item.reference ? formatDay(item.at) : formatDate(item.at))].filter(Boolean).join(" · ")}</Txt>
                  {pickups && item.withdrawal?.net != null && <Txt kind="caption" tone="soft">الصافي {money(item.withdrawal.net)}</Txt>}
                </View>
                <View style={styles.amountColumn}>
                  <Txt kind="small" tone={walletFlow(item).tone} style={[styles.bold, styles.amount]}>{hidden ? "••••" : walletFlow(item).prefix + formatMoney(Math.abs(item.amount))}</Txt>
                  <Txt kind="caption" tone={walletFlow(item).tone} style={styles.amount}>{walletFlow(item).label}</Txt>
                </View>
                <ChevronLeft size={17} color={color.inkSoft} />
              </>}
            </Pressable>
          )}
        />
      </View>
      {selected && <Sheet title={selected.withdrawal ? "تفاصيل طلب القبض" : selected.label} onClose={closeDetails} busy={cancelling}>
        {submitted && <Banner tone="success" message="تم إرسال طلب القبض" animate={false} />}
        {selected.status === "paid" ? <>
          <Receipt title={selected.withdrawal?.request_no ? `إيصال طلب القبض رقم ${selected.withdrawal.request_no}` : "إيصال صرف طلب القبض"}
            number={selected.withdrawal?.request_no ?? "—"} rows={receiptRows} />
          <Button title="مشاركة الإيصال" variant="secondary" disabled={hidden} onPress={() => void Share.share({
            message: [`إيصال NatureCare · طلب القبض ${selected.withdrawal?.request_no ?? ""}`,
              ...receiptRows.map((row) => `${row.label} — ${row.value}`)].join("\n"),
          }).catch(() => setActionError("تعذّرت مشاركة الإيصال. حاولي مجدداً."))} />
        </> : selected.withdrawal ? <Card>
          {selected.withdrawal.request_no != null && <Row label="رقم الطلب" value={String(selected.withdrawal.request_no)} />}
          {!!selected.state && <View style={styles.statusRow}>
            <Txt>الحالة</Txt><StateBadge label={selected.state} meaning={pickupMeaning(selected.status, selected.withdrawal?.cancelled_by_owner)} align="auto" />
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
            onPress={() => { setEditing(selected.withdrawal); closeDetails(); setWithdraw(true); }} />}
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
      {withdraw && statement && <WithdrawalForm editing={editing} statement={statement} existing={pending} hidden={hidden} storageKey={key}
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

const useStyles = themedStyles((color) => StyleSheet.create({
  screen: { flex: 1, minHeight: 0 },
  page: { paddingHorizontal: space.lg, paddingBottom: space.xl },
  header: { gap: space.md, paddingBottom: space.md },
  hero: { padding: space.lg, gap: space.sm, borderRadius: radius.xl, minHeight: touch * 4 },
  held: { ...rtlRow, gap: space.xs, flexWrap: "wrap" },
  create: { ...rtlRow, justifyContent: "center", gap: space.sm, marginTop: space.sm, paddingHorizontal: space.md, paddingVertical: space.sm, minHeight: touch, borderRadius: radius.pill, backgroundColor: color.onHero },
  tabs: { ...rtlRow, gap: space.xs, padding: space.xs, borderRadius: radius.pill, backgroundColor: color.brandSoft },
  tab: { flex: 1, minHeight: touch, paddingHorizontal: space.sm, paddingVertical: space.xs, justifyContent: "center", alignItems: "center", borderRadius: radius.pill },
  tabSelected: { backgroundColor: color.brand },
  titleRow: { ...rtlRow, gap: space.sm },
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
  net: { backgroundColor: color.brandSoft, padding: space.sm, borderRadius: radius.sm },
}));
