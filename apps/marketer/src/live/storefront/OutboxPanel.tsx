import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import { Landing } from "@naturecare/ui";
import { ArrowLeft, CloudUpload, X } from "lucide-react-native";
import Animated, { FadeOut, LinearTransition, ReduceMotion } from "react-native-reanimated";
import { Banner, Button, Row, Txt } from "../../design/kit";
import { formatDate, formatMoney, formatPhone, isolateLtr } from "../../design/format";
import { continuous, font, space, touch } from "../../design/tokens";
import { themedStyles, usePalette } from "../../design/Theme";
import { StateBadge } from "../parts";
import { asksFirst, customerTotal, outboxCounts, outboxStates, ordersCount, type OutboxEntry } from "./outboxModel";
import { PriceChangeRows } from "./PriceChange";
import { orderMargin, priceChange } from "./reconfirm";
import { rtlRow, Sheet } from "./controls";

export type OutboxActions = {
  retry: (id: string) => void;
  /** `regular`: without the Express she had chosen. */
  accept: (id: string, regular?: boolean) => void;
  discard: (id: string) => Promise<void>;
  resume: (entry: OutboxEntry) => void;
  openOrder: (id: string) => void;
};

// Saved orders at the top of «طلباتي»: each card says where it is (waiting for a connection, sending, sent, failed,
// needs her review) with the shared four-meaning badge, and offers the next step for that state only.
export function OutboxPanel({ entries, hideAmounts, actions, offline }: { entries: OutboxEntry[]; hideAmounts: boolean; actions: OutboxActions; offline: boolean }) {
  const styles = useStyles();
  const color = usePalette();
  const [discarding, setDiscarding] = useState<OutboxEntry>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // The discard sheet leaves with its own exit (as from ✕, the scrim or Back) once it is no longer busy; its onClose
  // then forgets the entry.
  const sheet = useRef<(() => void) | null>(null);
  const [closing, setClosing] = useState(false);
  useEffect(() => { if (closing && !busy) sheet.current?.(); }, [closing, busy]);
  // Hiding a sent order from the phone: one at a time, and a failure is said above the list.
  const [hiding, setHiding] = useState<string>();
  const [hideError, setHideError] = useState("");
  const discardSheet = discarding && <Sheet title="حذف الطلب المحفوظ" busy={busy} closeRef={sheet} onClose={() => { setDiscarding(undefined); setClosing(false); }}>
    <Txt selectable>{discarding.packet.p_customer.name} · {isolateLtr(formatPhone(discarding.packet.p_customer.phone))}</Txt>
    <Txt tone="soft">{discarding.lines.map((l) => `${l.name} × ${l.qty}`).join("، ")}</Txt>
    {discarding.reached && discarding.state !== "failed"
      ? <Banner tone="warning" message="سبق أن خرج هذا الطلب من الهاتف وربما وصل إلى النظام قبل انقطاع الاتصال. بعد الحذف راجعي «طلباتي» حين يعود الاتصال." />
      : <Banner tone="info" message="لن يُرسل هذا الطلب، ولا يمكن استعادته بعد الحذف." />}
    {!!error && <Banner tone="danger" message={error} />}
    <Button title="الإبقاء على الطلب" variant="secondary" disabled={busy} onPress={() => sheet.current?.()} />
    <Button title="حذف الطلب نهائياً" variant="danger" loading={busy} onPress={() => {
      setBusy(true);
      void actions.discard(discarding.id).then(() => setClosing(true))
        .catch(() => setError("تعذّر الحذف من الهاتف. حاولي مجدداً."))
        .finally(() => setBusy(false));
    }} />
  </Sheet>;
  const hide = (id: string) => {
    if (hiding) return;
    setHiding(id);
    setHideError("");
    void actions.discard(id).catch(() => setHideError("تعذّر الإخفاء من الهاتف. حاولي مجدداً.")).finally(() => setHiding(undefined));
  };
  const counts = outboxCounts(entries);
  const waiting = entries.filter((entry) => entry.state === "queued" || entry.state === "sending");
  // The sheet keeps its place in the tree whether or not the panel shows: when the last saved order is deleted the panel
  // goes, and the sheet still leaves with its own exit instead of being remounted or cut off.
  return <>
    {entries.length > 0 && <View style={styles.panel} testID="outbox-panel">
      <View style={styles.head}>
        <CloudUpload size={18} color={color.brand} aria-hidden />
        <Txt kind="heading" accessibilityRole="header" style={styles.flex} numberOfLines={1}>طلبات محفوظة</Txt>
        {counts.waiting > 0 && <Txt kind="caption" tone="soft">{ordersCount(counts.waiting)} بالانتظار</Txt>}
      </View>
      {offline && counts.waiting > 0 && <Txt kind="caption" tone="soft">{waiting.every(asksFirst) ? ""
        : "تُرسل تلقائياً بالترتيب حين يعود الاتصال، بالمعرّف نفسه فلا يتكرر أي طلب. "}{waiting.some(asksFirst) ? "ما اخترتِ له Express نعرض لك شروطه حين يعود الاتصال، ولا يُرسل قبل تأكيدك." : ""}</Txt>}
      {!!hideError && <Banner tone="danger" message={hideError} />}
      {entries.map((entry) => (
        <Animated.View key={entry.id} exiting={FadeOut.duration(160).reduceMotion(ReduceMotion.System)} layout={LinearTransition.duration(220).reduceMotion(ReduceMotion.System)}><Landing from="below" ms={220}>
          <OutboxCard entry={entry} hideAmounts={hideAmounts} actions={actions} discard={() => { setError(""); setClosing(false); setDiscarding(entry); }}
            hide={() => hide(entry.id)} hiding={hiding === entry.id} />
        </Landing></Animated.View>
      ))}
    </View>}
    {discardSheet}
  </>;
}

export function OutboxCard({ entry, hideAmounts, actions, discard, hide, hiding = false, receipt = false }: {
  entry: OutboxEntry; hideAmounts: boolean; actions: OutboxActions; discard?: () => void; receipt?: boolean;
  /** Hides a sent order from the phone (the panel reports a failure); without it the × calls the action directly. */
  hide?: () => void;
  /** That hide is running: the × waits. */
  hiding?: boolean;
}) {
  const styles = useStyles();
  const color = usePalette();
  const state = outboxStates[entry.state];
  const money = (n: number | null) => (hideAmounts ? "••••" : n == null ? "يُحسب عند الإرسال" : formatMoney(n));
  const pieces = entry.lines.reduce((a, l) => a + l.qty, 0);
  // What moved since she kept it, line by line (an entry kept by an older build holds only its totals).
  const moved = entry.review?.change ?? (entry.priced && entry.review?.priced ? priceChange(entry.priced, entry.review.priced) : null);
  const { express, review } = entry, asks = asksFirst(entry), before = customerTotal(entry);
  const regularProfit = express && review?.priced ? orderMargin(review.priced) : null;
  return (
    <View style={[styles.card, entry.state === "failed" && { borderColor: color.danger }, entry.state === "review" && { borderColor: color.warning }]}
      accessible={false}>
      <View style={styles.row}>
        <View style={styles.flex}>
          <Txt kind="heading" numberOfLines={1}>{entry.packet.p_customer.name}</Txt>
          <Txt kind="caption" tone="soft" numberOfLines={1}>{pieces} قطعة · {entry.place || "المنطقة المختارة"}</Txt>
        </View>
        <View style={styles.status}>
          {entry.state === "sending" && <ActivityIndicator size="small" color={color.info} />}
          <StateBadge label={asks && entry.state === "sending" ? "جارٍ التحقق" : state.label} meaning={state.meaning} align="auto" />
        </View>
      </View>
      <Txt kind="small" tone="soft" numberOfLines={receipt ? undefined : 2}>{entry.lines.map((l) => `${l.name} × ${l.qty}`).join("، ")}</Txt>
      {entry.state !== "review" && <Row label={entry.packet.p_revision ? "المطلوب من الزبون" : "المطلوب من الزبون (تقديري)"} value={money(before)} numeric />}
      {express && entry.state !== "review" && <Txt kind="small" tone="soft" testID="outbox-express">
        {`Express · الفرق ${express.extra ? money(express.extra) : "يُحسب عند الاتصال"} ${express.payer === "profit" ? "من ربحك" : "على الزبون"}${asks ? ". يُرسل بعد تأكيدك شروطه حين يعود الاتصال." : ""}`}</Txt>}
      <Txt kind="caption" tone="faint">حُفظ {formatDate(new Date(entry.createdAt).toISOString())}{entry.attempts ? ` · محاولات الإرسال ${entry.attempts}` : ""}</Txt>
      {entry.state === "queued" && !!entry.error && <Txt kind="caption" tone="warning">{entry.error}</Txt>}
      {entry.state === "blocked" && <Banner tone="warning" animate={false} message="لن نرسل هذا الطلب تلقائياً. راجعي طلباتك مع الإدارة قبل إنشاء طلب جديد." />}
      {entry.state === "failed" && <Banner tone="danger" animate={false} message={`رفض النظام الطلب: ${entry.error ?? "سبب غير معروف"}`} />}
      {entry.state === "review" && entry.review && <View style={styles.review}>
        <Txt kind="small" tone="warning" style={styles.bold}>{entry.review.reason}</Txt>
        {moved ? <PriceChangeRows change={moved} total="المطلوب من الزبون" money={money} profit={money} testID="outbox-change" /> : <>
          <Row label="عند الحفظ" value={money(entry.expected.total)} numeric />
          <Row label="السعر الآن" value={money(entry.review.total)} strong numeric />
        </>}
        {entry.review.service && <Txt kind="small" testID="outbox-regular">
          {`بالتوصيل العادي: المطلوب من الزبون ${money(entry.review.total)}${regularProfit == null ? "" : `، وربحك ${money(regularProfit)}`}.`}</Txt>}
        {express && <Txt kind="small" tone="soft">بالإرسال تؤكدين أنك أبلغتِ الزبون بالمبلغ الذي تختارينه.</Txt>}
      </View>}
      {entry.state === "sent" && <Txt kind="small" tone="success" style={styles.bold}>استلم النظام الطلب.</Txt>}
      <View style={styles.actions}>
        {entry.state === "review" && (!express ? <Button small title="اعتماد السعر الجديد وإرسال" onPress={() => actions.accept(entry.id)} /> : <>
          {review?.service && <Button small title={`إرسال مع Express · ${money(review.service.total)}`} onPress={() => actions.accept(entry.id)} />}
          <Button small variant={review?.service ? "secondary" : undefined} title={`إرسال بالتوصيل العادي · ${money(review?.total ?? null)}`} onPress={() => actions.accept(entry.id, true)} />
        </>)}
        {(entry.state === "queued" || entry.state === "failed") && <Button small variant="secondary" title="إعادة المحاولة" onPress={() => actions.retry(entry.id)} />}
        {(entry.state === "failed" || entry.state === "review") && <Button small variant="ghost" title="تعديله في السلة" onPress={() => actions.resume(entry)} />}
        {entry.state === "sent" && entry.orderId && <Button small variant="ghost" icon={ArrowLeft} title="فتح الطلب" onPress={() => actions.openOrder(entry.orderId!)} />}
        {discard && entry.state !== "sending" && (entry.state === "sent"
          ? <Pressable accessibilityRole="button" accessibilityLabel="إخفاء من الطلبات المحفوظة" disabled={hiding} accessibilityState={{ disabled: hiding, busy: hiding }}
            onPress={() => (hide ? hide() : void actions.discard(entry.id).catch(() => {}))}
            style={({ pressed }) => [styles.dismiss, (pressed || hiding) && { opacity: 0.6 }]}>
            {hiding ? <ActivityIndicator size="small" color={color.inkSoft} /> : <X size={18} color={color.inkSoft} />}</Pressable>
          : <Button small variant="ghost" title="حذف" onPress={discard} />)}
      </View>
    </View>
  );
}

const useStyles = themedStyles((color, corners) => StyleSheet.create({
  panel: { gap: space.sm, marginBottom: space.md },
  head: { ...rtlRow, gap: space.sm },
  flex: { flex: 1, minWidth: 0 },
  bold: { fontFamily: font.bold },
  row: { ...rtlRow, gap: space.sm, alignItems: "flex-start" },
  status: { ...rtlRow, gap: space.xs, maxWidth: "52%" },
  card: { backgroundColor: color.surface, borderWidth: 1, borderColor: color.line, borderRadius: corners.lg, ...continuous, padding: space.md, gap: space.xs },
  review: { backgroundColor: color.warningSoft, borderRadius: corners.md, ...continuous, padding: space.sm, gap: 2 },
  actions: { ...rtlRow, flexWrap: "wrap", gap: space.xs, marginTop: space.xs },
  dismiss: { width: touch, height: touch, alignItems: "center", justifyContent: "center" },
}));
