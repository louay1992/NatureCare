import React, { useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { Bell, CalendarClock, CircleCheck, PackageCheck, ReceiptText, Tag } from "lucide-react-native";
import Animated, { FadeInUp, ReduceMotion } from "react-native-reanimated";
import { Banner, Button, Card, Chip, Empty, Txt } from "../../design/kit";
import { formatDate } from "../../design/format";
import { space } from "../../design/tokens";
import { usePalette } from "../../design/Theme";
import type { Order } from "../model";
import type { Activity, Followup, Notice, NoticeKind } from "../storefront/activity";
import { ContactButtons } from "../storefront/ContactButtons";
import { rtlRow } from "../storefront/controls";

const kinds = { order: "طلبات", pickup: "قبض", points: "نقاط", offer: "عروض", update: "تحديثات", system: "النظام" };
const icons = { order: PackageCheck, pickup: ReceiptText, points: CircleCheck, offer: Tag, update: CalendarClock, system: Bell };

export function ActivityScreen({ activity, reload, open, markAll }: {
  activity?: Activity; reload: () => Promise<void>; open: (notice: Notice) => Promise<void>; markAll: () => Promise<void>;
}) {
  const color = usePalette();
  const [filter, setFilter] = useState<"all" | "unread" | "read">("all");
  const [kind, setKind] = useState<NoticeKind>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function act(action: () => Promise<void>) {
    setError("");
    setBusy(true);
    try { await action(); } catch (problem) { setError((problem as Error).message); }
    finally { setBusy(false); }
  }
  const entries = activity?.notices.filter((notice) =>
    (!kind || notice.kind === kind) && (filter === "all" || !!notice.read_at === (filter === "read"))) ?? [];
  return <ScrollView contentContainerStyle={styles.page}>
    <Txt kind="heading">الإشعارات {activity?.unread ? `· ${activity.unread} غير مقروء` : ""}</Txt>
    <View style={styles.options}>
      <Chip title="الكل" radio active={filter === "all"} onPress={() => setFilter("all")} />
      <Chip title="غير المقروء" radio active={filter === "unread"} onPress={() => setFilter("unread")} />
      <Chip title="المقروء" radio active={filter === "read"} onPress={() => setFilter("read")} />
    </View>
    <View style={styles.options}>
      {Object.entries(kinds).map(([key, title]) => <Chip key={key} title={title} active={kind === key} onPress={() => setKind(kind === key ? undefined : key as NoticeKind)} />)}
    </View>
    {!!activity?.unread && <Button title="تعليم الجميع كمقروء" variant="ghost" small loading={busy} onPress={() => void act(markAll)} />}
    {!!error && <Banner tone="warning" message={error} />}
    {!entries.length && <Empty title={activity ? "لا توجد إشعارات في هذا العرض" : "صندوق الإشعارات غير متاح"} />}
    {entries.map((notice) => {
      const Icon = icons[notice.kind] ?? Bell;
      return <Card key={notice.id}>
        <View style={styles.heading}>
          <Icon color={color.brand} size={20} />
          <Txt kind="heading" style={styles.flex}>{notice.title}</Txt>
          {!notice.read_at && <Txt kind="caption" tone="brand">جديد</Txt>}
        </View>
        <Txt kind="small">{notice.body}</Txt>
        <Txt kind="caption" tone="soft">{formatDate(notice.created_at)}</Txt>
        <Button title={notice.order_id || notice.pickup_id ? "فتح التفاصيل" : "تحديد كمقروء"} small variant="ghost"
          disabled={busy || (!!notice.read_at && !notice.order_id && !notice.pickup_id)} onPress={() => void act(() => open(notice))} />
      </Card>;
    })}
    <Button title="تحديث الإشعارات" variant="ghost" loading={busy} onPress={() => void act(reload)} />
  </ScrollView>;
}

export function FollowupCard({ task, order, confirm }: { task: Followup; order: Order; confirm: (task: Followup) => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function finish() {
    setBusy(true);
    setError("");
    try { await confirm(task); } catch (problem) { setError((problem as Error).message); }
    finally { setBusy(false); }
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
  page: { padding: space.lg, gap: space.md },
  heading: { ...rtlRow, gap: space.sm },
  options: { ...rtlRow, flexWrap: "wrap", gap: space.xs },
  flex: { flex: 1, minWidth: 0 },
});
