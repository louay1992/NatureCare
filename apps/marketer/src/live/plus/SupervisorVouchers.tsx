// «من مشرفتكِ»: the vouchers her supervisor sent her (owner's brief, section 7.2), apart from the Plus prize vouchers
// in source, funding and returns. In the order they can be chosen for her customer or for a purchase from her balance,
// one voucher per order, never with product offers or a prize voucher; the server checks each rule again.
import React, { useEffect, useState } from "react";
import { View } from "react-native";
import { Banner, Button, Card, Txt } from "../../design/kit";
import { formatMoney } from "../../design/format";
import { space } from "../../design/tokens";
import { rpc } from "../api";
import { SteadyWhilePressed, usePressHeld } from "../SteadyWhilePressed";
import { programmeDate } from "../storefront/pointsHistory";
import { SUPERVISOR_VOUCHER } from "./rewardVoucherModel";

export type SupervisorVoucher = { id: string; amount: number; remaining: number; valid_days: number; code: string | null; message: string | null;
  state: "active" | "used" | "expired" | "ended"; expires_at: string; at: string; supervisor: string | null };

const stateText: Record<SupervisorVoucher["state"], string> = { active: "سارية", used: "مستعملة", expired: "انتهت", ended: "انتهت" };

export function usableSupervisorVoucher(v: SupervisorVoucher, now = Date.now()) {
  return v.state === "active" && Number(v.remaining) > 0 && Date.parse(v.expires_at) > now;
}

export function SupervisorVouchers({ channel, selected, onSelect, disabled = false, hidden = false, now }: {
  channel?: "customer" | "personal"; selected?: string | null; onSelect?: (id: string | null) => void; disabled?: boolean; hidden?: boolean; now: number;
}) {
  const [rows, setRows] = useState<SupervisorVoucher[]>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  // It reads its own list, so it holds its own answer: nothing under it moves while she presses.
  const pressHeld = usePressHeld();
  const money = (n: number) => (hidden ? "••••" : formatMoney(n));
  useEffect(() => {
    let live = true;
    rpc<SupervisorVoucher[]>("marketer_supervisor_vouchers").then((data) => { if (live) { setRows(data); setError(""); } })
      .catch(() => { if (live) setError("تعذّر تحميل قسائم مشرفتكِ. تحققي من الاتصال وأعيدي المحاولة."); });
    return () => { live = false; };
  }, [attempt]);
  const shown = rows?.filter((v) => !channel || usableSupervisorVoucher(v, now));
  return <SteadyWhilePressed held={pressHeld}>{!error && (!shown || shown.length === 0) ? null : (
    <View style={{ gap: space.sm }} testID="supervisor-vouchers">
      <Txt kind="small" tone="brand">من مشرفتكِ</Txt>
      {!!error && <Banner tone="warning" message={error} action={{ title: "إعادة المحاولة", onPress: () => setAttempt((n) => n + 1) }} />}
      {shown?.map((v) => {
        const ref = SUPERVISOR_VOUCHER + v.id;
        const usable = usableSupervisorVoucher(v, now);
        return (
          <Card key={v.id} tone={selected === ref ? "gold" : undefined} style={{ gap: space.sm }}>
            <Txt kind="heading">{`قسيمة ${money(v.remaining)}${v.supervisor ? " من " + v.supervisor : ""}`}</Txt>
            <Txt kind="caption" tone="brand">{`${usable ? "سارية" : stateText[v.state]} · حتى ${programmeDate(v.expires_at)}${v.code ? " · " + v.code : ""}`}</Txt>
            {!!v.message && <Txt kind="small">{`«${v.message}»`}</Txt>}
            <Txt kind="caption" tone="soft">
              تُخصم كاملة من ثمن المنتجات في طلب واحد لزبونتكِ أو من رصيدكِ، فلا يقل ثمن المنتجات عن قيمتها. لا تجتمع مع عروض المنتجات أو قسيمة جائزة. ربحكِ محسوب قبل الخصم، وعند المرتجع يعود نصيبه إلى القسيمة ما دامت سارية.
            </Txt>
            {usable && channel && onSelect && (
              <Button title={selected === ref ? "القسيمة محددة" : "اختيار هذه القسيمة"} small variant="secondary" disabled={disabled || selected === ref}
                onPress={() => onSelect(ref)} testID="supervisor-voucher-pick" />
            )}
          </Card>
        );
      })}
    </View>
  )}</SteadyWhilePressed>;
}
