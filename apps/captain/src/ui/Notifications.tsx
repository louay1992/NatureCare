import React, { useState } from "react";
import { View, ScrollView, Pressable } from "react-native";
import { Text, Icon, Button, Card, Empty, s, colors } from "./primitives";
import { date } from "../domain/model";
import type { Snapshot } from "../domain/types";
const byKind: Record<string, string> = {
  new_order: "orders",
  order_edit: "orders",
  order_removed: "orders",
  staff_order: "orders",
  status: "status",
  admin_note: "notes",
  captain_note: "notes",
  payment: "payments",
  price_request: "prices",
  price_decision: "prices",
};
const categories = [
  ["all", "الكل"],
  ["unread", "غير مقروء"],
  ["orders", "الطلبات"],
  ["status", "الحالات"],
  ["notes", "الملاحظات"],
  ["payments", "الدفعات"],
  ["prices", "الأسعار"],
];
export function NotificationsPanel({
  data,
  readonly,
  busy,
  onRead,
  onOrder,
  onEnable,
}: {
  data: Snapshot;
  readonly: boolean;
  busy: boolean;
  onRead: (ids: string[]) => void;
  onOrder: (id: string) => void;
  onEnable: () => void;
}) {
  const [filter, setFilter] = useState("all"),
    [expanded, setExpanded] = useState("");
  const owner = (data.captain.email || "").toLowerCase(),
    unread = (r: Snapshot["notifications"][number]) =>
      !(r.read_by || []).includes(owner),
    rows = data.notifications.filter(
      (r) =>
        filter === "all" ||
        (filter === "unread" && unread(r)) ||
        byKind[r.kind] === filter,
    );
  return (
    <View style={{ gap: 12 }}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={[s.row, { paddingBottom: 4 }]}
      >
        {categories.map(([k, l]) => (
          <Pressable
            key={k}
            onPress={() => setFilter(k)}
            style={[
              s.chip,
              { backgroundColor: k === filter ? colors.primary : "#eef3ff" },
            ]}
          >
            <Text
              style={{
                fontSize: 13,
                color: k === filter ? "#fff" : colors.primary,
              }}
            >
              {l}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
      <View style={s.row}>
        <Button
          style={{ flex: 1 }}
          outline
          label="تعليم الكل كمقروء"
          icon="check"
          disabled={readonly || busy}
          onPress={() =>
            onRead(data.notifications.filter(unread).map((n) => n.id))
          }
        />
        <Button
          style={{ flex: 1 }}
          outline
          label="تفعيل الجهاز"
          icon="bell"
          disabled={readonly || busy}
          onPress={onEnable}
        />
      </View>
      <Text style={s.muted}>
        {data.notifications.filter(unread).length} إشعار غير مقروء
      </Text>
      {rows.length ? (
        rows.map((n) => {
          const isUnread = unread(n),
            open = expanded === n.id,
            c =
              n.level === "danger"
                ? colors.red
                : n.level === "warn"
                  ? "#f59e0b"
                  : n.level === "success"
                    ? colors.green
                    : colors.primary,
            amount = n.body
              .split("\n")
              .find((line) =>
                /^(المطلوب من الزبون|المبلغ المسجَّل|الإجمالي الجديد|الإجمالي|يبقى الإجمالي):/.test(
                  line,
                ),
              );
          return (
            <Pressable
              key={n.id}
              accessibilityRole="button"
              accessibilityLabel={n.title}
              onPress={() => {
                setExpanded(open ? "" : n.id);
                if (isUnread && !readonly) onRead([n.id]);
              }}
            >
              <Card
                style={{
                  borderRightWidth: 4,
                  borderRightColor: c,
                  backgroundColor: isUnread ? "#f0f5ff" : "#fff",
                  gap: 7,
                }}
              >
                <View style={s.row}>
                  <Icon
                    name={
                      byKind[n.kind] === "payments"
                        ? "cash"
                        : byKind[n.kind] === "prices"
                          ? "tag"
                          : byKind[n.kind] === "notes"
                            ? "note"
                            : "bell"
                    }
                    color={c}
                  />
                  <Text style={{ fontWeight: "800", flex: 1, fontSize: 15 }}>
                    {n.title}
                  </Text>
                  {isUnread && (
                    <View
                      style={{
                        height: 8,
                        width: 8,
                        borderRadius: 4,
                        backgroundColor: colors.primary,
                      }}
                    />
                  )}
                </View>
                <Text style={s.muted}>{date(n.created_at)}</Text>
                {amount && (
                  <Text style={{ fontWeight: "800", color: c }}>{amount}</Text>
                )}
                <Text
                  numberOfLines={open ? undefined : 2}
                  style={{ fontSize: 14 }}
                >
                  {n.body}
                </Text>
                {open && n.order_id && (
                  <Button
                    label="عرض الطلب"
                    outline
                    onPress={() => onOrder(n.order_id!)}
                  />
                )}
              </Card>
            </Pressable>
          );
        })
      ) : (
        <Empty title="لا توجد إشعارات في هذا التصنيف" />
      )}
    </View>
  );
}
