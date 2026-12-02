import { useState } from "react";
import { Stagger } from "./motion";
import { View, Pressable } from "react-native";
import {
  Text,
  Icon,
  Button,
  Card,
  Empty,
  useTheme,
  RtlStrip,
} from "./primitives";
import { date } from "../domain/model";
import type { Notice, Snapshot } from "../domain/types";

const byKind: Record<string, string> = {
  new_order: "orders",
  order_assigned: "orders",
  order_edit: "orders",
  order_removed: "orders",
  staff_order: "orders",
  status: "status",
  admin_note: "notes",
  captain_note: "notes",
  payment: "payments",
  price_request: "prices",
  price_decision: "prices",
  peer_transfer: "peers",
  peer_stock_request: "peers",
  stock_transfer: "transfers",
  invoice_added: "invoices",
  invoice_approved: "invoices",
  invoice_rejected: "invoices",
};
const categories = [
  ["all", "الكل", "bell"],
  ["unread", "غير المقروء", "bell"],
  ["read", "المقروء", "check"],
  ["orders", "الطلبات", "box"],
  ["status", "الحالات", "truck"],
  ["notes", "الملاحظات", "note"],
  ["payments", "الدفعات", "cash"],
  ["prices", "الأسعار", "tag"],
  ["peers", "بين الكباتن", "box"],
  ["transfers", "مناقلات", "truck"],
  ["invoices", "فواتير", "receipt"],
];

export function notificationUnread(n: Notice, email?: string) {
  return !(n.read_by || []).includes((email || "").toLowerCase());
}

export function NotificationsPanel({
  data,
  readonly,
  busy,
  onRead,
  onOrder,
  onEnable,
  onPeer,
  onStockRequest,
  onTransfer,
  onInvoice,
}: {
  data: Snapshot;
  readonly: boolean;
  busy: boolean;
  onRead: (ids: string[]) => Promise<void>;
  onOrder: (id: string) => void;
  onEnable: () => Promise<void>;
  onPeer?: (id: string) => void;
  onStockRequest?: (id: string) => void;
  onTransfer?: () => void;
  onInvoice?: () => void;
}) {
  const { colors, s } = useTheme();
  const [filter, setFilter] = useState("all");
  const [expanded, setExpanded] = useState("");
  const [limit, setLimit] = useState(24);
  const [error, setError] = useState("");
  const [deviceNote, setDeviceNote] = useState("");
  const unread = (n: Notice) => notificationUnread(n, data.captain.email);
  const unseen = data.notifications.filter(unread);
  const rows = data.notifications.filter(
    (n) =>
      filter === "all" ||
      (filter === "unread" ? unread(n) : filter === "read" ? !unread(n) : byKind[n.kind] === filter),
  );
  const read = (ids: string[]) => {
    if (readonly || busy || !ids.length) return;
    setError("");
    void onRead(ids).catch((e: Error) => setError(e.message));
  };
  return (
    <View style={{ gap: 12 }}>
      <View
        style={[s.row, { justifyContent: "space-between", flexWrap: "wrap" }]}
      >
        <Text style={[s.muted, { flex: 1 }]} accessibilityLiveRegion="polite">
          {unseen.length
            ? unseen.length + " غير مقروء"
            : "كل الإشعارات مقروءة"}
        </Text>
        {!!unseen.length && (
          <Button
            outline
            label="تعليم الكل كمقروء"
            icon="check"
            disabled={readonly || busy}
            onPress={() => read(unseen.map((n) => n.id))}
          />
        )}
      </View>
      <RtlStrip fade={colors.card} contentContainerStyle={[s.row, { paddingBottom: 4 }]}>
        {categories.filter(([key]) => key !== "peers" || data.peerAvailable).map(([key, label]) => (
          <Pressable
            key={key}
            accessibilityRole="button"
            accessibilityState={{ selected: key === filter }}
            onPress={() => {
              setFilter(key);
              setLimit(24);
            }}
            style={[
              s.chip,
              { backgroundColor: key === filter ? colors.action : colors.soft },
            ]}
          >
            <Text
              style={{
                fontSize: 13,
                color: key === filter ? "#fff" : colors.text,
              }}
            >
              {label}
            </Text>
          </Pressable>
        ))}
      </RtlStrip>
      {!!error && (
        <Text accessibilityRole="alert" style={{ color: colors.red }}>
          {error}
        </Text>
      )}
      {rows.length ? (
        rows.slice(0, limit).map((n, index) => {
          const isUnread = unread(n);
          const open = expanded === n.id;
          const category = categories.find(([key]) => key === byKind[n.kind]);
          const tone =
            n.level === "danger"
              ? colors.red
              : n.level === "warn"
                ? colors.warning
                : n.level === "success"
                  ? colors.green
                  : colors.primary;
          const iconFill =
            n.level === "danger"
              ? colors.dangerFill
              : n.level === "warn"
                ? colors.warningFill
                : n.level === "success"
                  ? colors.successFill
                  : colors.soft;
          return (
            <Stagger key={n.id} index={index} group="notifications">
            <Card
              style={{
                padding: 0,
                gap: 0,
                backgroundColor: isUnread ? colors.soft : colors.card,
              }}
            >
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={n.title}
                accessibilityState={{ expanded: open }}
                accessibilityHint={isUnread ? "غير مقروء" : undefined}
                onPress={() => {
                  setExpanded(open ? "" : n.id);
                  if (isUnread && !open) read([n.id]);
                }}
                style={({ pressed }) => ({
                  padding: 13,
                  gap: 8,
                  opacity: pressed ? 0.85 : 1,
                })}
              >
                <View style={s.row}>
                  <View style={[s.iconButton, { backgroundColor: iconFill }]}>
                    <Icon
                      name={category?.[2] || "bell"}
                      size={21}
                      color={tone}
                    />
                  </View>
                  <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                    <Text
                      style={{ fontWeight: "700", fontSize: 15 }}
                      numberOfLines={open ? undefined : 2}
                    >
                      {n.title}
                    </Text>
                    <Text style={[s.muted, { fontSize: 12 }]}>
                      {date(n.created_at)}
                    </Text>
                  </View>
                  {isUnread && (
                    <View
                      style={{
                        height: 9,
                        width: 9,
                        borderRadius: 5,
                        backgroundColor: colors.accent,
                      }}
                    />
                  )}
                </View>
                <Text
                  numberOfLines={open ? undefined : 2}
                  style={{ color: colors.muted, fontSize: 14 }}
                >
                  {n.body}
                </Text>
              </Pressable>
              {open && n.order_id && (
                <View style={{ paddingHorizontal: 13, paddingBottom: 13 }}>
                  <Button
                    label="عرض الطلب"
                    icon="eye"
                    outline
                    onPress={() => onOrder(n.order_id!)}
                  />
                </View>
              )}
              {open && n.peer_transfer_id && onPeer && <View style={{ paddingHorizontal: 13, paddingBottom: 13 }}>
                <Button label="عرض العملية بين الكباتن" icon="eye" outline onPress={() => onPeer(n.peer_transfer_id!)} />
              </View>}
              {open && n.peer_stock_request_id && onStockRequest && <View style={{ paddingHorizontal: 13, paddingBottom: 13 }}>
                <Button label="عرض طلب البضاعة" icon="box" outline onPress={() => onStockRequest(n.peer_stock_request_id!)} />
              </View>}
              {open && n.stock_transfer_id && onTransfer && <View style={{ paddingHorizontal: 13, paddingBottom: 13 }}>
                <Button label="عرض المناقلات الواردة" icon="truck" outline onPress={onTransfer} />
              </View>}
              {open && n.inventory_invoice_id && onInvoice && <View style={{ paddingHorizontal: 13, paddingBottom: 13 }}>
                <Button label="عرض فواتير المنتجات" icon="receipt" outline onPress={onInvoice} />
              </View>}
            </Card>
            </Stagger>
          );
        })
      ) : (
        <Empty
          title={
            filter === "unread"
              ? "ما في إشعارات غير مقروءة"
              : "لا توجد إشعارات في هذا التصنيف"
          }
        />
      )}
      {rows.length > limit && (
        <Button
          label="عرض الإشعارات الأقدم"
          outline
          onPress={() => setLimit(limit + 24)}
        />
      )}
      <Button
        label="تفعيل الجهاز"
        icon="bell"
        outline
        disabled={readonly || busy}
        onPress={() => {
          setDeviceNote("");
          setError("");
          void onEnable()
            .then(() => setDeviceNote("الإشعارات مفعّلة على هذا الجهاز"))
            .catch((cause: Error) => setError(cause.message));
        }}
      />
      {!!deviceNote && (
        <Text style={{ color: colors.green }} accessibilityLiveRegion="polite">
          {deviceNote}
        </Text>
      )}
    </View>
  );
}
