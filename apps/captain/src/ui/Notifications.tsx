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
import type { RoundUpdate } from "../domain/round-updates";
import { date, money } from "../domain/model";
import { investNoticeKind } from "../domain/invest-deposits";
import { noticeCategory } from "../domain/notices";
import type { Notice, Snapshot } from "../domain/types";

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
  // Wallet deposit requests assigned to this captain (investment section): shown only when he has that task.
  ["deposits", "إيداعات", "walletin"],
  ["incentives", "الحوافز", "star"],
];
const categoryOf = noticeCategory;

export function notificationUnread(n: Notice, email?: string) {
  return !(n.read_by || []).includes((email || "").toLowerCase());
}

export function NotificationsPanel({
  changes=[],maskAmounts=true,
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
  onInvestDeposits,
  onExchanges,
  onIncentives,
}: {
  changes?:RoundUpdate[];maskAmounts?:boolean;
  data: Snapshot;
  readonly: boolean;
  busy: boolean;
  onRead: (ids: string[]) => Promise<void>;
  onOrder: (id: string) => void;
  onEnable: () => Promise<void>;
  onPeer?: (id: string) => void;
  onStockRequest?: (id: string) => void;
  /** «حوافز التوصيل»: a tier, approval or payout notice opens the incentive screen. */
  onExchanges?: (notice: Notice) => void;
  onIncentives?: () => void;
  onTransfer?: () => void;
  onInvoice?: () => void;
  /** Opens «إيداعات المحفظة»; absent when the captain has no such task (older server, section off, never assigned). */
  onInvestDeposits?: () => void;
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
      (filter === "unread" ? unread(n) : filter === "read" ? !unread(n) : categoryOf(n.kind) === filter),
  );
  const read = (ids: string[]) => {
    if (readonly || busy || !ids.length) return;
    setError("");
    void onRead(ids).catch((e: Error) => setError(e.message));
  };
  return (
    <View style={{ gap: 12 }}>
      {!!changes.length&&<Card testID="round-updates" style={{gap:6}}>
        <Text style={{fontWeight:"700"}}>آخر تغييرات الجولة</Text>
        {changes.slice(0,3).map(x=><Pressable key={x.key} accessibilityRole={x.order?"button":"text"}
          disabled={!x.order} onPress={()=>x.order&&onOrder(x.order)}
          style={{minHeight:48,justifyContent:"center",gap:3,borderTopWidth:1,borderColor:colors.border,paddingVertical:6}}>
          <View style={s.row}><Text style={{fontWeight:"700",fontSize:14,flex:1}}>{x.label}</Text>{!!x.order&&<Icon name="leftArrow" size={15}/>}</View>
          {!maskAmounts&&x.amounts&&<Text style={s.muted}>من {money(x.amounts[0],"")} إلى {money(x.amounts[1],data.settings.currency||"")} ·
            {x.amounts[1]>x.amounts[0]?" زيادة ":" نقص "}{money(Math.abs(x.amounts[1]-x.amounts[0]),data.settings.currency||"")}</Text>}
        </Pressable>)}
      </Card>}
      {/* A read mark arrives while his finger may already be on a button of the notice he opened. What it takes away (the
          button of this row, the dot of the notice) leaves its room behind: nothing moves under the finger. The row has
          room for the button, and for two lines of the large letters at 320 points. */}
      <View
        style={[s.row, { justifyContent: "space-between", flexWrap: "wrap", alignContent: "center", minHeight: 52 }]}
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
        {categories.filter(([key]) => (key !== "peers" || data.peerAvailable)
          && (key !== "deposits" || !!onInvestDeposits || data.notifications.some((n) => investNoticeKind(n.kind)))).map(([key, label]) => (
          <Pressable
            key={key}
            accessibilityRole="button"
            accessibilityState={{ selected: key === filter }}
            onPress={() => {
              setExpanded("");setFilter(key);
              setLimit(24);
            }}
            style={[
              s.chip,
              { minHeight:48,backgroundColor: key === filter ? colors.action : colors.soft },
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
          const category = categories.find(([key]) => key === categoryOf(n.kind));
          // The investment section's correction notice comes as «warning»; the older notices say «warn». Same meaning.
          const level = n.level === "warning" ? "warn" : n.level;
          const tone =
            level === "danger"
              ? colors.red
              : level === "warn"
                ? colors.warning
                : level === "success"
                  ? colors.green
                  : colors.primary;
          const iconFill =
            level === "danger"
              ? colors.dangerFill
              : level === "warn"
                ? colors.warningFill
                : level === "success"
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
                  <View
                    style={{
                      height: 9,
                      width: 9,
                      borderRadius: 5,
                      backgroundColor: isUnread ? colors.accent : "transparent",
                    }}
                  />
                </View>
                <Text
                  numberOfLines={open ? undefined : 2}
                  style={{ color: colors.muted, fontSize: 14 }}
                >
                  {n.body}
                </Text>
              </Pressable>
              {open && onExchanges && (n.exchange_id || (n.kind === "order" && n.title?.includes("تبديل"))) ? (
                <View style={{ paddingHorizontal: 13, paddingBottom: 13 }}>
                  <Button label={n.exchange_id ? "تفاصيل مهمة التبديل" : "عرض مهام التبديل"} icon="swap" outline onPress={() => onExchanges(n)} />
                </View>
              ) : open && n.order_id && (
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
              {open && categoryOf(n.kind) === "incentives" && onIncentives && <View style={{ paddingHorizontal: 13, paddingBottom: 13 }}>
                <Button label="شوف حافزك ومتابعاتك" icon="star" outline onPress={onIncentives} />
              </View>}
              {open && investNoticeKind(n.kind) && onInvestDeposits && <View style={{ paddingHorizontal: 13, paddingBottom: 13 }}>
                <Button label="عرض إيداعات المحفظة" icon="walletin" outline onPress={onInvestDeposits} />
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
