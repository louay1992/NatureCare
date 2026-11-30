import React, { useRef, useState } from "react";
import { RefreshControl, StyleSheet, View } from "react-native";
import { Bell, CalendarClock, CircleCheck, PackageCheck, ReceiptText, Tag } from "lucide-react-native";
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
import { rtlRow } from "../storefront/controls";

const kinds = { order: "طلبات", pickup: "قبض", points: "نقاط", offer: "عروض", update: "تحديثات", system: "النظام" };
const icons = { order: PackageCheck, pickup: ReceiptText, points: CircleCheck, offer: Tag, update: CalendarClock, system: Bell };

export function ActivityScreen({ activity, reload, open, markAll, loading = false, loadError = "" }: {
  activity?: Activity; loading?: boolean; loadError?: string; reload: () => Promise<void>; open: (notice: Notice) => Promise<boolean | void>; markAll: () => Promise<void>;
}) {
  const color = usePalette();
  const [filter, setFilter] = useState<"all" | "unread" | "read">("all");
  const [kind, setKind] = useState<NoticeKind>();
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
  return <FlashList data={entries} keyExtractor={(notice) => notice.id} contentContainerStyle={styles.page}
    refreshControl={<RefreshControl refreshing={busy || loading} onRefresh={() => void act(refreshInbox)} tintColor={color.brand} />}
    ListHeaderComponent={<View style={styles.header}>
      <Txt kind="heading" accessibilityRole="header">الإشعارات {activity?.unread ? `· ${activity.unread} غير مقروء` : ""}</Txt>
      <View style={styles.options}>
        <Chip title="الكل" radio active={filter === "all"} onPress={() => setFilter("all")} />
        <Chip title="غير المقروء" radio active={filter === "unread"} onPress={() => setFilter("unread")} />
        <Chip title="المقروء" radio active={filter === "read"} onPress={() => setFilter("read")} />
      </View>
      <View style={styles.options}>
        {Object.entries(kinds).map(([key, title]) => <Chip key={key} title={title} active={kind === key} onPress={() => setKind(kind === key ? undefined : key as NoticeKind)} />)}
      </View>
      {!!activity?.unread && <>
        <Button title="تعليم الجميع كمقروء" variant="ghost" small loading={busy} onPress={() => void act(readAll)} />
        <Txt kind="caption" tone="soft">يشمل جميع إشعارات الحساب، بما فيها الفئات الأخرى.</Txt>
      </>}
      {!!(error || loadError) && <Banner tone="warning" message={error || loadError} action={{ title: "إعادة المحاولة", onPress: () => void act(refreshInbox) }} />}
      {!activity && loading && <><Skeleton height={110} /><Skeleton height={110} /><Skeleton height={110} /></>}
    </View>}
    ListEmptyComponent={!loading && !(error || loadError) ? <Empty title={activity ? "لا توجد إشعارات في هذا العرض" : "صندوق الإشعارات غير متاح"} /> : undefined}
    renderItem={({ item: notice }) => {
      const Icon = icons[notice.kind] ?? Bell;
      return <View style={styles.record}><Card>
        <View style={styles.heading}>
          <Icon color={color.brand} size={20} />
          <Txt kind="heading" style={styles.flex}>{notice.title}</Txt>
          {!notice.read_at && <Txt kind="caption" tone="brand">جديد</Txt>}
        </View>
        <Txt kind="small">{notice.body}</Txt>
        <Txt kind="caption" tone="soft">{formatDate(notice.created_at)}</Txt>
        <Button title={notice.order_id || notice.pickup_id ? "فتح التفاصيل" : "تحديد كمقروء"} small variant="ghost"
          disabled={busy || (!!notice.read_at && !notice.order_id && !notice.pickup_id)} onPress={() => void act(() => openNotice(notice))} />
      </Card></View>;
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
  page: { padding: space.lg },
  header: { gap: space.md, paddingBottom: space.md },
  record: { marginBottom: space.md },
  footer: { gap: space.sm, paddingVertical: space.md },
  heading: { ...rtlRow, gap: space.sm },
  options: { ...rtlRow, flexWrap: "wrap", gap: space.xs },
  flex: { flex: 1, minWidth: 0 },
});
