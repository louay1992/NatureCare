import React, { useState } from "react";
import { View, TextInput, Pressable, Linking, Share } from "react-native";
import { Text, Button, Icon, Card, useTheme, toneColors } from "./primitives";
import {
  date,
  money,
  openStatuses,
  statusActions,
  orderActionAllowed,
  statuses,
  amount,
  mapLink,
  whatsapp,
} from "../domain/model";
import type { Order, Status, Snapshot, OrderEvent } from "../domain/types";
import { canEditItems, canHandOff, isPrivate, isRestored } from "../domain/operations";
import { api } from "../services/api";
export function Confirm({
  message,
  confirm,
  cancel,
  label = "تأكيد",
  danger = false,
  pending = false,
  error = "",
}: {
  message: string;
  confirm: () => void;
  cancel: () => void;
  label?: string;
  danger?: boolean;
  pending?: boolean;
  error?: string;
}) {
  const { colors, s } = useTheme();
  return (
    <View style={{ gap: 18 }}>
      <View
        style={{
          alignSelf: "center",
          padding: 20,
          borderRadius: 40,
          backgroundColor: danger ? colors.dangerFill : colors.soft,
        }}
      >
        <Icon
          name={danger ? "xc" : "checkc"}
          color={danger ? colors.red : colors.primary}
          size={38}
        />
      </View>
      <Text style={{ fontSize: 18, textAlign: "center", lineHeight: 30 }}>
        {message}
      </Text>
      {!!error && (
        <Text accessibilityRole="alert" style={{ color: colors.red }}>
          {error}
        </Text>
      )}
      <View style={s.row}>
        <Button
          label={label}
          color={danger ? colors.dangerAction : colors.action}
          onPress={confirm}
          disabled={pending}
          style={{ flex: 1 }}
        />
        <Button
          label="إلغاء"
          outline
          disabled={pending}
          onPress={cancel}
          style={{ flex: 1 }}
        />
      </View>
    </View>
  );
}
export function StatusForm({
  order,
  onSave,
  busy,
}: {
  order: Order;
  onSave: (status: Status, note: string) => void;
  busy: boolean;
}) {
  const { colors, s } = useTheme();
  const [chosen, setChosen] = useState<Status | null>(
      statusActions.includes(order.status) ? order.status : null,
    ),
    [note, setNote] = useState(order.captain_note || ""),
    [error, setError] = useState("");
  return (
    <View style={{ gap: 12 }}>
      <View style={[s.row, { flexWrap: "wrap" }]}>
        {statusActions
          .filter((k) => orderActionAllowed(order, k))
          .map((k) => (
            <Pressable
              key={k}
              accessibilityRole="radio"
              accessibilityState={{ checked: k === chosen }}
              onPress={() => setChosen(k)}
              style={[
                s.chip,
                {
                  borderWidth: k === chosen ? 2 : 1,
                  borderColor: k === chosen ? toneColors(colors, statuses[k].tone).ink : colors.border,
                  width: "48%",
                  borderRadius: 14,
                  minHeight: 54,
                },
              ]}
            >
              <Icon name={statuses[k].icon} color={toneColors(colors, statuses[k].tone).ink} />
              <Text style={{ fontSize: 14, fontWeight: "700" }}>
                {k === "delivered" ? "تم التسليم" : statuses[k].label}
              </Text>
            </Pressable>
          ))}
      </View>
      <TextInput
        accessibilityLabel="ملاحظة الحالة"
        value={note}
        onChangeText={setNote}
        multiline
        placeholderTextColor={colors.muted}
        placeholder={
          chosen === "other" ? "اكتب الملاحظة (مطلوبة)" : "ملاحظة (اختياري)"
        }
        style={[s.input, { height: 105, textAlignVertical: "top" }]}
      />
      {error && <Text style={{ color: colors.red }}>{error}</Text>}
      <Button
        label="حفظ"
        disabled={busy || !chosen}
        onPress={() => {
          if (chosen === "other" && !note.trim()) {
            setError("اكتب الملاحظة");
            return;
          }
          if (chosen) onSave(chosen, note);
        }}
      />
    </View>
  );
}
export function PriceForm({
  order,
  mode,
  onSave,
  busy,
  currency,
}: {
  order: Order;
  mode: "request" | "direct";
  onSave: (payload: {
    total: string;
    reason: string;
    prices: { item_id: string; unit_price: number }[];
  }) => Promise<void>;
  busy: boolean;
  currency: string;
}) {
  const { colors, s } = useTheme();
  const [total, setTotal] = useState(String(order.total)),
    [reason, setReason] = useState(""),
    [prices, setPrices] = useState(
      Object.fromEntries(
        order.order_items.map((i) => [i.id, String(i.unit_price)]),
      ),
    ),
    [error, setError] = useState("");
  const direct = mode === "direct",
    sum = order.order_items.reduce(
      (n, i) => n + (amount(prices[i.id]) || 0) * i.qty,
      0,
    );
  return (
    <View style={{ gap: 12 }}>
      <Card style={{ backgroundColor: colors.bg }}>
        <Text style={s.muted}>إجمالي الفاتورة الحالي (شامل التوصيل)</Text>
        <Text style={{ fontSize: 25, fontWeight: "700" }}>
          {money(order.total, currency)}
        </Text>
        <Text style={s.muted}>
          منتجات {money(order.items_total, currency)} + توصيل{" "}
          {money(order.delivery_fee, currency)}
        </Text>
      </Card>
      {direct ? (
        order.order_items.map((i) => (
          <View key={i.id} style={{ gap: 8 }}>
            <Text style={{ flex: 1 }}>
              {i.products.name} × {i.qty}
            </Text>
            <TextInput
              accessibilityLabel={"سعر " + i.products.name}
              value={prices[i.id]}
              keyboardType="decimal-pad"
              onChangeText={(v) => setPrices({ ...prices, [i.id]: v })}
              style={[s.input, { width: "100%", textAlign: "right" }]}
            />
          </View>
        ))
      ) : (
        <>
          <Text>الإجمالي المطلوب</Text>
          <TextInput
            testID="requested-total"
            accessibilityLabel="الإجمالي المطلوب"
            value={total}
            onChangeText={setTotal}
            keyboardType="decimal-pad"
            style={[s.input, { fontSize: 22, fontWeight: "700" }]}
          />
          <Text style={{ color: colors.primary }}>
            الفرق: {money((amount(total) || 0) - Number(order.total), currency)}
          </Text>
        </>
      )}
      {direct && <Text>إجمالي المنتجات: {money(sum, currency)}</Text>}
      <TextInput
        testID="price-reason"
        accessibilityLabel="سبب تعديل السعر"
        multiline
        placeholderTextColor={colors.muted}
        placeholder="سبب التعديل (مطلوب)"
        value={reason}
        onChangeText={setReason}
        style={[s.input, { height: 90, textAlignVertical: "top" }]}
      />
      {error && <Text style={{ color: colors.red }}>{error}</Text>}
      <Button
        label={direct ? "حفظ السعر" : "إرسال الطلب للإداري"}
        disabled={busy}
        onPress={() => {
          const changed = order.order_items
            .filter((i) => String(i.unit_price) !== prices[i.id])
            .map((i) => ({
              item_id: i.id,
              unit_price: amount(prices[i.id]) ?? NaN,
            }));
          if (!reason.trim()) {
            setError("اكتب سبب التعديل");
            return;
          }
          if (direct && !changed.length) {
            setError("لم تغيّر أي سعر");
            return;
          }
          void onSave({ total, reason, prices: changed }).catch((e) =>
            setError(e.message),
          );
        }}
      />
    </View>
  );
}
export function OrderDetails({
  order: o,
  snapshot,
  onStatus,
  onPrice,
  onEdit,
  onHandoff,
  onWithdrawHandoff,
  onWithdrawEdit,
  readonly,
  onError,
}: {
  order: Order;
  snapshot: Snapshot;
  onStatus: () => void;
  onPrice: (mode: "request" | "direct") => void;
  onEdit?: () => void;
  onHandoff?: () => void;
  onWithdrawHandoff?: (id: string) => void;
  onWithdrawEdit?: (id: string) => void;
  readonly: boolean;
  onError: (s: string) => void;
}) {
  const { colors, s } = useTheme();
  const [events, setEvents] = useState<OrderEvent[] | null>(null),
    [historyLimit, setHistoryLimit] = useState(50),
    [show, setShow] = useState(false),
    [error, setError] = useState("");
  const currency = snapshot.settings.currency || "",
    pending = snapshot.prices.find(
      (p) => p.order_id === o.id && p.status === "pending",
    ),
    last = snapshot.prices.find((p) => p.order_id === o.id),
    status = statuses[o.status],
    handoff = snapshot.workbench?.outgoing.find((h) => h.order_id === o.id && h.status === "pending"),
    edit = snapshot.workbench?.edits.find((e) => e.order_id === o.id);
  const load = () => {
    setShow(true);
    if (readonly) {
      setError("سجل الطلب غير متاح دون اتصال");
      return;
    }
    setError("");
    setHistoryLimit(50);
    void api
      .history(o.id)
      .then((v) => setEvents(v.slice().reverse()))
      .catch((e) => setError(e.message));
  };
  const link = (url: string) =>
    void Linking.openURL(url).catch(() => onError("تعذر فتح الرابط"));
  return (
    <View style={{ gap: 13 }}>
      <View style={s.row}>
        <Text style={{ fontWeight: "700", fontSize: 19, flex: 1 }}>
          #{o.order_no} — {o.customer_name}
        </Text>
        <Text style={{ color: toneColors(colors, status.tone).ink, fontWeight: "700" }}>
          {isRestored(o) ? "مسترجع من الإلغاء" : isPrivate(o) ? "طلب خاص" : status.label}
        </Text>
      </View>
      <Text style={s.muted}>
        أُنشئ {date(o.created_at)} · الحالة {date(o.status_at)}
      </Text>
      <Card style={{ backgroundColor: colors.bg }}>
        <Text style={{ fontWeight: "700", color: colors.primary }}>الزبون</Text>
        <Pressable
          onPress={() => link("tel:" + o.customer_phone)}
          style={{ paddingVertical: 12 }}
        >
          <Text
            style={{ fontSize: 20, fontWeight: "700", color: colors.green }}
          >
            {o.customer_phone}
          </Text>
        </Pressable>
        <Text>{o.customer_address}</Text>
        <View style={[s.row, { marginTop: 12 }]}>
          <Button
            style={{ flex: 1 }}
            label="واتساب"
            color={colors.action}
            icon="wa"
            onPress={() =>
              link(
                whatsapp(
                  o,
                  snapshot.captain.name,
                  snapshot.settings.business_name || "",
                  currency,
                  snapshot.settings.phone_country || "",
                ),
              )
            }
          />
          {mapLink(o) && (
            <Button
              style={{ flex: 1 }}
              label="الخريطة"
              outline
              icon="pin"
              onPress={() => link(mapLink(o)!)}
            />
          )}
        </View>
      </Card>
      <Card>
        <Text style={{ fontWeight: "700", color: colors.primary }}>
          المنتجات
        </Text>
        {o.order_items.map((i) => (
          <View
            key={i.id}
            style={[
              s.row,
              {
                paddingVertical: 10,
                borderBottomWidth: 1,
                borderColor: colors.border,
              },
            ]}
          >
            <Text style={{ fontWeight: "700", color: colors.primary }}>
              ×{i.qty}
            </Text>
            <Text style={{ flex: 1 }}>{i.products.name}</Text>
            <Text>{money(i.unit_price, currency)}</Text>
          </View>
        ))}
        <Text style={[s.muted, { marginTop: 10 }]}>
          منتجات {money(o.items_total, currency)} + توصيل{" "}
          {money(o.delivery_fee, currency)}
        </Text>
        <Text style={{ fontSize: 24, fontWeight: "700", marginTop: 5 }}>
          المطلوب {money(o.total, currency)}
        </Text>
      </Card>
      {o.note && (
        <View
          style={[
            s.notice,
            { backgroundColor: colors.soft, borderColor: colors.border },
          ]}
        >
          <Text style={{ fontWeight: "700" }}>من الإداري</Text>
          <Text>{o.note}</Text>
          <Text style={s.muted}>
            {date(
              snapshot.notifications.find(
                (n) => n.order_id === o.id && n.kind === "admin_note",
              )?.created_at ||
                events?.find((e) => e.note?.startsWith("ملاحظة من الإداري"))
                  ?.created_at ||
                o.created_at,
            )}
          </Text>
        </View>
      )}
      {o.captain_note && (
        <View style={s.notice}>
          <Text style={{ fontWeight: "700" }}>
            ملاحظتك · {date(o.captain_note_at || o.status_at)}
          </Text>
          <Text>{o.captain_note}</Text>
        </View>
      )}
      {last && (
        <View style={s.notice}>
          <Text style={{ fontWeight: "700" }}>
            {last.status === "pending"
              ? "بانتظار موافقة الإداري على تعديل الإجمالي"
              : last.status === "approved"
                ? "وافق الإداري على تعديل الإجمالي"
                : "رفض الإداري تعديل الإجمالي"}
          </Text>
          <Text>
            {money(last.old_total, currency)} ←{" "}
            {money(last.new_total, currency)}
          </Text>
          <Text>{last.reason}</Text>
          {last.admin_note && <Text>{last.admin_note}</Text>}
        </View>
      )}
      {handoff && (
        <View style={s.notice} testID="handoff-pending">
          <Text style={{ fontWeight: "700" }}>بانتظار قبول {handoff.to} للإسناد</Text>
          <Text style={s.muted}>يبقى الطلب معك حتى يقبله. {handoff.note || ""}</Text>
          {onWithdrawHandoff && (
            <Button label="سحب الإسناد" outline icon="undo" disabled={readonly} onPress={() => onWithdrawHandoff(handoff.id)} />
          )}
        </View>
      )}
      {edit && (
        <View style={s.notice} testID="edit-pending">
          <Text style={{ fontWeight: "700" }}>بانتظار تسعير المسوّقة</Text>
          <Text>{edit.items.map((i) => i.name + " ×" + i.qty).join("، ")}</Text>
          <Text style={s.muted}>يبقى الإجمالي الحالي مرجع التسليم حتى قرارها.</Text>
          {onWithdrawEdit && (
            <Button label="سحب طلب التسعير" outline icon="undo" disabled={readonly} onPress={() => onWithdrawEdit(edit.id)} />
          )}
        </View>
      )}
      <Button
        label={show ? "إعادة تحميل سجل الطلب" : "سجل الطلب"}
        outline
        icon="note"
        onPress={load}
      />
      {show && (
        <View style={{ gap: 8 }}>
          {error ? (
            <Text style={{ color: colors.red }}>{error}</Text>
          ) : events === null ? (
            <Text>جارٍ تحميل السجل…</Text>
          ) : events.length ? (
            events.slice(0, historyLimit).map((e, i) => (
              <View
                key={e.id || i}
                style={{
                  borderRightWidth: 2,
                  borderColor: statuses[e.status] ? toneColors(colors, statuses[e.status].tone).ink : colors.primary,
                  paddingRight: 10,
                }}
              >
                <Text style={{ fontWeight: "700" }}>
                  {statuses[e.status]?.label || e.status} · {date(e.created_at)}
                </Text>
                {e.note && <Text style={s.muted}>{e.note}</Text>}
              </View>
            ))
          ) : (
            <Text>لا أحداث مسجلة لهذا الطلب</Text>
          )}
          {events && events.length > historyLimit && (
            <Button
              label="أحداث أقدم"
              outline
              onPress={() => setHistoryLimit(historyLimit + 50)}
            />
          )}
        </View>
      )}
      {openStatuses.includes(o.status) && (
        <>
          <Button
            label="تغيير الحالة / ملاحظة"
            icon="note"
            disabled={readonly}
            onPress={onStatus}
          />
          {onEdit && canEditItems(o) && (
            <Button label="تعديل المنتجات" icon="edit" outline disabled={readonly} onPress={onEdit} testID="edit-items" />
          )}
          {onHandoff && canHandOff(o) && !handoff && (
            <Button label="إسناد لكابتن آخر" icon="swap" outline disabled={readonly} onPress={onHandoff} testID="handoff" />
          )}
          {o.order_source === "marketer_app" && (
            <Text style={s.muted}>
              أسعار منتجات المسوّقة مثبتة. المنتج المضاف يُسعَّر بربحها المحفوظ أو ينتظر موافقتها.
            </Text>
          )}
          {!pending && o.order_source !== "marketer_app" && (
            <Button
              label="طلب تعديل الإجمالي"
              icon="tag"
              outline
              disabled={readonly}
              onPress={() => onPrice("request")}
            />
          )}{" "}
          {snapshot.settings.captain_can_edit_price === "true" &&
            o.order_source !== "marketer_app" && (
              <Button
                label="تعديل السعر مباشرة"
                outline
                icon="cash"
                disabled={readonly}
                onPress={() => onPrice("direct")}
              />
            )}
        </>
      )}
      {o.delivered_at && (
        <Text style={{ color: colors.green }}>
          سُلّم {date(o.delivered_at)}
        </Text>
      )}
      <Button
        label="مشاركة ملخص الطلب"
        outline
        icon="msg"
        onPress={() =>
          void Share.share({
            message: `طلب #${o.order_no}\n${o.customer_name}\n${o.order_items.map((i) => i.products.name + " × " + i.qty).join("\n")}\nالمطلوب: ${money(o.total, currency)}`,
          })
        }
      />
    </View>
  );
}
