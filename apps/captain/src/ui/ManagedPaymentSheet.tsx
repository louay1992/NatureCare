import React, { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { randomUUID } from "expo-crypto";
import * as Clipboard from "expo-clipboard";
import makeQr from "qrcode-generator";
import { watchPayment } from "../services/liveBus";
import { ShamCashPayment, type TsaIntent } from "@naturecare/ui/src/ShamCashPayment";
import { creditedAmount } from "@naturecare/ui/src/shamCash";
import { LeafButton, Note, Row, Rows } from "@naturecare/ui";
import type { Order } from "../domain/types";
import { requestRefusal, type PaymentRequestRow } from "../domain/payment-requests";
import type { TransferStage } from "../domain/transfer";
import type { api } from "../services/api";
import { Sheet } from "./Sheet";
import { TransferFrame, TransferLoading, TransferPage } from "./TransferPage";
import { buzz } from "./ShippingKit";
import { SaveError, useShut, who } from "./WindowParts";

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

type Source = { order: Order; /** Without it the way to pay cannot change here. */ onMethod?: () => void; /** A question to the administration about this order. */ onDecide?: () => void } | { row: PaymentRequestRow } | { initial: TsaIntent };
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
  const order = "order" in source ? source.order : undefined;
  const row = "row" in source ? source.row : undefined;
  const initial = "initial" in source ? source.initial : undefined;
  const [intent, setIntent] = useState<TsaIntent | null | undefined>(initial);
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);
  const [retry, setRetry] = useState(0);
  const [id, setId] = useState(randomUUID);
  const [shown, setShown] = useState(false);
  const writing = useRef(false);
  /** He gave the code up in order to pay another way: the ways open once the server says that the code no longer counts. */
  const changing = useRef(false);
  const mounted = useRef(false);
  const { ref: closeRef, shut: close } = useShut();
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
    // A code that ended keeps its number; the next one is asked for under another, and a repeated press under the same.
    const key = intent && intent.id === id ? randomUUID() : id;
    if (key !== id) setId(key);
    try {
      const next = await request("create", { kind: "sale", id: key, amount, order_id: order.id });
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

  const method = "order" in source && !simulation ? source.onMethod : undefined;
  const update = (next: TsaIntent) => {
    if (!intent || next.id !== intent.id) return;
    setIntent(next);
    if (next.status !== intent.status || next.forgot !== intent.forgot) {
      if (next.status === "paid") buzz("success");
      onUpdated();
      if (changing.current && next.status === "cancelled" && !next.rejected) { changing.current = false; method?.(); }
    }
  };
  const scope = row?.scope ?? initial?.scope, own = !order, ship = order?.fulfillment_type === "shipping" || (own && scope === "shipping");
  const canStart = order && !paid && !review && (intent === null || intent?.status === "cancelled" || intent?.status === "expired");
  const stale = (paid && intent?.status !== "paid") || (review && !["review", "paid"].includes(intent?.status ?? ""));
  const unavailable = readonly || (intent === undefined && !!error);
  const arrived = intent?.status === "paid", hide = hidden && !shown, show = hidden && !shown ? () => setShown(true) : undefined;
  const as = { own, ship, name: order?.customer_name ?? "" };
  const title = own ? arrived ? "إيصال تسديد" : "تسديد بشام كاش" : arrived ? "إيصال الدفع" : ship ? "دفع الزبون للإدارة" : "الدفع للإدارة";
  const sub = order ? who(order) : [`منك إلى الإدارة، ${scope === "shipping" ? "عهدة الشحن" : "عهدة التوصيل"}`, row ? "الدفعة " + row.request_no : ""].filter(Boolean).join("، ");
  const trial = !!simulation && <Note icon="info" tone="warn" style={{ marginBottom: 12 }}>محاكاة محلية فقط، لا ترسل أي مبلغ.</Note>;
  const frame = { as, amount, hidden: hide, onShow: show, title, sub, onBack: close };
  const page = () => {
    // Nothing is known about the transfer until the server answers: the page says so, and asks nobody to pay.
    if (unavailable) return <TransferFrame {...frame} stage="unread" foot={readonly ? <LeafButton kind="second" label="حسناً" onPress={close} /> : <LeafButton icon="refresh" label="أعد التحقق" onPress={() => { setError(""); setRetry((n) => n + 1); }} />}>
      {trial}<Note icon={readonly ? "unavailable" : "info"} tone={readonly ? "warn" : "bad"} alert>{readonly ? "عد إلى الإنترنت للتحقق من الحوالة. لا تُعد التحويل." : error}</Note>
    </TransferFrame>;
    if (intent === undefined || stale) return <TransferFrame {...frame} stage="reading">{trial}<TransferLoading /></TransferFrame>;
    if (canStart) {
      const stage: TransferStage = !intent ? "start" : intent.rejected ? "refused" : intent.status === "expired" ? "expired" : "cancelled", refused = stage === "refused";
      const start = <LeafButton testID="tsa-start-sale" icon={error ? "refresh" : undefined} label={error ? "أعد المحاولة" : intent ? "جهّز رمزاً جديداً" : "جهّز رمز الدفع"} busy={creating} onPress={() => void create()} />;
      return <TransferFrame {...frame} testID={intent ? "tsa-result-" + (refused || stage === "expired" ? "error" : "cancelled") : undefined} stage={stage} foot={refused ? <LeafButton kind="second" icon="motorcycle" label="تابع جولتك" disabled={creating} onPress={close} /> : start}>
        {trial}
        {!!error && <SaveError>{error}</SaveError>}
        {!refused && <Note icon="info" style={error ? { marginTop: 10 } : undefined}>نجهّز رمزاً خاصاً بهذا الطلب. يكتبه الزبون في خانة الملاحظات فتُعرف حوالته تلقائياً.</Note>}
        <Rows style={{ marginTop: 6 }}>
          {refused && <Row testID="tsa-start-sale" icon="refresh" title="جهّز رمزاً جديداً" note="إن لم يخرج أي مبلغ من حساب الزبون" disabled={creating} onPress={() => void create()} />}
          {!!method && <Row testID="tsa-method" icon="cash" title="غيّر طريقة الدفع" note={ship ? "إلى نقداً لشركة الشحن" : "نقداً، أو شام كاش في وقت آخر"} disabled={creating} onPress={method} />}
          {refused && "order" in source && !!source.onDecide && <Row icon="msg" title="اطلب قراراً من الإدارة" note="إن أراد الزبون أن يدفع بطريقة أخرى" disabled={creating} onPress={source.onDecide} />}
        </Rows>
      </TransferFrame>;
    }
    return <ShamCashPayment key={intent!.id} watch={simulation ? undefined : watchPayment} intent={intent!} captain hidden={hide}
      copy={copy} paste={Clipboard.getStringAsync} matrix={matrix}
      request={async (action, input) => {
        if (readonly || input.id !== intent!.id) throw Error();
        const item = await request(action, input);
        if (!item || item.kind !== intent!.kind || item.order_id !== intent!.order_id || item.id !== intent!.id ||
          Number(item.amount) !== Number(intent!.amount)) throw Error();
        return item;
      }}
      onChange={update}
      view={(flow) => <TransferPage flow={flow} as={as} order={order} title={title} sub={sub} hidden={hide} onShow={show} onClose={close} copy={copy} paste={Clipboard.getStringAsync} matrix={matrix}
        onGiveUp={method ? () => { changing.current = true; } : undefined} onDecide={"order" in source ? source.onDecide : undefined} trial={trial || simulation ? <>{trial}{!!simulation && flow.stage !== "paid" && <View style={{ marginBottom: 12 }}>{simulation(intent!, update)}</View>}</> : undefined} />} />;
  };
  return <Sheet edge="leaf" title={title} closeRef={closeRef} closeDisabled={creating} onClose={onClose} testID="tsa-sheet">{page()}</Sheet>;
}
