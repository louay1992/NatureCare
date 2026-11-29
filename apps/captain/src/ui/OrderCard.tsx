import React, { useContext, useState } from "react";
import {
  Pressable,
  View,
  Linking,
  StyleSheet,
  useWindowDimensions,
} from "react-native";
import { Text, Icon, Button, useTheme, UiContext, Motion } from "./primitives";
import type { Order, PriceRequest, Status } from "../domain/types";
import {
  date,
  money,
  primaryAction,
  orderActionAllowed,
  statuses,
  whatsapp,
  mapLink,
  ascii,
  openStatuses,
} from "../domain/model";
export function OrderCard({
  order: o,
  currency,
  business,
  country,
  captain,
  requests,
  changing,
  actionsDisabled,
  onAction,
  onDetail,
  onStatus,
  onError,
}: {
  order: Order;
  currency: string;
  business: string;
  country: string;
  captain: string;
  requests: PriceRequest[];
  changing: boolean;
  actionsDisabled: boolean;
  onAction: (o: Order, k: Status) => void;
  onDetail: (o: Order) => void;
  onStatus: (o: Order) => void;
  onError: (e: string) => void;
}) {
  const { colors, s } = useTheme();
  const { prefs } = useContext(UiContext),
    [expanded, setExpanded] = useState(prefs.cards === "detailed");
  const { width, fontScale } = useWindowDimensions();
  const wideText =
    width / (fontScale * (prefs.font === "large" ? 1.15 : 1)) < 310;
  const address = o.customer_address?.trim();
  const destination = o.map_url?.trim() || address ? mapLink(o) : null;
  const dial = ascii(o.customer_phone || "").replace(/[^+0-9]/g, "");
  const pieces = o.order_items.reduce(
    (total, item) => total + Number(item.qty),
    0,
  );
  const isOpen = openStatuses.includes(o.status);
  const full = expanded,
    k = statuses[o.status],
    proposedAction = primaryAction(o.status),
    action =
      proposedAction && orderActionAllowed(o, proposedAction)
        ? proposedAction
        : null,
    pending = requests.find(
      (r) => r.order_id === o.id && r.status === "pending",
    );
  const actionLabel = changing
    ? "جارٍ الحفظ…"
    : action === "in_delivery"
      ? o.status === "assigned"
        ? "قيد التوصيل"
        : "إعادة المحاولة"
      : action === "assigned"
        ? "استرجاع الطلب"
        : "تم التسليم";
  const contactButtons = [
    {
      label: "اتصال",
      icon: "phone",
      url: dial ? "tel:" + dial : null,
      color: colors.primary,
    },
    {
      label: "واتساب",
      icon: "wa",
      url: dial
        ? whatsapp(o, captain, business, currency, country || "963")
        : null,
      color: colors.green,
    },
    { label: "الخريطة", icon: "pin", url: destination, color: colors.primary },
  ];
  const link = (url: string) => {
    void Linking.openURL(url).catch(() => onError("تعذّر فتح الرابط"));
  };
  return (
    <View
      testID={"order-" + o.id}
      style={[
        styles.card,
        { backgroundColor: colors.card, borderColor: colors.border },
      ]}
    >
      <View style={[s.row, styles.header]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={full ? "طي الطلب" : "توسيع الطلب"}
          accessibilityState={{ expanded: full }}
          onPress={() => setExpanded(!expanded)}
          style={styles.identity}
        >
          <Text style={styles.name}>
            {o.customer_name}
          </Text>
          <View style={[s.row, styles.meta]}>
            <View style={[styles.dot, { backgroundColor: k.color }]} />
            <Text style={[styles.caption, { color: colors.muted }]}>
              {k.label}
            </Text>
            <Text style={[styles.orderNo, { color: colors.primary }]}>
              #{o.order_no}
            </Text>
            <View style={{ transform: [{ rotate: full ? "180deg" : "0deg" }] }}>
              <Icon name="chev" size={12} color={colors.muted} />
            </View>
          </View>
        </Pressable>
        <View
          style={[s.row, styles.contactGroup, { backgroundColor: colors.soft }]}
        >
          {contactButtons.map(({ label, icon, url, color }) => (
            <Pressable
              key={icon}
              accessibilityRole="button"
              accessibilityLabel={label}
              disabled={!url}
              accessibilityState={{ disabled: !url }}
              onPress={() => url && link(url)}
              style={({ pressed }) => [
                styles.contact,
                { opacity: !url ? 0.35 : pressed ? 0.65 : 1 },
              ]}
            >
              <Icon name={icon} color={color} size={19} />
            </Pressable>
          ))}
        </View>
      </View>
      {!full && (
        <Pressable
          accessibilityRole="button"
          accessibilityHint="يفتح تفاصيل الطلب كاملة"
          onPress={() => onDetail(o)}
          style={[styles.location, wideText && styles.largeTextLocation]}
        >
          <View style={[s.row, styles.line]}>
            <Icon name="pin" size={15} color={colors.primary} />
            <Text style={styles.address}>
              {address || "لا يوجد عنوان مسجّل"}
            </Text>
          </View>
          {!!o.note?.trim() && (
            <View style={[s.row, styles.line]}>
              <Icon name="note" size={15} color={colors.warning} />
              <Text style={[styles.note, { color: colors.warning }]}>
                {o.note.trim()}
              </Text>
            </View>
          )}
        </Pressable>
      )}
      {full && (
        <Motion identity={o.id + "expanded"} fill={false}>
          <View style={{ gap: 10 }}>
            <Text style={s.muted}>
              أُنشئ {date(o.created_at)} · {date(o.status_at)}
            </Text>
            <View
              style={{
                backgroundColor: colors.bg,
                padding: 12,
                borderRadius: 14,
                gap: 7,
              }}
            >
              <Pressable onPress={() => link("tel:" + o.customer_phone)}>
                <Text
                  style={{
                    fontWeight: "700",
                    fontSize: 17,
                    color: colors.green,
                  }}
                >
                  {o.customer_phone}
                </Text>
              </Pressable>
              <Text>{o.customer_address || "لا يوجد عنوان مسجّل"}</Text>
            </View>
            <View
              style={{
                borderWidth: 1,
                borderColor: colors.border,
                borderRadius: 14,
                paddingHorizontal: 12,
              }}
            >
              {o.order_items.map((i) => (
                <View
                  key={i.id}
                  style={[
                    s.row,
                    {
                      paddingVertical: 8,
                      borderBottomWidth: 1,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <Text
                    style={{
                      fontSize: 13,
                      fontWeight: "700",
                      backgroundColor: colors.soft,
                      color: colors.primary,
                      paddingHorizontal: 8,
                      borderRadius: 8,
                    }}
                  >
                    ×{i.qty}
                  </Text>
                  <Text style={{ fontSize: 14, flex: 1 }}>
                    {i.products.name}
                  </Text>
                  <Text style={{ fontSize: 14, fontWeight: "700" }}>
                    {money(Number(i.unit_price) * i.qty, currency)}
                  </Text>
                </View>
              ))}
              <View style={{ paddingVertical: 10, gap: 5 }}>
                <Text style={s.muted}>
                  منتجات {money(o.items_total, currency)} + توصيل{" "}
                  {money(o.delivery_fee, currency)}
                </Text>
                <Text style={{ fontWeight: "700", fontSize: 19 }}>
                  المطلوب: {money(o.total, currency)}
                </Text>
              </View>
            </View>
            {o.note && (
              <View
                style={[
                  s.notice,
                  { backgroundColor: colors.soft, borderColor: colors.border },
                ]}
              >
                <Text style={{ fontSize: 14, fontWeight: "700" }}>
                  ملاحظة الطلب
                </Text>
                <Text>{o.note}</Text>
              </View>
            )}
            {o.captain_note && o.status !== "delivered" && (
              <View style={s.notice}>
                <Text style={{ fontSize: 14, fontWeight: "700" }}>
                  ملاحظتك · {date(o.captain_note_at || o.status_at)}
                </Text>
                <Text>{o.captain_note}</Text>
              </View>
            )}
            {pending && (
              <View style={s.notice}>
                <Text style={{ fontSize: 14 }}>
                  بانتظار موافقة الإداري على تعديل السعر:{" "}
                  {money(pending.old_total, currency)} ←{" "}
                  {money(pending.new_total, currency)}
                </Text>
              </View>
            )}
            <Button
              outline
              label="التفاصيل"
              icon="eye"
              onPress={() => onDetail(o)}
            />
          </View>
        </Motion>
      )}
      <View
        style={[
          wideText ? styles.wideFooter : s.row,
          styles.footer,
          { borderColor: colors.border },
        ]}
      >
        <View style={wideText ? undefined : styles.summary}>
          <Text style={[styles.caption, { color: colors.muted }]}>
            {isOpen ? "للتحصيل" : "إجمالي الطلب"} · {pieces} قطعة
          </Text>
          <Text style={[styles.amount, { color: colors.primary }]}>
            {money(o.total, currency)}
          </Text>
        </View>
        {(action || isOpen) && (
          <View style={[s.row, styles.actions]}>
            {action && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={actionLabel}
                disabled={actionsDisabled}
                accessibilityState={{ disabled: actionsDisabled }}
                onPress={() => onAction(o, action)}
                style={({ pressed }) => [
                  s.row,
                  styles.action,
                  {
                    backgroundColor: colors.action,
                    opacity: actionsDisabled || pressed ? 0.65 : 1,
                  },
                ]}
              >
                <Icon
                  name={action === "delivered" ? "checkc" : "truck"}
                  color="#fff"
                  size={16}
                />
                <Text style={[styles.actionText, { color: "#fff" }]}>
                  {actionLabel}
                </Text>
              </Pressable>
            )}
            {isOpen && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="تغيير حالة الطلب"
                accessibilityHint="يفتح الحالات وملاحظة الكابتن"
                onPress={() => onStatus(o)}
                style={({ pressed }) => [
                  s.row,
                  styles.action,
                  { backgroundColor: colors.soft, opacity: pressed ? 0.65 : 1 },
                ]}
              >
                <Icon name="note" color={colors.primary} size={16} />
                <Text style={[styles.actionText, { color: colors.primary }]}>
                  الحالة
                </Text>
              </Pressable>
            )}
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 7,
    gap: 5,
  },
  header: { justifyContent: "space-between", gap: 6 },
  identity: { flex: 1, minWidth: 0, minHeight: 44, justifyContent: "center" },
  // Arabic glyphs can overhang the line box by a few pixels; keep them inside the tappable area.
  name: { fontSize: 17, lineHeight: 23, fontWeight: "700", paddingHorizontal: 4 },
  meta: { gap: 5, flexWrap: "wrap" },
  dot: { width: 6, height: 6, borderRadius: 3 },
  caption: { fontSize: 12, lineHeight: 18 },
  orderNo: { fontSize: 12, lineHeight: 18, fontWeight: "700" },
  contactGroup: { gap: 0, borderRadius: 15 },
  contact: {
    width: 44,
    height: 44,
    justifyContent: "center",
    alignItems: "center",
  },
  location: { gap: 2, paddingHorizontal: 3, paddingVertical: 4 },
  largeTextLocation: { paddingHorizontal: 6, paddingVertical: 8 },
  line: { gap: 6 },
  address: { flex: 1, fontSize: 14, lineHeight: 23 },
  note: { flex: 1, fontSize: 13, lineHeight: 22 },
  wideFooter: { alignItems: "stretch" },
  footer: { gap: 5, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 5 },
  summary: { flex: 1, minWidth: 0 },
  amount: { fontSize: 17, lineHeight: 23, fontWeight: "700" },
  actions: { flexShrink: 1, gap: 4 },
  action: {
    minHeight: 44,
    minWidth: 44,
    paddingHorizontal: 8,
    paddingVertical: 4,
    justifyContent: "center",
    gap: 4,
    borderRadius: 11,
    flexShrink: 1,
  },
  actionText: { fontSize: 13, lineHeight: 19, fontWeight: "700" },
});
