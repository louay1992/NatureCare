import React, { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import { ArrowLeft, CloudUpload, X } from "lucide-react-native";
import Animated, { FadeInDown, FadeOut, LinearTransition, ReduceMotion } from "react-native-reanimated";
import { Banner, Button, Row, Txt } from "../../design/kit";
import { formatDate, formatMoney, formatPhone, isolateLtr } from "../../design/format";
import { font, space, touch } from "../../design/tokens";
import { themedStyles, usePalette } from "../../design/Theme";
import { StateBadge } from "../parts";
import { outboxCounts, outboxStates, ordersCount, type OutboxEntry } from "./outboxModel";
import { rtlRow, Sheet } from "./controls";

export type OutboxActions = {
  retry: (id: string) => void;
  accept: (id: string) => void;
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
  if (!entries.length) return null;
  const counts = outboxCounts(entries);
  return (
    <View style={styles.panel} testID="outbox-panel">
      <View style={styles.head}>
        <CloudUpload size={18} color={color.brand} aria-hidden />
        <Txt kind="heading" accessibilityRole="header" style={styles.flex} numberOfLines={1}>طلبات محفوظة</Txt>
        {counts.waiting > 0 && <Txt kind="caption" tone="soft">{ordersCount(counts.waiting)} بالانتظار</Txt>}
      </View>
      {offline && counts.waiting > 0 && <Txt kind="caption" tone="soft">تُرسل تلقائياً بالترتيب حين يعود الاتصال، بالمعرّف نفسه فلا يتكرر أي طلب.</Txt>}
      {entries.map((entry) => (
        <Animated.View key={entry.id} entering={FadeInDown.duration(220).reduceMotion(ReduceMotion.System)}
          exiting={FadeOut.duration(160).reduceMotion(ReduceMotion.System)} layout={LinearTransition.duration(220).reduceMotion(ReduceMotion.System)}>
          <OutboxCard entry={entry} hideAmounts={hideAmounts} actions={actions} discard={() => { setError(""); setDiscarding(entry); }} />
        </Animated.View>
      ))}
      {discarding && <Sheet title="حذف الطلب المحفوظ" busy={busy} onClose={() => setDiscarding(undefined)}>
        <Txt>{discarding.packet.p_customer.name} · {isolateLtr(formatPhone(discarding.packet.p_customer.phone))}</Txt>
        <Txt tone="soft">{discarding.lines.map((l) => `${l.name} × ${l.qty}`).join("، ")}</Txt>
        {discarding.reached && discarding.state !== "failed"
          ? <Banner tone="warning" message="سبق أن خرج هذا الطلب من الهاتف وربما وصل إلى النظام قبل انقطاع الاتصال. بعد الحذف راجعي «طلباتي» حين يعود الاتصال." />
          : <Banner tone="info" message="لن يُرسل هذا الطلب، ولا يمكن استعادته بعد الحذف." />}
        {!!error && <Banner tone="danger" message={error} />}
        <Button title="الإبقاء على الطلب" variant="secondary" disabled={busy} onPress={() => setDiscarding(undefined)} />
        <Button title="حذف الطلب نهائياً" variant="danger" loading={busy} onPress={() => {
          setBusy(true);
          void actions.discard(discarding.id).then(() => setDiscarding(undefined))
            .catch(() => setError("تعذّر الحذف من الهاتف. حاولي مجدداً."))
            .finally(() => setBusy(false));
        }} />
      </Sheet>}
    </View>
  );
}

export function OutboxCard({ entry, hideAmounts, actions, discard, receipt = false }: {
  entry: OutboxEntry; hideAmounts: boolean; actions: OutboxActions; discard?: () => void; receipt?: boolean;
}) {
  const styles = useStyles();
  const color = usePalette();
  const state = outboxStates[entry.state];
  const money = (n: number | null) => (hideAmounts ? "••••" : n == null ? "يُحسب عند الإرسال" : formatMoney(n));
  const pieces = entry.lines.reduce((a, l) => a + l.qty, 0);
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
          <StateBadge label={state.label} meaning={state.meaning} align="auto" />
        </View>
      </View>
      <Txt kind="small" tone="soft" numberOfLines={receipt ? undefined : 2}>{entry.lines.map((l) => `${l.name} × ${l.qty}`).join("، ")}</Txt>
      {entry.state !== "review" && <Row label={entry.packet.p_revision ? "المطلوب من الزبون" : "المطلوب من الزبون (تقديري)"} value={money(entry.expected.total)} />}
      <Txt kind="caption" tone="faint">حُفظ {formatDate(new Date(entry.createdAt).toISOString())}{entry.attempts ? ` · محاولات الإرسال ${entry.attempts}` : ""}</Txt>
      {entry.state === "queued" && !!entry.error && <Txt kind="caption" tone="warning">{entry.error}</Txt>}
      {entry.state === "failed" && <Banner tone="danger" animate={false} message={`رفض النظام الطلب: ${entry.error ?? "سبب غير معروف"}`} />}
      {entry.state === "review" && entry.review && <View style={styles.review}>
        <Txt kind="small" tone="warning" style={styles.bold}>{entry.review.reason}</Txt>
        <Row label="عند الحفظ" value={money(entry.expected.total)} />
        <Row label="السعر الآن" value={money(entry.review.total)} strong />
      </View>}
      {entry.state === "sent" && <Txt kind="small" tone="success" style={styles.bold}>استلم النظام الطلب.</Txt>}
      <View style={styles.actions}>
        {entry.state === "review" && <Button small title="اعتماد السعر الجديد وإرسال" onPress={() => actions.accept(entry.id)} />}
        {(entry.state === "queued" || entry.state === "failed") && <Button small variant="secondary" title="إعادة المحاولة" onPress={() => actions.retry(entry.id)} />}
        {(entry.state === "failed" || entry.state === "review") && <Button small variant="ghost" title="تعديله في السلة" onPress={() => actions.resume(entry)} />}
        {entry.state === "sent" && entry.orderId && <Button small variant="ghost" icon={ArrowLeft} title="فتح الطلب" onPress={() => actions.openOrder(entry.orderId!)} />}
        {discard && entry.state !== "sending" && (entry.state === "sent"
          ? <Pressable accessibilityRole="button" accessibilityLabel="إخفاء من الطلبات المحفوظة" onPress={() => void actions.discard(entry.id)}
            style={({ pressed }) => [styles.dismiss, pressed && { opacity: 0.6 }]}><X size={18} color={color.inkSoft} /></Pressable>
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
  card: { backgroundColor: color.surface, borderWidth: 1, borderColor: color.line, borderRadius: corners.lg, padding: space.md, gap: space.xs },
  review: { backgroundColor: color.warningSoft, borderRadius: corners.md, padding: space.sm, gap: 2 },
  actions: { ...rtlRow, flexWrap: "wrap", gap: space.xs, marginTop: space.xs },
  dismiss: { width: touch, height: touch, alignItems: "center", justifyContent: "center" },
}));
