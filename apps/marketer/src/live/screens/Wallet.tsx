import React, { useEffect, useMemo, useState } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { FlashList } from "@shopify/flash-list";
import { ArrowDownLeft, ArrowUpRight, ChevronLeft, Gift, ReceiptText, RotateCcw, Wallet as WalletIcon } from "lucide-react-native";
import { LinearGradient } from "expo-linear-gradient";
import { randomUUID } from "expo-crypto";
import Animated, { FadeIn, ReduceMotion } from "react-native-reanimated";
import { Banner, Button, Empty, Field, Row, Txt } from "../../design/kit";
import { MotionIcon } from "../../design/MotionIcon";
import { formatDate, formatMoney, formatDay } from "../../design/format";
import { font, radius, space, touch } from "../../design/tokens";
import { usePalette, themedStyles } from "../../design/Theme";
import { askForWithdrawal, loadWallet } from "../account";
import { ServerError } from "../api";
import { digits } from "../model";
import { vault } from "../vault";
import { rtlRow, Sheet } from "../storefront/controls";
import { walletFilters, walletRecords, type WalletFilter, type WalletRecord, type WalletStatement } from "../storefront/walletRecords";

const flowIcons = { sales: ArrowDownLeft, rewards: Gift, deductions: ArrowUpRight, returns: RotateCcw,
  withdrawals: ArrowUpRight, deposits: ArrowDownLeft, other: ReceiptText };
type Pending = { id: string; amount: number };
const filterKeys = Object.keys(walletFilters) as WalletFilter[];

export function WalletScreen({ owner, hidden, onChange }: { owner: string; hidden: boolean; onChange: () => void }) {
  const color = usePalette();
  const styles = useStyles();
  const [statement, setStatement] = useState<WalletStatement | null>(null);
  const [filter, setFilter] = useState<WalletFilter>("all");
  const [selected, setSelected] = useState<WalletRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [withdraw, setWithdraw] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const [notice, setNotice] = useState("");
  const [retries, setRetries] = useState(0);
  const key = "withdrawal." + owner;
  useEffect(() => {
    let active = true;
    void Promise.all([loadWallet(), vault.get<Pending>(key)]).then(([wallet, draft]) => {
      if (!active) return;
      setStatement(wallet);
      setPending(draft ?? null);
      setFailed(false);
    }).catch(() => { if (active) setFailed(true); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [key, retries]);
  const records = useMemo(() => statement ? walletRecords(statement, filter) : [], [statement, filter]);
  const money = (amount: number) => hidden ? "••••" : formatMoney(amount);
  const reload = () => { setLoading(true); setRetries((value) => value + 1); };

  return (
    <View style={styles.screen}>
      <Animated.View key={filter} entering={FadeIn.duration(210).reduceMotion(ReduceMotion.System)} style={styles.screen}>
        <FlashList data={records} keyExtractor={(row) => row.family + ":" + row.id}
          refreshControl={<RefreshControl refreshing={loading} onRefresh={reload} tintColor={color.brand} />}
          contentContainerStyle={styles.page}
          ListHeaderComponent={
            <View style={styles.header}>
              <LinearGradient colors={[color.brandDeep, color.brand]} style={styles.hero}>
                <View style={styles.titleRow}>
                  <MotionIcon icon={WalletIcon} size={23} color={color.goldSoft} />
                  <Txt kind="small" tone="onBrand">الرصيد المتاح</Txt>
                </View>
                <Txt kind="display" tone="onBrand" accessibilityRole="header">
                  {statement ? money(statement.balance) : loading ? "جارٍ التحميل…" : "الرصيد غير متاح"}
                </Txt>
                {statement && <Txt kind="small" tone="onBrand">محجوز لطلبات القبض {money(statement.held)}</Txt>}
              </LinearGradient>
              {failed && <Banner tone="warning" message="تعذّر تحميل آخر حركات الرصيد." action={{ title: "إعادة المحاولة", onPress: reload }} />}
              {!statement && !loading && !failed && <Banner tone="info" message="يظهر كشف الرصيد بعد تفعيل السجل المالي." />}
              {!!notice && <Banner tone="success" message={notice} />}
              {statement && (pending || statement.settings?.enabled) && (
                <Button title={pending ? "التحقق من طلب القبض" : "طلب قبض جديد"} onPress={() => setWithdraw(true)}
                  disabled={!pending && (failed || statement.balance <= 0)} />
              )}
              {statement && <>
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
          ListEmptyComponent={statement && !loading ? <Empty title="لا توجد حركات" body="ستظهر الحركات المسجّلة في هذه الفئة هنا." /> : undefined}
          renderItem={({ item }) => (
            <Pressable accessibilityRole="button" accessibilityLabel={item.reference ? `${item.label}، ${item.reference}` : item.label} onPress={() => setSelected(item)}
              style={({ pressed }) => [styles.record, pressed && styles.pressed]}>
              {({ pressed }) => <>
                <View style={styles.recordIcon}><MotionIcon icon={flowIcons[item.family]} color={color.brand} size={20} pressed={pressed} /></View>
                <View style={styles.recordText}>
                  <Txt kind="small" style={styles.bold} numberOfLines={1}>{item.label}</Txt>
                  <Txt kind="caption" tone="soft" numberOfLines={1}>{[item.reference, item.state ?? (item.reference ? formatDay(item.at) : formatDate(item.at))].filter(Boolean).join(" · ")}</Txt>
                </View>
                <Txt kind="small" tone={item.state ? "brand" : item.amount < 0 ? "danger" : "success"} style={styles.bold}>{money(item.amount)}</Txt>
                <ChevronLeft size={17} color={color.inkSoft} />
              </>}
            </Pressable>
          )}
        />
      </Animated.View>
      {selected && <Sheet title={selected.label} onClose={() => setSelected(null)}>
        <Row label="المبلغ" value={money(selected.amount)} strong />
        {!!selected.reference && <Row label="الطلب" value={selected.reference} />}
        {!!selected.state && <Row label="الحالة" value={selected.state} />}
        {!!selected.requested && <Row label="تاريخ طلب القبض" value={formatDate(selected.requested)} />}
        {selected.at !== selected.requested && <Row label={selected.state ? "تاريخ القرار" : "تاريخ الحركة"} value={formatDate(selected.at)} />}
        {!!selected.detail && <Row label="السبب أو الملاحظة" value={selected.detail} />}
      </Sheet>}
      {withdraw && statement && <WithdrawalForm statement={statement} existing={pending} hidden={hidden} storageKey={key}
        close={() => setWithdraw(false)} onPending={setPending}
        done={(next) => {
          setStatement(next);
          setNotice("استُلم طلب القبض. المبلغ محجوز حتى قرار الإدارة.");
          setWithdraw(false);
          onChange();
        }} />}
    </View>
  );
}

function WithdrawalForm({ statement, existing, storageKey, hidden, close, onPending, done }: {
  statement: WalletStatement; existing: Pending | null; storageKey: string; hidden: boolean; close: () => void;
  onPending: (value: Pending | null) => void; done: (statement: WalletStatement) => void;
}) {
  const [value, setValue] = useState(existing?.amount.toString() ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function send() {
    if (busy) return;
    const draft = existing ?? { id: randomUUID(), amount: Number(digits(value.trim()).replace("٫", ".")) };
    if (!existing && (!Number.isFinite(draft.amount) || draft.amount <= 0 || draft.amount > statement.balance ||
        Math.abs(draft.amount * 100 - Math.round(draft.amount * 100)) > 1e-7 || draft.amount < statement.settings.min)) {
      setError("أدخلي مبلغاً ضمن الحدّ الأدنى ورصيدك المتاح.");
      return;
    }
    setError("");
    setBusy(true);
    try {
      await vault.set(storageKey, draft);
      onPending(draft);
      const next = await askForWithdrawal(draft.id, draft.amount);
      await vault.remove(storageKey).catch(() => {});
      onPending(null);
      done(next);
    } catch (problem) {
      if (problem instanceof ServerError && problem.definitive) {
        await vault.remove(storageKey).catch(() => {});
        onPending(null);
      }
      setError((problem as Error).message || "تعذّر التحقق من طلب القبض. حاولي مجدداً.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Sheet title={existing ? "التحقق من طلب القبض" : "طلب قبض"} onClose={() => { if (!busy) close(); }}>
      <Row label="الرصيد المتاح" value={hidden ? "••••" : formatMoney(statement.balance)} />
      {!!statement.settings?.note && <Txt kind="small" tone="soft">{statement.settings.note}</Txt>}
      <Field label="المبلغ بالليرة السورية" ltr value={value} onChangeText={setValue} keyboardType="decimal-pad"
        editable={!existing && !busy} hint={!hidden && statement.settings?.min ? "الحد الأدنى " + formatMoney(statement.settings.min) : undefined} />
      {!!error && <Banner tone="warning" message={error} />}
      <Button send title={existing ? "التحقق من الطلب السابق" : "إرسال طلب القبض"} loading={busy} onPress={() => void send()} />
    </Sheet>
  );
}

const useStyles = themedStyles((color) => StyleSheet.create({
  screen: { flex: 1, minHeight: 0 },
  page: { paddingHorizontal: space.lg, paddingBottom: space.xl },
  header: { gap: space.md, paddingBottom: space.md },
  hero: { padding: space.xl, gap: space.sm, borderRadius: radius.xl },
  titleRow: { ...rtlRow, gap: space.sm },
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
