import { damascusDay } from "../storefront/calendar";
import { RtlRail } from "../storefront/RtlRail";
import React, { useRef, useState } from "react";
import { Pressable, RefreshControl, StyleSheet, View } from "react-native";
import { ArrowLeft, Bell, CalendarClock, CircleCheck, PackageCheck, ReceiptText, Tag } from "lucide-react-native";
import Animated, { FadeInUp, ReduceMotion } from "react-native-reanimated";
import { FlashList } from "@shopify/flash-list";
import { Banner, Button, Card, Chip, Empty, Skeleton, Txt } from "../../design/kit";
import { formatDate } from "../../design/format";
import { space } from "../../design/tokens";
import { usePalette } from "../../design/Theme";
import { requestRpc } from "../api";
import type { Order } from "../model";
import type { Activity, Followup, Notice, NoticeKind } from "../storefront/activity";
import { ContactButtons } from "../storefront/ContactButtons";
import { StatusBadge } from "../parts";
import { hasNoticeDestination, noticeHeading, noticeStatus, type NoticeViewMemory } from "../storefront/noticePresentation";
import { rtlRow } from "../storefront/controls";

function noticeDay(value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "إشعارات سابقة";
  const today = damascusDay(), day = damascusDay(date);
  if (day === today) return "اليوم";
  const yesterday = new Date(today + "T12:00:00Z"); yesterday.setUTCDate(yesterday.getUTCDate() - 1);
  return day === damascusDay(yesterday) ? "أمس" : new Intl.DateTimeFormat("ar-SY", { month: "short", day: "numeric", year: "numeric", timeZone: "Asia/Damascus" }).format(date);
}

const kinds = { order: "طلبات", pickup: "قبض", points: "نقاط", offer: "عروض", update: "تحديثات", system: "النظام" };
const icons = { order: PackageCheck, pickup: ReceiptText, points: CircleCheck, offer: Tag, update: CalendarClock, system: Bell };

export function ActivityScreen({ activity, reload, open, markAll, loading = false, loadError = "", memory, onMemoryChange }: {
  memory?: NoticeViewMemory; onMemoryChange?: (value: NoticeViewMemory) => void;
  activity?: Activity; loading?: boolean; loadError?: string; reload: () => Promise<void>; open: (notice: Notice) => Promise<boolean | void>; markAll: () => Promise<void>;
}) {
  const color = usePalette();
  const [filter, setFilter] = useState<"all" | "unread" | "read">(memory?.filter ?? "all");
  const [kind, setKind] = useState<NoticeKind | undefined>(memory?.kind);
  const list = useRef<React.ComponentRef<typeof FlashList<Notice>>>(null);
  const initialOffset = useRef(memory?.offset ?? 0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const [older, setOlder] = useState<Notice[]>([]);
  const [exhausted, setExhausted] = useState(false);
  async function act(action: () => Promise<void>) {
    if (running.current) return;
    running.current = true;
    setError("");
    setBusy(true);
    try { await action(); } catch (problem) { setError((problem as Error).message); }
    finally { running.current = false; setBusy(false); }
  }
  const knownIds = new Set(activity?.notices.map((notice) => notice.id));
  const notices = [...(activity?.notices ?? []), ...older.filter((notice) => !knownIds.has(notice.id))];
  async function olderPage() {
    const cursor = notices[notices.length - 1];
    if (!cursor) return;
    const { data, error } = await requestRpc("marketer_notice_history", { p_before: cursor.created_at, p_id: cursor.id });
    if (error) throw Error("تعذّر تحميل الإشعارات الأقدم. أعيدي المحاولة.");
    if (!Array.isArray(data)) throw Error("تعذّرت قراءة سجل الإشعارات.");
    const page = data as Notice[];
    setOlder((previous) => [...previous, ...page.filter((notice) => !notices.some((existing) => existing.id === notice.id))]);
    setExhausted(page.length < 100);
  }
  async function refreshInbox() {
    await reload();
    setOlder([]);
    setExhausted(false);
  }
  async function readAll() {
    await markAll();
    setOlder((previous) => previous.map((notice) => ({ ...notice, read_at: notice.read_at ?? new Date().toISOString() })));
  }
  async function openNotice(notice: Notice) {
    if (await open(notice) === false) return;
    setOlder((previous) => previous.map((item) => item.id === notice.id ? { ...item, read_at: item.read_at ?? new Date().toISOString() } : item));
  }
  const entries = notices.filter((notice) =>
    (!kind || notice.kind === kind) && (filter === "all" || !!notice.read_at === (filter === "read")));
  function chooseRead(next: NoticeViewMemory["filter"]) {
    setFilter(next);
    onMemoryChange?.({ filter: next, kind, offset: 0 });
    list.current?.scrollToOffset({ offset: 0, animated: false });
  }
  function chooseKind(next?: NoticeKind) {
    setKind(next);
    onMemoryChange?.({ filter, kind: next, offset: 0 });
    list.current?.scrollToOffset({ offset: 0, animated: false });
  }
  return <FlashList ref={list} data={entries} keyExtractor={(notice) => notice.id} contentContainerStyle={styles.page} style={{ flex: 1, width: "100%" }}
    scrollEventThrottle={80} onScroll={({ nativeEvent }) => onMemoryChange?.({ filter, kind, offset: nativeEvent.contentOffset.y })}
    onLoad={() => { if (initialOffset.current) list.current?.scrollToOffset({ offset: initialOffset.current, animated: false }); }}
    refreshControl={<RefreshControl refreshing={busy || loading} onRefresh={() => void act(refreshInbox)} tintColor={color.brand} />}
    ListHeaderComponent={<View style={styles.header}>
      <View style={styles.options}>
        <Chip title="الكل" radio active={filter === "all"} onPress={() => chooseRead("all")} />
        <Chip title="غير المقروء" radio active={filter === "unread"} onPress={() => chooseRead("unread")} />
        <Chip title="المقروء" radio active={filter === "read"} onPress={() => chooseRead("read")} />
      </View>
      <RtlRail fadingEdgeLength={24} contentContainerStyle={styles.kindRail}>
        <Chip title="كل الأنواع" active={!kind} onPress={() => chooseKind(undefined)} />
        {Object.entries(kinds).map(([key, title]) => <Chip key={key} title={title} active={kind === key} onPress={() => chooseKind(key as NoticeKind)} />)}
      </RtlRail>
      <View style={styles.heading}>
        <Txt kind="caption" tone="soft" style={styles.flex}>{entries.length} إشعار في هذا العرض</Txt>
        {!!activity?.unread && <Pressable accessibilityRole="button" accessibilityLabel="تعليم الجميع كمقروء" disabled={busy}
          onPress={() => void act(readAll)} style={styles.readAll}><Txt kind="small" tone="brand">قراءة الجميع</Txt></Pressable>}
      </View>
      {!!kind && !!activity?.unread && <Txt kind="caption" tone="soft">قراءة الجميع تشمل كل الأنواع.</Txt>}
      {!!(error || loadError) && <Banner tone="warning" message={error || loadError} action={{ title: "إعادة المحاولة", onPress: () => void act(refreshInbox) }} />}
      {!activity && loading && <><Skeleton height={92} /><Skeleton height={92} /><Skeleton height={92} /></>}
    </View>}
    ListEmptyComponent={!loading && !(error || loadError) ? <Empty title={activity ? "لا توجد إشعارات في هذا العرض" : "صندوق الإشعارات غير متاح"} /> : undefined}
    renderItem={({ item: notice, index }) => {
      const Icon = icons[notice.kind] ?? Bell;
      const state = noticeStatus(notice);
      const destination = hasNoticeDestination(notice);
      const day = noticeDay(notice.created_at), previous = index ? noticeDay(entries[index - 1].created_at) : "";
      return <View>{day !== previous && <Txt kind="small" tone="soft" accessibilityRole="header" style={{ marginTop: space.md, marginBottom: space.sm }}>{day}</Txt>}<Pressable accessibilityRole="button" accessibilityLabel={`${noticeHeading(notice)}، ${notice.read_at ? "مقروء" : "غير مقروء"}، ${destination ? "فتح التفاصيل" : "تحديد كمقروء"}`}
        accessibilityState={{ disabled: busy || (!!notice.read_at && !destination) }}
        disabled={busy || (!!notice.read_at && !destination)} onPress={() => void act(() => openNotice(notice))}
        style={({ pressed }) => [styles.record, { borderColor: notice.read_at ? color.line : color.brand, backgroundColor: pressed ? color.brandSoft : color.surface }]}>
        <View style={styles.heading}>
          <View style={[styles.typeIcon, { backgroundColor: color.brandSoft }]}><Icon color={color.brand} size={19} /></View>
          <View style={styles.flex}>
            <Txt kind="small" style={{ fontWeight: "700" }}>{noticeHeading(notice)}</Txt>
            {!state && <Txt kind="caption" tone="soft">{notice.body}</Txt>}
          </View>
          {destination && <ArrowLeft color={color.brand} size={18} />}
        </View>
        <View style={styles.heading}>
          {state && <StatusBadge status={state} />}
          {!notice.read_at && <Txt kind="caption" tone="brand">غير مقروء</Txt>}
          <Txt kind="caption" tone="soft" style={styles.flex}>{formatDate(notice.created_at)}</Txt>
        </View>
      </Pressable></View>;
    }}
    ListFooterComponent={<View style={styles.footer}>
      {activity && activity.notices.length >= 100 && !exhausted && <Button title="تحميل إشعارات أقدم" variant="secondary" disabled={loading || busy} onPress={() => void act(olderPage)} />}
      <Button title="تحديث الإشعارات" variant="ghost" loading={busy} disabled={loading} onPress={() => void act(refreshInbox)} />
    </View>} />;

}

export function FollowupCard({ task, order, confirm }: { task: Followup; order: Order; confirm: (task: Followup) => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const running = useRef(false);
  async function finish() {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError("");
    try { await confirm(task); } catch (problem) { setError((problem as Error).message); }
    finally { running.current = false; setBusy(false); }
  }
  return <Animated.View entering={FadeInUp.duration(180).reduceMotion(ReduceMotion.System)}>
    <Card>
      <View style={styles.heading}>
        <Txt kind="heading" style={styles.flex}>لم يردّ الزبون</Txt>
        <ContactButtons name={order.customer_name} phone={order.customer_phone} orderNo={order.order_no} />
      </View>
      <Txt kind="small" tone="soft">طلب {order.order_no} · {order.customer_name}</Txt>
      {!!error && <Banner tone="warning" message={error} />}
      <Button title="أكّد الزبون الطلب" loading={busy} small onPress={() => void finish()} />
    </Card>
  </Animated.View>;
}
const styles = StyleSheet.create({
  page: { padding: space.md },
  header: { gap: space.xs, paddingBottom: space.sm },
  record: { marginBottom: space.sm, borderWidth: 1, borderRadius: 18, padding: space.md, gap: space.sm },
  kindRail: { flexDirection: "row", gap: space.xs },
  readAll: { minHeight: 48, justifyContent: "center", paddingHorizontal: space.sm },
  typeIcon: { width: 36, height: 36, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  footer: { gap: space.sm, paddingVertical: space.md },
  heading: { ...rtlRow, gap: space.sm },
  options: { ...rtlRow, flexWrap: "wrap", gap: space.xs },
  flex: { flex: 1, minWidth: 0 },
});
