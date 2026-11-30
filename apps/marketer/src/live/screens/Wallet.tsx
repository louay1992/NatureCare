import React, { useEffect, useMemo, useState } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { FlashList } from "@shopify/flash-list";
import { ArrowDownLeft, ArrowUpRight, ChevronLeft, Gift, ReceiptText, RotateCcw, Wallet as WalletIcon } from "lucide-react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Banner, Button, Chip, Empty, Row, Txt } from "../../design/kit";
import { MotionIcon } from "../../design/MotionIcon";
import { formatDate, formatMoney, formatDay } from "../../design/format";
import { font, radius, space, touch } from "../../design/tokens";
import { usePalette, themedStyles } from "../../design/Theme";
import { loadWallet } from "../account";
import type { Catalog } from "../model";
import type { PickupPreference } from "../storefront/fulfilment";
import { WithdrawalForm, type PendingPickup } from "./WithdrawalForm";
import { vault } from "../vault";
import { rtlRow, Sheet } from "../storefront/controls";
import { pickupRecords, walletFilters, walletRecords, type WalletFilter, type WalletRecord, type WalletStatement } from "../storefront/walletRecords";

const flowIcons = { sales: ArrowDownLeft, rewards: Gift, deductions: ArrowUpRight, returns: RotateCcw,
  withdrawals: ArrowUpRight, deposits: ArrowDownLeft, other: ReceiptText };
const pickupFilters = { all: "الكل", pending: "قيد المتابعة", paid: "المصروفة", rejected: "المرفوضة" } as const;
type PickupFilter = keyof typeof pickupFilters;
const pickupFilterKeys = Object.keys(pickupFilters) as PickupFilter[];
const filterKeys = Object.keys(walletFilters) as WalletFilter[];

export function WalletScreen({ owner, hidden, catalog, preference, onChange, receiptId, requirePayout, pickups, openPickups }: {
  pickups: boolean; openPickups: () => void;
  owner: string; hidden: boolean; catalog: Catalog; preference: PickupPreference; onChange: () => void; receiptId?: string; requirePayout: boolean;
}) {
  const color = usePalette();
  const styles = useStyles();
  const [statement, setStatement] = useState<WalletStatement | null>(null);
  const [filter, setFilter] = useState<WalletFilter>("all");
  const [pickupFilter, setPickupFilter] = useState<PickupFilter>("all");
  const [selected, setSelected] = useState<WalletRecord | null>(null);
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
      setPending(draft ?? null);
      setFailed(false);
    }).catch(() => { if (active) setFailed(true); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [key, retries, receiptId]);
  const records = useMemo(() => {
    if (!statement) return [];
    if (!pickups) return walletRecords(statement, filter);
    return pickupRecords(statement.withdrawals).filter((row) => pickupFilter === "all" || row.status === pickupFilter);
  }, [statement, pickups, filter, pickupFilter]);
  const disabledReason = !statement || !statement.settings?.enabled ? "إنشاء طلبات القبض غير مفعّل من الإدارة حالياً."
    : statement.balance <= 0 ? "تحتاجين إلى رصيد متاح لإنشاء طلب قبض."
    : statement.balance < statement.settings.min || statement.balance <= (statement.settings.fee ?? 0)
      ? "الرصيد المتاح لا يكفي لتغطية الأجرة والحد الأدنى لطلب القبض." : "";
  const money = (amount: number) => hidden ? "••••" : formatMoney(amount);
  const reload = () => { setLoading(true); setRetries((value) => value + 1); };

  return (
    <View style={styles.screen}>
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
                <Txt kind="display" tone="onHero" accessibilityRole="header">
                  {statement ? money(statement.balance) : loading ? "جارٍ التحميل…" : "الرصيد غير متاح"}
                </Txt>
                {statement && <Txt kind="small" tone="onHero">محجوز لطلبات القبض {money(statement.held)}</Txt>}
              </LinearGradient>
              {failed && <Banner tone="warning" message="تعذّر تحميل آخر حركات الرصيد." action={{ title: "إعادة المحاولة", onPress: reload }} animate={false} />}
              {!statement && !loading && !failed && <Banner tone="info" message="يظهر كشف الرصيد بعد تفعيل السجل المالي." animate={false} />}
              {/* The acknowledgement must render immediately when the Android submission sheet closes. */}
              {!!notice && <Banner tone="success" message={notice} animate={false} />}
              {!pickups && <Button title="سجل طلبات القبض" variant="secondary" onPress={openPickups} />}
              {statement && (
                <Button title={pending ? "التحقق من طلب القبض" : pickups ? "إنشاء طلب قبض" : "طلب قبض جديد"} onPress={() => setWithdraw(true)}
                  disabled={!pending && (failed || !!disabledReason)} />
              )}
              {statement && !pending && !!disabledReason && <Txt kind="small" tone="soft">{disabledReason}</Txt>}
              {pickups && statement && <>
                <Txt kind="title" accessibilityRole="header">سجل طلبات القبض</Txt>
                {statement.withdrawals.length >= 50 && <Txt kind="caption" tone="soft">يعرض السجل أحدث ٥٠ طلب قبض.</Txt>}
                <View style={styles.pickupFilters}>
                  {pickupFilterKeys.map((status) => <Chip key={status} title={pickupFilters[status]}
                    active={pickupFilter === status} onPress={() => setPickupFilter(status)} />)}
                </View>
              </>}
              {!pickups && statement && <>
                <Txt kind="title" accessibilityRole="header">كشف الحركات</Txt>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.rtlScroll} contentContainerStyle={styles.filters}>
                  {filterKeys.map((category) => (
                    <Pressable key={category} accessibilityRole="button" accessibilityLabel={walletFilters[category]}
                      accessibilityState={{ selected: category === filter }} onPress={() => setFilter(category)}
                      style={[styles.filter, filter === category && styles.filterSelected]}>
                      <Txt kind="small" tone={filter === category ? "onBrand" : "brand"}>{walletFilters[category]}</Txt>
                    </Pressable>
                  ))}
                </ScrollView>
              </>}
            </View>
          }
          ListEmptyComponent={statement && !loading && !failed ? <Empty title={pickups ? "لا توجد طلبات قبض" : "لا توجد حركات"} body={pickups ? (pickupFilter === "all" ? "بعد إرسال أول طلب، يمكنك متابعة حالته هنا." : "لا توجد طلبات بهذه الحالة.") : "ستظهر الحركات المسجّلة في هذه الفئة هنا."} /> : undefined}
          renderItem={({ item }) => (
            <Pressable accessibilityRole="button" accessibilityLabel={item.reference ? `${item.label}، ${item.reference}` : item.label} onPress={() => setSelected(item)}
              style={({ pressed }) => [styles.record, pressed && styles.pressed]}>
              {({ pressed }) => <>
                <View style={styles.recordIcon}><MotionIcon icon={flowIcons[item.family]} color={color.brand} size={20} pressed={pressed} /></View>
                <View style={styles.recordText}>
                  <Txt kind="small" style={styles.bold} numberOfLines={1}>{pickups ? item.reference ?? item.label : item.label}</Txt>
                  <Txt kind="caption" tone="soft" numberOfLines={1}>{pickups ? [item.state, formatDay(item.requested ?? item.at)].join(" · ") : [item.reference, item.state ?? (item.reference ? formatDay(item.at) : formatDate(item.at))].filter(Boolean).join(" · ")}</Txt>
                  {pickups && item.withdrawal?.net != null && <Txt kind="caption" tone="soft">الصافي {money(item.withdrawal.net)}</Txt>}
                </View>
                <Txt kind="small" tone={item.state ? "brand" : item.amount < 0 ? "danger" : "success"} style={styles.bold}>{money(item.amount)}</Txt>
                <ChevronLeft size={17} color={color.inkSoft} />
              </>}
            </Pressable>
          )}
        />
      </View>
      {selected && <Sheet title={selected.label} onClose={() => setSelected(null)}>
        <Row label="المبلغ" value={money(selected.amount)} strong />
        {!!selected.reference && <Row label="الطلب" value={selected.reference} />}
        {!!selected.state && <Row label="الحالة" value={selected.state} />}
        {selected.withdrawal?.area && <Row label="المنطقة" value={selected.withdrawal.area} />}
        {selected.withdrawal?.captain && <Row label="الكابتن" value={selected.withdrawal.captain} />}
        {selected.withdrawal?.fee != null && <Row label="أجرة التوصيل" value={money(selected.withdrawal.fee)} />}
        {selected.withdrawal?.net != null && <Row label={selected.status === "paid" ? "صافي الاستلام" : "الصافي عند التسليم"}
          value={money(selected.withdrawal.net)} strong /> }
        {selected.status === "paid" && selected.withdrawal?.request_no && <Banner tone="success" message={`إيصال طلب القبض رقم ${selected.withdrawal.request_no}`} animate={false} /> }
        {!!selected.requested && <Row label="تاريخ طلب القبض" value={formatDate(selected.requested)} />}
        {selected.at !== selected.requested && <Row label={selected.state ? "تاريخ القرار" : "تاريخ الحركة"} value={formatDate(selected.at)} />}
        {!!selected.detail && <Row label="السبب أو الملاحظة" value={selected.detail} />}
      </Sheet>}
      {withdraw && statement && <WithdrawalForm statement={statement} existing={pending} hidden={hidden} storageKey={key}
        catalog={catalog} preference={preference} requirePayout={requirePayout} onReview={setStatement}
        close={() => setWithdraw(false)} onPending={setPending}
        done={(next, request) => {
          setStatement(next);
          setPickupFilter("all");
          setNotice(request?.request_no ? `استُلم طلب القبض رقم ${request.request_no}، وحُجز كامل المبلغ.` : "استُلم طلب القبض وحُجز المبلغ.");
          setWithdraw(false);
          onChange();
        }} />}
    </View>
  );
}

const useStyles = themedStyles((color) => StyleSheet.create({
  screen: { flex: 1, minHeight: 0 },
  page: { paddingHorizontal: space.lg, paddingBottom: space.xl },
  header: { gap: space.md, paddingBottom: space.md },
  hero: { padding: space.xl, gap: space.sm, borderRadius: radius.xl },
  titleRow: { ...rtlRow, gap: space.sm },
  pickupFilters: { ...rtlRow, flexWrap: "wrap", gap: space.xs },
  filters: { gap: space.sm },
  rtlScroll: { direction: "rtl" },
  filter: { minHeight: touch, justifyContent: "center", paddingHorizontal: space.md, borderRadius: radius.pill, backgroundColor: color.brandSoft },
  filterSelected: { backgroundColor: color.brand },
  record: { ...rtlRow, borderRadius: radius.lg, padding: space.md, gap: space.sm, marginBottom: space.sm, minHeight: 68,
    borderWidth: 1, borderColor: color.line, backgroundColor: color.surface },
  pressed: { opacity: 0.74 },
  recordIcon: { width: 39, height: 39, borderRadius: 13, alignItems: "center", justifyContent: "center", backgroundColor: color.brandSoft },
  recordText: { flex: 1, minWidth: 0 },
  bold: { fontFamily: font.bold },
}));
