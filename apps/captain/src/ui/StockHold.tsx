// Stock holds on the captain's side: the line under a held order («بحاجة إجراء توفر») and the window it opens: what is missing and when it is
// expected, the transfer that brings it, asking the company, and checking his stock again once it is settled.
import React, { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Platform, View } from "react-native";
import * as Haptics from "expo-haptics";
import { GoodsRow, Ground, L, LeafButton, Note, Row, Rows, useLeaf } from "@naturecare/ui";
import { piecesOf } from "../domain/goods";
import { etaLabel, holdSummary, holdTag, lineReason, type ConfirmResult, type HoldLine, type StockHold } from "../domain/supply";
import { pictureById, said } from "./goodsParts";
import { Empty } from "./primitives";
import { Sheet } from "./Sheet";
import { StatusLine } from "./StatusLine";

const native = Platform.OS !== "web";

export function HoldStrip({ hold, onPress, dense }: { hold: StockHold; onPress: () => void; dense?: boolean }) {
  const summary = holdSummary(hold), eta = etaLabel(hold.eta);
  return <StatusLine testID={"hold-" + hold.order_id} icon="box" tone="warn" title={holdTag} lines={dense ? [`${summary}، ${eta}`] : [summary, eta]} says={hold.order_id + hold.lines.length} label={`${holdTag}: ${summary}، ${eta}`} hint="يفتح إجراءات توفر المخزون" onPress={onPress} />;
}

type Phase = "idle" | "checking" | "cleared" | "short" | "error";
/** The transfers that bring what is missing, each once, with what it brings of it. */
const bringing = (lines: HoldLine[]) => [...new Map(lines.filter((x) => x.transfer).map((x) => [x.transfer!.id, { ...x.transfer!, eta: x.eta, of: lines.filter((y) => y.transfer?.id === x.transfer!.id) }])).values()];

export function HoldWindow({ hold, customer, readonly, confirm, onSupply, onTransfer, onInvoice, onCleared, onClose }: {
  /** Nothing when it waits no more. */ hold?: StockHold; customer?: string | null; readonly: boolean; confirm: () => Promise<ConfirmResult>;
  onSupply: () => void; onTransfer: (id?: string) => void; onInvoice: () => void; onCleared: (r: ConfirmResult) => void; onClose: () => void;
}) {
  const c = useLeaf(), [phase, setPhase] = useState<Phase>("idle"), [result, setResult] = useState<ConfirmResult | null>(null), [error, setError] = useState(""), alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  async function check() {
    setPhase("checking"); setError("");
    const started = Date.now();
    try {
      const r = await confirm();
      // A result that lands instantly still lets the waiting state read (no flash).
      await new Promise((ok) => setTimeout(ok, Math.max(0, 700 - (Date.now() - started))));
      if (!alive.current) return;
      setResult(r);
      setPhase(r.cleared ? "cleared" : "short");
      AccessibilityInfo.announceForAccessibility?.(r.cleared ? "اكتمل مخزون الطلب" : "ما زال الطلب ينتظر مخزوناً");
      if (native) void Haptics.notificationAsync(r.cleared ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Warning).catch(() => {});
    } catch (e) {
      if (!alive.current) return;
      setError(said(e)); setPhase("error");
    }
  }
  if (phase === "cleared" && result) return (
    <Sheet title="اكتمل مخزون الطلب" detail={`الطلب ${result.order_no}`} onClose={() => onCleared(result)} footer={<LeafButton testID="hold-cleared-done" icon="check" label="ارجع إلى الطلبات" onPress={() => onCleared(result)} />}>
      <View testID="hold-cleared" accessibilityLiveRegion="polite"><Empty icon="checkc" title="كل قطعه عندك الآن" detail={`زال وسم «${holdTag}»، وتستطيع بدء التوصيل.`} /></View>
    </Sheet>
  );
  if (!hold) return <Sheet title="توفر المخزون" onClose={onClose} footer={<LeafButton kind="second" label="إغلاق" onPress={onClose} />}><Empty icon="checkc" title="لم يعد الطلب ينتظر مخزوناً" /></Sheet>;
  const lines = result && !result.cleared ? result.lines : hold.lines, coming = bringing(lines), next = coming[0], busy = phase === "checking", again = phase === "short" || phase === "error";
  const orderNo = `الطلب ${hold.order_no}`, who = hold.customer_name || customer;
  return (
    <Sheet title="ما الذي ينقص؟" detail={who ? `${orderNo}، ${who}` : orderNo} onClose={onClose} closeDisabled={busy} footer={readonly ? <LeafButton kind="second" label="حسناً" onPress={onClose} />  : <>
      {!!error && <Note alert tone="bad" icon="unavailable" title="تعذّر فحص الرصيد">{error}</Note>}
      {next ? <LeafButton testID="hold-receive" icon="swap" disabled={busy} label={coming.length > 1 ? "افتح المناقلات الواردة" : `افتح المناقلة ${next.transfer_no}`} onPress={() => onTransfer(coming.length > 1 ? undefined : next.id)} />
        : <LeafButton testID="hold-supply" icon="msg" disabled={busy} label="اطلبه من الشركة" onPress={onSupply} />}
      <View testID={busy ? "hold-checking" : undefined} accessibilityLiveRegion="polite"><LeafButton testID="hold-confirm" kind="second" busy={busy} label={busy ? "نراجع الرصيد" : again ? "افحص الرصيد مجدداً" : "افحص الرصيد الآن"} onPress={() => void check()} /></View>
    </>}>
      <View testID="hold-panel" style={{ gap: 14 }}>
        {phase === "short" ? <Note testID="hold-still-short" alert tone="warn" icon="hourglass" title="ما زال الطلب ينتظر">يكتمل حين تستلم المناقلة الواردة، أو تدخل فاتورة بما وصلك.</Note>
          : <L color={c.muted}>يبقى الطلب في «جديد»، ويزول هذا الوسم وحده عندما يتوفر ما ينقصه.</L>}
        <Ground>{lines.map((x) => <GoodsRow key={x.product_id} testID={"hold-line-" + x.product_id} title={x.name} image={pictureById(x.product_id, x.name)} bits={[{ text: lineReason(x), tone: "warn" }, `${etaLabel(x.eta)}، ${x.eta_basis === "transit" ? "حسب المناقلة الواردة" : "حسب مدة التوريد المعتادة"}`]} />)}</Ground>
        {coming.length > 0 && <View testID="hold-incoming" style={{ gap: 10 }}>{coming.map((t) => (
          <Note key={t.id} tone="info" icon="truck" title={`في الطريق إليك: المناقلة ${t.transfer_no}`} action={coming.length > 1 && !readonly ? <LeafButton kind="text" size="small" label="افتحها" name={`افتح المناقلة ${t.transfer_no}`} onPress={() => onTransfer(t.id)} /> : undefined}>
            {`فيها ${t.of.map((x) => `${piecesOf(t.of.length === 1 ? x.transfer!.remaining ?? x.incoming : x.incoming)} من ${x.name}`).join("، و")}، ${etaLabel(t.eta)}. طابقها عند وصولها فيكتمل الطلب.`}
          </Note>
        ))}</View>}
        {!readonly && !busy && <Rows>{[
          !!next && <Row key="supply" testID="hold-supply" icon="msg" title="اطلبه من الشركة" note="طلب فقط، ولا يغيّر مخزونك" onPress={onSupply} />,
          !next && <Row key="invoice" testID="hold-invoice" icon="receipt" title="أدخل فاتورة وصلتك" note="إن كان المنتج عندك ولم يُسجّل" onPress={onInvoice} />,
        ]}</Rows>}
      </View>
    </Sheet>
  );
}
