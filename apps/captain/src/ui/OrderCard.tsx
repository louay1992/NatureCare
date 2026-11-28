import React, { useContext, useState } from "react";
import { Pressable, View, Linking, useWindowDimensions } from "react-native";
import {
  Text,
  Icon,
  Button,
  StatusBadge,
  s,
  colors,
  UiContext,
  Motion,
} from "./primitives";
import type { Order, PriceRequest, Status } from "../domain/types";
import {
  date,
  money,
  primaryAction,
  orderActionAllowed,
  statuses,
  whatsapp,
  mapLink,
  openStatuses,
} from "../domain/model";
export function OrderCard({
  order: o,
  currency,
  business,
  country,
  captain,
  requests,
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
  onAction: (o: Order, k: Status) => void;
  onDetail: (o: Order) => void;
  onStatus: (o: Order) => void;
  onError: (e: string) => void;
}) {
  const { prefs } = useContext(UiContext),
    [expanded, setExpanded] = useState(prefs.cards === "detailed");
  const { width, fontScale } = useWindowDimensions();
  const stacked = width < 360 || prefs.font === "large" || fontScale > 1.2;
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
  const link = (url: string) => {
    void Linking.openURL(url).catch(() => onError("تعذّر فتح وسيلة التواصل"));
  };
  return (
    <View
      testID={"order-" + o.id}
      style={{
        backgroundColor: "#fff",
        borderRadius: 16,
        padding: 16,
        borderWidth: 1,
        borderColor: colors.border,
        gap: 12,
      }}
    >
      <View style={s.row}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={full ? "طي الطلب" : "توسيع الطلب"}
          accessibilityState={{ expanded: full }}
          onPress={() => setExpanded(!expanded)}
          style={{ flex: 1, minWidth: 0, minHeight: 44, gap: 8 }}
        >
          <View style={s.row}>
            <Text
              style={{
                backgroundColor: colors.soft,
                paddingHorizontal: 8,
                borderRadius: 9,
                color: colors.primary,
                fontSize: 12,
                lineHeight: 20,
                fontWeight: "700",
              }}
            >
              #{o.order_no}
            </Text>
            <Text
              numberOfLines={2}
              style={{
                fontWeight: "700",
                fontSize: 18,
                lineHeight: 28,
                flex: 1,
              }}
            >
              {o.customer_name}
            </Text>
          </View>
          <View style={[s.row, { justifyContent: "space-between" }]}>
            <StatusBadge label={k.label} color={k.color} icon={k.icon} />
            <View style={[s.row, { gap: 4 }]}>
              <Text style={s.muted}>{full ? "طي" : "عرض"}</Text>
              <View
                style={{ transform: [{ rotate: full ? "90deg" : "-90deg" }] }}
              >
                <Icon name="chev" size={14} color={colors.muted} />
              </View>
            </View>
          </View>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={"اتصل بـ" + o.customer_name}
          onPress={() => link("tel:" + o.customer_phone)}
          style={[
            s.iconButton,
            { backgroundColor: colors.soft, alignSelf: "flex-start" },
          ]}
        >
          <Icon name="phone" color="#15803d" size={18} />
        </Pressable>
      </View>
      {!full && (
        <>
          <Pressable
            onPress={() => onDetail(o)}
            style={[
              {
                backgroundColor: "#f5f7f3",
                borderRadius: 8,
                padding: 12,
                minHeight: 44,
                gap: 4,
              },
            ]}
          >
            <Text
              style={{
                fontSize: 14,
                lineHeight: 20,
                fontWeight: "700",
                color: colors.primary,
                writingDirection: "ltr",
              }}
            >
              {o.customer_phone}
            </Text>
            <Text numberOfLines={2} style={s.muted}>
              {o.customer_address || "لا يوجد عنوان مسجّل"}
            </Text>
          </Pressable>
          {o.note && (
            <Pressable
              onPress={() => onDetail(o)}
              accessibilityRole="button"
              accessibilityLabel="قراءة ملاحظة الإدارة"
              style={[s.row, { gap: 8 }]}
            >
              <Icon name="note" size={16} color={colors.accent} />
              <Text numberOfLines={2} style={[s.muted, { flex: 1 }]}>
                {o.note}
              </Text>
            </Pressable>
          )}
          <View
            style={[
              stacked ? { gap: 12 } : s.row,
              { justifyContent: "space-between", minHeight: 48 },
            ]}
          >
            <Pressable
              onPress={() => onDetail(o)}
              style={{ flex: stacked ? undefined : 1, minWidth: 0, gap: 2 }}
            >
              <Text style={s.muted}>
                {openStatuses.includes(o.status)
                  ? "المطلوب تحصيله"
                  : "إجمالي الطلب"}
              </Text>
              <Text style={{ fontWeight: "700", fontSize: 20, lineHeight: 28 }}>
                {money(o.total, currency)}
              </Text>
            </Pressable>
            {action && (
              <Button
                label={
                  action === "in_delivery"
                    ? o.status === "assigned"
                      ? "قيد التوصيل"
                      : "إعادة المحاولة"
                    : action === "assigned"
                      ? "استرجاع الطلب"
                      : "تم التسليم"
                }
                icon={action === "delivered" ? "checkc" : "truck"}
                color={action === "delivered" ? colors.green : colors.primary}
                onPress={() => onAction(o, action)}
                style={stacked ? { width: "100%" } : { maxWidth: "52%" }}
              />
            )}
          </View>
        </>
      )}
      {full && (
        <Motion identity={o.id + "expanded"} fill={false}>
          <View style={{ gap: 10 }}>
            <Text style={s.muted}>
              أُنشئ {date(o.created_at)} · {date(o.status_at)}
            </Text>
            <View
              style={{
                backgroundColor: "#f5f7f3",
                padding: 12,
                borderRadius: 14,
                gap: 7,
              }}
            >
              <Pressable onPress={() => link("tel:" + o.customer_phone)}>
                <Text
                  style={{ fontWeight: "700", fontSize: 17, color: "#15803d" }}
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
                  ملاحظة الإداري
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
            <View style={s.row}>
              {action && (
                <Button
                  style={{ flex: 1 }}
                  label={
                    action === "in_delivery"
                      ? o.status === "assigned"
                        ? "قيد التوصيل"
                        : "إعادة المحاولة"
                      : action === "assigned"
                        ? "استرجاع الطلب"
                        : "تم التسليم"
                  }
                  icon={action === "delivered" ? "checkc" : "truck"}
                  color={action === "delivered" ? colors.green : colors.primary}
                  onPress={() => onAction(o, action)}
                />
              )}
              <Button
                outline
                label="التفاصيل"
                icon="eye"
                onPress={() => onDetail(o)}
                style={{ flex: 1 }}
              />
            </View>
            <View style={s.row}>
              <Button
                label="واتساب"
                color="#25b95b"
                icon="wa"
                style={{ flex: 1 }}
                onPress={() =>
                  link(whatsapp(o, captain, business, currency, country))
                }
              />
              {mapLink(o) && (
                <Button
                  label="الخريطة"
                  outline
                  icon="pin"
                  style={{ flex: 1 }}
                  onPress={() => link(mapLink(o)!)}
                />
              )}
            </View>
            {openStatuses.includes(o.status) && (
              <Button
                label="تغيير حالة الطلب"
                outline
                icon="note"
                onPress={() => onStatus(o)}
              />
            )}
          </View>
        </Motion>
      )}
    </View>
  );
}
