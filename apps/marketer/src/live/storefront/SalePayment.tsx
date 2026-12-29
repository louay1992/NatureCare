import React, { useRef, useState } from "react";
import { Linking, View } from "react-native";
import { randomUUID } from "expo-crypto";
import { MessageCircle, Share2, Smartphone } from "lucide-react-native";
import { AnimatedLogo, Landing, MeaningBadge } from "@naturecare/ui";
import { ShamCashPayment, type TsaIntent } from "@naturecare/ui/src/ShamCashPayment";
import { paymentTitle } from "@naturecare/ui/src/shamCash";
import { Banner, Button, Card, Row, Txt } from "../../design/kit";
import { formatMoney } from "../../design/format";
import { usePalette } from "../../design/Theme";
import { space } from "../../design/tokens";
import { paymentTools } from "../paymentSurface";
import type { payments as livePayments } from "../shamCash";
import { shareText, textShareNotice } from "../share/shareText";
import { Sheet, rtlRow } from "./controls";
import { orderPaymentMessage, whatsappLink, type PaymentCode } from "./checkoutOptions";

function ShareInstructions({ intent, order }: { intent: TsaIntent; order: PaymentCode }) {
  const [notice, setNotice] = useState("");
  const message = orderPaymentMessage(order.order_no, formatMoney(intent.amount), intent.wallet, intent.code);
  return <>
    <Button title="إرسال تعليمات الدفع للزبون" icon={MessageCircle} onPress={() => {
      setNotice("");
      void Linking.openURL(whatsappLink(order.customer_phone, message)).catch(() => setNotice("تعذّر فتح واتساب. جرّبي المشاركة."));
    }} />
    <Button title="مشاركة تعليمات الدفع" variant="secondary" icon={Share2} onPress={() => {
      void shareText(message).then(result => setNotice(textShareNotice(result) ?? ""));
    }} />
    {!!notice && <Txt kind="small" accessibilityLiveRegion="polite">{notice}</Txt>}
  </>;
}

export function SalePayment({ code, payments, hidden, refresh, extra }: {
  code: PaymentCode; payments: Pick<typeof livePayments, "create" | "request"> & Partial<Pick<typeof livePayments, "watch">>; hidden: boolean; refresh: () => void;
  extra?: (intent: TsaIntent, update: (next: TsaIntent) => void) => React.ReactNode;
}) {
  const color = usePalette();
  const id = useRef("");
  const lock = useRef(false);
  const [item, setItem] = useState<TsaIntent>();
  const [error, fail] = useState(false);
  const [loading, setLoading] = useState(false);
  const [open, show] = useState(false);
  const paid = item?.status === "paid" || code.status === "paid";
  const review = item?.status === "review" || code.tsa_review;
  const renewable = (item?.status === "expired" || item?.status === "cancelled") && !review && code.available;
  const amount = code.amount ?? code.total;
  const closed = ["delivered", "cancelled", "returned"].includes(code.order_status);
  const resume = async () => {
    if (lock.current || paid || closed) return;
    lock.current = true;
    setLoading(true); fail(false);
    try {
      const current = await payments.request("get", { order_id: code.order_id });
      if (!current && (!code.available || code.tsa_review)) throw Error();
      // A replacement requires an explicit second action after the old terminal state was shown.
      const renew = renewable && !!current && current.id === item?.id && (current.status === "expired" || current.status === "cancelled");
      if (!id.current || (renew && id.current === current?.id)) id.current = randomUUID();
      const next = (renew ? null : current) ?? await payments.create({ id: id.current, kind: "sale", order_id: code.order_id, amount });
      if (!next?.id || next.kind !== "sale" || next.order_id !== code.order_id || next.amount !== amount) throw Error();
      // Concurrent creation by the captain may have returned the same payment under another id.
      // A later explicit renewal must rotate that payment's key, including after recovery.
      id.current = next.id;
      setItem(next);
      show(true);
    } catch { fail(true); }
    finally { lock.current = false; setLoading(false); }
  };
  const close = () => { show(false); refresh(); };
  return <View testID="prepaid-card">
    <Card style={{ gap: space.sm }}>
      <View style={[rtlRow, { gap: space.sm, flexWrap: "wrap" }]}>
        <Smartphone size={20} color={color.brand} />
        <Txt kind="heading" style={{ flexGrow: 1 }}>دفع مسبق بشام كاش</Txt>
        <MeaningBadge label={paid ? "تم الدفع" : review ? "مراجعة الإدارة" : "بانتظار الدفع"} meaning={paid ? "done" : "attention"} icon testID="prepaid-status" />
      </View>
      {paid ? <Landing from="below" style={{ alignItems: "center", gap: 6 }}>
        <AnimatedLogo variant="done" size={52} label="تم الدفع" />
        <Txt kind="heading" tone="brand">مدفوع للإدارة · المطلوب تحصيله صفر</Txt>
        <Txt kind="small" tone="soft">يبقى تسليم الطلب خطوة مستقلة.</Txt>
      </Landing> : closed ? <Txt kind="small">الطلب مغلق. لم يعد الدفع متاحاً.</Txt> : <>
        <Row label="المستحق للإدارة" strong tone="brand" value={hidden ? "••••" : formatMoney(amount)} />
        {!!item && <Txt kind="small" tone="soft">{paymentTitle(item)}</Txt>}
        {review && <Banner tone="info" message="تراجع الإدارة الحوالة. لا تطلبي من الزبون الدفع مجدداً." />}
        {error && <Banner tone="warning" message="تعذّر فتح طلب الدفع. تحقّقي من الاتصال وحدّثي الطلب." action={{ title: "تحديث", onPress: refresh }} />}
        {renewable && <Txt kind="small" tone="soft">إن سبق التحويل تواصلي مع الإدارة قبل إصدار رمز جديد.</Txt>}
        <Button title={renewable ? "لم يتم التحويل، إصدار رمز جديد" : item || review ? "متابعة حالة الدفع" : "فتح تعليمات الدفع"} loading={loading} onPress={() => void resume()} />
      </>}
    </Card>
    {open && item && !closed && (!paid || item.status === "paid") && <Sheet title={`شام كاش · طلب ${code.order_no}`} onClose={close}>
      <ShamCashPayment {...paymentTools} intent={item} watch={payments.watch} request={payments.request} hidden={hidden} onChange={setItem} onClose={close}
        simulation={extra?.(item, setItem)} share={extra ? undefined : <ShareInstructions intent={item} order={code} />} />
    </Sheet>}
  </View>;
}
