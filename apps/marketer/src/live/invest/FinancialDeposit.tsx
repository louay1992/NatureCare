import React, { useCallback, useRef, useState } from "react";
import { Banner, Button, Txt } from "../../design/kit";
import { Page } from "./parts";
import { useBackGuard, useInvest, useLoaded } from "./session";
import { DepositForm } from "../screens/wallet/DepositForm";
import { CourierDeposit } from "../screens/wallet/CourierDeposit";
import { payments } from "../shamCash";
import { financialCourier } from "./api";

export function FinancialDeposit({ initial }: { initial?: "cash" | "shamcash" }) {
  const { owner, home, hidden, nav, changed } = useInvest();
  const options = useLoaded(() => payments.deposits(), []);
  const [channel, choose] = useState(initial);
  const handler = useRef<(() => void) | null>(null);
  const register = useCallback((fn: (() => void) | null) => { handler.current = fn; }, []);
  useBackGuard(() => {
    if (!handler.current) return false;
    handler.current(); return true;
  });
  const pending = options.data?.items.find(i => i.status === "pending" || i.status === "review");
  const shared = { owner, hidden, balance: home.financial.available, registerClose: register, origin: null, front: null, close: nav.pop };
  if (channel === "cash") return <CourierDeposit {...shared} service={financialCourier} changed={changed} />;
  if (channel === "shamcash" && (pending || options.data?.enabled)) return <DepositForm {...shared} payments={payments} existing={pending}
    onChange={next => { if (next.status === "paid") changed(); }} />;
  return <Page testID="invest-deposit-channel">
    <Txt kind="heading">إيداع في رصيدك المالي</Txt>
    <Txt>تُضاف الإيداعات إلى رصيدك المالي. يمكنكِ بعدها التحويل إلى محفظة استثماراتك.</Txt>
    <Button testID="invest-channel-shamcash" title={pending ? "متابعة إيداع شام كاش" : "إيداع عبر شام كاش"} disabled={!pending && !options.data?.enabled} onPress={() => choose("shamcash")} />
    <Button testID="invest-channel-cash" title="إيداع عبر مندوب توصيل" onPress={() => choose("cash")} />
    {!!options.error && <Banner tone="warning" message="تعذّر تحديث حالة شام كاش" action={{ title: "إعادة المحاولة", onPress: () => void options.reload() }} />}
  </Page>;
}
