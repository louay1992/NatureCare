// Keep the full payment sheet out of the web entry point. The offline worker precaches all chunks.
import React, { useEffect, useState, type ComponentProps } from "react";
import { View } from "react-native";
import { Button, Txt } from "../design/kit";
import { space } from "../design/tokens";

export type { TsaIntent } from "@naturecare/ui/src/ShamCashPayment";
type PaymentModule = typeof import("@naturecare/ui/src/ShamCashPayment");

export function ShamCashPayment(props: ComponentProps<PaymentModule["ShamCashPayment"]>) {
  const [payment, setPayment] = useState<PaymentModule | null | false>(null);
  useEffect(() => {
    if (payment !== null) return;
    let live = true;
    import("@naturecare/ui/src/ShamCashPayment").then(
      module => { if (live) setPayment(module); },
      () => { if (live) setPayment(false); },
    );
    return () => { live = false; };
  }, [payment]);
  if (payment) return <payment.ShamCashPayment {...props} />;
  if (payment === null) return <Txt accessibilityLiveRegion="polite">جارٍ فتح تفاصيل الدفع…</Txt>;
  return <View style={{ padding: space.md, gap: space.md }}>
    <Txt accessibilityLiveRegion="polite">تعذّر تحميل تفاصيل الدفع. تحقّقي من الاتصال ولا تعيدي التحويل.</Txt>
    <Button title="إعادة المحاولة" onPress={() => setPayment(null)} />
    {props.onClose && <Button title="إغلاق" variant="ghost" onPress={props.onClose} />}
  </View>;
}
