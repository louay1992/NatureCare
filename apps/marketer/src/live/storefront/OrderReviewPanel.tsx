import React, { useEffect, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { ChevronDown, History } from "lucide-react-native";
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { SkeletonBlock } from "@naturecare/ui";
import { Banner, Button, Card, Txt } from "../../design/kit";
import { StateBadge } from "../parts";
import { postponedMeaning } from "./meaning";
import { StateReveal } from "../../design/StateReveal";
import { font, space, touch } from "../../design/tokens";
import { themedStyles, usePalette } from "../../design/Theme";
import { timing } from "../../design/motion";
import { service } from "../api";
import type { Order } from "../model";
import { rtlRow } from "./controls";
import { customerAvailableWords, deliveryWindow, followupConfirmation, reviewDate, revisionActor, revisionLines, type OrderFollowup, type OrderRevision } from "./orderReview";
import { orderReadView } from "./orderRead";

function useOrderRead<T>(order: Order, read: (id: string, signal?: AbortSignal) => Promise<T | null>, revision: number, enabled = true) {
  const [state, setState] = useState<{ order: Order; revision: number; retry: number; value: T | null; failed: boolean }>();
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    read(order.id, controller.signal).then((value) => {
      if (!controller.signal.aborted) setState({ order, revision, retry, value, failed: false });
    }).catch(() => {
      if (!controller.signal.aborted) setState({ order, revision, retry, value: null, failed: true });
    });
    return () => controller.abort();
  }, [order, read, revision, retry, enabled]);
  // FlashList recycles cells: never the previous order's data; a refresh of the same order keeps its last answer.
  return { ...orderReadView(state, { order, revision, retry, enabled }), retry: () => setRetry((value) => value + 1) };
}

export function useOrderFollowup(order: Order, revision = 0, enabled = true) {
  return useOrderRead(order, service.orderFollowup, revision, enabled);
}

export function OrderFollowupView({ followup, compact = false }: { followup: OrderFollowup; compact?: boolean }) {
  const styles = useStyles();
  const available = customerAvailableWords(followup);
  return <StateReveal stateKey={`${followup.deliver_from}:${followup.confirmed}:${followup.customer_available}`} style={styles.followup}>
    {!!available && <View style={styles.row}>
      <StateBadge label={followup.suits_from ? "الزبون متاح" : "الزبون متاح الآن"} meaning="attention" align="auto" />
      <Txt kind="small" style={[styles.bold, styles.flex]}>{available}</Txt>
    </View>}
    {followup.postponed && <>
    <View style={styles.row}>
      <StateBadge label="مؤجل" meaning={postponedMeaning} align="auto" />
      {!compact && <Txt kind="caption" tone="soft" style={styles.flex}>بتوقيت دمشق</Txt>}
    </View>
    <Txt kind="small" style={styles.bold}>{deliveryWindow(followup)}</Txt>
    <Txt kind="caption" tone={followup.confirmed ? "success" : "warning"}>{followupConfirmation(followup)}</Txt>
    </>}
    {!!followup.shared_note && <Txt kind="small" tone="soft" numberOfLines={compact ? 2 : undefined}>{followup.shared_note}</Txt>}
    {!compact && followup.deliver_from && <Txt kind="caption" tone="soft">الموعد · {reviewDate(followup.deliver_from)}</Txt>}
    {!compact && followup.call_at && <Txt kind="caption" tone="soft">الكابتن سيعاود الاتصال · {reviewDate(followup.call_at)}</Txt>}
  </StateReveal>;
}

function RevisionEntry({ revision, hideAmounts }: { revision: OrderRevision; hideAmounts: boolean }) {
  const color = usePalette();
  const styles = useStyles();
  const [expanded, setExpanded] = useState(false);
  const rotation = useSharedValue(0);
  useEffect(() => {
    rotation.set(timing(expanded ? 180 : 0, 220));
    return () => cancelAnimation(rotation);
  }, [expanded, rotation]);
  const arrow = useAnimatedStyle(() => ({ transform: [{ rotate: `${rotation.get()}deg` }] }));
  const lines = revision.changes.flatMap(revisionLines);
  const title = revision.revision == null ? "تفاصيل التعديل" : `تفاصيل التعديل ${revision.revision}`;
  return <View style={styles.entry}>
    <Pressable accessibilityRole="button" accessibilityLabel={`${title}، ${revisionActor(revision)}، ${reviewDate(revision.at)}، ${revision.reason ? `السبب ${revision.reason}` : "السبب غير مسجل"}`} accessibilityState={{ expanded }} aria-expanded={expanded}
      onPress={() => setExpanded((value) => !value)} style={({ pressed }) => [styles.entryButton, pressed && styles.pressed]}>
      <View style={styles.flex}>
        <Txt kind="small" style={styles.bold}>{revisionActor(revision)}</Txt>
        <Txt kind="caption" tone="soft">{reviewDate(revision.at)}</Txt>
        <Txt kind="small" tone="soft">{revision.reason ? `السبب · ${revision.reason}` : "السبب غير مسجل"}</Txt>
        <Txt kind="caption" tone="brand">عدد التغييرات: {lines.length} · {expanded ? "طي التفاصيل" : "عرض قبل وبعد"}</Txt>
      </View>
      <Animated.View pointerEvents="none" accessible={false} style={arrow}><ChevronDown size={18} color={color.brand} /></Animated.View>
    </Pressable>
    {expanded && <StateReveal style={styles.changes}>
      {!lines.length && <Txt kind="small" tone="soft">لا توجد فروق قابلة للعرض في هذا التعديل.</Txt>}
      {lines.map((line, index) => <View key={`${line.label}:${index}`} style={styles.change}>
        <Txt kind="small" style={styles.bold}>{line.label}</Txt>
        <View style={styles.before}>
          <Txt kind="caption" tone="soft">قبل</Txt>
          <Txt kind="small">{hideAmounts && line.money ? "••••" : line.before}</Txt>
        </View>
        <View style={styles.after}>
          <Txt kind="caption" tone="brand">بعد</Txt>
          <Txt kind="small">{hideAmounts && line.money ? "••••" : line.after}</Txt>
        </View>
      </View>)}
    </StateReveal>}
  </View>;
}

/** Two entries shaped like RevisionEntry (top rule, a touch-tall row, the chevron's place), so the card opens at the
 *  size it will keep instead of a text line that the real entries then replace and push down. */
function RevisionsSkeleton() {
  const styles = useStyles();
  return <View accessible accessibilityLabel="جارٍ تحميل سجل التعديلات" accessibilityState={{ busy: true }}>
    {[0, 1].map((row) => <View key={row} style={styles.entry}>
      <View style={styles.entryButton}>
        <View style={[styles.flex, styles.skeletonLines]}>
          <SkeletonBlock width="56%" height={14} />
          <SkeletonBlock width="34%" height={11} />
        </View>
        <SkeletonBlock width={16} height={16} radius={8} />
      </View>
    </View>)}
  </View>;
}

export function OrderRevisionsView({ order, hideAmounts, revision = 0, shipping = false }: { order: Order; hideAmounts: boolean; revision?: number; shipping?: boolean }) {
  const color = usePalette();
  const styles = useStyles();
  const result = useOrderRead(order, service.orderRevisions, revision);
  const [all, setAll] = useState(false);
  if (!result.loading && !result.failed && !result.value) return null;
  const rows = result.value?.revisions ?? [];
  return <Card>
    <View style={styles.row}>
      <History size={20} color={color.brand} accessible={false} />
      <Txt kind="heading" accessibilityRole="header" style={styles.flex}>سجل التعديلات</Txt>
    </View>
    {result.loading && <RevisionsSkeleton />}
    {result.failed && <Banner tone="warning" message="تعذّر تحميل سجل التعديلات."
      action={{ title: "إعادة تحميل التعديلات", onPress: result.retry }} />}
    {!!result.value && !rows.length && <Txt kind="small" tone="soft">{shipping ? "لا توجد تعديلات مسجلة بعد تأكيد الطلب مع الزبون." : "لا توجد تعديلات مسجلة بعد خروج الطلب للتوصيل."}</Txt>}
    {(all ? rows : rows.slice(0, 2)).map((row, index) => <RevisionEntry key={`${order.id}:${row.revision}:${row.at}:${index}`} revision={row} hideAmounts={hideAmounts} />)}
    {rows.length > 2 && <Button title={all ? "اختصار سجل التعديلات" : `عرض كل التعديلات (${rows.length})`} variant="ghost" small onPress={() => setAll((value) => !value)} />}
    {!!rows.length && <Txt kind="caption" tone="soft">الأحدث أولاً · التوقيت في دمشق</Txt>}
  </Card>;
}

const useStyles = themedStyles((color, corners) => StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  row: { ...rtlRow, gap: space.sm, flexWrap: "wrap" },
  bold: { fontFamily: font.bold },
  followup: { backgroundColor: color.surfaceAlt, borderRadius: corners.md, padding: space.sm, gap: space.xs },
  entry: { borderTopWidth: 1, borderColor: color.line },
  entryButton: { ...rtlRow, minHeight: touch, paddingVertical: space.sm, gap: space.sm },
  pressed: { opacity: 0.7 },
  skeletonLines: { gap: space.xs, alignItems: "flex-end" },
  changes: { gap: space.md, paddingBottom: space.sm },
  change: { gap: space.xs },
  before: { padding: space.sm, borderRadius: corners.md, backgroundColor: color.surfaceAlt, gap: space.xs },
  after: { padding: space.sm, borderRadius: corners.md, borderWidth: 1, borderColor: color.lineStrong, gap: space.xs },
}));
