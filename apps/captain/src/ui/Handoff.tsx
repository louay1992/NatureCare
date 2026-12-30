// Hand an order to another captain of the same governorate, and answer offers made to me.
// The sender stays responsible until the receiver accepts (server rule); this screen only shapes the choice.
import React, { useEffect, useMemo, useState } from "react";
import { Linking, Pressable, TextInput, View } from "react-native";
import { randomUUID } from "expo-crypto";
import { Button, Card, Icon, Text, useTheme } from "./primitives";
import { api } from "../services/api";
import { money, ascii } from "../domain/model";
import type { HandoffCandidate, IncomingHandoff, Order } from "../domain/types";
import { ListLoading } from "./Loading";

export function HandoffForm({
  order,
  readonly,
  onSend,
  preselect,
}: {
  order: Order;
  readonly: boolean;
  /** «إسناد الطلب له» from a waiting product: the captain who has it, chosen when he is among the candidates. */
  preselect?: string;
  onSend: (id: string, to: HandoffCandidate, note: string) => Promise<void>;
}) {
  const { colors, s } = useTheme();
  const [list, setList] = useState<HandoffCandidate[] | null>(null),
    [error, setError] = useState(""),
    [query, setQuery] = useState(""),
    [chosen, setChosen] = useState<string | null>(preselect ?? null),
    [note, setNote] = useState(""),
    [sending, setSending] = useState(false),
    [key] = useState(() => randomUUID());
  useEffect(() => {
    let live = true;
    if (readonly) return;
    api
      .handoffCandidates(order.id)
      .then((v) => live && setList(v))
      .catch((e) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [order.id, readonly]);
  const shown = useMemo(() => {
    const q = ascii(query.trim()).toLowerCase();
    return (list || []).filter((c) => !q || c.name.toLowerCase().includes(q) || ascii(c.phone || "").includes(q));
  }, [list, query]);
  const target = list?.find((c) => c.id === chosen) || null;
  return (
    <View style={{ gap: 12 }}>
      <Text style={s.muted}>
        الطلب #{order.order_no} يبقى معك حتى يقبله الكابتن الآخر. إن كان من مستودع آخر يُلغى حجز المنتجات من مستودعك
        ويحجزها هو من مستودعه عند بدء التوصيل.
      </Text>
      <TextInput
        value={query}
        onChangeText={setQuery}
        placeholder="ابحث باسم الكابتن أو رقمه"
        placeholderTextColor={colors.muted}
        accessibilityLabel="ابحث عن كابتن"
        style={s.input}
      />
      {error || readonly ? (
        <Text style={{ color: colors.red }}>{error || "الإسناد يحتاج اتصالًا بالخادم"}</Text>
      ) : list === null ? (
        <ListLoading label="جارٍ تحميل الكباتن" count={3} lines={1} amount={false} />
      ) : !shown.length ? (
        <Text style={s.muted}>لا يوجد كابتن فعّال آخر في المحافظة نفسها.</Text>
      ) : (
        shown.map((c) => {
          const on = c.id === chosen;
          return (
            <Pressable
              key={c.id}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              accessibilityLabel={c.name}
              testID={"candidate-" + c.id}
              onPress={() => setChosen(c.id)}
              style={[
                s.card,
                { padding: 14, gap: 6, borderWidth: on ? 2 : 1, borderColor: on ? colors.primary : colors.border },
              ]}
            >
              <View style={s.row}>
                <Icon name="user" size={20} />
                <Text style={{ fontWeight: "700", flex: 1 }}>{c.name}</Text>
                {on && <Icon name="checkc" size={20} color={colors.green} />}
              </View>
              <View style={[s.row, { flexWrap: "wrap" }]}>
                {c.covers_area && <Hint label="يغطي منطقة الطلب" />}
                {c.same_warehouse && <Hint label="مستودعك نفسه" />}
                <Hint label={`${c.open_orders} طلب مفتوح`} />
                {!!c.warehouse && <Hint label={c.warehouse} />}
              </View>
            </Pressable>
          );
        })
      )}
      <Text style={{ fontWeight: "700" }}>ملاحظة لزميلك</Text>
      <TextInput
        value={note}
        onChangeText={setNote}
        maxLength={500}
        multiline
        placeholder="مثال: الزبون يفضّل الاتصال بعد الخامسة"
        placeholderTextColor={colors.muted}
        accessibilityLabel="ملاحظة الإسناد"
        style={[s.input, { minHeight: 72, textAlignVertical: "top" }]}
      />
      <Button
        label={target ? `إرسال الطلب إلى ${target.name}` : "اختر كابتنًا"}
        icon="swap"
        disabled={!target || sending || readonly}
        testID="handoff-send"
        onPress={() => {
          if (!target) return;
          setSending(true);
          void onSend(key, target, note).finally(() => setSending(false));
        }}
      />
    </View>
  );
}

function Hint({ label }: { label: string }) {
  const { colors } = useTheme();
  return (
    <View style={{ backgroundColor: colors.soft, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3 }}>
      <Text style={{ fontSize: 12, lineHeight: 18, color: colors.text }}>{label}</Text>
    </View>
  );
}

export function IncomingHandoffs({
  items,
  currency,
  busy,
  onDecide,
}: {
  items: IncomingHandoff[];
  currency: string;
  busy: boolean;
  onDecide: (h: IncomingHandoff, accept: boolean) => void;
}) {
  const { colors, s } = useTheme();
  if (!items.length) return null;
  return (
    <View style={{ gap: 10 }} testID="incoming-handoffs">
      <Text style={s.heading}>أُسند إليك ({items.length})</Text>
      {items.map((h) => (
        <Card key={h.id} style={{ gap: 5,padding:11, borderWidth: 1, borderColor: colors.accent }}>
          <View style={s.row}>
            <Icon name="swap" size={20} />
            <Text style={{ fontWeight: "700", flex: 1 }}>
              الطلب #{h.order_no} من {h.from}
            </Text>
            <Text style={{ fontWeight: "700" }}>{money(h.total, currency)}</Text>
          </View>
          {!!(h.area || h.governorate || h.address) && (
            <Text style={s.muted}>{[h.governorate, h.area, h.address].filter(Boolean).join(" · ")}</Text>
          )}
          <Text>
            {h.pieces} قطعة: {h.items.map((i) => i.name + " ×" + i.qty).join("، ")}
          </Text>
          {!!h.note && <Text style={{ color: colors.primary }}>«{h.note}»</Text>}
          <View style={[s.row,{gap:6,flexWrap:"wrap"}]}>
          <Button style={{flexGrow:2}}
            label="قبول الطلب"
            icon="check"
            accent
            disabled={busy}
            testID={"handoff-accept-" + h.id}
            onPress={() => onDecide(h, true)}
          />
            <Button style={{ flexGrow:1 }} label="رفض" outline disabled={busy} onPress={() => onDecide(h, false)} />
            {!!h.from_phone && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={"اتصال بـ " + h.from}
                onPress={() => void Linking.openURL("tel:" + h.from_phone).catch(() => {})}
                style={[s.iconButton, { backgroundColor: colors.paper }]}
              >
                <Icon name="phone" size={20} />
              </Pressable>
            )}
          </View>
        </Card>
      ))}
    </View>
  );
}
