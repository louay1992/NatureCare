import { useEffect, useState } from "react";
import { Linking, TextInput, View, Pressable } from "react-native";
import { Button, Card, Icon, StatusBadge, Text, toneColors, useTheme } from "./primitives";
import { money } from "../domain/model";
import { api } from "../services/api";
import { isShipping, shippingOpLabels, shippingOps, shippingStages, trackingLink, type ShippingOp } from "../domain/shipping";
import type { Order } from "../domain/types";

type Company = { id: string; name: string; tracking_url: string | null; return_loss_bearer?: "naturecare" | "captain" };
export type ShippingPayload = { waybill?: string; note: string; bearer?: "naturecare" | "captain"; loss?: number };

const ops: Record<ShippingOp, { icon: string; tone: "info" | "success" | "warning" | "danger" | "neutral"; note: "none" | "optional" | "required" }> = {
  handoff: { icon: "truck", tone: "info", note: "optional" },
  in_transit: { icon: "truck", tone: "info", note: "optional" },
  delivery_failed: { icon: "phoneoff", tone: "warning", note: "required" },
  deliver: { icon: "checkc", tone: "success", note: "optional" },
  start_return: { icon: "undo", tone: "warning", note: "optional" },
  receive_return: { icon: "inbox", tone: "danger", note: "optional" },
};

/** The officer's sheet for a shipping order: where the parcel is, and the next move the server allows. */
export function ShippingSheet({
  order,
  currency,
  readonly,
  onRun,
}: {
  order: Order;
  currency: string;
  readonly: boolean;
  onRun: (op: ShippingOp, payload: ShippingPayload) => Promise<void>;
}) {
  const { colors, s } = useTheme();
  const [companies, setCompanies] = useState<Company[]>([]),
    [chosen, setChosen] = useState<ShippingOp | null>(null),
    [waybill, setWaybill] = useState(""),
    [note, setNote] = useState(""),
    [picked, setBearer] = useState<"naturecare" | "captain" | null>(null),
    [loss, setLoss] = useState("0"),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    api.shippingCompanies().then((rows) => live && setCompanies(rows as Company[])).catch(() => {});
    return () => { live = false; };
  }, []);
  const company = companies.find((c) => c.id === order.shipping_company_id);
  // Until the captain picks, the company's default decides who bears a return loss.
  const bearer = picked ?? company?.return_loss_bearer ?? "naturecare";
  const stage = order.shipping_stage ? shippingStages[order.shipping_stage] : null;
  const available = isShipping(order) ? shippingOps(order) : [];
  const link = trackingLink(company?.tracking_url, order.waybill_no);
  const cod = Number(order.cod_amount ?? Number(order.items_total) + Number(order.delivery_fee));
  const rule = chosen ? ops[chosen] : null;

  async function submit() {
    if (!chosen || busy) return;
    const lossValue = Number(loss.replace(/[^0-9.]/g, "") || 0);
    if (chosen === "handoff" && waybill.trim().length < 3) return setError("اكتب رقم البوليصة (3 خانات على الأقل).");
    if (rule?.note === "required" && !note.trim()) return setError("اكتب سبب فشل المحاولة.");
    if (chosen === "receive_return" && (!Number.isFinite(lossValue) || lossValue < 0)) return setError("مبلغ الخسارة غير صالح.");
    setBusy(true); setError("");
    try {
      await onRun(chosen, { waybill: waybill.trim(), note, bearer, loss: lossValue });
    } catch (e) {
      setError((e as Error).message || "تعذّر التنفيذ، أعد المحاولة.");
      setBusy(false);
    }
  }

  return (
    <View style={{ gap: 12 }}>
      <Card style={{ backgroundColor: colors.soft, gap: 8 }}>
        <View style={s.row}>
          <Icon name="truck" size={24} />
          <Text style={{ flex: 1, fontWeight: "700" }}>
            {order.customer_name} · #{order.order_no}
          </Text>
          {stage ? <StatusBadge label={stage.label} tone={stage.tone} /> : null}
        </View>
        <Text style={s.muted}>{company ? `شركة الشحن: ${company.name}` : "شركة الشحن"}</Text>
        {order.waybill_no ? (
          <View style={s.row}>
            <Text style={{ fontWeight: "700" }}>بوليصة {order.waybill_no}</Text>
            {link ? <Button outline label="تتبّع الشحنة" icon="pin" onPress={() => void Linking.openURL(link).catch(() => {})} /> : null}
          </View>
        ) : null}
        <Text style={s.muted}>يدفع الزبون للشركة عند الاستلام</Text>
        <Text style={{ fontWeight: "700", fontSize: 22, lineHeight: 30 }}>{money(cod, currency)}</Text>
        <Text style={s.muted}>لا تستلم هذا المبلغ ولا يُسجَّل في عهدتك. تحصّله الشركة وتحوّله للإدارة.</Text>
      </Card>

      {!available.length ? (
        <Text style={s.muted}>لا إجراءات متاحة لهذه الشحنة الآن.</Text>
      ) : !chosen ? (
        <View style={{ gap: 8 }}>
          {available.map((op, i) => (
            <Button key={op} label={shippingOpLabels[op]} icon={ops[op].icon} outline={i > 0} disabled={readonly} onPress={() => { setChosen(op); setError(""); }} />
          ))}
        </View>
      ) : (
        <View style={{ gap: 10 }}>
          <Text style={{ fontWeight: "700" }}>{shippingOpLabels[chosen]}</Text>
          {chosen === "handoff" ? (
            <TextInput
              accessibilityLabel="رقم البوليصة"
              value={waybill}
              onChangeText={setWaybill}
              autoCapitalize="characters"
              autoCorrect={false}
              maxLength={60}
              placeholder="رقم البوليصة من وصل الشركة"
              placeholderTextColor={colors.muted}
              style={[s.input, { textAlign: "left", writingDirection: "ltr" }]}
            />
          ) : null}
          {chosen === "receive_return" ? (
            <>
              <Text style={s.muted}>دفعتَ ثمن المرتجع من جيبك. من يتحمل الخسارة؟</Text>
              <View style={[s.row, { gap: 8 }]}>
                {(["naturecare", "captain"] as const).map((k) => {
                  const on = bearer === k, t = toneColors(colors, on ? "info" : "neutral");
                  return (
                    <Pressable key={k} accessibilityRole="radio" accessibilityState={{ checked: on }} onPress={() => setBearer(k)}
                      style={[s.chip, { flex: 1, minHeight: 48, borderWidth: on ? 2 : 1, borderColor: on ? t.ink : colors.border, borderRadius: 14 }]}>
                      <Text style={{ fontWeight: "700", fontSize: 14 }}>{k === "captain" ? "عليّ" : "على الشركة (تعوّضني)"}</Text>
                    </Pressable>
                  );
                })}
              </View>
              <TextInput
                accessibilityLabel="مبلغ الخسارة"
                value={loss}
                onChangeText={setLoss}
                keyboardType="numeric"
                placeholder="مبلغ ما دفعته للمرتجع"
                placeholderTextColor={colors.muted}
                style={s.input}
              />
              <Text style={s.muted}>الصفر إن لم تدفع شيئًا. عند «على الشركة» تعوّضك الإدارة، وعند «عليّ» تبقى خسارتك.</Text>
            </>
          ) : null}
          <TextInput
            accessibilityLabel="ملاحظة"
            value={note}
            onChangeText={setNote}
            multiline
            placeholder={rule?.note === "required" ? "سبب فشل المحاولة (مطلوب)" : "ملاحظة (اختياري)"}
            placeholderTextColor={colors.muted}
            style={[s.input, { height: 80, textAlignVertical: "top" }]}
          />
          {!!error && <Text accessibilityRole="alert" style={{ color: colors.red }}>{error}</Text>}
          <Button label={busy ? "جارٍ الحفظ…" : "تأكيد"} disabled={busy || readonly} onPress={() => void submit()} />
          <Button outline label="رجوع" disabled={busy} onPress={() => { setChosen(null); setError(""); }} />
        </View>
      )}
    </View>
  );
}
