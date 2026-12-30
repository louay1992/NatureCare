// One movement of the custody in a window of its own: what it did, why, what the custody was and became, and what it belongs to.
import React, { useEffect, useRef, useState } from "react";
import { Share, View } from "react-native";
import * as Clipboard from "expo-clipboard";
import { Facts, Flow, L, LeafButton, MoneyLead, Row, Rows, useLeaf } from "@naturecare/ui";
import { api } from "../services/api";
import { money } from "../domain/model";
import { movementTitle } from "../domain/money-view";
import { when, type CustodyRow } from "../domain/operations34";
import { Failure, FigureLoading, LinesLoading, MoneyWindow, moment, type Say } from "./MoneyKit";

/** What a movement is, in the words of the lists. */
export const kindWords: Record<string, string> = {
  collection: "تحصيل الطلبات", collection_reversal: "عكس تحصيل", collection_adjust: "تعديل تحصيل", pickup_payout: "طلبات قبض دفعتها", admin_payment: "تسديدات اعتمدتها الإدارة", payment_reversal: "عكس تسديد",
  wallet_delivery_fee: "أجور طلبات مدفوعة من الرصيد", telecom: "خدمات الاتصالات", reward_delivery_fee: "أجور هدايا المسوّقات", adjustment: "تسويات ومرتجعات", exchange_cash: "فروق التبديل", exchange_fee: "أجور التبديل",
  peer_in: "نقد من كباتن", peer_out: "نقد لكباتن", invest_deposit: "إيداعات محفظة استلمتها", invest_deposit_reversal: "تصحيح إيداع محفظة",
};
const ltr = (text: string) => "\u2068" + text + "\u2069";

/** «انسخ رقم الحركة»: the row says it was done for a moment. */
export function CopyRow({ title, note, value, testID }: { title: string; note?: string; value: string; testID?: string }) {
  const [copied, setCopied] = useState(false), timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  return <Row testID={testID} icon={copied ? "check" : "copy"} title={copied ? "نُسخ" : title} note={note} chevron={false} onPress={() => {
    void Clipboard.setStringAsync(value).then(() => { setCopied(true); if (timer.current) clearTimeout(timer.current); timer.current = setTimeout(() => setCopied(false), 1600); }).catch(() => {});
  }} />;
}

export function EntryReceipt({ seq, say, onClose, onOrder, onPeer }: { seq: number; say: Say; onClose: () => void; onOrder?: (id: string) => void; onPeer?: (id: string) => void }) {
  const c = useLeaf(), [e, setE] = useState<CustodyRow | null>(null), [error, setError] = useState(""), [attempt, setAttempt] = useState(0), { m, bare, hidden, currency } = say;
  useEffect(() => {
    let alive = true;
    api.custodyEntry(seq).then((x) => { if (alive) setE(x); }).catch((x) => { if (alive) setError((x as Error).message); });
    return () => { alive = false; };
  }, [seq, attempt]);
  const up = Number(e?.amount) > 0, reference = e ? e.reference || "#" + e.seq : "";
  return (
    <MoneyWindow title={e ? movementTitle(e) : "حركة على العهدة"} detail={e ? moment(e.at) : undefined} onClose={onClose} footer={<LeafButton label="حسناً" kind="second" onPress={onClose} />}>
      {!e && !error && <View><FigureLoading label="جارٍ تحميل الحركة" /><LinesLoading label="جارٍ تحميل تفاصيل الحركة" count={2} testID="entry-loading" /></View>}
      {!!error && <Failure title="لم تُفتح الحركة" onRetry={() => { setError(""); setAttempt((n) => n + 1); }}>{error}</Failure>}
      {e && (
        <View testID="entry-receipt" style={{ gap: 14 }}>
          <MoneyLead label={up ? "زادت العهدة" : "نقصت العهدة"} value={Math.abs(Number(e.amount))} hidden={hidden} currency={currency} sentence={e.why} size={48} />
          <Flow label="العهدة" from={Number(e.before)} to={Number(e.after)} done format={bare} say={kindWords[e.kind]} />
          <Facts items={[
            { label: "من", value: e.scope === "shipping" ? "حساب الشحن" : "عهدة التوصيل", words: true },
            !!e.party && { label: "مع", value: e.party, words: true },
            e.net != null && { label: "صافي المسوّقة", value: m(Number(e.net)) },
            e.fee != null && { label: "أجرتك", value: m(Number(e.fee)) },
            !!e.exchange_no && { label: "التبديل", value: String(e.exchange_no) },
            !!e.order_no && { label: "الطلب", value: String(e.order_no) },
            !!e.request_no && { label: "طلب القبض", value: String(e.request_no) },
            !!e.deposit_no && { label: "إيداع المحفظة", value: ltr("NC-DEP-" + e.deposit_no), words: true },
            !!e.peer_reference && { label: "التحويل بين الكباتن", value: ltr(e.peer_reference), words: true },
            { label: "رقم الحركة", value: ltr(reference), words: true },
          ]} />
          {!!(e.backfilled || e.source === "backfill") && <L size={13} color={c.muted}>نُقلت من السجل السابق بقيمتها الحالية.</L>}
          <Rows>
            {!!e.order_id && !e.kind.startsWith("exchange_") && onOrder && <Row testID="receipt-open-order" icon="external" title="افتح الطلب" onPress={() => { onClose(); onOrder(e.order_id!); }} />}
            {!!e.peer_transfer_id && onPeer && <Row testID="receipt-open-peer" icon="external" title="افتح التحويل" onPress={() => { onClose(); onPeer(e.peer_transfer_id!); }} />}
            <CopyRow testID="receipt-copy" title="انسخ رقم الحركة" note="يعرفها به محاسب الإدارة" value={reference} />
            <Row testID="receipt-share" icon="share" title="شارك إيصال الحركة" chevron={false} onPress={() => {
              void Share.share({ message: `NatureCare · ${e.reference}\n${e.title}: ${up ? "+" : "−"}${money(Math.abs(e.amount), currency)}\n${when(e.at)}\nقبل ${money(e.before, currency)} · بعد ${money(e.after, currency)}\n${e.why}` }).catch(() => {});
            }} />
          </Rows>
        </View>
      )}
    </MoneyWindow>
  );
}
