// The customer's payment on the order: how it stands, that a transfer reached the captain's own account, and another way to pay. A transfer to
// the administration has its own page (./ManagedPaymentSheet). How an amount is reached, and whether a method is allowed, is the server's.
import React, { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { randomUUID } from "expo-crypto";
import { Field, Ground, L, LeafButton, Note, Row, SkeletonBlock, StateWord, useLeaf } from "@naturecare/ui";
import { adminPayment, doorLine, money, paymentAction, paymentPills } from "../domain/model";
import { methodChange, type MethodQuote } from "../domain/shipping";
import { HIDDEN } from "../domain/stand";
import { methodRows, methodSays } from "../domain/transfer";
import type { Order, PaymentMethod } from "../domain/types";
import { api, type PaymentResult } from "../services/api";
import { Sheet } from "./Sheet";
import { Became, Foot, SaveButton, afterDone, useSave, who } from "./WindowParts";

type Account = { code: string; account_name: string | null } | null;
function useAccount() {
  const [account, setAccount] = useState<Account | undefined>(undefined);
  useEffect(() => {
    let live = true;
    api.paymentAccount().then((a) => { if (live) setAccount(a); }).catch(() => { if (live) setAccount(null); });
    return () => { live = false; };
  }, []);
  return account;
}

const tones = { info: "info", warning: "warn", success: "good" } as const;
/** Where it is delivered and how it is paid, in a word each (nothing for a cash order in the street), and the act on the payment. */
export function PaymentPills({ order, onConfirm, testID }: { order: Order; onConfirm?: () => void; testID?: string }) {
  const words = paymentPills(order);
  if (!words.length) return null;
  return (
    <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", alignItems: "center", columnGap: 14, rowGap: 4 }}>
      {words.map((w) => <StateWord key={w.key} testID={(testID || "pay-" + order.id) + "-" + w.key} icon={w.icon} label={w.label} tone={tones[w.tone]} />)}
      {onConfirm && (adminPayment(order) || words.some((w) => w.key === "awaiting")) && <LeafButton testID={"confirm-payment-" + order.id} size="small" kind="second" icon={adminPayment(order) ? "wallet" : "checkc"} label={paymentAction(order)} name={paymentAction(order) + " للطلب " + order.order_no} onPress={onConfirm} />}
    </View>
  );
}

function AccountBox({ account }: { account: Account | undefined }) {
  const c = useLeaf();
  if (account === undefined) return <View accessibilityLabel="جارٍ تحميل حسابك في شام كاش"><SkeletonBlock height={78} /></View>;
  if (!account) return <Note icon="info" tone="warn" title="لا حساب شام كاش مسجّل لك">تضيفه الإدارة إلى ملفك. أكّد فقط ما رأيته في حسابك.</Note>;
  return (
    <Ground style={{ paddingVertical: 14, paddingHorizontal: 16 }}>
      <L size={14} color={c.muted}>حسابك في شام كاش</L>
      <L selectable testID="captain-shamcash-code" size={20} weight={700} style={{ writingDirection: "ltr", textAlign: "right" }}>{account.code}</L>
      {!!account.account_name && <L size={14} color={c.muted}>باسم {account.account_name}</L>}
    </Ground>
  );
}

/** «هل وصل المبلغ إلى حسابك؟»: he saw the transfer in his own Sham Cash account. `forDelivery` explains why the delivery waits. */
export function PaymentConfirmSheet({ order, currency, hidden, forDelivery, onClose, onDone, onChangeMethod }: {
  order: Order; currency: string; hidden?: boolean; forDelivery?: boolean; onClose: () => void; onDone: (r: PaymentResult) => void; onChangeMethod: () => void;
}) {
  const c = useLeaf(), account = useAccount(), save = useSave(), request = useRef(randomUUID()), [shown, setShown] = useState(false), hide = !!hidden && !shown, door = doorLine(order.door_address), busy = !!(save.run || save.done);
  return (
    <Sheet title="هل وصل المبلغ إلى حسابك؟" detail={who(order)} onClose={onClose} closeDisabled={busy} footer={
      <Foot error={save.error}>
        {hide ? <LeafButton testID="payment-show" icon="eye" label="أظهر المبلغ قبل التأكيد" onPress={() => setShown(true)} />
          : <SaveButton save={save} id="confirm" testID="payment-confirm" icon="check" label={`وصل ${money(order.total, currency)}، أكّده`} doneLabel="تأكّد الدفع" act={async () => {
            try { const r = await api.confirmPayment(order.id, request.current); afterDone(() => onDone(r)); }
            catch (e) { request.current = randomUUID(); throw e; }
          }} />}
        <LeafButton kind="second" testID="payment-open-method" icon="cash" label="غيّر طريقة الدفع" disabled={busy} onPress={onChangeMethod} />
      </Foot>
    }>
      {forDelivery && <Note testID="payment-before-delivery" icon="hourglass" tone="warn" title="لم يتأكد الدفع المسبق بعد">أكّد وصول التحويل، أو غيّر طريقة الدفع، قبل التسليم.</Note>}
      <View accessible accessibilityLabel={`المبلغ المطلوب تحويله: ${hide ? "مخفي" : money(order.total, currency)}`}>
        <L color={c.muted}>المبلغ المطلوب تحويله</L>
        <L size={32} weight={800} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={{ lineHeight: undefined }}>{hide ? HIDDEN : money(order.total, currency)}</L>
      </View>
      <AccountBox account={account} />
      {!!door && <L color={c.muted}>{door}</L>}
      <L>بعد التأكيد لا تحصّل شيئاً من الزبون، وتسلّمه كالمعتاد. ثمن المنتجات يبقى على عهدتك للإدارة، وأجرتك محفوظة، وتعرف المسوّقة أن الطلب مدفوع.</L>
    </Sheet>
  );
}

/** «كيف سيدفع الزبون؟». A parcel has two ways; before he saves one he sees the collection fee it adds or drops, and the new amount
 *  (owner, 2 December 2026). The administration and the marketer read his reason. */
export function PaymentMethodSheet({ order, currency, hidden, onClose, onDone }: { order: Order; currency?: string; hidden?: boolean; onClose: () => void; onDone: (r: PaymentResult, message?: string) => void }) {
  const c = useLeaf(), save = useSave(), ship = order.fulfillment_type === "shipping", current = order.payment_method ?? "cash", show = (n: number) => (hidden ? HIDDEN : money(n, currency));
  const [method, setMethod] = useState<PaymentMethod>(current), [note, setNote] = useState(""), [again, setAgain] = useState(0);
  // The server's answer for the chosen method: undefined while it loads, null when it failed.
  const [answer, setAnswer] = useState<{ method: PaymentMethod; quote: MethodQuote | null; error?: string } | null>(null), quote = answer && answer.method === method ? answer.quote : undefined, request = useRef(randomUUID());
  useEffect(() => {
    if (!ship || method === current) return;
    let live = true;
    api.paymentMethodQuote(order.id, method).then((q) => { if (live) setAnswer({ method, quote: q }); }).catch((e) => { if (live) setAnswer({ method, quote: null, error: (e as Error).message }); });
    return () => { live = false; };
  }, [ship, method, current, order.id, again]);
  const rows = methodRows(order, show(Number(order.total))), other = method !== current, change = ship && quote ? methodChange(quote, currency) : null, says = ship && quote ? methodSays(quote, show) : null, busy = !!(save.run || save.done);
  const to = rows.find((r) => r.key === method)?.title ?? "", label = says && quote && says.moved && !hidden ? `غيّرها، ويصير ${money(Number(quote.total_after), currency)}` : `غيّرها إلى ${to}`;
  const act = async () => {
    try { const r = await api.changePaymentMethod(order.id, method, note, request.current); afterDone(() => onDone(r, change?.done)); }
    catch (e) { request.current = randomUUID(); throw e; }
  };
  return (
    <Sheet title={ship ? "طريقة دفع الزبون" : "كيف سيدفع الزبون؟"} detail={who(order)} onClose={onClose} closeDisabled={busy} footer={
      <Foot error={save.error}>{other ? <SaveButton save={save} id="method" testID="payment-method-save" icon="check" label={label} doneLabel="تغيّرت الطريقة" disabled={ship && quote === undefined} act={act} /> : <LeafButton kind="second" testID="payment-method-keep" label="أبقِ الطريقة الحالية" onPress={onClose} />}</Foot>
    }>
      <View testID="payment-methods" accessibilityRole="radiogroup" accessibilityLabel="طريقة الدفع">
        {rows.map((r) => <Row key={r.key} testID={"method-" + r.key} icon={r.icon} title={r.title} note={r.key === current ? `الطريقة الحالية. ${r.note}` : r.note} mark="radio" on={method === r.key} disabled={busy}
          onPress={() => { if (method === r.key) return; save.clear(); setMethod(r.key); request.current = randomUUID(); }} />)}
      </View>
      {other && ship && (quote === undefined ? <View testID="method-change-loading" accessibilityLabel="نحسب المبلغ الجديد"><SkeletonBlock height={106} /></View>
        : !quote ? <Note icon="info" tone="bad" alert title="لم نعرف كم يصير المبلغ" action={<LeafButton kind="second" size="small" icon="refresh" label="حاول ثانية" onPress={() => { setAnswer(null); setAgain((n) => n + 1); }} />}>{answer?.error || "تعذّر الحساب الآن."}</Note>
        : <>
          {says!.moved ? <Became testID="method-change-summary" was={{ label: "المبلغ كان", value: hidden ? HIDDEN : money(Number(quote.total_before), "") }} now={{ label: "يصير", value: hidden ? HIDDEN : money(Number(quote.total_after), "") }}>{says!.fee}</Became>
            : <L testID="method-change-summary" color={c.muted}>{says!.fee}</L>}
          {!!says!.agree && <Note testID="method-reconfirm" icon="phone" tone="warn" title="يعود الطلب إلى «أكّد مع الزبون»">{says!.agree}</Note>}
        </>)}
      {other && <Field testID="payment-method-note" label="سبب التغيير، تراه الإدارة والمسوّقة" name="سبب التغيير" placeholder="مثلاً: طلب الزبون الدفع مسبقاً" value={note} onChangeText={setNote} maxLength={500} editable={!busy} multiline help="يظهر التغيير في سجل الطلب" />}
    </Sheet>
  );
}
