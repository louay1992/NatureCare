// Door delivery and Sham Cash for the captain (owner batch, 2 December 2026; server 20261202150000):
// «تأكيد الدفع» for a prepaid Sham Cash order (then nothing is collected at the door), and «تغيير طريقة الدفع», which
// the administration and the marketer are told about. Custody is unchanged: the products stay owed to the company.
import React, { useEffect, useRef, useState } from "react";
import { Pressable, TextInput, View } from "react-native";
import { randomUUID } from "expo-crypto";
import { ChoiceCards, SkeletonBlock, StateGlyph } from "@naturecare/ui";
import { Icon, Sheet, Text, toneColors, useTheme } from "./primitives";
import { StateButton } from "./StateButton";
import { doorLine, money, paymentLabels, paymentPills, type PaymentPill } from "../domain/model";
import type { Order, PaymentMethod } from "../domain/types";
import { api, type PaymentResult } from "../services/api";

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

/** Door delivery and payment tags (nothing for a street, cash order). */
export function PaymentPills({ order, onConfirm, testID }: { order: Order; onConfirm?: () => void; testID?: string }) {
  const { colors, s } = useTheme();
  const pills = paymentPills(order);
  if (!pills.length) return null;
  const pill = (p: PaymentPill) => {
    const c = toneColors(colors, p.tone);
    return (
      <View key={p.key} testID={(testID || "pay-" + order.id) + "-" + p.key} accessible accessibilityLabel={p.label}
        style={[s.row, { gap: 5, minHeight: 28, paddingHorizontal: 10, borderRadius: 14, backgroundColor: c.fill, maxWidth: "100%" }]}>
        <Icon name={p.icon} size={14} color={c.ink} />
        <Text numberOfLines={1} style={{ fontSize: 12.5, lineHeight: 21, fontWeight: "700", color: c.ink, flexShrink: 1 }}>{p.label}</Text>
      </View>
    );
  };
  return (
    <View style={[s.row, { flexWrap: "wrap", gap: 6 }]}>
      {pills.map(pill)}
      {onConfirm && pills.some((p) => p.key === "awaiting") && (
        <Pressable testID={"confirm-payment-" + order.id} accessibilityRole="button" accessibilityLabel={"تأكيد الدفع للطلب " + order.order_no} onPress={onConfirm}
          hitSlop={{ top: 8, bottom: 8 }} style={({ pressed }) => [s.row, { gap: 5, minHeight: 30, paddingHorizontal: 12, borderRadius: 15, backgroundColor: colors.action, opacity: pressed ? 0.75 : 1 }]}>
          <Icon name="checkc" size={14} color="#fff" />
          <Text style={{ fontSize: 12.5, lineHeight: 21, fontWeight: "700", color: "#fff" }}>تأكيد الدفع</Text>
        </Pressable>
      )}
    </View>
  );
}

function AccountBox({ account }: { account: Account | undefined }) {
  const { colors, s } = useTheme();
  if (account === undefined) return <View style={{ gap: 6 }} accessibilityLabel="جارٍ تحميل حسابك في شام كاش"><SkeletonBlock height={16} width="50%" /><SkeletonBlock height={40} /></View>;
  if (!account) return (
    <View style={[s.notice, { gap: 4 }]}>
      <Text style={{ fontWeight: "700" }}>لا يوجد رمز شام كاش لحسابك</Text>
      <Text style={s.muted}>تضيفه الإدارة من ملفك في لوحة الإدارة.</Text>
    </View>
  );
  return (
    <View style={{ gap: 2, padding: 12, borderRadius: 14, borderWidth: 1.5, borderStyle: "dashed", borderColor: colors.primary, backgroundColor: colors.soft }}>
      <Text style={[s.muted, { fontSize: 12 }]}>حسابك في شام كاش</Text>
      <Text selectable testID="captain-shamcash-code" style={{ fontSize: 20, lineHeight: 32, fontWeight: "700", textAlign: "center", writingDirection: "ltr" }}>{account.code}</Text>
      {!!account.account_name && <Text style={[s.muted, { textAlign: "center", fontSize: 12 }]}>باسم {account.account_name}</Text>}
    </View>
  );
}

/** «تأكيد الدفع»: the captain saw the transfer in his Sham Cash account. `forDelivery` explains why delivery waits. */
export function PaymentConfirmSheet({ order, currency, forDelivery, onClose, onDone, onChangeMethod }: {
  order: Order; currency: string; forDelivery?: boolean; onClose: () => void; onDone: (r: PaymentResult) => void; onChangeMethod: () => void;
}) {
  const { colors, s } = useTheme();
  const account = useAccount();
  const [error, setError] = useState("");
  const request = useRef(randomUUID());
  const door = doorLine(order.door_address);
  return (
    <Sheet title="تأكيد الدفع" onClose={onClose} footer={
      <View style={{ gap: 8 }}>
        {!!error && <Text accessibilityRole="alert" style={{ color: colors.red }}>{error}</Text>}
        <StateButton testID="payment-confirm" label="تأكيد استلام الدفع" icon="checkc" savingLabel="جارٍ التأكيد…" doneLabel="تم تأكيد الدفع"
          onPress={async () => {
            setError("");
            try { const r = await api.confirmPayment(order.id, request.current); setTimeout(() => onDone(r), 700); }
            catch (e) { setError((e as Error).message); request.current = randomUUID(); throw e; }
          }} />
        <StateButton outline testID="payment-open-method" label="تغيير طريقة الدفع" icon="swap" onPress={async () => onChangeMethod()} />
      </View>
    }>
      <Text style={s.muted}>الطلب #{order.order_no} · {order.customer_name}</Text>
      {forDelivery && (
        <View testID="payment-before-delivery" style={[s.row, { gap: 10, padding: 12, borderRadius: 14, backgroundColor: toneColors(colors, "warning").fill }]}>
          <StateGlyph meaning="attention" size={30} />
          <Text style={{ flex: 1, color: toneColors(colors, "warning").ink, fontWeight: "700" }}>لم يُؤكَّد الدفع المسبق بعد. أكّد استلام التحويل أو غيّر طريقة الدفع قبل التسليم.</Text>
        </View>
      )}
      <View style={{ alignItems: "center", gap: 2, paddingVertical: 6 }}>
        <Text style={s.muted}>المبلغ المطلوب تحويله</Text>
        <Text style={{ fontSize: 28, lineHeight: 42, fontWeight: "700", fontVariant: ["tabular-nums"] }}>{money(order.total, currency)}</Text>
        <PaymentPills order={order} testID="payment-sheet" />
      </View>
      <AccountBox account={account} />
      {!!door && <Text style={s.muted}>العنوان: {door}</Text>}
      <View style={{ gap: 4 }}>
        <Text style={{ fontWeight: "700" }}>بعد التأكيد</Text>
        <Text style={s.muted}>• لا تحصيل عند الباب، والتسليم كالمعتاد.</Text>
        <Text style={s.muted}>• يبقى ثمن المنتجات على عهدتك للإدارة كالمعتاد، وأجرتك محفوظة.</Text>
        <Text style={s.muted}>• تُبلَّغ المسوّقة بأن الطلب مدفوع.</Text>
      </View>
    </Sheet>
  );
}

/** «تغيير طريقة الدفع»: shown to the administration and the marketer with the captain's reason. */
export function PaymentMethodSheet({ order, onClose, onDone }: { order: Order; onClose: () => void; onDone: (r: PaymentResult) => void }) {
  const { colors, s } = useTheme();
  const account = useAccount();
  const current = order.payment_method ?? "cash";
  const [method, setMethod] = useState<PaymentMethod>(current);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const request = useRef(randomUUID());
  const option = (key: PaymentMethod, detail: string, icon: string) => ({
    key, title: paymentLabels[key], detail: key === current ? "الطريقة الحالية · " + detail : detail,
    icon: <Icon name={icon} size={18} color={colors.primary} />, testID: "method-" + key,
    ...(key === "shamcash_prepaid" && key !== current && account === null ? { disabled: true, reason: "لا يوجد رمز شام كاش لحسابك" } : {}),
  });
  return (
    <Sheet title="تغيير طريقة الدفع" onClose={onClose} footer={
      <View style={{ gap: 8 }}>
        {!!error && <Text accessibilityRole="alert" style={{ color: colors.red }}>{error}</Text>}
        <StateButton testID="payment-method-save" label="حفظ طريقة الدفع" icon="checkc" doneLabel="حُفظت الطريقة" disabled={method === current}
          onPress={async () => {
            setError("");
            try { const r = await api.changePaymentMethod(order.id, method, note, request.current); setTimeout(() => onDone(r), 700); }
            catch (e) { setError((e as Error).message); request.current = randomUUID(); throw e; }
          }} />
      </View>
    }>
      <Text style={s.muted}>الطلب #{order.order_no} · {order.customer_name}</Text>
      <ChoiceCards label="طريقة الدفع" value={method} testID="payment-methods" onChange={(k) => { setError(""); setMethod(k); request.current = randomUUID(); }} options={[
        option("cash", "يدفع الزبون نقداً عند التسليم.", "wallet"),
        option("shamcash_cod", "يحوّل الزبون لحسابك عند التسليم.", "wallet"),
        option("shamcash_prepaid", "يحوّل الزبون قبل التوصيل، ثم تؤكد الدفع.", "hourglass"),
      ]} />
      <TextInput testID="payment-method-note" accessibilityLabel="سبب التغيير" placeholder="سبب التغيير (يظهر للإدارة والمسوّقة)" placeholderTextColor={colors.muted}
        multiline value={note} onChangeText={setNote} maxLength={500} style={[s.input, { minHeight: 70, textAlignVertical: "top" }]} />
      <View style={[s.row, { gap: 8 }]}>
        <Icon name="bell" size={16} color={colors.muted} />
        <Text style={[s.muted, { flex: 1, fontSize: 13 }]}>يصل التغيير للإدارة والمسوّقة، ويظهر في سجل الطلب.</Text>
      </View>
    </Sheet>
  );
}
