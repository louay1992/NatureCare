import React, { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { randomUUID } from "expo-crypto";
import * as Clipboard from "expo-clipboard";
import makeQr from "qrcode-generator";
import { watchPayment } from "../services/liveBus";
import { ShamCashPayment, type TsaIntent } from "@naturecare/ui/src/ShamCashPayment";
import { creditedAmount } from "@naturecare/ui/src/shamCash";
import { Landing } from "@naturecare/ui";
import type { Order } from "../domain/types";
import { money } from "../domain/model";
import { scopeLabels, requestRefusal, type PaymentRequestRow } from "../domain/payment-requests";
import type { api } from "../services/api";
import { Button, Icon, Sheet, Text, useTheme } from "./primitives";
import { NatureLogoLoader } from "./ShippingMotion";
import { buzz } from "./ShippingKit";

function matrix(value: string) {
  const qr = makeQr(0, "M");
  qr.addData(value, "Byte");
  qr.make();
  const length = qr.getModuleCount();
  return Array.from({ length }, (_, y) => Array.from({ length }, (_, x) => qr.isDark(y, x)));
}

async function copy(value: string) {
  if (!await Clipboard.setStringAsync(value, { android: { isSensitive: true } })) throw Error("تعذّر النسخ");
  buzz("success");
}

type Source = { order: Order; onMethod: () => void } | { row: PaymentRequestRow } | { initial: TsaIntent };
export type PaymentSimulation = (intent: TsaIntent, update: (next: TsaIntent) => void) => React.ReactNode;
type Props = {
  request: typeof api.tsaPayment;
  simulation?: PaymentSimulation;
  source: Source;
  hidden: boolean;
  readonly: boolean;
  onClose: () => void;
  onUpdated: () => void;
};

/**
 * The server owns the destination and current sale version. A missing/stale response is never
 * interpreted as a paid sale. The surrounding app reloads its snapshot independently of delivery.
 */
export function ManagedPaymentSheet({ source, hidden, readonly, onClose, onUpdated, request, simulation }: Props) {
  const { colors, s } = useTheme();
  const order = "order" in source ? source.order : undefined;
  const row = "row" in source ? source.row : undefined;
  const initial = "initial" in source ? source.initial : undefined;
  const [intent, setIntent] = useState<TsaIntent | null | undefined>(initial);
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);
  const [retry, setRetry] = useState(0);
  const [id, setId] = useState(randomUUID);
  const [seen, setSeen] = useState<string>();
  const writing = useRef(false);
  const mounted = useRef(false);
  const closeRef = useRef<(() => void) | null>(null);
  const close = () => (closeRef.current ?? onClose)();
  const paid = order?.payment_status === "paid";
  const review = order?.tsa_review;
  const amount = Number(order?.total ?? row?.amount ?? initial?.amount);
  const orderId = order?.id;
  const rowId = row?.id;

  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => {
    if (initial || readonly) return;
    let live = true;
    const load = async () => {
      try {
        const next = await request("get", orderId ? { order_id: orderId } : { id: rowId! });
        if (!live) return;
        if (orderId ? (next && (next.order_id !== orderId || next.kind !== "sale")) :
          (!next || next.id !== rowId || next.kind !== "captain")) throw Error("تعذّر استعادة الطلب. حدّث القائمة ولا تُعد التحويل.");
        if ((next && Number(next.amount) !== amount && !(rowId && creditedAmount(next) === amount)) || (paid && next?.status !== "paid") ||
          (review && next?.status !== "review" && next?.status !== "paid")) {
          throw Error("تغيّرت حالة الدفع. حدّث الطلب ولا تحصّل مبلغاً آخر.");
        }
        setError("");
        setIntent(next);
      } catch (e) {
        if (live) { setIntent(undefined); setError(requestRefusal(e)); }
      }
    };
    void load();
    return () => { live = false; };
  }, [orderId, rowId, initial, amount, paid, review, retry, readonly, request]);

  async function create() {
    if (!order || writing.current || readonly || paid || review) return;
    writing.current = true;
    setCreating(true);
    setError("");
    try {
      const next = await request("create", { kind: "sale", id, amount, order_id: order.id });
      if (!mounted.current) return;
      if (!next || next.kind !== "sale" || next.order_id !== order.id || Number(next.amount) !== amount)
        throw Error("تغيّر الطلب. حدّثه قبل المتابعة.");
      setIntent(next);
      buzz("select");
      if (next.status !== "pending") onUpdated();
    } catch (e) {
      if (mounted.current) { setError(requestRefusal(e)); buzz("error"); }
    } finally {
      writing.current = false;
      if (mounted.current) setCreating(false);
    }
  }

  const update = (next: TsaIntent) => {
    if (!intent || next.id !== intent.id) return;
    setIntent(next);
    if (next.status !== intent.status || next.forgot !== intent.forgot) {
      if (next.status === "paid") buzz("success");
      onUpdated();
    }
  };
  const scope = row?.scope ?? initial?.scope;
  const title = order ? "شام كاش · #" + order.order_no : "دفعة للإدارة";
  const canStart = order && !paid && !review && (intent === null || intent?.status === "cancelled" || intent?.status === "expired");
  const finish = () => {
    if (!canStart || !intent) return close();
    if (intent.id === id) setId(randomUUID());
    setSeen(intent.id);
  };
  const stale = (paid && intent?.status !== "paid") || (review && !["review", "paid"].includes(intent?.status ?? ""));
  const unavailable = readonly || (intent === undefined && !!error);
  return <Sheet title={title} edge steady closeRef={closeRef} closeDisabled={creating} onClose={onClose} testID="tsa-sheet">
    {simulation && <Text style={{ color: colors.warning, fontWeight: "700" }}>محاكاة محلية فقط · لا ترسل أي مبلغ</Text>}
    {!!scope && <Text style={s.muted}>{scopeLabels[scope]}{row ? " · #" + row.request_no : ""}</Text>}
    {unavailable ? <Landing from="below" style={{ gap: 12 }}>
      <Icon name="info" size={28} color={colors.warning} />
      <Text accessibilityRole="alert">{readonly ? "عد إلى الإنترنت للتحقق من الحوالة. لا تُعد التحويل." : error}</Text>
      {!readonly && <Button label="أعد التحقق" icon="refresh" onPress={() => { setError(""); setRetry(n => n + 1); }} />}
    </Landing> : intent === undefined || stale || creating ? <View style={{ paddingVertical: 28, gap: 8, alignItems: "center" }}>
      <NatureLogoLoader variant="fetch" size={58} label="جارٍ التحقق من طلب الدفع" />
      <Text accessibilityLiveRegion="polite">{creating ? "جارٍ تجهيز رمز الدفع…" : "نراجع حالة الحوالة…"}</Text>
    </View> : <>
      {intent && !(canStart && seen === intent.id) && <ShamCashPayment key={intent.id} watch={simulation ? undefined : watchPayment} intent={intent} captain hidden={hidden}
        copy={copy} paste={Clipboard.getStringAsync} matrix={matrix}
        request={async (action, input) => {
          if (readonly || input.id !== intent.id) throw Error();
          const item = await request(action, input);
          if (!item || item.kind !== intent.kind || item.order_id !== intent.order_id || item.id !== intent.id ||
            Number(item.amount) !== Number(intent.amount)) throw Error();
          return item;
        }}
        onCancel={finish} onClose={finish}
        simulation={simulation?.(intent, update)} onChange={update} />}
      {canStart && <Landing from="left" style={{ gap: 10 }}>
        <View style={{ padding: 14, gap: 5, borderRadius: 16, backgroundColor: colors.soft }}>
          <View style={[s.row, { gap: 8 }]}>
            <Icon name="wallet" color={colors.primary} size={22} />
            <Text style={{ flex: 1, fontWeight: "700" }}>المبلغ المطلوب للإدارة</Text>
          </View>
          <Text style={{ fontSize: 26, fontWeight: "700" }}>{hidden ? "••••" : money(amount)}</Text>
          <Text>يدفع الزبون أو من ينوب عنه إلى محفظة الإدارة. لا تستلم أي مبلغ في حسابك أو نقداً.</Text>
        </View>
        <Text style={s.muted}>انتظر تأكيد وصول الحوالة قبل التسليم. تبقى أجرتك مستقلة عن الدفع.</Text>
        {!!error && <Text accessibilityRole="alert" style={{ color: colors.red }}>{error}</Text>}
        <Button testID="tsa-start-sale" label={error ? "إعادة المحاولة" : "تجهيز رمز الدفع"} icon="wallet" onPress={() => void create()} />
        {"order" in source && !simulation && !error && <Button outline icon="swap" label="تغيير طريقة الدفع" onPress={source.onMethod} />}
      </Landing>}
      {order && intent?.status === "paid" && <Text style={s.muted}>لا تُضاف قيمة الطلب إلى عهدتك. أكّد التسليم بعد تسليم المنتجات للزبون.</Text>}
    </>}
  </Sheet>;
}
