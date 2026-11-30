import React, { useContext, useEffect, useState } from "react";
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Platform,
  Pressable,
  View,
  Linking,
  StyleSheet,
  useWindowDimensions,
} from "react-native";
import * as Clipboard from "expo-clipboard";
import { Text, Icon, Button, useTheme, useMotion, UiContext, Motion, toneColors, fitFont } from "./primitives";
import { useAnimatedValue } from "./animation";
import { LongPressMenu, MoreButton, type MenuAction } from "./motion";
import { canEditItems, canHandOff } from "../domain/operations";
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
/** The expand chevron turns with the card (down when closed, up when open), at once when motion is reduced. */
function Turn({ open, children }: { open: boolean; children: React.ReactNode }) {
  const motion = useMotion();
  const v = useAnimatedValue(open ? 1 : 0);
  useEffect(() => {
    if (motion) Animated.timing(v, { toValue: open ? 1 : 0, duration: 200, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== "web" }).start();
    else v.setValue(open ? 1 : 0);
  }, [open, motion, v]);
  return <Animated.View style={{ transform: [{ rotate: v.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "180deg"] }) }] }}>{children}</Animated.View>;
}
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
  onHandoff,
  onEdit,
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
  onHandoff?: (o: Order) => void;
  onEdit?: (o: Order) => void;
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
        ? "ابدأ التوصيل"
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
  const t = toneColors(colors, k.tone);
  const copy = (value: string, what: string) =>
    void Clipboard.setStringAsync(value)
      .then(() => AccessibilityInfo.announceForAccessibility?.("نُسخ " + what))
      .catch(() => onError("تعذّر النسخ"));
  // The same actions the card and its details offer, in one menu (long press or «⋯»).
  const actions: MenuAction[] = [
    ...contactButtons.filter((b) => b.url).map((b) => ({ label: b.label, icon: b.icon, onPress: () => link(b.url!) })),
    ...(o.customer_phone ? [{ label: "نسخ الرقم", icon: "copy", onPress: () => copy(o.customer_phone, "الرقم") }] : []),
    ...(address ? [{ label: "نسخ العنوان", icon: "copy", onPress: () => copy(address, "العنوان") }] : []),
    { label: "تفاصيل الطلب", icon: "eye", onPress: () => onDetail(o) },
    ...(isOpen && !actionsDisabled ? [{ label: "الحالة أو ملاحظة", icon: "note", onPress: () => onStatus(o) }] : []),
    ...(onHandoff && canHandOff(o) && !actionsDisabled ? [{ label: "إسناد لكابتن آخر", icon: "swap", onPress: () => onHandoff(o) }] : []),
    ...(onEdit && canEditItems(o) && !actionsDisabled ? [{ label: "تعديل المنتجات", icon: "edit", onPress: () => onEdit(o) }] : []),
  ];
  return (
    <LongPressMenu title={`الطلب #${o.order_no} · ${o.customer_name}`} actions={actions}>
      {(openMenu) => (
    <View testID={"order-" + o.id} style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border, shadowColor: colors.navy }]}>
      <View style={[s.row, { justifyContent: "space-between", gap: 6 }]}>
        <View style={[s.row, { backgroundColor: t.fill, borderRadius: 11, paddingHorizontal: 9, minHeight: 24, gap: 4 }]}>
          <Icon name={k.icon} size={14} color={t.ink} />
          <Text style={[styles.badge, { color: t.ink }]}>{k.label}</Text>
        </View>
        <Text style={[styles.caption, { color: colors.muted, flex: 1 }]}>
          #{o.order_no} · {date(o.created_at)}
        </Text>
        <View style={{ marginVertical: -10, marginLeft: -8 }}>
          <MoreButton label={"إجراءات الطلب " + o.order_no} onPress={openMenu} />
        </View>
      </View>
      {/* The name opens the order; a separate, clearly drawn control expands it in place (roadmap ع12). */}
      <View style={[s.row, styles.identity]}>
        <Pressable accessibilityRole="button" accessibilityLabel={"تفاصيل الطلب " + o.order_no} onPress={() => onDetail(o)} style={{ flex: 1, minHeight: 44, paddingVertical: 8, paddingHorizontal: 6, justifyContent: "center" }}>
          <Text style={styles.name}>{o.customer_name}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={full ? "طي الطلب" : "توسيع الطلب"}
          accessibilityState={{ expanded: full }}
          onPress={() => setExpanded(!expanded)}
          hitSlop={4}
          style={({ pressed }) => [s.row, { minHeight: 36, paddingHorizontal: 10, borderRadius: 18, gap: 4, backgroundColor: pressed || full ? colors.soft : "transparent", borderWidth: 1, borderColor: colors.border }]}
        >
          <Text style={{ fontSize: 13, color: colors.primary, fontWeight: "700" }}>{full ? "أقل" : "المنتجات"}</Text>
          <Turn open={full}>
            <Icon name="chev" size={14} color={colors.primary} />
          </Turn>
        </Pressable>
      </View>
      <Pressable accessibilityRole="button" accessibilityHint="يفتح تفاصيل الطلب كاملة" onPress={() => onDetail(o)} style={[styles.location, wideText && styles.largeTextLocation]}>
        <View style={[s.row, styles.line]}>
          <Icon name="pin" size={15} color={colors.muted} />
          <Text style={[styles.address, { color: colors.muted }]}>{address || "لا يوجد عنوان مسجّل"}</Text>
        </View>
        {!!o.note?.trim() && (
          <View style={[s.row, styles.line, { backgroundColor: colors.warningFill, borderRadius: 12, padding: 8, alignItems: "flex-start" }]}>
            <Icon name="note" size={15} color={colors.warning} />
            {/* Named «ملاحظة الطلب» everywhere the note appears (2.1.5); shown once, open or closed. */}
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={{ fontSize: 12, lineHeight: 20, fontWeight: "700", color: colors.warning }}>ملاحظة الطلب</Text>
              <Text style={[styles.note, { color: colors.warning }]}>{o.note.trim()}</Text>
            </View>
          </View>
        )}
      </Pressable>
      {full && (
        <Motion identity={o.id + "expanded"} fill={false}>
          <View style={{ gap: 10 }}>
            <Text style={s.muted}>
              أُنشئ {date(o.created_at)} · {date(o.status_at)}
            </Text>
            <View style={{ borderWidth: 1, borderColor: colors.border, borderRadius: 14, paddingHorizontal: 12 }}>
              {o.order_items.map((i) => (
                <View key={i.id} style={[s.row, { paddingVertical: 8, borderBottomWidth: 1, borderColor: colors.border }]}>
                  <Text style={{ fontSize: 13, fontWeight: "700", backgroundColor: colors.soft, color: colors.primary, paddingHorizontal: 8, borderRadius: 8 }}>×{i.qty}</Text>
                  <Text style={{ fontSize: 13, flex: 1 }}>{i.products.name}</Text>
                  <Text style={{ fontSize: 13, fontWeight: "700", fontVariant: ["tabular-nums"] }}>{money(Number(i.unit_price) * i.qty, currency)}</Text>
                </View>
              ))}
              <View style={{ paddingVertical: 10, gap: 4 }}>
                <Text style={s.muted}>
                  منتجات {money(o.items_total, currency)} + توصيل {money(o.delivery_fee, currency)}
                </Text>
                <Text style={{ fontWeight: "700", fontSize: 20, lineHeight: 30 }}>المطلوب: {money(o.total, currency)}</Text>
              </View>
            </View>
            {o.captain_note && o.status !== "delivered" && (
              <View style={s.notice}>
                <Text style={{ fontSize: 13, fontWeight: "700" }}>ملاحظتك · {date(o.captain_note_at || o.status_at)}</Text>
                <Text>{o.captain_note}</Text>
              </View>
            )}
            {pending && (
              <View style={s.notice}>
                <Text style={{ fontSize: 13 }}>
                  بانتظار موافقة الإداري على تعديل السعر: {money(pending.old_total, currency)} ← {money(pending.new_total, currency)}
                </Text>
              </View>
            )}
            <Button outline label="التفاصيل" icon="eye" onPress={() => onDetail(o)} />
          </View>
        </Motion>
      )}
      <View style={[s.row, { justifyContent: "space-between", borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.border, paddingTop: 10, gap: 8 }]}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={[styles.caption, { color: colors.muted }]}>
            {isOpen ? "للتحصيل" : "إجمالي الطلب"} · {pieces} قطعة
          </Text>
          <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={[styles.amount, { color: colors.text, fontSize: fitFont(money(o.total, currency), 20) }]}>
            {money(o.total, currency)}
          </Text>
        </View>
        <View style={[s.row, { gap: 6 }]}>
          {contactButtons.map(({ label, icon, url }) => (
            <Pressable
              key={icon}
              accessibilityRole="button"
              accessibilityLabel={label}
              disabled={!url}
              accessibilityState={{ disabled: !url }}
              onPress={() => url && link(url)}
              style={({ pressed }) => [styles.contact, { backgroundColor: colors.soft, opacity: !url ? 0.35 : pressed ? 0.65 : 1 }]}
            >
              <Icon name={icon} color={colors.primary} size={20} />
            </Pressable>
          ))}
        </View>
      </View>
      {(action || isOpen) && (
        <View style={[s.row, { gap: 8 }]}>
          {action && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={actionLabel}
              disabled={actionsDisabled}
              accessibilityState={{ disabled: actionsDisabled }}
              onPress={() => onAction(o, action)}
              style={({ pressed }) => [s.row, styles.action, { flex: 1, minWidth: 0, paddingHorizontal: 10, backgroundColor: colors.action, opacity: actionsDisabled || pressed ? 0.65 : 1 }]}
            >
              <Icon name={action === "delivered" ? "checkc" : action === "assigned" ? "undo" : "truck"} color="#fff" size={18} />
              <Text numberOfLines={1} style={[styles.actionText, { color: "#fff" }]}>{actionLabel}</Text>
            </Pressable>
          )}
          {isOpen && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="تغيير حالة الطلب"
              accessibilityHint="يفتح الحالات وملاحظة الكابتن"
              onPress={() => onStatus(o)}
              style={({ pressed }) => [s.row, styles.action, { flexGrow: action ? 0 : 1, flexShrink: 0, paddingHorizontal: 12, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, opacity: pressed ? 0.65 : 1 }]}
            >
              <Icon name="note" color={colors.primary} size={18} />
              <Text numberOfLines={1} style={[styles.actionText, { color: colors.primary, flexShrink: 0 }]}>الحالة</Text>
            </Pressable>
          )}
        </View>
      )}
    </View>
      )}
    </LongPressMenu>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: 20,
    padding: 16,
    gap: 10,
    shadowOpacity: 0.06,
    shadowOffset: { width: 0, height: 6 },
    shadowRadius: 16,
    elevation: 1,
  },
  badge: { fontSize: 12, lineHeight: 20, fontWeight: "700" },
  identity: { minHeight: 44, gap: 8, paddingVertical: 6 },
  // One loud element per card (Motion UI cards): the customer's name. Generous line height for Arabic glyphs.
  name: { fontSize: 20, lineHeight: 32, fontWeight: "700", paddingVertical: 2 },
  caption: { fontSize: 12, lineHeight: 20 },
  contact: { width: 48, height: 48, borderRadius: 14, justifyContent: "center", alignItems: "center" },
  // Noto Sans Arabic declares 2.11em of ascent+descent against 1.7em lines, so its text box overhangs each line by ~0.2em:
  // the padding keeps that overhang inside the touch target (owner fix 6b37617, kept through the redesign).
  location: { gap: 6, paddingHorizontal: 3, paddingVertical: 6 },
  largeTextLocation: { paddingHorizontal: 6, paddingVertical: 8 },
  line: { gap: 6 },
  address: { flex: 1, fontSize: 15, lineHeight: 25 },
  note: { flex: 1, fontSize: 13, lineHeight: 22 },
  amount: { fontSize: 20, lineHeight: 30, fontWeight: "700", fontVariant: ["tabular-nums"] },
  action: { minHeight: 48, paddingHorizontal: 16, justifyContent: "center", gap: 6, borderRadius: 24 },
  actionText: { fontSize: 15, lineHeight: 24, fontWeight: "700" },
});
