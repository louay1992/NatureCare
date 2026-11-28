import React, { useContext, useState } from "react";
import { Pressable, View, Linking } from "react-native";
import { Text, Icon, Button, s, colors, UiContext, Motion } from "./primitives";
import type { Order, PriceRequest, Status } from "../domain/types";
import {
  date,
  money,
  primaryAction,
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
    [expanded, setExpanded] = useState(false);
  const full = prefs.cards === "detailed" || expanded,
    k = statuses[o.status],
    action = primaryAction(o.status),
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
        borderRadius: 18,
        borderRightWidth: 5,
        borderRightColor: k.color,
        padding: full ? 14 : 9,
        borderWidth: 1,
        borderColor: colors.border,
        gap: full ? 10 : 3,
      }}
    >
      <View style={s.row}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={full ? "طي الطلب" : "توسيع الطلب"}
          onPress={() => setExpanded(!expanded)}
          style={[s.row, { flex: 1, minHeight: 40 }]}
        >
          <Text
            style={{
              backgroundColor: "#eef3ff",
              paddingHorizontal: 8,
              borderRadius: 9,
              color: colors.primary,
              fontSize: 13,
              fontWeight: "800",
            }}
          >
            #{o.order_no}
          </Text>
          <Text
            numberOfLines={full ? 2 : 1}
            style={{ fontWeight: "800", fontSize: full ? 18 : 15, flex: 1 }}
          >
            {o.customer_name}
          </Text>
          <Text
            style={{
              fontSize: 11,
              color: "#fff",
              backgroundColor: k.color,
              paddingHorizontal: 7,
              paddingVertical: 2,
              borderRadius: 12,
            }}
          >
            {k.label}
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={"اتصل بـ" + o.customer_name}
          onPress={() => link("tel:" + o.customer_phone)}
          style={[
            s.iconButton,
            { width: 40, height: 40, backgroundColor: "#e3f8ea" },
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
              s.row,
              {
                backgroundColor: "#f7f9fd",
                borderRadius: 9,
                paddingHorizontal: 8,
                minHeight: 32,
              },
            ]}
          >
            <Text style={{ fontSize: 13, fontWeight: "800", color: "#15803d" }}>
              {o.customer_phone}
            </Text>
            <Text numberOfLines={1} style={[s.muted, { flex: 1 }]}>
              {o.customer_address || "لا يوجد عنوان مسجّل"}
            </Text>
          </Pressable>
          <View
            style={[s.row, { justifyContent: "space-between", minHeight: 46 }]}
          >
            <Pressable onPress={() => onDetail(o)} style={{ flex: 1 }}>
              <Text style={{ fontSize: 13 }}>
                المطلوب{" "}
                <Text style={{ fontWeight: "800", fontSize: 15 }}>
                  {money(o.total, currency)}
                </Text>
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
                backgroundColor: "#f7f9fd",
                padding: 12,
                borderRadius: 14,
                gap: 7,
              }}
            >
              <Pressable onPress={() => link("tel:" + o.customer_phone)}>
                <Text
                  style={{ fontWeight: "800", fontSize: 17, color: "#15803d" }}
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
                      fontWeight: "800",
                      backgroundColor: "#eef3ff",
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
                <Text style={{ fontWeight: "800", fontSize: 19 }}>
                  المطلوب: {money(o.total, currency)}
                </Text>
              </View>
            </View>
            {o.note && (
              <View
                style={[
                  s.notice,
                  { backgroundColor: "#eef3ff", borderColor: "#c9dbff" },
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
